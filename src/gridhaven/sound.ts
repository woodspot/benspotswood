// Gridhaven sounds and music, all made here with Web Audio. The music is a slow, wandering tune that never repeats exactly.
import { speaker } from '../gfx/speaker';
let ctx: AudioContext | null = null, out: GainNode | null = null, next = 0, note = 4;
let muted = localStorage.getItem('gridhaven.muted') === '1';
let music = localStorage.getItem('gridhaven.music') !== '0';
export const isMuted = () => muted;
export const hasMusic = () => music;
export function setMuted(m: boolean): void { muted = m; localStorage.setItem('gridhaven.muted', m ? '1' : '0'); if (out) out.gain.value = m ? 0 : 0.5; }
export function setMusic(m: boolean): void { music = m; localStorage.setItem('gridhaven.music', m ? '1' : '0'); }
/** Browsers only allow sound after a tap or click. */
export function unlock(): void {
  if (!ctx) { ctx = speaker(); out = ctx.createGain(); out.gain.value = muted ? 0 : 0.5; out.connect(ctx.destination); }
  if (ctx.state === 'suspended') void ctx.resume();
}
function tone(f: number, dur: number, vol: number, type: OscillatorType = 'sine', at = 0, to = f): void {
  if (!ctx || !out || muted) return;
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.03, dur / 4)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.05);
}
export const play = {
  build: () => { tone(190, 0.09, 0.3, 'triangle', 0, 120); tone(520, 0.05, 0.08, 'square', 0.03, 300); },
  clear: () => tone(150, 0.2, 0.25, 'sawtooth', 0, 60),
  no: () => tone(170, 0.15, 0.2, 'triangle', 0, 130),
  tap: () => tone(640, 0.04, 0.1, 'triangle'),
  news: () => { tone(784, 0.5, 0.12); tone(988, 0.6, 0.08, 'sine', 0.12); },
  bad: () => { tone(330, 0.4, 0.18, 'triangle'); tone(247, 0.6, 0.18, 'triangle', 0.2); },
  cheer: () => [392, 494, 587, 740, 880].forEach((f, n) => tone(f, 0.6, 0.15, 'triangle', n * 0.12)),
  knock: () => [0, 0.16, 0.32].forEach((at) => { tone(150, 0.09, 0.35, 'triangle', at, 90); tone(420, 0.03, 0.06, 'square', at, 200); }),
};
/** Now and then a tram rings, a train whistles or a ferry sounds its horn. */
const CALLS = {
  tram: () => [0, 0.17].forEach((at) => { tone(1568, 0.5, 0.05, 'sine', at); tone(2637, 0.3, 0.02, 'sine', at); }),
  rail: () => [0, 0.55].forEach((at, n) => [622, 740, 932].forEach((f) => tone(f * 0.97, n ? 0.9 : 0.4, 0.028, 'triangle', at, f))),
  ferry: () => { tone(116, 1.3, 0.12, 'triangle'); tone(174, 1.3, 0.05, 'triangle'); },
};
let due = 0;
export function passing(kinds: (keyof typeof CALLS)[]): void {
  if (!ctx || muted || ctx.state !== 'running' || !kinds.length || ctx.currentTime < due) return;
  if (due) CALLS[kinds[Math.floor(Math.random() * kinds.length)]]();
  due = ctx.currentTime + 14 + Math.random() * 22;
}
const SCALE = [146.8, 164.8, 196, 220, 246.9, 293.7, 329.6, 392, 440, 493.9];
/** Call often; it adds a note whenever the last one is nearly over. */
export function hum(): void {
  if (!ctx || !music || muted || ctx.state !== 'running') return;
  if (ctx.currentTime < next) return;
  note = Math.max(0, Math.min(SCALE.length - 1, note + Math.floor(Math.random() * 5) - 2));
  tone(SCALE[note], 2.6, 0.055); tone(SCALE[note] * 2, 1.4, 0.012, 'triangle');
  if (Math.random() < 0.3) tone(SCALE[note % 5] / 2, 4.5, 0.05);
  next = ctx.currentTime + [0.7, 0.7, 1.4, 1.4, 2.1, 3.5][Math.floor(Math.random() * 6)];
}
