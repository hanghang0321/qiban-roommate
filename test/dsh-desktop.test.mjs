import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {Harness} from '../lib/harness.mjs';
import {Store} from '../lib/store.mjs';
import {DesktopBridge} from '../lib/dsh-desktop.mjs';

function temp(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'qiban-dsh-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:12,retryDelay:200}));return root;}
function fakeBridge(handler){
  const requests=[];
  return {requests,status:()=>({installed:true,ready:true}),send:async(request,options)=>{requests.push(request);return handler(request,options);}};
}
const run=(h,options)=>new Promise(resolve=>h.start({...options,onDone:(status,result,job)=>resolve({status,result,job})}));

test('follow-up tasks in the same project continue its DSH session',async t=>{
  const root=temp(t);let n=0;
  const bridge=fakeBridge(async request=>({status:'completed',text:'完成',sessionId:request.sessionId||'dsh-session-'+(++n)}));
  const h=new Harness({store:new Store(path.join(root,'data')),workspace:path.join(root,'work'),broadcast:()=>{},desktopBridge:bridge});
  const first=await run(h,{objective:'做一个旅行清单网页',newProject:true,projectName:'旅行清单'});
  assert.equal(first.status,'completed');assert.equal(first.job.dshSessionId,'dsh-session-1');
  const second=await run(h,{objective:'把标题改成蓝色',projectId:first.job.projectId});
  assert.equal(bridge.requests[1].sessionId,'dsh-session-1');
  assert.equal(second.job.dshSessionId,'dsh-session-1');
  const other=await run(h,{objective:'另起一个记账项目',newProject:true,projectName:'记账'});
  assert.equal(bridge.requests[2].sessionId,undefined);assert.equal(other.job.dshSessionId,'dsh-session-2');
});

test('a cancel that DSH does not confirm in time is reported as cancelled, not failed',async t=>{
  const root=temp(t);
  const bridge=fakeBridge((request,{signal})=>new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>setTimeout(()=>reject(new Error('已请求停止。请在 DSH 桌面端查看任务状态。')),20))));
  const h=new Harness({store:new Store(path.join(root,'data')),workspace:path.join(root,'work'),broadcast:()=>{},desktopBridge:bridge});
  const done=run(h,{objective:'写一份很长的报告',newProject:true});
  await new Promise(r=>setTimeout(r,30));
  h.cancel([...h.running.keys()][0]);
  const outcome=await done;
  assert.equal(outcome.status,'cancelled');assert.match(outcome.result,/DSH/);
});

test('a DSH failure without text still tells the user where to look next',async t=>{
  const root=temp(t);
  const h=new Harness({store:new Store(path.join(root,'data')),workspace:path.join(root,'work'),broadcast:()=>{},desktopBridge:fakeBridge(async()=>({status:'failed',sessionId:'s1'}))});
  const outcome=await run(h,{objective:'生成海报',newProject:true});
  assert.equal(outcome.status,'failed');assert.match(outcome.result,/DSH 桌面端/);assert.match(outcome.job.detail,/重试/);
});

test('a timed out DSH task is failed with a timeout message even if DSH confirms the stop',async t=>{
  const root=temp(t);
  const bridge=fakeBridge((request,{signal,timeout})=>new Promise(resolve=>setTimeout(()=>resolve({status:'cancelled',text:'任务已停止',sessionId:'s'}),timeout+30)));
  const h=new Harness({store:new Store(path.join(root,'data')),workspace:path.join(root,'work'),broadcast:()=>{},desktopBridge:bridge,timeoutMs:120});
  const outcome=await run(h,{objective:'慢任务',newProject:true});
  assert.equal(outcome.status,'failed');assert.match(outcome.result,/执行超过/);
});

test('voice transcripts wait while DSH is closed and are written in order once it opens',async t=>{
  const root=temp(t);
  const bridge=new DesktopBridge(path.join(root,'data'),path.join(root,'work'));
  let ready=false;const sent=[],errors=[];
  bridge.ready=()=>ready;
  bridge.prepare=()=>{throw new Error('must not launch DSH for a transcript');};
  bridge.send=async request=>{sent.push(request.role+':'+request.text);return {status:'recorded'};};
  await bridge.mirror('s','user','你好',e=>errors.push(e.message));
  await bridge.mirror('s','assistant','我在',e=>errors.push(e.message));
  assert.deepEqual(sent,[]);assert.match(errors[0],/DSH 桌面端没有打开/);
  ready=true;
  await bridge.mirror('s','user','第三句',e=>errors.push(e.message));
  assert.deepEqual(sent,['user:你好','assistant:我在','user:第三句']);
  assert.equal(bridge.backlog.length,0);
});
