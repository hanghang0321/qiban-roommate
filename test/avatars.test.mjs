import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {Avatars} from '../lib/avatars.mjs';

function temp(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'qiban-avatars-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return root;}
const textures=Array.from({length:5},(_,i)=>`大肥鱼.4096/texture_0${i}.png`);
function pack(dir,{extras=true,extraRefs=false}={}){
  fs.mkdirSync(path.join(dir,'大肥鱼.4096'),{recursive:true});
  const refs={Moc:'大肥鱼.moc3',Physics:'大肥鱼.physics3.json',DisplayInfo:'大肥鱼.cdi3.json',Textures:textures};
  if(extraRefs)refs.Expressions=[{Name:'脸红',File:'Exp3/脸红.exp3.json'}];
  fs.writeFileSync(path.join(dir,'大肥鱼.model3.json'),JSON.stringify({Version:3,FileReferences:refs}));
  for(const name of ['大肥鱼.moc3','大肥鱼.physics3.json','大肥鱼.cdi3.json','大肥鱼.png',...textures])fs.writeFileSync(path.join(dir,name),'x');
  if(extras){
    fs.mkdirSync(path.join(dir,'Exp3'));fs.mkdirSync(path.join(dir,'Animation'));
    fs.writeFileSync(path.join(dir,'Exp3','脸红.exp3.json'),'{}');
    fs.writeFileSync(path.join(dir,'Exp3','notes.txt'),'skip me');
    fs.writeFileSync(path.join(dir,'Animation','IDLE.motion3.json'),'{}');
  }
  return path.join(dir,'大肥鱼.model3.json');
}

test('the whale catalog lists the expressions from its runtime manifest',()=>{
  const whale=new Avatars(os.tmpdir()+'/qiban-none').snapshot().items.find(item=>item.id==='whale');
  assert.ok(whale.expressions.length>10);
  assert.ok(whale.expressions.every(e=>/^expressions\/[^/]+\.exp3\.json$/.test(e.File)));
});

test('DeepSeek-chan import keeps the expressions and motions and serves only those files',async t=>{
  const root=temp(t);const avatars=new Avatars(path.join(root,'data'));
  const snap=await avatars.importChan(pack(path.join(root,'pack'),{extraRefs:true}));
  const chan=snap.items.find(item=>item.id==='chan');
  assert.match(chan.model,/^\/avatar-local\/chan\//);
  assert.deepEqual(chan.expressions.map(e=>e.Name),['脸红']);
  assert.deepEqual(Object.keys(chan.motions),['IDLE']);
  assert.ok(await avatars.asset('chan/Exp3/脸红.exp3.json'));
  assert.equal(await avatars.asset('chan/Exp3/notes.txt'),undefined);
  assert.equal(await avatars.asset('chan/Exp3/..\大肥鱼.moc3.exp3.json'),undefined);
  assert.equal(await avatars.asset('chan/../secret.exp3.json'),undefined);
});

test('re-importing DeepSeek-chan replaces the previous copy',async t=>{
  const root=temp(t);const avatars=new Avatars(path.join(root,'data'));
  let chan=(await avatars.importChan(pack(path.join(root,'old'),{extras:false}))).items.find(item=>item.id==='chan');
  assert.deepEqual(chan.expressions,[]);
  chan=(await avatars.importChan(pack(path.join(root,'new')))).items.find(item=>item.id==='chan');
  assert.deepEqual(chan.expressions.map(e=>e.Name),['脸红']);
  assert.deepEqual(fs.readdirSync(path.join(root,'data','live2d')).filter(n=>n.startsWith('deepseek-chan')),['deepseek-chan']);
});

test('an unrecognised DeepSeek-chan pack says where to get the right one',async t=>{
  const root=temp(t);const file=pack(path.join(root,'pack'));
  fs.writeFileSync(file,JSON.stringify({Version:3,FileReferences:{Moc:'other.moc3'}}));
  await assert.rejects(new Avatars(path.join(root,'data')).importChan(file),/作者仓库/);
});
