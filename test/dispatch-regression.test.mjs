import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {Harness} from '../lib/harness.mjs';import {Store} from '../lib/store.mjs';import {agentInvocation} from '../lib/agents.mjs';
test('DSH handles an existing project and ignores legacy alternate providers',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'qiban-routing-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const entry=path.join(root,'dsh.mjs');
 fs.writeFileSync(entry,'');
 const h=new Harness({store:new Store(path.join(root,'data')),workspace:path.join(root,'work'),entry,broadcast:()=>{}});
 h.run=record=>{record.job.status='completed';};
 const project=h.projects.resolve({objective:'project',newProject:true}).project;
 project.agentId='codex';
 assert.equal(h.start({objective:'fix existing',projectId:project.id}).agentId,'dsh');
 assert.equal(h.start({objective:'fix again',projectId:project.id,agentId:'hermes'}).agentId,'dsh');
 assert.equal(project.agentId,'dsh');
});
test('all eight Agent families have explicit invocation adapters without shell command strings',t=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'qiban-adapters-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));for(const id of ['dsh','codex','claude','hermes','kimi','workbuddy','minimax','openclaw']){const invocation=agentInvocation({id,launch:{executable:'agent.exe',node:false}},{cwd:root,root,task:'task "quoted"',patchFile:path.join(root,'runtime.yml')});assert.equal(typeof invocation.command,'string',id);assert.ok(Array.isArray(invocation.args),id);assert.ok(!invocation.args.some(a=>String(a).includes('dangerously')),id);}});
