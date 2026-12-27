// Lockmere sounds and music, all made here with Web Audio: a low, patient pulse that quickens when there is trouble.
import { speaker } from '../gfx/speaker';
let ctx: AudioContext | null = null, out: GainNode | null = null, next = 0, beat = 0;
const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
let muted = get('lockmere.muted') === '1', music = get('lockmere.music') !== '0';
export const isMuted = () => muted, hasMusic = () => music;
export function setMuted(m: boolean): void { muted = m; set('lockmere.muted', m ? '1' : '0'); if (out) out.gain.value = m ? 0 : 0.5; }
export function setMusic(m: boolean): void { music = m; set('lockmere.music', m ? '1' : '0'); }
export function unlock(): void { if (!ctx) { ctx = speaker(); out = ctx.createGain(); out.gain.value = muted ? 0 : 0.5; out.connect(ctx.destination); } if (ctx.state === 'suspended') void ctx.resume(); }
function tone(f: number, dur: number, vol: number, type: OscillatorType = 'sine', at = 0, to = f): void {
  if (!ctx || !out || muted) return; const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.02, dur / 4)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.05);
}
export const play = {
  tap: () => tone(420, 0.05, 0.12, 'triangle', 0, 360), build: () => { tone(110, 0.14, 0.35, 'triangle', 0, 70); tone(900, 0.04, 0.06, 'square', 0.05, 500); }, no: () => tone(140, 0.18, 0.2, 'triangle', 0, 100),
  news: () => { tone(523, 0.3, 0.1); tone(659, 0.4, 0.08, 'sine', 0.1); }, bad: () => { tone(220, 0.35, 0.2, 'triangle'); tone(185, 0.6, 0.2, 'triangle', 0.18); },
  power: () => { tone(180, 0.9, 0.22, 'sawtooth', 0, 32); tone(95, 1.1, 0.2, 'triangle', 0.05, 30); }, siren: () => [0, 0.55, 1.1].forEach((a) => { tone(440, 0.28, 0.12, 'triangle', a, 880); tone(880, 0.28, 0.12, 'triangle', a + 0.27, 440); }),
  alarm: () => [0, 0.4, 0.8].forEach((a) => { tone(520, 0.18, 0.14, 'square', a, 700); tone(700, 0.18, 0.14, 'square', a + 0.18, 520); }), cheer: () => [330, 415, 494, 659, 831].forEach((f, n) => tone(f, 0.6, 0.14, 'triangle', n * 0.13)),
};
const BASS = [82.4, 82.4, 98, 73.4], HIGH = [329.6, 392, 440, 493.9, 587.3];
export function hum(tense: boolean): void {
  if (!ctx || !music || muted || ctx.state !== 'running' || ctx.currentTime < next) return;
  tone(BASS[(beat >> 3) % 4], tense ? 0.3 : 0.9, 0.09, 'triangle'); if (beat % 2 && Math.random() < 0.35) tone(HIGH[Math.floor(Math.random() * 5)], 1.6, 0.03); beat++; next = ctx.currentTime + (tense ? 0.32 : 0.95);
}
