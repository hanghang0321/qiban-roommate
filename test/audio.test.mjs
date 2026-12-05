import test from 'node:test';
import assert from 'node:assert/strict';
import {RoomAudio} from '../public/audio.js';
import {PlaybackCore} from '../public/playback-core.js';
function fixture(rate=48000){
 const sent=[],core=new PlaybackCore(48000,0),audio=new RoomAudio(e=>sent.push(e));audio.context={currentTime:0,sampleRate:48000,state:'running'};
 audio.player={port:{postMessage:d=>{if(d.type==='chunk')core.enqueue({...d,samples:new Float32Array(d.samples)});if(d.type==='end')core.end(d.runId);if(d.type==='stop')audio.playbackEvent({type:'stopped',runId:d.runId,partialMs:core.stop(d.runId)});}}};audio.inputRate=rate;
 const chunk=(id,count=4800,turn='turn-1')=>{audio.contextEvent({run_id:'run-1',turn_id:turn,chunk_id:id});const data=new Int16Array(count).fill(8192);audio.receive(data.buffer);};
 const render=n=>{const out=new Float32Array(n);const keys=core.render(out);audio.playbackEvent({type:'played',keys});return out;};return{audio,sent,core,chunk,render};
}
test('continuous playout has no silence inserted at packet boundaries',()=>{
 const core=new PlaybackCore(48000,100);for(let i=0;i<10;i++)core.enqueue({key:i,runId:'r',rate:48000,samples:new Float32Array(960).fill(.25)});core.end('r');
 const out=new Float32Array(9600),keys=core.render(out);assert.equal(keys.length,10);assert.ok(out.every(n=>n===.25));
});
test('jitter buffer waits for its threshold but flushes short final replies',()=>{
 const core=new PlaybackCore(48000,120);core.enqueue({key:1,runId:'r',rate:48000,samples:new Float32Array(960).fill(.5)});const out=new Float32Array(960);core.render(out);assert.ok(out.every(n=>n===0));core.end('r');core.render(out);assert.ok(out.every(n=>n===.5));
});
test('16 kHz downlink is resampled to the hardware clock without speeding up',()=>{
 const core=new PlaybackCore(48000,0);core.enqueue({key:1,runId:'r',rate:16000,samples:new Float32Array(1600).fill(.5)});core.end('r');const out=new Float32Array(4800);core.render(out);assert.ok(out.every(n=>Math.abs(n-.5)<.001));assert.equal(core.playedFrames,4800);
});
test('interruption acknowledges fully played chunks before unfinished head duration',()=>{
 const f=fixture();f.chunk('1');f.chunk('2');f.chunk('3');f.render(8160);f.audio.stop('run-1');assert.deepEqual(f.sent.map(e=>e.action),['playback.chunk.completed','playback.stopped']);assert.equal(f.sent[1].played_audio_ms,70);f.audio.stop('run-1');assert.equal(f.sent.length,2);
});
test('audio done waits for the worklet to actually consume the tail',()=>{
 const f=fixture();f.chunk('1');f.chunk('2');f.audio.done({run_id:'run-1',turn_id:'turn-1'});assert.equal(f.sent.length,0);f.render(4800);assert.equal(f.sent.length,1);f.render(4800);assert.deepEqual(f.sent.map(e=>e.action),['playback.chunk.completed','playback.chunk.completed','playback.completed']);f.audio.done({run_id:'run-1',turn_id:'turn-1'});assert.equal(f.sent.length,3);
});
test('proactive empty IDs emit only the internal completion, never invalid public receipts',()=>{
 const f=fixture();f.chunk('',4800,'');f.audio.done({run_id:'run-1',turn_id:''});f.render(4800);assert.deepEqual(f.sent,[{action:'qiban.playback.completed',run_id:'run-1'}]);
});
test('notification mute preserves timing and acknowledgements while outputting silence',()=>{
 const f=fixture();f.audio.options.notificationSpeech=false;f.chunk('',4800,'');f.audio.done({run_id:'run-1'});assert.ok(f.render(4800).every(n=>n===0));assert.equal(f.sent.at(-1).action,'qiban.playback.completed');
});
