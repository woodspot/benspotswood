// Everything that moves: cars and walkers on their rails, the officer and the patrol car, and chases.
import { type City } from './city';
import { paved } from './outskirts';
import { CARS, MPH, clamp, pick, type CarId, type OffenseId, type Rand, type Weather } from './data';
import type { Person, Ride } from './folk';
import { roll, type Roll } from './tires';
import { ground, soar, type Landing, type Slab } from './stunt';
import { bay, detour, nudged, room, slow, spoiled, stopped, yields, type Bay, type Detour } from './manners';
import { keep, type Room } from './rooms';
import { PARK, WEAK, clash, hullOf, inertia, massOf, parkedCar, scrub, topple, tumble, type Body, type Fall, type Knock } from './wreck';

export type Doing = 'go' | 'hunt' | 'race' | 'pull' | 'halt' | 'flee' | 'block' | 'wreck' | 'gone';
/** Something that follows the streets: a stretch from crossing a to b, then a curve onto the next. */
export interface Rail { a: number; b: number; s: number; turn: number; next: number; lane: number; off: number; path: number[]; /** Nose turned to the right of the street, while it moves over. */ veer?: number }
export interface Car extends Rail {
  /** Where it means to stop, once told to pull over. */ bay?: Bay; /** What it is going round. */ by?: Detour;
  /** How dented it is, and on which side: 0 is the front, and it turns toward the driver's door. */ dent?: number; side?: number;
  /** How long it has been waiting for the patrol car to move. */ shy?: number; /** When it looks for a place to stop again. */ seek?: number; /** How long it has let others through a crossing. */ give?: number; think?: number; yes?: boolean; /** Knocked off its line, and sliding. */ kn?: Knock; /** How far it still is from its line after that. It steers back as it drives on. */ slew?: { x: number; z: number; h: number }; /** Which parked car this was. */ lot?: number; /** How far the front wheels are turned. */ tack?: number; /** Too broken to drive on. */ dead?: boolean;
  id: number; who: Person; ride: Ride; police: boolean; x: number; z: number; h: number; v: number; doing: Doing; want: number; waits: number; ran: number; sure: number; drunk: boolean; onPhone: boolean; stolen: boolean; urgent: boolean; load: string; from: string; to: string; goal: number;
  seen: Partial<Record<OffenseId, number>>; /** The speed limit where it was seen speeding. */ zone: number; watch: number; top: number; checked: boolean; hold: number; shake: number; nerve: number; flat: boolean; lost: number; brake: boolean; keep: boolean; age: number; told: Set<string>; wob: number; tag: string; /** No seat belt, no headlights, or a mattress on the roof held on by an arm out of the window. */ bare?: boolean; dark?: boolean; strap?: boolean; /** Caught by the radar. */ trap?: boolean; /** A police car on patrol, driving like anybody else until it sees something. */ beat?: boolean; /** A police car that is after the player, which steers for itself. */ free?: Hunt; /** Painted a color that no factory has. */ coat?: number;
}
/** What a police car that steers for itself has in mind. */
export interface Hunt { /** Crossings still to go through. */ way: number[]; think: number; /** How far to the side it is passing something. */ side: number; stuck: number; back: number; /** Its place in the pack: behind, beside or in front. */ n: number; /** It can see straight to where it is going. */ near?: boolean; /** Where it is looking, after losing sight of them. */ seek?: { x: number; z: number }; /** Its officer is out on foot. */ out?: boolean; /** How often it got stuck. */ fails?: number }
export interface Walker extends Rail { id: number; who: Person; x: number; z: number; h: number; v: number; doing: 'walk' | 'stand' | 'run' | 'down' | 'gone'; wind: number; keep: boolean; kind: 'person' | 'goat'; tag: string; step: number; pose: number; scare: number; /** after: running at the player instead of away. stroll: in no hurry, and never leaves. */ mind?: 'after' | 'stroll'; /** Running somewhere else than at the player, and how fast. */ to?: { x: number; z: number }; pace?: number; /** How high off the ground: on the roof of a car. */ up?: number; /** How far it has stepped aside for a stopped car. */ px?: number; pz?: number }
export interface Inputs { steer: number; gas: number; hand: boolean; mx: number; mz: number; run: boolean; lift: number; /** Steered with keys, which only know all or nothing. */ keys?: boolean; /** The trigger. */ fire?: boolean; /** With the fire hose out: which way it points, how high, and whether it is on. */ aimH?: number; aimP?: number; spray?: boolean; /** Working with the hands: which way, and whether they hold on. */ px?: number; py?: number; grab?: boolean }
export interface Me { /** Off the ground: how high, how fast upward, and how far the nose points up. */ y?: number; vy?: number; tilt?: number; x: number; z: number; h: number; v: number; vx: number; vz: number; steer: number; foot: boolean; fx: number; fz: number; fh: number; fv: number; step: number; wind: number; lights: boolean; siren: boolean; hurt: number; slip: number; brake: boolean; /** How fast it is turning to the right, and which way its weight is thrown. */ spin?: number; gx?: number; gy?: number; /** Where the last dent was. */ side?: number; walkTo: { x: number; z: number; then: () => void } | null; /** Up in the helicopter, and where. */ air: boolean; ax: number; az: number; /** What the player drives, if it is not the patrol car. */ ride?: { type: CarId; own?: boolean }; /** Which way to keep facing on foot, whichever way they walk. */ hold?: number }
export interface Block { x: number; z: number; h: number; t: number; a: number; b: number; used: boolean; /** The cars standing across the road are real ones. */ real?: boolean }
export type Bang = { x: number; z: number; hard: number; what: 'wall' | 'car' | 'flee' | 'walker' | 'spikes' | 'prop' | 'other' | 'air'; fault?: boolean; kind?: string; /** It was a police car. */ cop?: boolean };
/** The owner of a parked car, who is somewhere else. */
const NOBODY = { id: -1, name: 'Nobody' } as unknown as Person;

const WALK = 1.9, G = 9.8;
/** Which side of a car heading h something at dx, dz is on. */
const side = (h: number, dx: number, dz: number): number => Math.atan2((dx * Math.cos(h) - dz * Math.sin(h)) * 1.6, dx * Math.sin(h) + dz * Math.cos(h));
export class Traffic {
  /** Ramps, and big things to jump over. */ ramps: Slab[] = []; crates: Slab[] = []; /** The ramp the car is on, where it took off, and how it came down. */ ramp: Slab | null = null; from = { x: 0, z: 0, hit: false }; landed: Landing | null = null; /** Inside a building. */ room: Room | null = null;
  /** Somebody else moves the player: a boat, for one. */ helm: ((dt: number, i: Inputs) => void) | null = null;
  /** How much longer than usual the player can run. */ lungs = 1;
  /** The car on the hook of the tow truck. rev: hooked by its back. rope: how much cable is still out. up: how far its end is off the ground. It is not in cars. */ tow: { c: Car; rev: boolean; rope: number; up: number } | null = null;
  cars: Car[] = []; walkers: Walker[] = []; blocks: Block[] = []; me: Me; t = 0; id = 1; hour = 12; weather: Weather = 'clear'; bangs: Bang[] = []; ranNear: Car[] = []; private busy = new Map<number, [number, number]>(); /** Streets under water, an area with no power, and a place everybody is driving to. */ pools: { x0: number; z0: number; x1: number; z1: number }[] = []; dead: { x: number; z: number; r: number } | null = null; magnet: { x: number; z: number } | null = null; /** The car is driving itself, so knocks cost nothing. */ easy = false; /** Tires that slide, weight that moves, and damage that is felt. */ real = false; private rolling: Roll = { f: 0, l: 0, w: 0, ax: 0, ay: 0, slip: 0 }; quick = 1; grip = 0; bar = 1; legs = 1;
  constructor(public city: City, public r: Rand) { const p = city.places[0], c = city.curb(p.x, p.z), A = city.nodes[c.a], e = city.edge(c.a, c.b)!, lane = e.wide ? 2.2 : 2.1, x = e.x ? p.x : A.x - lane, z = e.x ? A.z + lane : p.z; this.me = { x, z, h: e.x ? Math.PI / 2 : 0, v: 0, vx: 0, vz: 0, steer: 0, foot: false, fx: p.x, fz: p.z, fh: 0, fv: 0, step: 0, wind: 1, lights: false, siren: false, hurt: 0, slip: 0, brake: false, walkTo: null, air: false, ax: 0, az: 0 }; }
  /** Where the player is, in the car or on foot. */
  get here(): { x: number; z: number } { const m = this.me; if (this.room) return this.room.door; return m.air ? { x: m.ax, z: m.az } : m.foot ? { x: m.fx, z: m.fz } : m; }
  /** A car the other units have been sent to stop, and a helicopter standing in the road. */
  /** What has been knocked over, and a count that changes whenever that does. */ falls: Fall[] = []; stir = 0; private tidy = 5;
  quarry: Car | null = null; /** A police car with its siren on that is not the player's, and who drives the ones after the player. */ wail: Car | null = null; chaser: ((c: Car, dt: number) => void) | null = null; parked: { x: number; z: number } | null = null;
  far(o: { x: number; z: number }): number { const h = this.here; return Math.hypot(o.x - h.x, o.z - h.z); }

  // ── Rails ──────────────────────────────────────────────────────
  /** What has stopped for good, and how long the player's car has stood still. */ fixed: Set<object> = new Set(); idle = 0;
  span(a: number, b: number): { len: number; dx: number; dz: number; m0: number; m1: number } { const A = this.city.nodes[a], B = this.city.nodes[b], dx = Math.sign(B.x - A.x), dz = Math.sign(B.z - A.z), m0 = (dx ? A.hx : A.hz) + 3.6, m1 = (dx ? B.hx : B.hz) + 3.6; return { len: Math.abs(B.x - A.x) + Math.abs(B.z - A.z) - m0 - m1, dx, dz, m0, m1 }; }
  private spot(a: number, b: number, s: number, lane: number): [number, number, number] { const A = this.city.nodes[a], q = this.span(a, b), k = q.m0 + s; return [A.x + q.dx * k - q.dz * lane, A.z + q.dz * k + q.dx * lane, Math.atan2(q.dx, q.dz)]; }
  private laneOf(a: number, b: number, k: number): number { const e = this.city.edge(a, b); return e?.wide ? (k > 0 ? 5.5 : 2.1) : 2.0; }
  /** Put something where its rail says, and turn it the right way. */
  private place(m: Rail & { x: number; z: number; h: number; slew?: { x: number; z: number; h: number } }, side = 0): void { this.line(m, side); if (m.veer) m.h -= m.veer; const o = m.slew; if (o) { m.x += o.x; m.z += o.z; m.h += o.h; } }
  /** Move over the way a car has to: turn the nose, roll across, and straighten up. It takes room, so a car that stands still stays where it is. */
  private drift(c: Car, off: number, dt: number, side = 2.6, grip = 3.6, crawl = 0): void {
    const e = off - c.off, v = Math.max(c.v, crawl), was = c.veer ?? 0, bend = Math.min(0.17, grip / (v * v + 0.01)), aim = Math.sign(e) * Math.min(0.42, side / Math.max(v, 1), Math.sqrt(1.3 * bend * Math.abs(e)), Math.abs(e) / 2.5), step = bend * v * dt, d = clamp(aim - was, -step, step);
    c.veer = Math.abs(was + d) < 0.002 && Math.abs(e) < 0.02 ? 0 : was + d; c.off += Math.sin(c.veer) * v * dt; c.tack = (c.tack ?? 0) + ((v > 0.2 ? Math.atan(d / (v * dt + 1e-6) * 2.7) : c.tack ?? 0) - (c.tack ?? 0)) * Math.min(1, dt * 7);
  }
  private line(m: Rail & { x: number; z: number; h: number }, side: number): void {
    if (!m.turn) { [m.x, m.z, m.h] = this.spot(m.a, m.b, m.s, m.lane + m.off); return; }
    const q = this.span(m.a, m.b), l2 = this.nextLane(m, side), [x0, z0, h0] = this.spot(m.a, m.b, q.len, m.lane + m.off), [x1, z1, h1] = this.spot(m.b, m.next, 0, l2 + m.off * 0.3), t = Math.min(1, m.turn), same = Math.abs(Math.sin(h1 - h0)) < 0.1, cx = same ? (x0 + x1) / 2 : q.dx ? x1 : x0, cz = same ? (z0 + z1) / 2 : q.dx ? z0 : z1, u = 1 - t;
    m.x = u * u * x0 + 2 * u * t * cx + t * t * x1; m.z = u * u * z0 + 2 * u * t * cz + t * t * z1; const vx = 2 * u * (cx - x0) + 2 * t * (x1 - cx), vz = 2 * u * (cz - z0) + 2 * t * (z1 - cz); if (Math.hypot(vx, vz) > 0.01) m.h = Math.atan2(vx, vz);
  }
  /** The way across a crossing that is still to go, as a row of spots, and the lane it comes out in. */
  across(c: Car): { x: number; z: number; h: number }[] { const l: { x: number; z: number; h: number }[] = [], p = { a: c.a, b: c.b, s: c.s, turn: 0, next: c.next, lane: c.lane, off: c.off, path: c.path, x: 0, z: 0, h: 0 }; for (let k = 0; k <= 6; k++) { const u = Math.max(0.01, c.turn) + (1 - c.turn) * k / 6; p.turn = u; this.line(p, 0); l.push({ x: p.x, z: p.z, h: p.h }); } return l; }
  private polite(c: Car, line: boolean, dt: number): boolean { if ((c.think = (c.think ?? 0) - dt) > 0) return !!c.yes; c.think = 0.09; return c.yes = yields(this, c, line); }
  exit(c: Car): number { return this.nextLane(c, 0); }
  private nextLane(m: Rail, side: number): number { if (side) { const e = this.city.edge(m.b, m.next); return Math.sign(m.lane || 1) * ((e?.half ?? 5.5) + WALK); } return this.laneOf(m.b, m.next, (m.lane > 3 ? 1 : 0)); }
  private turnLen(m: Rail, side: number): number { const q = this.span(m.a, m.b), l2 = this.nextLane(m, side), [x0, z0] = this.spot(m.a, m.b, q.len, m.lane), [x1, z1] = this.spot(m.b, m.next, 0, l2); return Math.max(2, Math.hypot(x1 - x0, z1 - z0) * 1.12); }
  /** 0 stop, 1 go, 2 about to change. x: going east or west. */
  /** Whether the signals at a crossing are working. */
  works(n: { x: number; z: number; signal: boolean }): boolean { const d = this.dead; return n.signal && !(d && Math.hypot(n.x - d.x, n.z - d.z) < d.r); }
  swim(x: number, z: number): boolean { for (const p of this.pools) if (x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1) return true; return false; }
  signal(n: number, x: boolean): number { const t = (this.t + n * 7.3) % 27; return x ? (t < 11.5 ? 1 : t < 13.5 ? 2 : 0) : t < 13.5 ? 0 : t < 25 ? 1 : 2; }

  // ── Making and removing ────────────────────────────────────────
  add(who: Person, ride: Ride, a: number, b: number, s: number, goal: number, more: Partial<Car> = {}): Car {
    const path = this.city.route(b, goal), c: Car = { id: this.id++, who, ride, police: false, a, b, s: clamp(s, 0, this.span(a, b).len), turn: 0, next: path[1] ?? this.any(a, b), lane: this.laneOf(a, b, this.r() < 0.5 ? 1 : 0), off: 0, path: path.slice(1), x: 0, z: 0, h: 0, v: 7, doing: 'go', want: 0, waits: 0, ran: -1, sure: 0, drunk: false, onPhone: false, stolen: false, urgent: false, load: '', from: '', to: '', goal, seen: {}, zone: 30, watch: 0, top: 0, checked: false, hold: 0, shake: 0, nerve: 100, flat: false, lost: 0, brake: false, keep: false, age: 0, told: new Set(), wob: this.r() * 9, tag: '', ...more };
    this.place(c); this.cars.push(c); return c;
  }
  walk(who: Person, a: number, b: number, s: number, lane: number, more: Partial<Walker> = {}): Walker { const e = this.city.edge(a, b)!, w: Walker = { id: this.id++, who, a, b, s, turn: 0, next: 0, lane: Math.sign(lane) * (e.half + WALK), off: (this.r() - 0.5) * 1.1, path: [], x: 0, z: 0, h: 0, v: 1.2 + this.r() * 0.5, doing: 'walk', wind: 1, keep: false, kind: 'person', tag: '', step: this.r() * 6, pose: 0, scare: 0, ...more }; w.next = this.corner(w); if (w.doing !== 'stand') this.place(w, 1); this.walkers.push(w); return w; }
  /** Send somebody who was standing about off along the sidewalk. */
  home(w: Walker): void { this.bolt(w); w.doing = 'walk'; w.keep = false; w.v = 1; w.mind = undefined; w.next = this.corner(w); }
  /** Somebody standing still at a spot. */
  stand(who: Person, x: number, z: number, h: number, tag = ''): Walker { return this.walk(who, 0, 1, 0, 1, { doing: 'stand', x, z, h, v: 0, keep: true, tag }); }
  any(a: number, b: number): number { const l = this.city.nodes[b].to.filter((n) => n !== a); return l.length ? pick(this.r, l) : a; }
  private corner(w: Rail): number { const N = this.city.nodes[w.b], A = this.city.nodes[w.a], dx = Math.sign(N.x - A.x), dz = Math.sign(N.z - A.z), s = Math.sign(w.lane), to = (x: number, z: number) => N.to.find((n) => Math.sign(this.city.nodes[n].x - N.x) === x && Math.sign(this.city.nodes[n].z - N.z) === z), round = to(-dz * s, dx * s), on = to(dx, dz); return this.r() < 0.2 && on !== undefined ? on : round ?? on ?? w.a; }
  /** Some crossing for a car to head for: anywhere in the old town, or not too far off in the west. */
  private anywhere(): number { const h = this.here; if (h.x > -1036) return Math.floor(this.r() * this.city.born); const l = this.city.crossings(h.x, h.z, 900); return l.length ? pick(this.r, l).id : 0; }
  private escape(w: Rail): number { const h = this.here, l = this.city.nodes[w.b].to.filter((n) => n !== w.a); return l.length ? l.reduce((p, n) => { const v = (k: number) => Math.hypot(this.city.nodes[k].x - h.x, this.city.nodes[k].z - h.z); return v(n) > v(p) ? n : p; }) : w.a; }
  /** Start running: from standing still, along the nearest street. */
  bolt(w: Walker): void { const c = this.city.curb(w.x, w.z), h = this.here, m0 = this.span(c.a, c.b).m0, N = this.city.nodes; w.a = c.a; w.b = c.b; w.lane = this.city.edge(c.a, c.b)!.half + WALK; w.off = 0; w.s = clamp(c.s - m0, 0, this.span(c.a, c.b).len); if (Math.hypot(N[c.b].x - h.x, N[c.b].z - h.z) < Math.hypot(N[c.a].x - h.x, N[c.a].z - h.z)) { w.s = this.span(c.a, c.b).len - w.s; [w.a, w.b] = [w.b, w.a]; w.lane = -w.lane; } w.turn = 0; w.next = this.escape(w); w.doing = 'run'; w.keep = true; w.v = 2; w.scare = 0; }
  /** Street and side away from the player, for things to appear out of sight. */
  away(min: number, max: number): { a: number; b: number; s: number } | null { const h = this.here, N = this.city.nodes, es = this.city.roadsNear(h.x, h.z, max).filter((e) => Math.max(0, N[e.a].x - h.x, N[e.b].x - h.x, h.x - Math.max(N[e.a].x, N[e.b].x)) < max && Math.max(0, Math.min(N[e.a].z, N[e.b].z) - h.z, h.z - Math.max(N[e.a].z, N[e.b].z)) < max); if (!es.length) return null; for (let k = 0; k < 30; k++) { const e = pick(this.r, es), [a, b] = this.r() < 0.5 ? [e.a, e.b] : [e.b, e.a], q = this.span(a, b), s = this.r() * Math.max(1, q.len - 12) + 4, [x, z] = this.spot(a, b, s, 2), d = Math.hypot(x - h.x, z - h.z); if (d > min && d < max && !this.cars.some((c) => Math.hypot(c.x - x, c.z - z) < 12)) return { a, b, s }; } return null; }
  get chased(): Car | undefined { return this.cars.find((c) => c.doing === 'flee'); }

  // ── One step of the world ──────────────────────────────────────
  step(dt: number, i: Inputs): void {
    this.t += dt; this.idle = Math.abs(this.me.v) < 0.5 ? this.idle + dt : 0; this.fixed = stopped(this); if (this.me.air) this.me.v = 0; else if (this.helm) this.helm(dt, i); else if (this.me.foot) this.onFoot(dt, i); else if (this.me.vy !== undefined) soar(this, dt, i.steer); else { this.drive(dt, i); if (this.ramps.length) ground(this); }
    for (const c of this.cars) { c.age += dt; if (c.slew) { const k = Math.exp(-c.v * dt / 5); c.slew.x *= k; c.slew.z *= k; c.slew.h *= k; if (Math.abs(c.slew.x) + Math.abs(c.slew.z) + Math.abs(c.slew.h) < 0.03) c.slew = undefined; } if (c.kn) this.slide(c, dt); else if (c.doing === 'flee') this.flee(c, dt); else if (c.doing === 'hunt') { if (c.police && this.chaser) this.chaser(c, dt); else this.hunt(c, dt); } else if (c.doing === 'race') this.race(c, dt); else if (c.police && !c.beat) this.helper(c, dt); else if (c.doing !== 'block' && c.doing !== 'wreck' && c.doing !== 'gone') this.civil(c, dt); else c.v = 0; c.shake = Math.max(0, c.shake - dt * 1.5); }
    for (const w of this.walkers) this.stroll(w, dt); this.touch(); this.settle(dt); for (const b of this.blocks) b.t -= dt; this.blocks = this.blocks.filter((b) => b.t > 0 || this.far(b) < 70);
    this.cars = this.cars.filter((c) => c.doing !== 'gone'); this.walkers = this.walkers.filter((w) => w.doing !== 'gone');
  }
  /** Speed along the rail. Returns true when a crossing has just been passed. */
  private roll(m: Rail & { v: number }, dt: number, side = 0): boolean {
    if (!m.turn) { const q = this.span(m.a, m.b); m.s += m.v * dt; if (m.s >= q.len) { m.turn = 1e-4 + (m.s - q.len) / this.turnLen(m, side); } return false; }
    m.turn += m.v * dt / this.turnLen(m, side); if (m.turn < 1) return false; const e = this.nextLane(m, side); m.s = (m.turn - 1) * this.turnLen(m, side); m.lane = e; m.off *= 0.3; m.a = m.b; m.b = m.next; m.turn = 0; return true;
  }
  /** How far it is to the nearest thing in front. */
  private ahead(c: { x: number; z: number; h: number; id: number }, look: number, wide = 1.75, skip?: Set<object>): number {
    const sx = Math.sin(c.h), sz = Math.cos(c.h); let best = 1e9; const test = (x: number, z: number, half: number, more = 0) => { const dx = x - c.x, dz = z - c.z, f = dx * sx + dz * sz; if (f < 0.5 || f > look + 6) return; if (Math.abs(dx * -sz + dz * sx) < wide + more) best = Math.min(best, f - half - 2.4); };
    for (const o of this.cars) if (o.id !== c.id && !skip?.has(o) && Math.abs(o.x - c.x) < 45 && Math.abs(o.z - c.z) < 45) test(o.x, o.z, 2.4, /* A car at an angle takes up more of the lane. */ Math.min(0.9, Math.abs(Math.sin(o.h - c.h)) * 2)); if (!skip?.has(this.me)) test(this.me.x, this.me.z, hullOf(this.me).nose); if (this.me.foot) test(this.me.fx, this.me.fz, 0.6); if (this.parked) test(this.parked.x, this.parked.z, 2.6); if (this.tow && this.tow.c.id !== c.id) test(this.tow.c.x, this.tow.c.z, 2.4); for (const w of this.walkers) if (Math.abs(w.x - c.x) < 30 && Math.abs(w.z - c.z) < 30) test(w.x, w.z, 0.5); for (const b of this.blocks) { const dx = Math.sin(b.h) * 3, dz = Math.cos(b.h) * 3; test(b.x + dx, b.z + dz, 1.5); test(b.x - dx, b.z - dz, 1.5); } return best;
  }
  private civil(c: Car, dt: number): void {
    const e = this.city.edge(c.a, c.b)!, q = this.span(c.a, c.b), m = this.me, wet = this.weather === 'rain' ? 0.9 : 1, lim = e.limit / MPH; let want = lim * (c.urgent ? 1.45 : c.who.fast) * wet * (c.drunk ? 0.8 : 1), off = 0, aside = false; c.wob += dt; if (this.pools.length && this.swim(c.x, c.z)) want = Math.min(want, 4.2);
    if (c.doing === 'halt') { c.v = 0; c.brake = true; if (c.hold > 0 && (c.hold -= dt) <= 0) c.doing = 'go'; return; }
    const togo = q.len - c.s;
    if (c.turn) want = Math.min(want, Math.abs(Math.sin(this.bearing(c.b, c.next) - this.bearing(c.a, c.b))) > 0.5 ? 6.5 : 11);
    else {
      const N = this.city.nodes[c.b]; if (togo < (e.limit > 45 ? 95 : 34) && c.ran !== c.b) {
        const on = this.works(N), g = on ? this.signal(N.id, q.dx !== 0) : 0, reach = c.v * c.v / 9; if (on && (g === 1 || (g === 2 && togo < reach))) { if (togo < 2) c.ran = c.b; }
        else if (on) { if (c.sure !== -c.b - 9 && c.doing === 'go') { c.waits = this.r() < (c.urgent ? 0.8 : c.who.rush * (this.quietAt(N.id, c) ? 1 : 0)) ? 1 : 0; c.sure = -c.b - 9; } if (c.waits === 1 && c.doing === 'go') { want = Math.min(want, 12); if (togo < 1.5) { c.ran = c.b; c.waits = 0; if (g === 0) this.caught(c, 'red'); } } else want = Math.min(want, Math.sqrt(Math.max(0, togo - 1.2) * 7)); }
        else if (N.to.length > 2 || c.doing === 'pull') { const roller = c.who.rush > 0.25 || c.urgent, b = this.busy.get(N.id), free = !b || b[0] === c.id || b[1] < this.t; want = Math.min(want, Math.max(roller ? 6 : 0, Math.sqrt(Math.max(0, togo - 1) * 6))); if (togo < 1.8 && (c.v < 0.6 || roller) && (free || roller)) { this.busy.set(N.id, [c.id, this.t + 2.6]); c.ran = c.b; if (roller) this.caught(c, 'stop'); want = 5; } else if (togo < 1.8 && c.v < 0.6) want = 0; } else c.ran = c.b;
      } if (c.ran === c.b && togo < (e.limit > 45 ? 95 : 34)) want = Math.max(want, 5); if (togo < 2 + c.v * c.v / 12 && togo > c.v * c.v / 20 - 0.3 && (c.give ?? 0) < 14 && this.polite(c, true, dt)) { c.give = (c.give ?? 0) + dt; want = Math.min(want, Math.sqrt(Math.max(0, togo - 0.5) * 6)); if (togo < 0.9) want = 0; } else if (togo > 6) c.give = 0;
      const bend = Math.abs(Math.sin(this.bearing(c.b, c.next) - this.bearing(c.a, c.b))) > 0.5; if (bend) want = Math.min(want, Math.sqrt(42 + Math.max(0, togo) * 7));
    }
    /* In the crossing: whoever is further along goes first, but nobody waits for ever. */ if (c.turn && (c.give ?? 0) < 4 && this.polite(c, false, dt)) { c.give = (c.give ?? 0) + dt; want = 0; }
    // Told to pull over: look for a clear spot, on the next street if there is none on this one.
    if (c.doing === 'pull' && (c.sure += dt) > 0.7) {
      want = Math.min(want, 9); if (c.turn) c.bay = undefined; else { if (c.bay && (c.bay.a !== c.a || c.bay.b !== c.b || (c.bay.s - c.s > 5 && spoiled(this, c)))) c.bay = undefined; if (!c.bay && (c.seek = (c.seek ?? 0) - dt) <= 0) { c.seek = 0.25; c.bay = bay(this, c) ?? undefined; } const y = c.bay;
        if (y) { const d = y.s - c.s, near = d < 15; if (near && (Math.abs(c.off - y.off) < 0.6 || room(this, c, c.lane + y.off))) off = y.off; const set = Math.abs(c.off - y.off) < 0.3 && Math.abs(c.veer ?? 0) < 0.05; want = Math.min(want, near ? 6.5 : 9, slow(d)); if (!set && near) want = Math.max(want, 1.8); if (d < 0.5 && set) { c.doing = 'halt'; c.v = 0; c.hold = 0; c.bay = undefined; this.place(c); return; } if (d < -2.5) c.bay = undefined; } }
    }
    // A siren: everybody on this street pulls to the right and stops, and nobody drives into a crossing that the patrol car is heading for.
    const loud: { x: number; z: number; h: number; v: number } | null = m.siren && m.lights && !m.foot && !m.air ? m : this.wail; if (loud && c.doing === 'go') {
      const s = Math.sin(loud.h), k = Math.cos(loud.h), dx = c.x - loud.x, dz = c.z - loud.z, f = dx * s + dz * k, l = -dx * k + dz * s, way = Math.cos(c.h - loud.h), reach = (46 + Math.abs(loud.v) * 2.5) * (0.85 + (c.id % 4) * 0.1), line = Math.sqrt(Math.max(0, togo - 1.2) * 7);
      if (c.turn) { if (f > -10 && f < reach && Math.abs(l) < 16) want = Math.max(want, 9); }
      else if (Math.abs(way) > 0.6) { if (f > -6 && f < reach && Math.abs(l) < 14) { off = this.beside(c) ? c.off : e.wide ? 6.5 - c.lane : e.park ? 0.6 : 2.3; want = c.ran === c.b && togo < 0.4 + c.v * c.v / 17 ? Math.max(want, 7) : Math.min(want, line, c.s < 4 || Math.abs(off - c.off) > 0.35 || Math.abs(c.veer ?? 0) > 0.08 ? 4 : 0); aside = Math.abs(off - c.off) > 0.3; /* Nobody noses in next to the car in front of them. */ for (const o of this.cars) if (o !== c && o.a === c.a && o.b === c.b && !o.turn && o.s > c.s && o.s - c.s < 14 && Math.abs(o.lane + o.off - c.lane - c.off) < 2.7) want = Math.min(want, Math.sqrt(Math.max(0, o.s - c.s - 5.6) * 6)); } }
      else if (togo > 0.4 + c.v * c.v / 17) { const N = this.city.nodes[c.b], nx = N.x - loud.x, nz = N.z - loud.z, nf = nx * s + nz * k; if (nf > -7 && nf < reach && Math.abs(-nx * k + nz * s) < 11) want = Math.min(want, line); }
    }
    const wail = !!loud && Math.hypot(c.x - loud.x, c.z - loud.z) < 90, by = !wail || c.doing === 'pull' ? detour(this, c, want) : { want } as ReturnType<typeof detour>; want = by.want; if (by.off !== undefined) off = by.off; else if (c.doing === 'pull' && c.bay === undefined && !c.turn) off = 0;
    if (by.back || (c.v < 0.3 && nudged(this, c))) { c.brake = false; c.v = Math.max(-1.5, c.v - 3 * dt); c.veer = (c.veer ?? 0) * Math.exp(-dt * 2); c.s = Math.max(0.5, c.s + c.v * dt); this.place(c); return; }
    const tight = aside ? 0.9 : 1.6, gap = this.ahead(c, 6 + c.v * 1.7, aside ? 1.9 : by.skip ? 1.7 : 1.85, by.skip); if (gap < 40) want = Math.min(want, Math.max(0, gap < tight ? 0 : Math.max(aside ? 1.2 : 0, Math.sqrt(gap * 6.5) - 1))); if (c.v < 0.4 && gap < 3) { c.hold -= dt; if (c.hold < -9 && this.far(c) > 40) { c.s += 0; c.hold = 0; if (!c.keep) c.doing = 'gone'; } } else if (c.hold < 0) c.hold = 0;
    // Nobody drives into the player's car if they can help it.
    let slam = 8.5; if (!m.foot && !m.air && want > 0 && Math.abs(c.x - m.x) < 24 && Math.abs(c.z - m.z) < 24) { const T = this.meets(c); c.shy = T && c.v < 0.4 && Math.abs(m.v) < 0.8 ? (c.shy ?? 0) + dt : T ? c.shy : 0; if (T && !(by.skip?.has(m) && Math.abs(m.v) < 0.5) && !((c.shy ?? 0) > 3 && this.berth(c))) { want = Math.min(want, T < 1.1 ? 0 : c.v * 0.5); slam = 13; } }
    if (!c.bay && !c.by && (c.drunk || (c.onPhone && Math.sin(c.wob * 0.35) > 0.2))) off += Math.sin(c.wob * 1.25) * (c.drunk ? 1.25 : 0.7) * Math.min(1, c.v / 6); if (e.park && !c.turn) off = Math.min(off, 0.35);
    c.brake = want < c.v - 0.6 || c.v < 0.3; c.v += clamp(want - c.v, -slam * dt, 3.4 * dt); this.drift(c, off, dt, 2.6, 3.6, /* In a queue there is no room to roll, so it shuffles over slowly. */ aside ? 1.1 : 0); if (this.roll(c, dt)) this.onward(c); this.place(c);
    if (c.doing === 'go' && c.path.length < 1 && !c.turn && c.s > q.len * 0.5 && this.far(c) > 85 && !c.keep) c.doing = 'gone'; if (!c.keep && this.far(c) > 330) c.doing = 'gone';
  }
  /** Where a car will be over the next moments, following its rails round corners, if it carries on as it is going. */
  foresee(c: Car, n: number, gap: number, pace = c.v): { x: number; z: number; h: number }[] {
    const q = { a: c.a, b: c.b, s: c.s, turn: c.turn, next: c.next, lane: c.lane, off: c.off, v: pace, x: c.x, z: c.z, h: c.h, path: c.path, slew: c.slew, veer: c.veer }, o: { x: number; z: number; h: number }[] = [], N = this.city.nodes[c.b], w = this.span(c.a, c.b), stops = !c.turn && c.ran !== c.b && (this.works(N) ? this.signal(N.id, w.dx !== 0) !== 1 : N.to.length > 2);
    for (let k = 0; k < n; k++) { if (stops) q.s = Math.max(c.s, Math.min(w.len - 0.01, q.s + pace * gap)); else if (this.roll(q, gap)) q.next = this.city.nodes[q.b].to.find((t) => t !== q.a) ?? q.a; this.place(q); o.push({ x: q.x, z: q.z, h: q.h }); } return o;
  }
  /** How soon this car would run into the side or the front of the player's car. 0 if it will not. */
  private meets(c: Car): number {
    const m = this.me, H = hullOf(m), rows = m.ride ? H.hit : [1.35, 0, -1.35], touch = (x: number, z: number, h: number, X: number, Z: number) => { const dx = X - x, dz = Z - z, s = Math.sin(h), k = Math.cos(h), ms = Math.sin(m.h), mk = Math.cos(m.h); if (dx * s + dz * k < (m.ride ? -H.nose : -2.2)) return false; for (const a of [1.35, 0, -1.35]) for (const b of rows) if (Math.hypot(dx + ms * b - s * a, dz + mk * b - k * a) < 2.08) return true; return false; };
    if (touch(c.x, c.z, c.h, m.x, m.z)) return 0; const l = this.foresee(c, 10, 0.16, Math.max(c.v, 2)); for (let k = 0; k < l.length; k++) { const T = (k + 1) * 0.16; if (touch(l[k].x, l[k].z, l[k].h, m.x + m.vx * T, m.z + m.vz * T)) return T; } return 0;
  }
  /** After waiting on a patrol car that is not moving: is there at least a little way to go before touching it? */
  private berth(c: Car): boolean { const m = this.me, q = this.foresee(c, 1, 0.5, 2)[0], s = Math.sin(m.h), k = Math.cos(m.h), S = Math.sin(q.h), K = Math.cos(q.h); for (const a of [1.35, 0, -1.35]) for (const b of m.ride ? hullOf(m).hit : [1.35, 0, -1.35]) if (Math.hypot(m.x + s * b - q.x - S * a, m.z + k * b - q.z - K * a) < 1.95) return false; return true; }
  /** Somebody is right next to this car, on its right. */
  private beside(c: Car): boolean { return this.cars.some((o) => { if (o === c || Math.abs(o.x - c.x) > 9 || Math.abs(o.z - c.z) > 9) return false; const s = Math.sin(c.h), k = Math.cos(c.h), dx = o.x - c.x, dz = o.z - c.z, l = -dx * k + dz * s; return Math.abs(dx * s + dz * k) < 5.3 && l > 0.8 && l < 5.2; }); }
  /** A red light is only worth running when nobody is coming. */
  private quietAt(n: number, c: Car): boolean { const N = this.city.nodes[n]; return !this.cars.some((o) => o !== c && Math.hypot(o.x - N.x, o.z - N.z) < 11 && o.v > 2); }
  private caught(c: Car, what: OffenseId): void { const h = this.here, d = this.far(c); if (d < (this.me.air ? 110 : 85) && (this.me.air || this.city.clear(h.x, h.z, c.x, c.z) > 0.97)) { c.seen[what] = this.t; this.ranNear.push(c); } }
  bearing(a: number, b: number): number { const A = this.city.nodes[a], B = this.city.nodes[b]; return Math.atan2(B.x - A.x, B.z - A.z); }
  private onward(c: Car): void { c.bay = undefined; c.by = undefined; c.give = 0; c.sure = c.doing === 'pull' ? c.sure : 0; c.waits = 0; if (c.path[0] === c.a) c.path.shift(); if (c.path[0] === c.b) c.path.shift(); c.next = c.path[0] ?? this.any(c.a, c.b); if (!this.city.edge(c.b, c.next)) c.next = this.any(c.a, c.b); if (c.path.length < 1 && (!c.police || c.beat) && c.doing === 'go' && c.goal >= 0) { c.goal = this.anywhere(); if (c.keep || this.far(c) < 130) { c.path = this.city.route(c.b, c.goal).slice(1); c.next = c.path[0] ?? c.next; } } }

  // ── Chases ─────────────────────────────────────────────────────
  run(c: Car): void { c.doing = 'flee'; c.nerve = 100; c.lost = 0; c.keep = true; c.v = Math.max(c.v, 6); c.path = []; this.plan(c); }
  /** Where a fleeing driver means to go: a few crossings ahead, away from the police. */
  private plan(c: Car): void { while (c.path.length < 5) { const a = c.path.length > 1 ? c.path[c.path.length - 2] : c.path.length ? c.b : c.a, b = c.path[c.path.length - 1] ?? c.b, l = this.city.nodes[b].to.filter((n) => n !== a), h = this.here; if (!l.length) { c.path.push(a); continue; } let best = l[0], top = -1e9; for (const n of l) { const N = this.city.nodes[n], v = Math.hypot(N.x - h.x, N.z - h.z) * 0.35 + this.r() * 90 + (N.to.length > 2 ? 20 : -30) + (Math.cos(this.bearing(a, b) - this.bearing(b, n)) > 0.8 ? 18 : 0) - (c.path.includes(n) ? 60 : 0); if (v > top) { top = v; best = n; } } c.path.push(best); } c.next = c.path[0]; }
  private flee(c: Car, dt: number): void {
    const d = this.far(c), m = this.me, quick = CARS[c.ride.type].quick, tired = 0.62 + 0.38 * c.nerve / 100; let want = (c.turn ? 10.5 : 25.5) * quick * tired * (this.weather === 'rain' ? 0.92 : 1) * (c.drunk ? 0.85 : 1); if (c.flat) want = Math.min(want, 9);
    const q = this.span(c.a, c.b), bend = Math.abs(Math.sin(this.bearing(c.b, c.next) - this.bearing(c.a, c.b))) > 0.5; if (!c.turn && bend) want = Math.min(want, Math.sqrt(110 + Math.max(0, q.len - c.s) * 15) * (0.8 + 0.2 * tired));
    if (d > 110) want *= 0.82; const gap = this.ahead(c, 12 + c.v * 1.3, 1.6); let off = c.lane + c.off > 0 ? 0 : c.off; if (gap < 30) off = c.off > -2.5 ? -c.lane - 1.9 : 0; else if (this.r() < 0.98) off = c.off * 0.97 ** (dt * 60); if (gap < 2 && c.v > 5) { c.v *= 0.72; c.nerve -= 5; c.shake = 1; this.bangs.push({ x: c.x, z: c.z, hard: 5, what: 'flee' }); c.off = -c.lane - 1.9; }
    c.brake = want < c.v - 1; c.v += clamp(want - c.v, -13 * dt, (c.flat ? 3 : 6.2) * dt); if (c.shake > 0) c.v = Math.max(4, c.v - 6 * dt * c.shake); this.drift(c, off, dt, 7, 15); if (this.roll(c, dt)) { c.path.shift(); this.plan(c); } this.place(c); c.h += Math.sin(this.t * 13) * c.shake * 0.16 + (c.flat ? Math.sin(this.t * 6) * 0.05 : 0);
    if (m.air) c.nerve -= d < 50 ? 2.4 * dt : 0; else if (!m.foot && d < 14) c.nerve -= 4.2 * dt; else if (!m.foot && d < 38) c.nerve -= 1.5 * dt; else if (d > 120) c.nerve = Math.min(100, c.nerve + 1.5 * dt); for (const p of this.cars) if (p.police && p.doing !== 'block' && Math.hypot(p.x - c.x, p.z - c.z) < 26) c.nerve -= 1.6 * dt; if (c.v < 3) c.nerve -= 6 * dt;
    for (const b of this.blocks) if (!b.used && Math.hypot(b.x - c.x, b.z - c.z) < 4.5) { b.used = true; c.flat = true; c.nerve -= 42; c.shake = 1; this.bangs.push({ x: c.x, z: c.z, hard: 6, what: 'spikes' }); }
    c.lost = d > 190 ? c.lost + dt : d > 100 && !m.air && this.city.clear(this.here.x, this.here.z, c.x, c.z) < 0.98 ? c.lost + dt * 0.45 : Math.max(0, c.lost - dt * 2); if (c.nerve <= 0) { c.nerve = 0; c.doing = 'halt'; c.v = 0; c.hold = 0; }
  }
  /** Somebody racing: want is how good they are, from about 0.8 to 1.2. */
  private race(c: Car, dt: number): void {
    if (c.hold > 0) { c.hold -= dt; c.v = 0; this.place(c); return; } const q = this.span(c.a, c.b), bend = Math.abs(Math.sin(this.bearing(c.b, c.next) - this.bearing(c.a, c.b))) > 0.5; let want = (c.turn && bend ? 11.5 : 31) * c.want * (this.weather === 'rain' ? 0.92 : 1); if (!c.turn && bend) want = Math.min(want, Math.sqrt(130 + Math.max(0, q.len - c.s) * 16) * c.want);
    const gap = this.ahead(c, 12 + c.v * 1.3, 1.6); let off = c.off * 0.97 ** (dt * 60); if (gap < 32) off = c.off > -2.5 ? -c.lane - 1.9 : 0; if (gap < 2.5 && c.v > 5) c.v = Math.max(4, c.v - 22 * dt); c.brake = want < c.v - 1; c.v += clamp(want - c.v, -13 * dt, 6.6 * c.want * dt); this.drift(c, off, dt, 7, 15);
    if (this.roll(c, dt)) { c.path.shift(); if (!c.path.length) { c.doing = 'go'; c.keep = false; c.goal = this.anywhere(); c.next = this.any(c.a, c.b); } else c.next = c.path[0]; } this.place(c);
  }
  /** Somebody driving after the player, by the shortest way. */
  private hunt(c: Car, dt: number): void {
    const m = this.me, d = this.far(c); c.want = d < 16 ? Math.max(3, Math.abs(m.v) + (d > 9 ? 2.5 : -0.5)) : 24.5; let want = c.turn ? 10 : c.want; const gap = this.ahead(c, 8 + c.v * 1.2, 1.5); if (gap < 25) want = Math.min(want, Math.max(2, gap)); const q = this.span(c.a, c.b); if (!c.turn && Math.abs(Math.sin(this.bearing(c.b, c.next) - this.bearing(c.a, c.b))) > 0.5) want = Math.min(want, Math.sqrt(95 + Math.max(0, q.len - c.s) * 14)); c.brake = want < c.v - 1; c.v += clamp(want - c.v, -12 * dt, 6 * dt);
    const h = this.here, e = this.city.curb(h.x, h.z), N = this.city.nodes, same = !c.turn && ((e.a === c.a && e.b === c.b) || (e.a === c.b && e.b === c.a)), left = same ? (h.x - c.x) * q.dx + (h.z - c.z) * q.dz : 0, back = () => { /* Turn round in the road. */ const was = { x: c.x, z: c.z, h: c.h }; [c.a, c.b] = [c.b, c.a]; c.s = Math.max(0, q.len - c.s); c.off = c.veer = 0; c.path = []; c.next = this.any(c.a, c.b); this.place(c); c.slew = { x: was.x - c.x, z: was.z - c.z, h: Math.atan2(Math.sin(was.h - c.h), Math.cos(was.h - c.h)) }; };
    /* On the same street: pull up beside them, and come back after driving past. */ if (same && Math.abs(m.v) < 4) { if (left < -13) { back(); c.v = Math.min(c.v, 5); } else if (left < 9) c.v = Math.max(0, c.v - 14 * dt); }
    if (this.roll(c, dt) || (!c.path.length && !c.turn)) { const far = (n: number) => { const p = this.city.route(c.b, n); return p.reduce((s, k, i) => (i ? s + Math.hypot(N[k].x - N[p[i - 1]].x, N[k].z - N[p[i - 1]].z) : 0), Math.hypot(N[n].x - h.x, N[n].z - h.z)); }, [n, o] = far(e.a) < far(e.b) ? [e.a, e.b] : [e.b, e.a], p = [...this.city.route(c.b, n).filter((k) => k !== c.b), o].filter((k) => k !== c.b); if (!same && !c.turn && p[0] === c.a) back(); else { c.path = p; c.next = p[0] !== undefined && p[0] !== c.a ? p[0] : this.any(c.a, c.b); } } this.place(c); c.h += Math.sin(this.t * 13) * c.shake * 0.1;
  }
  /** Another patrol car, on its way to help. */
  private helper(c: Car, dt: number): void {
    if (c.doing === 'block' || c.doing === 'halt') { c.v = 0; return; } const t = this.chased ?? this.quarry; if (!t) { c.want = 9; if (this.far(c) > 90) c.doing = 'gone'; } else c.want = Math.hypot(t.x - c.x, t.z - c.z) < 15 ? t.v : 27;
    let want = c.turn ? 10 : c.want; const gap = this.ahead(c, 8 + c.v * 1.2, 1.5); if (gap < 25) want = Math.min(want, Math.max(2, gap)); const q = this.span(c.a, c.b); if (!c.turn && Math.abs(Math.sin(this.bearing(c.b, c.next) - this.bearing(c.a, c.b))) > 0.5) want = Math.min(want, Math.sqrt(100 + Math.max(0, q.len - c.s) * 14)); c.v += clamp(want - c.v, -12 * dt, 7 * dt);
    if (this.roll(c, dt) || (!c.path.length && !c.turn)) { if (t) { const p = this.city.route(c.b, t.path[1] ?? t.b).filter((n) => n !== c.b); c.path = p; c.next = p[0] !== undefined && p[0] !== c.a ? p[0] : this.any(c.a, c.b); } else c.next = this.any(c.a, c.b); } this.place(c);
  }
  /** Set a roadblock with spikes on the road the driver means to take. */
  blockade(c: Car): Block | null { for (let k = 0; k < 3; k++) { const a = k ? c.path[k - 1] : c.b, b = c.path[k]; if (b === undefined) break; const q = this.span(a, b), [x, z, h] = this.spot(a, b, q.len * 0.55, 0); if (Math.hypot(x - c.x, z - c.z) < 55 || this.blocks.some((o) => Math.hypot(o.x - x, o.z - z) < 20)) continue; const o: Block = { x, z, h, t: 50, a, b, used: false }; this.blocks.push(o); return o; } return null; }

  // ── Walkers ────────────────────────────────────────────────────
  private stroll(w: Walker, dt: number): void {
    const m = this.me; if (w.doing === 'stand' || w.doing === 'down') { w.v = 0; if (w.up) return; if (w.kind !== 'goat') this.clear(w, w.doing === 'down' ? 0.5 : 0.25); if (!w.keep && this.far(w) > 100) w.doing = 'gone'; return; }
    const dm = Math.hypot(m.x - w.x, m.z - w.z), f = !m.foot && Math.abs(m.v) > 7 && dm < 9 + Math.abs(m.v) * 0.35; if (f && w.scare <= 0) w.scare = 2; w.scare -= dt;
    if (w.mind === 'after' && w.doing === 'run') { const h = w.to ? this.round(w, w.to, 0.4) : m.foot ? this.here : this.window(m), dx = h.x - w.x, dz = h.z - w.z, d = Math.hypot(dx, dz) || 1; w.v += clamp((d < (w.to ? 0.3 : 1.4) ? 0 : w.pace ?? 5.4) - w.v, -9 * dt, 7 * dt); w.h = Math.atan2(dx, dz); w.x += dx / d * w.v * dt; w.z += dz / d * w.v * dt; w.step += w.v * dt * 2.6; for (let k = 0; k < 2; k++) this.city.bump(w, 0.35); this.clear(w, 0.3); return; }
    if (w.doing === 'run') { const d = this.far(w); w.wind = Math.max(0.35, w.wind - dt * (d < 14 ? 0.035 : 0.014)); const v = (w.kind === 'goat' ? 6.3 : 6.1) * (0.52 + 0.48 * w.wind); w.v += clamp(v - w.v, -6 * dt, 7 * dt); } else w.v += clamp((w.scare > 0 ? 4 : 1.35 + (w.id % 5) * 0.08) - w.v, -4 * dt, 5 * dt);
    w.step += w.v * dt * (w.kind === 'goat' ? 3.4 : 2.6); 
    if (w.doing === 'run' && !w.turn && w.scare < -3) { const h = this.here, dx = h.x - w.x, dz = h.z - w.z, d = Math.hypot(dx, dz); if (d < 9 && (dx * Math.sin(w.h) + dz * Math.cos(w.h)) / d > 0.4) { w.s = Math.max(0, this.span(w.a, w.b).len - w.s); [w.a, w.b] = [w.b, w.a]; w.lane = -w.lane; w.off = -w.off; w.next = this.escape(w); w.scare = 0; } }
    if (this.roll(w, dt, 1)) w.next = w.doing === 'run' ? this.escape(w) : this.corner(w); this.place(w, 1); this.aside(w, dt); if (!w.keep && this.far(w) > 130) w.doing = 'gone';
  }

  /** Which way the player last walked, while facing somewhere else. */ private heading = 0;
  // ── The officer ────────────────────────────────────────────────
  private onFoot(dt: number, i: Inputs): void {
    const m = this.me; let mx = i.mx, mz = i.mz; const go = m.walkTo; if (go && Math.hypot(mx, mz) > 0.35) m.walkTo = null; else if (go) { const dx = go.x - m.fx, dz = go.z - m.fz, d = Math.hypot(dx, dz); if (d < 0.7) { m.walkTo = null; m.fv = 0; go.then(); return; } const aim = { x: go.x, z: go.z }; this.clear(aim, 0.42); const me = { x: m.fx, z: m.fz }, w = this.round(me, aim, 0.42), D = Math.hypot(w.x - m.fx, w.z - m.fz) || 1; mx = (w.x - m.fx) / D; mz = (w.z - m.fz) / D; }
    const l = Math.min(1, Math.hypot(mx, mz)), run = (i.run || (go && Math.hypot(go.x - m.fx, go.z - m.fz) > 5)) && m.wind > 0.05, held = m.hold, top = l * (run ? 7.1 * (0.92 + 0.08 * this.legs) + (this.legs > 1 ? 0.7 : 0) : 3.4) * (held === undefined ? 1 : 0.72); m.wind = clamp(m.wind + (run && l > 0.3 && !go ? -dt * 0.045 / this.legs / this.lungs : dt * 0.12)); m.fv += clamp(top - m.fv, -22 * dt, 16 * dt); const face = held ?? (l > 0.1 ? Math.atan2(mx, mz) : m.fh), turn = Math.atan2(Math.sin(face - m.fh), Math.cos(face - m.fh)); m.fh += clamp(turn, -11 * dt, 11 * dt); if (l > 0.1) this.heading = Math.atan2(mx, mz); const go_ = held === undefined ? m.fh : this.heading;
    m.fx += Math.sin(go_) * m.fv * dt; m.fz += Math.cos(go_) * m.fv * dt; m.step += m.fv * dt * 2.6; const o = { x: m.fx, z: m.fz }; if (this.room) keep(this.room, o, 0.4); else this.city.bump(o, 0.4); for (const c of this.tow ? [...this.cars, m, this.tow.c] : [...this.cars, m]) this.shove(o, c, 0.4); m.fx = o.x; m.fz = o.z; m.v *= Math.exp(-dt * 6); m.vx = m.vz = 0; m.brake = true;
  }
  /** Keep a round thing out of a car. */
  shove(o: { x: number; z: number }, c: { x: number; z: number; h: number; ride?: { type: CarId } }, r: number): number { const dx = o.x - c.x, dz = o.z - c.z, big = c.ride?.type === 'engine' ? 6.2 : c.ride?.type === 'tow' ? 5.6 : 5; if (Math.abs(dx) > big || Math.abs(dz) > big) return 0; const s = Math.sin(c.h), k = Math.cos(c.h), f = dx * s + dz * k, l = -dx * k + dz * s, K = CARS[c.ride?.type ?? 'sedan'], L = K.len / 2 + r, W = Math.max(0.95, K.wide / 2) + r; if (Math.abs(f) > L || Math.abs(l) > W) return 0; if (W - Math.abs(l) < L - Math.abs(f)) { const p = Math.sign(l || 1) * (W - Math.abs(l)); o.x += -k * p; o.z += s * p; } else { const p = Math.sign(f || 1) * (L - Math.abs(f)); o.x += s * p; o.z += k * p; } return 1; }
  private drive(dt: number, i: Inputs): void {
    const m = this.me, H = hullOf(m), wet = this.weather === 'rain' ? 1 : 0, top = H.top * (0.9 + 0.1 * this.quick), fx = Math.sin(m.h), fz = Math.cos(m.h); let f = m.vx * fx + m.vz * fz, l = -m.vx * fz + m.vz * fx; const lawn = Math.abs(f) > 9 && !this.city.onRoad(m.x, m.z) && !paved(m.x, m.z);
    if (this.real && !this.easy) { this.feel(dt, i, f, l, lawn, wet); this.meet(); return; } m.spin = m.gx = m.gy = 0;
    m.steer += clamp(i.steer - m.steer, -5 * dt, 5 * dt); const push = i.gas > 0 ? (f < -0.5 ? 13 : H.push * this.quick * (1 - Math.max(0, f) / top)) * i.gas : i.gas < 0 ? (f > 0.8 ? -15 : f > -9 ? -5 : 0) * -i.gas : -Math.sign(f) * Math.min(Math.abs(f) / dt, 1.7); f += push * dt; if (i.hand) f -= Math.sign(f) * Math.min(Math.abs(f), 7 * dt); if (lawn) f -= f * 0.35 * dt; m.brake = (i.gas < 0 && f > 0.5) || i.hand;
    const grip = (11.5 + this.grip * 3 - wet * (this.grip ? 1.2 : 3.2)) * (i.hand ? 1.25 : 1), yaw = clamp(f / H.base * Math.tan(m.steer * (0.56 - 0.0085 * Math.min(40, Math.abs(f)))), -grip / Math.max(3, Math.abs(f)), grip / Math.max(3, Math.abs(f))); m.h -= yaw * dt;
    const nx = Math.sin(m.h), nz = Math.cos(m.h), vx = fx * f - fz * l, vz = fz * f + fx * l; f = vx * nx + vz * nz; l = -vx * nz + vz * nx; l *= Math.exp(-dt * (i.hand ? 1.6 : 7.5 - wet * (this.grip ? 1 : 2.8))); m.slip = Math.abs(l); m.vx = nx * f - nz * l; m.vz = nz * f + nx * l; m.v = f; m.x += m.vx * dt; m.z += m.vz * dt; this.meet();
  }
  /** The real way: see tires.ts. */
  private feel(dt: number, i: Inputs, f: number, l: number, lawn: boolean, wet: number): void {
    const m = this.me, H = hullOf(m), o = this.rolling, big = m.ride ? H.M : 1, bad = Math.max(0, m.hurt - 0.4) / 0.6, F = { base: H.base, push: H.push * this.quick * (1 - bad * 0.3), top: H.top * (0.9 + 0.1 * this.quick) * (1 - bad * 0.28), grip: (big > 1.5 ? 9.4 : 11.2) * (1 + this.grip * 0.1) * (lawn ? 0.55 : wet ? (this.grip ? 0.82 : 0.68) : 1), lazy: big > 5 ? 1.7 : big > 1.5 ? 1.35 : 1.05 }; o.f = f; o.l = l; o.w = m.spin ?? 0; o.ax = m.gx ?? 0; o.ay = m.gy ?? 0;
    /* Bent steering pulls to the side that was hit. */ const pull = m.hurt > 0.5 && Math.abs(f) > 6 ? Math.sign((m.side ?? 1) || 1) * (m.hurt - 0.45) * 0.12 : 0, to = clamp(i.steer + pull, -1, 1), rate = (3.2 + Math.abs(to) * 1.6 + (to * m.steer < 0 ? 2.5 : 0)) / (big > 5 ? 1.35 : 1); m.steer += clamp(to - m.steer, -rate * dt, rate * dt); const n = Math.max(1, Math.ceil(dt / 0.0085)), h = dt / n; let head = m.h;
    for (let k = 0; k < n; k++) { roll(o, h, m.steer * (0.56 - 0.0085 * Math.min(40, Math.abs(o.f))), i.gas, i.hand, F); /* The car turns, and carries on the way it was going until the tires say otherwise. */ const c = Math.cos(o.w * h), s = Math.sin(o.w * h), F0 = o.f; o.f = F0 * c + o.l * s; o.l = o.l * c - F0 * s; head -= o.w * h; }
    if (lawn) o.f -= o.f * 0.3 * dt; m.h = head; m.spin = o.w; m.gx = o.ax; m.gy = o.ay; m.slip = o.slip; m.v = o.f; m.brake = (i.gas < 0 && o.f > 0.5) || i.hand; const nx = Math.sin(m.h), nz = Math.cos(m.h); m.vx = nx * o.f - nz * o.l; m.vz = nz * o.f + nx * o.l; m.x += m.vx * dt; m.z += m.vz * dt;
  }
  /** Water pulls at the wheels, and the faster the harder. */
  private wade(dt: number): void { const m = this.me; if (!this.pools.length || !this.swim(m.x, m.z)) return; const v = Math.hypot(m.vx, m.vz), k = Math.exp(-dt * Math.max(0, v - 5) * (m.ride ? 0.05 : 0.09)); m.vx *= k; m.vz *= k; m.v *= k; }
  /** What the car runs into. */
  private meet(): void {
    this.wade(STEP); const m = this.me, H = hullOf(m), nx = Math.sin(m.h), nz = Math.cos(m.h);
    // Thin things give way when they are hit hard enough, and parked cars get shoved.
    for (const s of H.plow) { const v = Math.hypot(m.vx, m.vz); if (v < 1) break; const lost = this.plow(m.x + nx * s, m.z + nz * s, H.edge, m.vx, m.vz, true) / (m.ride ? H.M / 1.2 : 1); if (lost) { const k = Math.max(0.35, 1 - lost / v); m.vx *= k; m.vz *= k; m.v *= k; m.hurt = clamp(m.hurt + (this.easy ? 0 : lost * 0.008 * this.bar)); if (!this.easy && lost > 1) m.side = side(m.h, nx * s, nz * s); } }
    for (const s of H.wall) { const o = { x: m.x + nx * s, z: m.z + nz * s }, ox = o.x, oz = o.z, hit = this.city.bump(o, H.fat); if (hit) { m.x += o.x - ox; m.z += o.z - oz; const into = m.vx * hit.nx + m.vz * hit.nz; if (into < 0) { m.vx -= hit.nx * into * 1.15; m.vz -= hit.nz * into * 1.15; if (into < -3 && !this.easy) m.side = side(m.h, -hit.nx + nx * s * 0.5, -hit.nz + nz * s * 0.5); m.h += (nx * hit.nz - nz * hit.nx) * -Math.sign(s) * Math.min(0.05, -into * 0.004); if (into < -3.5) { this.bangs.push({ x: o.x, z: o.z, hard: -into, what: 'wall' }); m.hurt = clamp(m.hurt + (this.easy ? 0 : (-into - 3) * 0.011 * this.bar)); } } } }
  }
  /** Cars that are standing still near a spot, the patrol car included. */
  private still(o: { x: number; z: number }): { x: number; z: number; h: number; ride?: { type: CarId } }[] { const l: { x: number; z: number; h: number; ride?: { type: CarId } }[] = this.cars.filter((c) => c.v < 1 && Math.abs(c.x - o.x) < 9 && Math.abs(c.z - o.z) < 9); if (Math.abs(this.me.v) < 2 && Math.abs(this.me.x - o.x) < 9 && Math.abs(this.me.z - o.z) < 9) l.push(this.me); return l; }
  /** Move a spot out of any car that is standing on it. */
  clear(o: { x: number; z: number }, r: number): void { for (const c of this.still(o)) this.shove(o, c, r); }
  /** Where to head for next to reach a spot without walking through a car: the spot itself, or a corner to go round. */
  round(from: { x: number; z: number }, to: { x: number; z: number }, r: number): { x: number; z: number } {
    for (const c of this.still(from)) {
      const s = Math.sin(c.h), k = Math.cos(c.h), K = CARS[c.ride?.type ?? 'sedan'], L = K.len / 2 + r, W = Math.max(0.95, K.wide / 2) + r, own = (p: { x: number; z: number }): [number, number] => [(p.x - c.x) * s + (p.z - c.z) * k, (p.x - c.x) * k - (p.z - c.z) * s], a = own(from), b = own(to);
      const cuts = (p: [number, number], q: [number, number]): boolean => { let lo = 0, hi = 1; for (const [n, R] of [[0, L - 0.15], [1, W - 0.15]]) { const d = q[n] - p[n]; if (Math.abs(d) < 1e-6) { if (Math.abs(p[n]) >= R) return false; continue; } const u = (-R - p[n]) / d, v = (R - p[n]) / d; lo = Math.max(lo, Math.min(u, v)); hi = Math.min(hi, Math.max(u, v)); } return lo < hi; };
      if (!cuts(a, b)) continue; let best: [number, number] | null = null, top = 1e9; for (const f of [-1, 1]) for (const l of [-1, 1]) { const q: [number, number] = [f * (L + 0.12), l * (W + 0.12)], d = Math.hypot(q[0] - a[0], q[1] - a[1]); if (d < 0.05 || cuts(a, q)) continue; const far = d + Math.hypot(b[0] - q[0], b[1] - q[1]) + (cuts(q, b) ? 2 : 0); if (far < top) { top = far; best = q; } }
      if (best) return { x: c.x + best[0] * s + best[1] * k, z: c.z + best[0] * k - best[1] * s };
    } return to;
  }
  /** Walkers step round a car that is stopped in their way, easing out and back in. */
  private aside(w: Walker, dt: number): void {
    const s = Math.sin(w.h), k = Math.cos(w.h); const kept = (w.px ?? 0) * k - (w.pz ?? 0) * s; let out = 0; for (const c of this.still(w)) { const K = CARS[c.ride?.type ?? 'sedan'], along = Math.abs(Math.cos(c.h - w.h)) > 0.7, A = (along ? K.len : K.wide) / 2 + 0.35, B = (along ? K.wide : K.len) / 2 + 0.5, u = Math.abs((w.x - c.x) * s + (w.z - c.z) * k), l = (w.x - c.x) * k - (w.z - c.z) * s, want = B * clamp((A + 1.8 - u) / 1.8, 0, 1); const side = (Math.abs(kept) > 0.02 ? kept : l) < 0 ? -1 : 1; if (side * l < want) { const p = side * want - l; if (Math.abs(p) > Math.abs(out)) out = p; } }
    const e = Math.min(1, dt * (6 + w.v * 4)); w.px = (w.px ?? 0) + (k * out - (w.px ?? 0)) * e; w.pz = (w.pz ?? 0) + (-s * out - (w.pz ?? 0)) * e; if (Math.abs(w.px) + Math.abs(w.pz) < 0.01) return; w.x += w.px; w.z += w.pz; this.city.bump(w, 0.3); this.clear(w, 0.2);
  }
  // ── Knocked cars and broken street things ──────────────────────
  private body(c: Car): Body { const M = massOf(c.ride.type), k = c.kn; return { x: c.x, z: c.z, vx: k ? k.vx : Math.sin(c.h) * c.v, vz: k ? k.vz : Math.cos(c.h) * c.v, w: k ? k.w : 0, M, I: inertia(M, c.ride.type) }; }
  /** Send a car sliding. */
  private knock(c: Car, b: Body, hard: number): void { if (c.kn) { c.kn.vx = b.vx; c.kn.vz = b.vz; c.kn.w = b.w; c.kn.rest = 0; c.kn.hard = Math.max(c.kn.hard, hard); } else c.kn = { vx: b.vx, vz: b.vz, w: b.w, t: 0, rest: 0, turned: 0, hard, side: 0 }; c.slew = undefined; }
  /** What a hard hit does to a driver: they stop for a while, or for good. */
  private jolt(c: Car, hard: number): void { if (hard > 5 && !c.police && c.doing === 'go') { c.doing = 'halt'; c.hold = 14; } if (hard > 9 && (c.dent ?? 0) > 0.9 && !c.keep && !c.police && (c.doing === 'halt' || c.doing === 'go')) { c.doing = 'wreck'; c.dead = true; } }
  /** Knock over whatever thin things a round shape runs into. Gives how much speed that costs. */
  plow(x: number, z: number, r: number, vx: number, vz: number, mine: boolean): number {
    let lost = 0; const v = Math.hypot(vx, vz), C = this.city; for (const id of C.loose(x, z)) {
      if (id >= PARK) { const p = C.parked[id - PARK]; if (v < 1.5 || Math.abs(p.x - x) > 5 || Math.abs(p.z - z) > 5) continue; const look = parkedCar(p.v), o = { x: x + vx / v * 0.3, z: z + vz / v * 0.3 }, X = o.x, Z = o.z; if (!this.shove(o, { x: p.x, z: p.z, h: p.a, ride: look }, r - 0.1) || (o.x - X) * vx + (o.z - Z) * vz > -0.05) continue; C.broken.add(id); this.stir++; this.cars.push({ id: this.id++, who: NOBODY, ride: { ...look, plate: '', light: false, reg: true }, police: false, a: 0, b: 1, s: 0, turn: 0, next: 0, lane: 0, off: 0, path: [], x: p.x, z: p.z, h: p.a, v: 0, doing: 'wreck', want: 0, waits: 0, ran: -1, sure: 0, drunk: false, onPhone: false, stolen: false, urgent: false, load: '', from: '', to: '', goal: -1, seen: {}, zone: 30, watch: 0, top: 0, checked: true, hold: 0, shake: 0, nerve: 100, flat: false, lost: 0, brake: false, keep: true, age: 0, told: new Set(), wob: 0, tag: '', lot: id }); continue; }
      const p = C.props[id], W = WEAK[p.kind], dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz); if (v < W.tough || d > r + W.r + 0.14 || dx * vx + dz * vz < 0) continue; C.broken.add(id); this.stir++; this.falls.push(topple(id, p, vx + dx / (d || 1) * v * 0.15, vz + dz / (d || 1) * v * 0.15)); lost += W.lose; if (this.far(p) < 160) this.bangs.push({ x: p.x, z: p.z, hard: Math.min(9, W.lose * 1.5 + v * 0.16), what: mine ? 'prop' : 'other', kind: p.kind });
    } return lost;
  }
  /** A car sliding out of control: it scrubs off speed, bounces off walls, and takes others with it. */
  private slide(c: Car, dt: number): void {
    const k = c.kn!, K = CARS[c.ride.type], L = K.len / 2 - 0.95, m = this.me; k.t += dt; scrub(k, c.h, dt, this.weather === 'rain'); c.x += k.vx * dt; c.z += k.vz * dt; c.h += k.w * dt; k.turned += k.w * dt; c.brake = true;
    for (const s of [L, -L]) {
      const S = Math.sin(c.h) * s, Z = Math.cos(c.h) * s, at = () => ({ x: c.x + S, z: c.z + Z }), v = Math.hypot(k.vx, k.vz); let o = at(); if (v > 1) { const lost = this.plow(o.x, o.z, 0.95, k.vx, k.vz, false) / massOf(c.ride.type); if (lost) { const f = Math.max(0.3, 1 - lost / v); k.vx *= f; k.vz *= f; } }
      const ox = o.x, oz = o.z, hit = this.city.bump(o, 0.95); if (hit) { c.x += o.x - ox; c.z += o.z - oz; const b = this.body(c), wall: Body = { x: o.x, z: o.z, vx: 0, vz: 0, w: 0, M: 1e6, I: 1e6 }, hard = clash(b, wall, o.x - hit.nx * 0.95, o.z - hit.nz * 0.95, hit.nx, hit.nz); if (hard) { k.vx = b.vx; k.vz = b.vz; k.w = b.w; this.thump(c, hard, -hit.nx, -hit.nz); } }
      for (const q of this.cars) { if (q === c || Math.abs(q.x - c.x) > 7 || Math.abs(q.z - c.z) > 7) continue; o = at(); const X = o.x, Y = o.z; if (!this.shove(o, q, 0.85)) continue; const px = o.x - X, pz = o.z - Y, d = Math.hypot(px, pz) || 1, nx = px / d, nz = pz / d; c.x += px; c.z += pz; const A = this.body(c), B = this.body(q), hard = clash(A, B, o.x - nx * 0.85, o.z - nz * 0.85, nx, nz); if (hard) { k.vx = A.vx; k.vz = A.vz; k.w = A.w; if (hard > 0.35) { if (q.doing !== 'flee' || hard > 2.5) this.knock(q, B, hard); this.thump(q, hard, nx, nz); this.jolt(q, hard); } } }
      if (m.foot || m.air) { o = at(); const X = o.x, Y = o.z; if (this.shove(o, m, 0.85)) { c.x += o.x - X; c.z += o.z - Y; k.vx *= 0.3; k.vz *= 0.3; k.w *= 0.5; } }
    }
    const v = Math.hypot(k.vx, k.vz), f = k.vx * Math.sin(c.h) + k.vz * Math.cos(c.h); c.v = Math.abs(f); for (const w of this.walkers) if (v > 3 && w.scare <= 0 && Math.abs(w.x - c.x) < 9 && Math.abs(w.z - c.z) < 9) w.scare = 2; k.rest = v < 0.4 && Math.abs(k.w) < 0.3 ? k.rest + dt : 0; if (c.doing === 'flee' || (c.police && c.doing === 'hunt') ? (v < 6 && Math.abs(k.w) < 1.2 && k.t > 0.25) || k.rest > 0.2 : k.rest > 0.5) this.rejoin(c);
  }
  private thump(c: Car, hard: number, nx: number, nz: number): void { if (hard < 1.5) return; c.dent = Math.min(0.95, (c.dent ?? 0) + hard * 0.05); c.side = side(c.h, nx, nz); if (this.far(c) < 120) this.bangs.push({ x: c.x, z: c.z, hard: hard * 0.7, what: 'other' }); }
  /** Back under control: find the lane again from wherever it ended up, facing whichever way it now faces. */
  private rejoin(c: Car): void {
    const k = c.kn!; c.kn = undefined; c.v = 0; if (c.lot !== undefined || c.doing === 'wreck' || c.doing === 'block') return; const N = this.city.nodes; if (!c.turn) {
      const q = this.span(c.a, c.b); if (Math.sin(c.h) * q.dx + Math.cos(c.h) * q.dz < -0.35 && c.doing !== 'pull' && c.doing !== 'race') { [c.a, c.b] = [c.b, c.a]; c.path = c.doing === 'flee' || c.goal < 0 ? [] : this.city.route(c.b, c.goal).slice(1); if (c.path[0] === c.a) c.path = []; c.next = c.path[0] ?? this.any(c.a, c.b); if (c.doing === 'flee') this.plan(c); }
      const Q = this.span(c.a, c.b), A = N[c.a]; c.s = clamp((c.x - A.x) * Q.dx + (c.z - A.z) * Q.dz - Q.m0, 0, Math.max(0, Q.len - 0.5)); c.lane = this.laneOf(c.a, c.b, c.lane > 3 ? 1 : 0); }
    c.off = c.veer = c.tack = 0; if (c.doing === 'go' || c.doing === 'halt') { c.ran = -1; c.waits = 0; } const p = { ...c, slew: undefined }; this.place(p); c.slew = { x: c.x - p.x, z: c.z - p.z, h: Math.atan2(Math.sin(c.h - p.h), Math.cos(c.h - p.h)) }; if (c.doing === 'flee') { c.v = 3; if (Math.abs(k.turned) > 0.9) { c.nerve -= 14 + Math.min(16, Math.abs(k.turned) * 6); c.shake = 1; } }
  }
  /** Let things finish falling, and have the city put them back once nobody is near. */
  private settle(dt: number): void {
    for (const f of this.falls) tumble(f, dt, (o) => this.city.bump(o, 0.3)); if ((this.tidy -= dt) > 0) return; this.tidy = 3; const back = (id: number) => { this.city.broken.delete(id); this.stir++; }; this.falls = this.falls.filter((f) => { if (f.t < 45 || this.far(f) < 230 || Math.hypot(f.x0 - this.here.x, f.z0 - this.here.z) < 230) return true; back(f.id); return false; });
    for (const c of this.cars) if ((c.lot !== undefined || c.dead) && !c.kn && this.far(c) > 230) { if (c.lot !== undefined) back(c.lot); c.doing = 'gone'; }
  }
  /** The patrol car against other cars and walkers. */
  private touch(): void {
    const m = this.me; if (m.foot || m.air || (m.y ?? 0) > 1.4) return; const nx = Math.sin(m.h), nz = Math.cos(m.h), H = hullOf(m), R = H.thick, near = H.nose + 3.6;
    for (const c of this.cars) { if (Math.abs(c.x - m.x) > near || Math.abs(c.z - m.z) > near) continue; for (const s of H.hit) { const o = { x: m.x + nx * s, z: m.z + nz * s }, ox = o.x, oz = o.z; if (!this.shove(o, c, R)) continue; const px = o.x - ox, pz = o.z - oz, d = Math.hypot(px, pz) || 1, ux = px / d, uz = pz / d, B = this.body(c), A: Body = { x: m.x, z: m.z, vx: m.vx, vz: m.vz, w: 0, M: H.M, I: H.I }, mine = -(m.vx * ux + m.vz * uz), hard = clash(A, B, o.x - ux * R, o.z - uz * R, ux, uz); m.x += px; m.z += pz; if (hard > 0) { m.vx = A.vx; m.vz = A.vz; if (!this.easy) { if (this.real) m.spin = (m.spin ?? 0) - clamp(A.w * 0.4, -1.8, 1.8); else m.h += clamp(A.w * 0.05, -0.09, 0.09); } const fault = mine > 1.5 && mine > hard * 0.4; if (hard > 1.2) { const ox2 = (m.x + c.x) / 2 - c.x + nx * s * 0.5, oz2 = (m.z + c.z) / 2 - c.z + nz * s * 0.5; c.dent = Math.min(0.95, (c.dent ?? 0) + hard * 0.055); c.side = side(c.h, ox2, oz2); if (!this.easy && hard > 2) m.side = side(m.h, -ux + nx * s * 0.6, -uz + nz * s * 0.6); this.bangs.push({ x: o.x, z: o.z, hard, what: c.doing === 'flee' ? 'flee' : 'car', fault, cop: c.police }); m.hurt = clamp(m.hurt + (this.easy ? 0 : Math.max(0, hard - 2) * 0.009 * this.bar / (m.ride ? H.M / 1.2 : 1))); this.jolt(c, hard); if (c.doing === 'flee') { c.nerve -= Math.min(26, 4 + hard * 2.1) * (this.bar < 1 ? 2 : 1); c.shake = 1; c.v = Math.max(3, c.v - hard * 0.5); } } if (hard > (c.doing === 'flee' ? 2.5 : c.police && c.doing === 'hunt' ? 1.6 : 0.35)) this.knock(c, B, hard); } } }
    for (const w of this.walkers) { const d = Math.hypot(w.x - m.x, w.z - m.z); if (d < H.nose - 0.1 && (!m.ride || Math.abs(-(w.x - m.x) * nz + (w.z - m.z) * nx) < H.half + 1) && Math.abs(m.v) > 5 && w.scare < 1.9 && w.pose <= 0) { w.pose = 1.5; this.bangs.push({ x: w.x, z: w.z, hard: Math.abs(m.v), what: 'walker' }); } w.pose = Math.max(0, w.pose - 0.016); }
  }
  /** The car in front that the officer is looking at. */
  aim(range: number, held: Car | null): Car | null {
    const m = this.me; let best: Car | null = null, top = 0; for (const c of this.cars) { if (c.police || c.doing === 'wreck' || c.doing === 'gone') continue; const o = m.foot ? { x: m.fx, z: m.fz, h: m.fh } : m, dx = c.x - o.x, dz = c.z - o.z, d = Math.hypot(dx, dz); if (d > range || d < 1) continue; const f = (dx * Math.sin(o.h) + dz * Math.cos(o.h)) / d; if (f < 0.55 && !(d < 9 && f > 0)) { if (c !== held || d > 30) continue; } const v = f * 1.3 - d / range + (c === held ? 0.55 : 0) + (Math.cos(c.h - o.h) > 0.7 ? 0.35 : 0) + (c.doing === 'flee' ? 2 : 0); if (v > top) { top = v; best = c; } } return best;
  }
  /** The car nearest the helicopter's light. */
  below(x: number, z: number, held: Car | null): Car | null { let best: Car | null = null, top = 1e9; for (const c of this.cars) { if (c.police || c.doing === 'wreck' || c.doing === 'gone') continue; const d = Math.hypot(c.x - x, c.z - z) - (c === held ? 16 : 0) - (c.doing === 'flee' ? 40 : 0); if (d < 20 && d < top) { top = d; best = c; } } return best; }
  /** Drop out of the car, on the driver's side. */
  out(): void { const m = this.me; if (m.foot) return; m.foot = true; const D = hullOf(m).door, w = D[0] + 0.05, f = m.ride ? D[1] : 0; m.fx = m.x + Math.cos(m.h) * w + Math.sin(m.h) * f; m.fz = m.z - Math.sin(m.h) * w + Math.cos(m.h) * f; const o = { x: m.fx, z: m.fz }; this.city.bump(o, 0.4); m.fx = o.x; m.fz = o.z; m.fh = m.h; m.fv = 0; m.v = m.vx = m.vz = 0; m.siren = false; m.walkTo = null; }
  in(): boolean { const m = this.me; if (!m.foot || Math.hypot(m.fx - m.x, m.fz - m.z) > (m.ride ? 7 : 5.5)) return false; m.foot = false; m.walkTo = null; m.v = m.vx = m.vz = 0; return true; }
  /** Beside the driver's window. */
  window(c: { x: number; z: number; h: number; ride?: { type: CarId } }): { x: number; z: number } { const [w, f] = hullOf(c).door; return { x: c.x + Math.cos(c.h) * w + Math.sin(c.h) * f, z: c.z - Math.sin(c.h) * w + Math.cos(c.h) * f }; }
  length(t: CarId): number { return CARS[t].len; }
}
export const STEP = 1 / 60, GRAV = G;
