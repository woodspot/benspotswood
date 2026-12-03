// Ascent: the mission autopilot. Pick a place ("orbit Mars", "land on the Moon") and it flies the whole trip:
// waits for the window, burns, fixes the aim on the way, brakes into orbit and lands, one checklist step at a time.
// Pure: it only reads and steers the ship (FS, Craft, Ctl). The caller advances time and keeps the game in step.
import {
  BodyId, Craft, Ctl, FS, SB, advance, afterNode, airDensity, cloneFs, altOf, burnTime, canKepler, coastTo, craftDv, craftMass, craftThrust, kepOf, nodeAt, nodeDv, nodeLeft,
  planCapture, planCorrection, planTransfer, speedOf, surfaceSpeeds, timeToAnomaly,
} from './space';

export type StepId = 'window' | 'transfer' | 'cruise' | 'capture' | 'deorbit' | 'entry' | 'land';
export interface Step { id: StepId; label: string }
export interface Pilot {
  goal: BodyId; land: boolean; steps: Step[]; i: number;
  /** Diving straight into the goal's air behind a heat shield, instead of braking on engines. */
  aimAir: boolean;
  burning: boolean; fixedIn: BodyId[]; tries: number; done: boolean; fail: string;
  /** What it is doing right now, in plain words. */
  note: string;
}
export interface PilotEnv {
  /** Hours to jump to be in the middle of the launch window from one planet to another (0: open now). */
  windowJumpH: (from: BodyId, to: BodyId) => number;
}
export interface PilotOut { warp: number; warpTo?: number; jumpH?: number; logs: string[]; staged?: boolean }

const name = (b: BodyId) => SB[b].name;
const cap = (t: string) => t[0].toUpperCase() + t.slice(1);
/** The height band to pass the goal at: in its air (behind a heat shield), or just above it to brake into orbit. */
function band(goal: BodyId, aimAir: boolean): [number, number, number] {
  const B = SB[goal];
  if (aimAir) return goal === 'earth' ? [35_000, 60_000, 45_000] : [15_000, Math.max(30_000, B.atmoTop * 0.6), Math.max(22_000, B.atmoTop * 0.4)];
  const lo = Math.max(B.atmoTop, 0) + 15_000;
  return [lo, Math.max(lo * 2, B.low * 2.5), Math.max(lo + 10_000, B.low)];
}
/** The low point of this pass, worked out from deep inside the pull, where the other worlds hardly tug. */
function peDeep(f0: FS): number {
  const f = cloneFs(f0), B = SB[f.ref];
  for (let i = 0; i < 40; i++) {
    const r = Math.hypot(f.x, f.y), v = Math.hypot(f.vx, f.vy);
    if (r < B.soi * 0.2 || f.x * f.vx + f.y * f.vy > 0) break;
    const ev = advance(f, null, null, Math.max(60, (0.5 * (r - B.soi * 0.2)) / Math.max(v, 1)), 3000).ev;
    if (ev) break;
  }
  return kepOf(f).pe;
}
/** Inside the goal's pull: a small burn now that puts the low point in the band. Null if it is already fine. */
function aimFix(f: FS, goal: BodyId, aimAir: boolean): ReturnType<typeof nodeAt> | null {
  const [lo, hi, want] = band(goal, aimAir);
  const peOf = (a: number, b: number) => peDeep(afterNode(f, nodeAt(f, f.t + 30 / 3600, a, b)));
  const pe0 = peOf(0, 0);
  if (pe0 >= lo && pe0 <= hi) return null;
  // The low point moves almost in step with a small sideways (radial) push: home in on it by the secant method.
  let x0 = 0, y0 = pe0 - want, x1 = pe0 < want ? 2 : -2, y1 = peOf(0, x1) - want;
  for (let it = 0; it < 14 && Math.abs(y1) > 2000 && y1 !== y0; it++) {
    const x2 = Math.max(x1 - 400, Math.min(x1 + 400, x1 - (y1 * (x1 - x0)) / (y1 - y0)));
    x0 = x1; y0 = y1; x1 = x2; y1 = peOf(0, x1) - want;
  }
  const a = 0, b = x1;
  return nodeAt(f, f.t + 30 / 3600, a, b, `Aim for ${SB[goal].name}`);
}
const viaSun = (a: BodyId, b: BodyId) => SB[a].parent === 'sun' && SB[b].parent === 'sun';

/** Can the autopilot land there with this ship? Empty string means yes. */
export function landWhy(c: Craft, goal: BodyId): string {
  const B = SB[goal];
  if (goal === 'sun' || goal === 'jupiter') return `Nothing to land on at ${name(goal)}`;
  if (goal === 'earth') return c.shield && c.chutes > 0 ? '' : 'Landing on Earth needs a heat shield (or a capsule) and parachutes';
  if (B.rho0 > 0 && !c.shield) return `Landing on ${name(goal)} needs a heat shield`;
  if (!c.legs) return 'Needs landing legs';
  return '';
}

/** Lay out the trip from where the ship is now. A string says why it can't. */
export function planMission(f: FS, c: Craft, goal: BodyId, land: boolean): Pilot | string {
  const from = f.ref;
  if (from === 'sun') return 'Get near a world first: the autopilot starts from an orbit';
  if (land) { const w = landWhy(c, goal); if (w) return w; }
  const B = SB[goal];
  const aimAir = land && B.rho0 > 0 && c.shield;
  const steps: Step[] = [];
  if (goal !== from) {
    const ok = SB[goal].parent === from || SB[from].parent === goal || viaSun(from, goal);
    if (!ok) return `Can't go straight from ${name(from)} to ${name(goal)}: go to Earth first`;
    if (!kepOf(f).bound) return `Get into an orbit around ${name(from)} first`;
    if (viaSun(from, goal)) steps.push({ id: 'window', label: `Wait for the launch window to ${name(goal)}` });
    steps.push({ id: 'transfer', label: `Burn towards ${name(goal)}` });
    steps.push({ id: 'cruise', label: `Coast to ${name(goal)}, fixing the aim on the way` });
    if (!aimAir) steps.push({ id: 'capture', label: `Brake into orbit around ${name(goal)}` });
  }
  else {
    // Already near the goal, but passing by or far out: brake into a low orbit first (unless diving into the air).
    const k = kepOf(f);
    if ((!k.bound || k.ap > B.lowMax) && !aimAir) steps.push({ id: 'capture', label: `Brake into orbit around ${name(goal)}` });
  }
  if (land) {
    if (aimAir) steps.push({ id: 'entry', label: `Dive into ${name(goal)}'s air behind the heat shield` });
    else steps.push({ id: 'deorbit', label: 'Drop the orbit down to just above the ground' });
    steps.push({ id: 'land', label: goal === 'earth' ? 'Parachutes down to a splashdown' : B.rho0 > 0 ? 'Parachutes, then the engines for a soft landing' : 'Brake on the engines for a soft landing' });
  }
  if (!steps.length) return `Already in orbit around ${name(goal)}`;
  return { goal, land, steps, i: 0, aimAir, burning: false, tries: 0, fixedIn: goal === from ? [from] : [], done: false, fail: '', note: '' };
}

/** A rough total of the Δv the trip needs (m/s), to warn before setting off. */
export function missionDv(p: Pilot, from: BodyId): number {
  const g = p.goal;
  let dv = 0;
  const orbitV = (b: BodyId) => Math.sqrt(SB[b].mu / (SB[b].radius + SB[b].low));
  if (g !== from) {
    const table: Record<string, number> = { 'earth>moon': 3150, 'moon>earth': 850, 'earth>mars': 3600, 'mars>earth': 2300, 'earth>ceres': 4400, 'ceres>earth': 3700, 'earth>jupiter': 6300 };
    dv += table[`${from}>${g}`] ?? 4000;
    if (!p.aimAir) dv += ({ moon: 850, mars: 2100, earth: 3200, ceres: 3700, jupiter: 1600 } as Record<string, number>)[g] ?? 1000;
  }
  if (p.land && g === from && SB[g].rho0 > 0) dv += 150;
  if (g === from && p.steps.some((x) => x.id === 'capture')) dv += ({ moon: 300, mars: 900, earth: 1200, ceres: 400, jupiter: 1600 } as Record<string, number>)[g] ?? 500;
  if (p.land && SB[g].rho0 === 0) dv += orbitV(g) * 1.15 + 100;
  if (p.land && g === 'mars') dv += 650;
  return dv;
}

function setNode(ctl: Ctl, n: ReturnType<typeof nodeAt>) { ctl.node = n; ctl.burned = undefined; }

/** Fly the planned burn: wait for it, point, fire, stage when empty. */
function flyNode(p: Pilot, f: FS, c: Craft, ctl: Ctl, out: PilotOut): 'wait' | 'burn' | 'done' | 'fail' {
  const n = ctl.node!;
  const left = nodeLeft(ctl)!;
  const rem = Math.hypot(left[0], left[1]);
  if (p.burning && (left[0] * n.dvx + left[1] * n.dvy <= 0 || rem < 0.3)) {
    ctl.throttle = 0; ctl.node = null; ctl.burned = undefined; p.burning = false;
    out.logs.push(`✅ Burn done: ${n.label}.`);
    return 'done';
  }
  ctl.hold = 'node';
  // A nudge of a metre or two a second is too small for the main engines: small thrusters do it at once.
  if (!p.burning && nodeDv(n) < 2) {
    if (f.t < n.t - 1 / 3600) {
      ctl.throttle = 0;
      if ((n.t - f.t) * 3600 > 20) { out.warpTo = n.t - 2 / 3600; out.warp = 1e7; }
      p.note = `Lining up for: ${n.label}.`;
      return 'wait';
    }
    f.vx += n.dvx; f.vy += n.dvy;
    ctl.node = null; ctl.burned = undefined; ctl.throttle = 0;
    out.logs.push(`✅ ${n.label}: a puff from the small thrusters.`);
    return 'done';
  }
  if (!p.burning) {
    const bt = burnTime(c, nodeDv(n));
    if (!Number.isFinite(bt)) { p.fail = `Not enough fuel for "${n.label}": it needs ${(nodeDv(n) / 1000).toFixed(2)} km/s, the ship has ${(craftDv(c) / 1000).toFixed(2)}.`; return 'fail'; }
    const start = n.t - bt / 2 / 3600;
    if (f.t < start) {
      ctl.throttle = 0;
      if ((start - f.t) * 3600 > 20) { out.warpTo = start - 8 / 3600; out.warp = 1e7; }
      p.note = `Lining up for: ${n.label}.`;
      return 'wait';
    }
    p.burning = true;
  }
  if (craftThrust(c) <= 0) {
    if (c.stage < c.stages.length - 1) { c.stage++; out.staged = true; }
    else { p.fail = 'Out of fuel in the middle of a burn.'; return 'fail'; }
  }
  const acc = craftThrust(c) / craftMass(c);
  ctl.throttle = acc > 0 ? Math.max(0.05, Math.min(1, rem / (acc * 0.8))) : 0;
  out.warp = acc > 0 && rem / acc > 30 ? 100 : acc > 0 && rem / acc > 4 ? 10 : 1;
  p.note = `🔥 ${n.label}: ${Math.round(rem)} m/s to go.`;
  return 'burn';
}

/** Steer to a soft touchdown: brake against the motion over the ground just in time, then come down slowly. */
function landStep(p: Pilot, f: FS, c: Craft, ctl: Ctl, out: PilotOut) {
  const B = SB[f.ref];
  const alt = altOf(f), sp = surfaceSpeeds(f);
  const air = airDensity(f) > 0;
  ctl.hold = 'surf';
  if (f.ref === 'earth') { ctl.throttle = 0; out.warp = alt > 15_000 ? 10 : 5; p.note = c.chuteOpen ? '🪂 Under parachutes.' : '🔥 Falling through the air.'; return; }
  if (craftThrust(c) <= 0 && c.stage < c.stages.length - 1) { c.stage++; out.staged = true; }
  const g = B.mu / Math.hypot(f.x, f.y) ** 2;
  const acc = craftThrust(c) / craftMass(c);
  const speed = Math.hypot(sp.vert, sp.horiz);
  const net = acc - g;
  const stopDist = net > 0 ? (speed * speed) / (2 * net) : Infinity;
  // In the air, let it slow down on the heat shield and parachutes first: the engines are for the end.
  if (air && speed > 900 && alt > 2000) ctl.throttle = 0;
  else if (Math.abs(sp.horiz) > 5) ctl.throttle = stopDist > alt * 0.8 || (!air && alt < 15_000) ? 1 : 0;
  else {
    const want = Math.max(1.5, Math.min(60, alt / 15));
    ctl.throttle = -sp.vert > want ? 1 : acc > 0 ? Math.min(1, (g * 0.8) / acc) : 0;
  }
  // Fast only while the braking point is far off.
  out.warp = ctl.throttle > 0 ? 1 : stopDist < alt * 0.3 && alt > 3000 ? 10 : 1;
  p.note = ctl.throttle > 0 ? `🛬 Braking: ${Math.round(speed)} m/s, ${Math.round(alt)} m up.` : `⬇️ Coming down: ${Math.round(alt / 100) / 10} km up.`;
}

/** One frame of the autopilot. Changes ctl (and the craft's stage); says how fast time may run. */
export function pilotStep(p: Pilot, f: FS, c: Craft, ctl: Ctl, env: PilotEnv): PilotOut {
  const out: PilotOut = { warp: 1, logs: [] };
  if (p.done || p.fail) { ctl.throttle = 0; return out; }
  const step = p.steps[p.i];
  const next = () => {
    out.logs.push(`✔️ ${step.label}.`);
    p.i++; p.tries = 0;
    if (p.i >= p.steps.length) {
      p.done = true; ctl.throttle = 0; ctl.hold = 'pro';
      p.note = p.land ? `Landed on ${name(p.goal)}.` : `In orbit around ${name(p.goal)}.`;
      out.logs.push(`🏁 Arrived: ${p.note}`);
    }
  };
  const node = (): boolean => {
    const r = flyNode(p, f, c, ctl, out);
    if (r === 'done') return true;
    if (r === 'fail') { ctl.throttle = 0; ctl.node = null; out.logs.push(`⚠️ Autopilot stopped: ${p.fail}`); }
    return false;
  };
  switch (step.id) {
    case 'window': {
      const j = env.windowJumpH(f.ref, p.goal);
      if (j <= 0) { next(); break; }
      if (!canKepler(f)) { p.fail = 'It can only wait for the window from a low, round orbit.'; out.logs.push(`⚠️ Autopilot stopped: ${p.fail}`); break; }
      out.jumpH = j;
      out.logs.push(`⏩ Waited ${Math.round(j / 24)} days for the window to ${name(p.goal)}.`);
      next();
      break;
    }
    case 'transfer': {
      if (!ctl.node) {
        const r = planTransfer(f, p.goal, p.aimAir);
        if (typeof r === 'string') { p.fail = r; out.logs.push(`⚠️ Autopilot stopped: ${r}`); break; }
        setNode(ctl, r.node);
        out.logs.push(`🧭 Planned: ${r.node.label}, ${Math.round(nodeDv(r.node))} m/s.`);
      }
      if (node()) next();
      break;
    }
    case 'cruise': {
      if (ctl.node) { if (node()) out.warp = 1; break; }
      // A small fix each time the ship passes into a new world's pull: cheap early, and it keeps the aim true.
      if (!p.fixedIn.includes(f.ref) && f.ref === p.goal) {
        p.fixedIn.push(f.ref);
        const n = aimFix(f, p.goal, p.aimAir);
        if (n) { setNode(ctl, n); out.logs.push(`🎯 Fixing the aim: ${Math.round(nodeDv(n))} m/s.`); break; }
      }
      if (!p.fixedIn.includes(f.ref)) {
        p.fixedIn.push(f.ref);
        const r = planCorrection(f, p.goal, p.aimAir);
        if (typeof r !== 'string' && nodeDv(r.node) > 0.5) { setNode(ctl, r.node); out.logs.push(`🎯 Fixing the aim: ${Math.round(nodeDv(r.node))} m/s.`); break; }
      }
      if (f.ref === p.goal) { next(); break; }
      out.warp = 1e7;
      p.note = `Coasting to ${name(p.goal)}.`;
      break;
    }
    case 'capture': {
      if (!ctl.node) {
        if (++p.tries > 6) { p.fail = `Couldn't settle into orbit around ${name(f.ref)}.`; out.logs.push(`⚠️ Autopilot stopped: ${p.fail}`); break; }
        let r: ReturnType<typeof planCapture> = aimFix(f, p.goal, false) ?? planCapture(f);
        if (typeof r === 'string' && r.includes('hit')) r = aimFix(f, p.goal, false) ?? r;
        if (typeof r === 'string') {
          const k = kepOf(f);
          if (k.bound && k.ap < SB[f.ref].lowMax) { next(); break; }
          p.fail = r; out.logs.push(`⚠️ Autopilot stopped: ${r}`); break;
        }
        setNode(ctl, r);
      }
      if (node()) {
        // The braking burn may have been a correction first: go round again until the orbit is low and closed.
        const k = kepOf(f);
        if (k.bound && k.ap < SB[f.ref].lowMax && k.pe > Math.max(SB[f.ref].atmoTop, 0) + 5000) next();
      }
      break;
    }
    case 'deorbit': {
      if (!ctl.node) {
        const b = SB[f.ref], k = kepOf(f);
        const goal = b.rho0 > 0 ? (f.ref === 'earth' ? 45_000 : 25_000) : Math.min(8000, b.radius * 0.01);
        if (!k.bound || k.pe < goal + 2000) { next(); break; }
        const tH = k.e > 0.01 ? f.t + timeToAnomaly(f, Math.PI) : f.t + 120 / 3600;
        const g = coastTo(f, tH);
        const r1 = Math.hypot(g.x, g.y), rp = b.radius + goal;
        const vNew = Math.sqrt((b.mu * 2 * rp) / (r1 * (r1 + rp)));
        setNode(ctl, nodeAt(f, tH, vNew - speedOf(g), 0, `Come down to ${b.name}`));
      }
      if (node()) next();
      break;
    }
    case 'entry': {
      const B = SB[f.ref];
      if (f.ref !== p.goal) { out.warp = 1e7; break; }
      if (altOf(f) < B.atmoTop) { next(); break; }
      if (f.ref === 'earth' && c.stage < c.stages.length - 1 && !ctl.node && kepOf(f).pe < B.atmoTop) { c.stage = c.stages.length - 1; out.staged = true; out.logs.push('✂️ Dropped everything but the capsule.'); }
      ctl.throttle = 0; ctl.hold = 'retro';
      const k = kepOf(f);
      // Not falling into the air (the aim drifted): lower the low point first.
      if (!ctl.node && k.bound && k.pe > B.atmoTop) {
        const tH = k.e > 0.01 ? f.t + timeToAnomaly(f, Math.PI) : f.t + 120 / 3600;
        const g = coastTo(f, tH);
        const r1 = Math.hypot(g.x, g.y), rp = B.radius + (f.ref === 'earth' ? 45_000 : 25_000);
        setNode(ctl, nodeAt(f, tH, Math.sqrt((B.mu * 2 * rp) / (r1 * (r1 + rp))) - speedOf(g), 0, `Come down to ${B.name}`));
      }
      // Still passing by too high or too low: fix the aim while it is cheap (a few tries).
      if (!ctl.node && !k.bound && p.tries < 3 && altOf(f) > B.radius) {
        const [lo, hi] = band(p.goal, true);
        const pe = peDeep(f);
        if (pe < lo - 3000 || pe > hi + 3000) {
          const n = aimFix(f, p.goal, true);
          if (n) { p.tries++; setNode(ctl, n); out.logs.push(`🎯 Fixing the aim: ${Math.round(nodeDv(n))} m/s.`); }
        }
      }
      if (ctl.node) { node(); break; }
      const alt = altOf(f);
      out.warp = alt > 2e7 ? 1e5 : alt > 2e6 ? 1e4 : alt > B.atmoTop * 3 ? 1000 : 10;
      p.note = `Falling towards ${B.name}'s air.`;
      break;
    }
    case 'land': landStep(p, f, c, ctl, out); break;
  }
  if (!p.note || out.logs.length) p.note = p.note || cap(step.label);
  return out;
}
