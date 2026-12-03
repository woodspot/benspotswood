// Hand-flown spaceflight: a ship coasting and burning among the Sun, Earth, the Moon and the planets.
// Positions are 2D, in metres, relative to the body whose pull dominates (its "sphere of influence").
// Every body's gravity is felt, so slingshots and lunar free returns come out of the physics.
import { CERES, EARTH, MARS, MOON, MOON_DIST, MOON_PERIOD_H, PLANETS, Planet, PStage, StageState, YEAR_H, burnStage, massFrom, stageThrust } from './physics';

export type BodyId = 'sun' | 'earth' | 'moon' | Planet;
export const AU = 1.495978707e11;
export interface SBody {
  id: BodyId; name: string; icon: string; color: string; parent: BodyId | null;
  mu: number; radius: number; soi: number;
  rho0: number; H: number; atmoTop: number; rotV: number;
  /** Height of the low orbit ships park in (m), and the most an orbit can reach out and still count as low. */
  low: number; lowMax: number;
}
const atmo = (b: { rho0: number; H: number; atmoTop: number; rotV: number }) => ({ rho0: b.rho0, H: b.H, atmoTop: b.atmoTop, rotV: b.rotV });
export const SB: Record<BodyId, SBody> = {
  sun: { id: 'sun', name: 'the Sun', icon: '☀️', color: '#ffd36a', parent: null, mu: 1.32712e20, radius: 6.957e8, soi: Infinity, rho0: 0, H: 1, atmoTop: 0, rotV: 0, low: 0, lowMax: 0 },
  earth: { id: 'earth', name: 'Earth', icon: '🌍', color: '#2f6fc0', parent: 'sun', mu: EARTH.mu, radius: EARTH.radius, soi: 9.24e8, ...atmo(EARTH), low: 200_000, lowMax: 3_000_000 },
  moon: { id: 'moon', name: 'the Moon', icon: '🌕', color: '#b9b9b4', parent: 'earth', mu: MOON.mu, radius: MOON.radius, soi: 6.61e7, ...atmo(MOON), low: 100_000, lowMax: 4_000_000 },
  mars: { id: 'mars', name: 'Mars', icon: '🔴', color: '#c1440e', parent: 'sun', mu: MARS.mu, radius: MARS.radius, soi: 5.77e8, ...atmo(MARS), low: 300_000, lowMax: 30_000_000 },
  ceres: { id: 'ceres', name: 'Ceres', icon: '☄️', color: '#9a958c', parent: 'sun', mu: CERES.mu, radius: CERES.radius, soi: 3.0e7, ...atmo(CERES), low: 100_000, lowMax: 3_000_000 },
  jupiter: { id: 'jupiter', name: 'Jupiter', icon: '🟠', color: '#d8a26a', parent: 'sun', mu: 1.26687e17, radius: 6.9911e7, soi: 4.82e10, rho0: 0, H: 27_000, atmoTop: 0, rotV: 12_600, low: 1.0e9, lowMax: 2.0e10 },
};
export const BODIES = Object.keys(SB) as BodyId[];
export const children = (b: BodyId) => BODIES.filter((c) => SB[c].parent === b);

// ---------- where everything is ----------
const TAU = Math.PI * 2;
const rad = (d: number) => (d * Math.PI) / 180;
/** Orbit around the parent: distance (m), angle (rad) and angular speed (rad/s) at time t (hours). Matches the Space map. */
function circle(b: BodyId, t: number): { r: number; a: number; w: number } {
  if (b === 'earth') return { r: AU, a: (TAU * t) / YEAR_H, w: TAU / (YEAR_H * 3600) };
  if (b === 'moon') return { r: MOON_DIST, a: (TAU * t) / MOON_PERIOD_H, w: TAU / (MOON_PERIOD_H * 3600) };
  const p = PLANETS[b as Planet];
  const syn = 1 / (1 / YEAR_H - 1 / p.yearH);
  return { r: p.au * AU, a: (TAU * t) / YEAR_H + rad(p.outDeg) - (TAU * (t - p.w0)) / syn, w: TAU / (p.yearH * 3600) };
}
export interface BState { x: number; y: number; vx: number; vy: number; ax: number; ay: number }
/** A body's position, velocity and acceleration, relative to the Sun. */
export function bodyState(b: BodyId, t: number): BState {
  if (b === 'sun') return { x: 0, y: 0, vx: 0, vy: 0, ax: 0, ay: 0 };
  const P = bodyState(SB[b].parent!, t);
  const { r, a, w } = circle(b, t);
  const c = Math.cos(a), s = Math.sin(a);
  return { x: P.x + r * c, y: P.y + r * s, vx: P.vx - r * w * s, vy: P.vy + r * w * c, ax: P.ax - r * w * w * c, ay: P.ay - r * w * w * s };
}
/** Where body b is relative to body ref. */
export function relPos(b: BodyId, ref: BodyId, t: number): { x: number; y: number; vx: number; vy: number } {
  if (b === ref) return { x: 0, y: 0, vx: 0, vy: 0 };
  const B = bodyState(b, t), R = bodyState(ref, t);
  return { x: B.x - R.x, y: B.y - R.y, vx: B.vx - R.vx, vy: B.vy - R.vy };
}

// ---------- the ship ----------
/** A ship's state: position and velocity relative to ref, and the time (game hours). */
export interface FS { ref: BodyId; x: number; y: number; vx: number; vy: number; t: number }
export const cloneFs = (f: FS): FS => ({ ...f });
export function circularFs(ref: BodyId, alt: number, angle: number, t: number): FS {
  const r = SB[ref].radius + alt, v = Math.sqrt(SB[ref].mu / r);
  return { ref, x: r * Math.cos(angle), y: r * Math.sin(angle), vx: -v * Math.sin(angle), vy: v * Math.cos(angle), t };
}
export const altOf = (f: FS) => Math.hypot(f.x, f.y) - SB[f.ref].radius;
export const speedOf = (f: FS) => Math.hypot(f.vx, f.vy);
/** Velocity relative to the turning ground (and the air). */
export function airVel(f: FS): [number, number] {
  const b = SB[f.ref], w = b.rotV / b.radius;
  return [f.vx + w * f.y, f.vy - w * f.x];
}
export function surfaceSpeeds(f: FS): { vert: number; horiz: number } {
  const [ux, uy] = airVel(f), r = Math.hypot(f.x, f.y);
  const vert = (ux * f.x + uy * f.y) / r;
  return { vert, horiz: (f.x * uy - f.y * ux) / r };
}
export function airDensity(f: FS): number {
  const b = SB[f.ref], alt = altOf(f);
  return b.rho0 > 0 && alt < b.atmoTop ? b.rho0 * Math.exp(-Math.max(0, alt) / b.H) : 0;
}

/** The two-body orbit around ref: heights of the low and high points (m above the surface), period (s), and whether it is closed. */
export interface Kep { ap: number; pe: number; e: number; a: number; period: number; bound: boolean; apR: number; peR: number }
export function kepOf(f: FS): Kep {
  const b = SB[f.ref];
  const r = Math.hypot(f.x, f.y), v2 = f.vx * f.vx + f.vy * f.vy;
  const en = v2 / 2 - b.mu / r;
  const h = f.x * f.vy - f.y * f.vx;
  const e = Math.sqrt(Math.max(0, 1 + (2 * en * h * h) / (b.mu * b.mu)));
  if (en >= 0) { const peR = (h * h) / b.mu / (1 + e); return { ap: Infinity, pe: peR - b.radius, e, a: Infinity, period: Infinity, bound: false, apR: Infinity, peR }; }
  const a = -b.mu / (2 * en);
  const apR = a * (1 + e), peR = a * (1 - e);
  return { ap: apR - b.radius, pe: peR - b.radius, e, a, period: TAU * Math.sqrt((a * a * a) / b.mu), bound: apR < b.soi, apR, peR };
}

/** What the ship is made of, as the physics needs it. */
export interface Craft {
  stages: PStage[]; sts: StageState[]; stage: number;
  /** Has a heat shield in front (or is a capsule on its own). */ shield: boolean;
  /** Parachutes aboard, and whether they are open. */ chutes: number; chuteOpen: boolean;
  /** Has landing legs. */ legs: boolean;
}
export const craftMass = (c: Craft) => massFrom(c.stages, c.sts, c.stage);
export const craftThrust = (c: Craft) => stageThrust(c.stages, c.sts, c.stage, 0, 1);
export function craftDv(c: Craft): number {
  let dv = 0;
  const sts = c.sts.map((s) => ({ prop: { ...s.prop }, srbProp: [...s.srbProp], srbOn: [...s.srbOn], up: [...s.up] }));
  for (let i = c.stage; i < c.stages.length; i++) dv += burnStage(c.stages, sts, i, 0).dv;
  return dv;
}
/** Drag area (m²). A heat shield is a wide, blunt nose: about 1 m² for every 120 kg, like real landers, so thin air can slow it. */
const dragArea = (c: Craft) => (c.chuteOpen ? 160 * Math.max(1, c.chutes) : 0) + (c.shield ? Math.max(8, craftMass(c) / 120) : 8);

export type Hold = 'pro' | 'retro' | 'out' | 'in' | 'surf' | 'node' | 'free';
export interface Node { t: number; dvx: number; dvy: number; label: string }
export interface Ctl { throttle: number; hold: Hold; heading: number; node?: Node | null; burned?: [number, number] }
/** The direction the ship points (radians, in the ref frame). */
export function headingOf(f: FS, ctl: Ctl): number {
  switch (ctl.hold) {
    case 'pro': return Math.atan2(f.vy, f.vx);
    case 'retro': return Math.atan2(-f.vy, -f.vx);
    case 'out': return Math.atan2(f.y, f.x);
    case 'in': return Math.atan2(-f.y, -f.x);
    case 'surf': { const [ux, uy] = airVel(f); return Math.hypot(ux, uy) < 0.5 ? Math.atan2(f.y, f.x) : Math.atan2(-uy, -ux); }
    case 'node': { const r = nodeLeft(ctl); return r ? Math.atan2(r[1], r[0]) : ctl.heading; }
    default: return ctl.heading;
  }
}
export function nodeLeft(ctl: Ctl): [number, number] | null {
  if (!ctl.node) return null;
  const b = ctl.burned ?? [0, 0];
  return [ctl.node.dvx - b[0], ctl.node.dvy - b[1]];
}

// ---------- gravity and the integrator ----------
function gravity(ref: BodyId, x: number, y: number, t: number, out: number[]) {
  const R = bodyState(ref, t);
  let ax = -R.ax, ay = -R.ay;
  for (const b of BODIES) {
    let bx = 0, by = 0;
    if (b !== ref) { const B = bodyState(b, t); bx = B.x - R.x; by = B.y - R.y; }
    const dx = x - bx, dy = y - by;
    const d2 = dx * dx + dy * dy;
    const k = SB[b].mu / (d2 * Math.sqrt(d2));
    ax -= k * dx; ay -= k * dy;
  }
  out[0] = ax; out[1] = ay;
}
const G = [0, 0];
/** Step size (s): a small fraction of how fast things change near each body, and never so long that a sphere of influence is skipped. */
function stepFor(f: FS, eta: number, careful: boolean): number {
  let h = Infinity;
  for (const b of BODIES) {
    let dx = f.x, dy = f.y, rvx = f.vx, rvy = f.vy;
    if (b !== f.ref) { const p = relPos(b, f.ref, f.t); dx -= p.x; dy -= p.y; rvx -= p.vx; rvy -= p.vy; }
    const d = Math.hypot(dx, dy);
    h = Math.min(h, eta * Math.sqrt((d * d * d) / SB[b].mu));
    if (b !== f.ref && SB[b].parent === f.ref) {
      const gap = d - SB[b].soi;
      const rv = Math.hypot(rvx, rvy);
      if (gap > 0 && rv > 0) h = Math.min(h, Math.max(60, (0.25 * gap) / rv));
    }
  }
  const alt = altOf(f);
  if (careful) h = Math.min(h, 1);
  if (alt < 20_000 || airDensity(f) > 0) h = Math.min(h, Math.max(0.05, (alt / Math.max(1, speedOf(f))) * 0.1), 0.5);
  return Math.max(0.02, h);
}
/** One RK4 step with gravity, drag (rho > 0) and a constant thrust push. */
function rk4(f: FS, h: number, thx: number, thy: number, dragK: number) {
  const b = SB[f.ref], w = b.rotV / b.radius;
  const deriv = (x: number, y: number, vx: number, vy: number, t: number, o: number[]) => {
    gravity(f.ref, x, y, t, G);
    let ax = G[0] + thx, ay = G[1] + thy;
    if (dragK > 0) {
      const alt = Math.hypot(x, y) - b.radius;
      if (alt < b.atmoTop) {
        const rho = b.rho0 * Math.exp(-Math.max(0, alt) / b.H);
        const ux = vx + w * y, uy = vy - w * x, u = Math.hypot(ux, uy);
        ax -= dragK * rho * u * ux; ay -= dragK * rho * u * uy;
      }
    }
    o[0] = vx; o[1] = vy; o[2] = ax; o[3] = ay;
  };
  const k1 = [0, 0, 0, 0], k2 = [0, 0, 0, 0], k3 = [0, 0, 0, 0], k4 = [0, 0, 0, 0];
  const t0 = f.t, hh = h / 3600;
  deriv(f.x, f.y, f.vx, f.vy, t0, k1);
  deriv(f.x + (k1[0] * h) / 2, f.y + (k1[1] * h) / 2, f.vx + (k1[2] * h) / 2, f.vy + (k1[3] * h) / 2, t0 + hh / 2, k2);
  deriv(f.x + (k2[0] * h) / 2, f.y + (k2[1] * h) / 2, f.vx + (k2[2] * h) / 2, f.vy + (k2[3] * h) / 2, t0 + hh / 2, k3);
  deriv(f.x + k3[0] * h, f.y + k3[1] * h, f.vx + k3[2] * h, f.vy + k3[3] * h, t0 + hh, k4);
  f.x += (h / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]);
  f.y += (h / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]);
  f.vx += (h / 6) * (k1[2] + 2 * k2[2] + 2 * k3[2] + k4[2]);
  f.vy += (h / 6) * (k1[3] + 2 * k2[3] + 2 * k3[3] + k4[3]);
  f.t += hh;
}
/** Move into a new sphere of influence if the ship has crossed one. Returns the new body, or null. */
function checkSoi(f: FS): BodyId | null {
  const r = Math.hypot(f.x, f.y);
  const par = SB[f.ref].parent;
  if (par && r > SB[f.ref].soi) { rebase(f, par); return par; }
  for (const c of children(f.ref)) {
    const p = relPos(c, f.ref, f.t);
    if (Math.hypot(f.x - p.x, f.y - p.y) < SB[c].soi) { rebase(f, c); return c; }
  }
  return null;
}
export function rebase(f: FS, to: BodyId) {
  const p = relPos(f.ref, to, f.t);
  f.x += p.x; f.y += p.y; f.vx += p.vx; f.vy += p.vy; f.ref = to;
}

/** Two-body coasting, exactly, for long time warps in a low closed orbit (no air, nothing else close enough to matter). */
export function canKepler(f: FS): boolean {
  const k = kepOf(f), b = SB[f.ref];
  return k.bound && k.pe > Math.max(b.atmoTop, 0) + 1000 && k.apR < (f.ref === 'sun' ? 0 : 0.06 * b.soi);
}
export function keplerCoast(f: FS, dt: number) {
  const mu = SB[f.ref].mu;
  const flip = f.x * f.vy - f.y * f.vx < 0;
  let { x, y, vx, vy } = f;
  if (flip) { y = -y; vy = -vy; }
  const r = Math.hypot(x, y), v2 = vx * vx + vy * vy, rv = x * vx + y * vy;
  const a = 1 / (2 / r - v2 / mu);
  const ex = ((v2 - mu / r) * x - rv * vx) / mu, ey = ((v2 - mu / r) * y - rv * vy) / mu;
  const e = Math.min(0.999999, Math.hypot(ex, ey));
  const om = e > 1e-9 ? Math.atan2(ey, ex) : 0;
  const nu0 = Math.atan2(y, x) - om;
  const E0 = 2 * Math.atan(Math.sqrt((1 - e) / (1 + e)) * Math.tan(nu0 / 2));
  const n = Math.sqrt(mu / (a * a * a));
  const M = ((E0 - e * Math.sin(E0) + n * dt) % TAU + TAU) % TAU;
  let E = e < 0.8 ? M : Math.PI;
  for (let i = 0; i < 30; i++) { const d = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E)); E -= d; if (Math.abs(d) < 1e-13) break; }
  const nu = 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2));
  const rr = a * (1 - e * Math.cos(E)), p = a * (1 - e * e), th = om + nu;
  const vr = Math.sqrt(mu / p) * e * Math.sin(nu), vt = Math.sqrt(mu / p) * (1 + e * Math.cos(nu));
  x = rr * Math.cos(th); y = rr * Math.sin(th);
  vx = vr * Math.cos(th) - vt * Math.sin(th); vy = vr * Math.sin(th) + vt * Math.cos(th);
  if (flip) { y = -y; vy = -vy; }
  f.x = x; f.y = y; f.vx = vx; f.vy = vy; f.t += dt / 3600;
}

export type FlyEvent =
  | { kind: 'soi'; body: BodyId }
  | { kind: 'stage' }
  | { kind: 'empty' }
  | { kind: 'touch'; vert: number; horiz: number }
  | { kind: 'burnup' }
  | { kind: 'chuteRip' }
  | { kind: 'air' };
/** Fastest a ship can hit the air without a heat shield (m/s), and how hard it can be pushed by the air. */
const HEAT_V: Partial<Record<BodyId, number>> = { earth: 2400, mars: 1700 };

/**
 * Fly for dt seconds: coast, burn (holding the chosen heading) and fall through the air.
 * Stops early at anything worth knowing: a new sphere of influence, staging, touching down, burning up.
 * maxSteps limits the work: the returned `used` says how much time actually passed.
 */
export function advance(f: FS, c: Craft | null, ctl: Ctl | null, dt: number, maxSteps = 4000): { used: number; ev: FlyEvent | null } {
  let left = dt, steps = 0;
  const thr = ctl && c ? ctl.throttle : 0;
  while (left > 1e-9 && steps < maxSteps) {
    // Coasting high above everything: jump straight there.
    if (thr <= 0 && canKepler(f) && left > 30) {
      const k = kepOf(f);
      const near = children(f.ref).some((ch) => { const p = relPos(ch, f.ref, f.t); return Math.hypot(p.x, p.y) - k.apR < 1.2 * SB[ch].soi; });
      if (!near) { keplerCoast(f, left); return { used: dt, ev: null }; }
    }
    steps++;
    let thx = 0, thy = 0, F = 0, m = 1;
    if (c && thr > 0) {
      F = craftThrust(c);
      if (F <= 0) {
        if (c.stage < c.stages.length - 1) { c.stage++; return { used: dt - left, ev: { kind: 'stage' } }; }
        return { used: dt - left, ev: { kind: 'empty' } };
      }
      m = craftMass(c);
      const hd = headingOf(f, ctl!);
      thx = ((F * thr) / m) * Math.cos(hd); thy = ((F * thr) / m) * Math.sin(hd);
    } else if (c) m = craftMass(c);
    const rho = airDensity(f);
    const h = Math.min(left, stepFor(f, 0.006, thr > 0 || rho > 0));
    const dragK = c && SB[f.ref].rho0 > 0 && altOf(f) < SB[f.ref].atmoTop * 1.05 ? (0.5 * dragArea(c)) / m : 0;
    const wasAir = rho > 0;
    rk4(f, h, thx, thy, dragK);
    left -= h;
    if (c && thr > 0) {
      const want = ((F * thr) / m) * h;
      const got = burnStage(c.stages, c.sts, c.stage, 0, want).dv;
      if (ctl!.node) {
        const b = ctl!.burned ?? (ctl!.burned = [0, 0]);
        const n = Math.hypot(thx, thy) || 1;
        b[0] += (got * thx) / n; b[1] += (got * thy) / n;
      }
    }
    const alt = altOf(f);
    if (alt <= 0) {
      const r = Math.hypot(f.x, f.y), k = SB[f.ref].radius / r;
      const s = surfaceSpeeds(f);
      f.x *= k; f.y *= k;
      return { used: dt - left, ev: { kind: 'touch', vert: s.vert, horiz: s.horiz } };
    }
    const rho2 = airDensity(f);
    if (c && rho2 > 0) {
      const [ux, uy] = airVel(f), u = Math.hypot(ux, uy);
      const lim = HEAT_V[f.ref] ?? Infinity;
      if (!c.shield && u > lim && 0.5 * rho2 * u * u > 800) return { used: dt - left, ev: { kind: 'burnup' } };
      if (c.chuteOpen && 0.5 * rho2 * u * u > 25_000) { c.chuteOpen = false; c.chutes = 0; return { used: dt - left, ev: { kind: 'chuteRip' } }; }
    }
    if (!wasAir && rho2 > 0) return { used: dt - left, ev: { kind: 'air' } };
    const soi = checkSoi(f);
    if (soi) return { used: dt - left, ev: { kind: 'soi', body: soi } };
  }
  return { used: dt - left, ev: null };
}

// ---------- looking ahead ----------
export let PRED_ETA = 0.006;
export interface PPoint { x: number; y: number; t: number; ref: BodyId }
export interface Prediction {
  pts: PPoint[];
  /** How it ends: hitting something, entering the air, or the end of the look-ahead. */
  end: 'impact' | 'air' | 'horizon' | 'loop';
  endBody?: BodyId;
  /** Spheres of influence it will enter: body and time (hours). */
  soi: { body: BodyId; t: number; i: number }[];
  /** Closest it comes to the target: distance from its centre (m), time (hours), and the point (relative to the target). */
  closest?: { d: number; t: number; i: number };
}
/** Coast ahead (no burning) and record the path. */
export function predict(f0: FS, c: Craft | null, target: BodyId | null, maxSteps = 2500, horizonH = 4 * 8766): Prediction {
  const f = cloneFs(f0);
  const pts: PPoint[] = [{ x: f.x, y: f.y, t: f.t, ref: f.ref }];
  const soi: Prediction['soi'] = [];
  let closest: Prediction['closest'];
  let swept = 0, prevA = Math.atan2(f.y, f.x), segRef = f.ref;
  const m = c ? craftMass(c) : 1;
  const dragK = c ? (0.5 * dragArea(c)) / m : 0;
  const t0 = f.t;
  let end: Prediction['end'] = 'horizon', endBody: BodyId | undefined;
  for (let i = 0; i < maxSteps; i++) {
    let h = stepFor(f, PRED_ETA, false);
    if (canKepler(f) && f.ref === segRef) {
      // A fine, even trace of a quiet closed orbit.
      const k = kepOf(f);
      h = Math.max(h, k.period / 180);
      keplerCoast(f, h);
    } else rk4(f, h, 0, 0, SB[f.ref].rho0 > 0 && altOf(f) < SB[f.ref].atmoTop * 1.05 ? dragK : 0);
    if (altOf(f) <= 0) { end = 'impact'; endBody = f.ref; pts.push({ x: f.x, y: f.y, t: f.t, ref: f.ref }); break; }
    const nb = checkSoi(f);
    if (nb) { soi.push({ body: nb, t: f.t, i: pts.length }); segRef = nb; swept = 0; prevA = Math.atan2(f.y, f.x); }
    pts.push({ x: f.x, y: f.y, t: f.t, ref: f.ref });
    if (target && target !== f.ref) {
      const p = relPos(target, f.ref, f.t);
      const d = Math.hypot(f.x - p.x, f.y - p.y);
      if (!closest || d < closest.d) closest = { d, t: f.t, i: pts.length - 1 };
    } else if (target && target === f.ref) {
      const d = Math.hypot(f.x, f.y);
      if (!closest || d < closest.d) closest = { d, t: f.t, i: pts.length - 1 };
    }
    const a = Math.atan2(f.y, f.x);
    let da = a - prevA;
    if (da > Math.PI) da -= TAU;
    if (da < -Math.PI) da += TAU;
    swept += da; prevA = a;
    if (Math.abs(swept) > TAU * 1.01 && kepOf(f).bound) { end = 'loop'; break; }
    if (f.t - t0 > horizonH) break;
    if (soi.length > 4) break;
  }
  return { pts, end, endBody, soi, closest };
}

// ---------- planning burns ----------
/** Coast to time t (hours) and return the state there. */
export function coastTo(f0: FS, t: number): FS {
  const f = cloneFs(f0);
  for (let g = 0; g < 200 && f.t < t - 1e-9; g++) advance(f, null, null, (t - f.t) * 3600, 20000);
  return f;
}
const unit = (x: number, y: number): [number, number] => { const d = Math.hypot(x, y) || 1; return [x / d, y / d]; };
/** A burn along the direction of travel (pro) and straight out from the body (rad) at time t. */
export function nodeAt(f0: FS, t: number, pro: number, radial = 0, label = 'Burn'): Node {
  const f = coastTo(f0, t);
  const [px, py] = unit(f.vx, f.vy);
  const [rx, ry] = [py, -px];
  const out = f.x * rx + f.y * ry >= 0 ? 1 : -1;
  return { t, dvx: pro * px + radial * out * rx, dvy: pro * py + radial * out * ry, label };
}
export const nodeDv = (n: Node) => Math.hypot(n.dvx, n.dvy);
/** The path after an instant burn. */
export function afterNode(f0: FS, n: Node): FS {
  const f = coastTo(f0, n.t);
  f.vx += n.dvx; f.vy += n.dvy;
  return f;
}
/** Burn time for dv (s), at full throttle, stage after stage. */
export function burnTime(c: Craft, dv: number): number {
  const sts = c.sts.map((x) => ({ prop: { ...x.prop }, srbProp: [...x.srbProp], srbOn: [...x.srbOn], up: [...x.up] }));
  let t = 0, left = dv;
  for (let i = c.stage; i < c.stages.length && left > 0.01; i++) {
    const r = burnStage(c.stages, sts, i, 0, left);
    t += r.time; left -= r.dv;
  }
  return left > 1 ? Infinity : t;
}

/** Time until the ship next reaches true anomaly nu (0 = low point, π = high point), hours. Only for closed orbits. */
export function timeToAnomaly(f: FS, nuT: number): number {
  const k = kepOf(f), mu = SB[f.ref].mu;
  if (!k.bound) {
    if (nuT !== 0) return NaN;
    // Hyperbola: time to the low point.
    const r = Math.hypot(f.x, f.y), rv = f.x * f.vx + f.y * f.vy;
    const a = 1 / (2 / r - (f.vx * f.vx + f.vy * f.vy) / mu);
    const e = k.e, cosh = (1 - r / a) / e;
    const H = Math.acosh(Math.max(1, cosh)) * (rv >= 0 ? 1 : -1);
    const n = Math.sqrt(mu / -(a * a * a));
    const M = e * Math.sinh(H) - H;
    return M < 0 ? -M / n / 3600 : NaN;
  }
  const flip = f.x * f.vy - f.y * f.vx < 0;
  const y = flip ? -f.y : f.y, vy = flip ? -f.vy : f.vy, x = f.x, vx = f.vx;
  const r = Math.hypot(x, y), v2 = vx * vx + vy * vy, rv = x * vx + y * vy;
  const ex = ((v2 - mu / r) * x - rv * vx) / mu, ey = ((v2 - mu / r) * y - rv * vy) / mu;
  const e = Math.hypot(ex, ey), om = Math.atan2(ey, ex);
  const nu0 = Math.atan2(y, x) - om;
  const Ef = (nu: number) => 2 * Math.atan(Math.sqrt((1 - e) / (1 + e)) * Math.tan(nu / 2));
  const Mf = (nu: number) => { const E = Ef(nu); return E - e * Math.sin(E); };
  const n = Math.sqrt(mu / (k.a * k.a * k.a));
  const dM = ((Mf(nuT === Math.PI ? Math.PI - 1e-9 : nuT) - Mf(nu0)) % TAU + TAU) % TAU;
  return dM / n / 3600;
}
/** A burn at the high or low point that makes the orbit round. */
export function planCircularise(f: FS, at: 'ap' | 'pe'): Node | string {
  const k = kepOf(f);
  if (at === 'ap' && !k.bound) return 'Not in a closed orbit: there is no high point';
  const dtH = timeToAnomaly(f, at === 'ap' ? Math.PI : 0);
  if (!Number.isFinite(dtH)) return 'Already past the low point';
  const t = f.t + dtH;
  const g = coastTo(f, t);
  const r = Math.hypot(g.x, g.y), v = Math.hypot(g.vx, g.vy);
  const vc = Math.sqrt(SB[f.ref].mu / r);
  return nodeAt(f, t, vc - v, 0, at === 'ap' ? 'Round off the orbit at its high point' : 'Brake into a round orbit at the low point');
}

/** How far from the goal a burn leaves the ship: the miss distance from the wanted low point at the target (m). */
function miss(f0: FS, n: Node, target: BodyId, goalR: number, horizonH: number): number {
  const f = afterNode(f0, n);
  const p = predict(f, null, target, 3000, horizonH);
  if (!p.closest) return 1e15;
  // Crashing into something else on the way is no good.
  if (p.end === 'impact' && p.endBody !== target) return 1e14 + p.closest.d;
  // Hitting the target itself: count how far below the goal it would pass, plus a penalty, so the search climbs out.
  if (p.end === 'impact') return 1e7 + goalR - SB[target].radius;
  return Math.abs(p.closest.d - goalR);
}
function hohmannSeed(f: FS, target: BodyId): { t: number; dv: number; horizonH: number } | string {
  const ref = f.ref, R = SB[ref], T = SB[target];
  const r1 = Math.hypot(f.x, f.y);
  const h = f.x * f.vy - f.y * f.vx, dir = h >= 0 ? 1 : -1;
  const n = (dir * Math.hypot(f.vx, f.vy)) / r1; // rad/s
  const th0 = Math.atan2(f.y, f.x);
  if (T.parent === ref) {
    // Out to a moon of this body.
    const r2 = circle(target, f.t).r;
    const a = (r1 + r2) / 2;
    const v1 = Math.sqrt(R.mu * (2 / r1 - 1 / a));
    const tof = Math.PI * Math.sqrt((a * a * a) / R.mu);
    const wT = circle(target, f.t).w;
    const tgtAt = (tau: number) => Math.atan2(relPos(target, ref, f.t + (tau + tof) / 3600).y, relPos(target, ref, f.t + (tau + tof) / 3600).x);
    // Solve: ship angle + π (where it arrives) = the target's angle on arrival.
    const rel = n - wT;
    let gap = (tgtAt(0) - (th0 + dir * Math.PI)) * dir;
    gap = ((gap % TAU) + TAU) % TAU;
    const tau = gap / Math.abs(rel);
    return { t: f.t + tau / 3600, dv: v1 - Math.hypot(f.vx, f.vy), horizonH: (tau + tof * 1.6) / 3600 };
  }
  if (R.parent === target) {
    // Back down from a moon to the body it circles: leave against the moon's own motion.
    const P = relPos(ref, target, f.t);
    const moonDir = Math.atan2(P.vy, P.vx);
    const rM = Math.hypot(P.x, P.y), aT = (rM + T.radius + T.low) / 2;
    const vArr = Math.sqrt(T.mu * (2 / rM - 1 / aT));
    const vinf = Math.max(100, Math.hypot(P.vx, P.vy) - vArr);
    const vp = Math.sqrt(vinf * vinf + (2 * R.mu) / r1);
    const e = 1 + (r1 * vinf * vinf) / R.mu, nuInf = Math.acos(-1 / e);
    const want = moonDir + Math.PI - dir * nuInf;
    let gap = (want - th0) * dir;
    gap = ((gap % TAU) + TAU) % TAU;
    const tau = gap / Math.abs(n);
    return { t: f.t + tau / 3600, dv: vp - Math.hypot(f.vx, f.vy), horizonH: (tau + Math.PI * Math.sqrt((aT * aT * aT) / T.mu) * 1.6) / 3600 };
  }
  if (R.parent && R.parent === T.parent) {
    // Between planets: leave along (or against) this planet's path round the Sun.
    const S = SB[R.parent];
    const P = relPos(ref, R.parent, f.t);
    const ra = Math.hypot(P.x, P.y), rb = circle(target, f.t).r;
    const a = (ra + rb) / 2;
    const vinf = Math.abs(Math.sqrt(S.mu * (2 / ra - 1 / a)) - Math.sqrt(S.mu / ra));
    const vp = Math.sqrt(vinf * vinf + (2 * R.mu) / r1);
    const e = 1 + (r1 * vinf * vinf) / R.mu, nuInf = Math.acos(-1 / e);
    const along = Math.atan2(P.vy, P.vx) + (rb > ra ? 0 : Math.PI);
    const want = along - dir * nuInf;
    let gap = (want - th0) * dir;
    gap = ((gap % TAU) + TAU) % TAU;
    const tau = gap / Math.abs(n);
    const tof = Math.PI * Math.sqrt((a * a * a) / S.mu);
    return { t: f.t + tau / 3600, dv: vp - Math.hypot(f.vx, f.vy), horizonH: (tau + tof * 1.35) / 3600 };
  }
  return `Can't plan a trip from ${R.name} to ${T.name} directly`;
}
/** How low to pass the target: low enough to brake into orbit (or skim the air), never into the ground. */
export function goalAlt(target: BodyId, shield: boolean): number {
  const T = SB[target];
  if (shield && T.rho0 > 0) return target === 'earth' ? 45_000 : 35_000;
  return T.low;
}
/**
 * Plan a transfer: when to burn and how hard, aimed to pass the target at goal height.
 * Starts from the textbook (Hohmann) answer, then nudges the time and size of the burn while watching the real path.
 */
export function planTransfer(f: FS, target: BodyId, shield: boolean): { node: Node; missKm: number } | string {
  if (!kepOf(f).bound) return 'Get into a closed orbit first';
  const seed = hohmannSeed(f, target);
  if (typeof seed === 'string') return seed;
  const goalR = SB[target].radius + goalAlt(target, shield);
  let t = seed.t, dv = seed.dv;
  const H = seed.horizonH;
  const cost = (tt: number, d: number) => miss(f, nodeAt(f, tt, d), target, goalR, H + (tt - seed.t));
  let best = cost(t, dv);
  // Scan nearby times and sizes first (the seed can be off a little), then refine.
  for (const k of [-0.06, -0.03, 0.03, 0.06]) {
    for (const dd of [-0.02, 0, 0.02]) {
      const per = kepOf(f).period / 3600;
      const tt = t + k * per, d2 = dv * (1 + dd);
      if (tt <= f.t) continue;
      const c2 = cost(tt, d2);
      if (c2 < best) { best = c2; t = tt; dv = d2; }
    }
  }
  let stT = kepOf(f).period / 3600 / 50, stD = Math.max(5, dv * 0.01);
  for (let it = 0; it < 70 && (stT > 1e-6 || stD > 0.01); it++) {
    let moved = false;
    for (const [a, b] of [[stT, 0], [-stT, 0], [0, stD], [0, -stD]]) {
      const tt = t + a, d2 = dv + b;
      if (tt <= f.t) continue;
      const c2 = cost(tt, d2);
      if (c2 < best) { best = c2; t = tt; dv = d2; moved = true; break; }
    }
    if (!moved) { stT /= 2; stD /= 2; }
    if (best < 2000) break;
  }
  return { node: nodeAt(f, t, dv, 0, `Transfer to ${SB[target].name}`), missKm: best / 1000 };
}
/** A small burn now (prograde and radial) that fixes the aim at the target. For use on the way there. */
export function planCorrection(f: FS, target: BodyId, shield: boolean): { node: Node; missKm: number } | string {
  const goalR = SB[target].radius + goalAlt(target, shield);
  const t = f.t + 60 / 3600;
  const p0 = predict(f, null, target, 3000);
  if (!p0.closest) return `Not heading for ${SB[target].name}`;
  const H = (p0.closest.t - f.t) * 1.5 + 24;
  let a = 0, b = 0;
  const cost = (x: number, y: number) => miss(f, nodeAt(f, t, x, y), target, goalR, H);
  let best = cost(0, 0);
  let st = 20;
  for (let it = 0; it < 90 && st > 0.005; it++) {
    let moved = false;
    for (const [da, db] of [[st, 0], [-st, 0], [0, st], [0, -st]]) {
      const c2 = cost(a + da, b + db);
      if (c2 < best) { best = c2; a += da; b += db; moved = true; break; }
    }
    if (!moved) st /= 2;
    if (best < 2000) break;
  }
  return { node: nodeAt(f, t, a, b, `Aim for ${SB[target].name}`), missKm: best / 1000 };
}
/** Brake at the low point of a pass into a low, round orbit. The low point comes from the real path (the parent's pull shifts it a lot). */
export function planCapture(f: FS): Node | string {
  const p = predict(f, null, f.ref, 4000, 24 * 400);
  if (!p.closest) return 'No low point ahead';
  if (p.end === 'impact' && p.endBody === f.ref) return 'On course to hit the surface: aim higher first';
  if (p.closest.t <= f.t + 1e-6) return 'Already past the low point';
  const t = p.closest.t;
  const g = coastTo(f, t);
  const r = Math.hypot(g.x, g.y), v = Math.hypot(g.vx, g.vy);
  return nodeAt(f, t, Math.sqrt(SB[f.ref].mu / r) - v, 0, `Brake into orbit around ${SB[f.ref].name}`);
}
/** The real low point ahead (from the path, not the two-body orbit): height (m) and time (hours). */
export function lowPointAhead(p: Prediction, ref: BodyId): { alt: number; t: number } | null {
  let best: { alt: number; t: number } | null = null;
  for (const q of p.pts) if (q.ref === ref) { const a = Math.hypot(q.x, q.y) - SB[ref].radius; if (!best || a < best.alt) best = { alt: a, t: q.t }; }
  return best;
}

// ---------- the Hohmann phase helper ----------
/** For a trip to a moon: how far ahead it is now, and how far ahead it should be when you burn (degrees). */
export function phaseHint(f: FS, target: BodyId): { now: number; best: number } | null {
  if (SB[target].parent !== f.ref) return null;
  const r1 = Math.hypot(f.x, f.y), r2 = circle(target, f.t).r;
  const a = (r1 + r2) / 2;
  const tof = Math.PI * Math.sqrt((a * a * a) / SB[f.ref].mu);
  const best = 180 - (circle(target, f.t).w * tof * 180) / Math.PI;
  const p = relPos(target, f.ref, f.t);
  let now = ((Math.atan2(p.y, p.x) - Math.atan2(f.y, f.x)) * 180) / Math.PI;
  now = ((now % 360) + 360) % 360;
  return { now, best };
}
/** Is the ship parked in a low orbit (one the rest of the game knows: stations, landings, transfers)? */
export function lowOrbitOf(f: FS): BodyId | null {
  if (f.ref === 'sun') return null;
  const k = kepOf(f), b = SB[f.ref];
  if (!k.bound || k.pe < Math.max(b.atmoTop, 0) + 5000 || k.ap > b.lowMax) return null;
  return f.ref;
}
