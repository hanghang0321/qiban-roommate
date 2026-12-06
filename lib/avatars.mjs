import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {roommates} from './roommates.mjs';

const sdk='https://www.live2d.com/en/sdk/download/web/';
const chan='https://github.com/YJackie-Li/DeepSeek-chan';
const chanRaw='https://raw.githubusercontent.com/YJackie-Li/DeepSeek-chan/main/';
const chanTree='https://api.github.com/repos/YJackie-Li/DeepSeek-chan/git/trees/main?recursive=1';
const chanModel='大肥鱼.model3.json';
const localName='live2dcubismcore.min.js';
const chanAssets=['大肥鱼.moc3','大肥鱼.physics3.json','大肥鱼.cdi3.json','大肥鱼.png',
  ...Array.from({length:5},(_,i)=>`大肥鱼.4096/texture_0${i}.png`)];
const modelFiles=new Set([chanModel,...chanAssets]);
const encode=name=>name.split('/').map(encodeURIComponent).join('/');
// The author's pack keeps expressions in Exp3/ and motions in Animation/
// without listing them in the model3.json. Plain file names only.
const extraFile=/^(Exp3\/[^/\\:*?"<>|]{1,80}\.exp3\.json|Animation\/[^/\\:*?"<>|]{1,80}\.motion3\.json)$/;
const root=path.resolve(fileURLToPath(import.meta.url),'..','..');
// 溟月's runtime pack ships its expressions in a manifest instead of the
// model3.json, so the catalog lists them for the renderer.
function whaleExpressions(){
  try{const manifest=JSON.parse(fs.readFileSync(path.join(root,'public','avatars','whale','manifest.json'),'utf8'));return Object.entries(manifest.expressions||{}).filter(([,v])=>typeof v?.file==='string'&&/^expressions\/[^/]+\.exp3\.json$/.test(v.file)).map(([name,v])=>({Name:name,File:v.file}));}catch{return [];}
}
const whaleList=whaleExpressions();

export class Avatars {
  constructor(data){
    this.root=path.join(data,'live2d');
    this.corePath=path.join(this.root,localName);
    this.chanRoot=path.join(this.root,'deepseek-chan');
    this.existingCore=process.env.QIBAN_LOCAL_CUBISM_CORE;
    this.bundledCore=process.env.QIBAN_BUNDLED_CUBISM_CORE||path.join(root,'vendor','live2d',localName);
  }
  // Bundled Core first; a user-picked file or a N.E.K.O copy are fallbacks.
  core(){return [this.bundledCore,this.corePath,this.existingCore].find(file=>file&&fs.existsSync(file));}
  snapshot(){
    const ready=fs.existsSync(path.join(this.chanRoot,chanModel));
    const extras=ready?this.chanExtras():{expressions:[],motions:undefined};
    return{core:!!this.core(),sdk,coreNotice:{credit:'Live2D Cubism Core © Live2D Inc.',license:'https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_en.html',publication:'https://www.live2d.com/en/sdk/license/'},items:[
      {id:'whale',name:'鲸鱼娘 · 溟月',description:'蓝色女仆鲸鱼娘',model:'/avatars/whale/c_0120.model3.json',preview:'/avatars/whale/icon.png',source:'https://github.com/Andersen216/dsh-whale-girl-live2d',credit:'上善无形（原作） · ZipZipPipe（女仆设计） · 氵六青（Live2D） · Andersen216（整理）',license:'CC BY-NC-SA 4.0',licenseURL:'https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh',notice:'/avatars/whale/PROVENANCE.md',motion:'idle',expressions:whaleList},
      {id:'pink',name:'粉樱 · Pink Sakura',description:'粉发蝴蝶结',model:'/avatars/pink/PinkSakura.model3.json',preview:'/avatars/pink/preview.webp',source:'https://github.com/Ariakage/live2d-agent-kit/tree/main/examples/pink-sakura/runtime',credit:'Ariakage · 原图由 ChatGPT Image2.5 生成 · GPT-6 Astra Ultra 协助建模',license:'CC BY 4.0',licenseURL:'https://creativecommons.org/licenses/by/4.0/deed.zh',notice:'/avatars/pink/ATTRIBUTION.md',motion:'Idle'},
      {id:'chan',name:'大肥鱼 · DeepSeek-chan',description:'软乎乎的蓝色大肥鱼',model:ready?'/avatar-local/chan/'+encode(chanModel):null,preview:ready?'/avatar-local/chan/'+encode('大肥鱼.png'):null,source:chan,credit:'神宫凉子（原画及拆分） · 霓虹猫_NeonNeko（Live2D 建模）',license:'作者许可 · 从作者仓库下载',licenseURL:chan,notice:chan,expressions:extras.expressions,motions:extras.motions}
    ].map(item=>({...item,trait:roommates[item.id].trait,roommateName:roommates[item.id].name}))};
  }
  chanExtras(){
    const list=dir=>{try{return fs.readdirSync(path.join(this.chanRoot,dir)).map(name=>dir+'/'+name).filter(name=>extraFile.test(name));}catch{return [];}};
    const expressions=list('Exp3').map(file=>({Name:path.basename(file,'.exp3.json'),File:encode(file)}));
    const motionFiles=list('Animation');
    const motions=motionFiles.length?Object.fromEntries(motionFiles.map(file=>[path.basename(file,'.motion3.json'),[{File:encode(file)}]])):undefined;
    return {expressions,motions};
  }
  async asset(request){
    if(request==='core.js')return this.core();
    if(!request.startsWith('chan/'))return;
    const name=request.slice(5);
    if(!modelFiles.has(name)&&!extraFile.test(name))return;
    const base=await fsp.realpath(this.chanRoot).catch(()=>null);
    if(!base)return;
    const file=await fsp.realpath(path.join(base,name)).catch(()=>null);
    if(file?.startsWith(base+path.sep))return file;
  }
  // One-click install: fetch the pack file by file from the author's own
  // GitHub repository when the user asks for it. Nothing is mirrored or
  // bundled. Every path is either one of the fixed model files or matches
  // the Exp3/Animation name pattern, sizes are capped, and the result goes
  // through the same checks as a manual import before it replaces anything.
  async downloadChan({fetch=globalThis.fetch,onProgress=()=>{},signal}={}){
    if(this.downloading)throw new Error('大肥鱼正在下载中，请稍候。');
    this.downloading=true;
    const staging=path.join(this.root,'download-'+randomUUID());
    try{
      const get=async(url,accept)=>{
        const response=await fetch(url,{signal,headers:{'User-Agent':'qiban-roommate',Accept:accept||'*/*'}});
        if(!response.ok)throw new Error(response.status===403||response.status===429?'GitHub 暂时限制了下载，请稍后再试，或用「手动导入」。':'下载失败（HTTP '+response.status+'）');
        return response;
      };
      // The file list comes from the repository tree. If GitHub's API is
      // unavailable, the required files are still enough for the model.
      let listed=[];
      try{
        const tree=await (await get(chanTree,'application/vnd.github+json')).json();
        listed=(tree.tree||[]).filter(e=>e.type==='blob'&&typeof e.path==='string').map(e=>({name:e.path,size:Number(e.size)||0}));
      }catch(error){if(signal?.aborted)throw error;}
      const sizes=new Map(listed.map(e=>[e.name,e.size]));
      const extras=listed.map(e=>e.name).filter(name=>extraFile.test(name)).slice(0,64);
      const files=[...modelFiles,...extras,'README.md'];
      const limit=name=>extras.includes(name)?4*1024*1024:name==='README.md'?65536:80*1024*1024;
      const total=files.reduce((sum,name)=>sum+(sizes.get(name)||0),0);
      let done=0;
      onProgress({phase:'download',done,total,file:''});
      for(const name of files){
        const destination=path.join(staging,...name.split('/'));
        if(!destination.startsWith(staging+path.sep))throw new Error('文件名无效 '+name);
        let response;
        try{response=await get(chanRaw+encode(name));}
        catch(error){if(name==='README.md'&&!signal?.aborted)continue;throw error;}
        const declared=Number(response.headers.get('content-length'))||0;
        if(declared>limit(name))throw new Error('文件过大 '+name);
        await fsp.mkdir(path.dirname(destination),{recursive:true});
        const chunks=[];let size=0;
        for await (const chunk of response.body){
          size+=chunk.length;
          if(size>limit(name))throw new Error('文件过大 '+name);
          chunks.push(chunk);done+=chunk.length;
          onProgress({phase:'download',done,total,file:name});
        }
        if(sizes.get(name)&&sizes.get(name)!==size)throw new Error('文件不完整 '+name+'，请重试。');
        await fsp.writeFile(destination,Buffer.concat(chunks.map(c=>Buffer.from(c))));
      }
      onProgress({phase:'install',done,total,file:''});
      const snapshot=await this.importChan(path.join(staging,chanModel));
      onProgress({phase:'done',done,total,file:''});
      return snapshot;
    }finally{
      this.downloading=false;
      await fsp.rm(staging,{recursive:true,force:true});
    }
  }
  async importCore(file){
    if(path.basename(file).toLowerCase()!==localName)throw new Error('请选择官方 Cubism SDK 中的 '+localName);
    const stat=await fsp.stat(file);
    if(!stat.isFile()||stat.size>2*1024*1024)throw new Error('Cubism Core 文件无效');
    const script=await fsp.readFile(file);
    if(!script.includes('Live2DCubismCore'))throw new Error('无法识别 Cubism Core 文件');
    await fsp.mkdir(this.root,{recursive:true});
    await fsp.writeFile(this.corePath,script);
    return this.snapshot();
  }
  async importChan(file){
    if(path.basename(file)!==chanModel)throw new Error('请从作者仓库下载并解压，选择 '+chanModel);
    const base=await fsp.realpath(path.dirname(file));
    const find=async name=>{
      const candidate=await fsp.realpath(path.join(base,name)).catch(()=>null);
      if(!candidate?.startsWith(base+path.sep))throw new Error('作者包缺少 '+name);
      return candidate;
    };
    const model=await find(chanModel);
    if((await fsp.stat(model)).size>65536)throw new Error('大肥鱼模型描述文件无效');
    const data=JSON.parse((await fsp.readFile(model,'utf8')).replace(/^\uFEFF/,''));
    const refs=data.FileReferences||{};
    if(data.Version!==3||refs.Moc!==chanAssets[0]||refs.Physics!==chanAssets[1]||refs.DisplayInfo!==chanAssets[2]||
       JSON.stringify(refs.Textures)!==JSON.stringify(chanAssets.slice(4))){
      throw new Error('无法识别此大肥鱼版本。请从作者仓库下载最新版本，解压后选择其中的 '+chanModel+'。');
    }
    const extras=[];
    for(const dir of ['Exp3','Animation']){
      const names=await fsp.readdir(path.join(base,dir)).catch(()=>[]);
      for(const name of names.slice(0,64))if(extraFile.test(dir+'/'+name))extras.push(dir+'/'+name);
    }
    const staging=path.join(this.root,'chan-'+randomUUID());
    try{
      for(const name of [...modelFiles,...extras]){
        const source=await find(name);
        const stat=await fsp.stat(source);
        if(!stat.isFile()||stat.size>(extras.includes(name)?4*1024*1024:80*1024*1024))throw new Error('模型资源无效 '+name);
        const destination=path.join(staging,name);
        await fsp.mkdir(path.dirname(destination),{recursive:true});
        await fsp.copyFile(source,destination);
      }
      const notice=await find('README.md').catch(()=>null);
      if(notice&&(await fsp.stat(notice)).size<65536)await fsp.copyFile(notice,path.join(staging,'README.md'));
      // Re-importing (for example a newer pack with expressions) replaces the
      // previous copy instead of silently keeping it.
      const previous=this.chanRoot+'-old-'+randomUUID();
      if(fs.existsSync(this.chanRoot))await fsp.rename(this.chanRoot,previous);
      try{await fsp.rename(staging,this.chanRoot);}catch(error){if(fs.existsSync(previous))await fsp.rename(previous,this.chanRoot);throw error;}
      await fsp.rm(previous,{recursive:true,force:true});
      return this.snapshot();
    }finally{await fsp.rm(staging,{recursive:true,force:true});}
  }
}
