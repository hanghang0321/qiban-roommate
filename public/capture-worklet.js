class PCM16Capture extends AudioWorkletProcessor {
  constructor() { super(); this.buffer = new Int16Array(1600); this.offset = 0; this.phase = 0; this.sum = 0; this.count = 0; }
  process(inputs) {
    const channels = inputs[0];
    if (!channels?.length) return true;
    const samples = channels[0];
    for (let i = 0; i < samples.length; i++) {
      this.sum += samples[i]; this.count++; this.phase += 16000;
      if (this.phase >= sampleRate) {
        this.phase -= sampleRate;
        const value = Math.max(-1, Math.min(1, this.sum / this.count));
        this.buffer[this.offset++] = value < 0 ? value * 32768 : value * 32767;
        this.sum = 0; this.count = 0;
        if (this.offset === this.buffer.length) {
          let power=0;for(const n of this.buffer)power+=(n/32768)**2;
          this.port.postMessage({type:'level',level:Math.sqrt(power/this.buffer.length)});
          this.port.postMessage(this.buffer.buffer, [this.buffer.buffer]);
          this.buffer = new Int16Array(1600); this.offset = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor('pcm16-capture', PCM16Capture);
