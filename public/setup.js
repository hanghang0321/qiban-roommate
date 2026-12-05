export function createSetup({api,getState,onChange}){
  const $=id=>document.getElementById(id);
  const dialog=$('setup-dialog'),status=$('setup-status'),field=$('setup-moss-key');
  let step='moss',busy=false;
  const say=(text,error=false)=>{status.textContent=text;status.dataset.error=String(error);};
  function draw(){
    const moss=step==='moss',state=getState();
    $('setup-step').textContent=moss?'第 1 步，共 2 步':'第 2 步，共 2 步';
    $('setup-title').textContent=moss?'让室友开口说话':'让室友帮你做事';
    $('setup-moss').hidden=!moss;$('setup-dsh').hidden=moss;$('setup-back').hidden=moss;
    $('setup-moss-form').hidden=state.settings.hasKey;
    $('setup-next').hidden=!state.settings.hasKey;
    $('setup-open-dsh').hidden=!window.qibanDesktop||!state.harness.installed;
    $('setup-download-dsh').hidden=state.harness.installed;
    $('setup-skip').textContent=moss?'跳过这一步':'稍后设置，进入房间';
    say(moss&&state.settings.hasKey?'MOSS 密钥已保存。':'');
  }
  function open(which='moss'){
    if(!getState())return;
    step=which;draw();
    if(!dialog.open)dialog.showModal();
  }
  async function finish(){
    const state=getState();
    state.experience=await api('experience',{setupSeen:true});
    field.value='';field.type='password';$('setup-show-key').textContent='显示';$('setup-show-key').setAttribute('aria-pressed','false');
    dialog.close();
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
      field.value='';onChange();open('dsh');
    });
  };
  $('setup-next').onclick=()=>open('dsh');
  $('setup-back').onclick=()=>open('moss');
  $('setup-open-dsh').onclick=()=>run($('setup-open-dsh'),async()=>{
    await window.qibanDesktop.openDsh();
    say('请在 DSH 窗口完成配置，再回到栖伴。');
  });
  $('setup-connect-dsh').onclick=()=>run($('setup-connect-dsh'),async()=>{
    say('正在连接官方 DSH 桌面端…');
    const info=await api('agent/connect');
    getState().harness=info;onChange();
    if(info.status!=='connected')throw new Error(info.detail);
    await finish();
  });
  $('setup-skip').onclick=()=>{
    if(step==='moss'){field.value='';open('dsh');}
    else void run($('setup-skip'),finish);
  };
  dialog.oncancel=event=>{event.preventDefault();if(!busy)$('setup-skip').click();};
  return {open};
}
