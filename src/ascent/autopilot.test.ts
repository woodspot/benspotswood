// The mission autopilot flies whole trips: to the Moon and down, to Mars and down, and home again.
import { describe, expect, it } from 'vitest';
import { Pilot, missionDv, planMission, pilotStep } from './autopilot';
import { BodyId, Ctl, FS, advance, airDensity, altOf, keplerCoast } from './space';
import { State, Vessel, autoChute, craftOf, flyStart, flyTouch, newSandbox, planetWindow, syncCraft } from './sim';
import { DesignPart, Planet, WINDOW_HALF_H, freshStates, toStages } from './physics';

const P = (p: DesignPart['p'], n = 1): DesignPart => ({ p, n });
const MOON_LANDER = [P('probe'), P('science'), P('legs'), P('hl_m'), P('wren'), P('decoupler'), P('hl_l'), P('heron', 2)];
const MARS_LANDER = [P('probe'), P('science'), P('chute'), P('heatshield'), P('legs'), P('hl_m'), P('wren', 2), P('decoupler'), P('hl_l', 2), P('heron', 3)];
const HOMEWARD = [P('capsule'), P('decoupler'), P('hl_m'), P('wren')];

function ship(s: State, id: number, parts: DesignPart[], loc: Vessel['loc']): Vessel {
  const v: Vessel = { id, name: `Ship ${id}`, parts, stage: 0, sts: freshStates(toStages(parts)), loc, t0: s.t, t1: s.t, crew: [], cargo: {}, home: s.sites[0].id, phase: 1 };
  s.vessels.push(v);
  expect(flyStart(s, v.id)).toBe('');
  return v;
}


/** Run frames like the game does (30 a second), until it arrives, fails, or touches down. */
function fly(_s: State, v: Vessel, goal: BodyId, land: boolean, fps = 30): { p: Pilot; f: FS; touch?: { vert: number; horiz: number }; logs: string[] } {
  const f = v.fs!;
  const c = craftOf(v);
  const ctl: Ctl = { throttle: 0, hold: 'pro', heading: 0, node: null };
  const p = planMission(f, c, goal, land);
  if (typeof p === 'string') throw new Error(p);
  const logs: string[] = [];
  const e = { windowJumpH: (a: BodyId, b: BodyId) => { const home = b === 'earth'; const w = planetWindow((home ? a : b) as Planet, f.t, home); return w.open ? 0 : w.hours + WINDOW_HALF_H; } };
  for (let frame = 0; frame < 400_000 * (30 / fps); frame++) {
    const out = pilotStep(p, f, c, ctl, e);
    logs.push(...out.logs);
    if (p.done || p.fail) return { p, f, logs };
    if (out.jumpH) { keplerCoast(f, out.jumpH * 3600); continue; }
    let w = out.warp;
    if (ctl.throttle > 0) w = Math.min(w, 100);
    if (airDensity(f) > 0 || altOf(f) < 30_000) w = Math.min(w, 10);
    let dt = w / fps;
    if (out.warpTo !== undefined) dt = Math.min(dt, Math.max(0, (out.warpTo - f.t) * 3600) || 1 / 30);
    for (let g = 0; g < 6 && dt > 1e-6; g++) {
      autoChute(c, f);
      const r = advance(f, c, ctl, dt, 2500);
      dt -= r.used;
      syncCraft(v, c);
      if (!r.ev) break;
      if (r.ev.kind === 'touch') return { p, f, touch: r.ev, logs };
      if (r.ev.kind === 'burnup' || r.ev.kind === 'empty') throw new Error(`${r.ev.kind}: ${logs.join(' | ')}`);
      if (r.ev.kind === 'soi' || r.ev.kind === 'air') break;
    }
  }
  throw new Error(`ran out of frames on "${p.steps[p.i]?.label}": ${logs.join(' | ')}`);
}

describe('mission autopilot', () => {
  it('lays out a trip as plain steps', () => {
    const s = newSandbox(21);
    const v = ship(s, 900, MARS_LANDER, 'leo');
    const p = planMission(v.fs!, craftOf(v), 'mars', true) as Pilot;
    expect(p.steps.map((x) => x.id)).toEqual(['window', 'transfer', 'cruise', 'entry', 'land']);
    expect(missionDv(p, 'earth')).toBeGreaterThan(3000);
    expect(planMission(v.fs!, craftOf(ship(s, 901, [P('probe'), P('hl_m'), P('wren')], 'leo')), 'moon', true)).toContain('legs');
  });

  it('flies from low Earth orbit to the Moon and lands softly', () => {
    const s = newSandbox(22);
    const v = ship(s, 902, MOON_LANDER, 'leo');
    const r = fly(s, v, 'moon', true);
    expect(r.touch, r.logs.join(' | ')).toBeDefined();
    expect(r.f.ref).toBe('moon');
    const rep = flyTouch(s, v.id, r.touch!.vert, r.touch!.horiz, 'mare');
    expect(rep.good, `${rep.lines.join(' ')} | ${r.logs.join(' | ')}`).toBe(true);
  });

  it('flies from low Earth orbit to Mars, dives into the air and lands', () => {
    const s = newSandbox(23);
    const v = ship(s, 903, MARS_LANDER, 'leo');
    const r = fly(s, v, 'mars', true);
    expect(r.touch, r.logs.join(' | ')).toBeDefined();
    expect(r.f.ref).toBe('mars');
    const rep = flyTouch(s, v.id, r.touch!.vert, r.touch!.horiz);
    expect(rep.good, `${rep.lines.join(' ')} | ${r.logs.join(' | ')}`).toBe(true);
  });

  it('still lands on Mars when the game runs at only 10 frames a second', () => {
    const s = newSandbox(26);
    const v = ship(s, 906, MARS_LANDER, 'leo');
    const r = fly(s, v, 'mars', true, 10);
    expect(r.touch, r.logs.join(' | ')).toBeDefined();
    const rep = flyTouch(s, v.id, r.touch!.vert, r.touch!.horiz);
    expect(rep.good, `${rep.lines.join(' ')} | ${r.logs.join(' | ')}`).toBe(true);
  });

  it('brings a capsule home from lunar orbit to a splashdown', () => {
    const s = newSandbox(24);
    const v = ship(s, 904, HOMEWARD, 'llo');
    const r = fly(s, v, 'earth', true);
    expect(r.touch, r.logs.join(' | ')).toBeDefined();
    expect(r.f.ref).toBe('earth');
    const rep = flyTouch(s, v.id, r.touch!.vert, r.touch!.horiz);
    expect(rep.good, `${rep.lines.join(' ')} | ${r.logs.join(' | ')}`).toBe(true);
  });

  it('parks in orbit around the Moon when asked to', () => {
    const s = newSandbox(25);
    const v = ship(s, 905, MOON_LANDER, 'leo');
    const r = fly(s, v, 'moon', false);
    expect(r.p.done, r.logs.join(' | ')).toBe(true);
    expect(r.f.ref).toBe('moon');
  });
});
