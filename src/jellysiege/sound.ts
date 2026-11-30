// Jelly Siege sounds, all made with Web Audio (no files).
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let muted = localStorage.getItem('jellysiege.muted') === '1';

export const isMuted = () => muted;
export function setMuted(m: boolean): void {
  muted = m;
  localStorage.setItem('jellysiege.muted', m ? '1' : '0');
  if (master) master.gain.value = m ? 0 : 0.6;
}

/** Call from a tap or click: browsers only allow sound after one. */
export function unlock(): void {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.6;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume();
}

function noise(c: AudioContext): AudioBuffer {
  if (noiseBuf) return noiseBuf;
  noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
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
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noise(ctx);
  const f = ctx.createBiquadFilter();
  f.type = filter;
  f.frequency.setValueAtTime(freq, t);
  if (filter === 'lowpass') f.frequency.exponentialRampToValueAtTime(80, t + dur);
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
  pop(big = false) {
    if (big) {
      tone(220, 60, 0.5, 'triangle', 0.35);
      hiss(0.4, 'lowpass', 1500, 0.3);
    } else if (every('pop', 28)) {
      const f = 520 + Math.random() * 380;
      tone(f, f * 0.45, 0.07, 'sine', 0.16);
    }
  },
  clang() {
    if (every('clang', 90)) tone(1500, 1300, 0.08, 'square', 0.04);
  },
  boom() {
    if (every('boom', 70)) hiss(0.3, 'lowpass', 900, 0.32);
  },
  zap() {
    if (every('zap', 70)) {
      tone(180 + Math.random() * 120, 90, 0.12, 'sawtooth', 0.06);
      hiss(0.08, 'highpass', 3000, 0.08);
    }
  },
  snipe() {
    if (every('snipe', 60)) {
      hiss(0.06, 'highpass', 2000, 0.18);
      tone(900, 200, 0.08, 'square', 0.03);
    }
  },
  frost() {
    if (every('frost', 120)) hiss(0.35, 'bandpass', 5000, 0.05);
  },
  flame() {
    if (every('flame', 90)) hiss(0.18, 'bandpass', 900, 0.08);
  },
  coin() {
    if (every('coin', 50)) {
      tone(1568, 1568, 0.08, 'square', 0.05);
      tone(2093, 2093, 0.14, 'square', 0.05, 0.06);
    }
  },
  spit() {
    if (every('spit', 70)) tone(700, 1100, 0.04, 'triangle', 0.035);
  },
  place() {
    tone(160, 90, 0.15, 'triangle', 0.3);
  },
  upgrade() {
    [660, 880, 1320].forEach((f, i) => tone(f, f, 0.18, 'triangle', 0.14, i * 0.07));
  },
  sell() {
    tone(1200, 1200, 0.08, 'square', 0.05);
    tone(1800, 1800, 0.12, 'square', 0.05, 0.07);
  },
  nope() {
    tone(200, 150, 0.15, 'square', 0.05);
  },
  leak() {
    if (every('leak', 200)) tone(110, 70, 0.3, 'sawtooth', 0.12);
  },
  start() {
    tone(523, 523, 0.12, 'triangle', 0.15);
    tone(784, 784, 0.18, 'triangle', 0.15, 0.1);
  },
  roundEnd() {
    [784, 988, 1175].forEach((f, i) => tone(f, f, 0.22, 'sine', 0.16, i * 0.09));
  },
  win() {
    [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, f, 0.3, 'triangle', 0.18, i * 0.14));
  },
  jam() {
    tone(500, 900, 0.1, 'sine', 0.14);
    tone(900, 1300, 0.1, 'sine', 0.1, 0.07);
  },
  gum() {
    if (every('gum', 150)) tone(140, 90, 0.18, 'triangle', 0.12);
  },
  squish() {
    if (every('squish', 120)) {
      tone(300, 120, 0.12, 'sine', 0.12);
      hiss(0.1, 'lowpass', 600, 0.1);
    }
  },
  dive() {
    if (every('dive', 300)) hiss(0.5, 'lowpass', 500, 0.2);
  },
  combo() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.16, 'triangle', 0.12, i * 0.06));
  },
  star() {
    [988, 1319, 1568].forEach((f, i) => tone(f, f, 0.2, 'sine', 0.12, i * 0.08));
  },
  spell() {
    tone(400, 1600, 0.35, 'sine', 0.12);
    hiss(0.3, 'highpass', 4000, 0.06);
  },
  lose() {
    [392, 330, 262, 196].forEach((f, i) => tone(f, f * 0.98, 0.35, 'triangle', 0.18, i * 0.2));
  },
};
