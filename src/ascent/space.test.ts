// Hand-flown spaceflight: the physics holds orbits, and the planner's burns really reach the Moon, Earth and Mars.
import { describe, expect, it } from 'vitest';
import { FS, SB, advance, afterNode, bodyState, circularFs, coastTo, kepOf, keplerCoast, lowOrbitOf, planCapture, planCircularise, planTransfer, predict, relPos } from './space';
import { planetAngle, earthAngle, planetWindow } from './sim';
import { MOON_PERIOD_H } from './physics';

const km = (m: number) => m / 1000;
/** Coast, taking every sphere-of-influence change, until time t. */
function coast(f: FS, hours: number) { const end = f.t + hours; for (let i = 0; i < 1000 && f.t < end - 1e-9; i++) advance(f, null, null, (end - f.t) * 3600, 100000); }

describe('ephemeris', () => {
  it('matches the Space map: Earth, the Moon and the planets are where the rest of the game puts them', () => {
    for (const t of [0, 1234, 20000]) {
      const e = bodyState('earth', t);
      expect(Math.atan2(e.y, e.x)).toBeCloseTo(Math.atan2(Math.sin(earthAngle(t)), Math.cos(earthAngle(t))), 6);
      const m = relPos('mars', 'sun', t);
      expect(Math.cos(Math.atan2(m.y, m.x) - planetAngle('mars', t))).toBeCloseTo(1, 6);
      const mo = relPos('moon', 'earth', t);
      expect(Math.cos(Math.atan2(mo.y, mo.x) - (2 * Math.PI * t) / MOON_PERIOD_H)).toBeCloseTo(1, 6);
    }
  });
});

describe('coasting', () => {
  it('a low Earth orbit stays put for a day, by the step-by-step integrator', () => {
    const f = circularFs('earth', 200_000, 0.3, 100);
    for (let i = 0; i < 24 * 60; i++) advance(f, null, null, 60, 100000);
    const k = kepOf(f);
    expect(Math.abs(km(k.pe) - 200)).toBeLessThan(3);
    expect(Math.abs(km(k.ap) - 200)).toBeLessThan(3);
  });
  it('the exact two-body jump agrees with stepping', () => {
    const a = circularFs('earth', 300_000, 1, 0);
    a.vx *= 1.05; a.vy *= 1.05;
    const b = { ...a };
    keplerCoast(a, 20_000);
    for (let i = 0; i < 400; i++) advance(b, null, null, 50, 100000);
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(5_000);
  });
});

describe('planning', () => {
  it('a planned burn from low Earth orbit reaches the Moon, then a capture burn parks it in lunar orbit', () => {
    const f = circularFs('earth', 200_000, 2, 500);
    const plan = planTransfer(f, 'moon', false);
    if (typeof plan === 'string') throw new Error(plan);
    expect(plan.node.t).toBeGreaterThan(f.t);
    expect(Math.hypot(plan.node.dvx, plan.node.dvy)).toBeGreaterThan(3000);
    expect(Math.hypot(plan.node.dvx, plan.node.dvy)).toBeLessThan(3300);
    expect(plan.missKm).toBeLessThan(500);
    const g = afterNode(f, plan.node);
    const p = predict(g, null, 'moon', 4000);
    expect(p.soi.map((x) => x.body)).toContain('moon');
    // Fly there and brake.
    coast(g, p.soi[0].t - g.t + 0.01);
    expect(g.ref).toBe('moon');
    const cap = planCapture(g);
    if (typeof cap === 'string') throw new Error(cap);
    expect(Math.hypot(cap.dvx, cap.dvy)).toBeGreaterThan(600);
    expect(Math.hypot(cap.dvx, cap.dvy)).toBeLessThan(1200);
    const h = afterNode(g, cap);
    expect(lowOrbitOf(h)).toBe('moon');
  });
  it('from lunar orbit, a planned burn brings it back to skim the Earth\'s air', () => {
    const f = circularFs('moon', 100_000, 0.5, 900);
    const plan = planTransfer(f, 'earth', true);
    if (typeof plan === 'string') throw new Error(plan);
    expect(Math.hypot(plan.node.dvx, plan.node.dvy)).toBeLessThan(1200);
    const g = afterNode(f, plan.node);
    const p = predict(g, null, 'earth', 4000);
    expect(p.soi[0]?.body).toBe('earth');
    expect(km(p.closest!.d - SB.earth.radius)).toBeGreaterThan(0);
    expect(km(p.closest!.d - SB.earth.radius)).toBeLessThan(120);
  });
  it('round off an elliptical orbit at its high point', () => {
    const f = circularFs('earth', 200_000, 0, 0);
    f.vx *= 1.02; f.vy *= 1.02;
    const n = planCircularise(f, 'ap');
    if (typeof n === 'string') throw new Error(n);
    const g = afterNode(f, n);
    const k = kepOf(g);
    expect(Math.abs(k.ap - k.pe)).toBeLessThan(20_000);
  });
  it('in the window, a planned burn from Earth orbit reaches Mars', () => {
    let t = 0;
    for (; t < 30_000; t += 12) { const w = planetWindow('mars', t); if (w.open && Math.abs(w.hours - 480) < 12) break; }
    const f = circularFs('earth', 200_000, 0, t);
    const plan = planTransfer(f, 'mars', true);
    if (typeof plan === 'string') throw new Error(plan);
    const dv = Math.hypot(plan.node.dvx, plan.node.dvy);
    expect(dv).toBeGreaterThan(3300);
    expect(dv).toBeLessThan(4200);
    const g = afterNode(f, plan.node);
    const p = predict(g, null, 'mars', 6000);
    expect(p.soi.map((x) => x.body)).toContain('mars');
    expect(km(p.closest!.d - SB.mars.radius)).toBeLessThan(2000);
    void coastTo;
  }, 30_000);
});
