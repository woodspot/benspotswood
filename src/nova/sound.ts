// Nova Frontier sounds, all made with Web Audio (no files).
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let muted = localStorage.getItem('novafrontier.muted') === '1';

export const isMuted = () => muted;
export function setMuted(m: boolean): void {
  muted = m;
  localStorage.setItem('novafrontier.muted', m ? '1' : '0');
  if (master) master.gain.value = m ? 0 : 0.55;
}

export function unlock(): void {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.55;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume();
}

function tone(freq: number, to: number, dur: number, type: OscillatorType, vol: number, delay = 0): void {
  if (!ctx || !master || muted) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function hiss(dur: number, filter: BiquadFilterType, freq: number, vol: number): void {
  if (!ctx || !master || muted) return;
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = filter;
  f.frequency.setValueAtTime(freq, t);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur);
}

const last: Record<string, number> = {};
function every(key: string, ms: number): boolean {
  const now = performance.now();
  if (now - (last[key] ?? 0) < ms) return false;
  last[key] = now;
  return true;
}

export const sfx = {
  select() { if (every('sel', 60)) tone(880, 990, 0.06, 'triangle', 0.08); },
  order() { if (every('ord', 80)) { tone(520, 620, 0.06, 'triangle', 0.09); tone(780, 780, 0.06, 'triangle', 0.07, 0.05); } },
  attack() { if (every('atk', 80)) { tone(330, 220, 0.09, 'square', 0.05); tone(440, 330, 0.09, 'square', 0.04, 0.06); } },
  hit() { if (every('hit', 70)) { const f = 900 + Math.random() * 500; tone(f, f * 0.35, 0.09, 'sawtooth', 0.035); } },
  thunk() { if (every('thk', 60)) { hiss(0.12, 'lowpass', 900, 0.12); tone(180, 60, 0.12, 'sine', 0.08); } },
  shoot() { if (every('sht', 70)) { tone(1400, 300, 0.12, 'square', 0.025); hiss(0.08, 'highpass', 3000, 0.04); } },
  chop() { if (every('chop', 160)) tone(420, 300, 0.04, 'square', 0.03); },
  die() { if (every('die', 90)) { hiss(0.45, 'lowpass', 1400, 0.25); tone(220, 40, 0.4, 'sine', 0.12); } },
  crumble() { hiss(1.1, 'lowpass', 900, 0.4); tone(110, 30, 0.9, 'sawtooth', 0.1); },
  built() { [523, 659, 784].forEach((f, i) => tone(f, f, 0.14, 'triangle', 0.12, i * 0.08)); },
  trained() { if (every('trn', 200)) { tone(660, 660, 0.08, 'triangle', 0.1); tone(990, 990, 0.12, 'triangle', 0.1, 0.07); } },
  research() { [660, 880, 1320].forEach((f, i) => tone(f, f, 0.18, 'sine', 0.12, i * 0.08)); },
  alert() { if (every('alert', 800)) { tone(440, 440, 0.18, 'square', 0.07); tone(330, 330, 0.24, 'square', 0.07, 0.2); } },
  nope() { if (every('nope', 150)) tone(200, 150, 0.15, 'square', 0.05); },
  place() { tone(160, 90, 0.15, 'triangle', 0.25); },
  level() { [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.2, 'triangle', 0.13, i * 0.09)); },
  rally() { tone(200, 900, 0.5, 'sawtooth', 0.07); tone(300, 1200, 0.5, 'square', 0.03, 0.05); },
  objective() { [784, 988, 1175].forEach((f, i) => tone(f, f, 0.22, 'sine', 0.14, i * 0.09)); },
  win() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, f, 0.3, 'triangle', 0.14, i * 0.12)); },
  lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, f * 0.98, 0.35, 'triangle', 0.13, i * 0.18)); },
};
