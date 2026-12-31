// Big nights: a storm that floods the streets, a ship on fire at the port, a power cut, and the big game. Every job has its own part in each.
import { dice } from '../gfx/noise';
import { Blaze, type Cell } from './blaze';
import { DISTRICTS, clamp, pick, shuffle, type Rand } from './data';
import { first, type Person } from './folk';
import type { Game, Mark, Prompt } from './game';
import type { Task } from './rescue';
import { EXTRA } from './bay';
import { Rope, sit } from './rope';
import type { Trip } from './sea';
import type { Car, Walker } from './traffic';

export type BigKind = 'storm' | 'tanker' | 'blackout' | 'match';
export const BIGS: Record<BigKind, { name: string; note: string; start: string; end: string; head: string }> = {
  storm: { name: 'Storm', note: 'Streets under water', start: 'The harbor has come over the wall in {d}. Streets are flooding, and people are stuck in their cars.', end: 'The rain eases off, and the drains catch up. The streets are streets again.', head: 'CITY WADES HOME' },
  tanker: { name: 'Ship on fire', note: 'A tanker burns at the port', start: 'The tanker Marigold is on fire at the port. You can see the smoke from anywhere. Everybody who can help, go.', end: 'The Marigold is only steaming now. Somebody has already painted it.', head: 'MARIGOLD SAVED' },
  blackout: { name: 'Blackout', note: 'No lights, no signals', start: 'The power is out in {d}. No lights, no signals, and every elevator stuck where it was.', end: 'The lights come back, one street at a time. There is cheering, and then everybody pretends there was not.', head: 'THE NIGHT THE LIGHTS WENT OUT' },
  match: { name: 'The big game', note: 'Packed roads at the arena', start: 'It is the Night Harbor Gulls against Meridian tonight. The whole city is trying to park at the arena.', end: 'The Gulls win it in the last second! The whole city hears.', head: 'GULLS WIN! GULLS WIN!' },
};
type Part = 'police' | 'fire' | 'tow';
/** What each job does at the four spots: what the button says, what is on the map, and what is said afterwards. */
const WORK: Record<BigKind, Record<Part, [string, string, string][]>> = {
  storm: {
    police: [['Carry them to dry ground', 'Stuck in the water', '"I thought it was a puddle," they say, over your shoulder. It is up to your knees.'], ['Help them out', 'Stuck in the water', 'They pass you a cake, a cat and a coat, and then climb out themselves.'], ['Close the street', 'Flooded street', 'You put the cones out. One floats away. You go and get it.'], ['Carry them to dry ground', 'Stuck in the water', 'They have been bailing with a shoe. It was going quite well.']],
    fire: [['Throw them a line', 'On the roof of a car', 'They come down off the roof hand over hand, and hug the first person they reach. It is you.'], ['Throw them a line', 'On the roof of a car', '"Again!" says the smallest one, once everybody is on dry ground.'], ['Start the pump', 'Flooded basement', 'The pump coughs, and then the street drinks. A tuba floats past, and is saved.'], ['Throw them a line', 'On the roof of a car', 'They will not let go of a very wet accordion. Neither would you.']],
    tow: [['Winch it out', 'Drowned car', 'It comes up streaming, with a fish on the back seat. Dale names the fish.'], ['Winch it out', 'Drowned car', 'Water runs out of both doors. "It will be fine," says Dale, who has never been right about this.'], ['Winch it out', 'Drowned car', 'The horn starts by itself, and will not stop. You winch faster.'], ['Winch it out', 'Drowned car', 'The owner cheers. Then they see the inside.']] },
  tanker: {
    police: [['Move them back', 'Too close to the fire', '"But I am filming it," they say, walking backward.'], ['Move them back', 'Too close to the fire', 'They take their folding chair with them, and set it up again farther off.'], ['Wake them up', 'Somebody asleep on the quay', '"Is it hot in here?" they say.'], ['Move them back', 'Too close to the fire', 'They were waiting for the ferry. There has not been a ferry since spring.']],
    fire: [['Cut the chain', 'Gate to the quay', 'The chain drops. The way to the water is open.'], ['Open the valve', 'Fuel line', 'The needle falls to nothing. The ship has less to burn now.'], ['Cut the chain', 'Gate to the quay', 'Two more crews run through it. Somebody claps you on the back.'], ['Open the valve', 'Fuel line', 'Shut tight. The flames along the rail drop by half.']],
    tow: [['Clear the way', 'Car in front of a hydrant', 'Gone in one pull. The hoses go straight through where it was.'], ['Clear the way', 'Van in front of the gate', 'The van was full of candles. You do not say so until it is far away.'], ['Clear the way', 'Car in the way', '"That is my car," says somebody. "It was," says Dale.'], ['Clear the way', 'Car in the way', 'The paint on one side has started to bubble. You were just in time.']] },
  blackout: {
    police: [['Direct the traffic', 'Dead signals', 'You wave a flashlight until it makes sense. By the end, one driver salutes.'], ['Direct the traffic', 'Dead signals', 'Four directions, one whistle. Nobody hits anybody. It feels like conducting.'], ['Check the shop', 'Alarm in the dark', 'Two teenagers and a flashlight. They were putting candles in the windows.'], ['Direct the traffic', 'Dead signals', 'A bus driver lends you a better flashlight, and tells you to keep it.']],
    fire: [['Pry the doors open', 'Stuck elevator', 'Six people and a dog walk out as if nothing had happened. The dog looks relieved.'], ['Pry the doors open', 'Stuck elevator', 'They have formed a choir in there. They ask if you would close the doors again.'], ['Bring oxygen', 'Machine with no power', 'The machine hums again, on your batteries. The room breathes with it.'], ['Pry the doors open', 'Stuck elevator', 'Two people who had not spoken in years are now arranging lunch.']],
    tow: [['Clear the crossing', 'Bump in the dark', 'Both drivers agree that it was dark. It is the only thing they agree on.'], ['Clear the crossing', 'Bump in the dark', 'Hooked and gone. The line of cars behind you applauds with its horns.'], ['Tow the generator', 'Generator for the hospital', 'You set it down as if it were eggs. A row of windows comes on.'], ['Clear the crossing', 'Bump in the dark', 'Dale holds the flashlight, and points it at everything except the hook.']] },
  match: {
    police: [['Have a word', 'Selling fake tickets', 'The tickets say "Gulp" instead of "Gulls". They hand over the lot.'], ['Break it up', 'Fans arguing', 'It was about whether a gull can count. They shake hands. It can.'], ['Take their hand', 'Lost child', 'They ride on your shoulders and shout directions. Their mother is at the pretzel stand, in tears.'], ['Have a word', 'Climbing the wall', '"I have a ticket," they say, upside down. They do. You help them down.']],
    fire: [['Give first aid', 'Fainted in the crowd', 'They come round, ask for the score, and nearly go again.'], ['Put out the grill', 'Tailgate fire', 'The sausages are past saving. The van is not.'], ['Free their hand', 'Stuck in a railing', 'A little soap, a little patience, and out it pops.'], ['Give first aid', 'Fainted in the crowd', 'It is the mascot. It is forty degrees in there. You carry out a six-foot gull.']],
    tow: [['Move it', 'Blocking the gate', 'The team bus gets through with a minute to spare. The goalkeeper blows you a kiss.'], ['Move it', 'Parked on the grass', 'It leaves two long marks, and a very small sign saying KEEP OFF.'], ['Move it', 'Double parked', 'The car beside it has been hooting since noon. It stops. Everybody hears it stop.'], ['Move it', 'Blocking the ambulance lane', 'Dale eats somebody\'s pretzel while you work. You decide not to ask whose.']] },
};
export interface Spot { x: number; z: number; label: string; note: string; text: string; done: boolean; car: Car | null; who: Walker | null }
export interface Pool { x0: number; z0: number; x1: number; z1: number }
/** How hard the ship is to put out: about a minute of perfect aim. */ const TOUGH = 1.8;
export const ARENA = { x: -761, z: 96 }, SHIP = { x: 640, z: 672 };

export class Big {
  spots: Spot[] = []; on = false; over = false; x = 0; z = 0; r = 300; pools: Pool[] = []; blaze: Blaze | null = null; /** When it ends whatever happens. */ until = 0; /** Set for a moment as the lights go or come back, and while fireworks go up. */ flash = 0; private at: number; private rnd: Rand; private was = 'clear' as Game['sh']['weather']; private flew = 0; private every = 0; private part: Part | null; private film = 0; private aired = 0;
  constructor(private g: Game, public kind: BigKind, seed: number, soon = false) { this.rnd = dice(seed); this.at = soon ? 4 : 45 + this.rnd() * 50; this.part = g.rescue ? 'fire' : g.tow ? 'tow' : g.news || g.air || g.sea || g.off ? null : 'police'; }
  get info(): (typeof BIGS)[BigKind] { return BIGS[this.kind]; }
  /** What Harbor Patrol has to do in it. */ private trips: Trip[] = [];
  get left(): number { if (this.g.sea) return this.trips.filter((t) => t.state === 'new' || t.state === 'there').length; return this.spots.filter((s) => !s.done).length; }
  /** One line for the corner of the screen. */
  get line(): string { return !this.on ? '' : this.spots.length + this.trips.length ? `${this.info.name}: ${this.spots.length + this.trips.length - this.left} of ${this.spots.length + this.trips.length} done` : `${this.info.name}${this.g.air ? ': every landing pays extra' : ''}`; }
  get dark(): { x: number; z: number; r: number } | null { return this.on && this.kind === 'blackout' ? this : null; }
  get fires(): { x: number; z: number; blaze: Blaze | null }[] { return this.on && this.blaze ? [{ x: SHIP.x, z: SHIP.z - 8, blaze: this.blaze }] : []; }

  // ── Starting ───────────────────────────────────────────────────
  private free(): Person { const g = this.g, out = new Set([...g.tr.cars, ...g.tr.walkers].map((c) => c.who.id)); return pick(this.rnd, g.crowd.filter((p) => !p.jailed && !out.has(p.id))); }
  begin(): void {
    const g = this.g, C = g.city, r = this.rnd, h = g.tr.here, N = C.nodes; this.on = true; this.until = g.sh.mins + (g.sea ? 330 : 230); this.was = g.sh.weather; this.flew = g.c.air?.stats.flights ?? 0; this.aired = g.news?.c.stats.stories ?? 0;
    if (this.kind === 'match') { this.x = ARENA.x; this.z = ARENA.z; this.r = 260; } else if (this.kind === 'tanker') { this.x = SHIP.x; this.z = 632; this.r = 200; }
    else { const l = shuffle(r, g.around.filter((p) => { const d = Math.hypot(p.x - h.x, p.z - h.z); return p.kind !== 'station' && !['airport', 'air', 'ranger'].includes(p.kind) && p.district !== 6 && (g.air || (d > 130 && d < 520 && C.road(h.x, h.z, p.x, p.z) < 800)); })), p = l[0] ?? g.around[1] ?? C.places[1]; this.x = p.x; this.z = p.z; this.r = this.kind === 'blackout' ? 330 : 240; }
    if (this.kind === 'storm') { g.sh.weather = g.tr.weather = 'rain'; const seen = new Set<number>(), l = C.roadsNear(this.x, this.z, 500).filter((e) => !e.bridge && e.len > 30).map((e) => ({ e, d: Math.hypot((N[e.a].x + N[e.b].x) / 2 - this.x, (N[e.a].z + N[e.b].z) / 2 - this.z) })).sort((a, b) => a.d - b.d).slice(0, 7); for (const { e } of l) { const A = N[e.a], B = N[e.b]; this.pools.push(e.x ? { x0: A.x + A.hx, x1: B.x - B.hx, z0: A.z - e.half - 2.6, z1: A.z + e.half + 2.6 } : { x0: A.x - e.half - 2.6, x1: A.x + e.half + 2.6, z0: A.z + A.hz, z1: B.z - B.hz }); for (const n of [A, B]) if (!seen.has(n.id)) { seen.add(n.id); this.pools.push({ x0: n.x - n.hx, x1: n.x + n.hx, z0: n.z - n.hz, z1: n.z + n.hz }); } } g.tr.pools = this.pools; }
    if (this.kind === 'blackout') { g.tr.dead = this; this.flash = 1; g.fx.push('clank'); }
    if (this.kind === 'match') g.tr.magnet = { x: this.x, z: this.z };
    if (this.kind === 'tanker') { const l: Cell[] = []; for (let k = -4; k <= 4; k++) for (let j = 0; j < 2; j++) l.push({ x: SHIP.x + k * 3.6 + (r() - 0.5) * 2.4 + j * 1.5, y: 3 + j * 2.4 + r() * 1.5, z: SHIP.z - 5.1, nx: 0, nz: -1, on: 'wall', row: j, col: k + 4, h: Math.abs(k) < 3 ? 0.8 : 0.3, f: 1, burn: Math.abs(k) < 3, wet: 0, char: 0, oil: j === 0 && k % 3 === 0, trap: 0, cool: 0 }); this.blaze = new Blaze(l, 4.4, r, TOUGH); if (g.sea) for (const c of l) { c.z = SHIP.z + 5.1; c.nz = 1; } if (g.rescue) g.rescue.board({ x: SHIP.x, z: 636, title: 'The Marigold is on fire', radio: this.say, blaze: this.blaze }); }
    if (g.news) g.news.cover(this.kind === 'tanker' ? 'fire' : 'crowd', this.kind === 'match' ? { x: this.x, z: this.z } : this.kind === 'tanker' ? { x: SHIP.x, z: SHIP.z - 6 } : { x: this.x, z: this.z }, this.info.name, this.blaze);
    if (g.sea) { EXTRA.ship = this.kind === 'tanker' ? { x: SHIP.x, z: SHIP.z, rx: 35, rz: 6.5 } : null; this.trips = g.sea.join(this.kind, this.blaze, SHIP); }
    if (this.part) this.place(this.part); g.say(this.voice(this.say), 'hot'); g.fx.push('call');
  }
  private get say(): string { return this.info.start.replace('{d}', DISTRICTS[this.g.city.district(this.x, this.z)]); }
  private voice(t: string): string { const g = this.g; return `${g.tow ? 'Marge' : g.news ? 'The news desk' : g.air ? 'The tower' : g.sea ? 'Harbor Control' : 'Dispatch'}: "${t}"`; }
  /** Four things to do, on streets round the middle of it. */
  private place(part: Part): void {
    const g = this.g, C = g.city, r = this.rnd, N = C.nodes, used: { x: number; z: number }[] = [], ok = (x: number, z: number, d: number) => used.every((u) => Math.hypot(u.x - x, u.z - z) > d);
    WORK[this.kind][part].forEach(([label, note, text]) => {
      let x = 0, z = 0; const cross = label === 'Direct the traffic', wet = this.kind === 'storm'; let car: Car | null = null, who: Walker | null = null;
      const es = shuffle(r, C.roadsNear(this.x, this.z, 430).filter((e) => !e.bridge && e.len > 34)).map((e) => { const A = N[e.a], B = N[e.b], u = 0.3 + r() * 0.4; return { e, x: e.x ? A.x + (B.x - A.x) * u : A.x + e.half - 1.6, z: e.x ? A.z + e.half - 1.6 : A.z + (B.z - A.z) * u, s: Math.max(12, e.len * u) }; }), fits = (q: { x: number; z: number }, d: number) => Math.hypot(q.x - this.x, q.z - this.z) < d && (!wet || this.deep(q.x, q.z)) && (this.kind !== 'tanker' || q.z > 560) && ok(q.x, q.z, wet ? 18 : 40);
      if (cross) { const n = shuffle(r, N.filter((q) => q.signal && q.to.length > 2 && Math.hypot(q.x - this.x, q.z - this.z) < this.r && ok(q.x, q.z, 60)))[0]; if (n) { x = n.x; z = n.z; } }
      if (!x) { const q = es.find((o) => fits(o, 150)) ?? es.find((o) => fits(o, 260)) ?? es.find((o) => fits(o, 420)) ?? es[0]; x = q.x; z = q.z; const own = part === 'tow' || wet; if (own && label !== 'Close the street') { const p = this.free(); car = g.tr.add(p, p.car, q.e.a, q.e.b, q.s, 0, { doing: 'wreck', keep: true, v: 0, tag: 'big', dent: this.kind === 'blackout' ? 0.6 : 0 }); car.x = x; car.z = z; car.h += (r() - 0.5) * 0.7; } if (part !== 'tow' && !/Close|valve|chain|pump|grill|doors/.test(label)) { const o = { x: x + (car ? 1.7 : 0), z: z + (car ? 1.7 : 0) }; C.bump(o, 0.45); who = g.tr.stand(car?.who ?? this.free(), o.x, o.z, r() * 6, 'big'); if (car && wet) sit(who, car); if (/Fainted|asleep/.test(note)) who.doing = 'down'; } }
      used.push({ x, z }); this.spots.push({ x, z, label, note, text, done: false, car, who });
    });
  }
  /** How deep the water is, in meters. */
  deep(x: number, z: number): number { for (const p of this.pools) if (x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1) return 0.3; return 0; }

  // ── While it lasts ─────────────────────────────────────────────
  tick(dt: number): void {
    const g = this.g; this.flash = Math.max(0, this.flash - dt * (this.over ? 0.12 : 0.8)); if (this.over) return; if (!this.on) { if (g.sh.mins < this.at || g.chase || g.stop || g.talk || g.gang?.raid || (this.kind === 'blackout' && !night(g.hour) && night(g.hour + Math.max(0, 5 - g.sh.mins / 60)))) return; this.begin(); return; }
    for (const s of this.spots) if (s.who?.up && s.car && !s.done && g.rescue?.rope?.who !== s.who) sit(s.who, s.car);
    if (this.blaze && !g.rescue && !g.sea) { this.blaze.step(dt, false, 0.1); for (const c of this.blaze.cells) { c.f = 1; if (this.left) c.h = Math.max(c.h, 0.55); c.char = Math.min(c.char, 0.7); } }
    if (this.blaze && g.rescue) for (const c of this.blaze.cells) c.f = Math.max(c.f, 0.5); if ((this.every -= dt) > 0) return; this.every = 0.5; for (const s of this.spots) if (s.who && !s.done && (s.who.doing === 'walk' || s.who.doing === 'gone')) { const up = s.who.up; s.who = g.tr.stand(s.who.who, s.who.x, s.who.z, s.who.h, 'big'); s.who.up = up; }
    if (g.air) { const n = g.c.air?.stats.flights ?? 0; if (n > this.flew) { this.flew = n; g.award(18, `Landed in the middle of it: ${this.info.name.toLowerCase()}`); } }
    if (g.news && !this.film && !g.news.jobs.some((s) => s.tag && !s.done)) { this.film = 1; this.finish(g.news.c.stats.stories > this.aired); return; }
    if (g.sea && !this.left) { this.finish(this.trips.length > 0 && this.trips.every((t) => t.state === 'done')); return; }
    if (this.part && !this.left && (!this.blaze || !g.rescue || this.blaze.out)) { this.finish(); return; } if (g.sh.mins > this.until) this.finish(false);
  }
  private act(s: Spot): void {
    const g = this.g, end = (bad = 0) => { if (s.done) return; s.done = true; g.minutes(this.kind === 'match' ? 4 : 5); g.award(Math.max(10, 20 - bad * 3), s.note); g.trust(3, s); g.fx.push('good'); g.say(`${s.text}${this.left ? ` ${this.left} more to go.` : ''}`); if (s.who) { if (s.who.up) { s.who.up = 0; const m = g.tr.me; s.who.x = m.fx + Math.sin(m.fh) * 1.1; s.who.z = m.fz + Math.cos(m.fh) * 1.1; } if (s.who.doing === 'down') s.who.doing = 'stand'; s.who.tag = ''; g.tr.home(s.who); } if (s.car && (g.tow || this.kind === 'storm')) { s.car.keep = false; s.car.doing = 'gone'; } if (g.way && Math.hypot(g.way.x - s.x, g.way.z - s.z) < 5) g.way = null; }, D = g.duty;
    if (g.rescue && s.who?.up && s.car) { g.rescue.rope = new Rope(g.tr, s.who, s.car, g.fx, g.ease, end); return; }
    if (D && (g.rescue || g.tow)) { const wide = 0.24, lo = 0.15 + this.rnd() * 0.5; D.task = { kind: g.tow ? 'winch' : /aid|oxygen/.test(s.label) ? 'cpr' : 'cut', title: s.label, verb: g.tow ? 'Pull' : 'Now', t: 0, pace: 0.5 * g.ease, lo, hi: lo + wide, good: 0, need: 3, bad: 0, flash: 0, end } as Task; } else end();
  }
  private finish(ok = true): void {
    const g = this.g; if (this.over) return; this.on = false; this.over = true; this.flash = 1; g.tr.pools = []; g.tr.dead = null; g.tr.magnet = null; this.pools = []; if (this.kind === 'storm') g.sh.weather = g.tr.weather = this.was === 'rain' ? 'cloud' : this.was; for (const s of this.spots) { if (s.who?.tag === 'big') { s.who.tag = ''; g.tr.home(s.who); } if (s.car?.tag === 'big') { s.car.keep = false; s.car.doing = 'gone'; } }
    const all = ok && (this.part !== null || !!g.news || !!g.sea); if (all) { g.award(g.news ? 25 : 70, `${this.info.name}: the city got through it`); for (let d = 0; d < g.c.trust.length; d++) g.c.trust[d] = clamp(g.c.trust[d] + 2, 0, 100); g.fx.push('win'); this.head = this.info.head; } else if (this.left) g.miss(`${this.info.name}: others had to finish what you started.`); g.say(this.voice(this.info.end), all ? 'hot' : '');
  }
  head = '';

  /** Right beside something that needs doing. */
  get close(): boolean { return this.on && this.spots.some((s) => !s.done && this.g.tr.far(s) < 8); }
  // ── What can be done ───────────────────────────────────────────
  prompt(): Prompt | null {
    const g = this.g, m = g.tr.me, h = g.tr.here; if (!this.on || m.air || g.chase || g.duty?.task || g.rescue?.rope || g.rescue?.aboard || g.tow?.load || (g.stop && !g.stop.done)) return null; const s = this.spots.filter((q) => !q.done).sort((a, b) => g.tr.far(a) - g.tr.far(b))[0]; if (!s || Math.hypot(s.x - h.x, s.z - h.z) > 17) return null;
    return { label: s.label, note: s.who ? first(s.who.who) : s.note, off: m.foot || Math.abs(m.v) < 3.2 ? '' : 'Stop first', go: () => { if (s.who?.up && s.car) { this.reach(s, s.car); return; } const d = Math.hypot(h.x - s.x, h.z - s.z) || 1, at = s.who ?? s, o = { x: at.x + (h.x - s.x) / d * 1.3, z: at.z + (h.z - s.z) / d * 1.3 }; g.walkTo(o.x, o.z, () => { m.fh = Math.atan2(at.x - m.fx, at.z - m.fz); this.act(s); }); } };
  }
  /** To somebody on a roof: a throw away for the rope, or right beside the car. */
  private reach(s: Spot, c: Car): void {
    const g = this.g, m = g.tr.me, h = g.tr.here, C = g.city, line = !!g.rescue, a0 = Math.atan2(h.x - c.x, h.z - c.z), free = (x: number, z: number) => !C.bump({ x, z }, 0.5) && !g.tr.cars.some((o) => o !== c && Math.hypot(o.x - x, o.z - z) < 2.9) && Math.hypot(m.x - x, m.z - z) > (line ? 5.2 : 2.6); let at: { x: number; z: number } | null = null;
    if (line) { const d0 = Math.hypot(h.x - c.x, h.z - c.z); if (m.foot && d0 > 5.5 && d0 < 9.5 && C.clear(h.x, h.z, c.x, c.z) > 0.97) at = { x: h.x, z: h.z }; for (const d of [7.2, 6.2, 8.4]) for (let k = 0; k < 16 && !at; k++) { const a = a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.39, x = c.x + Math.sin(a) * d, z = c.z + Math.cos(a) * d; if (free(x, z) && C.clear(x, z, c.x, c.z) > 0.97) at = { x, z }; } at ??= { x: c.x + Math.sin(a0) * 6.5, z: c.z + Math.cos(a0) * 6.5 }; }
    else { const s1 = Math.sin(c.h), k1 = Math.cos(c.h), side = (h.x - c.x) * k1 - (h.z - c.z) * s1 > 0 ? 1 : -1; for (const q of [side, -side]) { const x = c.x + k1 * q * 1.75, z = c.z - s1 * q * 1.75; if (!at && !C.bump({ x, z }, 0.4)) at = { x, z }; } at ??= { x: c.x + k1 * side * 1.75, z: c.z - s1 * side * 1.75 }; }
    g.walkTo(at.x, at.z, () => { if (s.done) return; m.fh = Math.atan2(c.x - m.fx, c.z - m.fz); this.act(s); });
  }
  marks(): Mark[] { return this.on ? this.spots.filter((s) => !s.done).map((s) => ({ x: s.x, z: s.z, kind: 'call' as const, name: s.note })) : []; }
}
/** Dark enough for a power cut to matter. */
const night = (h: number): boolean => h % 24 > 19.3 || h % 24 < 5.5;
/** Whether something big happens this shift, and what. */
export function chance(seed: number, day: number, job: string, wish: string): BigKind | null { if (wish === 'none') return null; if (wish in BIGS) return wish as BigKind; const r = dice((seed ^ (day * 5407 + job.length * 977)) >>> 0); r(); return day > 1 && r() < 0.42 ? pick(r, Object.keys(BIGS) as BigKind[]) : null; }
