// Keyboard and gamepad/joystick input, turned into smooth flight controls.
import { Controls } from './aircraft';
import { clamp } from './math';

const keys = new Set<string>();
const pressed: string[] = [];
const IGNORE = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

export function initInput() {
  addEventListener('keydown', (e) => {
    if (IGNORE.has((e.target as HTMLElement).tagName)) return;
    if (!keys.has(e.code)) pressed.push(e.code);
    keys.add(e.code);
    if (/^(Arrow|Space|Tab|Page)/.test(e.code)) e.preventDefault();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
}

/** Keys pressed since the last call (for one-shot actions). */
export const takePressed = () => pressed.splice(0);
export const down = (...codes: string[]) => codes.some((c) => keys.has(c));

/** The on-screen controls (written by touch.ts): stick -1..1 (y +1 = pulled back), held rudder and brake, a new throttle setting. */
export const touch = { on: false, x: 0, y: 0, rudder: 0, brake: false, throttle: null as number | null };
/** Gentle around the middle, full at the edge, for fine control with a thumb. */
const expo = (v: number) => v * (0.35 + 0.65 * Math.abs(v));

const FLAP_NOTCHES = [0, 1 / 3, 2 / 3, 1];
const dead = (v: number, d = 0.08) => (Math.abs(v) < d ? 0 : (v - Math.sign(v) * d) / (1 - d));

export interface Pilot {
  ctl: Controls;
  /** Flap lever notch, 0 to 3. */
  notch: number;
  autoTrim: boolean;
  invert: boolean;
  /** Gamepad present and in use, by name. */
  pad: string | null;
}

export const makePilot = (): Pilot => ({ ctl: { elevator: 0, aileron: 0, rudder: 0, throttle: 0.7, flaps: 0, brake: 0, trim: 0 }, notch: 0, autoTrim: true, invert: false, pad: null });

const firstSeen = new Map<number, readonly number[]>();
const active = new Set<string>();
/** A gamepad axis, once it has moved from where it first rested (so an untouched axis never overrides the keys). */
function liveAxis(pad: Gamepad, i: number): number | null {
  const v = pad.axes[i];
  if (v === undefined) return null;
  if (!firstSeen.has(pad.index)) firstSeen.set(pad.index, pad.axes.slice());
  const key = `${pad.index}:${i}`;
  if (!active.has(key)) {
    if (Math.abs(v - firstSeen.get(pad.index)![i]) < 0.15) return null;
    active.add(key);
  }
  return v;
}

/** Moves the controls towards what the keys and the gamepad ask for. pitchRate is the plane's, for auto-trim. */
export function updatePilot(pl: Pilot, dt: number, pitchRate: number, onGround: boolean) {
  const c = pl.ctl;
  const ramp = (cur: number, target: number, up: number, back: number) => {
    const rate = target === 0 || Math.sign(target) !== Math.sign(cur) ? back : up;
    return cur + clamp(target - cur, -rate * dt, rate * dt);
  };
  // Keyboard: W / ↑ pushes the nose down, like pushing a stick forward (flip with "invert").
  let ky = (down('KeyS', 'ArrowDown') ? 1 : 0) - (down('KeyW', 'ArrowUp') ? 1 : 0);
  if (pl.invert) ky = -ky;
  const kx = (down('KeyD', 'ArrowRight') ? 1 : 0) - (down('KeyA', 'ArrowLeft') ? 1 : 0);
  const kr = (down('KeyE') ? 1 : 0) - (down('KeyQ') ? 1 : 0);
  // On the ground the keys ask for less, so a held key lifts the nose without scraping the tail.
  let elev = ramp(c.elevator, ky * (onGround ? 0.45 : 0.8), 1.6, 3), ail = ramp(c.aileron, kx * 0.7, 2.2, 4), rud = ramp(c.rudder, kr, 2, 3);
  let thr = c.throttle + ((down('KeyR', 'PageUp') ? 1 : 0) - (down('KeyF', 'PageDown') ? 1 : 0)) * 0.5 * dt;
  let brake = down('KeyB', 'Space') ? 1 : 0;
  if (touch.on) {
    if (!kx) ail = expo(touch.x) * 0.85;
    if (!ky) elev = expo(touch.y) * (pl.invert ? -1 : 1) * (onGround ? 0.55 : 0.85);
  }
  if (touch.rudder && !kr) rud = ramp(c.rudder, touch.rudder, 2, 3);
  if (touch.brake) brake = 1;
  if (touch.throttle !== null) { thr = touch.throttle; touch.throttle = null; }

  pl.pad = null;
  for (const pad of navigator.getGamepads?.() ?? []) {
    if (!pad || !pad.connected) continue;
    pl.pad = pad.id.replace(/\(.*?\)/g, '').trim() || 'Gamepad';
    const std = pad.mapping === 'standard';
    const ax = (i: number) => liveAxis(pad, i);
    const sx = ax(0), sy = ax(1);
    if (sx !== null && !kx) ail = dead(sx);
    if (sy !== null && !ky) elev = dead(sy) * (pl.invert ? -1 : 1);
    if (std) {
      const rx = ax(2);
      if (rx !== null && !kr) rud = dead(rx, 0.12);
      thr += ((pad.buttons[7]?.value ?? 0) - (pad.buttons[6]?.value ?? 0)) * 0.6 * dt;
      if (pad.buttons[2]?.pressed) brake = 1;
    } else {
      // Flight sticks: twist for rudder, a throttle lever on its own axis.
      const tw = ax(5) ?? ax(3);
      if (tw !== null && !kr) rud = dead(tw, 0.12);
      const tl = ax(6) ?? ax(2);
      if (tl !== null) thr = (1 - tl) / 2;
      if (pad.buttons[0]?.pressed) brake = 1;
    }
    break;
  }
  c.elevator = elev; c.aileron = ail; c.rudder = rud; c.throttle = clamp(thr, 0, 1); c.brake = brake;

  // Auto-trim: with the stick centred, gently find the trim that stops the nose moving.
  if (pl.autoTrim && !onGround && Math.abs(c.elevator) < 0.05) c.trim = clamp(c.trim - pitchRate * 1.6 * dt, -0.6, 0.6);
  if (down('BracketLeft')) c.trim = clamp(c.trim - 0.15 * dt, -0.6, 0.6);
  if (down('BracketRight')) c.trim = clamp(c.trim + 0.15 * dt, -0.6, 0.6);
  c.flaps = FLAP_NOTCHES[pl.notch];
}

/** Gamepad buttons pressed since the last call (standard mapping), as pseudo key codes. */
const lastButtons = new Map<number, boolean[]>();
export function padPresses(): string[] {
  const out: string[] = [];
  for (const pad of navigator.getGamepads?.() ?? []) {
    if (!pad || pad.mapping !== 'standard') continue;
    const prev = lastButtons.get(pad.index) ?? [];
    const now = pad.buttons.map((b) => b.pressed);
    now.forEach((p, i) => { if (p && !prev[i]) out.push(`Pad${i}`); });
    lastButtons.set(pad.index, now);
  }
  return out;
}

export const FLAP_DEG = ['UP', '10°', '20°', '30°'];
export function setNotch(pl: Pilot, n: number) { pl.notch = clamp(n, 0, 3); }
