import fs from 'node:fs';
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';

// Read only this task's dedicated raw persistence root. Never expose reasoning,
// prompts, credentials, tool arguments, or raw tool results in the companion UI.
export class HarnessProgress {
  constructor(root, onProgress) { this.root = root; this.onProgress = onProgress; this.files = new Map(); }
  event(e) {
    const d = e.data || {};
    if (e.type === 'session') return;
    let text, phase;
    if (e.type === 'turn/start') { phase = 'working'; text = 'DSH 已接收任务，正在分析'; }
    if (e.type === 'step/start') { phase = 'working'; text = `DSH 正在执行第 ${Number(d.step)} 轮处理`; }
    if (e.type === 'tool/call') { phase = 'tool'; text = `DSH 正在调用工具：${String(d.name || '工具').slice(0, 64)}`; }
    if (e.type === 'tool/result') { phase = 'tool-result'; text = d.error ? 'DSH 收到工具错误，正在处理' : 'DSH 已收到工具结果，继续处理'; }
    if (e.type === 'llm/retry' || e.type === 'llm/retry-started') { phase = 'retry'; text = 'DSH 正在重试模型请求'; }
    if (e.type === 'approval/asked') { phase = 'attention'; text = 'DSH 需要额外授权，请检查任务或取消后调整要求'; }
    if (e.type === 'assistant/message') { phase = 'writing'; text = 'DSH 已生成一段回复，正在整理任务结果'; }
    if (text) this.onProgress({ text, phase, at: Date.now() });
  }
  poll() {
    const visit = (dir, depth = 0) => {
      if (depth > 3 || !fs.existsSync(dir)) return;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const file = path.join(dir, entry.name);
        if (entry.isSymbolicLink()) continue;
        if (entry.isDirectory()) visit(file, depth + 1);
        else if (entry.name === 'session.jsonl') this.read(file);
      }
    };
    try { visit(this.root); } catch { /* A task may be between file creation and rename. Retry next poll. */ }
  }
  read(file) {
    let state = this.files.get(file);
    if (!state) { state = { offset: 0, decoder: new StringDecoder('utf8'), partial: '' }; this.files.set(file, state); }
    const remaining = fs.statSync(file).size - state.offset;
    if (remaining <= 0) return;
    const buffer = Buffer.alloc(Math.min(remaining, 512 * 1024));
    const fd = fs.openSync(file, 'r'); let length;
    try { length = fs.readSync(fd, buffer, 0, buffer.length, state.offset); } finally { fs.closeSync(fd); }
    state.offset += length;
    const lines = (state.partial + state.decoder.write(buffer.subarray(0, length))).split('\n');
    state.partial = lines.pop();
    // Bound incomplete records; full token streams remain on disk for Harness.
    if (state.partial.length > 2 * 1024 * 1024) state.partial = '';
    for (const line of lines) { try { this.event(JSON.parse(line)); } catch {} }
  }
}
