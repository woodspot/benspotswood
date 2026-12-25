import { describe, expect, it } from 'vitest';
import { Prison } from './sim';
import { ready, SCENARIOS } from './sites';
import { answer, describe as tell, TALES } from './stories';
import { burning, callCrew, dig, found, ignite, mainsUp, mend, mendCost, newWing, peak, power, room4, shake, shut, stock, supply, takes } from './works';

const full = (seed = 5): Prison => {
  const p = ready(seed); p.money = 50000; for (let k = 0; k < 18; k++) p.admit(k % 3);
  for (const [t, n] of [['officer', 5], ['cook', 2], ['nurse', 1], ['mechanic', 1]] as const) for (let k = 0; k < n; k++) p.hire(t, true);
  p.settle(); return p;
};
const base = full().save(), fresh = () => Prison.load(base), wait = (p: Prison, n: number) => { for (let k = 0; k < n; k++) p.tick(); };
const cells = (p: Prison) => p.rooms.filter((r) => r.type === 'cells');

describe('power, water and stores', () => {
  it('a ready-made prison has enough of everything', () => { const p = fresh(), k = peak(p), s = supply(p); expect(k.power).toBeLessThan(s.line); expect(k.water).toBeLessThan(s.water); expect(p.food).toBeGreaterThan(0); });
  it('rooms go dark when the valley line fails, and a bigger line can be bought', () => {
    const p = fresh(); p.spells.linefault = p.t + 999; power(p); expect(p.black).toBe(true); expect(cells(p).every((r) => r.dark)).toBe(true);
    delete p.spells.linefault; power(p); expect(p.rooms.some((r) => r.dark)).toBe(false); const was = p.mains[0]; expect(mainsUp(p, 0)).toBe(true); expect(p.mains[0]).toBe(was + 1);
  });
  it('a storeroom holds more food', () => { const p = fresh(), was = room4(p, 'food'); let ok = false; for (let y = 6; y < 40 && !ok; y++) for (let x = 6; x < 40 && !ok; x++) ok = !p.checkRoom('store', x, y, 3, 3).why && !!p.addRoom('store', x, y, 3, 3, true); expect(ok).toBe(true); expect(room4(p, 'food')).toBeGreaterThan(was); });
});
describe('fires', () => {
  it('burn, can be put out by the fire crew, and leave a bill', () => {
    const p = fresh(), r = p.rooms.find((q) => q.type === 'workshop')!; ignite(p, r); expect(burning(p, r.id)).toBe(true); const was = p.money; expect(callCrew(p)).toBe(true); expect(p.money).toBeLessThan(was); expect(callCrew(p)).toBe(false);
    wait(p, 288); expect(p.fires.length).toBe(0);
  });
  it('close a room that is badly burned until it is mended', () => { const p = fresh(), r = cells(p)[0]; r.burnt = 0.6; expect(shut(r)).toBe(true); expect(mendCost(r)).toBeGreaterThan(0); expect(mend(p, r)).toBe(true); expect(shut(r)).toBe(false); });
});
describe('tunnels', () => {
  it('are found by a search, once a day', () => {
    let hits = 0; for (let k = 0; k < 6; k++) { const p = fresh(), r = cells(p)[0]; p.rng = k * 977 + 1; dig(p, r, p.inmates.slice(0, 2)).done = 3; expect(shake(p, r)).toBeTruthy(); if (!p.digs.length) hits++; expect(shake(p, r)).toBeNull(); } expect(hits).toBeGreaterThan(3);
  });
  it('end when somebody finds them', () => { const p = fresh(), d = dig(p, cells(p)[0], p.inmates.slice(0, 2)); found(p, d, 'A test found it.'); expect(p.digs.length).toBe(0); });
});
describe('wings', () => {
  it('keep their own people and hours', () => {
    const p = fresh(), r = cells(p)[0], w = newWing(p, r); w.levels = [false, false, true]; w.plan = Array.from({ length: 24 }, () => 'sleep' as const); for (let k = 0; k < 8; k++) p.settle(); p.plans(); expect(takes(p, r, 0)).toBe(false); expect(takes(p, r, 2)).toBe(true);
    const high = p.inmates.filter((i) => i.level === 2); expect(high.length).toBeGreaterThan(0); expect(high.every((i) => i.cell === r.id)).toBe(true); expect(p.planFor(high[0])[12]).toBe('sleep'); const q = Prison.load(p.save()); expect(q.planFor(q.inmates.find((i) => i.id === high[0].id)!)[12]).toBe('sleep');
  });
});
describe('saves', () => {
  it('come back the same, with everything new in them', () => { const p = fresh(); newWing(p, cells(p)[0]); dig(p, cells(p)[1], p.inmates.slice(0, 2)); ignite(p, cells(p)[1]); const s = Prison.load(p.save()).save(); expect(Prison.load(s).save()).toBe(s); const q = Prison.load(s); expect([q.wings.length, q.digs.length, q.fires.length]).toEqual([1, 1, 1]); });
  it('from before power and water still open, with enough of both', () => {
    const o = JSON.parse(base); for (const k of ['mains', 'load', 'food', 'goods', 'fuel', 'order', 'supplier', 'check', 'truck', 'engine', 'fires', 'digs', 'holes', 'loose', 'wings', 'calmFrom', 'black']) delete o[k];
    const big = ready(6, true); for (let k = 0; k < 45; k++) big.admit(k % 3); big.settle(); const b = JSON.parse(big.save()); for (const k of ['mains', 'cutTold']) delete b[k]; const q = Prison.load(b); expect(q.tally.cuts ?? 0).toBe(0); expect(q.rooms.some((r) => r.dark)).toBe(false);
    const p = Prison.load(o); expect(p.food).toBeGreaterThan(0); expect(peak(p).power).toBeLessThan(supply(p).line); wait(p, 288); expect(p.inmates.length).toBeGreaterThan(0);
  });
});
describe('stories and scenarios', () => {
  it('every story can be answered every way', () => {
    const p = fresh(); stock(p);
    for (const kind of Object.keys(TALES)) for (let k = 0; ; k++) {
      const a = { id: p.next++, kind, who: p.inmates[0].id, other: p.inmates[1].id, until: p.t + 99, name: 'Ash Pell' }; p.asks = [a]; p.money = 90000; const d = tell(p, a); expect(d.text.length, kind).toBeGreaterThan(20); expect(d.text + d.title, kind).not.toMatch(/undefined|NaN/);
      expect(d.choices.at(-1)!.cost, `${kind}: the last choice happens by itself, so it must be free`).toBe(0); if (k >= d.choices.length) break; answer(p, a.id, k); if (p.inmates.length < 4) for (let n = 0; n < 6; n++) p.admit(n % 3);
    }
  }, 30000);
  it('every scenario opens unfinished and runs for a day', () => { for (const s of SCENARIOS) { const p = s.setup(); expect(s.won(p), s.id).toBe(false); expect(s.progress(p), s.id).not.toMatch(/undefined|NaN/); wait(p, 60); expect(Number.isFinite(p.money), s.id).toBe(true); } }, 30000);
});
