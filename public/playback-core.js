export class PlaybackCore {
  constructor(rate=48000,bufferMs=120){Object.assign(this,{rate,bufferMs,queue:[],ended:new Set(),started:false,underruns:0,playedFrames:0});}
  enqueue(item){this.queue.push({...item,cursor:0});}
  queuedMs(){return this.queue.reduce((s,q)=>s+Math.max(0,q.samples.length-q.cursor)/q.rate*1000,0);}
  end(id){this.ended.add(id);}
  stop(id){const head=this.queue.find(q=>q.runId===id);const ms=head?Math.min(head.cursor,head.samples.length)/head.rate*1000:0;this.queue=this.queue.filter(q=>q.runId!==id);this.ended.delete(id);if(!this.queue.length)this.started=false;return ms;}
  render(out){
    out.fill(0);const completed=[];
    if(!this.started){const q=this.queue[0];if(!q||(this.queuedMs()<this.bufferMs&&!this.ended.has(q.runId)))return completed;this.started=true;}
    const advance=()=>{while(this.queue[0]&&this.queue[0].cursor>=this.queue[0].samples.length-1e-6){const q=this.queue.shift();completed.push(q.key);const next=this.queue[0];if(next&&next.runId===q.runId&&next.rate===q.rate)next.cursor+=Math.max(0,q.cursor-q.samples.length);if(!next&&!this.ended.has(q.runId)){this.underruns++;this.started=false;}}};
    for(let i=0;i<out.length;i++){advance();const q=this.queue[0];if(!q){this.started=false;break;}const j=Math.floor(q.cursor),f=q.cursor-j;const next=q.samples[j+1]??(this.queue[1]?.runId===q.runId?this.queue[1].samples[0]:q.samples[j]);out[i]=q.samples[j]+(next-q.samples[j])*f;q.cursor+=q.rate/this.rate;this.playedFrames++;}
    advance();return completed;
  }
}
