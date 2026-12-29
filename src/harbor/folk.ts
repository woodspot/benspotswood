// The people of the city. Each has a home, a job, habits, a car and sometimes a secret.
import { dice } from '../gfx/noise';
import type { Building, City, Place } from './city';
import { CARS, COATS, FIRST, HAIR, JOBS, JOBS2, LAST, LOADS, MOODS, PAINTS, SKIN, TAXI, pick, shuffle, type CarId, type Mood, type Rand } from './data';
import { OLD_PLACES } from './data';

export interface Face { skin: number; hair: number; cut: number; beard: boolean; glasses: boolean; coat: number }
export interface Ride { type: CarId; paint: number; plate: string; light: boolean; reg: boolean }
export interface Person {
  id: number; name: string; age: number; face: Face; tall: number; shoe: number; mood: Mood; home: { x: number; z: number; name: string }; job: string; trace: string; work: number; haunt: number; car: Ride;
  /** Habits at the wheel: how much too fast, and how likely to ignore a red light or a stop sign. */
  fast: number; rush: number; phone: boolean; drinks: boolean; license: '' | 'expired' | 'suspended'; load: string; wanted: string;
  /** What has happened to them because of you. */
  jailed: number; stops: number; notes: string[]; prior: string;
}
const PRIORS = ['one night in a cell for singing', 'shoplifting, twice', 'an unpaid boat', 'a fight at a chess club', 'joyriding, nine years ago', 'selling the same bicycle four times'];
export const plate = (r: Rand) => { const L = 'ABCDEFGHJKLMNPRSTUVWXYZ'; return `${pick(r, [...L])}${pick(r, [...L])}${pick(r, [...L])} ${100 + Math.floor(r() * 900)}`; };
const TYPES: CarId[] = ['sedan', 'sedan', 'hatch', 'hatch', 'wagon', 'suv', 'suv', 'van', 'pickup', 'sports'];
/** The first residents, and how many moved in with the newer districts. */
export const COUNT = 150, MORE = 60, MANY = 110, WEST = 40;

export function people(city: City, seed: number): Person[] {
  // The first residents know only the first six districts, so a career from before the others were built keeps everybody just as they were.
  const names = new Set<string>(), l: Person[] = []; live(city, dice(seed), l, names, city.buildings.slice(0, city.first), city.places.slice(0, 43), JOBS, COUNT); live(city, dice(seed ^ 0x3c6e), l, names, city.buildings.slice(city.first, city.second), city.places.slice(0, 64), [...JOBS, ...JOBS2, ...JOBS2], MORE); live(city, dice(seed ^ 0x71b3), l, names, city.buildings.slice(city.second, city.third), city.places.slice(64, OLD_PLACES), [...JOBS, ...JOBS2], MANY);
  // In the west they live round the police stations, so that work, home and trouble are never far apart.
  city.places.slice(OLD_PLACES).filter((p) => p.kind === 'station').forEach((p, n) => live(city, dice(seed ^ (0x5a17 + n * 977)), l, names, city.about(p.x, p.z, 900).filter((b) => b.id >= city.third), city.places.slice(OLD_PLACES).filter((q) => Math.hypot(q.x - p.x, q.z - p.z) < 1900), [...JOBS, ...JOBS2], WEST)); return l;
}
/** Everybody as they were before anything happened, for comparing with. Not to be changed. */
let kept: { seed: number; l: Person[] } | null = null; export function asBorn(city: City, seed: number): Person[] { if (kept?.seed !== seed) kept = { seed, l: people(city, seed) }; return kept.l; }
function live(city: City, r: Rand, l: Person[], names: Set<string>, buildings: Building[], places: Place[], jobs: typeof JOBS, more: number): void {
  const homes = shuffle(r, buildings.filter((b) => b.home)), haunts = places.filter((p) => p.kind === 'bar' || p.kind === 'cafe' || p.kind === 'diner' || p.kind === 'arcade');
  for (let id = l.length, end = id + more; id < end; id++) {
    let name = ''; do name = `${pick(r, FIRST)} ${pick(r, LAST)}`; while (names.has(name) || [...names].some((n) => n.split(' ')[0] === name.split(' ')[0] && n.split(' ')[1] === name.split(' ')[1])); names.add(name);
    const b = homes[id % homes.length], j = pick(r, jobs), works = places.filter((p) => j.at.includes(p.kind)), w = works.length ? pick(r, works) : pick(r, places), age = 19 + Math.floor(r() ** 1.3 * 58), tall = Math.floor(r() * 3), bad = r(), out = [[0, -1], [1, 0], [0, 1], [-1, 0]][b.front], rough = r() < 0.24;
    const type = pick(r, TYPES), paint = type === 'sports' ? pick(r, [1, 3, 4, 7, 9]) : Math.floor(r() * PAINTS.length);
    l.push({ id, name, age, face: { skin: Math.floor(r() * SKIN.length), hair: age > 62 && r() < 0.7 ? 4 : Math.floor(r() * 4), cut: Math.floor(r() * 5), beard: r() < 0.24, glasses: r() < 0.26, coat: Math.floor(r() * COATS.length) }, tall, shoe: 37 + tall * 3 + Math.floor(r() * 3), mood: pick(r, MOODS), home: { x: b.x + out[0] * (b.w / 2 + 2), z: b.z + out[1] * (b.d / 2 + 2), name: address(city, b.x + out[0] * (b.w / 2 + 6), b.z + out[1] * (b.d / 2 + 6), b.id) }, job: j.job, trace: j.trace, work: w.id, haunt: pick(r, haunts).id,
      car: { type, paint: type === 'van' && paint === 6 ? 0 : paint, plate: plate(r), light: r() < 0.13, reg: r() > 0.1 }, fast: rough ? 1.3 + r() * 0.45 : 0.85 + r() * 0.2, rush: rough && r() < 0.6 ? 0.55 : r() < 0.1 ? 0.3 : 0, phone: r() < 0.12, drinks: r() < 0.16, license: r() < 0.06 ? 'expired' : r() < 0.05 ? 'suspended' : '', load: bad < 0.13 ? pick(r, LOADS).id : '', wanted: '', jailed: 0, stops: 0, notes: [], prior: bad < 0.2 ? pick(r, PRIORS) : '' });
    if (id >= COUNT) while (l.slice(0, id).some((p) => p.car.plate === l[id].car.plate)) l[id].car.plate = plate(r);
  }
}
export function address(city: City, x: number, z: number, id: number): string { const e = city.street(x, z); let n = e?.name; if (!n) { let best = 1e9; for (const q of city.edges.values()) { const A = city.nodes[q.a], B = city.nodes[q.b], d = Math.hypot((A.x + B.x) / 2 - x, (A.z + B.z) / 2 - z); if (d < best) { best = d; n = q.name; } } } return `${10 + (id * 7) % 180} ${n}`; }
export const carName = (c: { type: CarId; paint: number }) => (c.type === 'taxi' ? 'taxi' : `${PAINTS[c.paint][0]} ${CARS[c.type].name}`);
export const first = (p: { name: string }) => p.name.split(' ')[0];
export const looks = (p: Person) => `${HAIR[p.face.hair][0]} hair, ${COATS[p.face.coat][0]} coat`;
export const isOpen = (p: Place, hour: number) => { const h = hour % 24; return (h >= p.open && h < p.close) || (p.close > 24 && h < p.close - 24); };
/** A stand-in for somebody from out of town. */
export function stranger(city: City, r: Rand, id: number): Person { const p = people(city, Math.floor(r() * 1e9))[0]; return { ...p, id, load: '', wanted: '', license: '', prior: '' }; }
export const taxi = (r: Rand): Ride => ({ type: 'taxi', paint: TAXI, plate: plate(r), light: false, reg: true });
