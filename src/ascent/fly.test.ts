// Flying by hand through the game: take the controls, land on the Moon, splash down on Earth, and ships left coasting.
import { describe, expect, it } from 'vitest';
import { SB, advance, altOf, circularFs, craftMass, craftThrust, rebase, surfaceSpeeds } from './space';
import { State, Vessel, autoChute, beginLaunch, craftOf, endLaunch, flyEnd, flyStart, flyTouch, newSandbox, orderRocket, syncCraft, tick } from './sim';
import { DesignPart, freshStates, runToEnd, toStages } from './physics';

const LANDER: DesignPart[] = [{ p: 'probe', n: 1 }, { p: 'legs', n: 1 }, { p: 'hl_l', n: 3 }, { p: 'wren', n: 4 }];
const EMBER_CHUTE: DesignPart[] = [{ p: 'capsule', n: 1 }, { p: 'chute', n: 1 }, { p: 'kero_m', n: 3 }, { p: 'swift', n: 2 }, { p: 'decoupler', n: 1 }, { p: 'kero_l', n: 5 }, { p: 'kestrel', n: 3 }];

/** A fully fuelled ship parked somewhere, without flying a launch. */
function ship(s: State, id: number, parts: DesignPart[], loc: Vessel['loc']): Vessel {
  const v: Vessel = { id, name: `Ship ${id}`, parts, stage: 0, sts: freshStates(toStages(parts)), loc, t0: s.t, t1: s.t, crew: [], cargo: {}, home: s.sites[0].id, phase: 1 };
  s.vessels.push(v);
  return v;
}

describe('flying by hand', () => {
  it('a launch to orbit offers to keep flying the ship', () => {
    const s = newSandbox(3);
    s.sites[0].weather = 'clear';
    expect(orderRocket(s, s.sites[0].id, 'Ember', EMBER_CHUTE)).toBe('');
    const a = beginLaunch(s, s.rockets[s.rockets.length - 1].id, { target: 'orbit', crew: [], cargo: {}, turn: 'normal', altKm: 200 });
    if (typeof a === 'string') throw new Error(a);
    a.cfg.failures.length = 0;
    runToEnd(a);
    const rep = endLaunch(s, a);
    expect(rep.good).toBe(true);
    expect(s.vessels.some((v) => v.id === rep.fly)).toBe(true);
  });

  it('take the controls in lunar orbit, brake down by hand, and land', () => {
    const s = newSandbox(5);
    const v = ship(s, 777, LANDER, 'llo');
    expect(flyStart(s, v.id)).toBe('');
    expect(v.loc).toBe('free');
    const f = v.fs!;
    expect(f.ref).toBe('moon');
    const c = craftOf(v);
    // Brake against the motion over the ground, keeping the fall under control, like a careful pilot.
    const ctl = { throttle: 0, hold: 'surf' as const, heading: 0 };
    let touch: { vert: number; horiz: number } | null = null;
    for (let i = 0; i < 40000 && !touch; i++) {
      const alt = altOf(f), sp = surfaceSpeeds(f);
      const g = SB.moon.mu / Math.hypot(f.x, f.y) ** 2;
      const acc = craftThrust(c) / craftMass(c);
      const speed = Math.hypot(sp.vert, sp.horiz);
      const stopDist = (speed * speed) / (2 * (acc - g));
      if (Math.abs(sp.horiz) > 5) ctl.throttle = stopDist > alt * 0.8 || alt < 15_000 ? 1 : 0;
      else {
        const want = Math.max(1.5, Math.min(60, alt / 15));
        ctl.throttle = -sp.vert > want ? 1 : (g * 0.8) / acc;
      }
      const res = advance(f, c, ctl, 0.2);
      syncCraft(v, c);
      if (res.ev?.kind === 'touch') touch = res.ev;
    }
    expect(touch, 'never touched down').toBeTruthy();
    const rep = flyTouch(s, v.id, touch!.vert, touch!.horiz, 'mare');
    expect(rep.good, rep.lines.join(' ')).toBe(true);
    expect(s.flags.moonLanding).toBe(true);
    expect(s.vessels.includes(v)).toBe(false);
  });

  it('hitting the ground fast is a crash', () => {
    const s = newSandbox(5);
    const v = ship(s, 780, LANDER, 'llo');
    flyStart(s, v.id);
    const rep = flyTouch(s, v.id, -30, 2);
    expect(rep.good).toBe(false);
    expect(rep.title).toContain('crashed');
  });

  it('a capsule falling into the Earth\'s air slows, opens its parachutes and splashes down', () => {
    const s = newSandbox(6);
    const v = ship(s, 778, [{ p: 'capsule', n: 1 }, { p: 'chute', n: 1 }], 'leo');
    expect(flyStart(s, v.id)).toBe('');
    // A deorbit burn has already happened.
    const f = v.fs!;
    f.vx *= 0.985; f.vy *= 0.985;
    const c = craftOf(v);
    let ev: { kind: string; vert?: number; horiz?: number } | null = null;
    for (let i = 0; i < 20000 && !ev; i++) {
      autoChute(c, f);
      const res = advance(f, c, null, 1);
      if (res.ev && res.ev.kind !== 'air') ev = res.ev;
    }
    expect(c.chuteOpen).toBe(true);
    expect(ev?.kind).toBe('touch');
    const rep = flyTouch(s, v.id, ev!.vert!, ev!.horiz!);
    expect(rep.good, rep.lines.join(' ')).toBe(true);
    expect(rep.title).toContain('home');
  });

  it('letting go in a low orbit parks the ship there again', () => {
    const s = newSandbox(8);
    const v = ship(s, 781, LANDER, 'leo');
    flyStart(s, v.id);
    expect(flyEnd(s, v.id)).toBeNull();
    expect(v.loc).toBe('leo');
    expect(v.fs).toBeUndefined();
  });

  it('a ship left coasting keeps going while time passes, and says when it reaches the Moon', () => {
    const s = newSandbox(7);
    const v = ship(s, 779, LANDER, 'free');
    // Just outside the Moon's pull, drifting in.
    const f = circularFs('moon', 0, 0, s.t);
    f.x = SB.moon.soi * 1.15; f.y = 0; f.vx = -500; f.vy = 0;
    rebase(f, 'earth');
    v.fs = f;
    v.been = ['earth'];
    s.reports.length = 0;
    for (let h = 0; h < 100 && !s.reports.some((x) => x.fly === v.id); h++) tick(s, 1);
    expect(v.fs!.ref).toBe('moon');
    expect(s.reports.some((x) => x.fly === v.id)).toBe(true);
  });
});
