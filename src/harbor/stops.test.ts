// Traffic stops: drivers find a clear spot, others go round, and the player can choose who to watch.
import { describe, expect, it } from 'vitest';
import { appendFileSync } from 'node:fs';
import { Game, newCareer } from './game';
import { PARK } from './wreck';
import type { Car, Inputs } from './traffic';

const D = 1 / 30, still: Inputs = { steer: 0, gas: 0, hand: true, mx: 0, mz: 0, run: false, lift: 0 }, make = (seed: number) => { const g = new Game(newCareer(seed), seed % 3, undefined, 'police', null, 'road'); g.talk = null; g.park = true; return g; };
const step = (g: Game) => { const w = g.steer(0, 0, D); g.tick(D, w ? { ...still, hand: false, ...w } as Inputs : still); g.fx.length = 0; if (g.talk) g.talk = null; };
type B = { x: number; z: number; h: number };
/** Whether two cars stand in each other. */
const inside = (a: B, b: B): boolean => { if (Math.hypot(a.x - b.x, a.z - b.z) > 5) return false; for (const h of [a.h, a.h + Math.PI / 2, b.h, b.h + Math.PI / 2]) { const s = Math.sin(h), k = Math.cos(h), e = (q: B) => 2.2 * Math.abs(Math.cos(q.h - h)) + 0.88 * Math.abs(Math.sin(q.h - h)); if (Math.abs((a.x - b.x) * s + (a.z - b.z) * k) > e(a) + e(b) - 0.1) return false; } return true; };
const seenFrom = (g: Game, c: Car) => g.city.clear(g.tr.here.x, g.tr.here.z, c.x, c.z) > 0.97;
describe('pulling over', () => {
  it('never parks a driver inside another car, and nearly always ends with the police behind', () => {
    let n = 0, good = 0, in_ = 0; for (let s = 1; s <= 14; s++) { const g = make(s), t = g.tr; let c: Car | undefined; for (let k = 0; k < 1500 && !c; k++) { step(g); if (k > 60) c = t.cars.find((q) => q.doing === 'go' && !q.police && !q.kn && t.far(q) < 45); } if (!c) continue; c.tag = 'x'; g.target = c; expect(g.pull()).toBe(true); for (let k = 0; k < 75 / D && (g.auto.on || c.doing === 'pull'); k++) step(g); n++;
      if (c.doing === 'halt' && t.far(c) < 21) good++; for (const [i, p] of g.city.lots(c.x, c.z, 8)) if (!g.city.broken.has(PARK + i) && inside(c, { x: p.x, z: p.z, h: p.a })) in_++; for (const o of t.cars) if (o !== c && inside(c, o)) in_++; }
    expect(n).toBeGreaterThan(9); expect(in_).toBe(0); expect(good / n).toBeGreaterThan(0.85);
  });
  it('lets traffic past a car that has stopped', () => {
    const g = make(3), t = g.tr, m = t.me, N = g.city.nodes, e = [...g.city.edges.values()].find((q) => !q.wide && !q.park && q.len > 85 && Math.hypot(N[q.a].x - m.x, N[q.a].z - m.z) < 500)!, dir = t.bearing(e.a, e.b), s = Math.sin(dir), k = Math.cos(dir); t.cars.length = 0; m.h = dir; m.x = N[e.a].x + s * 45 - k * 2; m.z = N[e.a].z + k * 45 + s * 2; m.v = m.vx = m.vz = 0; m.lights = true; const c = t.add(g.folk[5], g.folk[5].car, e.a, e.b, 2, e.b, { keep: true }); let side = 0, touched = false; for (let i = 0; i < 30 / D && c.a === e.a && !c.turn; i++) { t.step(D, still); side = Math.max(side, Math.abs(c.lane + c.off - 2)); if (inside(c, m)) touched = true; } expect(touched).toBe(false); expect(side).toBeGreaterThan(1.5); expect(c.turn > 0 || c.a !== e.a).toBe(true);
  });
  it('waits for somebody coming the other way first', () => {
    const g = make(3), t = g.tr, m = t.me, N = g.city.nodes, e = [...g.city.edges.values()].find((q) => !q.wide && !q.park && q.len > 85 && Math.hypot(N[q.a].x - m.x, N[q.a].z - m.z) < 500)!, dir = t.bearing(e.a, e.b), s = Math.sin(dir), k = Math.cos(dir); t.cars.length = 0; m.h = dir; m.x = N[e.a].x + s * 45 - k * 2; m.z = N[e.a].z + k * 45 + s * 2; m.v = m.vx = m.vz = 0; m.lights = true; const c = t.add(g.folk[5], g.folk[5].car, e.a, e.b, 6, e.b, { keep: true }), o = t.add(g.folk[6], g.folk[6].car, e.b, e.a, 6, e.a, { keep: true, drunk: false }); for (let i = 0; i < 30 / D && c.a === e.a && !c.turn; i++) { t.step(D, still); expect(inside(c, o)).toBe(false); expect(inside(c, m)).toBe(false); } expect(c.turn > 0 || c.a !== e.a).toBe(true);
  });
});
describe('choosing who to watch', () => {
  it('keeps to the car that was picked, whatever else goes by, until it is out of sight', () => { const g = make(4), t = g.tr; for (let k = 0; k < 300; k++) step(g); let c: Car | undefined; for (let k = 0; k < 900 && !c; k++) { step(g); c = t.cars.find((q) => q.doing === 'go' && !q.police && t.far(q) > 30 && t.far(q) < 90); } g.pick(c!); let n = 0; while (g.pin && n++ < 4000) { step(g); if (g.pin) expect(g.target).toBe(c); } expect(n).toBeGreaterThan(30); expect(n).toBeLessThan(4000); expect(g.pin).toBe(null); });
  it('steps through the cars in sight, and does not pick one twice in a row', () => { const g = make(6); let ok = 0; for (let k = 0; k < 1200; k++) { step(g); if (k % 60) continue; const was = g.pin, n = g.tr.cars.filter((c) => !c.police && c.doing === 'go' && g.tr.far(c) < 130 && seenFrom(g, c)).length; if (!g.next()) continue; ok++; if (n > 1) expect(g.pin).not.toBe(was); expect(g.target).toBe(g.pin); } expect(ok).toBeGreaterThan(5); });
  it('goes after somebody far away, and pulls them over', () => {
    let n = 0, good = 0; const l: string[] = []; for (let s = 1; s <= 14; s++) { const g = make(s), t = g.tr; let c: Car | undefined; for (let k = 0; k < 2400 && !c; k++) { step(g); if (k > 60) c = t.cars.find((q) => q.doing === 'go' && !q.police && !q.kn && t.far(q) > 60 && t.far(q) < 130 && seenFrom(g, q)); } if (!c) continue; c.tag = 'x'; g.pick(c); g.target = c; if (!g.distant) continue; n++; expect(g.pull()).toBe(true); expect(g.after).toBe(c); let k = 0; for (; k < 150 / D && (g.after || g.auto.on || c.doing === 'pull'); k++) step(g); const ok = !!g.stop && g.stop.c === c && c.doing === 'halt'; if (ok) good++; l.push(`${s} ${ok} ${(k * D).toFixed(0)}s ${c.doing} d ${t.far(c).toFixed(0)} ${g.auto.end} ${g.radio.slice(-2).map((r) => r.text).join(' / ')}`); }
    if (process.env.OUT) appendFileSync(process.env.OUT, l.join('\n') + '\n'); expect(n).toBeGreaterThan(7); expect(good / n, l.join('\n')).toBeGreaterThan(0.7);
  });
});
