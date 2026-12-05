import {PlaybackCore} from './playback-core.js';
class ContinuousPlayback extends AudioWorkletProcessor{
  constructor(options){super();this.core=new PlaybackCore(sampleRate,options.processorOptions?.bufferMs||120);this.tick=0;this.port.onmessage=({data:d})=>{
    if(d.type==='chunk')this.core.enqueue({...d,samples:new Float32Array(d.samples)});
    if(d.type==='end')this.core.end(d.runId);
    if(d.type==='stop')this.port.postMessage({type:'stopped',runId:d.runId,partialMs:this.core.stop(d.runId)});
    if(d.type==='buffer')this.core.bufferMs=d.bufferMs;
  };}
  process(_inputs,outputs){const out=outputs[0][0],keys=this.core.render(out);if(keys.length)this.port.postMessage({type:'played',keys});if(++this.tick%60===0){let p=0;for(const n of out)p+=n*n;this.port.postMessage({type:'stats',queueMs:this.core.queuedMs(),underruns:this.core.underruns,playedFrames:this.core.playedFrames,level:Math.sqrt(p/out.length)});}return true;}
}
registerProcessor('continuous-playback',ContinuousPlayback);
