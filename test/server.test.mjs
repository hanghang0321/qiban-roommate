import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import http from 'node:http';

test('loopback service rejects cross-site mutations, invalid tokens, and secret-file access', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'qiban-server-'));
  const fakeEntry = path.join(root,'fake-dsh.mjs'); fs.writeFileSync(fakeEntry, "import fs from 'node:fs';fs.writeFileSync('result.md','test file');console.log('done');");
  const product = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  const child = spawn(process.execPath, ['server.mjs'], { cwd: product, windowsHide:true, env: { ...process.env, DSH_ENTRY:fakeEntry, MOSS_API_KEY:'', QIBAN_PORT:'18790', QIBAN_DATA_ROOT:path.join(root,'data'), QIBAN_WORKSPACE:path.join(root,'jobs') }, stdio:['ignore','pipe','pipe'] });
  t.after(async () => { child.kill(); await new Promise(r => setTimeout(r,200)); fs.rmSync(root,{recursive:true,force:true}); });
  await new Promise((resolve,reject) => { const timer=setTimeout(()=>reject(new Error('startup timeout')),15000); child.stdout.once('data',()=>{clearTimeout(timer);resolve()}); child.once('error',reject); });
  const base='http://127.0.0.1:18790'; const state=await fetch(base+'/api/state').then(r=>r.json());
  assert.equal(state.product,'qiban'); assert.equal(state.settings.hasKey,false);
  let r=await fetch(base+'/api/memories',{method:'POST',headers:{'Content-Type':'application/json'},body:'{"text":"bad"}'}); assert.equal(r.status,403);
  r=await fetch(base+'/api/memories',{method:'POST',headers:{'X-Qiban-Token':state.token,Origin:'https://untrusted.example'},body:'{"text":"bad"}'}); assert.equal(r.status,403);
  r=await fetch(base+'/api/memories',{method:'POST',headers:{'X-Qiban-Token':state.token,'Content-Type':'application/json'},body:'{"text":"喜欢绿茶"}'}); assert.equal(r.status,200);
  r=await fetch(base+'/data/moss-key.dpapi'); assert.equal(r.status,404);
  r=await fetch(base+'/%2e%2e%2fserver.mjs'); assert.equal(r.status,403);
  const hostStatus = await new Promise((resolve,reject) => { const request=http.get(base+'/api/state',{headers:{Host:'untrusted.example'}},response=>{response.resume();resolve(response.statusCode)}); request.on('error',reject); }); assert.equal(hostStatus,403);
  await new Promise(resolve => { const ws=new WebSocket('ws://127.0.0.1:18790/events?token=bad',{origin:base}); ws.on('open',()=>assert.fail('invalid websocket accepted')); ws.on('error',resolve); });
  const fresh=await fetch(base+'/api/state').then(r=>r.json()); assert.equal(fresh.memories.length,1);
  const post = async text => fetch(base+'/api/tasks',{method:'POST',headers:{'Content-Type':'application/json','X-Qiban-Token':state.token},body:JSON.stringify({text})}).then(r=>r.json());
  const first=await post('first file'),second=await post('second file');
  for(let i=0;i<50;i++){const s=await fetch(base+'/api/state').then(r=>r.json());if(s.jobs.every(j=>j.status==='completed'))break;await new Promise(r=>setTimeout(r,100));}
  r=await fetch(`${base}/download/${first.id}/result.md?token=${state.token}`); assert.equal(r.status,200);assert.equal(await r.text(),'test file');
  r=await fetch(`${base}/download/${second.id}/result.md?token=bad`);assert.equal(r.status,403);
  r=await fetch(base+'/api/chat',{method:'POST',headers:{'Content-Type':'application/json','X-Qiban-Token':state.token},body:JSON.stringify({text:'请继续纠正刚才那个项目'})});assert.equal(r.status,410);assert.equal((await r.json()).code,'CHAT_DISABLED');
  assert.equal((await fetch(base+'/api/state').then(r=>r.json())).jobs.length,2);
  r=await fetch(base+'/api/tasks/preview',{method:'POST',headers:{'Content-Type':'application/json','X-Qiban-Token':state.token},body:JSON.stringify({text:'继续刚才那个项目'})});assert.equal((await r.json()).projectId,second.projectId);
});
