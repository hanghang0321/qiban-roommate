// First-run and "fill it in later" setup. On first launch the two steps run in
// order. When it is opened from the voice button, the task box or the room's
// status pills, only the step that is missing is shown, skipping simply
// closes it, and success hands control back to the entry point.
const reasons={
  voice:'开始语音前，需要先连接 MOSS。保存后会直接开始通话。',
  task:'交给 DSH 前，需要先连接 DSH 桌面端。你写的任务还在输入框里，连接后再点一次「交给 DSH」。',
  top:''
};
export function createSetup({api,getState,onChange,onDone=()=>{}}){
  const $=id=>document.getElementById(id);
  const dialog=$('setup-dialog'),status=$('setup-status'),field=$('setup-moss-key');
  let step='moss',from='first',busy=false;
  const single=()=>from!=='first';
  const say=(text,error=false)=>{status.textContent=text;status.dataset.error=String(error);};
  const dshNeeded=()=>!!window.qibanDesktop&&getState().harness.status!=='connected';
  function draw(){
    const moss=step==='moss',state=getState();
    $('setup-step').textContent=single()?(moss?'语音设置':'任务助手设置'):(moss?'第 1 步，共 2 步':'第 2 步，共 2 步');
    $('setup-title').textContent=moss?'让室友开口说话':'让室友帮你做事';
    $('setup-reason').textContent=reasons[from]||'';$('setup-reason').hidden=!reasons[from];
    $('setup-moss').hidden=!moss;$('setup-dsh').hidden=moss;$('setup-back').hidden=moss||single();
    $('setup-moss-form').hidden=state.settings.hasKey;
    $('setup-next').hidden=!state.settings.hasKey;
    $('setup-next').textContent=single()||!dshNeeded()?'完成':'继续设置 DeepSeek Harness';
    $('setup-open-dsh').hidden=!window.qibanDesktop||!state.harness.installed;
    $('setup-download-dsh').hidden=state.harness.installed;
    $('setup-skip').textContent=single()?'稍后再说':moss?'跳过这一步':'稍后设置，进入房间';
    say(moss&&state.settings.hasKey?'MOSS 密钥已保存。':'');
  }
  function open(which='moss',options={}){
    if(!getState())return;
    step=which;from=options.from||'first';draw();
    if(!dialog.open)dialog.showModal();
    if(step==='moss'&&!getState().settings.hasKey)requestAnimationFrame(()=>field.focus());
  }
  async function finish(done){
    const state=getState();
    state.experience=await api('experience',{setupSeen:true}).catch(()=>state.experience);
    field.value='';field.type='password';$('setup-show-key').textContent='显示';$('setup-show-key').setAttribute('aria-pressed','false');
    const origin=from;dialog.close();
    if(done)onDone(done,origin);
  }
  async function run(button,work){
    if(busy)return;
    busy=true;button.disabled=true;
    try{await work();}catch(error){say(error.message,true);}finally{busy=false;button.disabled=false;}
  }
  $('setup-show-key').onclick=()=>{
    const reveal=field.type==='password';
    field.type=reveal?'text':'password';
    $('setup-show-key').textContent=reveal?'隐藏':'显示';
    $('setup-show-key').setAttribute('aria-pressed',String(reveal));
  };
  $('setup-moss-form').onsubmit=event=>{
    event.preventDefault();
    void run($('setup-save-key'),async()=>{
      say('正在向 MOSS 验证密钥…');
      await api('setup/moss',{key:field.value});
      getState().settings.hasKey=true;
      field.value='';onChange();
      if(single()||!dshNeeded())await finish('moss');
      else open('dsh');
    });
  };
  $('setup-next').onclick=()=>{if(single()||!dshNeeded())void run($('setup-next'),()=>finish('moss'));else open('dsh');};
  $('setup-back').onclick=()=>open('moss');
  $('setup-open-dsh').onclick=()=>run($('setup-open-dsh'),async()=>{
    await window.qibanDesktop.openDsh();
    say('DSH 已打开。在 DSH 窗口登录，或把 DeepSeek Key 填在 DSH 里，完成后回到这里点「我已配置，连接」。');
  });
  $('setup-connect-dsh').onclick=()=>run($('setup-connect-dsh'),async()=>{
    say('正在连接官方 DSH 桌面端，第一次可能需要十几秒…');
    const info=await api('agent/connect');
    getState().harness=info;onChange();
    if(info.status!=='connected')throw new Error((info.detail||'DSH 还没有就绪。')+' 请确认 DSH 窗口已登录并进入工作区，再点一次「我已配置，连接」。');
    await finish('dsh');
  });
  $('setup-skip').onclick=()=>{
    if(step==='moss'&&!single()&&dshNeeded()){field.value='';open('dsh');}
    else void run($('setup-skip'),()=>finish(null));
  };
  dialog.oncancel=event=>{event.preventDefault();if(!busy)$('setup-skip').click();};
  return {open};
}
