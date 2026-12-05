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
  function render(){
    root.replaceChildren();
    const header=document.createElement('h3');header.textContent='选择室友';
    const grid=document.createElement('div');grid.className='avatar-grid';
    root.append(header,grid);
    for(const avatar of catalog.items){
      const card=document.createElement('section');card.className='avatar-card';
      const pick=button(avatar.name,()=>avatar.model?choose(avatar.id):install('chan'));
      pick.className='avatar-choice';pick.setAttribute('aria-pressed',String(selected===avatar.id&&!!avatar.model));
      pick.disabled=!avatar.model&&!window.qibanDesktop;
      const img=document.createElement('img');img.alt='';img.src=avatar.preview||'/mark.svg';
      const status=document.createElement('small');
      status.textContent=avatar.model?(selected===avatar.id?'当前室友':avatar.description):'需要从作者仓库导入，见下方步骤';
      pick.prepend(img);pick.append(status);
      const credit=document.createElement('p');credit.textContent=avatar.credit;
      const trait=document.createElement('p');trait.className='avatar-trait';trait.textContent=avatar.trait;
      const references=document.createElement('div');references.className='avatar-references';
      references.append(link('作者来源',avatar.source),link(avatar.license,avatar.licenseURL));
      if(avatar.notice!==avatar.licenseURL){const notice=link('完整署名',avatar.notice);if(avatar.notice.startsWith('/'))notice.download='';references.append(notice);}
      card.append(pick,trait,credit,references);
      // DeepSeek-chan's author does not allow redistributing the model, so it
      // is imported from the user's own download. Spell out the three steps.
      if(avatar.id==='chan'&&window.qibanDesktop){
        const steps=document.createElement('div');steps.className='avatar-import';
        if(!avatar.model){
          const list=document.createElement('ol');
          for(const text of ['打开作者仓库，点 Code → Download ZIP','解压下载的压缩包','点下面的按钮，选择其中的 大肥鱼.model3.json'])list.append(Object.assign(document.createElement('li'),{textContent:text}));
          steps.append(list,link('打开作者仓库',avatar.source),button('导入大肥鱼',()=>install('chan')));
        }else{
          const hint=document.createElement('small');hint.textContent=avatar.expressions?.length?'已导入，表情 '+avatar.expressions.length+' 个':'已导入。作者包里如有 Exp3 / Animation 文件夹，重新导入即可启用表情和动作。';
          steps.append(hint,button('重新导入',()=>install('chan')));
        }
        card.append(steps);
      }
      grid.append(card);
    }
    if(!catalog.core){
      const note=document.createElement('div');note.className='avatar-sdk';
      const text=document.createElement('p');text.textContent='当前显示静态预览。加载动作与口型需要官方 Cubism Core。';
      note.append(text,link('获取 Cubism SDK',catalog.sdk));
      if(window.qibanDesktop)note.append(button('选择 Core 文件',()=>install('core')));
      root.append(note);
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
