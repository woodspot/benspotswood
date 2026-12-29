// Good manners on the road: finding a clear piece of curb to stop at, and going round whatever has stopped in the way.
import { clamp } from './data';
import type { Car, Traffic } from './traffic';
import { PARK, hullOf } from './wreck';

/** Somewhere to stop: how far along the street, and how far over from the lane. */
export interface Bay { a: number; b: number; s: number; off: number }
/** Going round something: the line to take, where it starts and ends, and what it is. */
export interface Detour { a: number; b: number; l: number; from: number; end: number; what: Set<object> }
/** Something on the same street, seen along it: how far, how far right of the middle, half its size, and its speed that way. */
interface Seen { s: number; l: number; L: number; W: number; v: number; o: object; stays: boolean }
export interface Way { off?: number; want: number; skip?: Set<object>; back?: boolean }
type Solid = { x: number; z: number; h: number };
const HALF = 0.95, NOSE = 2.4;

/** Whether the player's car is standing there for a while, and not just waiting at a light. */
export function rests(t: Traffic): boolean {
  const m = t.me; if (m.foot || m.air) return true; if (Math.abs(m.v) > 0.5) return false; if (m.lights) return t.idle > 0.15; if (t.idle < 6) return false;
  const s = Math.sin(m.h), k = Math.cos(m.h); return !t.city.crossings(m.x, m.z, 26).some((n) => (n.x - m.x) * s + (n.z - m.z) * k > 0 && t.works(n) && t.signal(n.id, Math.abs(s) > 0.7) !== 1);
}
/** Everything that has stopped for good, or for long enough to be worth going round. */
export function stopped(t: Traffic): Set<object> { const l = new Set<object>(); for (const c of t.cars) if (!c.kn && ((c.doing === 'halt' && (c.hold <= 0 || c.hold > 3)) || c.doing === 'wreck' || c.doing === 'block')) l.add(c); if (rests(t)) l.add(t.me); return l; }

function along(t: Traffic, c: Car): { q: ReturnType<Traffic['span']>; at: (o: { x: number; z: number }) => [number, number]; dir: number } { const q = t.span(c.a, c.b), A = t.city.nodes[c.a]; return { q, dir: Math.atan2(q.dx, q.dz), at: (o) => [(o.x - A.x) * q.dx + (o.z - A.z) * q.dz - q.m0, (o.z - A.z) * q.dx - (o.x - A.x) * q.dz] }; }
function around(t: Traffic, c: Car, far: number): Seen[] {
  const { at, dir } = along(t, c), half = t.city.edge(c.a, c.b)!.half + 2.5, l: Seen[] = [], add = (o: Solid, v: number, L: number, W: number) => { if (Math.abs(o.x - c.x) > far || Math.abs(o.z - c.z) > far) return; const [s, y] = at(o); if (Math.abs(y) > half) return; const C = Math.abs(Math.cos(o.h - dir)), S = Math.abs(Math.sin(o.h - dir)); l.push({ s, l: y, L: L * C + W * S, W: W * C + L * S, v: v * Math.cos(o.h - dir), o, stays: t.fixed.has(o) }); };
  for (const o of t.cars) if (o !== c && o.doing !== 'gone') add(o, o.v, o.ride.type === 'truck' ? 3.3 : NOSE, o.ride.type === 'truck' ? 1.15 : HALF); const m = t.me, H = hullOf(m); add(m, m.foot || m.air ? 0 : m.v, H.nose, H.half); if (t.tow) add(t.tow.c, m.v, NOSE, HALF); if (t.parked) l.push({ s: at(t.parked)[0], l: at(t.parked)[1], L: 5, W: 3, v: 0, o: t.parked, stays: true }); return l;
}

/** Where a driver who has been told to pull over can stop: at the curb if there is room, or else close beside the parked cars. Nothing if this street has no good spot. */
export function bay(t: Traffic, c: Car): Bay | null {
  const e = t.city.edge(c.a, c.b)!, { q, at, dir } = along(t, c), m = t.me, list = around(t, c, 90), curb = e.wide ? 6.6 : 4.5, lots = t.city.lots(c.x, c.z, 90).filter(([n]) => !t.city.broken.has(PARK + n)).map(([, p]) => at(p)).filter((p) => Math.abs(p[1] - curb) < 2);
  let s0 = Math.max(c.s + c.v * c.v / 5 + 4, 12); /* The police are in front, on the same side: stop in front of them, not behind. */ const [ms, ml] = at(m); if (!m.air && Math.cos(m.h - dir) > 0.4 && Math.abs(ml) < e.half + 2 && ms > c.s - 5 && ms < c.s + 80) s0 = Math.max(s0, ms + 12);
  const clear = (s: number, l: number, run: number) => !list.some((o) => (o.stays || (o.o as Car).bay || Math.abs(o.v) < 0.5) && o.s + o.L > s - run && o.s - o.L < s + NOSE + 1.2 && Math.abs(o.l - l) < o.W + HALF + 0.25), last = q.len - 5;
  for (let s = s0; s <= Math.min(last, s0 + 48); s += 1.5) if (clear(s, curb, 13) && !lots.some((p) => p[0] + NOSE > s - 13 && p[0] - NOSE < s + NOSE + 1)) return { a: c.a, b: c.b, s, off: curb - c.lane };
  if (e.wide) return null; for (let s = s0; s <= last; s += 1.5) if (clear(s, 2.35, 7)) return { a: c.a, b: c.b, s, off: 2.35 - c.lane }; return null;
}
/** The police have ended up between a driver and the spot they chose, or past it. */
export function spoiled(t: Traffic, c: Car): boolean { const { at, dir } = along(t, c), m = t.me, [s, l] = at(m), y = c.bay!; return !m.air && Math.cos(m.h - dir) > 0.4 && Math.abs(l) < 8 && s > c.s + 3 && s < c.s + 60 && y.s < s + 9; }
/** Nobody is in the way of moving over to a line l across the street. */
export function room(t: Traffic, c: Car, l: number): boolean { const me = c.lane + c.off, lo = Math.min(me, l), hi = Math.max(me, l); return !around(t, c, 30).some((o) => o.s + o.L > c.s - 4 - Math.max(0, o.v - c.v) * 1.6 && o.s - o.L < c.s + 4.5 && o.l + o.W > lo - HALF && o.l - o.W < hi + HALF && !(o.l + o.W < me + HALF && l > me) && !(o.l - o.W > me - HALF && l < me)); }

/** Something has stopped in the lane. Wait a little way back until it is clear, and then go round it. */
export function detour(t: Traffic, c: Car, want: number): Way {
  const e = t.city.edge(c.a, c.b)!; if (c.turn || (c.by && (c.by.a !== c.a || c.by.b !== c.b || c.s > c.by.end))) c.by = undefined; if (c.turn) return { want };
  const S = Math.sin(c.h), K = Math.cos(c.h), reach = 24 + c.v * 2.6; let close = false; for (const o of t.fixed) { const p = o as Solid, dx = p.x - c.x, dz = p.z - c.z, f = dx * S + dz * K; if (f > -9 && f < reach && Math.abs(dz * S - dx * K) < 7) { close = true; break; } } if (!close) { c.by = undefined; return { want }; }
  const list = around(t, c, 90), look = 14 + c.v * 2.6, inWay = list.filter((o) => o.s + o.L + NOSE > c.s && o.s - o.L - NOSE - c.s < look && Math.abs(o.l - c.lane) < o.W + HALF + 0.3).sort((a, b) => a.s - b.s), first = inWay[0]; if (!first || !first.stays) { if (c.by && first) { /* somebody is ahead on the way round */ } else if (!c.by) return { want }; } const head = inWay.find((o) => o.stays); if (!head) { c.by = undefined; return { want }; }
  // Things that stand close together are passed in one go.
  const chain = [head]; for (const o of list.filter((o) => o.stays && o !== head && o.s > head.s && Math.abs(o.l - c.lane) < o.W + HALF + 0.3).sort((a, b) => a.s - b.s)) if (o.s - o.L - chain[chain.length - 1].s - chain[chain.length - 1].L < 14) chain.push(o); const gap = head.s - head.L - NOSE - c.s, end = Math.max(...chain.map((o) => o.s + o.L)) + NOSE + 0.8, what = new Set(chain.map((o) => o.o));
  const left = Math.min(...chain.map((o) => o.l - o.W)) - HALF - 0.55, right = Math.max(...chain.map((o) => o.l + o.W)) + HALF + 0.55, low = e.wide ? 0.95 : e.park ? -2.3 : -4.2, high = e.wide ? 6.8 : e.park ? 2.4 : 4.4;
  const free = (l: number): boolean => { const far = Math.max(8, end - c.s), T = far / Math.max(4.5, Math.min(6.5, c.v + 2)) + 0.8; return !list.some((o) => { const d = o.s - c.s; if (what.has(o.o) || Math.abs(o.l - l) > o.W + HALF + 0.35 || (d < 0 && Math.abs(o.l - c.lane - c.off) < 1.3)) return false; return o.v < -0.4 ? d > -5 && d + o.v * T < far + 6 : d > 0 ? d - o.L < far + 4 && o.v < 3 : d + o.L > -5 - Math.max(0, o.v - c.v) * 2.6; }); };
  const sides = [left, right].filter((l) => l >= low && l <= high).sort((a, b) => Math.abs(a - c.lane) - Math.abs(b - c.lane)), started = !!c.by && (Math.abs(c.off) > 0.7 || gap < 3), l = c.by && what.has([...c.by.what][0]) && started ? (Math.abs(c.by.l - left) < Math.abs(c.by.l - right) ? left : right) : sides.find(free);
  if (l === undefined || (!c.by && first !== head)) { c.by = undefined; return { want: Math.min(want, Math.sqrt(Math.max(0, gap - 6.5) * 6)), skip: undefined }; }
  c.by = { a: c.a, b: c.b, l, from: head.s - head.L, end, what }; const over = Math.abs(l - c.lane - c.off), need = over * 2.2 + 1.4; if (over > 0.45 && gap < need && gap > -1.5 && (c.v < 0 || gap < over * 1.25 + 0.7)) { /* Too close to swing out: back up a little first. */ const back = !list.some((o) => o.s < c.s && o.s + o.L > c.s - NOSE - 0.9 && Math.abs(o.l - c.lane - c.off) < o.W + HALF + 0.3) && c.s > 1; return back ? { want: 0, back: true, skip: what } : { want: 0 }; }
  return { want: Math.min(want, gap < 14 ? 6.5 : 9, over > 0.45 ? Math.max(1.6, (gap - 1) * 0.9) : 99), off: l - c.lane, skip: what };
}
/** The car in front is backing up to get out, and needs the room. */
export function nudged(t: Traffic, c: Car): boolean { if (c.turn || c.s < 1) return false; for (const o of t.cars) if (o.v < -0.1 && o.a === c.a && o.b === c.b && !o.turn && o.s > c.s && o.s - c.s < 7.6 && Math.abs(o.lane + o.off - c.lane - c.off) < 2) return !t.cars.some((p) => p !== c && p.a === c.a && p.b === c.b && !p.turn && p.s < c.s && c.s - p.s < 5.4 && Math.abs(p.lane + p.off - c.lane - c.off) < 2); return false; }
export const slow = (d: number): number => Math.sqrt(clamp(d, 0, 200) * 4.6);
type Dot = { x: number; z: number; h: number };
const meet = (a: Dot[], b: Dot[]): boolean => { for (const p of a) for (const q of b) { const dx = q.x - p.x, dz = q.z - p.z; if (Math.abs(dx) > 5 || Math.abs(dz) > 5) continue; for (const i of [1.3, -1.3]) for (const j of [1.3, -1.3]) if (Math.hypot(dx + Math.sin(q.h) * j - Math.sin(p.h) * i, dz + Math.cos(q.h) * j - Math.cos(p.h) * i) < 2.15) return true; } return false; };
/** Worked out once for each car, a few times a second. */
const ways = new WeakMap<Car, { t: number; n: number; l: Dot[] }>(); function way(t: Traffic, c: Car): Dot[] { const w = ways.get(c); if (w && t.t - w.t < 0.1 && t.t >= w.t && w.n === c.b) return w.l; const l = t.across(c); ways.set(c, { t: t.t, n: c.b, l }); return l; }
/** Whether this car should let somebody else through the crossing first. `line`: it has not gone in yet. */
export function yields(t: Traffic, c: Car, line: boolean): boolean {
  const n = c.b; if (!t.cars.some((o) => o !== c && Math.abs(o.x - c.x) < 45 && Math.abs(o.z - c.z) < 45 && (o.b === n || o.a === n))) return false; const me = way(t, c); let give = false; for (const o of t.cars) {
    if (o === c || o.kn || o.doing === 'gone' || o.doing === 'halt' || o.doing === 'flee' || Math.abs(o.x - c.x) > 45 || Math.abs(o.z - c.z) > 45) continue; const inside = o.turn > 0 && o.b === n;
    if (inside) { if ((line || c.turn < o.turn - 0.02 || (Math.abs(c.turn - o.turn) <= 0.02 && c.id > o.id)) && meet(me, way(t, o))) { give = true; break; } }
    // Nobody goes in unless there is room to come out again.
    else if (line && o.a === n && o.b === c.next && !o.turn && o.s < 7 && o.v < 1.5 && Math.abs(o.lane + o.off - t.exit(c)) < 1.8) { give = true; break; }
    // Turning left waits for whoever is coming the other way and going straight on.
    else if (line && !o.turn && o.b === n && o.a !== c.a && o.ran === n && o.v > 3 && t.span(o.a, o.b).len - o.s < 4 + o.v * 1.5 && Math.cos(o.h - c.h) < -0.7 && Math.sin(t.bearing(n, c.next) - c.h) > 0.5 && meet(me, way(t, o))) { give = true; break; }
  } return give;
}
