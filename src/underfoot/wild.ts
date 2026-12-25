// What makes a year of it: places to hold on the meadow, the pale ones under the soil, the mole, and moments that ask for a decision.
import { DAY, FOES, FoeKind, HZ, MD, MOLE_DAY, ND, PALE_DAY, PLACES, PlaceKind, W } from './data';
import { STONE, dice } from './land';
import type { Colony, Foe } from './sim';
import { MOMENTS } from './moments';

const NEST = 0, MEADOW = 1, FAR = 1e9, M = W * ND;
export interface Place { id: number; kind: PlaceKind; x: number; z: number; hold: number; mine: boolean; post: number; seen: boolean }
export interface Pale { x: number; y: number; hp: number; max: number; alive: boolean; seen: boolean; path: number[]; next: number; raids: number; beaten: number; spawn: number }
const hyp = (a: number, b: number) => Math.sqrt(a * a + b * b);

/** Six places, nearest first, each with something living on it. */
export function setPlaces(c: Colony): void {
  const r = dice(c.seed * 13 + 5), g = c.ground, kinds = Object.keys(PLACES) as PlaceKind[], way = c.field('gate'); c.places = [];
  for (let k = kinds.length - 1; k > 0; k--) { const j = Math.floor(r() * (k + 1)); [kinds[k], kinds[j]] = [kinds[j], kinds[k]]; }
  kinds.forEach((kind, k) => {
    for (let t = 0; t < 400; t++) {
      const far = 21 + k * 6.5 + r() * 6, a = 0.2 + r() * (Math.PI - 0.4), x = g.gate + Math.cos(a) * far, z = 3 + Math.sin(a) * far, gap = t < 250 ? 15 : 10;
      if (x < 5 || x > W - 5 || z < 8 || z > MD - 5) continue;
      if (hyp(x - g.red.x, z - g.red.z) < 13 || hyp(x - g.lair.x, z - g.lair.z) < 13 || hyp(x - g.den.x, z - g.den.z) < 9 || c.places.some((p) => hyp(p.x - x, p.z - z) < gap)) continue;
      let free = way[M + Math.floor(z) * W + Math.floor(x)] < FAR; for (let j = -2; j <= 2 && free; j++) for (let i = -2; i <= 2; i++) if (!c.open(MEADOW, x + i, z + j)) { free = false; break; }
      if (!free || c.sources.some((s) => hyp(s.x - x, s.z - z) < 5)) continue;
      c.places.push({ id: c.next++, kind, x, z, hold: 0, mine: false, post: 0, seen: c.seenAt(x, z) });
      const guard = PLACES[kind].guard, n = guard.n + (guard.kind === 'red' ? k : Math.floor(k / 3));
      for (let q = 0; q < n; q++) { const f = c.addFoe(guard.kind, 'keep', MEADOW, x + (r() - 0.5) * 3, z + (r() - 0.5) * 3); f.hx = x; f.hy = z; if (guard.kind !== 'red') { f.max *= 1.4 + k * 0.7; f.hp = f.max; } }
      return;
    }
  });
}
/** The pale ones sleep in a cave low down in one corner, away from anything already dug. */
export function setPale(c: Colony): void {
  const r = dice(c.seed * 17 + 9), sides = r() < 0.5 ? [13, W - 13] : [W - 13, 13], y = ND - 6;
  const x = sides.find((s) => c.rooms.every((q) => hyp(q.x - s, (q.y - y) * 1.4) > 15)), hp = Math.round(2200 * c.ease);
  c.pale = { x: x ?? 13, y, hp, max: hp, alive: x !== undefined, seen: false, path: [], next: 0, raids: 0, beaten: 0, spawn: 0 }; if (x === undefined) return;
  for (const q of paleCells(c)) { c.solid[q] = 0; c.plan[q] = 0; } for (const b of c.ground.buried) if (hyp(b.x - x, (b.y - y) * 1.6) < 8) b.found = true; c.topo++; c.soilVer++;
}
export function paleCells(c: Colony): number[] { const out: number[] = [], p = c.pale; for (let j = p.y - 3; j <= p.y + 3; j++) for (let i = Math.floor(p.x - 7); i <= p.x + 7; i++) if (i > 0 && i < W - 1 && j < ND - 1 && ((i + 0.5 - p.x) / 6.4) ** 2 + ((j + 0.5 - p.y) / 2.8) ** 2 <= 1) out.push(j * W + i); return out; }
/** True where an ant could walk to the queen. */
export function joined(c: Colony, cell: number): boolean { return c.field('royal')[cell] < FAR; }

export function wild(c: Colony): void { const s = c.t % DAY / HZ; places(c, s); pale(c, s); mole(c, s); moments(c, s); }

function places(c: Colony, s: number): void {
  for (const p of c.places) {
    if (!p.seen && c.seenAt(p.x, p.z)) { p.seen = true; c.say('place', `${PLACES[p.kind].name} found: ${PLACES[p.kind].gain.toLowerCase()}`, 'good', p.x, p.z, MEADOW); }
    let us = 0, them = 0; for (const a of c.ants) if (a.place === MEADOW && hyp(a.x - p.x, a.y - p.z) < 5) us++; for (const f of c.foes) if (f.place === MEADOW && (f.role === 'keep' || f.role === 'sack' || f.role === 'raid') && hyp(f.x - p.x, f.y - p.z) < 6.5) them++;
    if (!p.mine) { if (us >= 5 && !them) p.hold += 0.1; else if (!us) p.hold -= 0.03; if (p.hold >= 1) { p.mine = true; p.hold = 1; p.post = c.soldiers > 8 ? 2 : 0; c.claims++; c.say('claim', `${PLACES[p.kind].name} is yours: ${PLACES[p.kind].gain.toLowerCase()}`, 'good', p.x, p.z, MEADOW); } }
    else if (them && !us) { if (p.hold === 1) c.say('warn', `${PLACES[p.kind].name} is under attack`, 'bad', p.x, p.z, MEADOW); p.hold -= 0.05; if (p.hold <= 0) { p.mine = false; c.say('lose', `${PLACES[p.kind].name} has been taken`, 'bad', p.x, p.z, MEADOW); for (const f of c.foes) if (f.role === 'sack' && hyp(f.x - p.x, f.y - p.z) < 9) { f.role = 'keep'; f.hx = p.x; f.hy = p.z; } } }
    else p.hold += 0.05; p.hold = Math.max(0, Math.min(1, p.hold));
  }
  // The red nest wants them too.
  if (c.red.alive && s === 112 && c.cal >= 7 && c.cal % 2 === 1 && c.season < 3) { const mine = c.places.filter((p) => p.mine); if (mine.length) { const p = mine[Math.floor(c.rnd() * mine.length)], n = Math.round(Math.max(5, c.raidSize() * 0.4)); for (let k = 0; k < n; k++) { const f = c.addFoe('red', 'sack', MEADOW, c.red.x + c.r(-3, 3), c.red.z + c.r(-3, 2)); f.tx = p.id; } c.say('warn', `${n} red ants are marching on the ${PLACES[p.kind].name.toLowerCase()}`, 'bad', p.x, p.z, MEADOW); } }
}

function pale(c: Colony, s: number): void {
  const p = c.pale; if (!p.alive) return; const wake = PALE_DAY - (c.rank >= 4 ? 2 : 0), heart = p.y * W + Math.floor(p.x), near = c.ants.some((a) => a.place === NEST && hyp(a.x - p.x, a.y - p.y) < 10);
  if (near && !p.seen) { p.seen = true; c.say('warn', 'You have found the nest of the pale ones', 'bad', p.x, p.y, NEST); }
  if (p.hp < p.max && !near) p.hp = Math.min(p.max, p.hp + 4);
  if (near && --p.spawn <= 0) { p.spawn = 2; if (c.foes.filter((f) => f.kind === 'termite' && f.role === 'keep').length < 6 + c.cal * 0.9) c.addFoe('termite', 'keep', NEST, p.x + c.r(-3, 3), p.y + c.r(-1, 1)); }
  if (c.cal < wake) return; const through = joined(c, heart);
  if (!through) {
    if (!p.path.length && s % 20 === 0) { const way = c.link(paleCells(c)); if (way && way.length) { p.path = way.reverse(); const q = p.path[0]; c.say('warn', 'Something pale is digging towards your nest', 'bad', q % W, Math.floor(q / W), NEST); } }
    const q = p.path.shift(); if (q !== undefined && c.solid[q] && c.solid[q] !== STONE) { c.solid[q] = 0; c.plan[q] = 0; c.topo++; c.soilVer++; c.say('break', undefined, 'plain', q % W + 0.5, Math.floor(q / W) + 0.5, NEST); }
    p.next = c.t; return;
  }
  p.path = [];
  if (c.t >= p.next) { const n = Math.round(Math.min(80, (6 + (c.cal - wake) * 2 + c.ants.length * 0.09) * c.ease)); for (let k = 0; k < n; k++) c.addFoe('termite', 'raid', NEST, p.x + c.r(-4, 4), p.y + c.r(-1.2, 1.2)); p.raids++; p.next = c.t + DAY * (c.season === 3 ? 1.5 : 2.4); c.say('raid', `${n} pale ones are coming up through the soil`, 'bad', p.x, p.y, NEST, n); }
  else if (p.raids > p.beaten && !c.foes.some((f) => f.kind === 'termite' && f.role === 'raid')) { p.beaten = p.raids; c.say('raidover', 'The pale ones have gone back down', 'good', p.x, p.y, NEST); }
}
export function fallPale(c: Colony): void {
  const p = c.pale; p.alive = false; p.hp = 0; for (const f of c.foes) if (f.kind === 'termite') f.hp = Math.min(f.hp, 4);
  c.say('redfall', 'The pale nest has fallen. Their fungus beds are yours', 'good', p.x, p.y, NEST); c.add('protein', 200, true); c.add('nectar', 100, true); c.gift(); const q = c.addRoom('garden', p.x, p.y); q.ready = true;
}
/** A pale one inside the nest: half of them eat the stores, the others look for the queen. */
export function termite(c: Colony, f: Foe, v: number): void {
  if (f.tx >= 14) { if (c.go(f, 'pale', v)) f.leave = true; return; }
  if (f.id % 2) { if (c.go(f, 'store', v)) { c.drift(f, v * 0.3); if (c.t % 10 === 0) { f.tx += 1; c.nectar = Math.max(0, c.nectar - 1); c.protein = Math.max(0, c.protein - 1); } } } else if (c.go(f, 'royal', v)) c.drift(f, v * 0.5);
}

/** Once a winter, and once more in summer at the top levels, something huge comes through the soil. */
function mole(c: Colony, s: number): void {
  const due = c.cal % c.yearDays === MOLE_DAY || (c.rank >= 8 && c.cal === 9); if (!due) return;
  if (s === 24) c.say('warn', 'The ground is trembling. Something huge is digging', 'bad', c.queen.x, 24, NEST);
  if (s === 40 && !c.foes.some((f) => f.kind === 'mole')) { const aim = c.rooms.filter((q) => q.ready && q.kind !== 'royal' && q.y > 15), q = aim[Math.floor(c.rnd() * aim.length)], y = Math.max(17, Math.min(ND - 8, q ? q.y : 24)), left = c.rnd() < 0.5, f = c.addFoe('mole', 'plough', NEST, left ? 2.5 : W - 2.5, y); f.tx = left ? 1 : -1; f.ty = y; f.px = f.x; c.say('raid', 'A mole! It is ploughing straight through', 'bad', f.x, y, NEST); }
}
export function plough(c: Colony, f: Foe): void {
  const v = FOES.mole.speed / HZ, y = f.ty + Math.sin(f.x * 0.16) * 2.2; f.x += f.tx * v; f.y = Math.min(ND - 4, y);
  if (c.t % 3 === 0) { let hit = 0; for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const a = Math.floor(f.x + f.tx * 1.7) + i, b = Math.floor(f.y) + j, q = b * W + a; if (a < 1 || a >= W - 1 || b < 1 || b >= ND - 1 || i * i + j * j > 8.5 || !c.solid[q] || c.solid[q] === STONE) continue; c.solid[q] = 0; c.plan[q] = 0; c.cut[q] = 0; hit++; if (hit < 4) c.say('break', undefined, 'plain', a + 0.5, b + 0.5, NEST); } if (hit) { c.topo++; c.soilVer++; } }
  if (c.t % 10 === 0) { c.say('rumble', undefined, 'plain', f.x, f.y, NEST); c.brood = c.brood.filter((b) => hyp(b.x - f.x, b.y - f.y) > 2.2 || b.kind === 2); }
  if (!f.cool) { let n = 0; for (const a of c.ants) if (a.place === NEST && a.hp > 0 && a.kind < 2 && n < 5 && hyp(a.x - f.x, a.y - f.y) < 3) { a.hp -= FOES.mole.bite; n++; } if (n) { f.cool = FOES.mole.pause; f.bite = 5; c.say('hit', undefined, 'bad', f.x, f.y, NEST); } }
  if (f.hp < f.max * 0.4) { f.leave = true; c.tally.killed++; c.add('protein', 120, true); c.add('nectar', 120, true); c.say('redfall', 'The mole has had enough. It left a pantry behind: +120 of each food', 'good', f.x, f.y, NEST); }
  else if (f.x < 1.5 || f.x > W - 1.5) { f.leave = true; c.say('raidover', 'The mole is gone. The tunnel it left is yours', 'good', f.x, f.y, NEST); }
}

function moments(c: Colony, s: number): void {
  if (s !== 48 || c.moment || c.cal < 3 || c.cal % 2 === 0) return; const pool = MOMENTS.filter((m) => !c.told.includes(m.id) && m.when(c)); if (!pool.length) return;
  c.moment = pool[Math.floor(c.rnd() * pool.length)].id; c.told.push(c.moment); c.say('moment');
}
export const isGuest = (k: FoeKind): boolean => k === 'red' || k === 'termite';
