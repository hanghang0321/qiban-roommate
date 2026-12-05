export const audioDefaults={inputDevice:'',outputDevice:'',outputVolume:85,inputGain:100,bufferMs:120,echoCancellation:true,noiseSuppression:true,autoGainControl:true,speed:1,sampleRate:48000,notificationSpeech:true};

export class RoomAudio{
  constructor(send,onLevel=()=>{},options={},onStats=()=>{}){Object.assign(this,{send,onLevel,onStats,options:{...audioDefaults,...options},runs:new Map(),items:new Map(),contexts:[],enabled:false,inputMuted:false,outputMuted:false,sequence:0,receivedBytes:0,inputRate:Number(options.sampleRate||48000),closed:false});}
  async prepare(){
    this.context=new AudioContext({latencyHint:'interactive',sampleRate:48000});await this.context.resume();await this.context.audioWorklet.addModule('/playback-worklet.js');
    this.player=new AudioWorkletNode(this.context,'continuous-playback',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[1],processorOptions:{bufferMs:this.options.bufferMs}});
    this.output=this.context.createGain();this.compressor=this.context.createDynamicsCompressor();this.compressor.threshold.value=-3;this.compressor.knee.value=6;this.compressor.ratio.value=8;
    this.player.connect(this.output);this.output.connect(this.compressor);this.compressor.connect(this.context.destination);this.player.port.onmessage=({data})=>this.playbackEvent(data);
    this.setVolume(this.options.outputVolume);await this.setOutputDevice(this.options.outputDevice);await this.startInput();
    this.context.onstatechange=()=>this.onStats({contextState:this.context.state});
  }
  async startInput(){
    const o=this.options,c={echoCancellation:o.echoCancellation,noiseSuppression:o.noiseSuppression,autoGainControl:o.autoGainControl,channelCount:1};if(o.inputDevice)c.deviceId={exact:o.inputDevice};
    let stream;try{stream=await navigator.mediaDevices.getUserMedia({audio:c});}catch(error){if(c.deviceId&&['NotFoundError','OverconstrainedError'].includes(error.name)){delete c.deviceId;stream=await navigator.mediaDevices.getUserMedia({audio:c});this.options.inputDevice='';this.onStats({error:'原麦克风不可用，已切回系统默认麦克风'});}else throw error;}
    if(this.closed){stream.getTracks().forEach(t=>t.stop());return;}
    if(!this.captureLoaded){await this.context.audioWorklet.addModule('/capture-worklet.js');this.captureLoaded=true;}
    const oldStream=this.stream,oldNodes=[this.source,this.inputGain,this.capture,this.mute];
    this.stream=stream;this.source=this.context.createMediaStreamSource(stream);this.inputGain=this.context.createGain();this.inputGain.gain.value=o.inputGain/100;
    this.capture=new AudioWorkletNode(this.context,'pcm16-capture');this.mute=this.context.createGain();this.mute.gain.value=0;this.source.connect(this.inputGain);this.inputGain.connect(this.capture);this.capture.connect(this.mute);this.mute.connect(this.context.destination);
    this.capture.port.onmessage=({data})=>{if(data.type==='level'){this.onStats({inputLevel:data.level});return;}if(!this.enabled||this.inputMuted||this.closed)return;const tagged=new Uint8Array(data.byteLength+1);tagged.set(new Uint8Array(data),1);this.send(tagged);};
    oldStream?.getTracks().forEach(t=>t.stop());for(const n of oldNodes)n?.disconnect();
    stream.getAudioTracks()[0].onended=()=>{if(!this.closed&&this.stream===stream)this.onStats({error:'麦克风已断开，请重新选择输入设备'});};
  }
  configure(d){if(d.output_audio?.format!=='pcm16'||d.output_audio?.channels!==1)throw new Error('服务端未返回单声道 PCM 音频');const rate=Number(d.output_audio.sample_rate);if(![16000,24000,48000].includes(rate))throw new Error('服务端音频采样率不受支持');this.inputRate=rate;}
  async setOutputDevice(id=''){if(!this.context)return;if(this.context.setSinkId){try{await this.context.setSinkId(id);}catch(error){if(!id)throw error;await this.context.setSinkId('');id='';this.onStats({error:'原扬声器不可用，已切回系统默认输出'});}}else if(id)throw new Error('当前环境不支持选择扬声器，请使用 EXE 版');this.options.outputDevice=id;}
  setVolume(v){this.options.outputVolume=Number(v);this.output?.gain.setTargetAtTime(this.outputMuted?0:Number(v)/100,this.context.currentTime,.025);}
  setOutputMuted(v){this.outputMuted=v;this.setVolume(this.options.outputVolume);}
  setInputMuted(v){this.inputMuted=v;this.send({action:'mic_state',enabled:!v});}
  async apply(options){const old=this.options;this.options={...old,...options};this.setVolume(this.options.outputVolume);this.player?.port.postMessage({type:'buffer',bufferMs:this.options.bufferMs});if(old.outputDevice!==this.options.outputDevice)await this.setOutputDevice(this.options.outputDevice);if(this.inputGain)this.inputGain.gain.setTargetAtTime(this.options.inputGain/100,this.context.currentTime,.025);if(['inputDevice','echoCancellation','noiseSuppression','autoGainControl'].some(k=>old[k]!==this.options[k]))await this.startInput();}
  contextEvent(d){this.contexts.push(d);}
  run(d){if(!this.runs.has(d.run_id))this.runs.set(d.run_id,{id:d.run_id,turn:d.turn_id,pending:0,done:false,stopping:false,stopped:false,completed:false});const r=this.runs.get(d.run_id);if(!r.turn&&d.turn_id)r.turn=d.turn_id;return r;}
  receive(buffer){
    const d=this.contexts.shift();if(!d||this.closed||!this.player)return;if(buffer.byteLength%2){this.onStats({error:'收到不完整的 PCM 数据'});return;}
    const r=this.run(d);if(r.stopped||r.stopping||r.completed)return;this.receivedBytes+=buffer.byteLength;const key=++this.sequence;this.items.set(key,{run:r,chunkId:d.chunk_id});r.pending++;
    const pcm=new DataView(buffer),samples=new Float32Array(buffer.byteLength/2);for(let i=0;i<samples.length;i++)samples[i]=pcm.getInt16(i*2,true)/32768;
    if(!r.turn&&this.options.notificationSpeech===false)samples.fill(0);
    if(!samples.length){this.playbackEvent({type:'played',keys:[key]});return;}
    this.player.port.postMessage({type:'chunk',key,runId:r.id,rate:this.inputRate,samples:samples.buffer},[samples.buffer]);
    if(!r.turn){clearTimeout(r.idle);r.idle=setTimeout(()=>this.done({run_id:r.id}),1200);}
  }
  playbackEvent(d){
    if(this.closed)return;
    if(d.type==='played')for(const key of d.keys){const item=this.items.get(key);if(!item)continue;this.items.delete(key);const r=item.run;r.pending=Math.max(0,r.pending-1);if(!r.stopped&&r.turn&&item.chunkId)this.send({action:'playback.chunk.completed',run_id:r.id,turn_id:r.turn,chunk_id:item.chunkId});this.maybeComplete(r);}
    if(d.type==='stopped'){const r=this.runs.get(d.runId);if(!r||r.stopped||r.completed)return;r.stopped=true;r.stopping=false;clearTimeout(r.idle);for(const[key,item]of this.items)if(item.run===r)this.items.delete(key);r.pending=0;this.send(r.turn?{action:'playback.stopped',run_id:r.id,turn_id:r.turn,played_audio_ms:Math.round(d.partialMs)}:{action:'qiban.playback.stopped',run_id:r.id});}
    if(d.type==='stats'){this.onLevel(Math.min(1,d.level*7));this.onStats({...d,receivedBytes:this.receivedBytes,contextState:this.context?.state,deviceRate:this.context?.sampleRate,inputRate:this.inputRate});}
  }
  done(d){const r=this.run(d);r.done=true;clearTimeout(r.idle);this.player?.port.postMessage({type:'end',runId:r.id});this.maybeComplete(r);}
  maybeComplete(r){if(!r.stopped&&!r.stopping&&!r.completed&&r.done&&r.pending===0){r.completed=true;clearTimeout(r.idle);this.send(r.turn?{action:'playback.completed',run_id:r.id,turn_id:r.turn}:{action:'qiban.playback.completed',run_id:r.id});if(this.runs.size>80)for(const[id,a]of this.runs)if(a.stopped||a.completed){this.runs.delete(id);if(this.runs.size<=40)break;}}}
  stop(id){for(const r of this.runs.values())if((!id||r.id===id)&&!r.stopped&&!r.stopping&&!r.completed){r.stopping=true;clearTimeout(r.idle);this.player?.port.postMessage({type:'stop',runId:r.id});}this.onLevel(0);}
  async resume(){if(this.context?.state==='suspended')await this.context.resume();}
  async close(){this.enabled=false;this.closed=true;for(const r of this.runs.values())clearTimeout(r.idle);this.stream?.getTracks().forEach(t=>t.stop());for(const n of[this.source,this.inputGain,this.capture,this.mute,this.player,this.output,this.compressor]){try{n?.disconnect();}catch{}}if(this.context&&this.context.state!=='closed')await this.context.close();this.onLevel(0);}
}

export async function testSpeaker(options={}){
  const o={...audioDefaults,...options},ctx=new AudioContext();await ctx.resume();try{if(ctx.setSinkId)await ctx.setSinkId(o.outputDevice||'');const gain=ctx.createGain();gain.gain.value=o.outputVolume/100*.2;gain.connect(ctx.destination);const t=ctx.currentTime+.04;for(let i=0;i<3;i++){const osc=ctx.createOscillator(),g=ctx.createGain();osc.frequency.value=[440,554.37,659.25][i];g.gain.setValueAtTime(0,t+i*.3);g.gain.linearRampToValueAtTime(1,t+i*.3+.02);g.gain.exponentialRampToValueAtTime(.001,t+i*.3+.23);osc.connect(g);g.connect(gain);osc.start(t+i*.3);osc.stop(t+i*.3+.25);}await new Promise(r=>setTimeout(r,1100));}finally{await ctx.close();}
}
