const loadScript=src=>new Promise((resolve,reject)=>{
  const script=document.createElement('script');
  script.src=src;script.onload=resolve;
  script.onerror=()=>{script.remove();reject(new Error('无法读取 Live2D 运行库'));};
  document.head.append(script);
});

// How each roommate shows a mood. Only expressions and motions the model
// ships with (or the player imported for DeepSeek-chan) are named here; any
// name the model lacks is skipped. `face` nudges standard Cubism parameters on
// top, so every roommate reacts even without a matching expression file.
const profiles={
  whale:{idle:'idle',moods:{
    listening:{face:{smile:.25,brow:.15}},
    speaking:{face:{smile:.35}},
    thinking:{expression:'呆呆眼',face:{brow:-.2}},
    happy:{expression:['开心兴奋','星星眼','爱心眼'],motion:'bubble',face:{smile:.9}},
    shy:{expression:'脸红',face:{smile:.5}},
    sad:{expression:'悲伤',face:{smile:-.5,brow:-.4}},
    surprised:{expression:'感叹号',face:{brow:.6}},
    angry:{expression:'生气',face:{smile:-.4,brow:-.6}},
    poke:{expression:['吐舌','星星眼'],motion:['splash','selfieQuick','aidale'],face:{smile:.6}}
  }},
  pink:{idle:'Idle',moods:{
    listening:{expression:'SoftSmile',motion:'Nod',face:{smile:.2}},
    speaking:{expression:'SoftSmile',motion:'SpeechBob'},
    thinking:{motion:['HandToChin','Curious'],face:{brow:-.2}},
    happy:{expression:'Smile',motion:['FingerHeart','Wave'],face:{smile:.8}},
    shy:{expression:'SoftSmile',motion:'Airy',face:{smile:.4}},
    sad:{expression:'Sleepy',motion:'Quiet',face:{smile:-.4,brow:-.4}},
    surprised:{expression:'Surprised',face:{brow:.6}},
    angry:{expression:'Angry',motion:'Shake'},
    poke:{expression:['WinkLeft','WinkRight','Smug'],motion:['Wave','Curious'],face:{smile:.6}}
  }},
  chan:{idle:'IDLE',moods:{
    listening:{face:{smile:.25,brow:.15}},
    speaking:{face:{smile:.3}},
    thinking:{expression:'圈圈眼',face:{brow:-.25}},
    happy:{expression:['爱心眼','＞＜'],motion:'默认手切举手',face:{smile:.9}},
    shy:{expression:'脸红',face:{smile:.5}},
    sad:{expression:'流泪',face:{smile:-.5,brow:-.4}},
    surprised:{expression:'流冷汗',face:{brow:.6}},
    angry:{expression:'黑脸',face:{smile:-.4,brow:-.6}},
    poke:{expression:['＞＜','兔牙'],motion:'竖手指切出来动画',face:{smile:.6}}
  }}
};
// Short reply sentiment, so a happy or sorry sentence shows on the face.
const sentiments=[
  ['happy',/哈哈|嘿嘿|太好了|真棒|好耶|开心|喜欢|恭喜|成功|完成啦|谢谢|可爱|棒|😊|😄|❤/],
  ['sad',/难过|伤心|抱歉|对不起|可惜|遗憾|失败了|哭|累了|辛苦/],
  ['surprised',/哇|诶|真的吗|居然|竟然|天哪|！？|\?!/],
  ['shy',/害羞|不好意思|脸红|嘿嘿嘿/],
  ['angry',/生气|讨厌|哼/],
  ['thinking',/让我想想|嗯……|我想一下|考虑一下|稍等/]
];
const pick=value=>Array.isArray(value)?value[Math.floor(Math.random()*value.length)]:value;
const PRIORITY={idle:1,normal:2,force:3};

// The bundled Cubism 4 renderer predates per-drawable multiply and screen
// colours (Cubism 4.2+). Models that rely on them, such as 大肥鱼's nose
// highlight (multiply 0,0,0 + screen ~1,0.96,0.96), drew those meshes as
// solid black. This adds both colours to the renderer's draw shaders and
// feeds each drawable's values right before it is drawn. The mask-setup
// shader only reads alpha and is left alone.
const COLOR_GLSL='uniform vec4 u_multiplyColor;uniform vec4 u_screenColor;'+
  'vec4 qbColor(vec4 t){vec3 c=t.rgb*u_multiplyColor.rgb;c=c+u_screenColor.rgb*t.a-c*u_screenColor.rgb;return vec4(c,t.a);}';
const DRAW_TEXEL=/texture2D\(s_texture0\s*,\s*v_texCoord\)\s*\*\s*u_baseColor/;
function patchDrawableColors(gl){
  if(gl.__qibanColors)return;gl.__qibanColors=true;
  const source=gl.shaderSource.bind(gl);
  gl.shaderSource=(shader,text)=>{
    if(DRAW_TEXEL.test(text)){
      text=text.replace('precision mediump float;','precision mediump float;'+COLOR_GLSL)
        .replace(new RegExp(DRAW_TEXEL.source,'g'),'qbColor(texture2D(s_texture0, v_texCoord)) * u_baseColor');
    }
    return source(shader,text);
  };
  const locations=new WeakMap();let program=null;
  const use=gl.useProgram.bind(gl);gl.useProgram=p=>{program=p;return use(p);};
  const draw=gl.drawElements.bind(gl);
  gl.drawElements=(...args)=>{
    if(program){
      let loc=locations.get(program);
      if(!loc){loc={m:gl.getUniformLocation(program,'u_multiplyColor'),s:gl.getUniformLocation(program,'u_screenColor')};locations.set(program,loc);}
      if(loc.m){
        const c=patchDrawableColors.current;
        if(c)gl.uniform4f(loc.m,c.m[0],c.m[1],c.m[2],1),gl.uniform4f(loc.s,c.s[0],c.s[1],c.s[2],1);
        else gl.uniform4f(loc.m,1,1,1,1),gl.uniform4f(loc.s,0,0,0,1);
      }
    }
    return draw(...args);
  };
}
// The renderer looks up each drawable's texture right before drawing it,
// which tells us whose colours to use for the next draw call.
function trackDrawableColors(model){
  const core=model.internalModel.coreModel,drawables=core._model?.drawables;
  if(!drawables?.multiplyColors||core.__qibanColors)return;core.__qibanColors=true;
  const lookup=core.getDrawableTextureIndices.bind(core);
  core.getDrawableTextureIndices=index=>{
    const i=index*4,m=drawables.multiplyColors,s=drawables.screenColors;
    patchDrawableColors.current={m:[m[i],m[i+1],m[i+2]],s:[s[i],s[i+1],s[i+2]]};
    return lookup(index);
  };
  const render=model.internalModel.draw?.bind(model.internalModel);
  if(render)model.internalModel.draw=(...args)=>{try{return render(...args);}finally{patchDrawableColors.current=null;}};
}

export class Character {
  constructor(){
    this.level=0;this.revision=0;this.state='idle';this.mood=null;this.moodUntil=0;
    this.face={smile:0,brow:0};this.faceTarget={smile:0,brow:0};
    this.wrap=document.getElementById('character-wrap');
    this.pointerAt=0;
    // Keep the footer offset current even when only the still preview shows.
    this.frameObserver=new ResizeObserver(()=>this.layout());
    this.frameObserver.observe(this.wrap);
    const footer=document.querySelector('.room-footer');if(footer)this.frameObserver.observe(footer);
  }
  footerOffset(){
    const scene=this.wrap.parentElement?.getBoundingClientRect(),footer=document.querySelector('.room-footer')?.getBoundingClientRect();
    if(scene&&footer?.height)this.wrap.parentElement.style.setProperty('--footer-offset',Math.max(0,Math.round(scene.bottom-footer.top))+'px');
  }
  async setup(){
    if(!window.Live2DCubismCore)await loadScript('/avatar-local/core.js');
    if(!window.PIXI.live2d)await loadScript('/vendor/cubism4.min.js');
    this.canvas=document.getElementById('character');
    this.app=new window.PIXI.Application({view:this.canvas,resizeTo:this.wrap,backgroundAlpha:0,antialias:true,resolution:Math.min(Math.max(devicePixelRatio,2),3),autoDensity:true});
    // Supersample on 1x screens and draw the textures with mipmaps so the
    // roommate stays crisp when the 4096px atlases are scaled down.
    window.PIXI.settings.MIPMAP_TEXTURES=window.PIXI.MIPMAP_MODES.ON;
    window.PIXI.settings.ANISOTROPIC_LEVEL=8;
    patchDrawableColors(this.app.renderer.gl);
    const relayout=()=>{this.app.resize();this.layout();};
    this.observer=new ResizeObserver(relayout);
    this.observer.observe(this.wrap);
    const stage=document.getElementById('character-stage');if(stage)this.observer.observe(stage);
    const footer=document.querySelector('.room-footer');if(footer)this.observer.observe(footer);
    window.addEventListener('resize',relayout);
    window.addEventListener('qiban:character-size',()=>this.layout());
    // Head, eyes and body follow the cursor anywhere in the window, eased by
    // the model's focus controller. They drift back to centre when the
    // cursor leaves the window or rests for a few seconds.
    window.addEventListener('pointermove',event=>this.look(event.clientX,event.clientY),{passive:true});
    document.documentElement.addEventListener('pointerleave',()=>this.center());
    window.addEventListener('blur',()=>this.center());
    this.idleTimer=setInterval(()=>{if(this.pointerAt&&Date.now()-this.pointerAt>4000){this.pointerAt=0;this.center();}},1000);
    this.canvas.addEventListener('pointerdown',event=>this.poke(event));
    // ResizeObserver misses boxes that only move (the stage's top changes
    // with the layout) and some engines resize the renderer late, so the
    // fit is also re-checked whenever any of these rects change.
    this.layoutWatch=setInterval(()=>{if(this.model&&this.layoutKey()!==this.lastLayoutKey)this.layout();},400);
  }
  layoutKey(){
    const r=el=>{const b=el?.getBoundingClientRect();return b?[b.left,b.top,b.width,b.height].map(Math.round).join(','):'';};
    return [r(this.wrap),r(document.getElementById('character-stage')),r(document.querySelector('.room-footer')),this.app?.screen.width,this.app?.screen.height,getComputedStyle(document.documentElement).getPropertyValue('--character-size')].join('|');
  }
  async settings(avatar){
    // Some packs keep expressions and motions in folders that their
    // model3.json does not list; the catalog names them so they can be used.
    if(!avatar.expressions?.length&&!avatar.motions)return avatar.model;
    const json=await fetch(avatar.model).then(r=>{if(!r.ok)throw new Error('模型描述读取失败');return r.json();});
    const refs=json.FileReferences||(json.FileReferences={});
    if(avatar.expressions?.length&&!refs.Expressions?.length)refs.Expressions=avatar.expressions;
    if(avatar.motions)refs.Motions={...avatar.motions,...(refs.Motions||{})};
    json.url=new URL(avatar.model,location.href).href;
    return json;
  }
  async load(avatar,core){
    const revision=++this.revision;
    const loading=document.getElementById('character-loading'),still=document.getElementById('character-still');
    const canvas=document.getElementById('character');
    this.wrap.dataset.avatar=avatar.id;
    this.wrap.dataset.render='fallback';
    this.model?.destroy({children:true});
    this.model=null;this.bounds=null;this.current=avatar;this.profile=profiles[avatar.id]||profiles.whale;
    canvas.hidden=true;
    still.src=avatar.preview||'/mark.svg';still.alt=avatar.name;still.hidden=false;
    loading.hidden=true;
    if(!core||!avatar.model)return;
    loading.textContent='正在加载 '+avatar.name;
    try{
      this.runtime||=this.setup().catch(error=>{this.runtime=null;throw error;});
      await this.runtime;
      if(revision!==this.revision)return;
      loading.hidden=false;
      const source=await this.settings(avatar);
      const model=await window.PIXI.live2d.Live2DModel.from(source,{autoInteract:false,idleMotionGroup:this.profile.idle});
      if(revision!==this.revision){model.destroy({children:true});return;}
      this.model=model;model.alpha=0;
      trackDrawableColors(model);
      // Masks share one buffer split into up to 64 cells; at the default
      // 256px each cell is 64px, which blurs clipped edges. Set it before
      // the first draw, while the mask texture is not allocated yet.
      const clipping=model.internalModel.renderer?._clippingManager;
      if(clipping&&!clipping._maskTexture)clipping._clippingMaskBufferSize=2048;
      this.app.stage.addChild(model);model.anchor.set(0,0);
      this.expressions=new Set((model.internalModel.settings.expressions||[]).map(e=>e.Name||e.name));
      this.motions=new Set(Object.keys(model.internalModel.settings.motions||{}));
      model.internalModel.on('beforeModelUpdate',()=>this.drive(model));
      canvas.hidden=false;loading.hidden=true;
      await this.settle(model,revision);
      if(revision!==this.revision)return;
      still.hidden=true;model.alpha=1;
      this.wrap.dataset.render='live2d';
      this.setState(this.state);
    }catch(error){
      if(revision!==this.revision)return;
      console.warn('Live2D',error.message);
      this.wrap.dataset.render='error';canvas.hidden=true;still.hidden=false;
      loading.hidden=false;loading.textContent='角色加载失败，已显示静态预览';
    }
  }
  // Measure the drawn body (not the model's padded canvas) once its size
  // stops changing, so the fit uses the real crown-to-shoe height.
  async settle(model,revision){
    let previous=null;
    for(let frame=0;frame<40;frame++){
      await new Promise(resolve=>requestAnimationFrame(resolve));
      if(revision!==this.revision||model.destroyed)return;
      model.scale.set(1);model.position.set(0,0);
      const b=model.getLocalBounds();
      if(b.width>4&&b.height>4&&previous&&Math.abs(b.width-previous.width)<1&&Math.abs(b.height-previous.height)<1)break;
      previous={x:b.x,y:b.y,width:b.width,height:b.height};
    }
    this.measure(model);
    this.app.resize();this.layout();
    // Physics and the idle motion can swing hair and ribbons past the first
    // measurement, so keep the union of what is seen in the next seconds.
    for(const wait of [600,1500,3000]){
      setTimeout(()=>{if(revision===this.revision&&!model.destroyed&&this.measure(model))this.layout();},wait);
    }
  }
  measure(model){
    const {x,y}=model.position,scale=model.scale.x;
    model.scale.set(1);model.position.set(0,0);
    const b=model.getLocalBounds();
    model.scale.set(scale);model.position.set(x,y);
    if(!(b.width>4&&b.height>4))return false;
    const old=this.bounds;
    const next=old?{x:Math.min(old.x,b.x),y:Math.min(old.y,b.y),width:0,height:0}:{x:b.x,y:b.y};
    next.width=Math.max(old?old.x+old.width:-Infinity,b.x+b.width)-next.x;
    next.height=Math.max(old?old.y+old.height:-Infinity,b.y+b.height)-next.y;
    const changed=!old||Math.abs(next.y-old.y)>.5||Math.abs(next.height-old.height)>.5||Math.abs(next.width-old.width)>.5;
    this.bounds=next;return changed;
  }
  // Fit the whole body into the stage box: it sits above the room's footer,
  // keeps headroom at the top and is centred horizontally in the box.
  layout(){
    this.footerOffset();
    const model=this.model,b=this.bounds;
    if(!model||!b)return;
    // Never place the model against a renderer that has not caught up with
    // the wrap's size: the canvas would stretch and push the crown out.
    const wrapBox=this.wrap.getBoundingClientRect();
    if(this.app&&(Math.abs(this.app.screen.width-wrapBox.width)>1||Math.abs(this.app.screen.height-wrapBox.height)>1))this.app.resize();
    this.lastLayoutKey=this.layoutKey();
    const wrapRect=this.wrap.getBoundingClientRect();
    const stage=document.getElementById('character-stage')?.getBoundingClientRect()||wrapRect;
    const footer=document.querySelector('.room-footer')?.getBoundingClientRect();
    const top=stage.top-wrapRect.top,left=stage.left-wrapRect.left,width=stage.width;
    const bottom=Math.min(stage.bottom,footer&&footer.height?footer.top-6:stage.bottom)-wrapRect.top;
    const height=Math.max(60,bottom-top);
    const size=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--character-size'))||1;
    // Leave headroom above the crown. The size slider may enlarge her past
    // the stage box, but never so far that the crown leaves the canvas.
    const HEAD=1.06;
    const fit=Math.min(width/b.width,height/(b.height*HEAD));
    const scale=Math.min(fit*Math.min(1.15,Math.max(.8,size)),Math.max(20,bottom-8)/(b.height*HEAD));
    model.scale.set(scale);
    model.position.set(left+(width-b.width*scale)/2-b.x*scale,bottom-(b.y+b.height)*scale);
    this.wrap.style.setProperty('--model-top',Math.max(0,bottom-b.height*scale)+'px');
    // A soft contact shadow under the feet so the roommate stands on the floor.
    const feet=model.position.x+(b.x+b.width/2)*scale;
    this.wrap.style.setProperty('--feet-x',Math.round(feet)+'px');
    this.wrap.style.setProperty('--feet-y',Math.round(bottom)+'px');
    this.wrap.style.setProperty('--feet-w',Math.round(Math.min(b.width*scale*.62,width*.5))+'px');
  }
  look(x,y){
    if(!this.model||document.body.classList.contains('reduce-motion'))return;
    const rect=this.canvas.getBoundingClientRect();
    this.pointerAt=Date.now();
    this.model.focus(x-rect.left,y-rect.top);
  }
  center(){
    const focus=this.model?.internalModel?.focusController;
    if(focus){focus.targetX=0;focus.targetY=0;}
  }
  poke(event){
    if(!this.model)return;
    const rect=this.canvas.getBoundingClientRect(),x=event.clientX-rect.left,y=event.clientY-rect.top;
    const b=this.model.getBounds();
    if(x<b.x||x>b.x+b.width||y<b.y||y>b.y+b.height)return;
    this.react('poke',3500);
  }
  // Called every frame before the model is drawn: lip sync plus the small
  // mood offsets on the mouth and brows, eased so changes never snap.
  drive(model){
    const core=model.internalModel.coreModel;
    if(this.mood&&Date.now()>this.moodUntil){this.mood=null;this.applyMood();}
    for(const key of ['smile','brow'])this.face[key]+=(this.faceTarget[key]-this.face[key])*.08;
    try{
      if(Math.abs(this.face.smile)>.01)core.addParameterValueById('ParamMouthForm',this.face.smile);
      if(Math.abs(this.face.brow)>.01){core.addParameterValueById('ParamBrowLY',this.face.brow);core.addParameterValueById('ParamBrowRY',this.face.brow);}
      if(this.level>0.004||this.wasSpeaking)core.setParameterValueById('ParamMouthOpenY',this.level);
    }catch{}
    this.wasSpeaking=this.level>0.004;
  }
  mouth(level){this.level=Math.min(1,Math.max(0,level*2.5||0));}
  // Ongoing state from the call or tasks: idle, listening, speaking, thinking.
  setState(state='idle'){
    const changed=state!==this.state;this.state=state;
    if(!this.mood)this.applyMood(changed);
  }
  // A short mood from a reply or a click, which then falls back to the state.
  react(mood,ms=5000){
    if(!this.profile?.moods[mood])return;
    this.mood=mood;this.moodUntil=Date.now()+ms;this.applyMood(true);
  }
  sentiment(text=''){
    for(const [mood,pattern] of sentiments)if(pattern.test(text)){this.react(mood,mood==='thinking'?3000:5000);return mood;}
    return null;
  }
  applyMood(play=false){
    const spec=this.profile?.moods[this.mood||this.state]||{};
    this.faceTarget={smile:spec.face?.smile||0,brow:spec.face?.brow||0};
    const model=this.model;if(!model)return;
    const expression=[spec.expression].flat().filter(name=>name&&this.expressions?.has(name));
    try{
      if(expression.length)model.expression(pick(expression));
      else model.internalModel.motionManager.expressionManager?.resetExpression();
    }catch{}
    const reduce=document.body.classList.contains('reduce-motion');
    const motion=[spec.motion].flat().filter(name=>name&&this.motions?.has(name));
    if(play&&motion.length&&!reduce)model.motion(pick(motion),undefined,this.mood?PRIORITY.force:PRIORITY.normal)?.catch?.(()=>{});
  }
  motion(kind='happy'){this.react(kind==='happy'?'happy':kind);}
}
