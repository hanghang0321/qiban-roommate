import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';

export const inject = ['sessionController', 'workspaceRegistry', 'sessions'];

// This plugin runs inside the official DSH Desktop host. The queue lives in
// the same user's application data and has no network listener.
export async function apply(ctx, {queue, workspace}) {
  const active = new Map();
  const signal = new AbortController();
  let polling = false;
  await fs.mkdir(queue, {recursive:true});
  const put = async (name, value) => {
    const file = path.join(queue, name);
    const tmp = file + '.' + randomUUID() + '.tmp';
    try{
      await fs.writeFile(tmp, JSON.stringify(value), {mode:0o600});
      for(let attempt=0;;attempt++){
        try{await fs.rename(tmp,file);break;}
        catch(error){if(attempt>=3||!['EPERM','EACCES','EBUSY'].includes(error.code))throw error;}
        await new Promise(resolve=>setTimeout(resolve,25));
      }
    }finally{await fs.unlink(tmp).catch(()=>{});}
  };
  const contained = async dir => {
    const base = await fs.realpath(workspace);
    const real = await fs.realpath(dir);
    if (real !== base && !real.startsWith(base + path.sep)) throw new Error('项目不在栖伴工作区中');
    return real;
  };
  // Follow-up tasks for the same project continue the project's existing DSH
  // session so DSH keeps the earlier conversation; a new one is created only
  // when there is none left (first task, or the user archived it).
  async function open(request, title) {
    const directory = await contained(request.cwd);
    const group = await ctx.workspaceRegistry.create(directory, title);
    const archived = new Set(ctx.workspaceRegistry.archivedSessionIds || []);
    const visible = (group.sessionIds || []).filter(id => !archived.has(id));
    const reuse = [request.sessionId, ...visible].find(id => typeof id === 'string' && visible.includes(id) && ctx.sessions.get(id));
    if (reuse) return reuse;
    const {sessionId} = await ctx.sessionController.create({workspaceId:group.id});
    await ctx.sessionController.rename({sessionId,title}).catch(()=>{});
    return sessionId;
  }
  async function journal(request) {
    const directory=await contained(request.cwd);
    const title='栖伴 · 语音对话记录';
    const group=await ctx.workspaceRegistry.create(directory,title);
    const archived=new Set(ctx.workspaceRegistry.archivedSessionIds);
    const [existing]=group.sessionIds.filter(id=>!archived.has(id));
    const sessionId=existing||(await ctx.sessionController.create({workspaceId:group.id})).sessionId;
    if(!existing||!ctx.sessions.get(sessionId))await ctx.sessionController.rename({sessionId,title});
    const session=ctx.sessions.get(sessionId);
    if(!session)throw new Error('DSH 语音记录会话未能打开');
    session.append('user/message',{
      id:randomUUID(),role:'user',source:{kind:'user',rpcId:request.id},
      content:[{type:'text',text:(request.role==='assistant'?'室友：':'你：')+request.text}]
    },{surfaceOp:'append'});
    await ctx.sessions.flush?.(session);
    await put(request.id+'.result',{status:'recorded',sessionId});
  }
  async function organize(request){
    const root=await fs.realpath(workspace);
    const chats=path.join(root,'chats')+path.sep;
    const voice=path.join(root,'voice-journal');
    const registry=ctx.workspaceRegistry;
    let archived=0,removed=0,skipped=0;
    const archive=async id=>{
      if(registry.archivedSessionIds.includes(id))return true;
      try{await registry.archiveSession(id);archived++;return true;}
      catch{skipped++;return false;}
    };
    for(const group of registry.list()){
      if(group.title==='栖伴 · 文字聊天'&&group.path.startsWith(chats)&&/^[\da-f-]{36}$/i.test(group.path.slice(chats.length))){
        let complete=true;
        for(const id of group.sessionIds)if(!await archive(id))complete=false;
        if(complete&&await registry.delete(group.id))removed++;
      }
      if(group.title==='栖伴 · 语音对话记录'&&group.path===voice){
        const visible=group.sessionIds.filter(id=>!registry.archivedSessionIds.includes(id));
        for(const id of visible.slice(1))await archive(id);
      }
    }
    await put(request.id+'.result',{status:'organized',archived,removed,skipped});
  }
  async function run(request) {
    const title = '栖伴 · '+String(request.title).slice(0,74);
    const sessionId = await open(request,title);
    const record = {sessionId,ended:null,text:'',pending:Promise.resolve()};
    active.set(request.id, record);
    const dispose = ctx.on('session/event',(session,event)=>{
      if(session.id!==sessionId)return;
      if(event.type==='assistant/message') {
        const content=event.data?.message?.content||[];
        const text=content.filter(p=>p.type==='text').map(p=>p.text).join('\n');
        if(text)record.text=text;
      }
      if(event.type==='turn/end')record.ended=event.data.reason;
      const progress = {
        'turn/start':'DSH 桌面端已开始处理',
        'step/start':'DSH 正在执行任务',
        'tool/call':'DSH 正在使用工具',
        'tool/result':'DSH 收到工具结果',
        'approval/asked':'请到 DSH 桌面端处理授权'
      }[event.type];
      if(progress) record.pending=record.pending.then(()=>put(request.id+'.progress',{sessionId,text:progress})).catch(()=>{});
    });
    try {
      await put(request.id+'.progress',{sessionId,text:'DSH 桌面会话已创建'});
      await ctx.sessionController.prompt({sessionId,requestId:request.id,mode:'queue',content:[{type:'text',text:request.text}],clientTimeZone:'Asia/Shanghai'},signal.signal);
      while(!record.ended) {
        if(signal.signal.aborted)throw new Error('DSH 桌面端已退出');
        await new Promise(resolve=>setTimeout(resolve,250));
      }
      await record.pending;
      await ctx.sessions.flush?.(ctx.sessions.get(sessionId));
      const status=record.ended.kind==='completed'?'completed':record.cancelled?'cancelled':'failed';
      const code=String(record.ended.error?.code||'');
      const diagnostic=/^[A-Z0-9_]{2,40}$/.test(code)?'（'+code+'）':'';
      const failure=record.cancelled?'任务已停止':'DSH 执行结束'+diagnostic+'，请在桌面会话查看详情或重试。';
      await put(request.id+'.result',{sessionId,status,text:status==='completed'?(record.text||'DSH 已完成，请在桌面会话查看结果。'):failure});
    } finally {dispose?.();active.delete(request.id);}
  }
  async function poll() {
    if(polling)return;
    polling=true;
    try {
      await put('desktop.json',{pid:process.pid,at:Date.now(),version:1});
      const files = await fs.readdir(queue);
      for(const name of files.filter(n=>/^[\da-f-]{36}\.cancel$/.test(n))){
        const record=active.get(name.slice(0,-7));
        if(record){record.cancelled=true;await ctx.sessionController.cancel({sessionId:record.sessionId}).catch(()=>{});await fs.unlink(path.join(queue,name)).catch(()=>{});}
      }
      for(const name of files.filter(n=>/^[\da-f-]{36}\.request$/.test(n))){
        const input=path.join(queue,name),claim=input+'.claimed';
        try{await fs.rename(input,claim);}catch{continue;}
        let request;
        try { request=JSON.parse(await fs.readFile(claim,'utf8')); } catch {continue;}
        await fs.unlink(claim).catch(()=>{});
        if(name!==request.id+'.request'||typeof request.text!=='string'||request.text.length>36000||!['record','task','organize'].includes(request.kind)||Date.now()-request.submittedAt>60000)continue;
        const execute={record:journal,task:run,organize}[request.kind];
        if(request.kind!=='task'){
          try {await execute(request);}catch(error){await put(request.id+'.result',{status:'failed',text:String(error.message||error)});}
        }else execute(request).catch(error=>put(request.id+'.result',{status:'failed',text:String(error.message||error)})).catch(()=>{});
      }
    } finally {polling=false;}
  }
  const timer=setInterval(()=>poll().catch(error=>ctx.logger.warn('Qiban bridge: '+error.message)),350);
  ctx.on('dispose',()=>{clearInterval(timer);signal.abort();});
}
