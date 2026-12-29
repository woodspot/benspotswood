// Investigations. Every clue comes from something true about the person who did it, so every case can be solved.
import type { City, Place } from './city';
import { CARS, HAIR, HEIGHTS, PAINTS, pick, shuffle, type Rand } from './data';
import { carName, isOpen, type Person } from './folk';
import { OLD_FOLK, OLD_PLACES } from './data';
import { CASES, LAMP, SECRETS } from './words';

export type Key = 'shoe' | 'tire' | 'paint' | 'trace' | 'haunt' | 'tall' | 'hair';
export const KEYS: Record<Key, string> = { shoe: 'Shoes', tire: 'Tires', paint: 'Car color', trace: 'Work', haunt: 'Haunt', tall: 'Height', hair: 'Hair' };
/** `firm` clues come from things. The others come from people, who can be wrong. */
export interface Clue { key: Key | 'print'; value: string; text: string; firm: boolean; found: boolean; from: string }
export interface Suspect { id: number; why: string; asked: boolean; place: number; checked: '' | 'yes' | 'no'; truth: boolean; secret: string; print: '' | 'match' | 'none'; out: boolean }
export interface Case { id: number; kind: number; place: number; day: number; hour: number; culprit: number; clues: Clue[]; suspects: Suspect[]; state: 'open' | 'court' | 'solved' | 'wrong' | 'cold'; named: number; again: number; seen: boolean; plate: string; /** The dog's trail: 1 on it, 2 followed to the end, and who it ruled out. */ trail?: number; cleared?: number[] }

export function trait(p: Person, k: Key, city: City): string { return k === 'shoe' ? `size ${p.shoe}` : k === 'tire' ? CARS[p.car.type].tire : k === 'paint' ? PAINTS[p.car.paint][0] : k === 'trace' ? p.trace : k === 'haunt' ? city.places[p.haunt].name : k === 'tall' ? HEIGHTS[p.tall] : HAIR[p.face.hair][0]; }
/** What the files show straight away. The rest has to be seen in person. */
export const ON_FILE: Key[] = ['tire', 'paint', 'tall', 'hair'];
export const shown = (s: Suspect, k: Key) => s.asked || ON_FILE.includes(k);
const FIND: Record<Key, (v: string) => [string, string]> = {
  shoe: (v) => ['a footprint', `One clear footprint in the dirt. It is ${v}.`], tire: (v) => ['tire tracks', `Fresh tire tracks, from ${v} tires.`], paint: (v) => ['a scrape of paint', `A car has scraped the wall here. The paint is ${v}.`],
  trace: (v) => ['something on the floor', `There are traces of ${v} here. They do not belong here.`], haunt: (v) => ['a book of matches', `A book of matches from ${v}, with three left.`], tall: (v) => ['a witness', `"They were ${v === 'average height' ? 'about average height' : v}. I am fairly sure."`], hair: (v) => ['a witness', `"I saw ${v} hair under the hood."`],
};
const other = (r: Rand, all: string[], not: string) => pick(r, all.filter((v) => v !== not));

export function makeCase(city: City, folk: Person[], r: Rand, id: number, day: number, hour: number, who = -1, kindId = '', near: { x: number; z: number } | null = null): Case {
  // In the west everything about a case is within reach of one police station.
  const by = <T extends { x: number; z: number }>(l: T[], o: { x: number; z: number }, r: number): T[] => { const q = l.filter((p) => Math.hypot(p.x - o.x, p.z - o.z) < r); return q.length > 2 ? q : [...l].sort((a, b) => Math.hypot(a.x - o.x, a.z - o.z) - Math.hypot(b.x - o.x, b.z - o.z)).slice(0, 4); }, all = near ? city.places.slice(OLD_PLACES) : city.places.slice(0, OLD_PLACES), free = folk.filter((p) => !p.jailed && p.wanted === '' && (near ? p.id >= OLD_FOLK : p.id < OLD_FOLK)); for (let tries = 0; ; tries++) {
    const k = kindId ? CASES.findIndex((c) => c.id === kindId) : Math.floor(r() * CASES.length), kind = CASES[k], named = all.filter((p) => kind.at.includes(p.kind)), spots = near ? by(named, near, 1300).filter((p) => tries > 200 || Math.hypot(p.x - near.x, p.z - near.z) < 2400) : named; /* Some kinds of place are rare in the west: pick another kind of case. */ if (!spots.length) continue; const place = pick(r, spots), /* Suspects live near the scene, so a case is not a tour of the whole city. */ local = free.filter((p) => Math.hypot(p.home.x - place.x, p.home.z - place.z) < (near ? 1500 : 800)), pool = local.length > 24 && tries < 40 ? local : free, culprit = who >= 0 ? folk[who] : pick(r, pool), others = shuffle(r, pool.filter((p) => p !== culprit)).slice(0, 5), T = (p: Person, q: Key) => trait(p, q, city);
    const firm = shuffle(r, ['shoe', 'tire', 'paint', 'trace', 'haunt'] as Key[]).slice(0, 4), left = others.filter((o) => firm.every((q) => T(o, q) === T(culprit, q))); if (left.length) continue;
    // A good puzzle: nobody is ruled out by everything, and no one clue settles it.
    if (tries < 400 && (firm.some((q) => others.every((o) => T(o, q) !== T(culprit, q))) && r() < 0.8 || others.filter((o) => firm.some((q) => T(o, q) === T(culprit, q))).length < 3)) continue;
    const wits = shuffle(r, ['tall', 'hair'] as Key[]), wrong = r() < 0.35 ? wits[1] : '', clues: Clue[] = firm.map((q) => ({ key: q, value: T(culprit, q), text: FIND[q](T(culprit, q))[1], firm: true, found: false, from: FIND[q](T(culprit, q))[0] }));
    for (const q of wits) { const v = q === wrong ? other(r, q === 'tall' ? [...HEIGHTS] : HAIR.map((h) => h[0]), T(culprit, q)) : T(culprit, q); clues.push({ key: q, value: v, text: FIND[q](v)[1], firm: false, found: false, from: 'a witness' }); }
    clues.push({ key: 'print', value: '', text: 'A clean fingerprint. It is not in the files, but it would match the right hand.', firm: true, found: false, from: 'a fingerprint' });
    const why = shuffle(r, kind.why), liar = Math.floor(r() * 5), about = all.filter((p) => isOpen(p, hour) && p !== place && p.kind !== 'station'), open = near ? by(about, place, 1500) : about, suspects: Suspect[] = shuffle(r, [culprit, ...others]).map((p, n) => { const bad = p === culprit, fib = p === others[liar]; return { id: p.id, why: why[n], asked: false, place: pick(r, open).id, checked: '', truth: !bad && !fib, secret: fib ? pick(r, SECRETS) : '', print: '', out: false }; });
    return { id, kind: k, place: place.id, day, hour, culprit: culprit.id, clues, suspects, state: 'open', named: -1, again: 0, seen: false, plate: '' };
  }
}
export const caseName = (c: Case, city: City) => CASES[c.kind].name.replace('{p}', city.places[c.place].name);
/** Which clues a suspect fits: 1 yes, -1 no, 0 not known yet. */
export function fits(s: Suspect, k: Clue, folk: Person[], city: City): number { if (!k.found) return 0; if (k.key === 'print') return s.print === 'match' ? 1 : s.print === 'none' ? -1 : 0; if (!shown(s, k.key)) return 0; return trait(folk[s.id], k.key, city) === k.value ? 1 : -1; }
/** Who it has to be, going only by firm clues that have been found. For checking that cases are fair. */
export function solve(c: Case, folk: Person[], city: City): number[] { return c.suspects.filter((s) => c.clues.every((k) => !k.firm || fits(s, k, folk, city) >= 0)).map((s) => s.id); }
/** Where somebody can be found at this hour. */
export function whereabouts(p: Person, city: City, hour: number): { x: number; z: number; name: string } { const w = city.places[p.work]; return isOpen(w, hour) && hour % 24 < 18 ? { x: w.x, z: w.z, name: w.name } : p.home; }
export const profile = (p: Person) => `${p.age}, ${p.job}, drives a ${carName(p.car)}`;

// ── The Lamplighter ──────────────────────────────────────────────
export interface Lamp { who: number; strikes: number; found: { key: string; value: string }[]; order: string[]; met: boolean[]; traits: Record<string, string>[]; next: number; done: boolean; wrong: number[] }
export function makeLamp(r: Rand): Lamp {
  const ks = Object.keys(LAMP.traits); for (;;) { const who = Math.floor(r() * 8), traits = LAMP.people.map(() => Object.fromEntries(ks.map((k) => [k, pick(r, LAMP.traits[k])]))), order = shuffle(r, ks), left = (n: number) => traits.filter((t) => order.slice(0, n).every((k) => t[k] === traits[who][k])).length; if (left(5) === 1 && left(3) >= 2 && left(1) <= 6) return { who, strikes: 0, found: [], order, met: LAMP.people.map(() => false), traits, next: 2, done: false, wrong: [] }; }
}
export const lampPlace = (n: number, city: City): Place => city.places.find((p) => p.kind === (LAMP.strikes[n]?.place ?? 'hall')) ?? city.places[0];

