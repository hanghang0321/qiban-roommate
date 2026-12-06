export function createAvatarPicker({character,persist,toast}){
  const root=document.getElementById('avatar-picker');
  let catalog,selected,loaded;
  const link=(label,url)=>{
    const a=document.createElement('a');
    a.href=url;a.textContent=label;a.target='_blank';a.rel='noopener noreferrer';
    return a;
  };
  const button=(label,action)=>{
    const b=document.createElement('button');
    b.type='button';b.className='outline-button';b.textContent=label;
    b.onclick=async()=>{b.disabled=true;try{await action();}catch(error){toast(error.message);}finally{b.disabled=false;}};
    return b;
  };
  async function choose(id){
    await persist({room:{avatar:id}});
    update(catalog,id);
  }
  async function install(kind){
    const result=await window.qibanDesktop?.importAvatar(kind);
    if(!result)return;
    if(kind==='chan'){await persist({room:{avatar:'chan'}});update(result,'chan');}
    else update(result,selected,true);
  }
  // 大肥鱼's author does not allow re-uploading the model, so it is fetched
  // from the author's own GitHub repository on the user's click and kept on
  // this computer. Manual import stays available as a fallback.
  let downloading=false,progress=null,failed='';
  const mb=bytes=>(bytes/1048576).toFixed(1);
  function paintProgress(){
    const box=root.querySelector('.chan-progress');if(!box||!progress)return;
    const ratio=progress.total?Math.min(1,progress.done/progress.total):0;
    box.querySelector('i').style.width=(progress.phase==='download'?ratio*100:100)+'%';
    box.querySelector('span').textContent=progress.phase==='install'?'正在校验并导入…':progress.phase==='done'?'完成':
      progress.total?'正在从作者仓库下载 '+mb(progress.done)+' / '+mb(progress.total)+' MB':'正在连接作者仓库…';
  }
  async function download(){
    if(!window.qibanDesktop?.downloadAvatar)return install('chan');
    if(downloading)return;
    downloading=true;failed='';progress={phase:'download',done:0,total:0};render();
    const off=window.qibanDesktop.onAvatarProgress(value=>{progress=value;paintProgress();});
    try{
      const result=await window.qibanDesktop.downloadAvatar();
      downloading=false;off();
      await persist({room:{avatar:'chan'}});update(result,'chan');
      toast('大肥鱼已从作者仓库下载并导入。');
    }catch(error){
      downloading=false;off();
      failed=String(error.message||error).replace(/^Error invoking remote method '[^']+': (Error: )?/,'');
      render();
    }
  }
  function chanPanel(avatar){
    const panel=document.createElement('div');panel.className='avatar-import';
    const manual=()=>{
      const more=document.createElement('details');more.className='chan-manual';
      const summary=document.createElement('summary');summary.textContent='手动导入';
      const list=document.createElement('ol');
      for(const text of ['打开作者仓库，点 Code → Download ZIP','解压下载的压缩包','点下面的按钮，选择其中的 大肥鱼.model3.json'])list.append(Object.assign(document.createElement('li'),{textContent:text}));
      more.append(summary,list,link('打开作者仓库',avatar.source),button('选择 大肥鱼.model3.json',()=>install('chan')));
      if(failed)more.open=true;
      return more;
    };
    if(downloading){
      const box=document.createElement('div');box.className='chan-progress';
      box.append(Object.assign(document.createElement('b'),{}),Object.assign(document.createElement('span'),{textContent:'正在连接作者仓库…'}));
      box.firstChild.append(document.createElement('i'));
      panel.append(box);requestAnimationFrame(paintProgress);
      return panel;
    }
    const note=document.createElement('small');
    if(!avatar.model)note.textContent='点一下即可从作者的 GitHub 仓库下载（约 62 MB）并导入，文件只保存在这台电脑上。栖伴不转载模型文件。';
    else note.textContent=avatar.expressions?.length?'已导入 · 表情 '+avatar.expressions.length+' 个':'已导入，但缺少表情和动作。重新下载即可启用。';
    panel.append(note);
    if(failed)panel.append(Object.assign(document.createElement('p'),{className:'chan-error',textContent:failed+' 可以重试，或在下方手动导入。'}));
    const main=button(!avatar.model?'一键下载大肥鱼':avatar.expressions?.length?'重新下载':'下载表情和动作',download);
    main.className=!avatar.model||!avatar.expressions?.length?'chan-download':'outline-button';
    panel.append(main,manual());
    return panel;
  }
  function render(){
    root.replaceChildren();
    const header=document.createElement('h3');header.textContent='选择室友';
    const grid=document.createElement('div');grid.className='avatar-grid';
    root.append(header,grid);
    for(const avatar of catalog.items){
      const card=document.createElement('section');card.className='avatar-card';
      const pick=button(avatar.name,()=>avatar.model?choose(avatar.id):download());
      pick.className='avatar-choice';pick.setAttribute('aria-pressed',String(selected===avatar.id&&!!avatar.model));
      pick.disabled=!avatar.model&&!window.qibanDesktop;
      const img=document.createElement('img');img.alt='';img.src=avatar.preview||'/mark.svg';
      const status=document.createElement('small');
      status.textContent=avatar.model?(selected===avatar.id?'当前室友':avatar.description):'点一下从作者仓库下载';
      pick.prepend(img);pick.append(status);
      const credit=document.createElement('p');credit.textContent=avatar.credit;
      const trait=document.createElement('p');trait.className='avatar-trait';trait.textContent=avatar.trait;
      const references=document.createElement('div');references.className='avatar-references';
      references.append(link('作者来源',avatar.source),link(avatar.license,avatar.licenseURL));
      if(avatar.notice!==avatar.licenseURL){const notice=link('完整署名',avatar.notice);if(avatar.notice.startsWith('/'))notice.download='';references.append(notice);}
      card.append(pick,trait,credit,references);
      if(avatar.id==='chan'&&window.qibanDesktop)card.append(chanPanel(avatar));
      grid.append(card);
    }
    if(!catalog.core){
      const note=document.createElement('div');note.className='avatar-sdk';
      const text=document.createElement('p');text.textContent='当前显示静态预览。加载动作与口型需要官方 Cubism Core。';
      note.append(text,link('获取 Cubism SDK',catalog.sdk));
      if(window.qibanDesktop)note.append(button('选择 Core 文件',()=>install('core')));
      root.append(note);
    }else if(catalog.coreNotice){
      const notice=document.createElement('div');notice.className='avatar-core-notice';
      const text=document.createElement('p');text.textContent='动作与口型由 '+catalog.coreNotice.credit+' 驱动，适用 Live2D 专有软件许可，不属于栖伴的 MIT 许可。';
      notice.append(text,link('Live2D 许可协议',catalog.coreNotice.license),link('出版许可说明',catalog.coreNotice.publication));
      root.append(notice);
    }
  }
  function update(value,id='whale',force=false){
    catalog=value;selected=id;
    const avatar=catalog.items.find(item=>item.id===selected&&item.model)||catalog.items[0];
    const signature=JSON.stringify([avatar.id,avatar.model,catalog.core]);
    if(force||signature!==loaded){loaded=signature;void character.load(avatar,catalog.core);}
    render();
  }
  return {update};
}
