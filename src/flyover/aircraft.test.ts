import { describe, expect, it } from 'vitest';
import { Controls, Env, Plane, TRAINER, attitude, makePlane, noControls, parkOn, step } from './aircraft';
import { DEG, clamp } from './math';

const DT = 1 / 240;
const flat: Env = { ground: () => 0, wind: [0, 0, 0], dT: 0 };
const M_PER_DEG = 111320;

function run(p: Plane, seconds: number, ctl: Controls | ((p: Plane, t: number) => Controls), env = flat) {
  for (let i = 0, n = Math.round(seconds / DT); i < n && !p.crashed; i++) step(p, TRAINER, typeof ctl === 'function' ? ctl(p, i * DT) : ctl, env, DT);
}

/** A simple autopilot: wings level and a chosen climb rate, using the elevator. */
function hold(vs: number, throttle: number, extra: Partial<Controls> = {}) {
  let integ = 0;
  return (p: Plane): Controls => {
    const [, pitch, roll] = attitude(p);
    const err = vs - -p.vel[2];
    integ = clamp(integ + err * DT * 0.02, -0.5, 0.5);
    return { ...noControls(), throttle, elevator: clamp(0.06 * err + integ - 0.5 * p.w[1] - 0.3 * pitch * 0, -1, 1), aileron: clamp(-2 * roll - 0.5 * p.w[0], -1, 1), ...extra };
  };
}

describe('flight model', () => {
  it('reaches a sensible top speed in level flight', () => {
    const p = makePlane(0, 0, 1000, 0, 50);
    run(p, 120, hold(0, 1));
    expect(p.crashed).toBeNull();
    expect(Math.abs(p.alt - 1000)).toBeLessThan(40);
    // About 110-125 knots at full power.
    expect(p.ias).toBeGreaterThan(55);
    expect(p.ias).toBeLessThan(66);
  });

  it('cruises hands-off when trimmed without rolling over', () => {
    const p = makePlane(0, 0, 1500, 0, 50);
    const ap = hold(0, 0.65);
    run(p, 40, ap);
    // Find the elevator the autopilot settled on and fly with that as trim alone.
    const trim = ap(p).elevator;
    run(p, 60, { ...noControls(), throttle: 0.65, trim });
    expect(p.crashed).toBeNull();
    const [, pitch, roll] = attitude(p);
    expect(Math.abs(roll)).toBeLessThan(10 * DEG);
    expect(Math.abs(pitch)).toBeLessThan(10 * DEG);
  });

  it('stalls at a realistic speed with the power off', () => {
    const p = makePlane(0, 0, 1500, 0, 40);
    let stallAt = 0;
    run(p, 60, (pl, t) => {
      if (pl.stall && !stallAt) stallAt = pl.ias;
      return { ...noControls(), elevator: clamp(t / 30, 0, 1), aileron: clamp(-2 * attitude(pl)[2], -1, 1) };
    });
    expect(stallAt).toBeGreaterThan(20);
    expect(stallAt).toBeLessThan(29);
  });

  it('sits still when parked', () => {
    const p = makePlane(0, 0, 0, 30 * DEG, 0);
    parkOn(p, TRAINER, 0);
    run(p, 10, { ...noControls(), brake: 1 });
    expect(p.crashed).toBeNull();
    expect(p.onGround).toBe(true);
    expect(Math.hypot(p.lat, p.lon) * M_PER_DEG / DEG).toBeLessThan(1);
    expect(Math.abs(attitude(p)[1])).toBeLessThan(3 * DEG);
  });

  it('takes off from a runway and climbs away', () => {
    const p = makePlane(0, 0, 0, 0, 0);
    parkOn(p, TRAINER, 0);
    let liftoff = 0;
    const climb = hold(3.5, 1);
    run(p, 60, (pl) => {
      const ctl = { ...noControls(), throttle: 1, elevator: pl.ias > TRAINER.vr ? 0.35 : 0, aileron: clamp(-2 * attitude(pl)[2], -1, 1) };
      if (!pl.onGround && !liftoff && pl.alt > 3) liftoff = pl.lat / DEG * M_PER_DEG;
      if (liftoff) return climb(pl);
      return ctl;
    });
    expect(p.crashed).toBeNull();
    expect(liftoff).toBeGreaterThan(150);
    expect(liftoff).toBeLessThan(500);
    expect(p.alt).toBeGreaterThan(100);
  });

  it('scrapes its tail instead of crashing when over-rotated on take-off', () => {
    const p = makePlane(0, 0, 0, 0, 0);
    parkOn(p, TRAINER, 0);
    let scraped = false;
    run(p, 40, (pl) => {
      if (pl.tailStrike) scraped = true;
      return { ...noControls(), throttle: 1, elevator: pl.ias > TRAINER.vr ? 1 : 0, aileron: clamp(-2 * attitude(pl)[2], -1, 1) };
    });
    expect(scraped).toBe(true);
    expect(p.crashed).toBeNull();
  });

  it('lands gently and stops', () => {
    const p = makePlane(0, 0, 60, 0, 32, -3 * DEG);
    let landed = false;
    const approach = hold(-2.5, 0.25, { flaps: 1 }), flare = hold(-0.6, 0, { flaps: 1 });
    run(p, 120, (pl) => {
      const agl = pl.alt - 1.2;
      if (pl.onGround) landed = true;
      if (landed) return { ...noControls(), brake: 0.8, aileron: clamp(-2 * attitude(pl)[2], -1, 1) };
      return (agl > 8 ? approach : flare)(pl);
    }, flat);
    expect(p.crashed).toBeNull();
    expect(landed).toBe(true);
    expect(Math.hypot(p.vel[0], p.vel[1])).toBeLessThan(0.5);
  });

  it('crashes when flown into the ground', () => {
    const p = makePlane(0, 0, 100, 0, 55, -30 * DEG);
    run(p, 30, { ...noControls(), throttle: 1, elevator: -0.3 });
    expect(p.crashed).not.toBeNull();
  });

  it('turns when banked and holds altitude with back pressure', () => {
    const p = makePlane(0, 0, 1000, 0, 50);
    run(p, 3, { ...noControls(), throttle: 0.7, aileron: 0.5 });
    const ap = (pl: Plane): Controls => {
      const roll = attitude(pl)[2];
      return { ...noControls(), throttle: 0.75, aileron: clamp(2 * (30 * DEG - roll), -1, 1), elevator: clamp(0.08 * (pl.vel[2]) + 0.15, -1, 1) };
    };
    run(p, 20, ap);
    expect(p.crashed).toBeNull();
    const hdg = attitude(p)[0];
    expect(hdg).toBeGreaterThan(30 * DEG);
  });

  it('drifts with the wind', () => {
    const windy: Env = { ...flat, wind: [0, 10, 0] };
    const p = makePlane(0, 0, 1000, 0, 50);
    p.vel = [50, 10, 0];
    run(p, 30, hold(0, 0.7), windy);
    expect(p.lon / DEG * M_PER_DEG).toBeGreaterThan(200);
  });
});
