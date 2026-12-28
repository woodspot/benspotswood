// Plays the tow truck and the news helicopter from start to finish, and spends some merit.
import { describe, expect, it } from 'vitest';
import { CARS } from './data';
import { Game, newCareer, type Career, type Talk } from './game';
import type { HaulKind, Haul } from './tow';
import type { Inputs } from './traffic';
import { BEATS, COATS, GOODS, type Beat } from './trades';
import { Rescue } from './rescue';
import { buy, owned, paint, purse } from './shop';

const still = (): Inputs => ({ steer: 0, gas: 0, hand: false, mx: 0, mz: 0, run: false, lift: 0 });
const start = (seed: number, job: 'tow' | 'news' | 'fire', more: Partial<Career> = {}) => { const c = { ...newCareer(seed), ...more } as Career; return new Game(c, seed % 3, undefined, job); };
const run = (g: Game, secs: number, i = still(), stop = () => false) => { for (let k = 0; k < secs * 30 && !stop(); k++) { const w = g.steer(i.steer, i.gas, 1 / 30); g.tick(1 / 30, w ? { ...i, ...w } : i); } };
/** Put the truck a little way off a job, facing it. */
const near = (g: Game, j: { x: number; z: number }) => { const t = g.tr, at = g.city.curb(j.x, j.z), A = g.city.nodes[at.a], B = g.city.nodes[at.b], dx = Math.sign(B.x - A.x), dz = Math.sign(B.z - A.z), s = Math.max(6, at.s - 16), m = t.me; m.x = A.x + dx * s - dz * 2; m.z = A.z + dz * s + dx * 2; m.h = Math.atan2(dx, dz); m.v = m.vx = m.vz = 0; };
const only = (g: Game, kind: HaulKind): Haul => { const T = g.tow!; T['next'] = 1e9; let j: Haul | null = null; for (let k = 0; k < 30 && !j; k++) j = T.make(kind); expect(j).toBeTruthy(); T.take(j!); near(g, j!); run(g, 0.5); return j!; };
const hook = (g: Game, slip = 0) => { const T = g.tow!; if (T.job!.kind === 'wreck') T.job!.met = true; if (T.prompt()?.label !== 'Hook it up') T.line(T.job!); expect(T.prompt()?.label).toBe('Hook it up'); T.prompt()!.go(); for (let k = 0; k < slip; k++) { run(g, 3, still(), () => { const p = Rescue.mark(T.task!); return T.task!.t > 0.3 && (p < T.task!.lo - 0.05 || p > T.task!.hi + 0.05); }); T.tap(); } for (let k = 0; k < 9 && T.task; k++) { run(g, 6, still(), () => !T.task || (T.task.t > 0.3 && Math.abs(Rescue.mark(T.task) - (T.task.lo + T.task.hi) / 2) < 0.05)); T.tap(); } };
const home = (g: Game, j: Haul) => { const y = g.tow!.yard(j); g.auto.to(y.x, y.z, y.name); run(g, 340, still(), () => !!g.talk || j.state !== 'on' || (g.tr.far(y) < 20 && Math.abs(g.tr.me.v) < 2)); };

describe('tow truck', () => {
  it('starts outside the garage with calls coming in, and a clean driveway stays a surprise', () => {
    for (let s = 1; s < 5; s++) { const g = start(s, 'tow'); expect(g.tr.me.ride?.type).toBe('tow'); expect(g.city.onRoad(g.tr.me.x, g.tr.me.z)).toBe(true); run(g, 20, still(), () => g.tow!.jobs.length > 0); expect(g.tow!.jobs.length).toBeGreaterThan(0); expect(g.c.merit).toBe(0); }
  });
  it('fetches each kind of car, by hand, and is paid for it', () => {
    let n = 0; for (const kind of ['wreck', 'park', 'repo'] as HaulKind[]) for (const s of [3, 8, 12]) {
      const g = start(s, 'tow'), T = g.tow!, j = only(g, kind); expect(j.state).toBe('there'); hook(g); expect(j.state).toBe('on'); expect(g.tr.cars.includes(j.c)).toBe(false); if (g.talk) { g.talk.opts[0].go(); g.talk = null; } const was = T.c.merit;
      home(g, j); const t = g.talk as Talk | null; if (t) { t.opts[1].go(); g.talk = null; home(g, j); } const y = T.yard(j); expect(g.tr.far(y), `${kind} ${s} ${j.state}`).toBeLessThan(24); expect(Math.hypot(j.c.x - g.tr.me.x, j.c.z - g.tr.me.z)).toBeLessThan(9.5); const p = T.prompt(); expect(p?.label).toBe('Drop it off'); p!.go(); expect(T.c.merit).toBeGreaterThan(was + 8); expect(j.state).toBe('done'); expect(g.tr.tow).toBeNull(); n++;
    } expect(n).toBe(9);
  }, 60000);
  it('swings the car along behind, never through the truck', () => {
    const g = start(5, 'tow'), j = only(g, 'wreck'); hook(g); run(g, 3); for (let k = 0; k < 900; k++) { g.tick(1 / 30, { ...still(), gas: k % 300 < 200 ? 0.7 : -0.6, steer: Math.sin(k / 60) }); const d = Math.hypot(j.c.x - g.tr.me.x, j.c.z - g.tr.me.z), L = CARS[j.c.ride.type].len; expect(d).toBeGreaterThan(3); expect(d).toBeLessThan(3.95 + L * 0.62); expect(Number.isFinite(j.c.h)).toBe(true); }
  });
  it('lets a good reason go, and takes the trust that comes with it', () => {
    let seen = 0; for (let s = 1; s < 12; s++) { const g = start(s, 'tow'), j = only(g, 'park'), was = g.c.trust.reduce((a, b) => a + b); hook(g); expect(g.talk?.opts.length).toBe(2); g.talk!.opts[1].go(); g.talk = null; expect(g.tr.tow).toBeNull(); expect(g.tr.cars.some((c) => c.who.id === j.who.id)).toBe(true); if (j.fair) { seen++; expect(g.c.trust.reduce((a, b) => a + b)).toBeGreaterThan(was); } run(g, 5); } expect(seen).toBeGreaterThan(0);
  });
  it('wakes the owner when it is loud, and they come running, then driving', () => {
    let foot = 0, drove = 0; for (let s = 1; s < 9; s++) {
      const g = start(s, 'tow'), T = g.tow!, j = only(g, 'repo'); hook(g); expect(j.state).toBe('on'); T.wake(j, 300); expect(j.awake).toBe(1); run(g, 20, still(), () => !!g.talk); if (g.talk) { foot++; expect(g.talk.who).toBe(j.who); g.talk = null; }
      const h = start(s + 20, 'tow'), U = h.tow!, q = only(h, 'repo'); hook(h); U.wake(q, 300); U['follow'](q); expect(U.hunter).toBeTruthy(); const y = U.yard(q); h.auto.to(y.x, y.z, y.name); run(h, 150, still(), () => !U.hunter || !!h.talk || q.state !== 'on'); if (!U.hunter) drove++;
    } expect(foot).toBeGreaterThan(5); expect(drove).toBeGreaterThan(5);
  }, 60000);
  it('loses the car when it stands still with the owner behind it', () => {
    const g = start(7, 'tow'), T = g.tow!, j = only(g, 'repo'); hook(g); T.wake(j, 300); T['follow'](j); run(g, 70, still(), () => j.state !== 'on'); expect(j.state).toBe('lost'); expect(g.tr.tow).toBeNull(); expect(T.hunter).toBeNull(); run(g, 5);
  });
  it('plays a whole shift by itself without breaking', () => { const g = start(9, 'tow'); run(g, 760, still(), () => g.sh.over); expect(g.sh.over).toBe(true); const r = g.report(); expect(r.rank).toBe('Trainee'); expect(g.c.tow!.day).toBe(2); expect(g.c.day).toBe(1); }, 60000);
});

describe('news helicopter', () => {
  it('starts in the air, and hears about a story', () => { const g = start(2, 'news'); expect(g.tr.me.air).toBe(true); run(g, 30, still(), () => g.news!.jobs.length > 0); expect(g.news!.jobs.length).toBe(1); expect(g.way).toBeTruthy(); });
  it('films every kind of story all the way round, and puts it on the air', () => {
    for (const beat of Object.keys(BEATS) as Beat[]) for (const s of [4, 11]) {
      const g = start(s, 'news'), N = g.news!; run(g, 5); N.jobs = []; N['next'] = 1e9; let q = N.make(beat); for (let k = 0; k < 12 && !q; k++) q = N.make(beat); expect(q, beat).toBeTruthy(); N.take(q!); g.drive(q!.x, q!.z, q!.title); run(g, 60, still(), () => N.story === q && Math.hypot(N.at(q!).x - g.heli.x, N.at(q!).z - g.heli.z) < 90); if (g.auto.on) g.auto.stop(); expect(N.story === q, `${beat} ${s} far ${Math.round(Math.hypot(N.at(q!).x - g.heli.x, N.at(q!).z - g.heli.z))} auto ${g.auto.on} ${g.heli.mode}`).toBe(true); q!.left = Math.max(q!.left, 60); N.roll(); expect(N.rolling).toBe(true);
      for (let k = 0; k < 75 && q!.film < 80 && !q!.done; k++) run(g, 1, { ...still(), steer: 1, gas: 0.12, lift: N.note.includes('Go up') ? 1 : N.note.includes('Go down') ? -1 : 0 }, () => q!.done); expect(q!.film, `${beat} ${s} ${N.note}`).toBeGreaterThan(55); if (!q!.done) { const p = N.prompt(); expect(p?.label).toBe('Send it live'); p!.go(); } expect(N.c.merit).toBeGreaterThan(10); expect(g.talk?.opts.length).toBe(3); const more = g.talk!.opts[2].go(); g.talk = null; if (more) { const open = g.c.cases.length; more.opts[0].go(); expect(g.c.cases.length).toBe(open + 1); expect(g.c.cases.at(-1)!.kind).toBeTruthy(); } run(g, 4);
    }
  }, 90000);
  it('lands, takes off again, and gets a spare after a crash', () => { const g = start(3, 'news'); run(g, 5); g.heli.x = 470; g.heli.z = 300; g.land(); run(g, 40, still(), () => !g.tr.me.air); if (!g.tr.me.air) { g.news!.prompt()!.go(); run(g, 20, still(), () => g.tr.me.air); expect(g.tr.me.air).toBe(true); } g.heli.mode = 'crash'; run(g, 30, still(), () => !g.tr.me.air); run(g, 1); const p = g.news!.prompt(); expect(p?.label).toBe('Call for the spare helicopter'); p!.go(); expect(g.heli.mode).toBe('mine'); expect(g.tr.me.air).toBe(true); });
  it('misses what it does not film, and finishes a shift', () => { const g = start(6, 'news'); run(g, 760, still(), () => { if (g.talk) { g.talk.opts[0].go(); g.talk = null; } return g.sh.over; }); expect(g.sh.over).toBe(true); expect(g.sh.missed.length).toBeGreaterThan(1); expect(g.report().perk).toBe(false); }, 60000);
});

describe('merit', () => {
  it('spends merit from every job without touching a rank, and paints what it owns', () => {
    const c = newCareer(1); c.merit = 200; c.tow = { merit: 300, rank: 1, day: 3, owed: 0, perks: [], stats: { wrecks: 1, parked: 0, repos: 0, quiet: 0 } }; expect(purse(c)).toBe(500); expect(buy(c, 'goat')).toBe(false); expect(paint(c, 'tow', 'pink')).toBe(false); expect(buy(c, 'pink')).toBe(true); expect(buy(c, 'pink')).toBe(false); expect(purse(c)).toBe(500 - COATS.pink[2]); expect(c.merit).toBe(200); expect(paint(c, 'tow', 'pink')).toBe(true); expect(c.coats!.tow).toBe('pink'); expect(paint(c, 'tow', '')).toBe(true); expect(c.coats!.tow).toBeUndefined(); expect(buy(c, 'nope')).toBe(false);
    c.merit = 9000; for (const k in GOODS) expect(buy(c, k)).toBe(true); expect(owned(c, 'goat')).toBe(true); expect(JSON.parse(JSON.stringify(c)).owns.length).toBe(Object.keys(GOODS).length + 1);
  });
  it('brings the station dog and the crew along', () => { const g = start(4, 'fire', { owns: ['cinder', 'moses', 'bunks', 'coffee'] }); expect(g.dog?.name).toBe('Cinder'); expect(g.ease).toBeLessThan(1); expect(g.tr.lungs).toBeGreaterThan(1); run(g, 20); const t = start(4, 'tow', { owns: ['nut', 'dale'] }); expect(t.dog?.name).toBe('Lug Nut'); t.tr.out(); t.dog!.heel(); run(t, 6); });
  it('turns arson into a police case that is still open on the next police shift', () => {
    const c = newCareer(5); c.day = 9; const g = new Game(c, 1, undefined, 'fire'), n = c.cases.length, place = g.city.places.findIndex((p, k) => k && p.kind === 'shop'), t = g.rescue!['ashes']({ place, x: 0, z: 0 }); t.opts[0].go(); expect(c.cases.length).toBe(n + 1); const q = c.cases.at(-1)!; expect(q.place).toBe(place); expect(q.day).toBe(9); const next = new Game(c, 1); expect(next.c.cases.some((o) => o.id === q.id && o.state === 'open')).toBe(true);
  });
});
