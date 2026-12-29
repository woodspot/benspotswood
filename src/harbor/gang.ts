// A gang that runs through the newer districts. Small arrests lead to three lieutenants, what they say leads to whoever is in charge, and it ends with a raid.
import { dice } from '../gfx/noise';
import type { City, Place } from './city';
import { DISTRICTS, HAIR, COATS, clamp, pick, shuffle, type CarId, type PlaceKind } from './data';
import { carName, type Person } from './folk';
import { OLD_FOLK, OLD_PLACES } from './data';
import type { Game, Mark, Talk } from './game';

/** What is saved. Everything else follows from the seed. */
export interface GangCareer { n: number; seed: number; /** Which of the six runners are in a cell, and how often each has slipped away. */ out: boolean[]; slips: number[]; /** The same for the lieutenants, and the places already tried for each. */ boss: boolean[]; tried: number[][]; /** Names put forward that were wrong, and the day the next one can be. */ wrong: number[]; again: number; named: boolean; done: boolean; next: number }
interface Suspect { name: string; job: string; ink: string; day: string; cup: string }
interface Lead { nick: string; racket: string; who: Person; places: Place[]; at: number; clues: [string, string]; ride: CarId; paint: number }
export interface Plan { name: string; sign: string; leads: Lead[]; suspects: Suspect[]; boss: number; den: Place; runners: { who: Person; spots: Place[]; wheels: boolean }[] }

const CREWS: [string, string][] = [['The Magpies', 'a black and white feather'], ['The Corkscrews', 'a bent corkscrew'], ['The Quiet Choir', 'a tuning fork'], ['The Paper Tigers', 'a folded paper tiger']];
const NICKS = ['Uncle Teacup', 'The Accountant', 'Mother Goose', 'Two Hats', 'The Dentist', 'Little Admiral', 'Sunday Best', 'The Weatherman', 'Aunt Velvet'], RACKETS = ['stolen cars, sold in pieces', 'crates that never see a customs officer', 'banknotes with somebody\'s cousin on them', 'phones, by the bucket', 'cigarettes that fell off several boats', 'copper wire, mostly from things that needed it'];
const NAMES = ['Dorothea Vance', 'Lionel Marchetti', 'Philippa Crowe', 'Augustin Bell', 'Rosalind Achebe', 'Hector Lindqvist', 'Marguerite Okafor', 'Desmond Pryce', 'Ottilie Brandt', 'Cornelius Reyes'], JOBS = ['chair of the opera fund', 'owner of three hotels', 'a judge at the flower show', 'the harbor\'s favorite dentist', 'head of the yacht club', 'a famous baker of pies', 'patron of the orphans\' picnic', 'the voice of the evening news', 'a retired sea captain', 'a professor of good manners'];
const INK = ['green ink', 'violet ink'], DAY = ['on Tuesdays', 'on Sundays'], CUP = ['black coffee', 'warm milk', 'mint tea'];
const KINDS: [string, PlaceKind[]][] = [['somewhere that sells food or drink', ['diner', 'bar', 'cafe', 'bakery']], ['somewhere with grease on the floor', ['garage', 'works', 'timber', 'dock', 'fish']], ['somewhere respectable, with carpets', ['hotel', 'bank', 'office', 'museum', 'gallery', 'school', 'theater']], ['a shop, or somewhere to play', ['shop', 'arcade', 'marina']]];
export const sort = (p: Place): number => KINDS.findIndex(([, l]) => l.includes(p.kind));
export function newGang(seed: number, n = 0, day = 1): GangCareer { return { n, seed: (seed ^ 0x9a61 ^ (n * 7717)) >>> 0, out: [false, false, false, false, false, false], slips: [0, 0, 0, 0, 0, 0], boss: [false, false, false], tried: [[], [], []], wrong: [], again: 0, named: false, done: false, next: day }; }

export function plan(city: City, folk: Person[], c: GangCareer): Plan {
  folk = folk.slice(0, OLD_FOLK); const r = dice(c.seed), all = city.places.slice(0, OLD_PLACES).filter((p) => p.district >= 6 && sort(p) >= 0), [name, sign] = CREWS[c.n % CREWS.length], body = (id: number, as = ''): Person => { const b = folk[Math.floor(r() * folk.length)]; return { ...b, id: 2000 + id, name: as || b.name, load: '', wanted: '', drinks: false, jailed: 0, notes: [], car: { ...b.car } }; };
  const nicks = shuffle(r, [...NICKS]), rackets = shuffle(r, [...RACKETS]), used = new Set<Place>(), leads: Lead[] = [0, 1, 2].map((n) => {
    // One place fits both clues. The rest fit one of them, or neither.
    for (;;) { const home = pick(r, all), K = sort(home), others = [...new Set(all.map((p) => p.district))].filter((d) => d !== home.district), two = pick(r, others), near = (p: Place) => p.district === home.district || p.district === two, take = (l: Place[], k: number) => shuffle(r, l.filter((p) => p !== home && !used.has(p))).slice(0, k), a = take(all.filter((p) => near(p) && sort(p) !== K), 2), b = take(all.filter((p) => !near(p) && sort(p) === K), 2), d = take(all.filter((p) => !near(p) && sort(p) !== K), 1); if (used.has(home) || a.length < 2 || b.length < 2 || !d.length) continue; const places = shuffle(r, [home, ...a, ...b, ...d]); for (const p of places) used.add(p); const ds = shuffle(r, [home.district, two]).map((q) => DISTRICTS[q]); return { nick: nicks[n], racket: rackets[n], who: body(10 + n), places, at: places.indexOf(home), clues: [`in ${ds[0]} or ${ds[1]}`, KINDS[K][0]] as [string, string], ride: (['sports', 'suv', 'pickup'] as CarId[])[n], paint: Math.floor(r() * 6) }; }
  });
  const names = shuffle(r, [...NAMES]), jobs = shuffle(r, [...JOBS]), combos = shuffle(r, INK.flatMap((ink) => DAY.flatMap((day) => CUP.map((cup) => ({ ink, day, cup }))))), suspects = combos.slice(0, 6).map((q, n) => ({ name: names[n], job: jobs[n], ...q })), dens = all.filter((p) => p.kind === 'dock' || p.kind === 'works');
  return { name, sign, leads, suspects, boss: Math.floor(r() * 6), den: pick(r, dens), runners: [0, 1, 2, 3, 4, 5].map((n) => ({ who: body(n), spots: shuffle(r, all.filter((p) => !used.has(p))).slice(0, 5), wheels: n % 3 === 2 })) };
}
/** Where somebody stands to keep an eye on a street. */
const out = (p: Place, along: number, off = 0): { x: number; z: number } => { const o = [[0, -1], [1, 0], [0, 1], [-1, 0]][p.front]; return { x: p.x + o[0] * off + (o[0] ? 0 : along), z: p.z + o[1] * off + (o[1] ? 0 : along) }; };

type Stage = 'yard' | 'boss' | 'car' | 'swap' | 'last';
export class Gang {
  p: Plan; /** The raid, while it is on. */ raid: { stage: Stage; left: number; t: number } | null = null; private cool = new Map<string, number>(); private every = 0; private told = new Set<string>(); private who: Person;
  constructor(private g: Game, public c: GangCareer) { this.p = plan(g.city, g.folk, c); const b = this.p.suspects[this.p.boss], f = g.folk[(c.seed >>> 3) % g.folk.length]; this.who = { ...f, id: 2030, name: b.name, age: 61, face: { ...f.face, hair: 4 }, load: '', wanted: '', drinks: false, notes: [], car: { ...f.car } }; }
  /** The two runners who can be found just now: one for each of the first two leads still open. */
  get loose(): number[] { return this.c.out.map((o, n) => (o ? -1 : n)).filter((n) => n >= 0).slice(0, 2); }
  knows(n: number): number { return (this.c.out[n * 2] ? 1 : 0) + (this.c.out[n * 2 + 1] ? 1 : 0); }
  get facts(): string[] { const b = this.p.suspects[this.p.boss]; return [`signs everything in ${b.ink}`, `takes the money ${b.day}`, `never drinks anything but ${b.cup}`].filter((_, n) => this.c.boss[n]); }
  /** Where a case stands, in a few words. */
  get line(): string { const c = this.c; return c.done ? `${this.p.name} are finished` : c.named ? `The raid is ready at ${this.p.den.name}` : c.boss.every(Boolean) ? 'Put a name to whoever is in charge' : `${c.out.filter(Boolean).length} of 6 runners, ${c.boss.filter(Boolean).length} of 3 lieutenants caught`; }
  private spot(n: number): Place { const q = this.p.runners[n].spots; return q[this.c.slips[n] % q.length]; }
  private ready(k: string): boolean { return this.g.sh.mins >= (this.cool.get(k) ?? -1); }

  // ── Every frame ────────────────────────────────────────────────
  tick(dt: number): void {
    const g = this.g, c = this.c; if (c.done) return; if (this.raid) { this.storm(this.raid, dt); return; } if ((this.every -= dt) > 0) return; this.every = 0.3; if (g.chase || g.stop || g.talk) return; const t = g.tr, m = t.me, h = t.here;
    if (!this.told.has('on') && g.now > 14) { this.told.add('on'); if (!c.out.some(Boolean)) { g.say(`Dispatch: "Somebody is leaving ${this.p.sign} at every robbery on the east side. They call themselves ${this.p.name}. Pick up a lookout, if you see one."`, 'hot'); g.fx.push('note'); } }
    for (const n of this.loose) { const tag = `gang-r${n}`, q = this.spot(n), at = out(q, 7.5, 0.4), d = Math.hypot(at.x - h.x, at.z - h.z), w = t.walkers.find((o) => o.tag === tag && o.doing === 'stand'); if (!this.ready(tag)) continue; if (!w) { if (d < 80 && !m.air) t.stand(this.p.runners[n].who, at.x, at.z, 0, tag); continue; } if (d > 100) { w.doing = 'gone'; continue; } if (d < 40 && !this.told.has(tag)) { this.told.add(tag); g.say(`Outside ${q.name}: ${HAIR[w.who.face.hair][0]} hair, ${COATS[w.who.face.coat][0]} coat, and ${this.p.sign} pinned to it. That is a lookout.`, 'hot'); }
      if (d < (m.siren && m.lights ? 45 : 13)) { if (this.p.runners[n].wheels && !m.foot) { w.doing = 'gone'; this.flee(w.who, at, tag, 'They see you, throw the feather away, and jump into a car.', n % 2 ? 'hatch' : 'sedan', n); } else g.footChase(w, m.siren && m.lights ? 'They heard you coming a block away, and they are off!' : 'They look at you, look at your badge, and run.'); return; } }
    if (c.named && Math.hypot(this.p.den.x - h.x, this.p.den.z - h.z) < 62 && !m.air && this.ready('raid')) this.begin();
  }
  private flee(who: Person, at: { x: number; z: number }, tag: string, text: string, type: CarId, paint: number): void { const g = this.g, e = g.city.curb(at.x, at.z), len = g.city.edge(e.a, e.b)!.len, ride = { type, paint, plate: `${this.p.name.slice(4, 6).toUpperCase()}K ${310 + paint * 37}`, light: false, reg: true }; g.startChase(g.tr.add(who, ride, e.a, e.b, clamp(e.s, 6, Math.max(6, len - 22)), 0, { tag, keep: true, v: 4 }), text); }

  // ── The raid ───────────────────────────────────────────────────
  private begin(): void {
    const g = this.g, D = this.p.den; if (this.raid) return; g.auto.stop(); this.raid = { stage: 'yard', left: 2, t: 0 }; g.say(`Dispatch: "All units, go. ${D.name} is surrounded. ${this.p.name} are inside, and they have seen you."`, 'hot'); g.fx.push('chase'); const e = g.city.curb(D.x, D.z), A = g.city.nodes[e.a], B = g.city.nodes[e.b], dx = Math.sign(B.x - A.x), dz = Math.sign(B.z - A.z), s0 = e.s, len = g.city.edge(e.a, e.b)!.len;
    /* Two units close one end of the street. The other end is how the last car gets out. */ const s = clamp(s0 - 34, 12, len - 12); g.tr.blocks.push({ x: A.x + dx * s, z: A.z + dz * s, h: Math.atan2(dx, dz), t: 240, a: e.a, b: e.b, used: true }); for (let k = 0; k < 2; k++) { const q = out(D, k ? 4 : -4, 1.2); g.tr.stand(this.hand(k), q.x, q.z, k * 2, `gang-y${k}`); }
  }
  private hand(k: number): Person { const b = this.g.folk[(this.c.seed + k * 61) % OLD_FOLK]; return { ...b, id: 2040 + k, load: '', wanted: '', notes: [], car: { ...b.car } }; }
  private storm(r: NonNullable<Gang['raid']>, dt: number): void {
    const g = this.g, t = g.tr, m = t.me; r.t += dt; const D = this.p.den, far = Math.hypot(D.x - t.here.x, D.z - t.here.z);
    if (r.stage === 'yard') { if (g.chase) { r.t = 0; return; } const w = t.walkers.find((q) => q.tag.startsWith('gang-y') && q.doing === 'stand'); if (!w || !r.left) { r.stage = 'boss'; r.t = 0; g.say(m.foot ? 'An engine starts somewhere inside. Get back to your car!' : 'An engine starts somewhere inside. Get ready!', 'hot'); return; } if (far > 260) { this.fail('You left the raid. By the time you are back, the place is empty.'); return; } if (r.t > 1.5 && t.far(w) < 24) { r.left--; r.t = 0; g.footChase(w, 'One of them breaks for the street!'); } }
    else if (r.stage === 'boss') { if (m.foot || m.air || r.t < 3) return; r.stage = 'car'; r.t = 0; const near = far < 130 ? D : t.here; this.flee(this.who, near, 'gang-boss', `The doors burst open. That is ${this.who.name} at the wheel!`, 'sports', 5); }
    else if (r.stage === 'car') { const c = g.chase?.car; if (!c) return; if (c.nerve < 52 || r.t > 45 || c.doing === 'halt') { if (g.heli.broken || !g.canFly()) { r.stage = 'last'; return; } c.doing = 'gone'; g.endChase(); r.stage = 'swap'; r.t = 0; const H = g.heli, s = Math.sin(m.h), k = Math.cos(m.h); H.mode = 'ground'; H.x = m.x + s * 24; H.z = m.z + k * 24; H.y = 0.24; H.h = m.h; H.spin = 0.6; H.vx = H.vz = 0; g.say('They swing into a parking garage, and three cars come out. Dispatch: "We need eyes in the sky. Air One is coming down in front of you. Get in!"', 'hot'); g.fx.push('radio'); } }
    else if (r.stage === 'swap') { if (!m.air && (m.foot || r.t < 75)) return; if (m.air && g.heli.y < 14) return; r.stage = 'last'; r.t = 0; const at = t.away(70, 190) ?? g.spot(70, 190), c = t.add(this.who, { type: 'suv', paint: 5, plate: 'TOP 001', light: false, reg: true }, at.a, at.b, at.s, 0, { tag: 'gang-boss', keep: true, v: 14 }); g.startChase(c, `There! The ${carName(c.ride)} with a hat on the dashboard. Keep the light on it, and the units will do the rest.`); }
    else if (!g.chase && !g.talk && r.t > 2) this.fail(`${this.who.name} is gone, for tonight.`);
  }
  private fail(text: string): void { this.raid = null; this.cool.set('raid', this.g.sh.mins + 60); for (const w of this.g.tr.walkers) if (w.tag.startsWith('gang-y')) w.doing = 'gone'; this.g.say(`${text} Dispatch: "They will be back for the money. Try again in an hour, or tomorrow."`, 'bad'); }

  // ── Caught, or not ─────────────────────────────────────────────
  slip(tag: string): void { const n = +tag.slice(6); if (tag.startsWith('gang-r')) { this.c.slips[n]++; this.cool.set(tag, this.g.sh.mins + 25); this.told.delete(tag); this.g.say('They will find another corner to stand on. Give it half an hour.'); } else if (tag.startsWith('gang-l')) { this.cool.set(tag, this.g.sh.mins + 30); this.g.say(`${this.p.leads[n].nick} left a coat behind, and will be back for it. Try the same place in half an hour.`); } }
  got(tag: string): Talk | null {
    const g = this.g, c = this.c, n = +tag.slice(6), end = (label: string, note = '') => [{ label, note, go: () => null }]; g.fx.push('note');
    if (tag.startsWith('gang-r')) { c.out[n] = true; const L = this.p.leads[n >> 1], k = n % 2, both = this.knows(n >> 1) === 2; g.award(15, `A lookout for ${this.p.name}`); return { who: this.p.runners[n].who, title: `One of ${this.p.name}`, clue: 'haunt', text: `"I only stand there! I am paid to stand!" They look at the car door, and at you. "It is ${L.nick} you want. Deals in ${L.racket}. I do not know the address. All I know is, it is ${L.clues[k]}."`, facts: both ? L.clues.map((q) => `${L.nick} is ${q}`) : undefined, opts: end('Write it down', both ? `That is enough to find ${L.nick}. See ${this.p.name} in your notebook` : `Somebody else knows the rest about ${L.nick}`) }; }
    if (tag.startsWith('gang-l')) { c.boss[n] = true; g.award(70, `Brought in ${this.p.leads[n].nick}`); g.trust(6); const f = this.facts, b = this.p.suspects[this.p.boss], say = [`The orders come on nice paper, signed in ${b.ink}`, `Somebody comes for the money ${b.day}`, `We met once. They would not drink anything but ${b.cup}`][n]; return { who: this.p.leads[n].who, title: this.p.leads[n].nick, clue: 'print', text: `"You have no idea who you are dealing with." A pause. "Neither do I, honestly. ${say}. That is all I know."`, opts: end('Write it down', f.length === 3 ? 'That is enough to put a name to it. See your notebook' : `${3 - f.length} more to talk to`) }; }
    if (tag.startsWith('gang-y')) return null; const b = this.p.suspects[this.p.boss]; this.raid = null; c.done = true; c.next = g.c.day + 5; g.award(450, `Broke up ${this.p.name}`); for (let d = 0; d < g.c.trust.length; d++) g.c.trust[d] = clamp(g.c.trust[d] + 10, 0, 100); g.fx.push('win'); return { who: this.who, title: b.name, text: `${b.name}, ${b.job}, steps out and straightens a cuff. "I should like ${b.cup}, please, and a lawyer." In the trunk there is a ledger in ${b.ink}, with every name in it. By morning ${this.p.name} are a story people tell in bars. You are in it. You get taller every time.`, opts: end('Take them in', 'It is over') };
  }

  // ── What the officer can do ────────────────────────────────────
  /** At one of the places a lieutenant might be. */
  prompt(add: (x: number, z: number, max: number, label: string, note: string, go: () => void, near?: number) => void): void {
    if (this.raid || this.c.done) return; this.p.leads.forEach((L, n) => { if (this.c.boss[n] || this.knows(n) < 2) return; L.places.forEach((p, k) => { if (this.c.tried[n].includes(k) || !this.ready(`gang-l${n}`)) return; const q = out(p, -5, 0.5); add(q.x, q.z, 15, `Ask for ${L.nick}`, p.name, () => this.g.walkTo(q.x, q.z, () => this.knock(n, k)), 4); }); });
  }
  private knock(n: number, k: number): void {
    const g = this.g, L = this.p.leads[n], p = L.places[k]; g.minutes(4); if (k !== L.at) { this.c.tried[n].push(k); g.minutes(8); g.say(`Nobody at ${p.name} has heard of ${L.nick}. You believe them. Twelve minutes gone.`, 'bad'); return; }
    const q = out(p, 8, 1); if (n === 1) { g.footChase(g.tr.stand(L.who, q.x, q.z, 0, `gang-l${n}`), `A chair falls over at the back. ${L.nick} is out of the side door!`); return; } this.flee(L.who, q, `gang-l${n}`, `The back door slams, and an engine starts. That is ${L.nick}. Back to your car!`, L.ride, L.paint); const c = g.chase!.car!; c.v = 0; c.hold = 0; const m = g.tr.me; if (Math.hypot(m.x - m.fx, m.z - m.fz) > 40) { const e = out(p, -9, 5); m.x = e.x; m.z = e.z; }
  }
  /** Put a name to whoever is in charge. */
  name(k: number): string {
    const g = this.g, c = this.c, s = this.p.suspects[k]; if (c.named || c.done || c.wrong.includes(k) || !c.boss.every(Boolean)) return ''; if (c.again > g.c.day) return 'The judge will not see you again until tomorrow.'; if (k !== this.p.boss) { c.wrong.push(k); c.again = g.c.day + 1; g.award(-60, `Accused ${s.name}`); for (let d = 0; d < g.c.trust.length; d++) g.c.trust[d] = clamp(g.c.trust[d] - 3, 0, 100); return `${s.name} has an alibi, a lawyer, and a photograph with the mayor. The judge will not see you again until tomorrow.`; }
    c.named = true; g.award(60, `Named the head of ${this.p.name}`); g.fx.push('win'); g.say(`The judge signs the warrant. Dispatch: "Everybody is in place at ${this.p.den.name}. We go when you get there."`, 'hot'); return `It is ${s.name}. The judge signs the warrant. The raid starts when you reach ${this.p.den.name}.`;
  }
  marks(): Mark[] { const o: Mark[] = [], c = this.c; if (c.done) return o; if (this.raid) { if (this.raid.stage === 'yard') o.push({ x: this.p.den.x, z: this.p.den.z, kind: 'gang', name: 'The raid' }); return o; } if (c.named) { if (this.ready('raid')) o.push({ x: this.p.den.x, z: this.p.den.z, kind: 'gang', name: `Raid: ${this.p.den.name}` }); return o; } for (const n of this.loose) if (this.ready(`gang-r${n}`)) { const q = this.spot(n); o.push({ x: q.x, z: q.z, kind: 'gang', name: `${this.p.name}: a lookout` }); } return o; }
}
