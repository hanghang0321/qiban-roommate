const loadScript=src=>new Promise((resolve,reject)=>{
  const script=document.createElement('script');
  script.src=src;script.onload=resolve;
  script.onerror=()=>{script.remove();reject(new Error('无法读取 Live2D 运行库'));};
  document.head.append(script);
});

export class Character {
  constructor(){this.level=0;this.revision=0;this.wrap=document.getElementById('character-wrap');}
  async setup(){
    if(!window.Live2DCubismCore)await loadScript('/avatar-local/core.js');
    if(!window.PIXI.live2d)await loadScript('/vendor/cubism4.min.js');
    this.canvas=document.getElementById('character');
    this.app=new window.PIXI.Application({view:this.canvas,resizeTo:this.wrap,backgroundAlpha:0,antialias:true,resolution:Math.min(devicePixelRatio,2),autoDensity:true});
    this.observer=new ResizeObserver(()=>{this.app.resize();this.layout();});
    this.observer.observe(this.wrap);
  }
  async load(avatar,core){
    const revision=++this.revision;
    const loading=document.getElementById('character-loading'),still=document.getElementById('character-still');
    const canvas=document.getElementById('character');
    this.wrap.dataset.avatar=avatar.id;
    this.wrap.dataset.render='fallback';
    this.model?.destroy({children:true});
    this.model=null;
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
      const model=await window.PIXI.live2d.Live2DModel.from(avatar.model,{autoInteract:true});
      if(revision!==this.revision){model.destroy({children:true});return;}
      this.model=model;this.original={width:model.width,height:model.height};
      this.app.stage.addChild(model);model.anchor.set(0.5,1);
      canvas.hidden=false;still.hidden=true;loading.hidden=true;
      this.app.resize();this.layout();
      model.on('hit',()=>this.motion());
      model.internalModel.on('beforeModelUpdate',()=>{
        if(this.level>0.004||this.wasSpeaking)model.internalModel.coreModel.setParameterValueById('ParamMouthOpenY',this.level);
        this.wasSpeaking=this.level>0.004;
      });
      this.current=avatar;
      this.wrap.dataset.render='live2d';
    }catch(error){
      if(revision!==this.revision)return;
      console.warn('Live2D',error.message);
      this.wrap.dataset.render='error';
      loading.textContent='角色加载失败，已显示静态预览';
    }
  }
  layout(){
    if(!this.model)return;
    const {clientWidth:w,clientHeight:h}=this.wrap;
    this.model.scale.set(Math.min(w*.94/this.original.width,h*.96/this.original.height));
    this.model.position.set(w*.51,h*.90);
  }
  mouth(level){this.level=Math.min(1,Math.max(0,level*2.5||0));}
  motion(){
    if(this.current?.motion&&!document.body.classList.contains('reduce-motion'))this.model?.motion(this.current.motion)?.catch(()=>{});
  }
}
