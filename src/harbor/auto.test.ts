// Self-driving: it gets there, does not sit still at crossings, and does not bump into anything.
import { describe, expect, it } from 'vitest';
import { dice } from '../gfx/noise';
import { Game, newCareer } from './game';

const D = 1 / 30;
describe('self-driving', () => {
  for (const kind of ['engine', 'ambulance', 'police'] as const) it(`${kind}: gets there without getting stuck`, () => {
    let trips = 0, there = 0, stuck = 0, hits = 0; for (const seed of [2, 5, 9]) { const fire = kind !== 'police', g = new Game(newCareer(seed), seed % 3, undefined, fire ? 'fire' : 'police', null, fire ? '' : 'road', 'none'), m = g.tr.me, r = dice(seed * 7 + 1); g.talk = null; if (g.rescue) { g.rescue.next = 1e9; if (kind === 'ambulance') g.rescue.take('ambulance'); }
      for (let n = 0; n < 3; n++) { const l = g.around.filter((p) => { const d = Math.hypot(p.x - m.x, p.z - m.z); return d > 160 && d < 420; }); if (!l.length) break; const p = l[Math.floor(r() * l.length)]; m.foot = false; g.drive(p.x, p.z, p.name); trips++; let held = 0, worst = 0; for (let k = 0; k < 180 / D && g.auto.on; k++) { m.lights = m.siren = true; const w = g.steer(0, 0, D); g.tr.bangs.length = 0; g.tick(D, { steer: 0, gas: 0, hand: true, mx: 0, mz: 0, run: false, lift: 0, ...(w ?? {}) }); hits += g.tr.bangs.filter((b) => b.hard > 1).length; g.fx.length = 0; g.talk = null; g.chase = null; m.hurt = 0; held = Math.abs(m.v) < 0.5 ? held + D : 0; worst = Math.max(worst, held); } if (g.auto.end === 'there') there++; if (worst > 6) stuck++; g.auto.stop(); } }
    expect(trips).toBeGreaterThan(6); expect(there).toBe(trips); expect(hits).toBe(0); expect(stuck).toBeLessThan(2);
  });
});
