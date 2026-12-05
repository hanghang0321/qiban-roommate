import WebSocket from 'ws';
import { randomUUID } from 'node:crypto';
import {roommateName,selectedRoommate} from './roommates.mjs';
import { persona } from './store.mjs';

const trim = (s, length = 1900) => Array.from(String(s)).slice(0, length).join('');
export const tools = [
  { type: 'function', name: 'start_background_task', description: '将研究、规划、写作、生成文件等复杂任务提交给本机 DeepSeek Harness Agent。此工具只负责立即提交并返回真实任务编号，耗时执行在后台继续；最终结果会另行通知。用户明确说交给后台或生成文件时必须调用。', read_only: false, parameters: { type: 'object', properties: { objective: { type: 'string', maxLength: 12000 },project_id:{type:'string',description:'明确指定要继续的项目编号'},continue_job_id:{type:'string',description:'用户要继续或纠正的旧任务编号'},new_project:{type:'boolean',description:'用户明确要求独立新项目时才为 true'},project_name:{type:'string',maxLength:60} }, required: ['objective'], additionalProperties: false } },
  {type:'function',name:'search_conversation_memory',description:'按原词检索以前的真实聊天记录。query 为空返回近期记录；不要把未命中解释为从未发生。',read_only:true,parameters:{type:'object',properties:{query:{type:'string',maxLength:160}},additionalProperties:false}},
  {type:'function',name:'read_agent_status',description:'读取本机后台 Agent 是否已发现入口；无 Agent 时说明未连接，入口已发现也不代表模型凭据已验证。',read_only:true,parameters:{type:'object',properties:{},additionalProperties:false}},
  { type:'function',name:'read_projects',description:'查找已存在项目、编号与当前项目。继续修改时先识别项目，避免重新创建或改错。',read_only:true,parameters:{type:'object',properties:{},additionalProperties:false}},
  { type: 'function', name: 'read_background_tasks', description: '查询本机后台任务的编号、进度和结果。', read_only: true, parameters: { type: 'object', properties: {}, additionalProperties: false } },
  { type: 'function', name: 'cancel_background_task', description: '用户要求取消时，停止指定编号的本机后台任务。', read_only: false, parameters: { type: 'object', properties: { job_id: { type: 'string' } }, required: ['job_id'], additionalProperties: false } },
  { type: 'function', name: 'remember_fact', description: '仅当用户明确要求记住某件事时，保存该条生活记忆。', parameters: { type: 'object', properties: { text: { type: 'string', maxLength: 600 } }, required: ['text'], additionalProperties: false } },
  { type: 'function', name: 'read_memories', description: '读取用户主动保存的生活记忆。', read_only: true, parameters: { type: 'object', properties: {}, additionalProperties: false } }
];

export class LiveSession {
  constructor({ browser, key, store, harness, broadcast, settings, onVoiceStatus, resumeSessionId, endpoint = 'wss://api.mosi.cn/v1/realtime' }) {
    Object.assign(this, { browser, store, harness, broadcast, settings, onVoiceStatus, resumeSessionId });
    this.jobs = new Map(); this.toolJobs = new Set(); this.cancelled = new Set(); this.toolCalls = new Set(); this.pending = new Map();
    this.closed = false; this.ready = false; this.configured = false;
    this.serverPlayback = false; this.announcementRuns = new Set();
    const url = new URL(endpoint); url.searchParams.set('model', settings.model); url.searchParams.set('user', store.data.userId);
    this.upstream = new WebSocket(url, { headers: { Authorization: `Bearer ${key}` }, handshakeTimeout: 20000, maxPayload: 8 * 1024 * 1024 });
    this.upstream.on('open', () => this.attach(resumeSessionId));
    this.upstream.on('message', (packet, binary) => {
      if (binary) { if (browser.readyState === WebSocket.OPEN) browser.send(packet, { binary: true }); return; }
      let event; try { event = JSON.parse(packet); } catch { return; }
      try { if(this.handle(event)===true)return; } catch (error) { this.notify('error', error.message); }
      if (browser.readyState === WebSocket.OPEN) browser.send(JSON.stringify(event));
    });
    this.upstream.on('unexpected-response', (_req, res) => { this.notify('error', res.statusCode===429?'MOSS 当前请求或并发会话已满（429），请稍后重新开始；后台任务会继续。':`MOSS 连接被拒绝（HTTP ${res.statusCode}），请检查 Key 和账户权限。`); this.close(); });
    this.upstream.on('error', () => { this.notify('error', 'MOSS Live 连接失败，请检查网络或密钥。'); this.close(); });
    this.upstream.on('close', (code) => { this.notify('closed', `实时连接已结束（${code}），可重新开始。`, { reconnect: [1000,1001,1006,1012,1013].includes(code) }); this.close(); });
    browser.on('message', (packet, binary) => {
      if (binary) {
        if (this.ready && packet.length <= 2 * 1024 * 1024) {
          if (this.upstream.bufferedAmount < 2 * 1024 * 1024) this.upstream.send(packet, { binary: true });
        }
        return;
      }
      let event; try { event = JSON.parse(packet); } catch { return; }
      if (['qiban.playback.completed','qiban.playback.stopped'].includes(event.action)) {
        if (this.announcementRuns.delete(event.run_id) && this.announcementRuns.size === 0 && this.serverPlayback) {
          this.serverPlayback = false; this.send({ action: 'media.configure', playback: 'client' });
        }
        return;
      }
      const allowed = new Set(['playback.chunk.completed','playback.completed','playback.stopped','mic_state','video.state','video.stream_focus','media.output.configure','ping']);
      if (allowed.has(event.action) && this.ready) {
        if (event.action.startsWith('playback.') && (!event.turn_id || (event.action === 'playback.chunk.completed' && !event.chunk_id))) return;
        this.send(event);
      }
    });
    browser.on('close', () => this.close()); browser.on('error', () => this.close());
    this.heartbeat = setInterval(() => this.send({ action: 'ping' }), 20000);
    this.retry = setInterval(() => {
      for (const [id, item] of this.pending) if (Date.now() - item.at > 6000) {
        if (item.tries >= 3) { this.pending.delete(id); this.notify('warning', '有一条后台结果未获 MOSS 确认，完整结果仍保存在任务面板。'); }
        else { item.at = Date.now(); item.tries++; this.send(item.event); }
      }
    }, 2000);
  }
  send(event) { if (this.upstream.readyState === WebSocket.OPEN) this.upstream.send(JSON.stringify(event)); }
  notify(status, text, extra = {}) { if (this.browser.readyState === WebSocket.OPEN) this.browser.send(JSON.stringify({ action: 'qiban.status', data: { status, text, ...extra } })); }
  append(delegationId, status, content, spoken = true) {
    if (this.closed || this.cancelled.has(delegationId)) return;
    if (spoken) {
      // Keep full results available for follow-up questions, while the spoken
      // notification is intentionally brief so it does not take over a chat.
      this.append(delegationId, status, content, false);
      content = /排队|队列/.test(content)&&status==='in_progress'?'已经排队啦。':/正在停止/.test(content)&&status==='in_progress'?'正在停止后台任务。':/已.*取消|任务已取消/.test(content) ? '已经取消啦。' : status === 'failed' ? '任务失败了。' : status === 'completed' ? '任务完成啦。' : /工具/.test(content) ? '正在用工具。' : '后台处理中。';
      if (this.browser.readyState === WebSocket.OPEN) this.browser.send(JSON.stringify({ action: 'qiban.task_status', data: { text: content, status } }));
    }
    // The live deployment emits proactive commentary with empty turn/chunk IDs.
    // Use its documented server-clock playback for those announcements only;
    // ordinary dialogue resumes actual client playback receipts afterwards.
    if (spoken && !this.serverPlayback) {
      this.serverPlayback = true; this.send({ action: 'media.configure', playback: 'server' });
    }
    const event = { action: spoken ? 'session.commentary.append' : 'session.thinking.append', delegation_id: delegationId, event_id: randomUUID(), status, content: trim(content) };
    this.pending.set(event.event_id, { event, at: Date.now(), tries: 1 }); this.send(event);
  }
  agentPersona(){return persona({...this.store.data,agentConnected:this.harness.info?.().installed??true,conversationContext:this.store.history?.context()});}
  attach(sessionId){
    this.send({action:'attach_session',...(sessionId?{session_id:sessionId}:{}),memory_scope:'user',delegation:{type:'client'}});
  }
  characterPersona(){return {name:roommateName(this.store.data),prompt:selectedRoommate(this.store.data).prompt};}
  updatePersona() {
    if (!this.configured) {this.personaPending=true;return;}
    this.personaPending=false;
    this.send({ action: 'session.update', session: { persona:this.characterPersona(),instructions: this.agentPersona() + '只有用户明确要求时才调用 remember_fact。'+(this.settings.customPersona||'') } });
  }
  requestVoice(id){
    if(this.closed)return Promise.reject(new Error('实时连接已结束'));
    if(this.currentVoice===id)return Promise.resolve({id,ok:true});
    if(this.voiceRequest)return this.voiceRequest.id===id?this.voiceRequest.promise:Promise.reject(new Error('另一个音色正在切换，请稍候'));
    let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
    const timer=setTimeout(()=>{this.voiceRequest=null;reject(new Error('音色初始化超时'));},18000);
    this.voiceRequest={id,promise,resolve,reject,timer};this.send({action:'change_voice',voice_name:id});return promise;
  }
  async initializeVoice(){
    const desired=this.settings.voice;if(!desired){this.configure();return;}
    try{await this.requestVoice(desired);}catch(error){
      if(this.closed)return;const fallback='6c3152b1-1d4f-4e49-ade3-09f447712fec';
      if(desired===fallback){this.notify('warning','音色设置未被接受，将使用服务默认声音。');}
      else{this.notify('warning','当前音色未被实时服务接受，正在回退到暖暖，通话会继续。');try{await this.requestVoice(fallback);this.onVoiceStatus?.({id:desired,ok:false,reason:error.code||error.message,fallback});}catch{if(this.closed)return;this.notify('warning','将使用服务默认声音继续通话。');}}
    }
    if(!this.closed)this.configure();
  }
  applySettings(next,old={}){this.settings=next;this.updatePersona();if(!this.ready)return;if(next.audio?.speed!==old.audio?.speed)this.send({action:'media.output.configure',speed:next.audio.speed});if(JSON.stringify(next.video)!==JSON.stringify(old.video)){this.send({action:'media.configure',video:{max_long_side:next.video.maxLongSide,jpeg_quality:next.video.jpegQuality,interval_ms:next.video.intervalMs}});this.send({action:'video.stream_focus',source:next.video.focus});}}
  reportProgress(text, job, meaningful = false) {
    const now = Date.now();
    const spoken = meaningful && job.kind !== 'chat' && (!this.lastProgressSpoken || now - this.lastProgressSpoken > 40000);
    if (spoken) this.lastProgressSpoken = now;
    this.append(undefined, 'in_progress', text, spoken);
  }
  handle(event) {
    const d = event.data || {};
    switch (event.action) {
      case 'session_attached':
        if (d.delegation !== 'client') { this.notify('error', 'MOSS 未启用 Client 委派。'); this.close(); return; }
        this.sessionId = d.session_id;
        this.send({ action: 'client_context.update', context: { time_zone: 'Asia/Shanghai' } });
        this.initializeVoice();
        break;
      case 'voice_changed': {
        this.currentVoice=d.name;this.onVoiceStatus?.({id:d.name,ok:true});
        if(this.voiceRequest?.id===d.name){const pending=this.voiceRequest;this.voiceRequest=null;clearTimeout(pending.timer);pending.resolve({id:d.name,ok:true});}
        break;
      }
      case 'error':{
        const code=d.error?.code||'';
        if(this.resumeSessionId&&!this.sessionId&&/session|attach|invalid_request/i.test(code)){
          this.resumeSessionId=null;
          this.attach();
          return true;
        }
        if(this.voiceRequest&&/voice|reference/.test(code)){const pending=this.voiceRequest;this.voiceRequest=null;clearTimeout(pending.timer);const error=new Error('该音色当前不能用于实时通话，请在工坊保留试听并选择其他实时声音。');error.code=code;this.onVoiceStatus?.({id:pending.id,ok:false,reason:code});pending.reject(error);return true;}
        break;
      }
      case 'session.updated':
        if (d.error) { this.notify(this.configured?'warning':'error','MOSS 人设配置失败：'+(d.error.message||d.error));if(!this.configured)this.close();return; }
        if (!this.configured) {
          this.configured = true;
          this.send({ action: 'media.mode', binary_protocol: 'tagged-v1' });
          this.send({ action: 'media.configure', profile: 'standard', input_audio: { format: 'pcm16' }, output_audio: { format: 'pcm16', sample_rate: this.settings.audio?.sampleRate||48000 },video:{max_long_side:this.settings.video?.maxLongSide||512,jpeg_quality:this.settings.video?.jpegQuality||.75,interval_ms:this.settings.video?.intervalMs||1000}, playback: 'client' });
        }
        break;
      case 'media.configured':
        if (!this.ready) {
          if(d.error){this.notify('error','音频格式协商失败：'+d.error);this.close();return;}
          if(this.personaPending)this.updatePersona();
          this.ready = true; this.send({ action: 'mic_state', enabled: true }); this.notify('ready', '我在听，你可以说话了。');
          if(this.settings.audio?.speed&&this.settings.audio.speed!==1)this.send({action:'media.output.configure',speed:this.settings.audio.speed});
          const active = this.store.data.jobs.filter(j => j.kind !== 'chat' && j.status === 'running');
          if (active.length) this.append(undefined, 'in_progress', `后台仍有 ${active.length} 项任务正在执行，通话重连不影响任务。`);
        }
        break;
      case 'response.audio.started':
        if (!d.turn_id && d.run_id) this.announcementRuns.add(d.run_id);
        break;
      case 'input.transcript.done':
        if (d.text) this.recordTranscript('user',d.text); break;
      case 'output.transcript.done':
        if (d.text) this.recordTranscript('assistant',d.text); break;
      case 'session.delegation.created': this.delegate(d); break;
      case 'session.delegation.cancelled': {
        const id = d.delegation_id; this.cancelled.add(id);
        if (this.jobs.has(id)) this.harness.cancel(this.jobs.get(id));
        for (const [eid, p] of this.pending) if (p.event.delegation_id === id) this.pending.delete(eid);
        break;
      }
      case 'session.thinking.appended': case 'session.commentary.appended': case 'session.instructions.appended':
        this.pending.delete(d.client_event_id || d.event_id); break;
      case 'response.function_call_arguments.done': this.callTool(d); break;
      case 'response.done':
        for (const call of d.response?.output || []) if (call.type === 'function_call') this.callTool(call); break;
      case 'conversation.item.created':
        if (d.item?.call_id && this.toolCalls.has(d.item.call_id)) this.send({ action: 'response.create', response: { call_ids: [d.item.call_id] } });
        break;
    }
  }
  configure() {
    this.personaPending=false;
    const taskContext = this.store.data.jobs.filter(j => j.kind !== 'chat').slice(0, 5).map(j => ({ job_id: j.id,project_id:j.projectId,project_name:j.projectName,revision:j.revision, objective: trim(j.objective, 160), status: j.status, result: j.result ? trim(j.result, 500) : undefined }));
    this.send({ action: 'session.update', session: {
      persona:this.characterPersona(),
      instructions: this.agentPersona() + '只有用户明确要求时才调用 remember_fact。'+(this.settings.customPersona||'')+'\n工作台最近任务（事实资料，可用 read_background_tasks 查最新状态）：' + JSON.stringify(taskContext), tools
    } });
  }
  delegate(d) {
    const id = d.delegation?.id;
    if (!id || !d.objective || this.jobs.has(id) || this.cancelled.has(id)) return;
    try {
      const job = this.harness.start({
        objective: String(d.objective), externalId: id, originSessionId: this.sessionId,
        context: [...(d.context || []),...this.store.data.messages.slice(-8).map(m=>({role:m.role,content:m.text}))].map(x => `${x.role}: ${x.content}`).join('\n'),
        onProgress: (text, job, meaningful) => {
          const now = Date.now(), spoken = meaningful && (!this.lastProgressSpoken || now - this.lastProgressSpoken > 40000);
          if (spoken) this.lastProgressSpoken = now;
          this.append(id, 'in_progress', text, spoken);
        },
        onDone: (status, result) => {
          if (status === 'cancelled') { this.cancelled.add(id); this.send({ action: 'session.delegation.cancel', delegation_id: id }); }
          else this.append(id, status === 'completed' ? 'completed' : 'failed', result);
        }
      });
      this.jobs.set(id, job.id);
      this.append(id,'in_progress',job.status==='queued'?`已排队到项目「${job.projectName}」，前一轮结束后继续，期间可以聊天。`:`已交给本机 DeepSeek Harness，在项目「${job.projectName||'当前项目'}」中处理。`,true);
    } catch (err) { this.append(id, 'failed', err.message); }
  }
  recordTranscript(role,text) {
    this.broadcast({type:'message',message:this.store.message(role,text,'voice')});
    this.harness.desktopBridge?.mirror(this.sessionId,role,text,error=>{
      if(Date.now()-(this.lastDshWarning||0)<60000)return;
      this.lastDshWarning=Date.now();
      this.notify('dsh-sync','DSH 转写同步暂未成功。'+error.message);
    });
  }
  async callTool(d) {
    if (!d.call_id || this.toolCalls.has(d.call_id)) return;
    this.toolCalls.add(d.call_id);
    let output;
    try {
      const args = typeof d.arguments === 'string' ? JSON.parse(d.arguments) : (d.arguments || {});
      if (d.name === 'start_background_task') {
        if (typeof args.objective !== 'string' || !args.objective.trim() || args.objective.length > 12000) throw new Error('任务目标无效');
        const job = this.harness.start({ objective: args.objective,projectId:args.project_id,parentJobId:args.continue_job_id,newProject:args.new_project,projectName:args.project_name,requestId:d.call_id, originSessionId: this.sessionId, context: this.agentPersona() + '\n近期对话：\n' + this.store.data.messages.slice(-8).map(m => m.role + ': ' + m.text).join('\n'),
          onProgress: (text, job, meaningful) => this.reportProgress(text, job, meaningful),
          onDone: (status, result, job) => {
            if (status !== 'cancelled') this.append(undefined, status === 'completed' ? 'completed' : 'failed', `后台任务 ${job.objective} 的真实执行结果：\n${result}`);
          }
        });
        this.toolJobs.add(job.id); output = { submitted: true, job_id: job.id, state: job.status||'running',project_id:job.projectId,project_name:job.projectName,reused:!!job.reused,note: '已真实提交，用户可继续聊天，任务结果随后通知。' };
      } else if(d.name==='search_conversation_memory'){output={records:await this.store.history.search(String(args.query||'').slice(0,160)),source:'本机真实聊天记录'};}
      else if(d.name==='read_agent_status'){const status=this.harness.info?.();output={connected:!!status?.installed,status:status?.status||'unknown',detail:status?.detail||'未能获取 Agent 状态',agents:status?.agents?.map(a=>({id:a.id,name:a.name,available:a.available,status:a.status}))};}
      else if(d.name==='read_projects')output={active_project_id:this.store.data.activeProjectId,projects:this.harness.projects?.snapshot().filter(p=>!p.archived).slice(0,20).map(p=>({project_id:p.id,name:p.name,revision:p.revision,active_tasks:p.activeCount,last_objective:p.lastObjective}))||[]};
      else if (d.name === 'read_background_tasks') output = this.store.data.jobs.filter(j => j.kind !== 'chat').slice(0, 8).map(j => ({ job_id: j.id,project_id:j.projectId,project_name:j.projectName,revision:j.revision, objective: j.objective, status: j.status, detail: j.detail, result: j.result ? trim(j.result, 600) : undefined }));
      else if (d.name === 'cancel_background_task') output = { cancelled: this.harness.cancel(String(args.job_id)) };
      else if (d.name === 'remember_fact') {
        if (typeof args.text !== 'string' || args.text.length > 600) throw new Error('记忆内容应为 1–600 字');
        output = { saved: this.store.memory(args.text) }; this.broadcast({ type: 'memories', memories: this.store.data.memories });
      } else if (d.name === 'read_memories') output = this.store.data.memories;
      else throw new Error('未知工具');
    } catch (err) { output = { error: err.message,code:err.code,candidates:err.candidates,submitted:false }; }
    this.send({ action: 'conversation.item.create', item: { type: 'function_call_output', call_id: d.call_id, output: JSON.stringify(output) } });
  }
  close() {
    if (this.closed) return; this.closed = true; clearInterval(this.heartbeat); clearInterval(this.retry);
    if(this.voiceRequest){clearTimeout(this.voiceRequest.timer);this.voiceRequest.reject(new Error('实时连接已结束'));this.voiceRequest=null;}
    // Ending a conversation detaches reporting; long-running jobs belong to the
    // companion service and keep running until the user explicitly cancels.
    this.pending.clear();
    if (this.upstream.readyState === WebSocket.OPEN) this.upstream.close();
    else if (this.upstream.readyState === WebSocket.CONNECTING) this.upstream.terminate();
    if (this.browser.readyState === WebSocket.OPEN) this.browser.close();
  }
}
