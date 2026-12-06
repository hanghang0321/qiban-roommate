import {app,BrowserWindow,Menu,Tray,nativeImage,ipcMain,shell,session,dialog,desktopCapturer,net} from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
app.setName('栖伴');
const testMode=process.argv.includes('--qiban-test');
if(testMode){app.commandLine.appendSwitch('remote-debugging-port',process.env.QIBAN_DEBUG_PORT||'19222');app.commandLine.appendSwitch('use-fake-ui-for-media-stream');app.commandLine.appendSwitch('use-fake-device-for-media-stream');if(process.env.QIBAN_TEST_MIC)app.commandLine.appendSwitch('use-file-for-fake-audio-capture',process.env.QIBAN_TEST_MIC+'%noloop');}
app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required');
let win,tray,backend,origin,quitting=false,desktopSettings={},runtime;
const locked=app.requestSingleInstanceLock();
if(!locked)app.quit();
app.on('second-instance',()=>{if(win){win.show();if(win.isMinimized())win.restore();win.focus();}});
const dataRoot=process.env.QIBAN_DESKTOP_DATA||path.join(app.getPath('userData'),'data');
function migrate(){
  fs.mkdirSync(dataRoot,{recursive:true});
  const candidates=[process.env.QIBAN_LEGACY_DATA_ROOT,path.join(root,'data'),path.join(path.dirname(process.env.PORTABLE_EXECUTABLE_FILE||process.execPath),'..','Qiban','data')].filter(Boolean);
  process.env.QIBAN_LEGACY_WORKSPACE_ROOTS=JSON.stringify(candidates.map(p=>path.join(path.dirname(p),'workspace')));
  for(const source of candidates){if(path.resolve(source)===path.resolve(dataRoot))continue;for(const name of ['room.json','settings.json','moss-key.dpapi','voices-library.json']){const from=path.join(source,name),to=path.join(dataRoot,name);if(!fs.existsSync(to)&&fs.existsSync(from))fs.copyFileSync(from,to);}const audio=path.join(source,'voice-audio');if(fs.existsSync(audio)){fs.mkdirSync(path.join(dataRoot,'voice-audio'),{recursive:true});for(const name of fs.readdirSync(audio))if(/^[a-f0-9-]{36}\.(mp3|wav)$/.test(name)){const to=path.join(dataRoot,'voice-audio',name);if(!fs.existsSync(to))fs.copyFileSync(path.join(audio,name),to);}}}
}
function applyDesktop(value={}){
  desktopSettings={alwaysOnTop:false,closeToTray:true,autoStart:false,...value};win?.setAlwaysOnTop(desktopSettings.alwaysOnTop);
  if(app.isPackaged&&!testMode)app.setLoginItemSettings({openAtLogin:desktopSettings.autoStart,path:process.env.PORTABLE_EXECUTABLE_FILE||process.execPath});
  return desktopSettings;
}
function send(name){win?.webContents.send('desktop:event',name);}
function show(){win?.show();win?.focus();}
async function quit(){if(quitting)return;const count=backend?.runningCount()||0;if(count){const answer=await dialog.showMessageBox(win,{type:'question',buttons:['继续运行','退出并停止任务'],defaultId:0,cancelId:0,message:`还有 ${count} 项后台任务正在执行。`});if(answer.response!==1)return;}quitting=true;app.quit();}

if(locked)app.whenReady().then(async()=>{
  app.userAgentFallback=app.userAgentFallback.replace(/栖伴/g,'Qiban').replace(/[^\x20-\x7e]/g,'');
  migrate();
  process.env.QIBAN_DATA_ROOT=dataRoot;process.env.QIBAN_WORKSPACE=process.env.QIBAN_DESKTOP_WORKSPACE||path.join(app.getPath('userData'),'workspace');process.env.QIBAN_PORT='0';
  process.env.QIBAN_DSH_SETUP=path.join(app.isPackaged?path.join(process.resourcesPath,'dsh-integration'):path.join(root,'desktop'),'setup-dsh.ps1');
  // Cubism Core ships inside the Setup and Portable builds (fetched and
  // checksum-verified at build time); a N.E.K.O copy or a user-picked file
  // are only fallbacks.
  process.env.QIBAN_BUNDLED_CUBISM_CORE=path.join(app.isPackaged?path.join(process.resourcesPath,'live2d'):path.join(root,'vendor','live2d'),'live2dcubismcore.min.js');
  const desktop=app.getPath('desktop');
  const neko=fs.existsSync(desktop)?fs.readdirSync(desktop,{withFileTypes:true}).filter(item=>item.isDirectory()&&item.name.startsWith('N.E.K.O_')):[];
  process.env.QIBAN_LOCAL_CUBISM_CORE=neko.map(item=>path.join(desktop,item.name,'resources','bin','static','libs','live2dcubismcore.min.js')).find(file=>fs.existsSync(file))||'';
  const icon=path.join(root,'build','icon.png');
  win=new BrowserWindow({width:1450,height:990,minWidth:980,minHeight:720,show:false,title:'栖伴 · AI室友',backgroundColor:'#f4f4ec',icon,webPreferences:{preload:path.join(root,'desktop','preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false}});
  Menu.setApplicationMenu(Menu.buildFromTemplate([{label:'栖伴',submenu:[{label:'声音与设备设置',click:()=>{show();send('audio-settings');}},{label:'打开数据文件夹',click:()=>shell.openPath(dataRoot)},{type:'separator'},{label:'退出',click:quit}]},{label:'视图',submenu:[{role:'reload'},{role:'resetZoom'},{role:'zoomIn'},{role:'zoomOut'},{role:'togglefullscreen'},...(testMode?[{role:'toggleDevTools'}]:[])]}]));
  await win.loadFile(path.join(root,'desktop','loading.html'));if(testMode&&process.env.QIBAN_TEST_OFFSCREEN)win.setPosition(-4000,0);win.show();
  backend=await import('../server.mjs');runtime=await backend.ready;origin=`http://127.0.0.1:${runtime.port}`;applyDesktop(runtime.settings.desktop);
  const own=url=>{try{return new URL(url).origin===origin;}catch{return false;}};
  session.defaultSession.setPermissionRequestHandler((contents,permission,callback)=>callback(contents===win.webContents&&own(contents.getURL())&&['media','speaker-selection','display-capture','clipboard-sanitized-write'].includes(permission)));
  session.defaultSession.setPermissionCheckHandler((contents,permission,requestOrigin)=>contents===win.webContents&&own(requestOrigin)&&['media','speaker-selection','display-capture','clipboard-sanitized-write'].includes(permission));
  session.defaultSession.setDisplayMediaRequestHandler(async(request,callback)=>{try{if(!own(request.frame.url))return callback({});const sources=await desktopCapturer.getSources({types:['screen','window'],thumbnailSize:{width:0,height:0}});const selected=await dialog.showMessageBox(win,{type:'question',title:'选择要分享的画面',message:'只有选中的画面会分享给室友。',buttons:['取消',...sources.slice(0,10).map(s=>s.name)],cancelId:0,defaultId:0});callback(selected.response?{video:sources[selected.response-1]}:{});}catch{callback({});}},{useSystemPicker:true});
  win.webContents.setWindowOpenHandler(({url})=>{if(/^https?:/.test(url)&&!own(url))shell.openExternal(url);return{action:'deny'};});
  win.webContents.on('will-navigate',(event,url)=>{if(!own(url))event.preventDefault();});
  session.defaultSession.on('will-download',(_event,item)=>{item.setSaveDialogOptions({defaultPath:path.join(app.getPath('downloads'),item.getFilename())});});
  const trayImage=nativeImage.createFromPath(icon);tray=new Tray(trayImage.resize({width:24,height:24}));tray.setToolTip('栖伴 · AI室友');tray.setContextMenu(Menu.buildFromTemplate([{label:'打开栖伴',click:show},{label:'声音设置',click:()=>{show();send('audio-settings');}},{label:'结束语音通话',click:()=>send('end-call')},{type:'separator'},{label:'退出栖伴',click:quit}]));tray.on('double-click',show);
  win.on('close',event=>{if(!quitting&&desktopSettings.closeToTray){event.preventDefault();send('hide');win.hide();}else if(!quitting){event.preventDefault();quit();}});
  ipcMain.handle('desktop:info',()=>({version:app.getVersion(),platform:process.platform,dataRoot,workspace:runtime.workspace,packaged:app.isPackaged,...desktopSettings}));
  ipcMain.handle('desktop:settings',(_event,value)=>applyDesktop(value));
  ipcMain.handle('desktop:project-folder',(_event,id)=>shell.openPath(backend.projectFolder(id)));
  ipcMain.handle('desktop:folder',(_event,kind)=>shell.openPath(kind==='workspace'?runtime.workspace:dataRoot));
  ipcMain.handle('desktop:open-dsh',()=>shell.openExternal('dsh://open'));
  ipcMain.handle('desktop:import-avatar',async(_event,type)=>{
    if(!['core','chan'].includes(type))throw new Error('未知角色导入类型');
    const core=type==='core';
    const result=await dialog.showOpenDialog(win,{title:core?'选择官方 live2dcubismcore.min.js':'选择作者包中的 大肥鱼.model3.json',properties:['openFile'],filters:[{name:core?'Cubism Core':'Live2D 模型',extensions:[core?'js':'json']}]});
    return result.canceled?null:backend.importAvatar(type,result.filePaths[0]);
  });
  // 大肥鱼 one-click install: downloaded from the author's GitHub on the
  // user's click through Electron's network stack (system proxy applies).
  ipcMain.handle('desktop:download-avatar',async()=>{
    let last=0;
    return backend.downloadAvatar({fetch:(url,options)=>net.fetch(url,options),onProgress:progress=>{
      const now=Date.now();
      if(progress.phase==='download'&&now-last<150)return;
      last=now;win?.webContents.send('desktop:avatar-progress',progress);
    }});
  });
  ipcMain.handle('desktop:quit',quit);
  await win.loadURL(origin);
}).catch(error=>{dialog.showErrorBox('栖伴启动失败',error.message);quitting=true;app.quit();});
app.on('before-quit',()=>{quitting=true;backend?.shutdown();tray?.destroy();});
app.on('window-all-closed',()=>{if(quitting)app.quit();});
