// Ascent sounds, all made with Web Audio (no files).
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let muted = localStorage.getItem('ascent.muted') === '1';
let rumble: { src: AudioBufferSourceNode; g: GainNode; f: BiquadFilterNode } | null = null;

export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  localStorage.setItem('ascent.muted', m ? '1' : '0');
  if (master) master.gain.value = m ? 0 : 0.5;
}
export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') void ctx.resume();
}
function tone(freq: number, to: number, dur: number, type: OscillatorType, vol: number, delay = 0) {
  if (!ctx || !master || muted) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}
function noise(dur: number, vol: number, freq: number, delay = 0) {
  if (!ctx || !master || !noiseBuf || muted) return;
  const t = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t);
  src.stop(t + dur);
}

export type Sfx = 'click' | 'build' | 'place' | 'good' | 'bad' | 'boom' | 'stage' | 'report' | 'recruit';
export function sfx(k: Sfx) {
  switch (k) {
    case 'click': tone(660, 520, 0.05, 'square', 0.04); break;
    case 'place': tone(300, 200, 0.12, 'triangle', 0.12); noise(0.1, 0.08, 900); break;
    case 'build': tone(520, 780, 0.12, 'triangle', 0.1); tone(780, 1040, 0.14, 'triangle', 0.08, 0.1); break;
    case 'good': [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.18, 'triangle', 0.1, i * 0.09)); break;
    case 'bad': tone(330, 180, 0.35, 'sawtooth', 0.07); break;
    case 'boom': noise(1.4, 0.5, 600); tone(90, 30, 1, 'sine', 0.3); break;
    case 'stage': noise(0.25, 0.25, 2400); tone(200, 80, 0.2, 'square', 0.05); break;
    case 'report': tone(880, 880, 0.08, 'sine', 0.06); tone(1175, 1175, 0.1, 'sine', 0.05, 0.08); break;
    case 'recruit': tone(440, 660, 0.15, 'sine', 0.08); break;
  }
}
/** The roar of engines during a flight; level 0 stops it. */
export function engine(level: number) {
  if (!ctx || !master || !noiseBuf) return;
  if (level <= 0 || muted) {
    if (rumble) { rumble.g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.15); const r = rumble; setTimeout(() => r.src.stop(), 600); rumble = null; }
    return;
  }
  if (!rumble) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    src.connect(f).connect(g).connect(master);
    src.start();
    rumble = { src, g, f };
  }
  rumble.g.gain.setTargetAtTime(0.35 * level, ctx.currentTime, 0.1);
  rumble.f.frequency.setTargetAtTime(200 + 500 * level, ctx.currentTime, 0.1);
}
