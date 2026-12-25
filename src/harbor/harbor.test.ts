import { describe, expect, it } from 'vitest';
import { dice } from '../gfx/noise';
import { Bot } from './bot';
import { makeCall, arrive, type CallKind } from './calls';
import { solve } from './cases';
import { City } from './city';
import { PLACES, RANKS } from './data';
import { people } from './folk';
import { Game, newCareer, rankOf, type Talk } from './game';
import { Stop } from './stop';
import type { Inputs } from './traffic';
import { LAMP } from './words';

const still: Inputs = { steer: 0, gas: 0, hand: false, mx: 0, mz: 0, run: false }, run = (g: Game, s: number) => { for (let k = 0; k < s * 60 && !g.talk; k++) g.tick(1 / 60, still); };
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
