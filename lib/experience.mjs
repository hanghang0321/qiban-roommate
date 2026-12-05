export const experienceDefaults={room:{scene:'auto',avatar:'whale',brightness:100,characterSize:100,reduceMotion:false},focus:{minutes:25,remaining:1500,deadline:0},draft:'',setupSeen:false};
export function validateExperience(current=experienceDefaults,patch={},now=Date.now()){
 if(!patch||typeof patch!=='object'||Array.isArray(patch))throw new Error('房间偏好格式无效');
 const next=structuredClone({...current,room:{...experienceDefaults.room,...current.room}});
 for(const key of Object.keys(patch))if(!['room','focus','draft','setupSeen'].includes(key))throw new Error('未知房间偏好');
 if(patch.setupSeen!==undefined){
  if(typeof patch.setupSeen!=='boolean')throw new Error('引导状态无效');
  next.setupSeen=patch.setupSeen;
 }
 for(const group of ['room','focus'])if(patch[group]!==undefined){if(!patch[group]||typeof patch[group]!=='object'||Array.isArray(patch[group]))throw new Error('房间偏好格式无效');for(const key of Object.keys(patch[group])){if(!Object.hasOwn(experienceDefaults[group],key))throw new Error('未知房间偏好');next[group][key]=patch[group][key];}}
 const r=next.room,f=next.focus;if(!['auto','day','night','paper'].includes(r.scene)||typeof r.reduceMotion!=='boolean'||[r.brightness,r.characterSize].some(n=>!Number.isFinite(n)||n<80||n>115))throw new Error('房间外观参数无效');
 if(!['whale','pink','chan'].includes(r.avatar))throw new Error('未知 Live2D 角色');
 if(![25,45,60].includes(f.minutes)||!Number.isFinite(f.remaining)||f.remaining<0||f.remaining>f.minutes*60||!Number.isFinite(f.deadline)||f.deadline<0||f.deadline>now+f.minutes*60000+5000)throw new Error('专注计时参数无效');
 if(patch.draft!==undefined){if(typeof patch.draft!=='string'||patch.draft.length>12000)throw new Error('聊天草稿过长');next.draft=patch.draft;}
 return next;
}
