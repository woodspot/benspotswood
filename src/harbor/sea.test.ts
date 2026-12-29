// Harbor Patrol, sailed by somebody who knows what they are doing.
import { appendFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DOCKS, SEAS, afloat, clear, route } from './bay';
import { BIGS, type BigKind } from './events';
import { Game, newCareer } from './game';
import { HULLS, aim, sail, type Body, type HullId } from './hull';
import { Rescue } from './rescue';
import type { SeaJob } from './sea';
import { swell } from './swell';
import type { Inputs } from './traffic';

const note = (t: string) => { if (process.env.OUT) appendFileSync(process.env.OUT, `${t}\n`); };
const make = (seed: number, wish = 'none', day = 2) => { const c = newCareer(seed); c.sea = { merit: 0, rank: 0, day, owed: 0, perks: [], stats: { saved: 0, caught: 0, fires: 0, towed: 0, checked: 0 } }; const g = new Game(c, seed % 3, undefined, 'sea', null, '', wish); return { g, S: g.sea! }; };
/** One moment at the wheel. */
const skipper = (g: Game): Inputs => {
  const S = g.sea!, m = g.tr.me, i: Inputs = { steer: 0, gas: 0, hand: false, mx: 0, mz: 0, run: false, lift: 0 }, go = (x: number, z: number, want: number, stop: boolean) => { const w = route(m.x, m.z, x, z), p = w[0] ?? { x, z }, a = aim(m, S.hull, p.x, p.z, want, stop && w.length < 2); i.steer = a.steer; i.gas = a.gas; };
  if (g.talk) { expect(g.talk.text).not.toMatch(/undefined|NaN|null/); const n = g.talk.opts.findIndex((o) => o.kind === 'good'); g.choose(Math.max(0, n)); return i; } if (S.task) { const q = Rescue.mark(S.task); if (S.task.t > 0.3 && q > S.task.lo && q < S.task.hi) S.tap(); i.gas = -Math.sign(m.v) * Math.min(1, Math.abs(m.v)); return i; }
  const p = g.prompt(); if (p && !p.off && p.label !== 'Water off') { p.go(); return i; } if (p?.off) { i.gas = m.v > 0 ? -1 : 1; return i; }
  const towed = S.jobs.find((j) => j.on); if (S.aboard.length || towed) { const d = DOCKS.reduce((a, b) => (S.far(b) < S.far(a) ? b : a)); go(d.x, d.z, towed ? 8 : 99, true); return i; }
  const j = S.job ?? S.jobs[0]; if (!j) return i; if (j.kind === 'run' && !j.stopped && j.state === 'there') { const b = j.boat!; go(b.x, b.z, 99, false); if (S.far(b) < 14) i.gas = Math.min(i.gas, 0.3); return i; }
  if (j.kind === 'burn' && j.state === 'there') { const d = S.far(j); if (d > 32) go(j.x, j.z, 12, false); else { const a = aim(m, S.hull, j.x, j.z, 3); i.steer = a.steer; i.gas = d < 24 ? -0.6 : -m.v * 0.4; } return i; } if (j.kind === 'save' && j.state === 'there') { const s = j.folk.filter((q) => !q.aboard).sort((a, b) => S.far(a) - S.far(b))[0]; go(s.x, s.z, 14, true); return i; } go(j.x, j.z, 99, true); return i;
};
const run = (g: Game, secs: number, until: () => boolean) => { let t = 0; for (; t < secs * 30 && !until(); t++) { g.tick(1 / 30, skipper(g)); g.fx.length = 0; expect(Number.isFinite(g.tr.me.x + g.tr.me.z + g.tr.me.h)).toBe(true); } return t / 30; };

describe('the water', () => {
  it('is deep where it should be', () => { expect(afloat(598, 716)).toBe(true); expect(afloat(578, 700)).toBe(false); expect(afloat(300, 500)).toBe(false); expect(afloat(470, 666)).toBe(false); expect(afloat(-1900, 2500)).toBe(false); for (const d of DOCKS) expect(afloat(d.x, d.z), d.name).toBe(true); });
  it('has a way from every dock to anywhere', () => { for (const a of DOCKS) for (const b of [...DOCKS, { x: 0, z: 1900 }, { x: -2600, z: 1700 }, { x: 3300, z: 2500 }, { x: 600, z: 3000 }, { x: 2300, z: 1000 }]) { let p = { x: a.x, z: a.z }; const w = route(a.x, a.z, b.x, b.z); expect(w.length).toBeGreaterThan(0); for (const q of w.slice(0, -1)) { expect(clear(p.x, p.z, q.x, q.z, 0), `${a.name} ${b.x},${b.z}`).toBe(true); p = q; } } });
  it('has waves that stay small in the harbor', () => { let bay = 0, sea = 0; for (let k = 0; k < 900; k++) { bay = Math.max(bay, Math.abs(swell(k * 7, 720, k, 1))); sea = Math.max(sea, Math.abs(swell(k * 7, 2400, k, 1))); } expect(bay).toBeLessThan(0.5); expect(sea).toBeGreaterThan(0.7); expect(sea).toBeLessThan(1); });
});
describe('boats', () => {
  it('reach their speed, turn, and stop by themselves', () => { for (const id of Object.keys(HULLS) as HullId[]) { const H = HULLS[id], o: Body = { x: 400, z: 2300, h: 0, v: 0, vx: 0, vz: 0, steer: 0 }; for (let k = 0; k < 60 * 14; k++) { sail(o, H, 1 / 60, 0, 1); if (k % 60 === 0) o.x = 400, o.z = 2300; } expect(o.v / H.top, id).toBeGreaterThan(0.72); expect(o.v).toBeLessThan(H.top + 0.1); const h = o.h; for (let k = 0; k < 60; k++) sail(o, H, 1 / 60, 1, 1); expect(h - o.h, id).toBeGreaterThan(0.1); for (let k = 0; k < 60 * 25; k++) sail(o, H, 1 / 60, 0, 0); expect(Math.abs(o.v), id).toBeLessThan(0.3); } });
  it('never end up on land', () => { for (let s = 0; s < 40; s++) { const o: Body = { x: 598, z: 716, h: s * 0.16, v: 0, vx: 0, vz: 0, steer: 0 }; for (let k = 0; k < 60 * 25; k++) { sail(o, HULLS.patrol, 1 / 60, Math.sin(k * 0.004 + s) * 0.5, 1); if (k % 20 === 0) expect(afloat(o.x, o.z), `${s} ${o.x | 0},${o.z | 0}`).toBe(true); } } });
  it('find their own way when asked', () => { const { g, S } = make(4); g.sh.mins = 0; for (const d of [DOCKS[2], DOCKS[1], { name: 'sea', x: 600, z: 1900 }]) { S.jobs.length = 0; expect(g.drive(d.x, d.z, d.name)).toBe(true); let t = 0; for (; t < 60 * 260 && g.auto.on; t++) { const w = g.steer(0, 0, 1 / 60), i: Inputs = { steer: w?.steer ?? 0, gas: w?.gas ?? 0, hand: false, mx: 0, mz: 0, run: false, lift: 0 }; g.sh.mins = 0; S.jobs.length = 0; g.tick(1 / 60, i); } note(`auto to ${d.name}: ${Math.round(t / 60)} s, ends ${Math.round(S.far(d))} m away, ${g.auto.end}, hurt ${g.tr.me.hurt.toFixed(2)}`); expect(S.far(d), d.name).toBeLessThan(30); expect(g.tr.me.hurt).toBeLessThan(0.25); } });
});
describe('the work', () => {
  for (const kind of ['run', 'save', 'burn', 'drift', 'check'] as SeaJob[]) it(`${kind} can be done`, () => { let won = 0; const secs: number[] = []; for (let s = 1; s <= 8; s++) { const { g, S } = make(s * 7); if (s % 2 && kind === 'burn') S.swap(); g.tick(0.1, skipper(g)); S.jobs.length = 0; g.sh.mins = -500; const j = S.make(kind)!; expect(j).toBeTruthy(); secs.push(Math.round(run(g, 300, () => (j.state === 'done' || j.state === 'lost') && !S.aboard.length && !g.talk))); if (j.state === 'done') won++; } note(`${kind}: ${won} of 8, seconds ${secs.join(' ')}`); expect(won).toBeGreaterThan(6); });
  it('lets a boat that is left alone get away', () => { const { g, S } = make(5); const j = S.make('run')!; j.state = 'there'; j.boat!.still = false; const i: Inputs = { steer: 0, gas: 0, hand: false, mx: 0, mz: 0, run: false, lift: 0 }; for (let k = 0; k < 30 * 80; k++) g.tick(1 / 30, i); expect(j.state).toBe('lost'); expect(g.sh.missed.length).toBeGreaterThan(0); });
  it('snaps a line that is pulled too hard', () => { const { g, S } = make(6); S.jobs.length = 0; g.sh.mins = -500; const j = S.make('drift', { x: 600, z: 1000 })!; j.state = 'there'; j.on = true; g.tr.me.x = 600; g.tr.me.z = 980; g.tr.me.h = Math.PI / 2; const i: Inputs = { steer: 0, gas: 1, hand: false, mx: 0, mz: 0, run: false, lift: 0 }; for (let k = 0; k < 30 * 30 && j.on; k++) g.tick(1 / 30, i); expect(j.on).toBe(false); });
  for (const kind of Object.keys(BIGS) as BigKind[]) it(`has its own part in a big night: ${kind}`, () => { const { g, S } = make(11, kind), B = g.big!; if (kind === 'tanker') S.swap(); const t = run(g, 900, () => B.over); note(`${kind}: ${Math.round(t)} s, ${B.head || 'no headline'}, merit ${g.sh.merit}`); expect(B.over).toBe(true); expect(B.head).toBe(BIGS[kind].head); });
  for (const s of [3, 8]) it(`fills a whole shift, ${s}`, () => { const { g, S } = make(s, '', 1); run(g, 1300, () => g.sh.over); const r = g.report(); note(`shift ${s}: merit ${g.sh.merit}, ${JSON.stringify(S.c.stats)}, missed ${g.sh.missed.length}, hurt ${g.tr.me.hurt.toFixed(2)}, ${r.lines.map((l) => l.text).join('; ').slice(0, 400)}`); expect(g.sh.over).toBe(true); expect(g.sh.merit).toBeGreaterThan(60); expect(r.rank.length).toBeGreaterThan(0); });
  it('stays inside its waters', () => { const { g } = make(9); const m = g.tr.me; m.x = SEAS.x1 - 90; m.z = 2400; m.h = Math.PI / 2; const i: Inputs = { steer: 0, gas: 1, hand: false, mx: 0, mz: 0, run: false, lift: 0 }; for (let k = 0; k < 30 * 20; k++) g.tick(1 / 30, i); expect(m.x).toBeLessThan(SEAS.x1 + 2); });
});
