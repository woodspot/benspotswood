import { describe, expect, it } from 'vitest';
import { BUILDINGS, DEPOT, FERRY, LAWS, MEADOW, N, SEA, STATION, W } from './data';
import { TALES } from './people';
import { City } from './sim';
import { SCENARIOS } from './towns';

/** Flat land with a channel down the middle, homes on the left and work further along the same road. */
let made = '';
function flat(): City {
  if (made) { const c = City.load(made); c.refresh(); return c; }
  const c = new City(); c.sandbox = true; c.disasters = false; c.nextAsk = 1e9;
  for (let i = 0; i < N; i++) c.elev[i] = i % W >= 40 && i % W < 46 ? SEA : MEADOW;
  for (let x = 4; x < 36; x++) c.apply('lane', 20 * W + x);
  for (let x = 4; x < 14; x++) for (const y of [18, 19, 21]) { const h = y * W + x, y2 = y * W + x + 20; c.apply('homes', h); c.apply('yards', y2); c.lvl[h] = 4; c.lvl[y2] = 3; }
  c.apply('b3', 22 * W + 30); c.apply('b3', 22 * W + 27); for (let k = 0; k < 6; k++) c.apply('b4', 22 * W + 20 + k);
  made = c.save(); return flat();
}
const settle = (c: City) => { for (let n = 0; n < 4; n++) c.refresh(); return c; };

describe('getting about', () => {
  it('trams take people off the road once the line has a depot', () => {
    const c = flat(), mid = 20 * W + 18, before = c.traffic[mid];
    for (let x = 4; x < 36; x++) c.apply('tram', 20 * W + x);
    settle(c); expect(c.riders.tram).toBe(0);
    expect(c.apply(`b${DEPOT}`, 21 * W + 16)).toBe(true); settle(c);
    expect(c.riders.tram).toBeGreaterThan(100); expect(c.traffic[mid]).toBeLessThan(before * 0.7);
  });
  it('a ferry needs two landings', () => {
    const c = flat(); c.apply('lane', 20 * W + 36); c.apply('lane', 20 * W + 37); c.apply(`b${FERRY}`, 20 * W + 39); settle(c); expect(c.live[20 * W + 39]).toBe(0);
    for (let x = 20; x < 38; x++) c.apply('lane', 30 * W + x); for (let y = 21; y < 30; y++) c.apply('lane', y * W + 35);
    expect(c.apply(`b${FERRY}`, 30 * W + 39)).toBe(true); settle(c); expect(c.live[20 * W + 39] & 4).toBe(4);
  });
  it('a railway to the edge brings the world in', () => {
    const c = flat(); expect(c.apply(`b${STATION}`, 16 * W + 16)).toBe(true); settle(c); expect(c.linked).toBe(false);
    for (let y = 0; y < 16; y++) c.apply('rail', y * W + 17); settle(c); expect(c.linked).toBe(true); expect(c.exports).toBeGreaterThan(300);
  });
});
describe('town life', () => {
  it('opens buildings as the town grows, and allows one of each landmark', () => {
    const c = flat(), n = BUILDINGS.findIndex((b) => b?.name === 'The Great Clock'); c.sandbox = false; c.money = 1e6; expect(c.check(`b${n}`, 40 * W + 10).why).toContain('village');
    c.stage = 2; expect(c.apply(`b${n}`, 40 * W + 10)).toBe(true); expect(c.check(`b${n}`, 44 * W + 10).why).toContain('only be one');
  });
  it('every tale can be answered every way, and survives saving', () => {
    const c = flat();
    for (const [kind, t] of Object.entries(TALES)) {
      c.ask = { id: 1, kind, name: 'Nell Plover', at: 19 * W + 6, until: 999 }; expect(t.text(c, c.ask)).toBeTruthy(); const text = c.save();
      t.choices.forEach((_, n) => { const d = City.load(text); expect(d.ask?.kind).toBe(kind); expect(d.answer(n)).toBeTruthy(); expect(d.ask).toBeNull(); d.tick(); });
    }
  }, 30000);
  it('an unanswered visitor goes home with the last choice', () => { const c = flat(); c.ask = { id: 1, kind: 'gulls', name: 'Nell Plover', at: 0, until: 3 }; for (let d = 0; d < 5; d++) c.tick(); expect(c.ask).toBeNull(); expect(c.news[0].text).toContain('Nobody answered'); });
  it('every rule costs or changes something', () => {
    const sum = (c: City) => [c.net$(), c.cheer(), c.demand.homes, c.demand.trade, c.demand.yards, c.power.need, ...c.value.slice(18 * W, 22 * W), ...c.smoke.slice(18 * W, 22 * W), ...c.crime.slice(18 * W, 22 * W), c.exports].map((v) => v.toFixed(3)).join();
    const base = sum(settle(flat())); for (const l of LAWS) { if (l.id === 'rides' || l.id === 'toll') continue; const c = flat(); c.laws[l.id] = true; expect(sum(settle(c)), l.id).not.toBe(base); }
  });
  it('opens saves from before all this', () => { const c = flat(), s = JSON.parse(c.save()); for (const k of ['track', 'laws', 'spells', 'ask', 'later', 'told', 'nextAsk', 'asks', 'visitors']) delete s[k]; const d = City.load(JSON.stringify(s)); expect(d.pop).toBe(c.pop); d.tick(); expect(d.day).toBe(1); });
  it('sets up every scenario', () => { for (const s of SCENARIOS.slice(1)) { const c = s.setup(); expect(c.pop, s.id).toBeGreaterThan(800); expect(s.won(c), s.id).toBe(false); expect(c.ask).toBeNull(); } }, 60000);
});
