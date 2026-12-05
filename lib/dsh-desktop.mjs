import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';

const setupScript = process.env.QIBAN_DSH_SETUP;
export class DesktopBridge {
  constructor(data, workspace) {
    this.folder = path.join(data,'dsh-desktop-queue');
    this.journal = path.join(workspace,'voice-journal');
    this.preparing = null;
    this.records = Promise.resolve();
    this.backlog = [];
    fs.mkdirSync(this.journal,{recursive:true});
  }
  ready() {
    try {
      const status = JSON.parse(fs.readFileSync(path.join(this.folder,'desktop.json'),'utf8'));
      return status.version===1 && Math.abs(Date.now()-status.at)<3500;
    } catch {return false;}
  }
  status(){
    const ready=this.ready();
    const installed=ready||!!process.env.LOCALAPPDATA&&fs.existsSync(path.join(process.env.LOCALAPPDATA,'Programs','DeepSeek Harness','DeepSeek Harness.exe'));
    return {installed,ready};
  }
  prepare() {
    if (this.ready()) return Promise.resolve();
    if (!this.preparing) this.preparing=this.start().finally(()=>{this.preparing=null;});
    return this.preparing;
  }
  async start() {
    if(!setupScript||process.platform!=='win32')throw new Error('请使用栖伴 Windows 桌面版连接 DSH');
    const script=path.win32.normalize(setupScript);
    const exe = await new Promise((resolve,reject)=>{
      const child=spawn('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',script,'-Bridge',path.join(path.dirname(script),'dsh-bridge.mjs'),'-Data',path.dirname(this.folder),'-Workspace',path.dirname(this.journal)],{windowsHide:true,cwd:path.dirname(this.folder)});
      let output='',errorOutput='';
      child.stdout.setEncoding('utf8').on('data',chunk=>output+=chunk);
      child.stderr.setEncoding('utf8').on('data',chunk=>errorOutput=(errorOutput+chunk).slice(-1500));
      child.on('error',reject);
      child.on('close',code=>{
        if(code===0)return resolve(output.trim());
        void fsp.writeFile(path.join(path.dirname(this.folder),'dsh-setup-error.log'),errorOutput).catch(()=>{});
        reject(new Error('未能连接 DSH 桌面端。请确认已从 DSH 官网安装 DeepSeek Harness 并打开过一次，再点「我已配置，连接」重试。诊断已保存在数据文件夹。'));
      });
    });
    const env={...process.env};
    delete env.ELECTRON_RUN_AS_NODE;
    const child=spawn(exe,[],{detached:true,stdio:'ignore',windowsHide:true,env,cwd:path.dirname(exe)});
    child.on('error',()=>{});
    child.unref();
    for(let i=0;i<80;i++){if(this.ready())return;await delay(250);}
    throw new Error('DSH 桌面桥接尚未就绪。请完全退出 DeepSeek Harness 后重新打开，再重试。');
  }
  async send(request,{onProgress=()=>{},timeout=20000,signal}={}) {
    await this.prepare();
    signal?.throwIfAborted();
    const {id}=request;
    const base=path.join(this.folder,id);
    const input=base+'.request',result=base+'.result',progress=base+'.progress',cancel=base+'.cancel';
    const tmp=input+'.tmp';
    await fsp.writeFile(tmp,JSON.stringify({...request,submittedAt:Date.now()}),{mode:0o600});
    await fsp.rename(tmp,input);
    let last,cancelledAt=0;
    const deadline=Date.now()+timeout;
    try {
      for(;;) {
        const reply=await fsp.readFile(result,'utf8').then(JSON.parse).catch(()=>null);
        if(reply)return reply;
        const status=await fsp.readFile(progress,'utf8').then(JSON.parse).catch(()=>null);
        if(status&&(status.text!==last)){last=status.text;onProgress(status);}
        if(signal?.aborted||Date.now()>=deadline){
          if(!cancelledAt){cancelledAt=Date.now();await fsp.writeFile(cancel,'').catch(()=>{});}
          if(Date.now()-cancelledAt>10000)throw new Error('已请求停止。请在 DSH 桌面端查看任务状态。');
        }
        if(!this.ready())throw new Error('DSH 桌面端已断开（可能被关闭了）。重新打开 DSH，确认这个项目的会话状态后，点「在原项目重试」。');
        await delay(250);
      }
    } finally {
      await Promise.allSettled([input,result,progress,cancel].map(file=>fsp.unlink(file)));
    }
  }
  // Voice transcripts always go to the single "栖伴 · 语音对话记录" DSH
  // session. When DSH is closed they wait here instead of launching DSH on
  // every utterance, and are written in order once DSH is open again.
  mirror(conversation, role, text, onError=()=>{}) {
    this.backlog.push({conversation,role,text:String(text).slice(0,12000)});
    if(this.backlog.length>200)this.backlog.splice(0,this.backlog.length-200);
    if(!this.ready()){onError(new Error('DSH 桌面端没有打开，语音记录先保存在栖伴，打开 DSH 后会补写。'));return this.records;}
    this.records=this.records.then(async()=>{
      while(this.backlog.length&&this.ready()){
        const item=this.backlog[0];
        const reply=await this.send({id:randomUUID(),kind:'record',cwd:this.journal,...item});
        this.backlog.shift();
        if(reply.status!=='recorded')throw new Error(reply.text||'记录未写入 DSH');
      }
    }).catch(onError);
    return this.records;
  }
  organize(){return this.send({id:randomUUID(),kind:'organize',text:''});}
}
