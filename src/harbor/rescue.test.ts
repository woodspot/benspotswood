// Fire & Rescue, played through without a screen.
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { dice } from '../gfx/noise';
import { CURES, FIRE_RANKS, ILLS, KIT_PERKS, fireRank, newRescue, signs, type Tag } from './aid';
import { Blaze, front, houseFire } from './blaze';
import { City } from './city';
import { clamp } from './data';
import { Game, newCareer, type Career } from './game';
import { Rescue, lean, type Job, type JobKind } from './rescue';
import type { Inputs } from './traffic';

const still: Inputs = { steer: 0, gas: 0, hand: false, mx: 0, mz: 0, run: false, lift: 0 }, KINDS: JobKind[] = ['house', 'car', 'bin', 'brush', 'crash', 'medical', 'cat'];
const start = (seed: number, more: Partial<Career> = {}) => { const c = { ...newCareer(seed), ...more }, g = new Game(c, seed % 3, undefined, 'fire'); return { c, g, R: g.rescue! }; };
/** Put the vehicle on the street a little way before a call. */
const near = (g: Game, j: Job, back: number) => { const m = g.tr.me, at = g.city.curb(j.x, j.z), A = g.city.nodes[at.a], B = g.city.nodes[at.b], dx = Math.sign(B.x - A.x), dz = Math.sign(B.z - A.z), s = Math.max(12, at.s - back); m.x = A.x + dx * s - dz * 2; m.z = A.z + dz * s + dx * 2; m.h = Math.atan2(dx, dz); m.v = m.vx = m.vz = 0; };
/** Somebody who knows what they are doing: works a call from getting there to the end. */
const work = (g: Game, j: Job, secs: number, r: () => number): Record<string, number> => {
  const R = g.rescue!, log: Record<string, number> = {}, note = (k: string) => { log[k] = (log[k] ?? 0) + 1; }; let h = 0, p = 0, turned = 0; for (let n = 0; n < secs * 60 && (j.state === 'new' || j.state === 'there'); n++) {
    if (g.talk) { expect(g.talk.text).not.toMatch(/undefined|NaN|null/); expect(g.talk.opts.length).toBeGreaterThan(0); const t = g.talk, sick = j.folk.find((v) => v.who === t.who), pickOne = (re: RegExp) => t.opts.findIndex((o) => re.test(o.label)); let k = -1;
      if (/ tag$/.test(t.opts[0].label)) k = sick!.level; else if (t.title === 'Who goes first?') k = j.folk.reduce((b, v, q) => (v.level > j.folk[b].level ? q : b), 0); else if (t.title === 'Inside') { const q = t.facts?.[0].match(/knocked: (.*)$/); k = pickOne(/call out/); if (k < 0) k = q ? t.opts.findIndex((o) => o.label.toLowerCase() === q[1]) : 0; } else if (sick?.ill && !sick.treated) k = t.opts.findIndex((o) => o.label === CURES[sick.ill!.id][0]);
      note(`talk:${t.title === t.who?.name ? 'person' : t.title.replace(/found .*/, 'found')}`); g.choose(k < 0 ? Math.floor(r() * t.opts.length) : k); continue; }
    const i: Inputs = { ...still }; if (R.task) { const q = Rescue.mark(R.task); if (R.task.t > 0.3 && q > R.task.lo && q < R.task.hi && n % 12 === 0) R.tap(); } else if (R.ladder?.hold) { const l = R.ladder; i.px = Math.max(-1, Math.min(1, -l.ox * 1.4)); i.py = Math.max(-1, Math.min(1, -l.oy * 1.4)); }
    else if (R.aboard) { const at = g.city.place('hospital'); if (!g.tr.me.foot) near(g, { ...j, x: at.x, z: at.z }, 4); }
    else { const b = R.hose ? R.best(h, p, 7) : null; if (b) { h += clamp(b.dh, -0.02, 0.02); p += clamp(b.dp, -0.012, 0.012); i.aimH = h; i.aimP = p; i.spray = true; R.foam = b.c.oil; const m = g.tr.me, e = Math.hypot(b.c.x - m.fx, b.c.z - m.fz); if (e < 6) { i.mx = -Math.sin(h); i.mz = -Math.cos(h); } } else if (R.hose && R.fire) { i.aimH = h; const c = R.fire.blaze!.cells.find((q) => q.burn || q.trap > 0) ?? R.fire.blaze!.cells[0], m = g.tr.me; i.mx = c.x + c.nx * 9 - m.fx; i.mz = c.z + c.nz * 9 - m.fz; const l = Math.hypot(i.mx, i.mz) || 1; i.mx /= l; i.mz /= l; }
      const q = g.prompt(); if (q && !q.off && !g.tr.me.walkTo && n % 20 === 0 && (!R.fire?.blaze!.burning || !R.hose || /ladder|hydrant|search/.test(q.label))) { note(q.label.replace(/ (at|Help|free).*/, '').split(' ').slice(0, 2).join(' ')); q.go(); } else if (!q && g.tr.me.foot && !R.hose && !g.tr.me.walkTo && n % 60 === 0 && R.fire && !R.ladder) { if (++turned < 20) g.toCar(); } }
    g.tick(1 / 60, i);
  } return log;
};

describe('a fire', () => {
  const C = new City(), b = C.buildings.find((q) => q.look === 'brick' && !q.base && q.h > 12)!;
  it('grows if it is left alone, and climbs', () => { for (let s = 1; s < 9; s++) { const f = houseFire(b, dice(s), 0.2, false), n = f.burning; for (let k = 0; k < 60 * 60; k++) f.step(1 / 60); expect(f.burning).toBeGreaterThan(n + 1); expect(f.left).toBeLessThan(1); } });
  it('goes out with enough water, and burning oil only with foam', () => { const f = houseFire(b, dice(3), 0.2, false); for (const c of f.cells) c.oil = false; for (let k = 0; k < 60 * 120 && !f.out; k++) { f.step(1 / 60); const c = f.cells.filter((q) => q.burn || q.h > 0.3).sort((x, y) => x.h - y.h)[0]; if (c) f.douse(c, 1 / 60, false); } expect(f.out).toBe(true); expect(f.left).toBeGreaterThan(0.5);
    for (const foam of [false, true]) { const [o] = front(b).cells; o.burn = o.oil = true; o.h = 0.8; const g = new Blaze([o], 3, dice(1)); for (let k = 0; k < 60 * 9; k++) { g.step(1 / 60); g.douse(o, 1 / 60, foam); } expect(g.out).toBe(foam); expect(g.news.some((n) => n.what === 'flare')).toBe(!foam); } });
  it('bursts out of a starved room, unless the room is cooled first', () => { for (const cool of [false, true]) { const f = houseFire(b, dice(5), 0.2, true), c = f.cells.find((q) => q.trap > 0)!; expect(c).toBeTruthy(); f.seen = true; for (let k = 0; k < 60 * 40; k++) { f.step(1 / 60); if (cool && c.trap > 0) f.douse(c, 1 / 60, false); } expect(f.blown).toBe(cool ? 0 : 1); expect(f.news.some((n) => n.what === (cool ? 'safe' : 'burst'))).toBe(true); } });
});
describe('what the crews know', () => {
  it('can be told from the signs alone', () => { const r = dice(8), guess = (l: string[]): Tag => { if (/walks/.test(l[0])) return 0; const n = +l[1].match(/\d+/)![0]; return n > 30 || /4 seconds/.test(l[2]) || /Does not/.test(l[3]) ? 2 : 1; }; for (let k = 0; k < 400; k++) { const t = (k % 3) as Tag; expect(guess(signs(r, t))).toBe(t); } expect(ILLS.every((i) => CURES[i.id])).toBe(true); });
  it('ranks go up with merit', () => { FIRE_RANKS.forEach(([, m], k) => { expect(fireRank(m)).toBe(k); if (m) expect(fireRank(m - 1)).toBe(k - 1); }); });
});
describe('the ladder', () => {
  it('gets the basket to every cat, high or low, near or far', () => { let low = 0; for (let s = 1; s <= 12; s++) { const { g, R } = start(s * 5); R.take('engine'); for (let k = 0; k < 4; k++) { const j = R.make('cat'); if (!j) continue; for (const back of [0, 4, 9, 16]) { near(g, j, back); const b = R.base(), c = j.cat!, L = lean(b, g.tr.me.h, { ...c, up: 1 }), f = Math.cos(L.pitch) * L.len, x = b.x + Math.sin(L.h) * f, z = b.z + Math.cos(L.h) * f, y = 3.1 + Math.sin(L.pitch) * L.len; if (c.y < 2.9) low++; expect(Math.abs(y - c.y)).toBeLessThan(0.1); expect(Math.hypot(x - c.x, z - c.z)).toBeLessThan(0.75); } } } expect(low).toBeGreaterThan(3); });
});
describe('every kind of call', () => {
  for (const kind of KINDS) it(`${kind}: can be worked from start to finish`, { timeout: 30000 }, () => {
    const all: string[] = []; for (let s = 1; s <= 14; s++) { const { g, R, c } = start(s * 7); if (s > 7) { R.c.rank = 4; R.c.merit = 1500; } if (s % 4 === 0) R.c.perks.push(...(Object.keys(KIT_PERKS) as (keyof typeof KIT_PERKS)[])); const was = R.c.merit, j = R.make(kind); if (!j) { all.push(`${s} none`); continue; } R.jobs.push(j); R.next = 1e9; expect(`${j.title} ${j.radio}`).not.toMatch(/undefined|NaN/); R.take(j.rig); near(g, j, R.short(j.x, j.z)); const log = work(g, j, 400, dice(s)); all.push(`${s} ${j.state} left ${j.blaze?.left.toFixed(2)} t ${j.t | 0} merit ${R.c.merit - was} heat ${R.heat.toFixed(1)} tank ${R.water | 0}/${R.foams | 0} blown ${j.blaze?.blown} ${JSON.stringify(log)}${j.state === 'there' ? ` STUCK ${JSON.stringify(g.prompt())} hose ${R.hose} fire ${!!R.fire} foot ${g.tr.me.foot} by ${Math.hypot(g.tr.me.x - j.x, g.tr.me.z - j.z) | 0} me ${g.tr.far(j) | 0} burning ${j.blaze?.burning} spots ${j.blaze?.spots} trap ${j.blaze?.cells.map((q) => q.trap | 0)} ${j.folk.map((v) => `${v.at} ${v.y.toFixed(1)}`)} ladder ${!!R.ladder}` : ''}`); expect(g.c).toBe(c); expect(c.merit).toBe(0); }
    if (process.env.SHOW) writeFileSync(`${process.env.SHOW}/rt_${kind}.txt`, all.join('\n')); expect(all.filter((q) => !/ done /.test(q)), all.join('\n')).toEqual([]);
  });
});
describe('a shift with Engine Nine', () => {
  it('leaves an older police career alone, and is saved beside it', () => { const c = newCareer(9), before = JSON.stringify(c.cases); expect(c.rescue).toBeUndefined(); const g = new Game(c, 1, undefined, 'fire'); expect(JSON.stringify(c.cases)).toBe(before); g.award(40, 'x'); expect(c.merit).toBe(0); expect(c.rescue!.merit).toBe(40); const r = g.report(); expect(r.rank).toBe('Rookie'); expect(c.day).toBe(1); expect(c.rescue!.day).toBe(2); const back = JSON.parse(JSON.stringify(c)) as Career; expect(new Game(back, 0).rescue).toBeNull(); expect(new Game(back, 0, undefined, 'fire').rescue!.c.day).toBe(2); expect(newRescue().perks).toEqual([]); });
  it('starts in the road outside the firehouse, with calls coming in', () => { for (let s = 1; s < 6; s++) { const { g, R } = start(s), m = g.tr.me; expect(g.city.onRoad(m.x, m.z)).toBe(true); expect(g.tr.far(g.city.firehouse)).toBeLessThan(25); for (let n = 0; n < 60 * 40; n++) g.tick(1 / 60, still); expect(R.jobs.length).toBe(1); expect(g.marks().some((k) => k.kind === 'call')).toBe(true); expect(R.hint(true) + R.hint(false)).not.toMatch(/undefined/); } });
});

describe('nothing is hidden', () => {
  it('always brings the hose out with you', () => { const bad: string[] = []; for (let s = 1; s < 25; s++) { const { g, R } = start(s), j = R.make((['house', 'car', 'bin', 'brush'] as JobKind[])[s % 4]); if (!j) continue; R.jobs.push(j); R.next = 1e9; R.take(j.rig); near(g, j, R.short(j.x, j.z)); g.tick(1 / 60, { ...still }); g.toCar(); for (let k = 0; k < 90; k++) g.tick(1 / 60, { ...still }); if (!R.hose) bad.push(`${s} ${j.title}`); } expect(bad).toEqual([]); }, 30000);
  it('keeps every building off the road and the sidewalk', () => {
    const C = new City(), over: string[] = []; for (const b of C.buildings) for (const e of C.edges.values()) { const A = C.nodes[e.a], B = C.nodes[e.b], h = e.half + 3.6, x = e.x ? Math.min(b.x + b.w / 2, B.x) - Math.max(b.x - b.w / 2, A.x) : b.w / 2 + h - Math.abs(b.x - A.x), z = e.x ? b.d / 2 + h - Math.abs(b.z - A.z) : Math.min(b.z + b.d / 2, B.z) - Math.max(b.z - b.d / 2, A.z); if (x > 0.05 && z > 0.05) over.push(`${b.id} on ${e.name}`); } expect(over).toEqual([]);
  });
  it('never lights a fire inside a wall or where no road can see it', () => {
    const bad: string[] = []; let n = 0; for (let s = 1; s < 4; s++) { const { g, R } = start(s), C = g.city; for (let k = 0; k < 120; k++) { const j = R.make((['house', 'car', 'bin', 'brush'] as JobKind[])[k % 4]); if (!j?.blaze) continue; n++; for (const c of j.cars) c.doing = 'gone'; const seen = j.blaze.cells.some((c) => { const x = c.x + c.nx * 0.5, z = c.z + c.nz * 0.5; for (let a = 0; a < 48; a++) for (const d of [6, 10, 15, 21]) { const X = x + Math.sin(a * Math.PI / 24) * d, Z = z + Math.cos(a * Math.PI / 24) * d; if (C.onRoad(X, Z) && C.clear(X, Z, x, z) > 0.97) return true; } return false; }); if (!seen || j.blaze.cells.some((c) => C.buildings.some((b) => Math.abs(c.x + c.nx * 0.5 - b.x) < b.w / 2 && Math.abs(c.z + c.nz * 0.5 - b.z) < b.d / 2))) bad.push(j.title); } } expect(n).toBeGreaterThan(300); expect(bad).toEqual([]);
  }, 60000);
});
