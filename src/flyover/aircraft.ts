// Flyover's flight model: a six-degrees-of-freedom rigid body with stability-derivative aerodynamics,
// a propeller, spring-and-damper landing gear and crash detection. Pure: no DOM, no Cesium.
//
// Frames: the world is a local flat-earth frame, north-east-down (NED), re-centred on the plane every
// step by keeping position as latitude, longitude and altitude. The body frame is x forward, y out the
// right wing, z down. Angles are radians, everything else SI.
import { DEG, Quat, V3, add, clamp, cross, dot, len, lerp, norm, qFromEuler, qIntegrate, qconj, qrot, qToEuler, scale, sub } from './math';

/** A wheel (or a skid: scrapes along with high friction instead of rolling). */
export interface Gear { name: string; at: V3; k: number; c: number; steer: boolean; brake: boolean; skid?: boolean }

export interface Spec {
  name: string;
  mass: number; I: V3; S: number; b: number; c: number;
  /** Lift: zero-alpha lift, lift slope (/rad), pitch-rate and elevator terms; stall angle and post-stall drop. */
  CL0: number; CLa: number; CLq: number; CLde: number; stallA: number; stallNegA: number;
  CD0: number; k: number;
  CYb: number; CYdr: number;
  Clb: number; Clp: number; Clr: number; Clda: number; Cldr: number;
  Cm0: number; Cma: number; Cmq: number; Cmde: number;
  Cnb: number; Cnp: number; Cnr: number; Cnda: number; Cndr: number;
  /** Full-deflection control throws. */
  elevMax: number; ailMax: number; rudMax: number; steerMax: number;
  flapCL: number; flapCD: number; flapCm: number; flapStall: number; flapRate: number;
  /** Engine: shaft power (W) at sea level, static thrust (N), propeller efficiency. */
  power: number; staticThrust: number; propEff: number;
  gear: Gear[];
  /** Points that must never touch the ground (wing tips, tail, propeller, belly). */
  hard: { name: string; at: V3 }[];
  /** Pilot eye point, for the cockpit camera. */
  eye: V3;
  vr: number; vs: number; vne: number;
}

/** A four-seat high-wing trainer, about the size and weight of the classic light planes at every flying club. */
export const TRAINER: Spec = {
  name: 'Trainer',
  mass: 1040, I: [1285, 1825, 2667], S: 16.2, b: 11.0, c: 1.49,
  CL0: 0.31, CLa: 5.143, CLq: 3.9, CLde: 0.43, stallA: 15.5 * DEG, stallNegA: -12 * DEG,
  CD0: 0.031, k: 0.058,
  CYb: -0.31, CYdr: 0.187,
  Clb: -0.089, Clp: -0.47, Clr: 0.096, Clda: 0.178, Cldr: 0.0147,
  Cm0: 0.0, Cma: -0.89, Cmq: -12.4, Cmde: 1.28,
  Cnb: 0.065, Cnp: -0.03, Cnr: -0.099, Cnda: -0.053, Cndr: 0.0657,
  elevMax: 0.40, ailMax: 0.21, rudMax: 0.28, steerMax: 12 * DEG,
  flapCL: 0.6, flapCD: 0.06, flapCm: -0.03, flapStall: 3 * DEG, flapRate: 0.2,
  power: 119000, staticThrust: 2200, propEff: 0.8,
  gear: [
    { name: 'nose', at: [1.1, 0, 1.15], k: 40000, c: 5000, steer: true, brake: false },
    { name: 'left main', at: [-0.45, -1.25, 1.15], k: 60000, c: 7000, steer: false, brake: true },
    { name: 'right main', at: [-0.45, 1.25, 1.15], k: 60000, c: 7000, steer: false, brake: true },
    { name: 'tail', at: [-5.6, 0, -0.25], k: 80000, c: 9000, steer: false, brake: false, skid: true },
  ],
  hard: [
    { name: 'left wing', at: [-0.2, -5.5, -0.9] },
    { name: 'right wing', at: [-0.2, 5.5, -0.9] },
    { name: 'propeller', at: [1.9, 0, 0.8] },
    { name: 'belly', at: [0, 0, 0.75] },
  ],
  eye: [0.3, -0.3, -0.55],
  vr: 28, vs: 25, vne: 84,
};

export interface Controls {
  /** Pull back for nose up (+1), push forward for nose down (-1). */
  elevator: number;
  /** Roll right (+1) or left (-1). */
  aileron: number;
  /** Yaw right (+1) or left (-1); also steers the nose wheel. */
  rudder: number;
  throttle: number;
  /** Flap lever, 0 (up) to 1 (full); the flaps move towards it. */
  flaps: number;
  brake: number;
  /** Added to the elevator: holds the nose without the pilot pulling. */
  trim: number;
}

export const noControls = (): Controls => ({ elevator: 0, aileron: 0, rudder: 0, throttle: 0, flaps: 0, brake: 0, trim: 0 });

export interface Plane {
  lat: number; lon: number; alt: number;
  /** Velocity over the ground, NED. */
  vel: V3;
  /** Attitude, body → NED. */
  q: Quat;
  /** Body rates p, q, r. */
  w: V3;
  flaps: number;
  onGround: boolean;
  /** The tail is scraping the ground. */
  tailStrike: boolean;
  crashed: string | null;
  /** Read-outs from the last step. */
  aoa: number; beta: number; tas: number; ias: number; g: number; stall: boolean; thrust: number;
}

export interface Env {
  /** Ground height (m) at an offset north and east of the plane, in metres. */
  ground: (north: number, east: number) => number;
  /** Air movement over the ground, NED (wind blowing towards). */
  wind: V3;
  /** Temperature difference from the standard atmosphere, °C. */
  dT: number;
  /** True where the ground is open water. */
  water?: (north: number, east: number) => boolean;
}

export const R_EARTH = 6378137;
const G0 = 9.80665;
const RHO0 = 1.225;

/** Standard-atmosphere air density at altitude h (m), shifted by dT degrees. */
export function density(h: number, dT = 0): number {
  const hh = clamp(h, -500, 11000);
  const T = 288.15 - 0.0065 * hh + dT;
  const p = 101325 * Math.pow(1 - 2.25577e-5 * hh, 5.25588);
  return p / (287.05 * T);
}

export function makePlane(lat: number, lon: number, alt: number, heading: number, speed: number, pitch = 0): Plane {
  const q = qFromEuler(heading, pitch, 0);
  return {
    lat, lon, alt, q, w: [0, 0, 0],
    vel: qrot(q, [speed, 0, 0]),
    flaps: 0, onGround: false, tailStrike: false, crashed: null,
    aoa: 0, beta: 0, tas: speed, ias: speed, g: 1, stall: false, thrust: 0,
  };
}

/** Places the plane at rest on its wheels: gear just touching ground of height h. */
export function parkOn(p: Plane, spec: Spec, h: number): void {
  const [yaw] = qToEuler(p.q);
  p.q = qFromEuler(yaw, 0, 0);
  p.vel = [0, 0, 0];
  p.w = [0, 0, 0];
  // Rest on the springs: the mains carry most of the weight.
  const sink = (spec.mass * G0 * 0.7) / 2 / spec.gear[1].k;
  p.alt = h + spec.gear[1].at[2] - sink;
  p.onGround = true;
}

/** Lift coefficient from angle of attack alone (no rates or controls), and whether the wing has stalled. */
export function wingLift(spec: Spec, a: number, flaps: number): { CL: number; stall: boolean } {
  const base = (x: number) => spec.CL0 + flaps * spec.flapCL + spec.CLa * x;
  const hi = spec.stallA - flaps * spec.flapStall;
  const lo = spec.stallNegA;
  const plate = 1.05 * Math.sin(2 * a);
  if (a > hi) {
    const t = clamp((a - hi) / (12 * DEG), 0, 1);
    return { CL: lerp(base(hi) * 0.82, plate, t), stall: true };
  }
  if (a < lo) {
    const t = clamp((lo - a) / (12 * DEG), 0, 1);
    return { CL: lerp(base(lo) * 0.82, plate, t), stall: true };
  }
  return { CL: base(a), stall: false };
}

/** Advances the plane by dt seconds (use small steps: 1/240 s). */
export function step(p: Plane, spec: Spec, ctl: Controls, env: Env, dt: number): void {
  if (p.crashed) return;
  const m = spec.mass;
  const rho = density(p.alt, env.dT);

  p.flaps += clamp(ctl.flaps - p.flaps, -spec.flapRate * dt, spec.flapRate * dt);

  // Air-relative velocity in the body frame.
  const air = sub(p.vel, env.wind);
  const vb = qrot(qconj(p.q), air);
  const V = len(vb);
  const Vn = Math.max(V, 5);
  const a = V > 0.5 ? Math.atan2(vb[2], vb[0]) : 0;
  const beta = V > 0.5 ? Math.asin(clamp(vb[1] / V, -1, 1)) : 0;
  const qbar = 0.5 * rho * V * V;
  const [pr, qr, rr] = p.w;
  const ph = (pr * spec.b) / (2 * Vn), qh = (qr * spec.c) / (2 * Vn), rh = (rr * spec.b) / (2 * Vn);

  const de = clamp(ctl.elevator + ctl.trim, -1, 1) * spec.elevMax;
  const da = clamp(ctl.aileron, -1, 1) * spec.ailMax;
  const dr = clamp(ctl.rudder, -1, 1) * spec.rudMax;

  const wl = wingLift(spec, a, p.flaps);
  const CL = wl.CL + spec.CLq * qh - spec.CLde * de;
  const attached = wl.stall ? spec.CL0 + spec.CLa * clamp(a, spec.stallNegA, spec.stallA) : wl.CL;
  const CD = spec.CD0 + p.flaps * spec.flapCD + spec.k * attached * attached + 0.3 * beta * beta
    + (wl.stall ? 1.2 * Math.sin(a) ** 2 : 0);
  const CY = spec.CYb * beta - spec.CYdr * dr;
  const ac = clamp(a, -30 * DEG, 30 * DEG);
  const Cl = spec.Clb * beta + spec.Clp * ph + spec.Clr * rh + spec.Clda * da - spec.Cldr * dr;
  const Cm = spec.Cm0 + p.flaps * spec.flapCm + spec.Cma * ac + spec.Cmq * qh + spec.Cmde * de;
  const Cn = spec.Cnb * beta + spec.Cnp * ph + spec.Cnr * rh + spec.Cnda * da + spec.Cndr * dr;

  // Aerodynamic forces in the body frame: drag against the airflow, lift square to it and the wing.
  let F: V3 = [0, 0, 0];
  if (V > 0.5) {
    const vh = scale(vb, 1 / V);
    const liftDir = norm(cross([0, 1, 0], vh));
    F = add(F, scale(vh, -qbar * spec.S * CD));
    F = add(F, scale(liftDir, qbar * spec.S * CL));
    F = add(F, [0, qbar * spec.S * CY, 0]);
  }
  let M: V3 = [qbar * spec.S * spec.b * Cl, qbar * spec.S * spec.c * Cm, qbar * spec.S * spec.b * Cn];

  // Propeller: static thrust at low speed, limited by engine power as speed builds.
  const sigma = rho / RHO0;
  const thr = clamp(ctl.throttle, 0, 1);
  const u = Math.max(vb[0], 0);
  const T = thr * Math.min(spec.staticThrust * sigma * (1 - u / 300), (spec.propEff * spec.power * Math.pow(sigma, 1.1)) / Math.max(u, 1));
  F = add(F, [Math.max(T, 0), 0, 0]);

  // Everything in the world frame from here.
  let Fw = qrot(p.q, F);
  Fw = add(Fw, [0, 0, m * G0]);

  // Landing gear: each wheel is a spring and damper with rolling and sideways tyre friction.
  let touching = false, scraping = false;
  const crash = (why: string) => { p.crashed = why; p.vel = [0, 0, 0]; p.w = [0, 0, 0]; };
  const fwdW = qrot(p.q, [1, 0, 0]);
  for (const gr of spec.gear) {
    const off = qrot(p.q, gr.at);
    const depth = env.ground(off[0], off[1]) - (p.alt - off[2]);
    if (depth <= 0) continue;
    touching = true;
    if (gr.skid) scraping = true;
    if (depth > 0.45) { crash(gr.skid ? `The ${gr.name} hit the ground` : `The ${gr.name} gear collapsed`); return; }
    if (env.water?.(off[0], off[1])) { crash('Splashed down in the water'); return; }
    const vpt = add(p.vel, qrot(p.q, cross(p.w, gr.at)));
    if (vpt[2] > 4.5) { crash(`Hit the ground too hard (${Math.round(vpt[2] * 196.85)} ft/min)`); return; }
    const N = Math.max(0, gr.k * depth + gr.c * vpt[2]);
    let fwd: V3 = norm([fwdW[0], fwdW[1], 0]);
    if (gr.steer) {
      const s = -ctl.rudder * spec.steerMax * clamp(1 - len(p.vel) / 40, 0.2, 1);
      const cs = Math.cos(s), sn = Math.sin(s);
      fwd = [fwd[0] * cs + fwd[1] * sn, -fwd[0] * sn + fwd[1] * cs, 0];
    }
    const side: V3 = [-fwd[1], fwd[0], 0];
    const vf = dot(vpt, fwd), vs = dot(vpt, side);
    const mu = gr.skid ? 0.45 : 0.025 + (gr.brake ? clamp(ctl.brake, 0, 1) * 0.55 : 0);
    const Ff = -clamp(vf / 0.4, -1, 1) * mu * N;
    const Fs = -clamp(vs / 0.25, -1, 1) * 0.8 * N;
    const Fg: V3 = [fwd[0] * Ff + side[0] * Fs, fwd[1] * Ff + side[1] * Fs, -N];
    Fw = add(Fw, Fg);
    M = add(M, cross(gr.at, qrot(qconj(p.q), Fg)));
  }
  for (const h of spec.hard) {
    const off = qrot(p.q, h.at);
    if (env.ground(off[0], off[1]) - (p.alt - off[2]) > 0.05) {
      crash(env.water?.(off[0], off[1]) ? 'Splashed down in the water' : `The ${h.name} hit the ground`);
      return;
    }
  }
  p.onGround = touching;
  p.tailStrike = scraping;

  // Integrate: velocity and position, then rotation (Euler's equations, no product of inertia).
  p.vel = add(p.vel, scale(Fw, dt / m));
  const r = R_EARTH + p.alt;
  p.lat += (p.vel[0] * dt) / r;
  p.lon += (p.vel[1] * dt) / (r * Math.max(Math.cos(p.lat), 0.01));
  p.alt -= p.vel[2] * dt;
  const I = spec.I;
  const Iw: V3 = [I[0] * p.w[0], I[1] * p.w[1], I[2] * p.w[2]];
  const gyro = cross(p.w, Iw);
  p.w = [p.w[0] + ((M[0] - gyro[0]) / I[0]) * dt, p.w[1] + ((M[1] - gyro[1]) / I[1]) * dt, p.w[2] + ((M[2] - gyro[2]) / I[2]) * dt];
  p.q = qIntegrate(p.q, p.w, dt);

  // Read-outs. Load factor: what the pilot feels along the body's up axis, in g.
  const Fb = qrot(qconj(p.q), sub(Fw, [0, 0, m * G0]));
  p.aoa = a; p.beta = beta; p.tas = V; p.ias = V * Math.sqrt(sigma); p.stall = wl.stall && V > 8; p.thrust = T;
  p.g = -Fb[2] / (m * G0);
  if (p.tas > spec.vne * 1.25) crash('Went far too fast and the plane broke up');
}

/** Heading (0 = north), pitch and roll, in radians. */
export const attitude = (p: Plane) => qToEuler(p.q);
