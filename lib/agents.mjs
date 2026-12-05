import fs from 'node:fs';import path from 'node:path';
const home=process.env.USERPROFILE||process.env.HOME||'';
export const definitions=[['dsh','DeepSeek Harness',['dsh']],['codex','Codex',['codex']],['claude','Claude Code',['claude']],['hermes','Hermes',['hermes']],['kimi','Kimi Code',['kimi','kimi-cli']],['workbuddy','WorkBuddy / CodeBuddy',['codebuddy','cbc','workbuddy']],['minimax','MiniMax Code',['mcode','minimax','minimax-code']],['openclaw','OpenClaw',['openclaw']]];
const file=p=>{try{return fs.statSync(p).isFile();}catch{return false;}};
export function resolveLauncher(candidate){if(!file(candidate))return null;const ext=path.extname(candidate).toLowerCase();if(['.exe','.js','.mjs'].includes(ext))return{executable:candidate,args:[],node:ext!=='.exe'};if(!['.cmd','.ps1'].includes(ext))return null;const text=fs.readFileSync(candidate,'utf8');const absolute=[...text.matchAll(/"([^"\r\n]+\.(?:js|mjs|cjs))"/g)].map(m=>m[1]).find(p=>path.isAbsolute(p)&&file(p));if(absolute&&!/ELECTRON_RUN_AS_NODE/i.test(text))return{executable:absolute,args:[],node:true};const match=text.match(/(?:%dp0%|\$basedir)[\\/]([^"\r\n]+?\.(?:js|mjs|cjs))/i);if(match){const script=path.resolve(path.dirname(candidate),match[1].replaceAll('\\',path.sep));if(file(script))return{executable:script,args:[],node:true};}return null;}
export function scanAgents(dshEntry=''){
 const dirs=[...(process.env.PATH||'').split(path.delimiter),path.join(home,'.local','bin'),path.join(home,'.cargo','bin'),path.join(home,'.minimax','bin'),path.join(home,'.minimax-code','bin'),path.join(process.env.APPDATA||'','npm'),path.join(process.env.LOCALAPPDATA||'','hermes','bin')].filter(Boolean);
 return definitions.map(([id,name,aliases])=>{let entry=id==='dsh'&&dshEntry?dshEntry:'';if(!entry)outer:for(const dir of dirs)for(const alias of aliases)for(const ext of process.platform==='win32'?['.exe','.cmd','.ps1']:['']){const p=path.join(dir.replace(/^"|"$/g,''),alias+ext);if(file(p)){if(!entry)entry=p;if(resolveLauncher(p)){entry=p;break outer;}}}
  let launch=entry?resolveLauncher(entry):null;if(id==='dsh'&&file(dshEntry))launch={executable:dshEntry,args:[],node:true};let desktop='';if(!entry||!launch){for(const base of [process.env.LOCALAPPDATA,path.join(process.env.LOCALAPPDATA||'','Programs')].filter(Boolean)){try{const dir=fs.readdirSync(base).find(x=>x.toLowerCase().replaceAll(' ','').includes(id==='workbuddy'?'workbuddy':id==='minimax'?'minimax':id==='claude'?'claude':`__${id}__`));if(dir){desktop=path.join(base,dir);break;}}catch{}}}
  const supported=['dsh','codex','claude','hermes','kimi','workbuddy','minimax','openclaw'].includes(id);return{id,name,entry,desktop,launch,detected:!!entry||!!desktop,available:!!launch&&supported,status:launch&&supported?'detected':entry||desktop?'needs_adapter':'missing',detail:launch&&supported?'已发现可调用入口，沿用本机账号配置；实际执行时验证凭据':entry||desktop?'已发现安装，但当前入口不能可靠地按项目无交互执行；需要 CLI / 适配桥接':'未检测到安装'};
 });
}
export function agentInvocation(agent,{cwd,root,task,patchFile,node=process.execPath}){let args,stdin,outputFile;
 switch(agent.id){case'dsh':args=['--profile','headless','--patch',patchFile,task];break;
 case'codex':outputFile=path.join(root,'final.txt');args=['exec','--skip-git-repo-check','--sandbox','workspace-write','--color','never','--output-last-message',outputFile,'-'];stdin=task;break;
 case'claude':args=['-p',task,'--output-format','text'];break;
 case'hermes':{const prompt=path.join(root,'prompt.txt');fs.writeFileSync(prompt,task);args=['chat','--query-file',prompt,'--oneshot','--quiet','--in',cwd];break;}
 case'workbuddy':args=['-p',task,'--output-format','text','--permission-mode','acceptEdits'];break;
 case'minimax':args=['exec',task];break;
 case'openclaw':{const runner=path.join(root,'openclaw-runner.mjs'),spec=path.join(root,'openclaw-request.json');fs.writeFileSync(runner,fs.readFileSync(new URL('./openclaw-runner.mjs',import.meta.url)));fs.writeFileSync(spec,JSON.stringify({command:agent.launch.node?node:agent.launch.executable,prefix:agent.launch.node?[agent.launch.executable]:[],cwd,task}));return{command:node,args:[runner,spec]};}
 case'kimi':args=['--print','--prompt',task];break;
 default:throw new Error('该 Agent 目前只检测到安装，尚无可执行适配');}
 if(!agent.launch)throw new Error('Agent 入口不可用');return{command:agent.launch.node?node:agent.launch.executable,args:agent.launch.node?[agent.launch.executable,...args]:args,stdin,outputFile};
}
