import { describe, expect, it } from 'vitest';
import { dice } from '../gfx/noise';
import { Bot } from './bot';
import { makeCall, arrive, seek, type CallKind } from './calls';
import { solve } from './cases';
import { City } from './city';
import { PLACES, RANKS } from './data';
import { hear } from './ears';
import { people } from './folk';
import { Game, newCareer, rankOf, type Talk } from './game';
import { Pilot, type Help } from './pilot';
import { Stop } from './stop';
import type { Inputs } from './traffic';
import { LAMP } from './words';

const still: Inputs = { steer: 0, gas: 0, hand: false, mx: 0, mz: 0, run: false, lift: 0 }, run = (g: Game, s: number) => { for (let k = 0; k < s * 60 && !g.talk; k++) g.tick(1 / 60, still); };
/** Take every road through a conversation, and make sure each one ends. */
const talkOut = (g: Game, r: () => number) => { let n = 0; while (g.talk && n++ < 80) { const o = g.talk.opts.map((q, k) => [q, k] as const).filter(([q]) => !q.off); expect(o.length).toBeGreaterThan(0); expect(g.talk.text.length).toBeGreaterThan(3); expect(g.talk.text).not.toMatch(/undefined|NaN|\{\w\}/); g.choose(o[Math.floor(r() * o.length)][1]); } expect(g.talk).toBeNull(); };

describe('the city', () => {
  const c = new City(); it('has a spot for every named place, and every street leads somewhere', () => { expect(c.places.length).toBe(PLACES.length); expect(c.nodes.every((n) => n.to.length > 1)).toBe(true); for (const n of c.nodes) expect(c.route(0, n.id).at(-1)).toBe(n.id); });
  it('makes the same people from the same seed', () => { const a = people(c, 9), b = people(c, 9), d = people(c, 10); expect(JSON.stringify(a)).toBe(JSON.stringify(b)); expect(JSON.stringify(a)).not.toBe(JSON.stringify(d)); expect(new Set(a.map((p) => p.car.plate)).size).toBe(a.length); expect(a.some((p) => p.load)).toBe(true); });
});
describe('cases', () => {
  it('can always be solved from what is found at the scene and one honest question', () => {
    for (let s = 1; s < 40; s++) { const g = new Game(newCareer(s), s % 3); for (const c of g.c.cases) { expect(c.suspects.some((q) => q.id === c.culprit)).toBe(true); expect(c.suspects.find((q) => q.id === c.culprit)!.truth).toBe(false); for (const k of c.clues) k.found = true; for (const q of c.suspects) { q.asked = true; q.print = q.id === c.culprit ? 'match' : 'none'; } expect(solve(c, g.folk, g.city)).toEqual([c.culprit]); } }
  });
  it('closes on the right arrest, and lets the culprit carry on after a wrong one', () => {
    for (const right of [true, false]) { const c = newCareer(7), g = new Game(c, 0), q = c.cases[0], merit = c.merit = 500; q.state = 'court'; q.named = right ? q.culprit : q.suspects.find((s) => s.id !== q.culprit)!.id; const r = g.report(); expect(r.court.length).toBe(1); expect(q.state).toBe(right ? 'solved' : 'wrong'); expect(c.merit > merit).toBe(right); if (!right) { expect(c.slipped).toBe(q.culprit); new Game(c, 0); expect(c.cases.some((x) => x !== q && x.culprit === q.culprit)).toBe(true); } }
  });
});
describe('stops', () => {
  it('end properly whatever you say', () => { for (let s = 1; s < 60; s++) { const r = dice(s), g = new Game(newCareer(s), s % 3), p = g.folk[Math.floor(r() * 150)], c = g.bring(p, g.spot(20, 80), { drunk: s % 5 === 0, urgent: s % 7 === 0, stolen: s % 11 === 0, load: s % 3 ? '' : 'gnome' }); g.stop = new Stop(g, c); g.stop.bolt = s % 13 ? '' : 'talk'; c.doing = 'halt'; g.talk = g.stop.open(); talkOut(g, r); expect(g.stop).toBeNull(); } });
  it('only pay for offenses that were seen', () => { const g = new Game(newCareer(3), 0), p = g.folk.find((q) => !q.load && !q.wanted && !q.license && q.car.reg && !q.car.light)!, c = g.bring(p, g.spot(20, 80), { drunk: false, load: '' }); g.c.merit = 100; g.stop = new Stop(g, c); g.stop.ticks.add('red'); g.stop.finish('ticket'); expect(g.c.merit).toBeLessThan(100); const d = g.bring(p, g.spot(20, 80), { drunk: false, load: '' }), m = g.c.merit; d.seen.red = 1; g.stop = new Stop(g, d); g.stop.ticks.add('red'); g.stop.finish('ticket'); expect(g.c.merit).toBeGreaterThan(m); });
  it('need grounds for an arrest', () => { const g = new Game(newCareer(3), 0), c = g.bring(g.folk[4], g.spot(20, 80), { drunk: false, load: '' }); g.c.merit = 100; g.stop = new Stop(g, c); g.stop.finish('arrest'); expect(g.c.merit).toBeLessThan(100); expect(g.folk[4].jailed).toBe(0); });
});
describe('calls', () => {
  it('of every kind can be reached and talked through', () => { for (const kind of ['fight', 'crash', 'missing', 'prowler', 'getaway', 'goat', 'van', 'noise'] as CallKind[]) for (let s = 1; s < 5; s++) { const r = dice(s * 77), g = new Game(newCareer(s), s % 3), k = makeCall(g, kind)!; expect(k.radio).not.toMatch(/undefined/); g.calls.push(k); g.tr.me.x = k.x; g.tr.me.z = k.z; arrive(g, k); expect(k.state).toBe('there'); for (let n = 0; n < 12 && k.state === 'there' && k.speak; n++) for (let who = 0; who < 3; who++) { const w = g.tr.walkers.find((q) => q.tag === `call:${k.id}:${who}`); if (!w || (k.state as string) !== 'there') continue; g.talk = k.speak(who, w); talkOut(g, r); } for (const i of g.items.filter((q) => q.tag === `call:${k.id}`)) { g.talk = i.look(); talkOut(g, r); } } });
  it('turn into a case when nobody comes to a break-in', () => { const g = new Game(newCareer(4), 2), k = makeCall(g, 'prowler')!, n = g.c.cases.length; k.until = g.sh.mins + 1; g.calls.push(k); run(g, 4); expect(k.state).toBe('failed'); expect(g.c.cases.length).toBe(n + 1); expect(g.c.cases.at(-1)!.culprit).toBe(k.who[0].id); });
});
describe('the Lamplighter', () => {
  it('leaves clues that point to one person, and can be caught', () => {
    for (let s = 1; s < 60; s++) { const l = newCareer(s).lamp, fit = LAMP.people.map((_, n) => n).filter((n) => l.order.every((k) => l.traits[n][k] === l.traits[l.who][k])); expect(fit).toEqual([l.who]); }
    const c = newCareer(5), g = new Game(c, 2), l = c.lamp; l.strikes = 3; for (const k of l.order.slice(0, 3)) l.found.push({ key: k, value: l.traits[l.who][k] }); const at = g.city.places.find((p) => p.kind === LAMP.people[l.who].place)!; g.tr.me.x = at.x; g.tr.me.z = at.z; g.tr.out(); run(g, 1); const w = g.tr.walkers.find((q) => q.tag === `lamp:${l.who}`)!; expect(w).toBeDefined(); const t: Talk = (g as unknown as { speak(w: unknown): Talk }).speak(w); g.talk = t; g.choose(0); expect(g.chase?.car?.tag).toBe('lampman'); g.chase!.car!.doing = 'halt'; g.talk = (g as unknown as { takeDriver(c: unknown): Talk }).takeDriver(g.chase!.car!); g.choose(0); expect(l.done).toBe(true); expect(g.talk!.title).toBe('The Lamplighter');
  });
});
describe('a career', () => {
  it('survives being saved, down to what each person has done', () => { const c = newCareer(21), g = new Game(c, 1); g.folk[3].notes.push('Day 1: warned'); g.folk[3].stops = 2; g.jail(g.folk[8], 5); g.pack(); const back = JSON.parse(JSON.stringify(c)), h = new Game(back, 1); expect(h.folk[3].notes).toEqual(['Day 1: warned']); expect(h.folk[3].stops).toBe(2); expect(h.folk[8].jailed).toBe(6); expect(rankOf(RANKS[3][1])).toBe(3); });
  it('runs whole shifts without a hitch', () => {
    for (const s of [2, 5]) { const c = newCareer(s), g = new Game(c, s % 3), b = new Bot(g, 1, dice(s)); let n = 0; while (!g.sh.over && n++ < 60 * 1100) { g.tick(1 / 60, b.step(1 / 60)); g.fx.length = 0; if (n % 900 === 0) { const m = g.tr.me; expect(Number.isFinite(m.x + m.z + m.h + m.v)).toBe(true); expect(g.tr.cars.length).toBeLessThan(60); expect(g.tr.cars.every((q) => Number.isFinite(q.x + q.z))).toBe(true); } } expect(g.sh.over).toBe(true); g.report(); expect(c.day).toBe(2); expect(c.stats.stops).toBeGreaterThan(0); }
  }, 60000);
});
describe('the newer districts', () => {
  const c = new City(); it('are joined to the rest, with nobody from an older career moved', () => { for (const n of [PLACES.findIndex((p) => p[0] === 'Skerry Field'), PLACES.length - 1]) { const p = c.places[n], q = c.curb(p.x, p.z); expect(c.route(0, q.a).length).toBeGreaterThan(3); } const f = people(c, 9); expect(f.length).toBe(210); expect(f.slice(0, 150).every((p) => p.home.x < 776 && p.home.z > -6)).toBe(true); expect(f.slice(150).some((p) => p.home.x > 848 || p.home.z < -6)).toBe(true); });
  it('give an older save its missing districts', () => { const k = newCareer(4); k.trust = [50, 60, 50, 50, 50, 20]; new Game(k, 0); expect(k.trust).toEqual([50, 60, 50, 50, 50, 20, 50, 50, 50]); });
});
describe('driving help and sirens', () => {
  /** Put the patrol car on a wide street with empty roads, and give a way to place others on it. */
  const wide = (seed: number) => { const g = new Game(newCareer(seed), 1), t = g.tr, m = t.me, N = t.city.nodes, e = [...t.city.edges.values()].find((q) => q.wide && q.len > 90 && N[q.b].signal)!, A = N[e.a], B = N[e.b], dx = Math.sign(B.x - A.x), dz = Math.sign(B.z - A.z); t.cars.length = 0; t.walkers.length = 0; m.x = A.x + dx * 14 - dz * 2.2; m.z = A.z + dz * 14 + dx * 2.2; m.h = Math.atan2(dx, dz); const put = (a: number, b: number, s: number, lane: number) => { const c = t.add(g.folk[t.cars.length], g.folk[t.cars.length].car, a, b, s, b); c.lane = lane; c.keep = true; return c; }; return { g, t, m, e, put, across: (o: { x: number; z: number }) => dx ? (o.z - A.z) * dx : -(o.x - A.x) * dz }; };
  it('steers round a stopped car, and "lane" lets go instead of pushing you into it', () => { const go = (how: Help) => { const { t, m, e, put, across } = wide(3), c = put(e.a, e.b, 45, 2.1), p = new Pilot(), i = { ...still, gas: 0.7 }; c.doing = 'halt'; c.v = 0; let hit = 0, off = 0; for (let n = 0; n < 60 * 7; n++) { const h = p.help(t, how, 0, m.v > 14 ? 0 : 0.7); i.steer = h.steer; i.gas = h.gas; t.step(1 / 60, i); hit += t.bangs.filter((b) => b.what === 'car').length; t.bangs.length = 0; if (t.far(c) < 6) off = Math.max(off, Math.abs(across(m) - across(c))); } return { hit, off }; }; const a = go('2'); expect(a.hit).toBe(0); expect(a.off).toBeGreaterThan(1.9); expect(new Pilot().help(wide(3).t, '0', 0, 1).steer).toBe(0); });
  it('pulls everybody over for the siren, and holds cross traffic at the line', () => {
    const { t, m, e, put, across } = wide(4), ahead = put(e.a, e.b, 45, 2.1), facing = put(e.b, e.a, 30, 2.1), N = t.city.nodes[e.b], side = N.to.find((n) => (t.city.nodes[n].x === N.x) !== (t.city.nodes[e.a].x === N.x))!, cross = put(side, e.b, 10, 2.1), start = cross.b, x = m.x, z = m.z, hold = (v: number) => { m.x = x; m.z = z; m.v = v; m.vx = Math.sin(m.h) * v; m.vz = Math.cos(m.h) * v; t.step(1 / 60, still); }; m.lights = m.siren = true;
    for (let n = 0; n < 60 * 9; n++) hold(20); expect(ahead.v).toBeLessThan(0.3); expect(across(ahead)).toBeGreaterThan(5.5); expect(facing.v).toBeLessThan(0.3); expect(across(facing)).toBeLessThan(-5.5); expect(cross.turn).toBe(0); expect(cross.b).toBe(start); expect(cross.v).toBeLessThan(0.5);
    m.lights = m.siren = false; for (let n = 0; n < 60 * 25; n++) hold(0); expect(ahead.b === e.b && ahead.s < 50).toBe(false);
  });
  it('writes the ticket for the street where the speeding happened', () => { const { g, t, e, put } = wide(5), slow = [...t.city.edges.values()].find((q) => q.limit === 30)!, c = put(e.a, e.b, 40, 2.1); c.seen.speed = 17.9; c.zone = slow.limit; const s = new Stop(g, c); s.note(); expect(s.seen.speed).toBe('40 mph in a 30 zone'); });
});

describe('being driven, finding people, and the helicopter', () => {
  const drive = (g: Game, secs: number, done: () => boolean) => { const i = { ...still }; let n = 0; for (; n < secs * 60 && !done(); n++) { const w = g.steer(0, 0, 1 / 60); i.steer = w?.steer ?? 0; i.gas = w?.gas ?? 0; i.hand = !!w?.hand; g.tick(1 / 60, i); if (g.talk) g.close(); } return n / 60; };
  it('drives to a place by itself, and gives the wheel back when asked', () => { for (const seed of [1, 5, 9]) { const g = new Game(newCareer(seed), 1), m = g.tr.me, p = g.city.places.filter((q) => g.tr.far(q) > 150 && g.tr.far(q) < 400)[seed]; expect(g.drive(p.x, p.z, p.name)).toBe(true); drive(g, 200, () => !g.auto.on); expect(g.auto.end).toBe('there'); expect(Math.hypot(p.x - m.x, p.z - m.z)).toBeLessThan(34); g.drive(g.city.places[0].x, g.city.places[0].z, 'x'); for (let n = 0; n < 100; n++) g.steer(0.9, 0, 1 / 60); expect(g.auto.end).toBe('you'); } }, 30000);
  it('pulls in behind a car that has been told to stop', () => { const g = new Game(newCareer(4), 1), t = g.tr, m = t.me, N = t.city.nodes, e = [...t.city.edges.values()].find((q) => q.wide && q.len > 110)!, A = N[e.a], dx = Math.sign(N[e.b].x - A.x), dz = Math.sign(N[e.b].z - A.z); t.cars.length = 0; m.x = A.x + dx * 16 - dz * 2.2; m.z = A.z + dz * 16 + dx * 2.2; m.h = Math.atan2(dx, dz); const p = g.folk.find((q) => !q.load && !q.wanted && !q.drinks && !q.license)!, c = g.bring(p, { a: e.a, b: e.b, s: 26 }, { drunk: false, load: '' }); c.tag = 'x'; g.park = true; g.tick(1 / 60, still); expect(g.pull()).toBe(true); drive(g, 60, () => !g.auto.on); expect(g.auto.end).toBe('there'); expect(c.doing).toBe('halt'); expect(t.far(c)).toBeLessThan(14); });
  it('leads to the missing person, with the dog or without', () => { for (const dog of [true, false]) { const c = newCareer(12); if (dog) c.dog = { kind: 0, bond: 0 }; const g = new Game(c, 1), t = g.tr, m = t.me, k = makeCall(g, 'missing')!; g.calls.push(k); m.foot = true; m.fx = k.x + 1; m.fz = k.z + 1; arrive(g, k); k.speak!(0, t.walkers[0]); expect(Math.hypot(k.mx! - k.lost!.x, k.mz! - k.lost!.z)).toBeLessThan(k.mr!); expect(k.found).toBeFalsy();
    if (dog) { m.fx += 22; m.fz += 3; g.tick(1 / 60, still); seek(g, k); g.dog!.heel(); expect(g.prompt()!.label).toContain('to look'); g.prompt()!.go(); expect(g.dog!.mode).toBe('trail'); for (let n = 0; n < 60 * 150 && !k.found; n++) { m.fx = g.dog!.x; m.fz = g.dog!.z - 2; g.tick(1 / 60, still); } } else { m.fx = k.lost!.x + 15; m.fz = k.lost!.z; g.tick(1 / 60, still); }
    expect(k.found).toBe(true); expect(g.marks().find((q) => q.name === k.title)).toMatchObject({ x: k.lost!.x, z: k.lost!.z, r: undefined }); m.fx = k.lost!.x + 2; m.fz = k.lost!.z + 1; g.tick(1 / 60, still); expect(g.prompt()!.label).toContain('who is missing'); } });
  it('keeps you on helicopter patrol after landing, until you choose the car', () => { const c = newCareer(6); c.rank = 1; const g = new Game(c, 1), m = g.tr.me; g.takeOff(); for (let n = 0; n < 60 * 8; n++) g.tick(1 / 60, { ...still, gas: 1 }); m.air = false; m.foot = true; g.heli.mode = 'ground'; m.fx = g.heli.x + 300; m.fz = g.heli.z; const x = m.x; g.toCar(); expect(m.air).toBe(true); expect(m.x).toBe(x); g.swap(); expect(m.air || m.foot).toBe(false); expect(g.wing).toBe(false); g.swap(); expect(m.air).toBe(true); });
});

describe('what you can hear', () => {
  it('puts passing cars on the right side, louder when near, and never gives a bad number', () => {
    const g = new Game(newCareer(5), 2), m = g.tr.me, left = { x: Math.cos(m.h), z: -Math.sin(m.h) }, c = g.tr.cars.find((q) => !q.police)!; c.v = 10; c.x = m.x + left.x * 12; c.z = m.z + left.z * 12; expect(hear(g, still, m.h).near.find((q) => q.id === c.id)!.pan).toBeLessThan(-0.5); expect(hear(g, still, m.h + Math.PI).near.find((q) => q.id === c.id)!.pan).toBeGreaterThan(0.5);
    for (let n = 0; n < 60 * 40; n++) { g.talk = null; g.tick(1 / 60, { ...still, gas: 0.6, steer: Math.sin(n / 90) }); if (n === 1200) g.tr.out(); const w = hear(g, still, m.h); for (const v of Object.values(w)) if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true); for (const q of w.near) { expect(Math.abs(q.pan)).toBeLessThanOrEqual(1); expect(Number.isFinite(q.close)).toBe(true); } for (let k = 1; k < w.near.length; k++) expect(w.near[k].far).toBeGreaterThanOrEqual(w.near[k - 1].far); }
  });
});

describe('the dog', () => {
  const crew = (seed: number, kind = 0) => { const c = newCareer(seed); c.dog = { kind, bond: 0 }; return new Game(c, 0); };
  it('runs somebody down and holds them', () => { for (let kind = 0; kind < 3; kind++) { const g = crew(12 + kind, kind), m = g.tr.me; g.tr.out(); run(g, 1); const w = g.tr.walkers.find((q) => !q.tag && g.tr.far(q) < 120)!; expect(w).toBeDefined(); g.footChase(w, 'Stop!'); expect(g.sic()).toBe(true); let n = 0; while (g.dog!.mode === 'run' && n++ < 60 * 60) g.tick(1 / 60, still); expect(g.dog!.mode).toBe('hold'); expect(w.doing).toBe('down'); m.fx = w.x + 0.5; m.fz = w.z; run(g, 1); expect(g.c.stats.caught).toBe(1); expect(g.dog!.mode).toBe('heel'); } });
  it('goes round a parked car, and so does everybody else', () => {
    const inside = (o: { x: number; z: number }, c: { x: number; z: number; h: number }) => { const s = Math.sin(c.h), k = Math.cos(c.h), dx = o.x - c.x, dz = o.z - c.z; return Math.abs(dx * s + dz * k) < 2.35 && Math.abs(dx * k - dz * s) < 0.93; };
    for (let kind = 0; kind < 3; kind++) { const g = crew(30 + kind, kind), m = g.tr.me, d = g.dog!; g.tr.out(); run(g, 0.5); const s = Math.sin(m.h), c = Math.cos(m.h);
      for (const [f, l] of [[0, -1.7], [3.4, 0], [0, 1.7], [-3.4, 0], [0.2, -1.7], [-0.2, 1.7]]) { m.fx = m.x + s * f + c * l; m.fz = m.z + c * f - s * l; for (let n = 0; n < 240; n++) { g.talk = null; g.tick(1 / 60, still); expect(inside(d, m)).toBe(false); } expect(Math.hypot(d.x - m.fx, d.z - m.fz)).toBeLessThan(2.4); }
      g.tr.in(); for (let n = 0; n < 300 && d.mode !== 'car'; n++) { expect(inside(d, m)).toBe(false); g.tick(1 / 60, still); } expect(d.mode).toBe('car'); }
    const g = crew(40, 0), m = g.tr.me, w = g.tr.walkers.find((q) => q.doing === 'walk' && !q.turn && g.city.edge(q.a, q.b)!.len - q.s > 40)!; expect(w).toBeDefined(); w.keep = true; m.x = w.x + Math.sin(w.h) * 7; m.z = w.z + Math.cos(w.h) * 7; m.h = w.h; m.v = 0; let near = 99, step = 0, x = w.x, z = w.z; for (let n = 0; n < 60 * 12; n++) { g.talk = null; g.tick(1 / 60, still); expect(inside(w, m)).toBe(false); near = Math.min(near, Math.hypot(w.x - m.x, w.z - m.z)); step = Math.max(step, Math.hypot(w.x - x, w.z - z)); x = w.x; z = w.z; } expect(near).toBeLessThan(2); expect(step).toBeLessThan(0.25);
  });
  it('follows a scent to something that never clears the culprit', () => { for (let s = 1; s < 9; s++) { const g = crew(s, s % 3), c = g.c.cases[0], p = g.city.places[c.place], m = g.tr.me; for (const k of c.clues) k.found = k.firm; m.x = p.x; m.z = p.z; g.tr.out(); m.fx = p.x; m.fz = p.z; run(g, 0.5); while (g.talk) g.choose(0); (g as unknown as { track(c: unknown): void }).track(c); let n = 0; while (c.trail !== 2 && n++ < 60 * 200) { m.fx = g.dog!.x; m.fz = g.dog!.z; g.tick(1 / 60, still); while (g.talk && (g.talk as Talk).clue !== 'dog') g.choose(0); } expect(c.trail).toBe(2); expect(c.cleared!.length).toBe(s % 3 === 1 ? 2 : 1); expect(c.cleared).not.toContain(c.culprit); } });
});
describe('the helicopter', () => {
  it('can be flown, and lands only where there is room', () => { const g = new Game(newCareer(6), 1), H = g.heli, m = g.tr.me; g.c.merit = 400; g.tr.out(); g.takeOff(); const fly = (s: number, gas: number, lift: number) => { for (let k = 0; k < s * 60; k++) { g.tick(1 / 60, { ...still, gas, lift }); g.talk = null; } }; fly(6, 0, 1); expect(H.y).toBeGreaterThan(40); expect(m.air).toBe(true); H.x = 812; H.z = 100; g.land(); expect(m.air).toBe(true); H.x = 1103; H.z = 0; fly(1, 0, 0); g.land(); fly(40, 0, 0); expect(m.air).toBe(false); expect(m.foot).toBe(true); expect(H.mode).toBe('ground'); expect(g.tr.far(H)).toBeLessThan(6); g.toCar(); run(g, 4); expect(m.air).toBe(true); });
  it('never flies through a building', () => { const g = new Game(newCareer(6), 1), H = g.heli; g.tr.out(); g.takeOff(); const r = dice(3); let i = { ...still }; for (let k = 0; k < 60 * 120; k++) { if (k % 90 === 0) i = { ...still, gas: r() * 1.6 - 0.4, steer: r() * 2 - 1, lift: r() < 0.6 ? -1 : 0 }; g.tick(1 / 60, i); g.talk = null; if (k > 200) expect(g.city.buildings.some((b) => Math.abs(b.x - H.x) < b.w / 2 && Math.abs(b.z - H.z) < b.d / 2 && H.y < b.base + b.h)).toBe(false); } });
  it('keeps somebody from slipping away when called', () => { const g = new Game(newCareer(8), 2), c = g.bring(g.folk[9], g.spot(30, 90), { drunk: false, load: '' }); g.startChase(c, 'Go'); expect(g.sky()).toBe(true); expect(g.sky()).toBe(false); let lit = 0; for (let k = 0; k < 60 * 25 && g.chase; k++) { g.tick(1 / 60, still); if (g.lit) lit++; } expect(lit).toBeGreaterThan(60 * 8); });
});
