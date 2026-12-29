// The tow truck: wrecks, badly parked cars, and quietly taking back cars that nobody has been paying for.
import { OUT } from './city';
import { CARS, SHIFT_HOURS, clamp, pick, shuffle } from './data';
import type { Duty, Meters } from './duty';
import { carName, first, type Person } from './folk';
import type { Game, Mark, Prompt, Report, Talk } from './game';
import { Rescue, type Task } from './rescue';
import type { Car, Inputs, Walker } from './traffic';
import { CHASED, PARKED, REPOS, TOW_PERKS, TOW_RANKS, WRECKS, newTow, rankIn, type TowCareer, type TowId } from './trades';
import { PARK } from './wreck';

export type HaulKind = 'wreck' | 'park' | 'repo';
/** One car to fetch. awake: 0 the owner is asleep, 1 coming on foot, 2 driving after you, 3 has given up. */
export interface Haul { id: number; kind: HaulKind; state: 'new' | 'there' | 'on' | 'done' | 'lost'; title: string; radio: string; x: number; z: number; c: Car; who: Person; says: string; fair: boolean; lot: number; door: { x: number; z: number } | null; noise: number; awake: 0 | 1 | 2 | 3; dmg: number; took: number; par: number; t: number; met: boolean; pay: number; hand: boolean; clean: boolean }
/** The hook hangs this far behind the middle of the truck. */
export const HITCH = 3.95;
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

export class Tow implements Duty {
  c: TowCareer; jobs: Haul[] = []; task: Task | null = null; rides = 'tow truck'; brought = 'Dale brings the truck round, eating something.'; hunter: Car | null = null; private runner: Walker | null = null; private id = 0; private next = 2; private last = ''; private bump = 0; private hurt = 0; private lost = 0; private held = 0; private hunted = 0; private moved = 0; private ghost: { c: Car; x: number; z: number }[] = [];
  constructor(private g: Game) {
    this.c = g.c.tow ??= newTow(); const m = g.tr.me, p = this.side(g.city.place('garage')); m.x = p.x; m.z = p.z; m.h = p.h; m.ride = { type: 'tow' }; this.fit();
  }
  has(k: TowId): boolean { return this.c.perks.includes(k); }
  /** How far the cable reaches from the hook. */
  get reach(): number { return this.has('cable') ? 9 : 4.8; }
  get load(): Haul | null { return this.jobs.find((j) => j.state === 'on') ?? null; }
  /** The job you are at: hooked on, or right beside you. */
  get job(): Haul | null { return this.load ?? this.jobs.filter((j) => j.state === 'there').sort((a, b) => this.g.tr.far(a) - this.g.tr.far(b))[0] ?? null; }
  get busy(): boolean { return !!this.task || !!this.load; }
  get lit(): boolean { const j = this.job; return !!j && j.kind !== 'repo'; }
  private fit(): void { const t = this.g.tr, pull = this.has('pull'); t.quick = (pull ? 1.2 : 1) * (this.load && !pull ? 0.86 : 1); t.grip = 0.6; t.bar = 0.6; t.legs = 1.2; }
  /** The right-hand lane beside a spot. */
  private side(o: { x: number; z: number }, off = 2.1): { x: number; z: number; h: number; a: number; b: number; s: number; half: number } { const C = this.g.city, at = C.curb(o.x, o.z), A = C.nodes[at.a], B = C.nodes[at.b], e = C.edge(at.a, at.b)!, dx = Math.sign(B.x - A.x), dz = Math.sign(B.z - A.z), s = clamp(at.s, 15, Math.max(15, e.len - 15)); return { x: A.x + dx * s - dz * off, z: A.z + dz * s + dx * off, h: Math.atan2(dx, dz), a: at.a, b: at.b, s, half: e.half }; }
  /** Where this one has to go. */
  yard(j: Haul): { x: number; z: number; name: string } { const p = this.g.city.closest(j.kind === 'wreck' ? 'garage' : 'dock', j), s = this.side(p); return { x: s.x, z: s.z, name: j.kind === 'wreck' ? p.name : 'The impound yard' }; }

  // ── Finding work ───────────────────────────────────────────────
  private free(): Person { const g = this.g, out = new Set(g.tr.cars.map((c) => c.who.id)); for (const j of this.jobs) out.add(j.who.id); return pick(g.r, g.crowd.filter((p) => !p.jailed && !out.has(p.id))); }
  /** Make a job somewhere in reach, or nothing if there is no room for one. */
  make(kind: HaulKind): Haul | null {
    const g = this.g, C = g.city, r = g.r, h = g.tr.here, fits = (p: { x: number; z: number }) => { const d = Math.hypot(p.x - h.x, p.z - h.z); return d > 110 && d < 620 && C.road(h.x, h.z, p.x, p.z) < 950; }, who = this.free(), j: Haul = { id: ++this.id, kind, state: 'new', title: '', radio: '', x: 0, z: 0, c: null!, who, says: '', fair: false, lot: -1, door: null, noise: 0, awake: 0, dmg: 0, took: 0, par: 0, t: 0, met: false, pay: 0, hand: true, clean: true }, tag = `tow:${j.id}`;
    if (kind === 'wreck') {
      const l = g.around.filter((p) => p.kind !== 'station' && p.kind !== 'garage' && fits(p)); if (!l.length) return null; const p = pick(r, l), at = this.side(p), [radio, says] = pick(r, WRECKS), c = g.tr.add(who, who.car, at.a, at.b, at.s, 0, { doing: 'wreck', keep: true, v: 0, tag, dent: 0.3 + r() * 0.6, side: (r() - 0.5) * 1.2 }); c.h += (r() - 0.5) * 0.5; const X = Math.sin(at.h), Z = Math.cos(at.h); g.tr.stand(who, c.x - Z * (at.half - 0.6), c.z + X * (at.half - 0.6), at.h + Math.PI / 2, `${tag}:who`);
      Object.assign(j, { c, x: c.x, z: c.z, says, pay: 26, title: `Wreck at ${p.name}`, radio: `${radio} It is outside ${p.name}.` });
    } else if (kind === 'park') {
      const cars = C.lots(h.x, h.z, 640), l = C.small(h.x, h.z, 620).filter(([n, p]) => p.kind === 'hydrant' && !C.broken.has(n) && fits(p) && !cars.some(([k, q]) => !C.broken.has(PARK + k) && Math.hypot(q.x - p.x, q.z - p.z) < 7.5)).map(([, p]) => p); if (!l.length) return null; const p = pick(r, l), at = this.side(p), o = this.side(p, Math.min(4.35, at.half - 1.1)), w = pick(r, PARKED), c = g.tr.add(who, who.car, at.a, at.b, at.s, 0, { doing: 'wreck', keep: true, v: 0, tag }); if (Math.hypot(o.x - p.x, o.z - p.z) > 9) { c.doing = 'gone'; return null; } c.x = o.x; c.z = o.z; c.h = o.h;
      Object.assign(j, { c, x: c.x, z: c.z, says: w.says, fair: w.fair, pay: 24, title: 'Car on a hydrant', radio: w.radio });
    } else {
      const all = C.lots(h.x, h.z, 620), l = (g.west ? shuffle(r, all).slice(0, 150) : all).map(([n, p]) => ({ p, n, b: C.about(p.x, p.z, 17).find((b) => b.home) })).filter((q) => q.b && !C.broken.has(PARK + q.n) && fits(q.p)); if (!l.length) return null; const { p, n, b } = pick(r, l), [ox, oz] = OUT[b!.front], at = C.curb(p.x, p.z), c = g.tr.add(who, who.car, at.a, at.b, 5, 0, { doing: 'wreck', keep: true, v: 0, tag }); C.broken.add(PARK + n); g.tr.stir++; c.x = p.x; c.z = p.z; c.h = p.a;
      Object.assign(j, { c, x: c.x, z: c.z, lot: PARK + n, door: { x: b!.x + ox * (b!.w / 2 + 1.2), z: b!.z + oz * (b!.d / 2 + 1.2) }, says: pick(r, REPOS), pay: 44, title: `Repo: ${carName(who.car)}`, radio: `Repo job. ${carName(who.car)}, belongs to ${who.name}. ${pick(r, ['Try not to wake anybody.', 'Go in quiet.', 'In and out, like a ghost with a truck.'])}` });
    } return j;
  }
  private pace(): void {
    const g = this.g, live = this.jobs.filter((j) => j.state === 'new' || j.state === 'there' || j.state === 'on'); if (g.sh.mins < this.next || g.sh.mins > SHIFT_HOURS * 60 - 35 || live.length > (this.c.rank > 1 ? 1 : 0)) return;
    const l: HaulKind[] = this.c.day === 1 && !this.id ? ['wreck'] : (['wreck', 'park', 'repo', 'repo'] as HaulKind[]).filter((k) => k !== this.last), j = this.make(pick(g.r, l)); this.next = g.sh.mins + 4; if (!j) return; this.take(j);
  }
  /** Put a job on the books. */
  take(j: Haul): void { const g = this.g; this.jobs.push(j); this.last = j.kind; this.next = g.sh.mins + 70; g.say(`Marge: "${j.radio}"`, 'call'); g.fx.push('radio'); if (!this.load && (!g.way || !this.jobs.some((q) => q !== j && (q.state === 'new' || q.state === 'there')))) g.way = { x: j.x, z: j.z, name: j.title }; }

  // ── The hook ───────────────────────────────────────────────────
  hook(): { x: number; z: number } { const m = this.g.tr.me; return { x: m.x - Math.sin(m.h) * HITCH, z: m.z - Math.cos(m.h) * HITCH }; }
  private ends(c: Car): { x: number; z: number; rev: boolean }[] { const L = CARS[c.ride.type].len / 2, s = Math.sin(c.h) * L, k = Math.cos(c.h) * L; return [{ x: c.x + s, z: c.z + k, rev: false }, { x: c.x - s, z: c.z - k, rev: true }]; }
  /** How far the hook is from the nearest end of a car, and which end. */
  gap(c: Car): { d: number; rev: boolean } { const h = this.hook(), [f, b] = this.ends(c).map((e) => ({ d: Math.hypot(e.x - h.x, e.z - h.z), rev: e.rev })); return f.d <= b.d ? f : b; }
  /** Dale waves the truck into the best spot he can find: straight in line, hook toward the car. */
  line(j: Haul): void {
    const g = this.g, m = g.tr.me; let best = 1e9, at = { x: m.x, z: m.z, h: m.h }; for (const e of this.ends(j.c)) for (const t of [0, 0.35, -0.35, 0.8, -0.8, 1.3, -1.3]) { const h = Math.atan2(e.x - j.c.x, e.z - j.c.z) + t, x = e.x + Math.sin(h) * (HITCH + 0.7), z = e.z + Math.cos(h) * (HITCH + 0.7); let bad = Math.abs(t) * 0.8 + Math.hypot(x - m.x, z - m.z) * 0.01; for (const s of [2.4, 0, -2.4]) if (g.city.bump({ x: x + Math.sin(h) * s, z: z + Math.cos(h) * s }, 1.1)) bad += 5; if (g.tr.cars.some((c) => c !== j.c && Math.hypot(c.x - x, c.z - z) < 5)) bad += 4; if (!g.city.onRoad(x, z)) bad += 0.6; if (bad < best) { best = bad; at = { x, z, h }; } }
    m.x = at.x; m.z = at.z; m.h = at.h; m.v = m.vx = m.vz = 0; g.fx.push('beep'); j.hand = false; if (g.owns('dale')) { g.minutes(0.5); g.say('Dale has it lined up before you have found your gloves.'); } else { g.minutes(3); if (j.kind === 'repo') this.wake(j, 14); g.say(pick(g.r, ['Dale waves you back. "Left. Left. No, my left."', 'Dale waves you back, holding a sandwich. "Good. Good. Stop. You are done."'])); }
  }
  private attach(j: Haul): void {
    const g = this.g, need = j.kind === 'repo' ? 4 : 3, wide = 0.22, lo = 0.2 + g.r() * (0.6 - wide); g.tr.me.v = g.tr.me.vx = g.tr.me.vz = 0;
    this.task = { kind: 'winch', title: j.kind === 'repo' ? 'Hook it up. Quietly' : 'Hook it up', verb: 'Pull', t: 0, pace: 0.5 * g.ease, lo, hi: lo + wide, good: 0, need, bad: 0, flash: 0, end: () => this.on(j) };
  }
  tap(): void { const t = this.task, j = this.job, b = t?.bad ?? 0; if (!t) return; Rescue.press(this, this.g); if (j?.kind === 'repo') this.wake(j, t.bad > b ? 15 : 2); else if (j && t.bad > b) j.dmg = clamp(j.dmg + 0.04, 0, 1); }
  /** The car is on. From here it goes wherever the truck goes. */
  private on(j: Haul): void {
    const g = this.g, e = this.gap(j.c), c = j.c, h = this.hook(), end = this.ends(c)[e.rev ? 1 : 0]; g.tr.cars = g.tr.cars.filter((q) => q !== c); c.kn = undefined; c.slew = undefined; g.tr.tow = { c, rev: e.rev, rope: Math.max(0, Math.hypot(end.x - h.x, end.z - h.z)), up: 0 }; j.state = 'on'; j.took = g.sh.mins; const y = this.yard(j); j.par = g.city.road(c.x, c.z, y.x, y.z) / 10 / 1.75 + 14; this.moved = 0; this.hurt = g.tr.me.hurt; g.fx.push('clank', 'winch'); g.way = y; this.fit(); g.auto.stop();
    if (j.kind === 'park' && !j.met) { j.met = true; g.talk = this.excuse(j); } else g.say(j.kind === 'repo' && !j.awake ? 'It is on the hook, and nobody has stirred. Now go, gently.' : `It is on the hook. Take it to ${y.name === 'The impound yard' ? 'the impound yard' : y.name}.`);
  }
  /** Let go of the car where it is. */
  private off(j: Haul, doing: 'wreck' | 'gone'): void { const t = this.g.tr; if (t.tow?.c === j.c) { t.tow = null; j.c.doing = doing; j.c.v = 0; if (doing !== 'gone') t.cars.push(j.c); } else j.c.doing = doing; if (this.g.way && !this.jobs.some((q) => q !== j && q.state === 'new')) this.g.way = null; this.fit(); }

  // ── Owners ─────────────────────────────────────────────────────
  private excuse(j: Haul): Talk {
    const g = this.g; return { who: j.who, title: j.who.name, about: `${carName(j.who.car)}, parked on a hydrant`, text: j.says, opts: [
      { label: 'Tow it anyway', note: 'Rules are rules', go: () => { if (j.fair) { g.trust(-5, j); j.pay *= 0.9; g.miss(`${j.who.name} had a good reason, and lost their car for the day.`); g.say(`${first(j.who)} does not argue. That is worse, somehow.`, 'bad'); } else { g.trust(2, j); g.say(`${first(j.who)} watches the car go up, and takes a photo of it.`); } return null; } },
      { label: 'Let them have it back', note: 'No tow, no fee', kind: 'good', go: () => { j.state = 'done'; const at = { x: j.c.x, z: j.c.z }; this.off(j, 'gone'); g.bring(j.who, g.city.curb(at.x, at.z), { v: 0 }); this.next = g.sh.mins + 5; if (j.fair) { g.award(18, 'Knew a good reason when you heard one'); g.trust(5, j); } else { g.award(3, 'Fell for it'); g.say('They drive off, laughing. In the mirror they park on another hydrant.', 'bad'); } return null; } },
    ] };
  }
  /** Make some noise near a sleeping house. */
  wake(j: Haul, n: number): void {
    const g = this.g; if (j.kind !== 'repo' || j.awake || j.state === 'new' || j.state === 'done' || !j.door) return; j.noise = clamp(j.noise + n * (n > 0 && this.has('quiet') ? 0.5 : 1), 0, 100); if (j.noise < 100) return;
    j.awake = 1; j.clean = false; const o = { ...j.door }; g.city.bump(o, 0.4); this.runner = g.tr.stand(j.who, o.x, o.z, 0, `${j.c.tag}:who`); this.runner.doing = 'run'; this.runner.mind = 'after'; g.say(pick(g.r, CHASED), 'hot'); g.fx.push('door', 'chase');
  }
  private confront(j: Haul): Talk {
    const g = this.g; j.met = true; const stay = () => { j.awake = 3; if (this.runner) { this.runner.doing = 'stand'; this.runner.mind = undefined; this.runner.keep = false; this.runner = null; } };
    return { who: j.who, title: j.who.name, about: `Repo: ${carName(j.who.car)}`, text: pick(g.r, [`"That is my car," says ${first(j.who)}, and gets between you and it, in slippers.`, `${first(j.who)} is out of breath, and holding a garden rake. "Leave it," they say. "Please. Or else. Whichever works."`]), facts: [j.says], opts: [
      { label: 'Show them the papers', note: this.has('charm') ? 'They usually listen to you' : 'They may listen, or they may not', go: () => { if (g.r() < (this.has('charm') ? 0.88 : 0.55)) { stay(); g.award(8, 'Talked an owner round'); return { who: j.who, title: j.who.name, text: 'They read all four pages under the porch light. "That is my signature," they admit, and hand you the spare key.', opts: [{ label: 'Take the key', note: '', go: () => null }] }; } if (j.state !== 'on') { stay(); this.fail(j, `${j.who.name} sat on the hood until you went away.`); return { who: j.who, title: j.who.name, text: 'They read the first page, fold it up small, and eat it. Then they climb onto the hood and lie down. "I have all night," they say. You do not.', opts: [{ label: 'Give up on this one', note: '', go: () => null }] }; } j.pay *= 0.8; j.awake = 2; this.follow(j); return { who: j.who, title: j.who.name, text: 'They read the first page, fold it up small, and eat it. "What papers?" they say. Then they run for the neighbor\'s car.', opts: [{ label: 'Go!', note: '', kind: 'go', go: () => null }] }; } },
      { label: 'Let them get their things out first', note: 'Takes a while, but it is only decent', kind: 'good', go: () => { stay(); g.minutes(9); j.par += 9; j.pay *= 0.8; g.trust(4, j); return { who: j.who, title: j.who.name, text: pick(g.r, ['Two umbrellas, a car seat, and a bowling ball. "Thank you," they say. "The bank was never this nice."', 'It takes three trips. The last one is a cactus called Raymond. They shake your hand.']), opts: [{ label: 'Good luck to them', note: '', go: () => null }] }; } },
      { label: 'Leave the car', note: 'The bank will be cross. Marge will be crosser', go: () => { stay(); this.fail(j, `You left ${first(j.who)} their car.`); g.trust(6, j); return null; } },
    ] };
  }
  /** The owner has found something to drive. */
  private follow(j: Haul): void {
    const g = this.g, t = g.tr; if (this.runner) { this.runner.doing = 'gone'; this.runner = null; } const ride = { ...pick(g.r, g.folk).car }; let at = g.city.curb(j.door!.x, j.door!.z); if (Math.hypot(j.door!.x - t.here.x, j.door!.z - t.here.z) > 120) at = t.away(50, 130) ?? at; j.awake = 2; this.lost = this.held = this.hunted = 0; this.hunter = t.add(j.who, ride, at.a, at.b, at.s, at.b, { doing: 'hunt', keep: true, v: 4, tag: 'hunter' }); g.say(`${first(j.who)} is coming after you in a ${carName(ride)}. Lose them, or beat them to the yard!`, 'hot'); g.fx.push('chase');
  }
  private calm(text: string, kind = ''): void { if (this.hunter) { this.hunter.doing = 'go'; this.hunter.keep = false; this.hunter.path = []; this.hunter.goal = 0; this.hunter = null; } const j = this.load; if (j) j.awake = 3; this.g.say(text, kind); }
  private fail(j: Haul, why: string): void { const g = this.g; j.state = 'lost'; this.off(j, 'wreck'); j.c.keep = false; this.ghost.push({ c: j.c, x: j.c.x, z: j.c.z }); if (this.hunter) this.calm(''); g.miss(why); g.fx.push('bad'); this.task = null; this.next = g.sh.mins + 6; this.back(j); }
  /** Give the parking spot back to the city. */
  private back(j: Haul): void { if (j.lot >= 0 && j.state === 'done') { this.g.city.broken.delete(j.lot); this.g.tr.stir++; j.lot = -1; } }

  // ── Delivering ─────────────────────────────────────────────────
  deliver(j: Haul): void {
    const g = this.g, late = g.sh.mins - j.took - j.par, quick = late < -4; j.state = 'done'; this.off(j, 'wreck'); this.ghost.push({ c: j.c, x: j.c.x, z: j.c.z }); j.c.tag = 'dropped'; g.way = null; this.next = g.sh.mins + 4 + g.r() * 6; g.fx.push('clank', 'win');
    const n = j.pay * (1 - j.dmg * 0.6) * (quick ? 1.2 : late > 25 ? 0.8 : 1) * (this.has('rates') ? 1.2 : 1), S = this.c.stats; if (j.kind === 'wreck') S.wrecks++; else if (j.kind === 'park') S.parked++; else S.repos++; g.award(n, { wreck: 'Wreck delivered', park: 'Car impounded', repo: 'Car repossessed' }[j.kind]); if (j.dmg < 0.02) g.award(5, 'Not a scratch on it'); if (j.hand) g.award(4, 'Backed up to it yourself'); if (j.kind === 'repo' && j.clean) { S.quiet++; g.award(12, 'Nobody woke up'); } if (this.hunter) this.calm(`The gate shuts behind you. ${first(j.who)} stops outside, leans on the horn for a while, and goes home.`); if (j.dmg > 0.4) g.miss(`A ${carName(j.who.car)} reached the yard in worse shape than it left.`);
    g.say(j.kind === 'wreck' ? pick(g.r, ['The mechanic looks at it and takes their hat off.', '"I can fix that," says the mechanic. "I do not want to, but I can."']) : pick(g.r, ['The gate closes behind it. The yard dog signs for it, in a way.', 'It goes in a row with the others. They all look sorry.']));
    if (j.kind === 'repo' && g.r() < 0.16 && g.c.cases.filter((q) => q.state === 'open').length < 5) { g.newCase(); g.award(8, 'Handed something in'); g.say('There is a bag in the trunk, and it does not belong to the owner. You hand it in. The police have a new case on their desk.', 'lamp'); }
    this.back(j);
  }

  tick(dt: number, i: Inputs): void {
    this.g.auto.rush = !!this.hunter;
    const g = this.g, t = g.tr, m = t.me, T = this.task; if (T) { T.t += dt; T.flash *= Math.exp(-dt * 5); if (Math.hypot(i.mx, i.mz) > 0.5 || (!m.foot && Math.abs(i.gas) > 0.6 && T.t > 0.6)) this.task = null; }
    m.siren = false; this.pace(); this.bump = Math.max(0, this.bump - dt); this.haul(dt);
    for (const j of this.jobs) {
      j.t += dt; const d = t.far(j); if (j.state === 'new' && d < 48) { j.state = 'there'; if (g.way && Math.hypot(g.way.x - j.x, g.way.z - j.z) < 5) g.way = null; g.say(j.kind === 'repo' ? `There it is. ${j.says} Keep the noise down.` : j.kind === 'park' ? 'There it is, on the hydrant, looking pleased with itself.' : 'There it is. Back up to it.'); } else if (j.state === 'there' && d > 120) j.state = 'new';
      if (j.state === 'new' && j.t > 260) { j.state = 'lost'; j.c.keep = false; j.c.doing = 'gone'; g.miss(j.kind === 'repo' ? `${j.who.name} moved the ${carName(j.who.car)} before you came.` : 'Another company took one of your jobs.'); g.say('Marge: "Forget that one. Somebody else took it."', 'bad'); if (g.way && Math.hypot(g.way.x - j.x, g.way.z - j.z) < 5) g.way = null; if (j.lot >= 0) { g.city.broken.delete(j.lot); t.stir++; j.lot = -1; } }
      if (j.kind === 'repo' && j.door && !j.awake && (j.state === 'there' || j.state === 'on')) { const near = Math.hypot(m.x - j.door.x, m.z - j.door.z); if (near < 55) { const v = Math.abs(m.v), n = (m.foot ? 0 : v > 3 ? (v - 2) * 1.5 : i.gas ? 1.2 : -1.5) + (m.lights ? 5 : 0); this.wake(j, n * dt * (near < 30 ? 1 : 0.4)); } }
    }
    this.owner(dt); this.ghost = this.ghost.filter((o) => { if (t.far(o) < 90) return true; o.c.doing = 'gone'; const j = this.jobs.find((q) => q.c === o.c); if (j) { j.state = 'done'; this.back(j); } return false; }); this.jobs = this.jobs.filter((j) => j.lot >= 0 || (j.state !== 'done' && j.state !== 'lost'));
  }
  /** Somebody in a bathrobe, on foot and then on wheels. */
  private owner(dt: number): void {
    const g = this.g, t = g.tr, m = t.me, w = this.runner, j = this.jobs.find((q) => q.awake === 1 && (q.state === 'there' || q.state === 'on')); if (w && j) { const to = m.foot ? t.here : t.window(m), d = Math.min(t.far(w), Math.hypot(to.x - w.x, to.z - w.z)); if (d < 2.6 && Math.abs(m.v) < 3) { w.doing = 'stand'; this.task = null; g.fx.push('yell'); if (m.v) m.v = m.vx = m.vz = 0; g.talk = this.confront(j); return; } if (d > 26 && j.state === 'on') this.follow(j); else if (d > 90) { w.doing = 'gone'; this.runner = null; j.awake = 3; } }
    const c = this.hunter, L = this.load; if (!c) return; if (c.doing !== 'hunt' || !L) { if (c.doing === 'hunt') { c.doing = 'go'; c.keep = false; c.path = []; } this.hunter = null; return; } this.hunted += dt; const d = t.far(c), y = this.yard(L), safe = t.far(y) < 40; this.lost = d > 135 ? this.lost + dt : 0; if (this.lost > 2.5) { this.calm(`You have lost them. ${first(L.who)} is shouting at a mailbox three streets away.`); g.award(10, 'Shook off the owner'); return; } if (this.hunted > 75) { this.calm('They have run out of gas. They were always going to.'); return; }
    const by = Math.min(d, Math.hypot(c.x - L.c.x, c.z - L.c.z)); if (by < 9.5 && !this.bump) { this.bump = 3.2; this.scrape(L, 0.07); c.shake = 1; g.fx.push('bump'); g.say(pick(g.r, ['They give the back a shove. It is their own car.', '"PULL OVER!" they shout. That is not how this works.', 'They are throwing breadsticks at you now.'])); }
    this.held = !safe && Math.abs(m.v) < 1.6 && (by < 14 || (c.v < 0.5 && d < 34)) ? this.held + dt : 0; if (this.held > 4) { this.fail(L, `${L.who.name} caught you standing still, and took the car back.`); g.say(`${first(L.who)} is out of the car and has the hook off before you can open your door. They bow, and drive away.`, 'bad'); }
  }
  private scrape(j: Haul, n: number): void { j.dmg = clamp(j.dmg + n * (this.has('straps') ? 0.5 : 1), 0, 1); }
  /** The car on the hook swings along behind the truck. */
  private haul(dt: number): void {
    const g = this.g, t = g.tr, m = t.me, H = t.tow, j = this.load; if (!H || !j) return; const c = H.c, K = CARS[c.ride.type], h = this.hook(); H.rope = Math.max(0, H.rope - dt * 2.6); H.up = clamp(H.up + (H.rope < 0.1 ? dt * 0.9 : 0), 0, 1); const far = K.len * 0.8 + 0.25 + H.rope, f = H.rev ? -1 : 1, P = { x: c.x - Math.sin(c.h) * f * K.len * 0.3, z: c.z - Math.cos(c.h) * f * K.len * 0.3 }; let a = Math.atan2(h.x - P.x, h.z - P.z); if (H.rope < 0.1) a = m.h + clamp(wrap(a - m.h), -0.95, 0.95);
    const at = { x: h.x - Math.sin(a) * far, z: h.z - Math.cos(a) * far }, x = at.x, z = at.z; this.moved += Math.abs(m.v) * dt; if (this.moved > 14 && g.city.bump(at, 0.85)) { const n = Math.hypot(at.x - x, at.z - z); a = m.h + clamp(wrap(Math.atan2(h.x - at.x, h.z - at.z) - m.h), -1.05, 1.05); if (n > 0.06 && Math.abs(m.v) > 4 && !this.bump) { this.bump = 0.9; this.scrape(j, 0.03 + Math.abs(m.v) * 0.004); g.fx.push('bump'); } }
    c.h = wrap(H.rev ? a + Math.PI : a); c.x = h.x - Math.sin(a) * (far - K.len * 0.3); c.z = h.z - Math.cos(a) * (far - K.len * 0.3); c.v = Math.abs(m.v); c.brake = m.brake; j.x = c.x; j.z = c.z;
    if (m.hurt > this.hurt + 0.004) this.scrape(j, (m.hurt - this.hurt) * 0.9); this.hurt = m.hurt; if (this.moved > 14 && !this.bump) for (const q of t.cars) if (Math.hypot(q.x - c.x, q.z - c.z) < 2.3) { this.bump = 1.2; this.scrape(j, 0.08); q.shake = 1; g.fx.push('bump'); break; }
  }

  // ── On screen ──────────────────────────────────────────────────
  swap(): void { this.g.toCar(); }
  ready(): void { /* There is only the one truck. */ }
  short(x: number, z: number): number { return this.jobs.some((j) => j.state !== 'on' && Math.hypot(j.x - x, j.z - z) < 12) ? 13 : 0; }
  marks(): Mark[] { const o: Mark[] = [], g = this.g, L = this.load; if (L) { const y = this.yard(L); o.push({ x: y.x, z: y.z, kind: 'base', name: y.name }); } for (const j of this.jobs) if (j.state === 'new' || j.state === 'there') o.push({ x: j.x, z: j.z, kind: 'call', name: j.title }); if (g.way) o.push({ ...g.way, kind: 'way' }); return o; }
  prompt(): Prompt | null {
    const g = this.g, m = g.tr.me, T = this.task, L = this.load; if (T) return { label: T.verb, note: '', off: '', go: () => this.tap() }; const off = Math.abs(m.v) < 3 ? '' : 'Stop first'; if (L) { const y = this.yard(L), n = g.tr.far(y) < 24; return n && !m.foot ? { label: 'Drop it off', note: y.name, off, go: () => this.deliver(L) } : m.foot ? { label: 'Get back in the truck', note: '', off: '', go: () => g.toCar() } : null; }
    const j = this.jobs.filter((q) => q.state === 'there').sort((a, b) => g.tr.far(a) - g.tr.far(b))[0]; if (!j) return null; const w = j.kind === 'wreck' && !j.met ? g.tr.walkers.find((q) => q.tag === `${j.c.tag}:who`) : null; if (w && g.tr.far(w) < (m.foot ? 14 : 9)) return { label: `Talk to ${first(j.who)}`, note: 'What happened here?', off, go: () => g.walkTo(w.x + (g.tr.here.x > w.x ? 1.2 : -1.2), w.z, () => { j.met = true; m.fh = Math.atan2(w.x - m.fx, w.z - m.fz); w.h = m.fh + Math.PI; g.talk = { who: j.who, title: j.who.name, about: carName(j.who.car), text: j.says, opts: [{ label: 'Offer them a ride to the garage', note: 'They will talk the whole way', kind: 'good', go: () => { w.doing = 'gone'; g.trust(3, j); g.award(5, 'Gave somebody a ride'); g.say(`${first(j.who)} climbs into the truck and starts telling you about their knee.`); return null; } }, { label: 'Tell them you will take care of it', note: '', go: () => { w.doing = 'walk'; w.keep = false; g.tr.home(w); return null; } }] }; }) };
    if (m.foot) return { label: 'Get back in the truck', note: '', off: '', go: () => g.toCar() }; const e = this.gap(j.c); if (e.d < this.reach) return { label: 'Hook it up', note: j.kind === 'repo' ? 'Every slip makes a noise' : 'Press when the marker is in the green', off, go: () => this.attach(j) }; return g.tr.far(j) < 34 ? { label: 'Let Dale line you up', note: g.owns('dale') ? 'Quick and quiet' : 'Or back up to it yourself, for a bonus', off, go: () => this.line(j) } : null;
  }
  meters(): Meters | null { const L = this.load, j = this.job; if (!j) return null; const house = j.kind === 'repo' && !j.awake && j.door && this.g.tr.far(j.door) < 60; return { a: house ? 'Noise' : this.hunter ? `${first(j.who)} is behind you` : L ? 'On time' : 'At the job', b: house ? (j.noise > 70 ? 'They are stirring' : j.noise > 35 ? 'A light sleeper' : 'All quiet') : this.hunter ? `${Math.round(this.g.tr.far(this.hunter))} m` : L ? `${Math.max(0, Math.round(j.par - (this.g.sh.mins - j.took)))} min` : '', p: house ? j.noise / 100 : this.hunter ? clamp(1 - this.g.tr.far(this.hunter) / 135, 0, 1) : L ? clamp(1 - (this.g.sh.mins - j.took) / j.par, 0, 1) : 0, hot: house ? j.noise > 60 : !!this.hunter, c: L ? 'The car' : 'Hook', d: L ? (j.dmg < 0.02 ? 'Not a scratch' : j.dmg < 0.25 ? 'A few scratches' : j.dmg < 0.6 ? 'Rather bent' : 'Hardly a car') : `${this.gap(j.c).d.toFixed(0)} m away`, q: L ? 1 - j.dmg : clamp(1 - this.gap(j.c).d / 25, 0, 1), hot2: !!L && j.dmg > 0.4 }; }
  hint(touch: boolean): string {
    const g = this.g, m = g.tr.me, j = this.job; if (this.task) return this.task.title; if (this.hunter) return 'Keep moving. <b>Do not stop</b> until you lose them or reach the yard.'; if (this.load) return this.load.kind === 'repo' && !this.load.awake && this.load.noise > 0 && g.tr.far(this.load.door!) < 55 ? 'Drive off <b>slowly</b>. Engines wake people.' : this.c.day === 1 && !this.c.stats.wrecks ? 'The car swings wide behind you. Take corners <b>wide and slow</b>.' : ''; if (j?.awake === 1) return j.state === 'there' ? 'They are coming! Hook it up fast, or be ready to <b>talk</b>.' : '';
    if (j && !m.foot && this.gap(j.c).d > this.reach) return j.kind === 'repo' && m.lights ? `Turn off the <b>lights</b>. ${touch ? 'Tap the light button.' : 'Press <b>L</b>.'}` : 'Turn round, and <b>back up</b> to either end of the car.'; if (!j && !this.jobs.length && this.c.day === 1 && !this.c.stats.wrecks) return 'Take a look around town. Marge will be on the radio soon.'; return '';
  }
  report(): Report { const g = this.g, c = this.c, was = c.rank, now = Math.max(was, rankIn(TOW_RANKS, c.merit)), up = now > was, s = g.sh.merit; if (up) { c.owed += now - was; c.rank = now; } c.day++; g.pack(); return { lines: g.sh.log, missed: g.sh.missed, court: [], merit: s, rank: TOW_RANKS[now][0], up, head: pick(g.r, s > 130 ? ['CITY WAKES TO EMPTY DRIVEWAYS', 'HOOK, LINE AND SEDAN', 'ROADS CLEAR, OWNERS LESS SO'] : s < 20 ? ['QUIET NIGHT AT THE TOW YARD', 'YARD DOG STARS IN SLOW NEWS DAY'] : ['TOW TRUCK SEEN EVERYWHERE', 'MY CAR WAS RIGHT HERE, SAYS MAN', 'IMPOUND YARD NEARLY FULL']), trust: g.c.trust, perk: c.owed > 0 && c.perks.length < Object.keys(TOW_PERKS).length }; }
}
