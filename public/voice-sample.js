export function pcm16Wav(samples,rate=16000){
 const buffer=new ArrayBuffer(44+samples.length*2),v=new DataView(buffer),put=(offset,text)=>{for(let i=0;i<text.length;i++)v.setUint8(offset+i,text.charCodeAt(i));};
 put(0,'RIFF');v.setUint32(4,36+samples.length*2,true);put(8,'WAVE');put(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);put(36,'data');v.setUint32(40,samples.length*2,true);
 for(let i=0;i<samples.length;i++){const n=Math.max(-1,Math.min(1,Number.isFinite(samples[i])?samples[i]:0));v.setInt16(44+i*2,n<0?n*32768:n*32767,true);}return new Blob([buffer],{type:'audio/wav'});
}
export async function referenceWav(buffer,{start=0,duration=30}={}){
 const seconds=Math.min(30,duration,buffer.duration-start);if(start<0||!Number.isFinite(start)||!Number.isFinite(seconds)||seconds<.5)throw new Error('所选片段太短或超出音频范围');
 const context=new OfflineAudioContext(1,Math.floor(seconds*16000),16000),source=context.createBufferSource();source.buffer=buffer;source.connect(context.destination);source.start(0,start,seconds);const rendered=await context.startRendering();return pcm16Wav(rendered.getChannelData(0),16000);
}
