// Ascent: rocket physics. Pure functions in SI units (m, kg, s, N). No game state, no UI.
import { PARTS, PartId } from './data';

export const G0 = 9.80665;

export interface Body { id: 'earth' | 'moon' | 'mars' | 'ceres'; radius: number; mu: number; rho0: number; H: number; atmoTop: number; rotV: number; g: number }
export const EARTH: Body = { id: 'earth', radius: 6_371_000, mu: 3.986004e14, rho0: 1.225, H: 7_200, atmoTop: 70_000, rotV: 465.1, g: 9.81 };
export const MOON: Body = { id: 'moon', radius: 1_737_400, mu: 4.9048e12, rho0: 0, H: 1, atmoTop: 0, rotV: 4.6, g: 1.62 };
export const MARS: Body = { id: 'mars', radius: 3_389_500, mu: 4.2828e13, rho0: 0.02, H: 11_100, atmoTop: 50_000, rotV: 241, g: 3.71 };
export const CERES: Body = { id: 'ceres', radius: 469_700, mu: 6.26e10, rho0: 0, H: 1, atmoTop: 0, rotV: 90, g: 0.28 };
export const MOON_DIST = 384_400_000;
export const MOON_PERIOD_H = 655.7;

/** The delta-v map beyond low orbit, m/s. */
export const DV = { tli: 3150, loi: 850, landing: 1730, ascentMoon: 1870, tei: 850, deorbit: 120, suborbital: 1600, leo: 9400 };
export const TRANSFER_H = 72;
/** Mars, beyond low orbit (m/s). tmi: Earth orbit to Mars; capture: braking into Mars orbit without a heat shield;
 *  aero: what aerocapture or aerobraking still costs; land: powered landing after the heat shield and chutes;
 *  ascent: Mars surface to orbit (thin air, but 3.7 m/s² gravity); tei: Mars orbit back towards Earth. */
export const MARS_DV = { tmi: 3600, capture: 2100, aero: 150, land: 650, ascent: 4100, tei: 2100, earthCapture: 3600 };
export const YEAR_H = 8766;
export const MARS_YEAR_H = 16487;
/** A Hohmann transfer between Earth and Mars: about 259 days. */
export const MARS_TRANSFER_H = 6216;
/** How long each launch window stays open, either side of the best day. */
export const WINDOW_HALF_H = 480;

/** Worlds beyond the Moon, reached by Hohmann transfers in launch windows. */
export type Planet = 'mars' | 'ceres' | 'jupiter';
export interface PlanetDef {
  id: Planet; name: string; icon: string; color: string;
  /** Orbit: hours per year and distance from the Sun (AU). */ yearH: number; au: number;
  /** One-way trip, hours. */ transferH: number;
  /** How far the planet is ahead of Earth (degrees) on the best day to leave, and on the best day to come home. w0: a best day out. */
  outDeg: number; backDeg: number; w0: number;
  /** Δv (m/s). depart: from low Earth orbit. capture: braking into orbit on engines. aero: what aerocapture costs (null: no air).
   *  land and ascent: orbit to the surface and back (0: no surface). tei: leaving for Earth. earthCapture: braking at Earth with no shield. */
  depart: number; capture: number; aero: number | null; land: number; ascent: number; tei: number; earthCapture: number;
  /** The low orbit ships park in. */ orbit: 'lmo' | 'lco' | 'ljo';
  g: number; tech: 'interplanetary' | 'asteroids' | 'outer'; canReturn: boolean;
}
export const PLANETS: Record<Planet, PlanetDef> = {
  mars: { id: 'mars', name: 'Mars', icon: '🔴', color: '#c1440e', yearH: MARS_YEAR_H, au: 1.524, transferH: MARS_TRANSFER_H, outDeg: 44, backDeg: 75, w0: 4000, ...MARS_DV, depart: MARS_DV.tmi, orbit: 'lmo', g: 3.71, tech: 'interplanetary', canReturn: true },
  ceres: { id: 'ceres', name: 'Ceres', icon: '☄️', color: '#9a958c', yearH: 40_330, au: 2.77, transferH: 11_340, outDeg: 79, backDeg: -40, w0: 9000, depart: 4400, capture: 3700, aero: null, land: 380, ascent: 380, tei: 3700, earthCapture: 4400, orbit: 'lco', g: 0.28, tech: 'asteroids', canReturn: true },
  jupiter: { id: 'jupiter', name: 'Jupiter', icon: '🟠', color: '#d8a26a', yearH: 103_960, au: 5.2, transferH: 23_930, outDeg: 97, backDeg: -97, w0: 7000, depart: 6300, capture: 1600, aero: null, land: 0, ascent: 0, tei: 0, earthCapture: 0, orbit: 'ljo', g: 24.8, tech: 'outer', canReturn: false },
};
export const PLANET_LIST = Object.keys(PLANETS) as Planet[];

// ---------- a rocket, as physics sees it ----------
/** lh2: pure liquid hydrogen, for nuclear engines. */
export type LFuel = 'kero' | 'hydrolox' | 'methalox' | 'lh2';
export const LFUELS: LFuel[] = ['kero', 'hydrolox', 'methalox', 'lh2'];
export const FUEL_NAME: Record<LFuel, string> = { kero: 'kerosene', hydrolox: 'hydrolox', methalox: 'methalox', lh2: 'hydrogen' };
export const noProp = (): Record<LFuel, number> => ({ kero: 0, hydrolox: 0, methalox: 0, lh2: 0 });
const sumProp = (p: Record<LFuel, number>) => p.kero + p.hydrolox + (p.methalox ?? 0) + (p.lh2 ?? 0);
export interface PEngine { key: string; thrust: number; ispSL: number; ispVac: number; fuel: LFuel; n: number; rel: number }
export interface PSrb { key: string; thrust: number; ispSL: number; ispVac: number; prop: number; dry: number; n: number }
export interface PStage { dry: number; prop: Record<LFuel, number>; engines: PEngine[]; srbs: PSrb[] }
export interface StageState { prop: Record<LFuel, number>; srbProp: number[]; srbOn: boolean[]; up: number[] }
export interface DesignPart { p: PartId; n: number }

/** Split a design (listed top to bottom) into stages, bottom stage first. extraTop: cargo mass (kg) in the top stage. */
export function toStages(parts: DesignPart[], extraTop = 0): PStage[] {
  const stages: PStage[] = [];
  let cur: PStage = { dry: 0, prop: noProp(), engines: [], srbs: [] };
  for (let i = parts.length - 1; i >= 0; i--) {
    const { p, n } = parts[i];
    const d = PARTS[p];
    if (d.kind === 'decoupler' && i !== parts.length - 1) {
      cur.dry += d.mass * 1000 * n;
      stages.push(cur);
      cur = { dry: 0, prop: noProp(), engines: [], srbs: [] };
      continue;
    }
    if (d.kind === 'srb') {
      cur.srbs.push({ key: p, thrust: d.thrust! * 1000, ispSL: d.ispSL!, ispVac: d.ispVac!, prop: (d.wet! - d.mass) * 1000, dry: d.mass * 1000, n: n * 2 });
      continue;
    }
    cur.dry += d.mass * 1000 * n;
    if (d.kind === 'tank') cur.prop[d.fuel as LFuel] += (d.wet! - d.mass) * 1000 * n;
    if (d.kind === 'engine') cur.engines.push({ key: p, thrust: d.thrust! * 1000, ispSL: d.ispSL!, ispVac: d.ispVac!, fuel: d.fuel as LFuel, n, rel: d.rel ?? 1 });
  }
  stages.push(cur);
  // The escape tower is thrown off once the first stage is done: count its mass there.
  const esc = parts.filter((x) => PARTS[x.p].kind === 'escape').reduce((m, x) => m + PARTS[x.p].mass * 1000 * x.n, 0);
  if (esc && stages.length > 1) {
    stages[stages.length - 1].dry -= esc;
    stages[0].dry += esc;
  }
  stages[stages.length - 1].dry += extraTop;
  return stages;
}

export function freshStates(stages: PStage[]): StageState[] {
  return stages.map((s) => ({ prop: { ...s.prop }, srbProp: s.srbs.map((b) => b.prop * b.n), srbOn: s.srbs.map(() => true), up: s.engines.map((e) => e.n) }));
}
export const cloneStates = (sts: StageState[]): StageState[] => sts.map((s) => ({ prop: { ...s.prop }, srbProp: [...s.srbProp], srbOn: [...s.srbOn], up: [...s.up] }));

export function massFrom(stages: PStage[], sts: StageState[], from: number): number {
  let m = 0;
  for (let i = from; i < stages.length; i++) {
    const s = stages[i], st = sts[i];
    m += s.dry + sumProp(st.prop);
    s.srbs.forEach((b, j) => { if (st.srbOn[j]) m += b.dry * b.n + st.srbProp[j]; });
  }
  return m;
}

interface Rates { F: number; Fvac: number; mf: Record<LFuel, number>; ms: number[] }
/** Thrust and propellant flow of one stage. p: air pressure as a fraction of sea level. */
function rates(s: PStage, st: StageState, p: number, throttle: number): Rates {
  let F = 0, Fvac = 0;
  const mf = noProp();
  s.engines.forEach((e, i) => {
    const n = st.up[i];
    if (n <= 0 || !(st.prop[e.fuel] > 0)) return;
    const fv = e.thrust * n * throttle;
    const isp = e.ispVac + (e.ispSL - e.ispVac) * p;
    F += fv * isp / e.ispVac;
    Fvac += fv;
    const md = fv / (e.ispVac * G0);
    mf[e.fuel] += md;
  });
  const ms = s.srbs.map((b, j) => {
    if (!st.srbOn[j] || st.srbProp[j] <= 0) return 0;
    const fv = b.thrust * b.n;
    const isp = b.ispVac + (b.ispSL - b.ispVac) * p;
    F += fv * isp / b.ispVac;
    Fvac += fv;
    return fv / (b.ispVac * G0);
  });
  return { F, Fvac, mf, ms };
}

/** Thrust of stage idx right now (N). */
export function stageThrust(stages: PStage[], sts: StageState[], idx: number, p: number, throttle = 1): number {
  if (idx >= stages.length) return 0;
  return rates(stages[idx], sts[idx], p, throttle).F;
}

/** Drop spent boosters, and lose propellant of kinds no engine can burn. */
function dropSpentSrbs(s: PStage, st: StageState) {
  s.srbs.forEach((_, j) => { if (st.srbOn[j] && st.srbProp[j] <= 1e-6) { st.srbOn[j] = false; st.srbProp[j] = 0; } });
}

/**
 * Burn stage idx in vacuum-like conditions (fixed pressure p), exactly, phase by phase.
 * Stops when the stage can push no more, or once dvWant is reached. Mutates sts.
 */
export function burnStage(stages: PStage[], sts: StageState[], idx: number, p: number, dvWant = Infinity): { dv: number; time: number } {
  const s = stages[idx], st = sts[idx];
  let dv = 0, time = 0;
  for (let guard = 0; guard < 32; guard++) {
    const r = rates(s, st, p, 1);
    const mdot = sumProp(r.mf) + r.ms.reduce((a, b) => a + b, 0);
    if (r.F <= 0 || mdot <= 0) break;
    let tEv = Infinity;
    for (const f of LFUELS) if (r.mf[f] > 0) tEv = Math.min(tEv, st.prop[f] / r.mf[f]);
    r.ms.forEach((m, j) => { if (m > 0) tEv = Math.min(tEv, st.srbProp[j] / m); });
    const m0 = massFrom(stages, sts, idx);
    const ve = r.F / mdot;
    let t = tEv;
    const full = ve * Math.log(m0 / (m0 - mdot * tEv));
    let stopping = false;
    if (dv + full >= dvWant) {
      const need = dvWant - dv;
      const m1 = m0 / Math.exp(need / ve);
      t = (m0 - m1) / mdot;
      dv = dvWant;
      stopping = true;
    } else dv += full;
    time += t;
    for (const f of LFUELS) if (r.mf[f] > 0) st.prop[f] = Math.max(0, st.prop[f] - r.mf[f] * t);
    r.ms.forEach((m, j) => { st.srbProp[j] = Math.max(0, st.srbProp[j] - m * t); });
    if (!stopping) {
      for (const f of LFUELS) if (r.mf[f] > 0 && st.prop[f] < 1e-6) st.prop[f] = 0;
      r.ms.forEach((m, j) => { if (m > 0 && st.srbProp[j] < 1e-6) st.srbProp[j] = 0; });
    }
    dropSpentSrbs(s, st);
    if (stopping) break;
  }
  return { dv, time };
}

export interface StageInfo {
  dvVac: number; dvAtm: number; twr: number; burn: number; m0: number; m1: number; thrust: number; warnings: string[];
}
/** Per-stage numbers for the designer. g is the gravity at launch (Earth 9.81). */
export function analyze(stages: PStage[], g = 9.81, atmo = true): StageInfo[] {
  const out: StageInfo[] = [];
  const sts = freshStates(stages);
  for (let i = 0; i < stages.length; i++) {
    const s = stages[i];
    const warnings: string[] = [];
    const p = i === 0 && atmo ? 1 : 0;
    const m0 = massFrom(stages, sts, i);
    const thrust = stageThrust(stages, sts, i, p);
    const atmCopy = cloneStates(sts);
    const atm = i === 0 && atmo ? burnStage(stages, atmCopy, i, 0.45) : null;
    const { dv, time } = burnStage(stages, sts, i, 0);
    const m1 = massFrom(stages, sts, i);
    for (const f of LFUELS) {
      const nm = FUEL_NAME[f];
      if (s.prop[f] > 0 && !s.engines.some((e) => e.fuel === f)) warnings.push(`${nm[0].toUpperCase() + nm.slice(1)} but no ${nm} engine`);
      if (s.engines.some((e) => e.fuel === f) && !(s.prop[f] > 0)) warnings.push(`${nm[0].toUpperCase() + nm.slice(1)} engine with no ${nm} tank`);
    }
    out.push({ dvVac: dv, dvAtm: atm ? atm.dv : dv, twr: thrust / (m0 * g), burn: time, m0, m1, thrust, warnings });
  }
  return out;
}

/** Δv left in vacuum, from stage `from` up. */
export function dvLeft(stages: PStage[], sts: StageState[], from: number): number {
  const c = cloneStates(sts);
  let dv = 0;
  for (let i = from; i < stages.length; i++) dv += burnStage(stages, c, i, 0).dv;
  return dv;
}

/** Spend dv in space, staging as tanks empty. Returns the new active stage, and how much was actually spent. */
export function spendDv(stages: PStage[], sts: StageState[], from: number, want: number): { stage: number; spent: number } {
  let spent = 0, i = from;
  while (i < stages.length && spent < want - 0.01) {
    const r = burnStage(stages, sts, i, 0, want - spent);
    spent += r.dv;
    if (spent >= want - 0.01) break;
    if (i < stages.length - 1) i++; else break;
  }
  // Skip past stages that are now empty, but keep the last one.
  while (i < stages.length - 1 && stageThrust(stages, sts, i, 0) <= 0) i++;
  return { stage: i, spent };
}

/** Best thrust available from stage `from` up (the first stage that still has push). */
export function activeThrust(stages: PStage[], sts: StageState[], from: number): { thrust: number; stage: number } {
  for (let i = from; i < stages.length; i++) {
    const F = stageThrust(stages, sts, i, 0);
    if (F > 0) return { thrust: F, stage: i };
  }
  return { thrust: 0, stage: from };
}

// ---------- orbits ----------
export interface Orbit { ap: number; pe: number; a: number; e: number; energy: number }
export function orbitOf(x: number, y: number, vx: number, vy: number, b: Body): Orbit {
  const r = Math.hypot(x, y);
  const v2 = vx * vx + vy * vy;
  const energy = v2 / 2 - b.mu / r;
  const h = x * vy - y * vx;
  const e = Math.sqrt(Math.max(0, 1 + (2 * energy * h * h) / (b.mu * b.mu)));
  if (energy >= 0) return { ap: Infinity, pe: (h * h) / (b.mu * (1 + e)) - b.radius, a: Infinity, e, energy };
  const a = -b.mu / (2 * energy);
  return { ap: a * (1 + e) - b.radius, pe: a * (1 - e) - b.radius, a, e, energy };
}
export const circularV = (alt: number, b: Body) => Math.sqrt(b.mu / (b.radius + alt));
export const orbitPeriod = (alt: number, b: Body) => 2 * Math.PI * Math.sqrt((b.radius + alt) ** 3 / b.mu);

// ---------- the ascent: a 2D flight from the pad ----------
export type AscentMode = 'pad' | 'ascent' | 'coast' | 'circ' | 'vertical' | 'ballistic' | 'manual' | 'done';
export type AscentEnd = 'orbit' | 'suborbital' | 'nolift' | 'breakup' | 'escape';
export interface Failure { stage: number; engine: number; at: number; fired?: boolean }
export interface AscentCfg {
  stages: PStage[]; body: Body; lat: number; guided: boolean; targetAlt: number;
  turnStart: number; turnEnd: number; qLimit: number; payloadQ: number; cda: number;
  failures: Failure[]; shearAt: number | null;
}
export interface AscentLog { t: number; text: string; kind?: 'stage' | 'fail' | 'good' | 'info' }
export interface Ascent {
  cfg: AscentCfg; t: number; x: number; y: number; vx: number; vy: number;
  stage: number; sts: StageState[]; startProp: number[]; mode: AscentMode; throttle: number; pitch: number;
  maxAlt: number; maxQ: number; q: number; thrusting: boolean; log: AscentLog[];
  end?: AscentEnd; reason?: string; ap?: number; pe?: number; sepT: number;
  /** Speed if this is still going when the fuel runs out, to explain shortfalls. */
  dvUsed: number;
  /** Flown by hand: pitch (radians from straight up, towards the east) and throttle (0 to 1) come from the player. */
  manual?: { pitch: number; throttle: number };
  /** Someone flew it by hand at some point. */
  handFlown?: boolean;
}

/** Take the controls from the autopilot, holding the current attitude and throttle. */
export function takeControl(a: Ascent) {
  if (a.mode === 'done' || a.manual) return;
  a.manual = { pitch: a.pitch, throttle: a.mode === 'pad' || a.thrusting ? a.throttle : 0 };
  a.handFlown = true;
  if (a.mode !== 'pad') a.mode = 'manual';
  say(a, 'Manual control.', 'info');
}
/** Hand back to the autopilot. Unguided rockets just fly straight up. */
export function giveControl(a: Ascent) {
  if (a.mode === 'done' || !a.manual) return;
  a.manual = undefined;
  if (a.mode === 'manual') a.mode = a.cfg.guided && a.cfg.targetAlt > 0 ? 'ascent' : 'ballistic';
  say(a, 'Autopilot engaged.', 'info');
}
/** Drop the current stage now, even with fuel left in it. */
export function stageNow(a: Ascent): boolean {
  if (a.mode === 'done' || a.mode === 'pad' || a.stage >= a.cfg.stages.length - 1) return false;
  a.stage++;
  a.sepT = a.t;
  say(a, `Stage ${a.stage} separated. Stage ${a.stage + 1} ignition.`, 'stage');
  return true;
}
/** End the flight now: the escape tower (if any) pulls the crew clear. */
export function abortAscent(a: Ascent) {
  if (a.mode === 'done') return;
  finish(a, 'breakup', 'Flight aborted. The rocket was destroyed by the range safety officer.');
  say(a, a.reason!, 'fail');
}

export const stageProp = (s: StageState) => sumProp(s.prop) + s.srbProp.reduce((a, b) => a + b, 0);

export function newAscent(cfg: AscentCfg): Ascent {
  const R = cfg.body.radius;
  const sts = freshStates(cfg.stages);
  const a: Ascent = {
    cfg, t: 0, x: 0, y: R, vx: cfg.body.rotV * Math.cos((cfg.lat * Math.PI) / 180), vy: 0, stage: 0, sts,
    startProp: sts.map(stageProp), mode: 'pad', throttle: 1, pitch: 0, maxAlt: 0, maxQ: 0, q: 0, thrusting: false, log: [], sepT: -10, dvUsed: 0,
  };
  return a;
}

const say = (a: Ascent, text: string, kind: AscentLog['kind'] = 'info') => a.log.push({ t: a.t, text, kind });

function finish(a: Ascent, end: AscentEnd, reason: string) {
  a.mode = 'done';
  a.end = end;
  a.reason = reason;
  a.thrusting = false;
  const o = orbitOf(a.x, a.y, a.vx, a.vy, a.cfg.body);
  a.ap = o.ap;
  a.pe = o.pe;
}

/** Can the current stage (or any above) still push? Stage as needed. */
function ensureThrust(a: Ascent, p: number): boolean {
  const { stages } = a.cfg;
  while (a.stage < stages.length) {
    if (stageThrust(stages, a.sts, a.stage, p) > 0) return true;
    // Nothing above has thrust either? Then stop here.
    let later = false;
    for (let i = a.stage + 1; i < stages.length; i++) if (stageThrust(stages, a.sts, i, p) > 0) later = true;
    if (!later) return false;
    a.stage++;
    a.sepT = a.t;
    say(a, `Stage ${a.stage} separation. Stage ${a.stage + 1} ignition.`, 'stage');
  }
  return false;
}

export function altitude(a: Ascent): number { return Math.hypot(a.x, a.y) - a.cfg.body.radius; }
export function speed(a: Ascent): number { return Math.hypot(a.vx, a.vy); }

/** Advance the flight by dt seconds (internally sub-stepped). */
export function stepAscent(a: Ascent, dt: number) {
  let left = dt;
  while (left > 1e-9 && a.mode !== 'done') {
    const alt = altitude(a);
    const inAir = alt < a.cfg.body.atmoTop + 1000;
    const h = a.thrusting || inAir || a.mode === 'pad' ? 0.05 : 0.5;
    const d = Math.min(h, left);
    tick(a, d);
    left -= d;
  }
}

function tick(a: Ascent, dt: number) {
  const { cfg } = a;
  const b = cfg.body;
  const r = Math.hypot(a.x, a.y);
  const alt = r - b.radius;
  const ux = a.x / r, uy = a.y / r;
  const ex = uy, ey = -ux;
  const omega = (b.rotV * Math.cos((cfg.lat * Math.PI) / 180)) / b.radius;
  const vrx = a.vx - omega * a.y, vry = a.vy + omega * a.x;
  const vr = Math.hypot(vrx, vry);
  const rho = alt < b.atmoTop ? b.rho0 * Math.exp(-alt / b.H) : 0;
  const p = b.rho0 > 0 ? rho / b.rho0 : 0;
  a.q = 0.5 * rho * vr * vr;
  a.maxQ = Math.max(a.maxQ, a.q);
  const vUp = a.vx * ux + a.vy * uy;
  const vEast = a.vx * ex + a.vy * ey;

  // ----- what the guidance wants -----
  let wantThrust = false;
  let pitch = 0;
  const orb = orbitOf(a.x, a.y, a.vx, a.vy, b);
  if (a.mode === 'pad') {
    const m = massFrom(cfg.stages, a.sts, 0);
    const F = stageThrust(cfg.stages, a.sts, 0, 1);
    if (F <= 0) { finish(a, 'nolift', 'The first stage has no engine that can fire.'); return; }
    if (F < m * b.g) { finish(a, 'nolift', `Not enough thrust to lift off: TWR ${(F / (m * b.g)).toFixed(2)}. It needs to be above 1.`); return; }
    a.mode = cfg.guided && cfg.targetAlt > 0 ? 'ascent' : 'vertical';
    say(a, 'Ignition… liftoff!', 'good');
  }
  if (a.manual && a.mode !== 'done') {
    a.mode = 'manual';
    wantThrust = a.manual.throttle > 0.001;
    pitch = a.manual.pitch;
  } else if (a.mode === 'vertical') {
    wantThrust = true;
    pitch = cfg.guided ? 0 : 0.012;
  } else if (a.mode === 'ascent') {
    wantThrust = true;
    const f = Math.max(0, Math.min(1, (alt - cfg.turnStart) / (cfg.turnEnd - cfg.turnStart)));
    pitch = (Math.PI / 2) * Math.pow(f, 0.62);
    // Don't fly flat while still climbing slowly: keep some upward push.
    if (alt < cfg.targetAlt * 0.9 && vUp < 300 && orb.pe < b.atmoTop) {
      const lack = Math.max(0, Math.min(1.2, (300 - vUp) / 500));
      pitch = Math.min(pitch, Math.PI / 2 - lack * (50 * Math.PI) / 180);
    }
    if (orb.ap >= cfg.targetAlt) {
      a.mode = 'coast';
      say(a, `Engine cut-off. Coasting up to ${(cfg.targetAlt / 1000).toFixed(0)} km.`);
      wantThrust = false;
    }
  } else if (a.mode === 'coast' || a.mode === 'ballistic') {
    // Engines off: the rocket points the way it is moving (it used to snap back to straight up).
    pitch = Math.max(0, Math.min(Math.PI, Math.atan2(vEast, vUp)));
  }
  if (a.mode === 'coast') {
    if (alt > b.atmoTop) {
      const vAp = vEast * (r / (b.radius + orb.ap)); // angular momentum kept
      const need = circularV(orb.ap, b) - vAp;
      const m = massFrom(cfg.stages, a.sts, a.stage);
      const acc = Math.max(0.01, stageThrustAny(a) / m);
      const tApo = vUp > 0 ? vUp / (b.mu / (r * r)) : 0;
      if (tApo <= need / acc / 2 + 1) { a.mode = 'circ'; say(a, 'Circularisation burn.'); }
    } else if (orb.ap < cfg.targetAlt * 0.97) {
      a.mode = 'ascent';
    }
  }
  if (a.mode === 'circ') {
    wantThrust = true;
    pitch = Math.PI / 2 - Math.max(-0.3, Math.min(0.5, -vUp / 60));
    if (orb.pe >= Math.min(cfg.targetAlt - 5000, b.atmoTop + 5000) && orb.pe > b.atmoTop) {
      finish(a, 'orbit', `In orbit: ${(orb.ap / 1000).toFixed(0)} × ${(orb.pe / 1000).toFixed(0)} km.`);
      say(a, a.reason!, 'good');
      return;
    }
  }

  // ----- engines -----
  let F = 0;
  a.thrusting = false;
  if (wantThrust && (a.mode as AscentMode) !== 'done') {
    if (ensureThrust(a, p)) {
      // Keep air pressure on the structure in check (liquid engines only).
      if (a.manual) a.throttle = a.manual.throttle;
      else if (a.q > cfg.qLimit * 0.8) a.throttle = Math.max(0.4, a.throttle - 1.5 * dt);
      else a.throttle = Math.min(1, a.throttle + 0.6 * dt);
      const before = massFrom(cfg.stages, a.sts, a.stage);
      F = thrustAndBurn(a, p, dt);
      const after = massFrom(cfg.stages, a.sts, a.stage);
      if (F > 0 && after < before) a.dvUsed += (F / before) * dt;
      a.thrusting = F > 0;
      checkFailures(a);
    } else if (a.manual) {
      a.manual.throttle = 0;
      say(a, 'Out of fuel.', 'info');
    } else if (a.mode === 'ascent' || a.mode === 'vertical' || a.mode === 'circ') {
      a.mode = 'ballistic';
      say(a, 'Out of fuel.', 'info');
    }
  }
  a.pitch = pitch;

  // ----- forces -----
  const m = massFrom(cfg.stages, a.sts, a.stage);
  const gAcc = b.mu / (r * r);
  let ax = -gAcc * ux, ay = -gAcc * uy;
  if (F > 0) {
    const dx = Math.cos(pitch) * ux + Math.sin(pitch) * ex;
    const dy = Math.cos(pitch) * uy + Math.sin(pitch) * ey;
    ax += (F / m) * dx;
    ay += (F / m) * dy;
  }
  if (rho > 0 && vr > 0) {
    const D = a.q * cfg.cda;
    ax -= (D / m) * (vrx / vr);
    ay -= (D / m) * (vry / vr);
  }
  a.vx += ax * dt;
  a.vy += ay * dt;
  a.x += a.vx * dt;
  a.y += a.vy * dt;
  a.t += dt;
  const nalt = altitude(a);
  a.maxAlt = Math.max(a.maxAlt, nalt);

  // Falling back after the peak: the flight is over (it splashes down, or comes home by parachute).
  const falling = !a.thrusting && a.vx * ux + a.vy * uy < 0;
  const coasting = a.mode === 'ballistic' || (a.mode === 'manual' && !a.thrusting);
  if (falling && coasting && nalt < Math.max(30_000, a.maxAlt * 0.3)) {
    finish(a, 'suborbital', a.maxAlt >= 100_000 ? `Reached space: ${(a.maxAlt / 1000).toFixed(0)} km up.` : `Peaked at ${(a.maxAlt / 1000).toFixed(1)} km.`);
    return;
  }
  if (falling && nalt < b.atmoTop) return;
  // ----- what can go wrong -----
  if (a.q > cfg.payloadQ) {
    finish(a, 'breakup', `The air tore the payload off at ${(a.q / 1000).toFixed(0)} kPa. Satellites, cargo and habitats need a fairing.`);
    say(a, a.reason!, 'fail');
    return;
  }
  if (a.q > cfg.qLimit && a.vx * ux + a.vy * uy < 0) {
    finish(a, 'breakup', a.handFlown
      ? 'It could not hold its height: it turned flat before it was going fast enough, fell back into the air and burnt up. Keep climbing for longer, or give the upper stage more thrust.'
      : 'It could not hold its height: the upper stage was too weak (TWR too low), so it fell back into the air and burnt up. Give the upper stage more thrust.');
    say(a, a.reason!, 'fail');
    return;
  }
  if (a.q > cfg.qLimit) {
    finish(a, 'breakup', `The rocket broke up at max-Q: ${(a.q / 1000).toFixed(0)} kPa of air pressure (limit ${(cfg.qLimit / 1000).toFixed(0)}). Too much thrust low down, often from boosters.`);
    say(a, a.reason!, 'fail');
    return;
  }
  if (cfg.shearAt !== null && a.t >= cfg.shearAt) {
    finish(a, 'breakup', 'Wind shear in the bad weather tore the rocket apart.');
    say(a, a.reason!, 'fail');
    return;
  }
  const o2 = orbitOf(a.x, a.y, a.vx, a.vy, b);
  if (o2.energy >= 0) { finish(a, 'escape', 'Escaped Earth\'s gravity altogether!'); say(a, a.reason!, 'good'); return; }
  if (coasting && o2.pe > b.atmoTop && nalt > b.atmoTop) {
    finish(a, 'orbit', `In orbit: ${(o2.ap / 1000).toFixed(0)} × ${(o2.pe / 1000).toFixed(0)} km.`);
    say(a, a.reason!, 'good');
    return;
  }
  if (nalt <= 0 && a.t > 2) {
    a.y = (a.y / Math.hypot(a.x, a.y)) * b.radius;
    finish(a, 'suborbital', a.maxAlt >= 100_000 ? `Reached space: ${(a.maxAlt / 1000).toFixed(0)} km up.` : `Peaked at ${(a.maxAlt / 1000).toFixed(1)} km.`);
  }
}

function stageThrustAny(a: Ascent): number {
  return activeThrust(a.cfg.stages, a.sts, a.stage).thrust;
}

function thrustAndBurn(a: Ascent, p: number, dt: number): number {
  const s = a.cfg.stages[a.stage], st = a.sts[a.stage];
  const r = rates(s, st, p, a.throttle);
  for (const f of LFUELS) if (r.mf[f] > 0) st.prop[f] = Math.max(0, st.prop[f] - r.mf[f] * dt);
  r.ms.forEach((m, j) => {
    st.srbProp[j] = Math.max(0, st.srbProp[j] - m * dt);
  });
  const before = st.srbOn.filter(Boolean).length;
  dropSpentSrbs(s, st);
  if (st.srbOn.filter(Boolean).length < before) { a.sepT = a.t; say(a, 'Boosters burnt out and dropped away.', 'stage'); }
  return r.F;
}

function checkFailures(a: Ascent) {
  const st = a.sts[a.stage];
  const used = a.startProp[a.stage] > 0 ? 1 - stageProp(st) / a.startProp[a.stage] : 0;
  for (const f of a.cfg.failures) {
    if (f.fired || f.stage !== a.stage || used < f.at) continue;
    f.fired = true;
    if (st.up[f.engine] > 0) {
      st.up[f.engine]--;
      const e = a.cfg.stages[a.stage].engines[f.engine];
      const name = PARTS[e.key as PartId]?.name ?? 'engine';
      say(a, e.n > 1 ? `Engine failure! One of ${e.n} ${name} engines shut down.` : `Engine failure! The ${name} shut down.`, 'fail');
    }
  }
}

/** Run a flight to the end (for tests and "skip"). */
export function runToEnd(a: Ascent, maxT = 4 * 3600) {
  while (a.mode !== 'done' && a.t < maxT) stepAscent(a, 1);
  if (a.mode !== 'done') finish(a, 'suborbital', `Peaked at ${(a.maxAlt / 1000).toFixed(0)} km.`);
}
