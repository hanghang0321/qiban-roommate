import test from 'node:test';
import assert from 'node:assert/strict';
import {pcm16Wav} from '../public/voice-sample.js';
test('voice references are mono 16 kHz PCM WAV with bounded integer samples',async()=>{const blob=pcm16Wav(new Float32Array([-2,-.5,0,.5,2,NaN]));const b=await blob.arrayBuffer(),v=new DataView(b),text=(a,n)=>String.fromCharCode(...new Uint8Array(b,a,n));assert.equal(text(0,4),'RIFF');assert.equal(text(8,4),'WAVE');assert.equal(v.getUint16(22,true),1);assert.equal(v.getUint32(24,true),16000);assert.equal(v.getUint16(34,true),16);assert.equal(v.getInt16(44,true),-32768);assert.equal(v.getInt16(52,true),32767);assert.equal(v.getInt16(54,true),0);});
