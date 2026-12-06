import {taskTransition} from './lib/task-status.mjs';
import {fileDiff} from './lib/projects.mjs';
import {validateExperience} from './lib/experience.mjs';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { Store, persona } from './lib/store.mjs';
import { Harness,findHarness } from './lib/harness.mjs';
import { LiveSession } from './lib/live.mjs';
import { readKey, writeKey } from './lib/vault.mjs';
import {defaults,mergeSettings,validateSettings} from './lib/settings.mjs';
import {VoiceService} from './lib/voices.mjs';
import {DesktopBridge} from './lib/dsh-desktop.mjs';
import {Avatars} from './lib/avatars.mjs';
import {roommateName} from './lib/roommates.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const publicRoot = path.join(root, 'public');
const dataRoot = process.env.QIBAN_DATA_ROOT || path.join(root, 'data');
const avatars = new Avatars(dataRoot);
const store = new Store(dataRoot);
try{store.data.experience=validateExperience(undefined,store.data.experience||{});}catch{store.data.experience=validateExperience();}
const keyFile = path.join(dataRoot, 'moss-key.dpapi');
let key = ''; try { key = await readKey(keyFile); } catch { console.warn('本地密钥无法解密，请在设置中重新保存。'); }
const settingsFile = path.join(dataRoot, 'settings.json');
let settings=mergeSettings();
try { settings=validateSettings(defaults,JSON.parse(fs.readFileSync(settingsFile,'utf8'))); } catch {}
const voices=new VoiceService({root:dataRoot,getKey:()=>key});
const token = randomBytes(32).toString('hex');
const clients = new Set(); let live;
const reportStates = new Map();
const broadcast = event => {
  for (const client of clients) if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify(event));
  if(event.type==='agent'&&live?.ready&&!live.closed)live.updatePersona();
  if(event.type==='projects'&&live?.ready&&!live.closed)live.updatePersona();
  if (event.type === 'job' && event.job.kind === 'task'&&!event.silent) {
    const job = event.job, previous = reportStates.get(job.id);
    reportStates.set(job.id, { status: job.status, detail: job.detail });
    // Manual tasks and jobs that outlive an older voice connection report into
    // the currently active companion. Same-session native callbacks own theirs.
    if (live?.ready && !live.closed && job.originSessionId !== live.sessionId) {
      const transition=taskTransition(job,previous);if(transition)live.append(undefined,transition.status,transition.content);else if(job.status==='running'&&previous?.detail!==job.detail)live.reportProgress(job.detail,job,true);
    }
  }
};
const legacyRoots=[path.join(root,'workspace')];try{legacyRoots.push(...JSON.parse(process.env.QIBAN_LEGACY_WORKSPACE_ROOTS||'[]'));}catch{}
const workspace=process.env.QIBAN_WORKSPACE||path.join(root,'workspace');
const desktopBridge=process.env.QIBAN_DSH_SETUP?new DesktopBridge(dataRoot,workspace):null;
const harness = new Harness({store,legacyRoots,workspace,broadcast,desktopBridge});
harness.entry=settings.agent.entry||findHarness();harness.timeoutMs=settings.agent.timeoutMinutes*60000;harness.maxConcurrent=settings.agent.maxConcurrent;harness.drain();
// Tell the room when the DSH desktop app opens or closes, so the "连接 DSH"
// prompt and the companion's Agent status stay accurate without a manual check.
let agentStatus=harness.info().status;
const agentWatch=desktopBridge?setInterval(()=>{const info=harness.info();if(info.status!==agentStatus){agentStatus=info.status;broadcast({type:'agent',harness:info});}},4000):null;agentWatch?.unref?.();
const port = Number(process.env.QIBAN_PORT || 8790);
const origins = new Set([`http://127.0.0.1:${port}`, `http://localhost:${port}`]);
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.moc3': 'application/octet-stream' };
function json(res, code, value) { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(value)); }
async function bytes(req,max=64000){let size=0,chunks=[];for await(const chunk of req){size+=chunk.length;if(size>max)throw new Error('请求内容过大');chunks.push(chunk);}return Buffer.concat(chunks);}
async function body(req) {
  let bytes = 0, chunks = [];
  for await (const chunk of req) { bytes += chunk.length; if (bytes > 64000) throw new Error('请求内容过长'); chunks.push(chunk); }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}
const runtimePersona=()=>persona({...store.data,agentConnected:harness.info().installed});
const state = () => ({ product: 'qiban', token, ...store.data, roommateName:roommateName(store.data), avatars:avatars.snapshot(), harness: harness.info(), projects:harness.projects.snapshot(), settings: { ...settings, hasKey: !!key }, liveConnected: !!live && !live.closed });
const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' ws://127.0.0.1:* ws://localhost:*; media-src 'self' blob:; worker-src 'self' blob:; frame-ancestors 'none'");
  if (!origins.has('http://' + req.headers.host)) { json(res, 403, { error: '无效主机' }); return; }
  if (req.headers.origin && !origins.has(req.headers.origin)) { json(res, 403, { error: '拒绝跨站请求' }); return; }
  const url = new URL(req.url, 'http://localhost');
  try {
    if(url.pathname.startsWith('/avatar-local/')){
      const file=req.method==='GET'&&await avatars.asset(decodeURIComponent(url.pathname.slice(14)));
      if(!file)return json(res,404,{error:'未导入该本地角色资源'});
      const stat=await fs.promises.stat(file);
      res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Content-Length':stat.size,'Cache-Control':'no-store'});
      fs.createReadStream(file).pipe(res);return;
    }
    if(url.pathname.startsWith('/voice-audio/')){
      if(req.method!=='GET'||url.searchParams.get('token')!==token)return json(res,403,{error:'音频令牌无效'});
      const asset=voices.asset(url.pathname.split('/')[2]);if(!asset)return json(res,404,{error:'音频不存在'});
      res.writeHead(200,{'Content-Type':asset.mime,'Content-Length':asset.size,'Cache-Control':'private, max-age=3600','Content-Disposition':`${url.searchParams.has('download')?'attachment':'inline'}; filename*=UTF-8''${encodeURIComponent(asset.name+'.'+asset.format)}`});fs.createReadStream(asset.path).pipe(res);return;
    }
    if (url.pathname.startsWith('/download/')) {
      if (req.method !== 'GET' || url.searchParams.get('token') !== token) return json(res, 403, { error: '下载令牌无效' });
      const parts = url.pathname.split('/').slice(2).map(decodeURIComponent);
      const jobId = parts.shift();
      const job = store.data.jobs.find(j => j.id === jobId);
      const relative = parts.join('/');
      if (!job?.files?.some(f => f.name === relative)) return json(res, 404, { error: '没有这个任务文件' });
      const base = await fs.promises.realpath(job.artifactRoot||job.workspace);
      const file = await fs.promises.realpath(path.resolve(base, relative));
      if (!file.startsWith(base + path.sep)) return json(res, 403, { error: '拒绝访问' });
      const stat = await fs.promises.stat(file);
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': stat.size, 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(path.basename(file))}` });
      fs.createReadStream(file).pipe(res); return;
    }
    if (url.pathname.startsWith('/api/')) {
      if (req.method === 'GET' && url.pathname === '/api/state') return json(res, 200, state());
      if (req.method !== 'POST' || req.headers['x-qiban-token'] !== token) return json(res, 403, { error: '请求令牌无效，请刷新页面' });
      if(url.pathname==='/api/voices/clone'){
        const data=await bytes(req,11*1024*1024),form=await new Request('http://localhost',{method:'POST',headers:{'Content-Type':req.headers['content-type']||''},body:data}).formData();
        const sample=form.get('audio_sample');if(!sample||typeof sample==='string')throw new Error('请选择参考音频');
        return json(res,200,await voices.create({bytes:Buffer.from(await sample.arrayBuffer()),filename:sample.name,name:form.get('name')||'',requestId:form.get('requestId')}));
      }
      const b = await body(req);
      switch (url.pathname) {
        case '/api/agent/connect':await desktopBridge?.prepare(); // Fall through to publish the new status.
        case '/api/agent/check':{harness.agentCache=null;harness.entry=settings.agent.entry||findHarness();const info=harness.info();broadcast({type:'agent',harness:info});return json(res,200,info);}
        case '/api/agent/organize':{
          if(!desktopBridge)throw new Error('请从栖伴桌面版整理 DSH 会话');
          const result=await desktopBridge.organize();
          if(result.status!=='organized')throw new Error(result.text||'暂时无法整理，请重新打开 DSH 后重试');
          return json(res,200,result);
        }
        case '/api/projects/select':{const result=harness.projects.select(b.id);live?.updatePersona();return json(res,200,result);}
        case '/api/projects/update':{const result=harness.projects.update(b.id,b);live?.updatePersona();return json(res,200,result);}
        case '/api/projects/restore':return json(res,200,harness.projects.restore(b.jobId));
        case '/api/tasks/file-diff':{const job=store.data.jobs.find(j=>j.id===b.jobId);if(!job)throw new Error('任务不存在');return json(res,200,fileDiff(harness.workspace,job,String(b.name)));}
        case '/api/tasks/preview':{const decision=harness.projects.route({objective:b.text||'',projectId:b.projectId,parentJobId:b.parentJobId,newProject:b.newProject,projectName:b.projectName});return json(res,200,{...decision,agentId:'dsh',agentName:'DeepSeek Harness'});}
        case '/api/experience':{
          const previous=store.data.experience.room.avatar;
          if(b.room?.avatar&&!avatars.snapshot().items.some(a=>a.id===b.room.avatar&&a.model))throw new Error('请先导入此角色');
          store.data.experience=validateExperience(store.data.experience,b);store.save();
          if(store.data.experience.room.avatar!==previous){
            live?.updatePersona();
            broadcast({type:'roommate',roommateName:roommateName(store.data),avatar:store.data.experience.room.avatar});
          }
          return json(res,200,store.data.experience);
        }
        case '/api/setup/moss':{
          if(typeof b.key!=='string'||!/^sk-[A-Za-z0-9_-]{10,200}$/.test(b.key.trim()))throw new Error('请完整粘贴以 sk- 开头的 MOSS API Key');
          const candidate=b.key.trim();
          const response=await fetch('https://api.mosi.cn/v1/audio/voices?limit=1',{headers:{Authorization:'Bearer '+candidate},signal:AbortSignal.timeout(12000)}).catch(()=>null);
          if(!response)throw new Error('暂时连不上 MOSS。请检查网络后重试。');
          await response.body?.cancel();
          if(!response.ok)throw new Error([401,403].includes(response.status)?'MOSS 拒绝了这个密钥。请到 MOSS 官网新建或复制正确的 Key。':`MOSS 暂时无法验证（HTTP ${response.status}）。请稍后重试。`);
          await writeKey(keyFile,candidate);key=candidate;
          broadcast({type:'settings',name:store.data.name,roommateName:roommateName(store.data),settings:{...settings,hasKey:true}});
          return json(res,200,{hasKey:true});
        }
        case '/api/voices/list':return json(res,200,await voices.list(b));
        case '/api/voices/library':return json(res,200,voices.snapshot());
        case '/api/voices/preview':return json(res,200,await voices.preview(b));
        case '/api/voices/design':return json(res,200,await voices.design(b));
        case '/api/voices/save-design':return json(res,200,await voices.saveDesign(b));
        case '/api/voices/dialogue':return json(res,200,await voices.dialogue(b));
        case '/api/voices/favorite':return json(res,200,voices.favorite(b.id,!!b.on));
        case '/api/settings': {
          const updated=validateSettings(settings,b);
          if(updated.agent.entry&&updated.agent.entry!==settings.agent.entry&&(!fs.existsSync(updated.agent.entry)||!fs.statSync(updated.agent.entry).isFile()))throw new Error('没有找到该 DSH 入口文件');
          const candidateKey=typeof b.key==='string'?b.key.trim():key;if(typeof b.key==='string'&&candidateKey&&!/^sk-[A-Za-z0-9_-]{10,200}$/.test(candidateKey))throw new Error('Key 格式不正确');
          if(typeof b.voice==='string'&&b.voice){
            if(live?.ready&&!live.closed&&candidateKey===key)await live.requestVoice(b.voice);else{try{await voices.checkLive(b.voice,candidateKey);broadcast({type:'voice-status',id:b.voice,ok:true});}catch(error){if(/voice/.test(error.code||''))broadcast({type:'voice-status',id:b.voice,ok:false,reason:error.code});throw error;}}
          }
          if (typeof b.key === 'string') { const next = b.key.trim(); if (next && !/^sk-[A-Za-z0-9_-]{10,200}$/.test(next)) throw new Error('Key 格式不正确'); await writeKey(keyFile, next); key = next; }
          const old=settings;settings=updated;
          if (typeof b.name === 'string') store.data.name = b.name.trim().slice(0, 20) || '小栖';
          fs.writeFileSync(settingsFile, JSON.stringify(settings, null, 2)); store.save();
          harness.entry=settings.agent.entry||findHarness();harness.timeoutMs=settings.agent.timeoutMinutes*60000;harness.maxConcurrent=settings.agent.maxConcurrent;harness.drain();broadcast({type:'agent',harness:harness.info()});
          live?.applySettings(settings,old);
          broadcast({ type: 'settings', name: store.data.name,roommateName:roommateName(store.data),settings:{...settings,hasKey:!!key} }); return json(res, 200, { saved: true, hasKey: !!key,settings:{...settings,hasKey:!!key} });
        }
        case '/api/mode':
          if (!['company','focus','evening'].includes(b.mode)) throw new Error('无效模式');
          store.data.mode = b.mode; store.save(); live?.updatePersona(); return json(res, 200, { mode: b.mode });
        case '/api/chat':return json(res,410,{error:'文字闲聊已关闭。请使用语音陪伴，或在任务框把任务交给 DSH。',code:'CHAT_DISABLED'});
        case '/api/tasks':
          if (typeof b.text !== 'string' || !b.text.trim() || b.text.length > 12000) throw new Error('请填写 1–12000 字的任务');
          { const job = harness.start({ objective:b.text.trim(),context:runtimePersona(),projectId:b.projectId,parentJobId:b.parentJobId,newProject:b.newProject,projectName:b.projectName,requestId:b.requestId,agentId:b.agentId });
          return json(res, 200, job); }
        case '/api/cancel': return json(res, 200, { cancelled: harness.cancel(String(b.id)) });
        case '/api/memory/search':return json(res,200,{records:await store.history.search(String(b.query||'').slice(0,160))});
        case '/api/memories':
          if (typeof b.text !== 'string' || b.text.length > 600) throw new Error('记忆最多 600 字');
          store.memory(b.text); broadcast({ type: 'memories', memories: store.data.memories }); live?.updatePersona(); return json(res, 200, { saved: true });
        case '/api/memories/delete':
          store.data.memories = store.data.memories.filter(m => m.id !== b.id); store.save(); broadcast({ type: 'memories', memories: store.data.memories }); live?.updatePersona(); return json(res, 200, { deleted: true });
        case '/api/history/clear': store.data.messages = [];store.history.clear(); store.save(); broadcast({ type: 'history-cleared' }); return json(res, 200, { cleared: true });
        default: return json(res, 404, { error: '接口不存在' });
      }
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: '不支持的方法' });
    const pathname = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    const file = path.resolve(publicRoot, '.' + pathname);
    if (!file.startsWith(publicRoot + path.sep)) return json(res, 403, { error: '拒绝访问' });
    const stat = await fs.promises.stat(file);
    if (!stat.isFile()) return json(res, 404, { error: '文件不存在' });
    res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'Content-Length': stat.size, 'Cache-Control': pathname.includes('/character/') || pathname.includes('/vendor/') ? 'public, max-age=86400' : 'no-cache' });
    if (req.method === 'HEAD') res.end(); else fs.createReadStream(file).pipe(res);
  } catch (error) { if (!res.headersSent) json(res, error.code === 'ENOENT' ? 404 : 400, { error: error.code === 'ENOENT' ? '文件不存在' : error.message,code:error.code,candidates:error.candidates }); else res.destroy(); }
});
const wsServer = new WebSocketServer({ noServer: true, maxPayload: 2 * 1024 * 1024 });
server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, 'http://localhost');
  if (!origins.has(req.headers.origin) || url.searchParams.get('token') !== token || !['/events','/live'].includes(url.pathname)) { socket.destroy(); return; }
  wsServer.handleUpgrade(req, socket, head, ws => {
    if (url.pathname === '/events') { clients.add(ws); ws.on('close', () => clients.delete(ws)); return; }
    // A reconnect can arrive before the previous browser socket's close event
    // was processed. Its owner is gone, so end it and resume its session.
    if (live && !live.closed && live.browser.readyState !== WebSocket.OPEN) live.close();
    if (!key || (live && !live.closed)) { ws.send(JSON.stringify({ action: 'qiban.status', data: { status: 'error', code: !key ? 'MOSS_KEY_MISSING' : 'LIVE_BUSY', text: !key ? '还没有 MOSS Key，语音没有开始。点房间顶部「设置语音」，粘贴 MOSS API Key 并验证。' : '已有一个语音通话在进行。请先在原窗口结束通话，再重新开始。' } })); ws.close(); return; }
    const resumeSessionId=url.searchParams.get('resume')==='1'?live?.sessionId:undefined;
    live = new LiveSession({ browser: ws, key, store, harness, broadcast, settings,resumeSessionId,onVoiceStatus:event=>{
      if(!event.id)return;voices.compatibility(event.id,event.ok,event.reason||'');broadcast({type:'voice-status',...event});
      if(event.fallback&&settings.voice===event.id){settings={...settings,voice:event.fallback};fs.writeFileSync(settingsFile,JSON.stringify(settings,null,2));broadcast({type:'settings',name:store.data.name,roommateName:roommateName(store.data),settings:{...settings,hasKey:!!key}});}
    } });
  });
});
export const ready=new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',()=>{const actual=server.address().port;origins.clear();origins.add(`http://127.0.0.1:${actual}`);origins.add(`http://localhost:${actual}`);console.log(`栖伴已启动：http://127.0.0.1:${actual}`);resolve({port:actual,settings,dataRoot,workspace:harness.workspace});});});
server.on('error', err => { console.error(err.code === 'EADDRINUSE' ? `端口 ${port} 已占用，请打开已有页面或设置 QIBAN_PORT` : err.message); process.exitCode = 1; });
export function shutdown(){clearInterval(agentWatch);live?.close();harness.close();for(const c of clients)c.close();wsServer.close();server.close();}
export function runningCount(){return harness.running.size+harness.pending.size;}
export function importAvatar(type,file){return type==='core'?avatars.importCore(file):avatars.importChan(file);}
export function downloadAvatar(options){return avatars.downloadChan(options);}
process.on('SIGINT',()=>{shutdown();setTimeout(()=>process.exit(0),1500).unref();});process.on('SIGTERM',()=>{shutdown();setTimeout(()=>process.exit(0),1500).unref();});

export function projectFolder(id){const p=harness.projects.get(id);if(!p)throw new Error('项目不存在');return harness.projects.safeRoot(p.workspace);}
