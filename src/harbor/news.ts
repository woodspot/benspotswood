// Sky Nine: the news helicopter. Find the story, circle it for good pictures, and get it on the air before Channel 6 does.
import { houseFire, front, type Blaze } from './blaze';
import { SHIFT_HOURS, clamp, pick } from './data';
import type { Duty, Meters } from './duty';
import { address, type Person } from './folk';
import type { Game, Mark, Prompt, Report, Talk } from './game';
import { PAD } from './outskirts';
import type { Task } from './rescue';
import type { Car, Inputs, Walker } from './traffic';
import { BEATS, NEWS_PERKS, NEWS_RANKS, newNews, rankIn, type Beat, type NewsCareer, type NewsId } from './trades';

/** One story. sides: how much has been filmed from each of eight directions. rival: minutes until Channel 6 is there. */
export interface Story { id: number; beat: Beat; title: string; tip: string; x: number; z: number; left: number; rival: number; first: boolean; film: number; sides: number[]; car: Car | null; who: Walker | null; cars: Car[]; folk: Walker[]; blaze: Blaze | null; /** The named place it is at, or -1. */ place: number; done: boolean; /** Part of something bigger. */ tag?: boolean }
/** Each side of a story is worth this much film, so it takes a trip round it to fill the reel. */
const SIDE = 24, ENOUGH = 35;

export class News implements Duty {
  c: NewsCareer; jobs: Story[] = []; task: Task | null = null; rides = 'news van'; brought = 'An intern brings the van round.'; lit = false; rolling = false; /** How good the picture is right now, from 0 to 1, and what is wrong with it. */ shot = 0; note = ''; /** The other channel's helicopter. */ rival: { x: number; y: number; z: number; h: number; roll: number; spin: number; s: Story } | null = null; private id = 0; private next = 1; private last: Beat[] = []; private clock = 0; private tail: { cars: Car[]; folk: Walker[]; x: number; z: number }[] = []; private head = '';
  constructor(private g: Game) {
    this.c = g.c.news ??= newNews(); const t = g.tr, m = t.me, H = g.heli, p = g.city.place('airport'), at = g.city.curb(p.x, p.z), A = g.city.nodes[at.a], B = g.city.nodes[at.b], dx = Math.sign(B.x - A.x), dz = Math.sign(B.z - A.z); m.x = A.x + dx * at.s - dz * 2.1; m.z = A.z + dz * at.s + dx * 2.1; m.h = Math.atan2(dx, dz); m.ride = { type: 'van' }; t.legs = 1.2; t.bar = 0.8;
    H.pad = { x: PAD.x, y: 0.24, z: PAD.z }; H.home = { x: PAD.x + 6, z: PAD.z }; H.x = PAD.x; H.y = 0.24; H.z = PAD.z; H.h = -Math.PI / 2; H.gain = this.has('jet') ? 1.25 : 1;
  }
  has(k: NewsId): boolean { return this.c.perks.includes(k); }
  get busy(): boolean { return this.jobs.some((s) => s.film > 5); }
  /** Where a story is right now. */
  at(s: Story): { x: number; z: number; v: number; h: number } { return s.car ?? s.who ?? { x: s.x, z: s.z, v: 0, h: 0 }; }
  private small(s: Story): boolean { return s.beat === 'goat' || s.beat === 'star'; }
  get range(): number { return this.has('zoom') ? 250 : 165; }
  /** The story the camera would be on. */
  get story(): Story | null { const p = this.g.tr.here; return this.jobs.map((s) => ({ s, d: Math.hypot(this.at(s).x - p.x, this.at(s).z - p.z) })).filter((o) => o.d < this.range).sort((a, b) => a.d - b.d)[0]?.s ?? null; }
  /** Where the camera points while it is rolling. */
  get lens(): { x: number; z: number; v: number; h: number } | null { return this.rolling && this.story ? this.at(this.story) : null; }

  // ── Finding stories ────────────────────────────────────────────
  private free(): Person { const g = this.g, out = new Set([...g.tr.cars, ...g.tr.walkers].map((c) => c.who.id)); return pick(g.r, g.crowd.filter((p) => !p.jailed && !out.has(p.id))); }
  private cop(at: { a: number; b: number; s: number }, off: number, type: 'sedan' | 'engine' | 'ambulance' = 'sedan'): Car { const t = this.g.tr; return t.add(this.g.folk[0], { type, paint: 0, plate: 'POLICE', light: false, reg: true }, at.a, at.b, clamp(at.s + off, 8, this.g.city.edge(at.a, at.b)!.len - 8), 0, { police: true, v: 0, doing: 'block', keep: true, tag: 'news' }); }
  make(beat: Beat): Story | null {
    const g = this.g, C = g.city, r = g.r, t = g.tr, h = t.here, B = BEATS[beat], ok = (p: { x: number; z: number }) => { const d = Math.hypot(p.x - h.x, p.z - h.z); return d > 170 && d < 900 && !this.jobs.some((s) => Math.hypot(s.x - p.x, s.z - p.z) < 150); }, s: Story = { id: ++this.id, beat, title: B.title, tip: pick(r, B.tips), x: 0, z: 0, left: B.mins + 25 * (this.c.rank < 1 ? 1 : 0), rival: (this.has('jam') ? 75 : 45) + r() * 15, first: true, film: 0, sides: [0, 0, 0, 0, 0, 0, 0, 0], car: null, who: null, cars: [], folk: [], blaze: null, place: -1, done: false };
    const places = g.around.filter((p) => p.kind !== 'station' && p.kind !== 'airport' && p.kind !== 'air' && ok(p) && !(this.small(s) && C.about(p.x, p.z, 110).some((b) => b.h > 30))); if (!places.length) return null; const p = pick(r, places), at = C.curb(p.x, p.z); at.s = clamp(at.s, 20, Math.max(20, C.edge(at.a, at.b)!.len - 20)); s.x = p.x; s.z = p.z; let where = `near ${p.name}`; const walk = (goat: boolean) => { const w = t.walk(this.free(), at.a, at.b, 10, 1, { keep: true, tag: 'news', kind: goat ? 'goat' : 'person' }); w.mind = 'stroll'; return w; };
    if (beat === 'fire') { const l = g.built((b) => !b.base && b.h > 6 && b.h < 30 && ['house', 'brick', 'low', 'civic'].includes(b.look) && b.place !== 0 && b.id !== C.firehouse.b && ok(b), 900); if (!l.length) return null; const named = l.filter((q) => q.place >= 0), b = pick(r, named.length && r() < 0.5 ? named : l), F = front(b); s.place = b.place; s.blaze = houseFire(b, r, 2, false); for (let k = 0; k < 14; k++) s.blaze.step(2, false, 0.8); s.x = F.x + F.nx * 3; s.z = F.z + F.nz * 3; const e = C.curb(s.x, s.z); s.cars = [this.cop(e, 9, 'engine'), this.cop(e, -9)]; where = `at ${b.place >= 0 ? C.places[b.place].name : address(C, b.x + F.nx * (b.w / 2 + 6), b.z + F.nz * (b.d / 2 + 6), b.id)}`; }
    else if (beat === 'chase') { const o = t.away(200, 520); if (!o) return null; const w = this.free(), c = t.add(w, w.car.type === 'truck' ? { ...w.car, type: 'sports' } : w.car, o.a, o.b, o.s, 0, { doing: 'flee', keep: true, v: 14, tag: 'news', path: [] }); t.run(c); s.car = c; for (let k = 0; k < 2; k++) s.cars.push(t.add(g.folk[0], { type: 'sedan', paint: 0, plate: 'POLICE', light: false, reg: true }, o.a, o.b, Math.max(2, o.s - 14 - k * 10), o.b, { police: true, v: 14, keep: true, tag: 'news' })); s.x = c.x; s.z = c.z; where = 'on the move'; }
    else if (beat === 'crash') { const a = this.free(), b = this.free(), one = t.add(a, a.car, at.a, at.b, at.s - 4, 0, { doing: 'wreck', keep: true, v: 0, dent: 0.9, side: 0.2, tag: 'news' }), X = Math.sin(one.h), Z = Math.cos(one.h), two = t.add(b, b.car, at.a, at.b, at.s, 0, { doing: 'wreck', keep: true, v: 0, dent: 0.85, side: Math.PI, tag: 'news' }); two.x = one.x + X * 5.3 - Z * 0.9; two.z = one.z + Z * 5.3 + X * 0.9; two.h += 0.75; s.cars = [one, two, this.cop(at, -16), this.cop(at, 13, 'ambulance')]; s.x = one.x; s.z = one.z; s.folk = [t.stand(a, one.x - Z * 3.4, one.z + X * 3.4, one.h, 'news'), t.stand(b, one.x - Z * 3.4 + X * 1.6, one.z + X * 3.4 + Z * 1.6, one.h + Math.PI, 'news')]; }
    else if (beat === 'crowd') { const n = C.edge(at.a, at.b)!, A = C.nodes[at.a], q = C.nodes[at.b], dx = Math.sign(q.x - A.x), dz = Math.sign(q.z - A.z), cx = A.x + dx * at.s - dz * n.half * 0.2, cz = A.z + dz * at.s + dx * n.half * 0.2; for (let k = 0; k < 14; k++) { const u = (r() - 0.5) * 13, v = (r() - 0.5) * n.half * 1.5, o = { x: cx + dx * u - dz * v, z: cz + dz * u + dx * v }; C.bump(o, 0.4); s.folk.push(t.stand(this.free(), o.x, o.z, r() * 6.3, 'news')); } s.x = cx; s.z = cz; s.cars = [this.cop(at, -14), this.cop(at, 14)]; }
    else { s.who = walk(beat === 'goat'); s.x = s.who.x; s.z = s.who.z; }
    s.title = `${B.title}, ${where}`; return s;
  }
  /** The biggest story of the night. Channel 6 takes longer to find a parking space. */
  cover(beat: Beat, at: { x: number; z: number }, title: string, blaze: Blaze | null): void { void blaze; const s: Story = { id: ++this.id, beat, title, tip: '', x: at.x, z: at.z, left: 200, rival: 110, first: true, film: 0, sides: [0, 0, 0, 0, 0, 0, 0, 0], car: null, who: null, cars: [], folk: [], blaze: null, place: -1, done: false, tag: true }; this.jobs.push(s); this.next = this.g.sh.mins + 40; this.g.way = { x: s.x, z: s.z, name: s.title }; }
  private pace(): void {
    const g = this.g; if (g.sh.mins < this.next || g.sh.mins > SHIFT_HOURS * 60 - 45 || this.jobs.length > (this.has('tips') ? 1 : 0)) return; const all = Object.keys(BEATS) as Beat[], day = g.hour > 8 && g.hour < 21, l = all.filter((b) => !this.last.includes(b) && (day || b !== 'crowd')), s = this.make(this.c.day === 1 && !this.id ? 'fire' : pick(g.r, l)); this.next = g.sh.mins + 3; if (!s) return; this.take(s);
  }
  take(s: Story): void { const g = this.g; this.jobs.push(s); this.last = [...this.last, s.beat].slice(-3); this.next = g.sh.mins + (this.has('tips') ? 35 : 8); g.say(`The news desk: "${s.tip}"`, 'call'); g.fx.push('note'); if (this.jobs.length === 1) g.way = { x: s.x, z: s.z, name: s.title }; }

  // ── The camera ─────────────────────────────────────────────────
  /** Whether a building stands between the helicopter and a spot on the ground. */
  private hidden(p: { x: number; z: number }, up = 1.5): boolean { const H = this.g.heli, l = this.g.city.over((H.x + p.x) / 2, (H.z + p.z) / 2, Math.hypot(H.x - p.x, H.z - p.z) / 2 + 4); for (let k = 1; k < 16; k++) { const f = k / 16, x = H.x + (p.x - H.x) * f, z = H.z + (p.z - H.z) * f, y = H.y + (up - H.y) * f; for (const b of l) if (y > b.lo && y < b.top - 0.5 && Math.abs(b.x - x) < b.w / 2 - 0.2 && Math.abs(b.z - z) < b.d / 2 - 0.2) return true; } return false; }
  /** Start or stop filming. */
  roll(): void { const g = this.g; if (this.rolling) { this.rolling = false; g.fx.push('click'); return; } if (g.heli.mode !== 'mine') return; if (!this.story) { g.say('There is nothing here worth filming. Follow the marker.'); return; } g.auto.stop(); this.rolling = true; g.fx.push('click', 'beep'); if (!this.c.stats.stories && !this.story.film) g.say('Rolling! Steering now circles the story. Forward moves you closer, and back moves you away.'); }
  private film(dt: number): void {
    const g = this.g, H = g.heli, s = this.story; this.shot = 0; if (!this.rolling) { this.note = ''; return; } if (H.mode !== 'mine' || !s) { this.rolling = false; if (!s && H.mode === 'mine') g.say('You have lost sight of it. The camera stops.', 'bad'); return; }
    const p = this.at(s), d = Math.hypot(p.x - H.x, p.z - H.z, H.y), best = (this.small(s) ? 55 : 85) * (this.has('zoom') ? 1.6 : 1), a = Math.atan2(H.x - p.x, H.z - p.z), k = Math.floor((a / (Math.PI * 2) + 1) * 8) % 8, fast = this.has('steady') ? 0 : clamp((Math.hypot(H.vx - Math.sin(p.h) * p.v, H.vz - Math.cos(p.h) * p.v) - 21) / 14, 0, 0.7); if ((this.clock -= dt) <= 0) { this.clock = 0.2; this.blind = this.hidden(p, s.beat === 'fire' ? 8 : 1.5); }
    const near = d < 20 ? 0.5 : clamp(1 - (d - best) / (best * 1.1), 0, 1), full = s.sides[k] >= SIDE; this.shot = this.blind ? 0 : near * (1 - fast); this.note = this.blind ? 'Blocked. Go up' : near < 0.45 ? (d < 20 ? 'Too close' : H.y > best * 0.9 ? 'Too far. Go down' : 'Too far away') : fast > 0.35 ? 'Too shaky' : full ? 'Now go round' : this.shot > 0.85 ? 'Perfect' : 'Good';
    const n = Math.min(this.shot * 8.5 * (g.owns('ines') ? 1.25 : 1) * dt * (full ? 0.1 : 1), full ? 9 : SIDE + 0.01 - s.sides[k]), was = s.film; s.sides[k] += n; s.film = Math.min(100, s.film + n); if (was < 100 && s.film >= 100) { g.fx.push('good'); g.say('That is a full reel. Send it!', 'hot'); } else if (was < ENOUGH && s.film >= ENOUGH) { g.fx.push('ping'); g.say('That is enough to go on the air. More sides make a better story.'); }
  }
  private blind = false;
  send(s: Story): void {
    const g = this.g, B = BEATS[s.beat], good = s.film / 100, n = B.pay * (0.35 + 0.75 * good) * (s.first ? 1.25 : 0.85) * (this.has('anchor') ? 1.2 : 1); this.rolling = false; s.done = true; this.c.stats.stories++; if (s.first) this.c.stats.firsts++; this.c.stats.best = Math.max(this.c.stats.best, Math.round(s.film)); g.award(n, good > 0.95 ? 'A perfect story' : good > 0.65 ? 'A good story' : 'A short story'); if (s.first) g.award(6, 'On the air before Channel 6'); g.fx.push('win'); g.talk = this.desk(s); this.retire(s);
  }
  /** The anchor wants a headline. */
  private desk(s: Story): Talk {
    const g = this.g, [plain, loud, kind] = pick(g.r, BEATS[s.beat].heads), use = (h: string) => { this.head = h; }, tape = s.place >= 0 && s.film > 70 && g.r() < 0.6 && g.c.cases.filter((q) => q.state === 'open').length < 5, after = (): Talk | null => (tape ? { title: 'One more thing', clue: 'fire', text: 'You run the tape back. In the corner, half a second long: somebody in a hood, walking away from the fire. Walking, not running. They look back once.', opts: [{ label: 'Give the tape to the police', note: 'It becomes a case for your police career', kind: 'good', go: () => { g.newCase(-1, 'fire', s.place); g.award(12, 'Gave the police a lead'); g.trust(3, s); g.say('The detective watches it nine times. The case is on the police desk, waiting for you.', 'lamp'); return null; } }, { label: 'Put it on the air', note: 'Everybody will see it. So will they', kind: 'bad', go: () => { g.award(9, 'Exclusive pictures'); g.trust(-3, s); return null; } }] } : null);
    return { title: 'Live in ten seconds', clue: 'tape', text: 'The anchor straightens a stack of blank paper. "What do we call it?"', facts: [`${Math.round(s.film)}% of a perfect reel`, s.first ? 'Nobody else has it' : 'Channel 6 has it too'], opts: [
      { label: plain, note: 'The plain truth', go: () => { use(plain); g.award(3, 'Said it straight'); g.trust(1, s); return after(); } },
      { label: loud, note: 'Everybody will watch. Not everybody will be pleased', kind: 'bad', go: () => { use(loud); if (g.r() < 0.28) { g.award(-6, 'The mayor called the station'); g.miss('Channel 9 said sorry for a headline. Quietly, at four in the morning.'); } else g.award(11, 'The whole city watched'); g.trust(-3, s); return after(); } },
      { label: kind, note: 'People like to hear good news', kind: 'good', go: () => { use(kind); g.trust(4, s); return after(); } },
    ] };
  }
  private retire(s: Story): void {
    this.jobs = this.jobs.filter((q) => q !== s); if (this.rival?.s === s) this.rival = null; const g = this.g, p = this.at(s); if (g.way && Math.hypot(g.way.x - s.x, g.way.z - s.z) < 200) g.way = null; if (s.car) { s.car.nerve = Math.min(s.car.nerve, 15); s.car.keep = false; } for (const c of s.cars) if (c.police && s.car) c.keep = false; if (s.who) { s.who.keep = false; s.who.mind = undefined; } this.tail.push({ cars: s.car ? [s.car, ...s.cars] : s.cars, folk: s.folk, x: p.x, z: p.z }); if (s.blaze) this.embers = { x: s.x, z: s.z, blaze: s.blaze }; this.next = Math.min(this.next, g.sh.mins + 5 + g.r() * 6); if (!this.jobs.length) this.next = Math.max(this.next, g.sh.mins + 4);
  }
  /** The last fire filmed, still smoking behind you. */ private embers: { x: number; z: number; blaze: Blaze } | null = null;
  /** Everything that is burning, for drawing. */
  get fires(): { x: number; z: number; blaze: Blaze | null }[] { return [...this.jobs.filter((s) => s.blaze), ...(this.embers ? [this.embers] : [])]; }

  tick(dt: number, i: Inputs): void {
    const g = this.g, t = g.tr, m = dt / 1.75; void i; t.me.siren = t.me.lights = false; this.pace(); this.film(dt); const H = g.heli; H.lock = this.rolling ? this.lens : null; if (this.rolling) H.safe = true;
    for (const s of [...this.jobs]) {
      s.left -= m; s.rival -= m; if (s.car) { const c = s.car; s.x = c.x; s.z = c.z; if (c.doing === 'flee') c.nerve = Math.min(100, c.nerve + (s.left > 25 ? 7 : 3) * dt); c.lost = 0; if (c.doing === 'halt' && s.left > 14) { s.left = 14; g.say(s.film > 5 ? 'They have stopped the car in the road. Get the ending!' : 'The police have stopped the car. Get there while they are still talking.', 'hot'); for (const p of s.cars) p.doing = 'block'; } if (c.doing === 'gone') s.left = 0; } if (s.who) { s.x = s.who.x; s.z = s.who.z; } if (g.way && g.way.name === s.title) { g.way.x = s.x; g.way.z = s.z; } if (g.auto.on && t.me.air && g.auto.name === s.title) g.auto.aim(s.x, s.z);
      if (s.blaze) s.blaze.step(dt * 0.12, true, 0.4);
      if (s.first && s.rival <= 0) { s.first = s.film >= 60; if (t.far(s) < 500 || s.film) g.say(s.first ? 'Channel 6 has turned up. Too late, you have the best of it.' : 'Channel 6 has arrived. It is no longer only yours.', s.first ? '' : 'bad'); const a = g.r() * 6.28; this.rival = { x: s.x + Math.sin(a) * 260, y: 62, z: s.z + Math.cos(a) * 260, h: a + Math.PI, roll: 0, spin: 1, s }; }
      if (s.left <= 0 && !g.talk) { if (s.film >= ENOUGH) { g.say('Time for the bulletin. It goes out as it is.'); this.send(s); } else { s.done = true; this.rolling = false; g.miss(`${s.title}. Channel 6 had it, and you did not.`); g.say('Too late. It is on Channel 6 already, with music.', 'bad'); this.retire(s); } }
    }
    if (this.embers) { this.embers.blaze.step(dt * 0.3, true, 0); if (t.far(this.embers) > 450) this.embers = null; }
    const R = this.rival; if (R) { const p = this.at(R.s), a = Math.atan2(R.x - p.x, R.z - p.z) + dt * 0.35, d = Math.max(46, Math.hypot(R.x - p.x, R.z - p.z) - 24 * dt), k = 1 - Math.exp(-dt * 1.6), x = R.x + (p.x + Math.sin(a) * d - R.x) * k, z = R.z + (p.z + Math.cos(a) * d - R.z) * k; R.h = Math.atan2(p.x - x, p.z - z) + 0.5; R.x = x; R.z = z; R.roll = -0.16; R.y += (Math.max(48, g.heli.roof(x, z) + 12, Math.hypot(x - H.x, z - H.z) < 26 ? H.y + 14 : 0) - R.y) * Math.min(1, dt * 1.4); }
    this.tail = this.tail.filter((o) => { if (Math.hypot(o.x - t.here.x, o.z - t.here.z) < 240) return true; for (const c of o.cars) c.doing = 'gone'; for (const w of o.folk) w.doing = 'gone'; return false; });
  }

  // ── On screen ──────────────────────────────────────────────────
  tap(): void { /* Nothing here is done by hand. */ }
  swap(): void { this.roll(); }
  ready(): void { /* Always ready. */ }
  short(): number { return 0; }
  /** The station keeps a second helicopter. It would rather you did not need it. */
  spare(): void { const g = this.g, H = g.heli; g.minutes(18); H.mode = 'pad'; H.hurt = H.pitch = H.roll = 0; H.x = H.pad.x; H.y = H.pad.y; H.z = H.pad.z; g.wing = true; g.lift(); g.say('Sky Ten picks you up. The pilot has moved to the back seat and put on a second seat belt.'); }
  marks(): Mark[] { const o: Mark[] = this.jobs.map((s) => ({ x: this.at(s).x, z: this.at(s).z, kind: 'call', name: s.title })), g = this.g; if (g.way) o.push({ ...g.way, kind: 'way' }); return o; }
  prompt(): Prompt | null {
    const g = this.g, H = g.heli, s = this.story; if (!g.tr.me.air) { if (H.broken) return { label: 'Call for the spare helicopter', note: 'Takes a while', off: '', go: () => this.spare() }; if (H.mode === 'land') return null; return { label: 'Take off', note: 'Sky Nine', off: '', go: () => { g.wing = true; if (H.mode === 'pad' || H.mode === 'ground') { if (g.tr.far(H) < 90 && g.tr.me.foot) g.walkTo(H.x + Math.cos(H.h) * 2.6, H.z - Math.sin(H.h) * 2.6, () => g.takeOff()); else g.lift(); } else g.lift(); } }; }
    if (H.mode !== 'mine' || !s) return null; if (s.film >= ENOUGH) return { label: 'Send it live', note: `${Math.round(s.film)}% of a perfect reel`, off: '', go: () => this.send(s) }; return this.rolling ? null : { label: 'Roll the camera', note: s.first ? 'Nobody else is here yet' : 'Channel 6 is here too', off: '', go: () => this.roll() };
  }
  meters(): Meters | null { const s = this.rolling ? this.story : this.story ?? this.jobs[0]; if (!s) return null; const t = Math.max(0, Math.round(s.left)); return { a: 'Film', b: this.rolling ? this.note : s.film ? `${Math.round(s.film)}%` : 'Nothing yet', p: s.film / 100, c: s.first ? 'Channel 6' : 'Bulletin', d: s.first ? `${Math.max(0, Math.round(s.rival))} min away` : `in ${t} min`, q: s.first ? clamp(s.rival / 60, 0, 1) : clamp(s.left / 60, 0, 1), hot2: s.first ? s.rival < 15 : t < 15 }; }
  hint(touch: boolean): string {
    const g = this.g, s = this.story; if (!g.tr.me.air) return ''; if (this.rolling && s) { const full = s.sides.filter((n) => n >= SIDE).length; return s.film < 60 && this.c.stats.stories < 2 ? (full ? 'Every new side adds film. <b>Steer</b> to go round it.' : touch ? 'Left thumb: <b>sideways</b> circles the story, <b>up</b> goes closer.' : '<b>A</b> and <b>D</b> circle the story. <b>W</b> moves closer, <b>S</b> back.') : ''; }
    if (this.jobs.length && !s && this.c.stats.stories < 2) return 'Fly to the <b>red marker</b>. Channel 6 is on its way too.'; if (!this.jobs.length && !this.c.stats.stories && this.c.day === 1) return 'You are up. The news desk will have something in a moment.'; return '';
  }
  report(): Report { const g = this.g, c = this.c, was = c.rank, now = Math.max(was, rankIn(NEWS_RANKS, c.merit)), up = now > was, s = g.sh.merit; if (up) { c.owed += now - was; c.rank = now; } c.day++; g.pack(); return { lines: g.sh.log, missed: g.sh.missed, court: [], merit: s, rank: NEWS_RANKS[now][0], up, head: this.head || pick(g.r, ['NOTHING HAPPENED, SAYS NEWS', 'CHANNEL 9 FILMS SEVERAL CLOUDS']), trust: g.c.trust, perk: c.owed > 0 && c.perks.length < Object.keys(NEWS_PERKS).length }; }
}
