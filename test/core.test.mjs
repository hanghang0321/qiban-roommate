import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Harness } from '../lib/harness.mjs';
import { HarnessProgress } from '../lib/progress.mjs';
import { Store } from '../lib/store.mjs';
import { LiveSession } from '../lib/live.mjs';
import { once } from 'node:events';

function temp(t) { const root = fs.mkdtempSync(path.join(os.tmpdir(), 'qiban-test-')); t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 12, retryDelay: 200 })); return root; }

test('DSH timeout is failed once, and late process completion cannot overwrite it', async t => {
  const root = temp(t), entry = path.join(root, 'fake-dsh.mjs');
  fs.writeFileSync(entry, 'setTimeout(()=>console.log("late success"),5000);');
  const store = new Store(path.join(root, 'data')), statuses = [];
  const h = new Harness({ store, entry, workspace: path.join(root, 'jobs'), broadcast: () => {}, timeoutMs: 300 });
  const finished = new Promise(resolve => h.start({ objective: 'timeout case', onDone: (status, result) => { statuses.push(status); resolve({ status, result }); } }));
  const exited = once([...h.running.values()][0].child, 'close');
  const outcome = await finished;
  assert.equal(outcome.status, 'failed'); assert.match(outcome.result, /超时/);
  await exited;
  assert.deepEqual(statuses, ['failed']); assert.equal(h.running.size, 0);
});

test('DSH stores real generated files and final output', async t => {
  const root = temp(t), entry = path.join(root, 'fake-dsh.mjs');
  fs.writeFileSync(entry, `import fs from 'node:fs'; fs.writeFileSync('result.md','# Done'); console.log('真实结果');`);
  const store = new Store(path.join(root, 'data'));
  const h = new Harness({ store, entry, workspace: path.join(root, 'jobs'), broadcast: () => {} });
  const outcome = await new Promise(resolve => h.start({ objective: 'create file', onDone: (status, result, job) => resolve({ status, result, job }) }));
  assert.equal(outcome.status, 'completed'); assert.equal(outcome.result, '真实结果');
  assert.deepEqual(outcome.job.files.map(f => f.name), ['result.md']);
  assert.ok(fs.existsSync(path.join(outcome.job.workspace, 'result.md')));
});

test('progress reader handles incomplete JSONL and never surfaces reasoning or tool arguments', t => {
  const root = temp(t), dir = path.join(root, 'project/session'); fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'session.jsonl'), events = [];
  const progress = new HarnessProgress(root, e => events.push(e));
  fs.writeFileSync(file, JSON.stringify({ type: 'assistant/chunk', data: { chunk: { type: 'reasoning', text: 'PRIVATE_REASONING' } } }) + '\n' + '{"type":"tool/call","data":');
  progress.poll(); assert.equal(events.length, 0);
  fs.appendFileSync(file, '{"name":"write_file","arguments":"PRIVATE_ARGUMENTS"}}\n');
  progress.poll(); assert.equal(events.length, 1); assert.match(events[0].text, /write_file/);
  assert.doesNotMatch(JSON.stringify(events), /PRIVATE/); progress.poll(); assert.equal(events.length, 1);
});

function liveFixture() {
  const sent = [], notifications = [], jobs = [];
  const live = Object.create(LiveSession.prototype);
  Object.assign(live, { jobs: new Map(), toolJobs: new Set(), cancelled: new Set(), pending: new Map(), toolCalls: new Set(), closed: false,
    serverPlayback:false, announcementRuns:new Set(),
    browser: { readyState:1, send: e => notifications.push(JSON.parse(e)) },
    store: { data: { name: '小栖', memories: [], messages: [], jobs: [] } },
    broadcast: e => notifications.push(e), send: e => sent.push(e),
    harness: { start: args => { jobs.push(args); return { id: 'job-' + jobs.length }; }, cancel: id => jobs.push({ cancelled: id }) }
  }); return { live, sent, jobs, notifications };
}

test('duplicate tool notifications execute one DSH task, and resume only after result receipt', () => {
  const { live, sent, jobs } = liveFixture();
  const d = { call_id: 'call-1', name: 'start_background_task', arguments: '{"objective":"生成学习计划文件"}' };
  live.handle({ action: 'response.function_call_arguments.done', data: d });
  live.handle({ action: 'response.done', data: { response: { output: [{ type:'function_call', ...d }] } } });
  assert.equal(jobs.length, 1); assert.equal(sent.filter(e => e.action === 'conversation.item.create').length, 1);
  assert.equal(sent.filter(e => e.action === 'response.create').length, 0);
  live.handle({ action: 'conversation.item.created', data: { item: { call_id:'call-1', type:'function_call_output' } } });
  assert.deepEqual(sent.at(-1), { action:'response.create', response:{call_ids:['call-1']} });
});

test('MOSS append acknowledgements use client_event_id and clear retries', () => {
  const { live } = liveFixture(); live.append('delegation-1', 'completed', '😀'.repeat(2500), false);
  const [id, item] = [...live.pending][0]; assert.equal(Array.from(item.event.content).length, 1900);
  live.handle({ action:'session.commentary.appended', data:{client_event_id:id} }); assert.equal(live.pending.size, 0);
});
test('live tools pass explicit project and correction references to the real task boundary',()=>{const {live,jobs,sent}=liveFixture();live.callTool({call_id:'project-call',name:'start_background_task',arguments:JSON.stringify({objective:'纠正原页面',project_id:'project-1',continue_job_id:'old-job'})});assert.equal(jobs[0].projectId,'project-1');assert.equal(jobs[0].parentJobId,'old-job');assert.equal(jobs[0].requestId,'project-call');assert.equal(JSON.parse(sent.at(-1).item.output).submitted,true);});

test('cancelled native delegations stop DSH and discard late results', () => {
  const { live, jobs, sent } = liveFixture();
  live.delegate({ delegation:{id:'d-1'}, objective:'research', context:[] });
  live.handle({ action:'session.delegation.cancelled', data:{delegation_id:'d-1'} });
  const before = sent.length; jobs[0].onDone('completed','late result');
  assert.equal(sent.length, before); assert.deepEqual(jobs.at(-1), {cancelled:'job-1'});
});

test('a rejected custom voice falls back and still configures the full duplex session', async () => {
  const {live,sent,notifications}=liveFixture();live.settings={voice:'unsupported-voice'};let configured=0;
  live.configure=()=>configured++;const attempts=[];live.onVoiceStatus=e=>notifications.push(e);
  live.requestVoice=async id=>{attempts.push(id);if(id==='unsupported-voice'){const e=new Error('bad reference');e.code='tts_voice_reference_invalid';throw e;}return{id,ok:true};};
  await live.initializeVoice();assert.equal(configured,1);assert.deepEqual(attempts,['unsupported-voice','6c3152b1-1d4f-4e49-ade3-09f447712fec']);assert.ok(notifications.some(e=>e.fallback));
});

test('voice reference errors reject only the pending switch and suppress the generic failure', async () => {
  const {live}=liveFixture();const pending=live.requestVoice('bad-voice');
  const handled=live.handle({action:'error',data:{error:{code:'tts_voice_reference_invalid',message:'request could not be accepted'}}});
  assert.equal(handled,true);await assert.rejects(pending,/实时通话/);assert.equal(live.voiceRequest,null);
});
