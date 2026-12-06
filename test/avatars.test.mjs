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

// A stand-in for GitHub: the repository tree plus raw files.
function fakeGitHub(files,{tree=true,status={}}={}){
  const requested=[];
  const fetch=async url=>{
    requested.push(url);
    if(url.includes('api.github.com')){
      if(!tree)return new Response('limited',{status:403});
      return Response.json({tree:Object.entries(files).map(([path,data])=>({type:'blob',path,size:Buffer.byteLength(data.body??data)}))});
    }
    const name=decodeURIComponent(url.split('/main/')[1]);
    if(status[name])return new Response('',{status:status[name]});
    const entry=files[name];if(entry===undefined)return new Response('',{status:404});
    const body=entry.body??entry;return new Response(body,{headers:{'content-length':String(entry.length??Buffer.byteLength(body))}});
  };
  return {fetch,requested};
}
const goodPack=()=>({
  '大肥鱼.model3.json':JSON.stringify({Version:3,FileReferences:{Moc:'大肥鱼.moc3',Physics:'大肥鱼.physics3.json',DisplayInfo:'大肥鱼.cdi3.json',Textures:textures}}),
  '大肥鱼.moc3':'m','大肥鱼.physics3.json':'{}','大肥鱼.cdi3.json':'{}','大肥鱼.png':'p',
  ...Object.fromEntries(textures.map(t=>[t,'t'])),
  'Exp3/脸红.exp3.json':'{}','Animation/IDLE.motion3.json':'{}','README.md':'使用须知',
  'Exp3/../../evil.exp3.json':'{}','../outside.txt':'x','大肥鱼.vtube.json':'{}'
});

test('one-click DeepSeek-chan download installs only the expected files',async t=>{
  const root=temp(t);const avatars=new Avatars(path.join(root,'data'));const progress=[];
  const github=fakeGitHub(goodPack());
  const snap=await avatars.downloadChan({fetch:github.fetch,onProgress:p=>progress.push(p.phase)});
  const chan=snap.items.find(item=>item.id==='chan');
  assert.match(chan.model,/^\/avatar-local\/chan\//);
  assert.deepEqual(chan.expressions.map(e=>e.Name),['脸红']);
  assert.ok(!github.requested.some(url=>/evil|outside|vtube/.test(decodeURIComponent(url))));
  assert.ok(!fs.existsSync(path.join(root,'evil.exp3.json'))&&!fs.existsSync(path.join(root,'data','outside.txt')));
  assert.deepEqual([...new Set(progress)],['download','install','done']);
  assert.deepEqual(fs.readdirSync(path.join(root,'data','live2d')),['deepseek-chan']);
});

test('the download still works without the GitHub API, just without extras',async t=>{
  const root=temp(t);
  const snap=await new Avatars(path.join(root,'data')).downloadChan({fetch:fakeGitHub(goodPack(),{tree:false}).fetch});
  assert.deepEqual(snap.items.find(item=>item.id==='chan').expressions,[]);
});

test('a truncated or oversized download is rejected and leaves nothing behind',async t=>{
  const root=temp(t);const avatars=new Avatars(path.join(root,'data'));
  const pack=goodPack();
  const short=fakeGitHub(pack);const fetchShort=async url=>{const r=await short.fetch(url);return url.includes('moc3')&&!url.includes('api')?new Response('',{status:200}):r;};
  await assert.rejects(avatars.downloadChan({fetch:fetchShort}),/不完整/);
  const big={...pack,'Exp3/大.exp3.json':{body:'{}',length:5*1024*1024}};
  await assert.rejects(avatars.downloadChan({fetch:fakeGitHub(big).fetch}),/过大/);
  await assert.rejects(avatars.downloadChan({fetch:fakeGitHub(pack,{status:{'大肥鱼.moc3':429}}).fetch}),/手动导入/);
  assert.ok(!fs.existsSync(path.join(root,'data','live2d','deepseek-chan')));
  assert.deepEqual(fs.readdirSync(path.join(root,'data','live2d')).filter(n=>n.startsWith('download-')),[]);
});

test('the bundled Cubism Core is used first, user-picked and N.E.K.O copies are fallbacks',async t=>{
  const root=temp(t);
  const bundled=path.join(root,'bundled','live2dcubismcore.min.js');
  const neko=path.join(root,'neko','live2dcubismcore.min.js');
  for(const file of [bundled,neko]){fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,'var Live2DCubismCore;');}
  const saved={b:process.env.QIBAN_BUNDLED_CUBISM_CORE,n:process.env.QIBAN_LOCAL_CUBISM_CORE};
  t.after(()=>{for(const [k,v] of [['QIBAN_BUNDLED_CUBISM_CORE',saved.b],['QIBAN_LOCAL_CUBISM_CORE',saved.n]])if(v===undefined)delete process.env[k];else process.env[k]=v;});
  process.env.QIBAN_BUNDLED_CUBISM_CORE=bundled;process.env.QIBAN_LOCAL_CUBISM_CORE=neko;
  const avatars=new Avatars(path.join(root,'data'));
  assert.equal(await avatars.asset('core.js'),bundled);
  const snapshot=avatars.snapshot();
  assert.equal(snapshot.core,true);
  assert.match(snapshot.coreNotice.credit,/Live2D Inc/);
  fs.rmSync(bundled);
  assert.equal(avatars.core(),neko);
  fs.rmSync(neko);
  assert.equal(avatars.core(),undefined);
});
