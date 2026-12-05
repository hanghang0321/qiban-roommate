export const defaults={model:'moss-live-1.0',voice:'6c3152b1-1d4f-4e49-ade3-09f447712fec',customPersona:'',audio:{inputDevice:'',outputDevice:'',outputVolume:85,inputGain:100,bufferMs:120,echoCancellation:true,noiseSuppression:true,autoGainControl:true,speed:1,sampleRate:48000,notificationSpeech:true},video:{maxLongSide:512,jpegQuality:.75,intervalMs:1000,focus:'auto'},agent:{entry:'',timeoutMinutes:20,maxConcurrent:2,autoRoute:true,provider:"dsh"},desktop:{alwaysOnTop:false,closeToTray:true,autoStart:false}};
export function mergeSettings(value={}){return {...defaults,...value,audio:{...defaults.audio,...value.audio},video:{...defaults.video,...value.video},agent:{...defaults.agent,...value.agent},desktop:{...defaults.desktop,...value.desktop}};}
export function validateSettings(current,patch){
  const next=mergeSettings(current);
  if(patch.voice!==undefined){if(typeof patch.voice!=='string'||(patch.voice&&!/^[a-zA-Z0-9_-]{1,128}$/.test(patch.voice)))throw new Error('音色 ID 无效');next.voice=patch.voice;}
  if(patch.customPersona!==undefined){if(typeof patch.customPersona!=='string'||patch.customPersona.length>4000)throw new Error('人设说明最多 4000 字');next.customPersona=patch.customPersona;}
  for(const group of ['audio','video','agent','desktop'])if(patch[group]!==undefined){if(typeof patch[group]!=='object'||patch[group]===null)throw new Error('设置格式无效');for(const[key,value]of Object.entries(patch[group])){if(!(key in defaults[group]))throw new Error('未知设置：'+key);next[group][key]=value;}}
  for(const[key,min,max]of [['outputVolume',0,150],['inputGain',0,200],['bufferMs',40,500],['speed',.5,1.5]]){const value=next.audio[key];if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max)throw new Error(key+' 超出允许范围');}
  if(![16000,24000,48000].includes(next.audio.sampleRate))throw new Error('采样率无效');
  if(![384,512,768,1024,1920].includes(next.video.maxLongSide)||![200,500,1000,2000,5000].includes(next.video.intervalMs)||typeof next.video.jpegQuality!=='number'||next.video.jpegQuality<.1||next.video.jpegQuality>1||!['auto','camera','screen'].includes(next.video.focus))throw new Error('画面参数无效');
  for(const key of ['inputDevice','outputDevice'])if(typeof next.audio[key]!=='string'||next.audio[key].length>500)throw new Error('设备设置无效');
  for(const key of ['echoCancellation','noiseSuppression','autoGainControl','notificationSpeech'])if(typeof next.audio[key]!=='boolean')throw new Error('音频开关无效');
  for(const key of Object.keys(defaults.desktop))if(typeof next.desktop[key]!=='boolean')throw new Error('桌面设置无效');
  if(typeof next.agent.entry!=='string'||next.agent.entry.length>1000)throw new Error('DSH 路径无效');
  if(!Number.isInteger(next.agent.timeoutMinutes)||next.agent.timeoutMinutes<1||next.agent.timeoutMinutes>60)throw new Error('任务时限为 1–60 分钟');
  if(!Number.isInteger(next.agent.maxConcurrent)||next.agent.maxConcurrent<1||next.agent.maxConcurrent>4)throw new Error('并行任务数为 1–4');
  if(typeof next.agent.autoRoute!=='boolean')throw new Error('自动识别任务开关无效');
  if(!['auto','dsh','codex','claude','hermes','kimi','workbuddy','minimax','openclaw'].includes(next.agent.provider))throw new Error('Agent 类型无效');
  next.agent.provider='dsh';
  return next;
}
