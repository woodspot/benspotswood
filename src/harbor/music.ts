// The band. Slow jazz for driving about, lighter by day than by night, and something much harder for a chase.
import { burst, clang, tone, type Kit } from './synth';

const hz = (n: number): number => 440 * 2 ** ((n - 69) / 12);
/** A chord: the bass note, the notes above it, and a scale that fits. */
type Chord = [number, number[]];
const NIGHT: Chord[] = [[38, [53, 57, 60, 64]], [34, [53, 56, 60, 62]], [40, [55, 58, 62, 64]], [33, [55, 58, 61, 66]], [38, [53, 57, 60, 64]], [43, [53, 58, 62, 69]], [40, [55, 58, 62, 64]], [33, [55, 61, 65, 70]]];
const DAY: Chord[] = [[41, [57, 60, 64, 67]], [38, [53, 57, 60, 64]], [43, [58, 62, 65, 69]], [36, [58, 62, 64, 69]], [45, [55, 60, 64, 67]], [38, [54, 60, 63, 66]], [43, [58, 62, 65, 69]], [36, [58, 61, 64, 69]]];
/** Short tunes, as [half beat to start on, note, half beats long]. They sit over two bars. */
const TUNES = { night: [[[1, 69, 1], [2, 72, 3], [6, 71, 1], [7, 69, 1], [9, 65, 5]], [[3, 74, 1], [4, 72, 2], [6, 69, 3], [11, 68, 1], [12, 69, 4]], [[0, 65, 1], [1, 67, 1], [2, 69, 4], [8, 64, 2], [10, 62, 5]]], day: [[[1, 72, 1], [2, 76, 2], [5, 74, 1], [6, 72, 2], [9, 69, 4]], [[0, 67, 1], [1, 69, 1], [2, 72, 3], [6, 74, 2], [8, 72, 5]], [[3, 79, 1], [4, 76, 2], [6, 74, 1], [7, 72, 1], [8, 69, 6]]] };
export interface Mood { hot: boolean; danger: number; night: boolean }
export class Band {
  private next = 0; private beat = 0; private hot = false; private pick = 0; private shake: GainNode; private room: GainNode;
  constructor(private k: Kit) { const c = k.c, l = c.createOscillator(), d = c.createGain(); this.shake = c.createGain(); this.shake.gain.value = 0.8; l.frequency.value = 4.6; d.gain.value = 0.2; l.connect(d).connect(this.shake.gain); l.start(); this.room = c.createGain(); this.room.connect(k.music); const w = c.createGain(); w.gain.value = 0.35; this.room.connect(w).connect(k.hall); this.shake.connect(this.room); }
  // ── Players ────────────────────────────────────────────────────
  private bass(n: number, at: number, dur: number, vol = 0.34): void { const f = hz(n), bus = this.room; tone(this.k, f, dur, vol, { at, type: 'triangle', atk: 0.012, bus }); tone(this.k, f * 2, dur * 0.7, vol * 0.42, { at, type: 'triangle', atk: 0.008, bus }); tone(this.k, f * 3, dur * 0.3, vol * 0.18, { at, atk: 0.004, bus }); burst(this.k, 900, 0.03, vol * 0.25, { at, q: 1.5, bus }); }
  private keys(notes: number[], at: number, dur: number, vol: number): void { notes.forEach((n, j) => { const f = hz(n), a = at + j * 0.011; tone(this.k, f, dur, vol, { at: a, atk: 0.006, bus: this.shake }); tone(this.k, f * 2.002, dur * 0.45, vol * 0.3, { at: a, atk: 0.004, bus: this.shake }); tone(this.k, f * 7, 0.12, vol * 0.13, { at: a, atk: 0.002, bus: this.shake }); }); }
  private vibes(n: number, at: number, dur: number, vol: number): void { const f = hz(n); tone(this.k, f, dur + 1.1, vol, { at, atk: 0.004, bus: this.shake, wet: 0.3 }); tone(this.k, f * 4, 0.4, vol * 0.28, { at, atk: 0.002, bus: this.shake }); }
  /** A trumpet with a mute in it, a little late and a little unsteady. */
  private horn(n: number, at: number, dur: number, vol: number): void {
    const c = this.k.c, t = c.currentTime + at, f = hz(n), o = c.createOscillator(), v = c.createOscillator(), vd = c.createGain(), q = c.createBiquadFilter(), q2 = c.createBiquadFilter(), g = c.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f * 0.965, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.07); v.frequency.value = 5.2; vd.gain.setValueAtTime(0, t); vd.gain.linearRampToValueAtTime(f * 0.009, t + Math.min(dur, 0.6)); v.connect(vd).connect(o.frequency); q.type = 'bandpass'; q.frequency.value = 1350; q.Q.value = 1.6; q2.type = 'lowpass'; q2.frequency.value = 2700; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.05); g.gain.setTargetAtTime(vol * 0.7, t + 0.06, 0.2); g.gain.setTargetAtTime(0, t + dur * 0.85, 0.06); o.connect(q).connect(q2).connect(g).connect(this.room); const w = c.createGain(); w.gain.value = 0.5; g.connect(w).connect(this.k.hall); o.start(t); v.start(t); o.stop(t + dur + 0.5); v.stop(t + dur + 0.5);
  }
  private kick(at: number, vol: number): void { tone(this.k, 130, 0.2, vol, { at, end: 42, atk: 0.002, bus: this.room }); burst(this.k, 2400, 0.012, vol * 0.3, { at, bus: this.room }); }
  private snare(at: number, vol: number): void { burst(this.k, 2100, 0.17, vol, { at, q: 0.5, bus: this.room }); tone(this.k, 205, 0.1, vol * 0.7, { at, end: 160, type: 'triangle', atk: 0.002, bus: this.room }); }
  private stab(notes: number[], at: number, dur: number, vol: number, open: number): void { for (const n of notes) for (const d of [0.996, 1.005]) tone(this.k, hz(n) * d, dur, vol, { at, type: 'sawtooth', cut: open, q: 1.2, atk: 0.012, bus: this.room }); }
  // ── Playing ────────────────────────────────────────────────────
  play(m: Mood): void {
    const now = this.k.c.currentTime; if (m.hot !== this.hot) { this.hot = m.hot; this.beat = 0; this.next = Math.max(now + 0.05, Math.min(this.next, now + 0.2)); } if (this.next < now - 0.4) this.next = now + 0.05;
    while (this.next < now + 0.22) { const at = Math.max(0, this.next - now); this.next += m.hot ? this.chase(at, m.danger) : this.stroll(at, m.night); this.beat++; }
  }
  /** One half beat of the slow tune. Gives how long it lasts. */
  private stroll(at: number, night: boolean): number {
    const s = this.beat % 8, bar = Math.floor(this.beat / 8), L = night ? NIGHT : DAY, [root, notes] = L[bar % 8], after = L[(bar + 1) % 8][0], turn = Math.floor(bar / 8) % 5, beatLen = night ? 0.8 : 0.62, half = s % 2 ? beatLen * 0.38 : beatLen * 0.62, bus = this.room, r = Math.random;
    // Five turns through the chords: a duo, vibraphone, trumpet, keys alone, and a rest with only brushes and bass.
    if (turn !== 3 && s % 2 === 0) { const third = notes.map((n) => n % 12).includes((root + 3) % 12) ? 3 : 4, walk = [root, root + third, root + 7, after + (r() < 0.5 ? 1 : -1)]; this.bass(walk[s / 2] + (walk[s / 2] < 33 ? 12 : 0), at, beatLen * 0.95, s ? 0.27 : 0.33); } else if (turn === 3 && s === 0) this.bass(root, at, beatLen * 3, 0.26);
    if (turn !== 4) { if (s === 0) this.keys(notes, at, beatLen * 3.4, 0.042); else if (s === 5 && r() < 0.55 || s === 3 && r() < 0.25) this.keys(notes.slice(1), at, beatLen * 0.8, 0.03); }
    if (turn !== 3) { if (s % 4 === 2) burst(this.k, 3600, 0.16, 0.05, { at, q: 0.5, atk: 0.012, bus }); if (s % 2 === 0) burst(this.k, 6200, beatLen * 0.7, 0.012, { at, q: 0.4, atk: beatLen * 0.3, bus }); if (s % 4 === 0 || s % 4 === 3 || s % 4 === 2) burst(this.k, 8800, 0.09, s % 4 === 3 ? 0.014 : 0.02, { at, pass: 'highpass', bus }); if (s === 0) this.kick(at, 0.1); }
    if (s === 0 && bar % 2 === 0) this.pick = r() < 0.8 ? Math.floor(r() * 3) : -1; const tune = (night ? TUNES.night : TUNES.day)[this.pick]; if (tune && (turn === 1 || turn === 2)) for (const [on, n, len] of tune) if (on === this.beat % 16) { const fit = this.fit(n, notes, root); if (turn === 1) this.vibes(fit, at, len * beatLen / 2, 0.05); else this.horn(fit, at + 0.02, len * beatLen / 2, 0.085); }
    return half;
  }
  /** Move a tune note to the closest one that sits well on the chord. */
  private fit(n: number, notes: number[], root: number): number { const ok = [...notes, root].map((q) => q % 12); for (const d of [0, -1, 1, -2, 2, 3]) if (ok.includes((n + d + 120) % 12)) return n + d; return n; }
  /** One quarter of a beat of the chase. More players join as it gets more dangerous. */
  private chase(at: number, danger: number): number {
    const s = this.beat % 16, bar = Math.floor(this.beat / 16), base = [38, 38, 34, 33][bar % 4], up = [0, 0, 12, 0, 3, 0, 10, 0, 0, 5, 12, 0, 6, 5, 3, 0][s], bus = this.room, open = 500 + danger * 1500 + 260 * Math.sin(this.beat * 0.2), f = hz(base + up);
    tone(this.k, f, 0.12, 0.17, { at, type: 'sawtooth', cut: open, q: 3, atk: 0.004, bus }); tone(this.k, f * 2, 0.09, 0.06, { at, type: 'square', cut: open * 1.6, atk: 0.004, bus });
    if (s === 0 || s === 6 || s === 10) this.kick(at, 0.42); if (s === 4 || s === 12) this.snare(at, 0.2); if (bar % 4 === 3 && s > 12) this.snare(at, 0.1 + (s - 12) * 0.03); if (s % 2 === 0 || danger > 0.5) burst(this.k, 8200, s % 4 === 2 ? 0.07 : 0.028, s % 4 === 2 ? 0.05 : 0.035, { at, pass: 'highpass', bus });
    if (bar > 0 && (s === 0 || s === 3 || (danger > 0.35 && s === 11))) this.stab([base + 24, base + 27, base + 31], at, s ? 0.15 : 0.32, 0.03, 1500 + danger * 1600); if (bar % 8 === 0 && s === 0) { burst(this.k, 5200, 1.5, 0.13, { at, pass: 'highpass', bus }); } if (s === 0 && bar % 2 === 1) for (const n of [62, 65, 69]) tone(this.k, hz(n + 12), 1.6, 0.016 + danger * 0.012, { at, type: 'sawtooth', cut: 2400, atk: 0.5, bus: this.shake }); if (danger > 0.65 && s % 8 === 4) clang(this.k, 540, 0.25, 0.035, { at, bus });
    return 60 / 144 / 4;
  }
}
