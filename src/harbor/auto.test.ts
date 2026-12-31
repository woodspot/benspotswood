// Self-driving: it gets there, does not sit still at crossings, and hardly ever bumps into anything.
import { describe, expect, it } from 'vitest';
import { dice } from '../gfx/noise';
import { Game, newCareer } from './game';
import { Pilot } from './pilot';
import type { Bang, Traffic } from './traffic';

/** Every knock. The game empties its own list each step, so it has to be listened to as they happen. */
const listen = (t: Traffic): Bang[] => { const seen: Bang[] = [], add = t.bangs.push.bind(t.bangs); t.bangs.push = (...b: Bang[]) => { seen.push(...b); return add(...b); }; return seen; };
const D = 1 / 30;
describe('self-driving', () => {
  for (const kind of ['engine', 'ambulance', 'police'] as const) it(`${kind}: gets there without getting stuck`, () => {
    let trips = 0, there = 0, stuck = 0, hits = 0, hard = 0; for (const seed of [2, 5, 9]) { const fire = kind !== 'police', g = new Game(newCareer(seed), seed % 3, undefined, fire ? 'fire' : 'police', null, fire ? '' : 'road', 'none'), m = g.tr.me, r = dice(seed * 7 + 1), seen = listen(g.tr); g.talk = null; if (g.rescue) { g.rescue.next = 1e9; if (kind === 'ambulance') g.rescue.take('ambulance'); }
      for (let n = 0; n < 3; n++) { const l = g.around.filter((p) => { const d = Math.hypot(p.x - m.x, p.z - m.z); return d > 160 && d < 420; }); if (!l.length) break; const p = l[Math.floor(r() * l.length)]; m.foot = false; g.drive(p.x, p.z, p.name); trips++; let held = 0, worst = 0; for (let k = 0; k < 180 / D && g.auto.on; k++) { m.lights = m.siren = true; const w = g.steer(0, 0, D); g.tick(D, { steer: 0, gas: 0, hand: true, mx: 0, mz: 0, run: false, lift: 0, ...(w ?? {}) }); g.fx.length = 0; g.talk = null; g.chase = null; m.hurt = 0; held = Math.abs(m.v) < 0.5 ? held + D : 0; worst = Math.max(worst, held); } if (g.auto.end === 'there') there++; if (worst > 6) stuck++; g.auto.stop(); } hits += seen.filter((b) => b.hard > 1).length; hard = Math.max(hard, ...seen.map((b) => b.hard)); }
    expect(trips).toBeGreaterThan(6); expect(there).toBe(trips); /* A scrape now and then, but never a crash. */ expect(hits).toBeLessThan(4); expect(hard).toBeLessThan(8); expect(stuck).toBeLessThan(2);
  });
  it('steering help at full speed holds a line instead of weaving through the traffic', () => {
    const F = 1 / 60; let fast = 0, swerves = 0, cars = 0; for (const seed of [460, 461, 462, 463]) { const c = newCareer(seed); c.base = 1; const g = new Game(c, seed % 3, undefined, 'fire', null, '', 'none'), m = g.tr.me, P = new Pilot(), seen = listen(g.tr); g.talk = null; g.tr.real = true; g.rescue!.next = 1e9; g.rescue!.take('ambulance'); m.foot = false; let wheel = 0, sign = 0;
      for (let k = 0; k < 25 / F && g.city.onRoad(m.x, m.z); k++) { m.lights = m.siren = true; const a = P.help(g.tr, '2', 0, 1, null), h = m.h; wheel += Math.max(-F * 6.5, Math.min(F * 6.5, a.steer - wheel)); g.tick(F, { steer: wheel, gas: a.gas, hand: false, mx: 0, mz: 0, run: false, lift: 0 }); g.fx.length = 0; g.talk = null; m.hurt = 0; if (m.v > 12) { fast += F; const pull = Math.atan2(Math.sin(m.h - h), Math.cos(m.h - h)) / F * m.v, s = Math.sign(pull); if (Math.abs(pull) > 3 && s !== sign) { if (sign) swerves++; sign = s; } } }
      cars += seen.filter((b) => b.what === 'car' && b.hard > 1).length; }
    expect(fast).toBeGreaterThan(30); expect(swerves / fast * 60).toBeLessThan(8); expect(cars).toBeLessThan(4);
  });
});
