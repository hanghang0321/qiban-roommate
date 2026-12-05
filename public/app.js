import {createAgentUI} from './agent-ui.js';
import {createExperience} from './experience.js';
import { RoomAudio } from './audio.js';
import { Character } from './character.js';
import {createAvatarPicker} from './avatars.js';
import {createSetup} from './setup.js';
import { createSettings } from './settings-ui.js';
import { createVoiceWorkshop } from './voices-ui.js';
const $ = id => document.getElementById(id);
const icons = {
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M19 5l-1.5 1.5M6.5 17.5 5 19"/>',
  expand:'<path d="M8 3H3v5M16 3h5v5M3 16v5h5M21 16v5h-5"/>',
  home:'<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z"/>',
  layers:'<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/>',
  book:'<path d="M12 5v16M12 5C8 2 4 3 2 4v15c3-1 6-1 10 2 4-3 7-3 10-2V4c-3-1-6-2-10 1Z"/>',
  settings:'<circle cx="12" cy="12" r="3"/><path d="m9 3-1 3-3 1-2 3 2 2-1 4 3 2 3-1 3 3 3-2 1-3 3-1v-4l-3-1-1-3-4-1Z"/>',
  coffee:'<path d="M4 8h12v7a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5ZM16 9h2a3 3 0 0 1 0 6h-2M7 3v2M11 2v3M15 3v2"/>',
  focus:'<path d="M8 3H3v5M16 3h5v5M3 16v5h5M21 16v5h-5"/><circle cx="12" cy="12" r="3"/>',
  moon:'<path d="M20 14A8 8 0 0 1 10 4 8 8 0 1 0 20 14Z"/>',
  wave:'<path d="M3 10v4M7 6v12M12 3v18M17 6v12M21 10v4"/>',
  speaker:'<path d="m11 5-5 4H3v6h3l5 4V5ZM15 8a6 6 0 0 1 0 8M18 5a10 10 0 0 1 0 14"/>',
  mic:'<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8"/>',
  camera:'<path d="M3 7h4l2-3h6l2 3h4v13H3Z"/><circle cx="12" cy="13" r="4"/>',
  screen:'<rect x="3" y="3" width="18" height="13" rx="2"/><path d="M12 16v5M8 21h8M9 9l3-3 3 3M12 6v7"/>',
  more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  spark:'<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3Z"/>',
  arrow:'<path d="M12 19V5m-6 6 6-6 6 6"/>',
  plus:'<path d="M12 5v14M5 12h14"/>', close:'<path d="m6 6 12 12M6 18 18 6"/>'
};
document.querySelectorAll('[data-icon]').forEach(el => el.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[el.dataset.icon] || ''}</svg>`);
let state, events, liveSocket, audio, voiceBusy = false, voiceActive = false, mediaStream, mediaTimer, mediaSource, toastTimer;
const mediaFeeds=new Map();let videoOptions={maxLongSide:512,jpegQuality:.75,intervalMs:1000,focus:'auto'};
let wantVoice = false, reconnectAttempts = 0, reconnectTimer, reconnectInFlight = false, micMutedWanted = false;
const experience=createExperience({toast,onTasks:()=>tab('tasks'),persist:patch=>api('experience',patch),onVoiceState:value=>{voiceMood=value;roommateState();}});
let voiceMood='idle';
// The roommate's ongoing state: the call state while talking, otherwise
// "thinking" while a DSH task runs, otherwise idle.
function roommateState(){const inCall=['listening','speaking'].includes(voiceMood);const busy=state?.jobs?.some(j=>j.kind!=='chat'&&['running','queued'].includes(j.status));character.setState(inCall?voiceMood:busy?'thinking':'idle');}
const welcomeTemplate=$('welcome').cloneNode(true);
let followingMessages=true,sendingInput=false;
const character = new Character();
const avatarPicker=createAvatarPicker({character,toast,persist:patch=>api('experience',patch)});
const voiceWorkshop=createVoiceWorkshop({getState:()=>state,api,getAudio:()=>audio,toast});
window.addEventListener('qiban:open-voices',()=>voiceWorkshop.open().catch(e=>toast(e.message)));
$('voices-nav').onclick=()=>voiceWorkshop.open().catch(e=>toast(e.message));
const settingsUI=createSettings({getState:()=>state,api,getAudio:()=>audio,toast,onSaved:()=>setName(state.roommateName||state.name)});
const setup=createSetup({api,getState:()=>state,onChange:()=>{renderSetup();agentUI.render();},onDone:(done,origin)=>{
  if(done==='moss'){if(origin==='voice')startVoice();else toast('MOSS 已连接。点「开始语音」就能和室友说话。');}
  if(done==='dsh')toast(origin==='task'?'DSH 已连接。再点一次「交给 DSH」提交刚才的任务。':'DSH 已连接。在任务框写下要做的事，点「交给 DSH」。');
}});
window.addEventListener('qiban:open-agent-settings',()=>setup.open('dsh',{from:'top'}));
const agentUI=createAgentUI({getState:()=>state,api,toast,compose,showTasks:()=>tab('tasks')});
window.qibanDesktop?.onEvent(name=>{if(name==='audio-settings')openSettings();if(['end-call','hide'].includes(name))endVoice();});
function toast(text) { $('toast').textContent = text; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').hidden = true, 6000); }
async function api(route, body = {}) {
  const response = await fetch('/api/' + route, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Qiban-Token': state.token }, body: JSON.stringify(body),keepalive:route==='experience' });
  const data = await response.json(); if (!response.ok) {const error=new Error(data.error||'操作失败');error.code=data.code;error.candidates=data.candidates;throw error;} return data;
}
const time = at => new Date(at).toLocaleTimeString('zh-CN', { timeZone:'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hour12: false });
function clock() { $('clock').textContent = new Date().toLocaleString('zh-CN', { timeZone:'Asia/Shanghai', month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false }).replaceAll('/','.'); }
clock(); setInterval(clock, 30000);
function setName(name) { $('typing').querySelector('small').textContent=name+'正在想怎么说…'; $('panel-name').textContent = $('character-name').textContent = name; }
function renderSetup(){
  const moss=!state.settings.hasKey;
  const dsh=state.harness.status!=='connected'&&!!window.qibanDesktop;
  $('setup-moss-open').hidden=!moss;$('setup-moss-open').onclick=()=>setup.open('moss',{from:'top'});
  $('setup-dsh-open').hidden=!dsh;$('setup-dsh-open').onclick=()=>setup.open('dsh',{from:'top'});
  document.body.dataset.mossReady=String(!moss);$('connection-summary').textContent=connectionSummary();document.body.dataset.dshReady=String(!dsh);
  if(!voiceActive&&!wantVoice){idlePresence();experience.setVoiceState('idle');}
}
function connectionSummary(){return (state.settings.hasKey?'语音已设置':'语音未设置')+' · '+(state.harness.status==='connected'?'DSH 已连接':state.harness.installed?'DSH 未连接':'未发现 DSH');}
function idlePresence(){
  if(!state.settings.hasKey)return presence('语音还没设置','点「开始语音」，按提示粘贴 MOSS Key 就能说话。');
  presence('在这里陪你',state.harness.status==='connected'||state.harness.installed&&!window.qibanDesktop?'点「开始语音」聊天，或在右侧把任务交给 DSH。':'语音可以直接用；要交任务，先点顶部「连接 DSH」。');
}
function message(item) {
  if (state.messages.some(m => m.id === item.id)) return;
  state.messages.push(item); renderMessage(item);
}
function renderMessage(item) {
  const nearBottom=followingMessages||$('messages').scrollHeight-$('messages').scrollTop-$('messages').clientHeight<70;
  $('welcome')?.remove();
  const node = document.createElement('article'); node.className = 'message ' + item.role;
  const meta = document.createElement('div'); meta.className = 'message-meta';
  const who = document.createElement('span'); who.textContent = item.role === 'user' ? '你' : state.name;
  const at = document.createElement('time'); at.textContent = time(item.at) + (item.source === 'voice' ? ' · 语音' : ''); meta.append(who, at);
  const copy=document.createElement('button');copy.className='copy-message';copy.textContent='复制';copy.title='复制这条消息';copy.onclick=()=>navigator.clipboard.writeText(item.text).then(()=>toast('消息已复制')).catch(()=>toast('复制失败，请选择文本复制'));meta.append(copy);
  const body = document.createElement('div'); body.className = 'message-body'; body.textContent = item.text; node.append(meta, body); $('messages').append(node);
  if(nearBottom){$('messages').scrollTop=$('messages').scrollHeight;followingMessages=true;}else $('jump-latest').hidden=false;
}
function restoreHistory(){ $('messages').replaceChildren();followingMessages=true;if(state.messages.length)state.messages.forEach(renderMessage);else $('messages').append(welcomeTemplate.cloneNode(true));$('jump-latest').hidden=true;}
$('messages').addEventListener('scroll',()=>{followingMessages=$('messages').scrollHeight-$('messages').scrollTop-$('messages').clientHeight<70;$('jump-latest').hidden=followingMessages;});
$('jump-latest').onclick=()=>{followingMessages=true;$('messages').scrollTop=$('messages').scrollHeight;$('jump-latest').hidden=true;};
function tab(name) {document.body.classList.toggle('show-agent',name==='tasks');
  document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('selected', b.dataset.tab === name));
  ['chat','tasks','memories'].forEach(n => $(n + '-panel').hidden = n !== name);
  $('room-nav').classList.toggle('active', name === 'chat'); $('tasks-nav').classList.toggle('active', name === 'tasks'); $('memory-nav').classList.toggle('active', name === 'memories');
}
document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => tab(b.dataset.tab));
$('room-nav').onclick = () => tab('chat'); $('tasks-nav').onclick = () => tab('tasks'); $('memory-nav').onclick = () => tab('memories');
function compose() { tab('chat');agentUI.mode(true);$('input').focus(); }
$('new-task').onclick=compose;
function renderJobs(){experience.jobs(state.jobs);agentUI.render();roommateState();}
function renderMemories() {
  $('memories').replaceChildren();
  if (!state.memories.length) { const empty = document.createElement('div'); empty.className = 'empty-state'; empty.textContent = '这里还空着。\n你想让我记住什么？'; $('memories').append(empty); }
  for (const memory of state.memories) {
    const el = document.createElement('article'); el.className = 'memory'; const star = document.createElement('span'); star.textContent = '✧';
    const p = document.createElement('p'); p.textContent = memory.text;
    const at = document.createElement('small'); at.textContent = new Date(memory.at).toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai'}); p.append(at);
    const del = document.createElement('button'); del.textContent = '×'; del.title = '删除这条记忆'; del.onclick = () => api('memories/delete', { id: memory.id }).catch(e => toast(e.message));
    el.append(star, p, del); $('memories').append(el);
  }
}
function connectEvents() {
  events = new WebSocket(`ws://${location.host}/events?token=${state.token}`);
  events.onmessage = ({ data }) => {
    const e = JSON.parse(data);
    if(e.type==='voice-status')window.dispatchEvent(new CustomEvent('qiban:voice-status',{detail:e}));
    if(e.type==='agent'){state.harness=e.harness;renderSetup();agentUI.render();$('connection-summary').textContent=connectionSummary();}
    if(e.type==='projects'){state.projects=e.projects;state.activeProjectId=e.activeProjectId;agentUI.render();}
    if (e.type === 'message') message(e.message);
    if (e.type === 'job') {
      const index = state.jobs.findIndex(j => j.id === e.job.id), before = index >= 0 ? state.jobs[index].status : null; if (index >= 0) state.jobs[index] = e.job; else state.jobs.unshift(e.job);
      if (e.job.kind !== 'chat' && before && before !== e.job.status) { if (e.job.status === 'completed') character.react('happy'); else if (e.job.status === 'failed') character.react('sad'); }
      renderJobs();
      if (e.job.kind === 'chat' && e.job.status === 'failed') toast(e.job.result);
    }
    if (e.type === 'memories') { state.memories = e.memories; renderMemories(); }
    if (e.type === 'roommate') {const changed=state.experience.room.avatar!==e.avatar;state.roommateName=e.roommateName;state.experience.room.avatar=e.avatar;setName(e.roommateName);if(changed&&voiceActive)toast(`已换成${e.roommateName}，通话继续，不用重新连接。`);}
    if (e.type === 'settings') {state.name=e.name;state.roommateName=e.roommateName||e.name;setName(state.roommateName);if(e.settings){state.settings=e.settings;renderSetup();api('voices/library').then(l=>experience.setVoiceName([...l.custom,...l.defaults].find(v=>v.id===state.settings.voice)?.name)).catch(()=>{});videoOptions={...videoOptions,...e.settings.video};}}
    if (e.type === 'history-cleared') { state.messages = []; restoreHistory(); }
  };
  events.onclose = () => {
    $('connection-summary').textContent = '本地连接暂时断开，正在重连…';
    setTimeout(async () => {
      try { const fresh = await fetch('/api/state').then(r => r.json()); state = fresh; restoreHistory(); renderJobs(); renderMemories(); connectEvents(); }
      catch { connectEvents(); }
    }, 3000);
  };
  events.onopen = () => $('connection-summary').textContent = connectionSummary();
}
async function sendInput(event) {
  event?.preventDefault(); if(sendingInput)return;const text = $('input').value.trim(); if (!text) return;
  sendingInput=true;$('send').disabled=true;
  try {
    const job=await api('tasks',{text,...agentUI.submission()});
    agentUI.submitted(job);
    if($('input').value.trim()===text){$('input').value='';$('input').dispatchEvent(new Event('input'));}
    tab('tasks');
  }
  catch (err) { if(err.code==='AGENT_UNAVAILABLE'){setup.open('dsh',{from:'task'});api('agent/check').catch(()=>{});}if(err.code==='PROJECT_SELECTION_REQUIRED'){compose(true);agentUI.setContext('auto');}toast(err.message); } finally { sendingInput=false;$('send').disabled = false; }
}
$('composer').onsubmit = sendInput;
$('input').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendInput(); } };
try{$('input').value=localStorage.getItem('qiban.chat.draft')||'';}catch{}
$('input').addEventListener('input',()=>{try{localStorage.setItem('qiban.chat.draft',$('input').value);}catch{}experience.draft($('input').value);$('input').style.height='auto';$('input').style.height=Math.min(140,$('input').scrollHeight)+'px';});
$('memory-form').onsubmit = async e => { e.preventDefault(); try { await api('memories', { text: $('memory-input').value }); $('memory-input').value = ''; toast('记住了。'); } catch (err) { toast(err.message); } };
function applyMode(mode) {
  document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('selected', b.dataset.mode === mode));
  document.body.classList.toggle('night', mode === 'evening'); document.body.classList.toggle('focus', mode === 'focus');
  $('room-subtitle').textContent = { company:'阳光刚好，你也在。慢慢说，我听着。',focus:'你安心做事，需要时叫我就好。',evening:'今天辛苦了，慢慢把心事放下来。' }[mode];
  experience.mode(mode);
}
document.querySelectorAll('[data-mode]').forEach(b => b.onclick = async () => { try { await api('mode', { mode: b.dataset.mode }); state.mode = b.dataset.mode; applyMode(state.mode); } catch (e) { toast(e.message); } });
function openSettings(which='audio'){settingsUI.open(which).catch(e=>toast(e.message));}
$('settings-open').onclick=()=>openSettings();
$('clear-chat').onclick = async () => { if (!confirm('清空这台电脑上的聊天记录？已保存的记忆和任务会保留。')) return; try { await api('history/clear'); toast('聊天记录已清空'); } catch (e) { toast(e.message); } };
function sendLive(value) {
  if (liveSocket?.readyState !== WebSocket.OPEN) return;
  if (value instanceof Uint8Array || value instanceof ArrayBuffer) { const tag=value instanceof Uint8Array?value[0]:new Uint8Array(value)[0];if((tag===1||tag===2)&&liveSocket.bufferedAmount>64000)return;if (liveSocket.bufferedAmount < 1024 * 1024) liveSocket.send(value); }
  else liveSocket.send(JSON.stringify(value));
}
function presence(title, detail, active = false) { $('presence-title').textContent = title; $('presence-detail').textContent = detail; $('presence-dot').classList.toggle('live', active); }
async function endVoice(keepIntent = false) {
  if (!keepIntent) { wantVoice = false; reconnectAttempts = 0; clearTimeout(reconnectTimer); micMutedWanted = false; }
  else if (audio) micMutedWanted = audio.inputMuted;
  voiceActive = false; voiceBusy = false;experience.setVoiceState(keepIntent?'reconnecting':'idle');
  const socket = liveSocket; liveSocket = null;
  await stopMedia();
  const current = audio; audio = null; await current?.close();
  if (socket && socket.readyState < WebSocket.CLOSING) socket.close();
  $('mic-mute').classList.remove('selected');$('speaker-mute').classList.remove('selected');for(const id of ['mic-mute','speaker-mute'])$(id).setAttribute('aria-pressed','false');$('mic-mute').title='麦克风静音';$('speaker-mute').title='扬声器静音';
  character.mouth(0);
  $('voice').classList.remove('live'); $('voice').disabled = false;
  if (keepIntent) { $('voice-label').textContent = '取消重连'; $('character-state').textContent = '正在重新连接'; return; }
  $('voice-label').textContent = '开始语音';
  $('character-state').textContent = '在这里陪你'; $('panel-state').textContent = '认识你，是从一句话开始的。';
  idlePresence();
}
async function recoverVoice(text, retryable = true) {
  if (reconnectInFlight) return; reconnectInFlight = true;
  const retry = retryable && wantVoice && reconnectAttempts < 3, exhausted = retryable && wantVoice && reconnectAttempts >= 3;
  await endVoice(retry);
  if (retry) {
    reconnectAttempts++; presence(`正在重新连接…（第 ${reconnectAttempts}/3 次）`, '会优先接回原来的对话，后台任务不受影响。');
    reconnectTimer = setTimeout(() => { reconnectInFlight = false; if (wantVoice) startVoice(true); }, 1500 * reconnectAttempts);
  } else { reconnectInFlight = false; if (text) toast(text); if (exhausted) toast('重连 3 次都没有成功。请检查网络，再点「开始语音」。'); }
}
async function startVoice(reconnecting = false) {
  if (voiceBusy) return;
  if (liveSocket || voiceActive) { await endVoice(); return; }
  if (!state.settings.hasKey) { setup.open('moss',{from:'voice'});return; }
  wantVoice = true; if (!reconnecting) reconnectAttempts = 0;
  voiceBusy = true;experience.setVoiceState(reconnecting?'reconnecting':'connecting'); $('voice').disabled = !reconnecting; if(!reconnecting)$('voice-label').textContent='正在连接…'; presence(reconnecting?'正在接回原来的对话…':'正在连接…', '准备麦克风与实时语音');
  try {
    const local = audio = new RoomAudio(sendLive, level => character.mouth(level), state.settings.audio, stats=>{settingsUI.updateStats(stats);experience.audioStats(stats);if(stats.error)toast(stats.error);}); await local.prepare();
    if (!wantVoice || audio !== local) { await local.close(); voiceBusy = false; return; }
    liveSocket = new WebSocket(`ws://${location.host}/live?token=${state.token}${reconnecting?'&resume=1':''}`); liveSocket.binaryType = 'arraybuffer';
    const thisSocket = liveSocket;let rotateSession=false;
    const timer = setTimeout(() => { if (!voiceActive && liveSocket === thisSocket) { toast('连接超时，请重试'); endVoice(); } }, 30000);
    liveSocket.onmessage = ({ data }) => {
      if (data instanceof ArrayBuffer) { audio?.receive(data); return; }
      const event = JSON.parse(data), d = event.data || {};
      if (event.action === 'qiban.task_status') { $('speech').textContent = d.text + ' 详细进展可以在「一起做事」查看。'; $('speech').hidden = false; setTimeout(() => $('speech').hidden = true, 9000); }
      if (event.action === 'qiban.status') {
        if(d.status==='dsh-sync')toast(d.text);
        if (d.status === 'ready') {
          clearTimeout(timer);const resumed=reconnectAttempts>0;reconnectAttempts=0;voiceActive = true; voiceBusy = false; audio.enabled = true;
          if(micMutedWanted){audio.setInputMuted(true);$('mic-mute').classList.add('selected');$('mic-mute').setAttribute('aria-pressed','true');$('mic-mute').title='恢复麦克风';}
          experience.setVoiceState(audio.inputMuted?'muted':'listening');
          $('voice').disabled = false; $('voice').classList.add('live'); $('voice-label').textContent = '结束通话';
          $('character-state').textContent = '听你说话'; $('panel-state').textContent = '实时语音已连接'; presence(audio.inputMuted?'麦克风已静音':'全双工 · 我在听', audio.inputMuted?'你仍能听到室友的声音，点麦克风恢复。':'边听边说，可以随时打断我。', true);
          toast(resumed?'已重新连上，接着刚才的话题聊。':d.text);
        } else if (d.status === 'closed') recoverVoice(d.text, !!d.reconnect||rotateSession);
        else if (d.status === 'error') { if(d.code==='MOSS_KEY_MISSING'){state.settings.hasKey=false;renderSetup();endVoice().then(()=>setup.open('moss',{from:'voice'}));} else if(d.code==='LIVE_BUSY'&&wantVoice&&reconnectAttempts>0&&reconnectAttempts<3)recoverVoice(d.text,true); else { toast(d.text); endVoice(); } }
        else if (d.status === 'warning') toast(d.text);
      }
      if(event.action==='media.configured'){if(d.video)videoOptions={...videoOptions,maxLongSide:d.video.max_long_side,jpegQuality:d.video.jpeg_quality,intervalMs:d.video.interval_ms};try{audio?.configure(d);}catch(error){toast(error.message);endVoice();}}
      if(event.action==='media.output.configured')settingsUI.updateStats({speed:d.speed});
      if (event.action === 'response.audio.context') audio?.contextEvent(d);
      if (event.action === 'response.audio.done') audio?.done(d);
      if (event.action === 'response.audio.stop') { audio?.stop(d.run_id); $('character-state').textContent = '听你说话';experience.setVoiceState(audio?.inputMuted?'muted':'listening'); }
      if (event.action === 'input.speech.started') {experience.setVoiceState(audio?.inputMuted?'muted':'listening'); $('character-state').textContent = '认真听着'; }
      if (event.action === 'output.transcript.updated' || event.action === 'output.transcript.done') { $('speech').textContent = d.text; $('speech').hidden = false; $('character-state').textContent = '和你说话'; if (event.action === 'output.transcript.done') character.sentiment(d.text); }
      if(event.action==='response.interrupted')audio?.stop(d.run_id);
      if (event.action === 'response.ended') { if(d.status==='completed'&&d.run_id)audio?.done(d); setTimeout(() => $('speech').hidden = true, 8000); $('character-state').textContent = '在这里陪你'; }
      if (event.action === 'error') toast(d.error?.code==='tts_voice_reference_invalid'?'该音色当前不支持实时通话，请在音色工坊选择已验证的声音。':d.error?.message || 'MOSS 请求未被接受');
      if (event.action === 'session.closing') {rotateSession=true;presence('正在衔接下一段对话','当前连接到时后会自动重连，并带上近期记忆。',true);}
    };
    // Only the current socket may trigger recovery; a stale socket closing
    // later must not end or restart the call that replaced it.
    liveSocket.onclose = () => { clearTimeout(timer); if (liveSocket === thisSocket) recoverVoice('实时连接已结束，请重新开始。'); };
    liveSocket.onerror = () => { if (liveSocket === thisSocket) recoverVoice('实时连接中断，请检查网络后重试。'); };
  } catch (e) { toast(e.name === 'NotAllowedError' ? '需要允许麦克风权限才能语音聊天。' : '语音启动失败：' + e.message); await endVoice(); }
}
$('voice').onclick = () => { if (reconnectInFlight || (wantVoice && !voiceActive && reconnectAttempts > 0)) { reconnectInFlight = false; const socket = liveSocket; endVoice().then(() => { if (socket) socket.onclose = socket.onerror = null; }); toast('已取消重连。'); } else startVoice(); };
async function stopMedia(source) {
  for(const [name,feed] of [...mediaFeeds])if(!source||source===name){mediaFeeds.delete(name);clearTimeout(feed.timer);feed.stream.getTracks().forEach(t=>t.stop());feed.video.srcObject=null;feed.video.hidden=true;sendLive({action:'video.state',source:name,enabled:false});$(name).classList.remove('selected');}
  $('preview-wrap').hidden=mediaFeeds.size===0;$('preview-wrap').classList.toggle('dual-preview',mediaFeeds.size===2);
  $('preview-label').textContent=mediaFeeds.size===2?'摄像头与屏幕已共享':mediaFeeds.has('screen')?'正在分享屏幕':'正在分享摄像头';
}
async function share(source) {
  if(!voiceActive)return toast('先点「开始语音」，再分享画面。');if(mediaFeeds.has(source))return stopMedia(source);
  let stream;try{
    stream=source==='camera'?await navigator.mediaDevices.getUserMedia({video:{width:960},audio:false}):await navigator.mediaDevices.getDisplayMedia({video:true,audio:false});
    if(!voiceActive){stream.getTracks().forEach(t=>t.stop());return;}
    const video=source==='camera'?$('preview'):$('preview-screen');video.srcObject=stream;video.hidden=false;await video.play();
    const feed={stream,video,timer:null};mediaFeeds.set(source,feed);$('preview-wrap').hidden=false;$('preview-wrap').classList.toggle('dual-preview',mediaFeeds.size===2);$('preview-label').textContent=mediaFeeds.size===2?'摄像头与屏幕已共享':source==='camera'?'正在分享摄像头':'正在分享屏幕';$(source).classList.add('selected');
    sendLive({action:'video.state',source,enabled:true});sendLive({action:'video.stream_focus',source:state.settings.video?.focus||'auto'});
    const canvas=document.createElement('canvas'),context=canvas.getContext('2d');
    const tick=async()=>{if(mediaFeeds.get(source)!==feed||!voiceActive)return;try{if(video.videoWidth){const scale=videoOptions.maxLongSide/Math.max(video.videoWidth,video.videoHeight);canvas.width=Math.round(video.videoWidth*scale);canvas.height=Math.round(video.videoHeight*scale);context.drawImage(video,0,0,canvas.width,canvas.height);const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',videoOptions.jpegQuality));if(blob&&mediaFeeds.get(source)===feed&&voiceActive){const data=new Uint8Array(await blob.arrayBuffer()),tagged=new Uint8Array(data.length+1);tagged[0]=source==='camera'?1:2;tagged.set(data,1);sendLive(tagged);}}}finally{if(mediaFeeds.get(source)===feed)feed.timer=setTimeout(tick,videoOptions.intervalMs);}};tick();
    stream.getVideoTracks()[0].onended=()=>stopMedia(source);
  }catch(error){stream?.getTracks().forEach(t=>t.stop());await stopMedia(source);if(error.name!=='NotAllowedError')toast('画面分享失败：'+error.message);}
}
$('camera').onclick = () => share('camera'); $('screen').onclick = () => share('screen');
window.addEventListener('pagehide', () => { for(const feed of mediaFeeds.values())feed.stream.getTracks().forEach(t=>t.stop()); audio?.stream?.getTracks().forEach(t => t.stop()); liveSocket?.close(); });
try {
  state = await fetch('/api/state').then(r => { if (!r.ok) throw new Error('本地服务不可用'); return r.json(); });
  experience.hydrate(state.experience);avatarPicker.update(state.avatars,state.experience.room.avatar);if(state.experience?.draft!==undefined)$('input').value=state.experience.draft;setName(state.roommateName||state.name); videoOptions={...videoOptions,...state.settings.video}; applyMode(state.mode); restoreHistory(); renderJobs(); renderMemories(); connectEvents();agentUI.mode(true);renderSetup();api('voices/library').then(library=>{const voice=[...library.custom,...library.defaults].find(v=>v.id===state.settings.voice);experience.setVoiceName(voice?.name);}).catch(()=>{});
  if(!state.experience.setupSeen&&(!state.settings.hasKey||window.qibanDesktop&&state.harness.status!=='connected'))setup.open(state.settings.hasKey?'dsh':'moss',{from:'first'});
  else if (!state.harness.installed) toast('还没发现 DSH 桌面端。语音可以先用；要交任务，点顶部「连接 DSH」按提示安装并登录。');
} catch (err) { toast('初始化失败：' + err.message); }

$('mic-mute').onclick=()=>{if(!audio||!voiceActive)return toast('先点「开始语音」');audio.setInputMuted(!audio.inputMuted);$('mic-mute').classList.toggle('selected',audio.inputMuted);experience.setVoiceState(audio.inputMuted?'muted':'listening');$('mic-mute').setAttribute('aria-pressed',audio.inputMuted);$('mic-mute').title=audio.inputMuted?'恢复麦克风':'麦克风静音';presence(audio.inputMuted?'麦克风已静音':'我在听',audio.inputMuted?'你仍能听到室友的声音':'你可以随时说话，也可以打断我。',true);};
$('speaker-mute').onclick=()=>{if(!audio)return toast('先点「开始语音」');audio.setOutputMuted(!audio.outputMuted);$('speaker-mute').classList.toggle('selected',audio.outputMuted);$('speaker-mute').setAttribute('aria-pressed',audio.outputMuted);$('speaker-mute').title=audio.outputMuted?'恢复扬声器':'扬声器静音';};

$('history-search').onclick=async()=>{try{const result=await api('memory/search',{query:$('history-query').value});$('history-results').textContent=result.records.map(r=>(r.role==='user'?'你':'室友')+' · '+new Date(r.at).toLocaleString('zh-CN')+'\n'+r.text).join('\n\n')||'没有找到匹配记录，可换一个原词检索。';}catch(e){toast(e.message);}};
