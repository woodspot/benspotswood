// The rules of Evermark, with no drawing. One Game holds both players; every change goes through `act`. The screen and the computer player both use it.
import { CARDS, Def, Skill } from './cards';

export type P = 0 | 1;
/** A card somewhere: a, h and c are lasting changes to its attack, health and cost; sk are skills it has gained. */
export interface Card { uid: number; id: string; a: number; h: number; c: number; sk: Skill[] }
export type Lane = 0 | 1;
export interface Unit extends Card { own: P; lane: Lane; ta: number; th: number; tsk: Skill[]; dmg: number; tired: boolean; sick: boolean; stun: number; ward: boolean; hid: boolean; gear: Card[]; mute: boolean; woke: boolean }
export interface Relic extends Card { own: P }
export interface Side { hp: number; max: number; power: number; hand: Card[]; deck: Card[]; void: Card[]; units: Unit[]; relics: Relic[]; arms: Card | null; armor: number; swung: boolean; seals: number; sparks: number; sparked: boolean; dry: number; name: string }
export type Wait = { kind: 'swap' | 'main' | 'over'; who: P } | { kind: 'look' | 'fate'; who: P; card: Card };
export type Act =
  | { do: 'swap'; ids: number[] } | { do: 'play'; uid: number; t?: number; t2?: number; lane?: Lane } | { do: 'free'; t?: number; t2?: number; lane?: Lane } | { do: 'keep' } | { do: 'attack'; uid: number; t: number }
  | { do: 'end' } | { do: 'spark' } | { do: 'look'; keep: boolean } | { do: 'swing'; t: number } | { do: 'awaken'; uid: number; t?: number } | { do: 'concede' };
export interface SeenUnit { uid: number; id: string; own: P; lane: Lane; atk: number; hp: number; max: number; base: [number, number]; sk: Skill[]; ready: boolean; stun: number; ward: boolean; hid: boolean; gear: string[]; mute: boolean; woke: boolean; card: Card }
export interface SeenSide { hp: number; armor: number; arms: string | null; atk: number; power: number; max: number; seals: number; sparks: number; hand: Card[]; deck: number; void: string[]; relics: { uid: number; id: string }[]; swung: boolean }
export interface View { sides: [SeenSide, SeenSide]; units: SeenUnit[]; turn: P; round: number }
export interface Ev { k: string; who?: P; uid?: number; to?: number; n?: number; id?: string; card?: Card; ids?: number[]; view: View }

export const START = 30, HAND = 4, HAND_MAX = 10, ROOM = 4, POWER_TOP = 12, SEAL = 5, SPARKS = 3;
export const face = (p: P): number => -1 - p;          // how a player is named as a target
export const isFace = (t: number): boolean => t < 0 && t > -10;
export const laneAt = (l: Lane): number => -10 - l;    // how a lane is named as a target
export const isLane = (t: number): boolean => t <= -10;
export const other = (p: P): P => (1 - p) as P;
const uniq = <T>(a: T[]) => [...new Set(a)];

export class Game {
  sides: [Side, Side]; turn: P = 0; round = 0; wait: Wait = { kind: 'swap', who: 0 }; winner: P | null = null; next = 1; seed: number; private looks: P[] = []; private fates: { who: P; uid: number }[] = []; private after: Wait | null = null;
  /** What happened, for the screen. Null when the computer is only thinking. */
  log: Ev[] | null = []; private by: P | null = null; private safe: number[] = []; private deep = 0; private hits = 0; private here: Lane | null = null; first: P = 0;
  constructor(decks: [string[], string[]], seed: number, names: [string, string] = ['You', 'Rival'], first?: P, foeHp = START) {
    this.seed = seed >>> 0 || 1; const mk = (name: string, hp: number): Side => ({ hp, max: 0, power: 0, hand: [], deck: [], void: [], units: [], relics: [], arms: null, armor: 0, swung: false, seals: Math.ceil(hp / SEAL) - 1, sparks: 0, sparked: false, dry: 0, name });
    this.sides = [mk(names[0], START), mk(names[1], foeHp)]; if (!decks[0]) return;
    ([0, 1] as P[]).forEach((p) => { this.sides[p].deck = this.shuffle(decks[p].map((id) => this.make(id))); }); this.first = this.turn = first ?? (this.rnd() < 0.5 ? 0 : 1); this.sides[other(this.first)].sparks = SPARKS;
    ([0, 1] as P[]).forEach((p) => this.deal(p, HAND)); this.wait = { kind: 'swap', who: this.turn };
  }
  /** A copy to try things out on. Cards are never changed in place outside the board, so they can be shared. */
  clone(): Game {
    const g = Object.create(Game.prototype) as Game; Object.assign(g, this); g.log = null; g.looks = [...this.looks]; g.fates = [...this.fates]; g.safe = [];
    g.sides = this.sides.map((s) => ({ ...s, hand: [...s.hand], deck: [...s.deck], void: [...s.void], relics: [...s.relics], units: s.units.map((u) => ({ ...u, sk: [...u.sk], tsk: [...u.tsk], gear: [...u.gear] })) })) as [Side, Side]; return g;
  }
  rnd(): number { let t = (this.seed = (this.seed + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  shuffle<T>(a: T[]): T[] { const o = [...a]; for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(this.rnd() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; }
  pick<T>(a: T[]): T | undefined { return a.length ? a[Math.floor(this.rnd() * a.length)] : undefined; }
  make(id: string): Card { return { uid: this.next++, id, a: 0, h: 0, c: 0, sk: [] }; }
  private deal(p: P, n: number): void { const s = this.sides[p]; s.hand.push(...s.deck.splice(0, n)); }

  // ---------- reading the table
  def(c: { id: string }): Def { return CARDS[c.id]; }
  foe(p: P): Side { return this.sides[other(p)]; }
  find(uid: number): Unit | undefined { return this.sides[0].units.find((u) => u.uid === uid) ?? this.sides[1].units.find((u) => u.uid === uid); }
  private auras(u: Unit): { a: number; h: number; sk: Skill[] } { let a = 0, h = 0; const sk: Skill[] = []; for (const s of this.sides) for (const o of [...s.units, ...s.relics]) { const f = CARDS[o.id].aura; if (!f || ('mute' in o && o.mute)) continue; const r = f(this, o, u); if (r) { a += r.a ?? 0; h += r.h ?? 0; if (r.sk) sk.push(...r.sk); } } return { a, h, sk }; }
  atk(u: Unit): number { return Math.max(0, (CARDS[u.id].atk ?? 0) + u.a + u.ta + u.gear.reduce((n, w) => n + (CARDS[w.id].atk ?? 0) + w.a, 0) + this.auras(u).a); }
  max(u: Unit): number { return (CARDS[u.id].hp ?? 0) + u.h + u.th + u.gear.reduce((n, w) => n + (CARDS[w.id].hp ?? 0) + w.h, 0) + this.auras(u).h; }
  hp(u: Unit): number { return this.max(u) - u.dmg; }
  skills(u: Unit): Skill[] { return uniq([...(u.mute ? [] : CARDS[u.id].sk ?? []), ...u.sk, ...u.tsk, ...u.gear.flatMap((w) => [...(CARDS[w.id].sk ?? []), ...w.sk]), ...this.auras(u).sk]); }
  has(u: Unit, k: Skill): boolean { return this.skills(u).includes(k); }
  cost(c: Card, p?: P): number { const d = CARDS[c.id]; return Math.max(0, d.cost + c.c + (d.less && p !== undefined ? -d.less(this, p) : 0) - (d.kind === 'spell' && p !== undefined ? this.sides[p].units.filter((u) => !u.mute && CARDS[u.id].thrift).length : 0)); }
  frozen(u: Unit): boolean { return this.has(u, 'frozen'); }
  /** A player's units in one lane. */
  at(p: P, l: Lane): Unit[] { return this.sides[p].units.filter((u) => u.lane === l); }
  room(p: P, l: Lane): boolean { return this.at(p, l).length < ROOM; }
  canAttack(u: Unit): boolean { return !u.tired && u.stun === 0 && !this.frozen(u) && (!u.sick || this.has(u, 'charge') || this.has(u, 'hunter')) && this.atk(u) > 0; }
  /** The enemy Guards that this unit must deal with first. */
  guards(u: Unit): Unit[] { const sk = this.skills(u); if (sk.includes('sneak')) return []; return this.at(other(u.own), u.lane).filter((v) => !v.stun && !v.hid && this.has(v, 'guard') && !this.frozen(v) && (!sk.includes('fly') || this.has(v, 'fly'))); }
  /** Everything this unit could attack now. */
  reach(u: Unit): number[] {
    if (!this.canAttack(u)) return []; const g = this.guards(u); if (g.length) return g.map((v) => v.uid); const fly = this.has(u, 'fly'), out = this.sides[other(u.own)].units.filter((v) => !v.hid && (fly || v.lane === u.lane)).map((v) => v.uid);
    if (!u.sick || this.has(u, 'charge')) out.push(face(other(u.own))); return out;
  }
  /** Legal targets for a card's first or second choice. */
  targets(p: P, d: Pick<Def, 't' | 't2' | 'ok'>, second = false): number[] {
    const kind = second ? d.t2 : d.t, me = this.sides[p], foe = this.foe(p), pass = (u: Unit) => second || !d.ok || d.ok(this, u, p), ids = (a: Unit[]) => a.filter(pass).map((u) => u.uid);
    switch (kind) {
      case 'unit': return ids([...foe.units, ...me.units]); case 'foe': return ids(foe.units); case 'ally': return ids(me.units); case 'any': return [...ids(foe.units), face(other(p)), ...ids(me.units), face(p)];
      case 'relic': return [...foe.relics.map((r) => r.uid), ...(foe.arms ? [foe.arms.uid] : []), ...foe.units.flatMap((u) => u.gear.filter((w) => CARDS[w.id].kind === 'gear').map((w) => w.uid)), ...me.units.flatMap((u) => u.gear.filter((w) => CARDS[w.id].kind === 'curse').map((w) => w.uid))];
      case 'lane': return [laneAt(0), laneAt(1)]; case 'void': return uniq(me.void.filter((c) => CARDS[c.id].kind === 'unit' && !CARDS[c.id].token && (!d.ok || d.ok(this, c as Unit, p))).map((c) => c.uid)); default: return [];
    }
  }
  /** Why a card can't be played now, or '' when it can. */
  why(p: P, c: Card, free = false): string {
    const d = CARDS[c.id], w = this.wait, s = this.sides[p]; if (!free) { if (w.who !== p || w.kind !== 'main') return 'It is not your turn to act'; if (this.cost(c, p) > s.power) return `Needs ${this.cost(c, p)} power`; }
    if (d.kind === 'unit' && !this.room(p, 0) && !this.room(p, 1)) return 'Both your lanes are full'; const must = d.kind !== 'unit' && d.kind !== 'relic' && d.kind !== 'arms'; if (must && d.t && !this.targets(p, d).length) return 'Nothing to use it on'; if (must && d.t2 && !this.targets(p, d, true).length) return 'Nothing to use it on'; return '';
  }
  playable(p: P): Card[] { return this.sides[p].hand.filter((c) => !this.why(p, c)); }
  look(): View {
    const side = (s: Side, p: P): SeenSide => ({ hp: s.hp, armor: s.armor, arms: s.arms?.id ?? null, atk: s.arms ? this.armsAtk(p) : 0, power: s.power, max: s.max, seals: s.seals, sparks: s.sparks, hand: [...s.hand], deck: s.deck.length, void: s.void.map((c) => c.id), relics: s.relics.map((r) => ({ uid: r.uid, id: r.id })), swung: s.swung });
    return { sides: [side(this.sides[0], 0), side(this.sides[1], 1)], turn: this.turn, round: this.round, units: this.sides.flatMap((s) => s.units.map((u) => { const d = CARDS[u.id], a = this.auras(u); return { uid: u.uid, id: u.id, own: u.own, lane: u.lane, atk: this.atk(u), hp: this.hp(u), max: this.max(u), base: [d.atk ?? 0, d.hp ?? 0] as [number, number], sk: this.skills(u), ready: this.canAttack(u), stun: u.stun, ward: u.ward, hid: u.hid, gear: u.gear.map((w) => w.id), mute: u.mute, woke: u.woke, card: { uid: u.uid, id: u.id, a: u.a + a.a, h: u.h + a.h, c: u.c, sk: [...u.sk] } }; })) };
  }
  ev(k: string, o: Partial<Ev> = {}): void { if (this.log) this.log.push({ k, ...o, view: this.look() }); }
  armsAtk(p: P): number { const w = this.sides[p].arms; return w ? (CARDS[w.id].atk ?? 0) + w.a : 0; }

  // ---------- things cards do. `me` is whoever is doing it.
  /** Runs an effect, then clears away whatever died of it. */
  fx(me: P, f: () => void): void { const was = this.by, safe = this.safe; this.by = me; if (this.deep === 0) this.safe = []; this.deep++; f(); this.deep--; this.by = was; if (this.deep === 0) { this.sweep(); this.safe = []; } else this.safe = safe; }
  /** True if a ward stops an enemy effect on this unit. The ward is used up, and covers the rest of that effect. */
  private stopped(u: Unit): boolean { if (this.by === null || this.by === u.own) return false; if (this.safe.includes(u.uid)) return true; if (!u.ward) return false; u.ward = false; this.safe.push(u.uid); this.ev('ward', { uid: u.uid }); return true; }
  unitDmg(u: Unit | undefined, n: number, spell = false): number { if (!u || n <= 0) return 0; if (spell && this.by !== null) n += this.sides[this.by].units.reduce((k, x) => k + (!x.mute && this.has(x, 'focus') ? 1 : 0), 0); if (this.stopped(u)) return 0; u.dmg += n; this.ev('dmg', { uid: u.uid, n }); return n; }
  hurt(p: P, n: number): void { if (n <= 0 || this.winner !== null) return; const s = this.sides[p]; const soak = Math.min(s.armor, n); if (soak) { s.armor -= soak; if (!s.armor && s.arms) { s.void.push(s.arms); s.arms = null; this.ev('snap', { who: p }); } } s.hp -= n - soak; this.ev('hurt', { who: p, n, to: face(p) }); if (s.hp <= 0) { this.win(other(p)); return; } while (s.seals > 0 && s.hp <= s.seals * SEAL && this.winner === null) { s.seals--; this.ev('seal', { who: p, n: s.seals }); this.draw(p, 1, true); } if (this.winner === null && this.hits < 24) { this.hits++; this.fire(other(p), 'hurtfoe'); this.hits--; } }
  /** Damage to a unit or a player, from a spell or a unit's effect. */
  bolt(t: number, n: number, spell = false): void { if (isFace(t)) { const p = (-1 - t) as P; if (spell && this.by !== null) n += this.sides[this.by].units.filter((x) => this.has(x, 'focus')).length; this.hurt(p, n); } else this.unitDmg(this.find(t), n, spell); }
  heal(p: P, n: number): void { if (n <= 0) return; this.sides[p].hp += n; this.ev('heal', { who: p, n, to: face(p) }); if (this.hits < 24) { this.hits++; this.fire(p, 'heal'); this.hits--; } }
  /** Draws cards. A card with Fate that comes from a broken seal may be played for free. */
  draw(p: P, n = 1, seal = false): void {
    const s = this.sides[p]; for (let k = 0; k < n && this.winner === null; k++) { const c = s.deck.shift(); if (!c) { s.dry++; this.ev('empty', { who: p, n: s.dry }); this.hurt(p, s.dry); continue; } const d = CARDS[c.id]; this.toHand(p, c); if (d.sk?.includes('echo')) { const e = { ...c, uid: this.next++, sk: [...c.sk] }; this.toHand(p, e); this.ev('echo', { who: p, card: e }); } if (seal && d.sk?.includes('fate')) this.fates.push({ who: p, uid: c.uid }); }
  }
  toHand(p: P, c: Card): void { const s = this.sides[p]; if (s.hand.length >= HAND_MAX) { s.void.push(c); this.ev('burn', { who: p, card: c }); return; } s.hand.push(c); this.ev('draw', { who: p, card: c }); }
  gain(p: P, id: string): void { this.toHand(p, this.make(id)); }
  /** Finds the first matching card in the deck and draws it. */
  fetch(p: P, ok: (d: Def) => boolean): void { const s = this.sides[p], k = s.deck.findIndex((c) => ok(CARDS[c.id])); if (k >= 0) this.toHand(p, s.deck.splice(k, 1)[0]); }
  buff(u: Unit | undefined, a: number, h: number, sk: Skill[] = []): void { if (!u || this.stopped(u)) return; u.a += a; u.h += h; for (const k of sk) if (!u.sk.includes(k)) u.sk.push(k); this.ev(a < 0 || h < 0 ? 'weaken' : 'buff', { uid: u.uid }); }
  boost(u: Unit | undefined, a: number, h: number, sk: Skill[] = []): void { if (!u || this.stopped(u)) return; u.ta += a; u.th += h; u.tsk.push(...sk); this.ev(a < 0 || h < 0 ? 'weaken' : 'buff', { uid: u.uid }); }
  shield(u: Unit | undefined): void { if (u && !u.ward) { u.ward = true; this.ev('shield', { uid: u.uid }); } }
  kill(u: Unit | undefined): void { if (!u || this.stopped(u)) return; u.dmg = 999; this.ev('kill', { uid: u.uid }); }
  stun(u: Unit | undefined): void { if (!u || this.stopped(u)) return; u.stun = Math.max(u.stun, u.own === this.turn ? 1 : 2); u.tired = true; this.ev('stun', { uid: u.uid }); }
  silence(u: Unit | undefined): void { if (!u || this.stopped(u)) return; u.mute = true; u.hid = false; u.sk = []; u.tsk = []; u.ward = false; u.a = Math.min(0, u.a); u.h = Math.min(0, u.h); u.ta = u.th = 0; this.settleHp(u); this.ev('mute', { uid: u.uid }); }
  bounce(u: Unit | undefined, top = false): void { if (!u || this.stopped(u)) return; const s = this.sides[u.own]; this.lift(u); this.ev('bounce', { uid: u.uid }); if (CARDS[u.id].token) return; const c = this.make(u.id); if (top) s.deck.unshift(c); else this.toHand(u.own, c); }
  /** Turns a unit into another one where it stands. */
  morph(u: Unit | undefined, id: string): void { if (!u || this.stopped(u)) return; this.sides[u.own].void.push(...u.gear); Object.assign(u, { id, a: 0, h: 0, ta: 0, th: 0, sk: [], tsk: [], dmg: 0, gear: [], mute: false, ward: false, hid: false }); this.ev('morph', { uid: u.uid }); }
  discard(p: P): void { const s = this.sides[p], c = this.pick(s.hand); if (!c) return; s.hand = s.hand.filter((x) => x !== c); s.void.push(c); this.ev('discard', { who: p, card: c }); }
  /** Power grows for good, which sets off every Surge. */
  ramp(p: P, n = 1): void { for (let k = 0; k < n; k++) { const s = this.sides[p]; if (s.max >= POWER_TOP) return; s.max++; this.ev('ramp', { who: p, n: 1 }); this.fire(p, 'surge'); } }
  /** Moves a unit to the other lane, if there is room for it. */
  shift(u: Unit | undefined): void { if (!u || this.stopped(u)) return; const l = (1 - u.lane) as Lane; if (!this.room(u.own, l)) return; u.lane = l; u.hid = this.hides(u, l); this.ev('shift', { uid: u.uid }); }
  /** Readies a unit so that it can attack again. */
  ready(u: Unit | undefined): void { if (!u || u.stun) return; u.tired = false; u.sick = false; this.ev('buff', { uid: u.uid }); }
  mend(u: Unit | undefined): void { if (!u || u.dmg <= 0) return; u.dmg = 0; this.ev('buff', { uid: u.uid }); }
  private hides(u: Unit, l: Lane): boolean { return !this.has(u, 'guard') && (l === 1 || this.has(u, 'sneak')); }
  /** Losing borrowed health never kills. */
  private settleHp(u: Unit): void { if (this.hp(u) <= 0 && this.max(u) > 0) u.dmg = this.max(u) - 1; }
  /** Look at the top card, and keep it there or send it to the bottom. */
  foresee(p: P): void { this.looks.push(p); }
  /** The next unit or weapon in the deck grows. */
  rally(p: P, n: number): void { const s = this.sides[p], k = s.deck.findIndex((c) => ['unit', 'gear', 'arms'].includes(CARDS[c.id].kind)); if (k < 0) return; const c = s.deck[k]; s.deck[k] = { ...c, a: c.a + n, h: c.h + n }; this.ev('rally', { who: p, n }); }
  /** Plays small units beside whatever made them, or in the emptier lane. */
  token(p: P, id: string, n = 1, lane: Lane | null = this.here): void { for (let k = 0; k < n; k++) { const l = lane ?? (this.at(p, 0).length <= this.at(p, 1).length ? 0 : 1), at = this.room(p, l) ? l : (1 - l) as Lane; if (this.room(p, at)) this.enter(p, this.make(id), 0, at); } }
  /** Two units hit each other. */
  fight(a: Unit | undefined, b: Unit | undefined): void { if (!a || !b || a === b) return; this.ev('clash', { uid: a.uid, to: b.uid }); const x = this.atk(a), y = this.atk(b); this.strike(a, b, x); this.strike(b, a, y); }
  revive(p: P, uid: number, toBoard = false): void { const s = this.sides[p], c = s.void.find((x) => x.uid === uid); if (!c) return; s.void = s.void.filter((x) => x !== c); if (toBoard) { const l = this.at(p, 0).length <= this.at(p, 1).length ? 0 : 1; if (this.room(p, l)) this.enter(p, this.make(c.id), 0, l); } else this.toHand(p, this.make(c.id)); }
  shatter(uid: number): P | null { for (const p of [0, 1] as P[]) { const s = this.sides[p]; const r = s.relics.find((x) => x.uid === uid); if (r) { s.relics = s.relics.filter((x) => x !== r); s.void.push(r); this.ev('snap', { who: p, uid }); return p; } if (s.arms?.uid === uid) { s.void.push(s.arms); s.arms = null; s.armor = 0; this.ev('snap', { who: p }); return p; } for (const u of s.units) { const w = u.gear.find((x) => x.uid === uid); if (w) { u.gear = u.gear.filter((x) => x !== w); this.ev('snap', { who: p, uid: u.uid }); return p; } } } return null; }
  equip(p: P, id: string): void { const c = this.make(id); this.wield(p, c); }
  private wield(p: P, c: Card): void { const s = this.sides[p]; if (s.arms) s.void.push(s.arms); s.arms = c; s.armor = Math.max(1, (CARDS[c.id].hp ?? 1) + c.h); s.swung = false; this.ev('arm', { who: p, id: c.id }); }
  allies(p: P, except?: { uid: number }): Unit[] { return this.sides[p].units.filter((u) => u.uid !== except?.uid); }
  top(p: P, l?: Lane): Unit | undefined { return this.sides[p].units.filter((u) => l === undefined || u.lane === l).sort((a, b) => this.atk(b) + this.hp(b) - this.atk(a) - this.hp(a))[0]; }

  // ---------- comings and goings
  private fire(p: P, k: keyof NonNullable<Def['on']>, ctx?: Unit): void { for (const o of [...this.sides[p].units, ...this.sides[p].relics]) { const f = CARDS[o.id].on?.[k]; if (!f || ('mute' in o && o.mute) || (ctx && ctx.uid === o.uid)) continue; if ('dmg' in o && !this.sides[p].units.includes(o as Unit)) continue; this.ev('spark', { uid: o.uid, who: p }); this.from('lane' in o ? (o as Unit).lane : null, () => this.fx(p, () => f(this, p, o as Unit, ctx, 0))); } }
  private from(l: Lane | null, f: () => void): void { const was = this.here; this.here = l; f(); this.here = was; }
  private self(u: Unit, k: 'summon' | 'death' | 'attack' | 'breach' | 'slay', t = 0): void { const f = CARDS[u.id].on?.[k]; if (f && !u.mute) this.from(u.lane, () => this.fx(u.own, () => f(this, u.own, u, undefined, t))); }
  enter(p: P, c: Card, t = 0, lane: Lane = 0): Unit {
    const sk = CARDS[c.id].sk ?? [], u: Unit = { ...c, sk: [...c.sk], own: p, lane, ta: 0, th: 0, tsk: [], dmg: 0, tired: false, sick: true, stun: 0, ward: sk.includes('ward') || c.sk.includes('ward'), hid: false, gear: [], mute: false, woke: false }; u.hid = this.hides(u, lane);
    this.sides[p].units.push(u); this.ev('summon', { uid: u.uid, who: p, id: c.id }); this.self(u, 'summon', t); this.fire(p, 'ally', u); return u;
  }
  private lift(u: Unit): void { const s = this.sides[u.own]; s.units = s.units.filter((x) => x !== u); s.void.push(...u.gear.filter((w) => !CARDS[w.id].token)); }
  private sweep(): void {
    for (let n = 0; n < 40; n++) { const dead = this.sides.flatMap((s) => s.units.filter((u) => this.hp(u) <= 0)); if (!dead.length) return; for (const u of dead) { this.lift(u); if (!CARDS[u.id].token) this.sides[u.own].void.push({ uid: u.uid, id: u.id, a: 0, h: 0, c: 0, sk: [] }); this.ev('die', { uid: u.uid, who: u.own, id: u.id }); }
      this.deep++; for (const u of dead) { this.self(u, 'death'); this.fire(u.own, 'fallen', u); for (const p of [0, 1] as P[]) this.fire(p, 'anydeath', u); } this.deep--; if (this.winner !== null) return; }
  }
  private win(p: P): void { if (this.winner !== null) return; this.winner = p; this.wait = { kind: 'over', who: p }; this.ev('over', { who: p }); }

  // ---------- turns
  private begin(p: P): void {
    this.turn = p; if (p === this.first) this.round++; const s = this.sides[p]; s.swung = s.sparked = false; for (const u of s.units) { u.sick = false; if (u.stun > 0) u.stun--; u.tired = u.stun > 0; if (u.hid && !this.has(u, 'sneak')) u.hid = false; if (this.has(u, 'regen')) u.dmg = 0; }
    this.wait = { kind: 'main', who: p }; this.ev('turn', { who: p }); this.ramp(p); s.power = s.max; if (this.winner === null) this.draw(p); if (this.winner === null) this.fire(p, 'turn'); this.flow();
  }
  private finish(): void {
    const p = this.turn; this.ev('ending', { who: p }); for (const u of [...this.sides[p].units]) if (this.winner === null && this.sides[p].units.includes(u) && this.has(u, 'reckless')) { const r = this.reach(u); if (r.length) this.attack(p, u, r.includes(face(other(p))) ? face(other(p)) : r[0]); }
    if (this.winner !== null) return; for (const s of this.sides) for (const u of s.units) { u.ta = u.th = 0; u.tsk = []; this.settleHp(u); } for (const u of this.sides[p].units) if (u.stun === 1) { u.stun = 0; u.tired = false; } this.sweep(); this.begin(other(p));
  }
  /** Asks about cards being looked at, or free plays, before anything else goes on. */
  private flow(): void {
    if (this.winner !== null) { this.wait = { kind: 'over', who: this.winner }; return; } while (this.looks.length && !this.sides[this.looks[0]].deck.length) this.looks.shift(); let ask: Wait | null = null; if (this.looks.length) ask = { kind: 'look', who: this.looks[0], card: this.sides[this.looks[0]].deck[0] };
    while (!ask && this.fates.length) { const f = this.fates[0], c = this.sides[f.who].hand.find((x) => x.uid === f.uid); if (c && !this.why(f.who, c, true)) ask = { kind: 'fate', who: f.who, card: c }; else this.fates.shift(); }
    if (ask) { if (this.wait.kind === 'main') this.after = this.wait; this.wait = ask; } else if (this.after) { this.wait = this.after; this.after = null; }
  }

  act(a: Act): string {
    const w = this.wait, p = w.who, s = this.sides[p]; if (this.winner !== null) return 'The match is over';
    if (a.do === 'concede') { this.win(1); return ''; }
    if (w.kind === 'swap') {
      if (a.do !== 'swap') return 'Choose your first hand'; const back = s.hand.filter((c) => a.ids.includes(c.uid)); if (back.length) { const keep = s.hand.filter((c) => !back.includes(c)), fresh = s.deck.splice(0, back.length); s.hand = [...keep, ...fresh]; s.deck = this.shuffle([...s.deck, ...back]); this.ev('redraw', { who: p }); }
      if (p === this.first) this.wait = { kind: 'swap', who: other(p) }; else this.begin(this.first); return '';
    }
    if (w.kind === 'look') { if (a.do !== 'look') return 'Choose what to do with the card first'; const who = this.looks.shift()!, d = this.sides[who].deck; if (!a.keep && d.length) d.push(d.shift()!); this.ev('looked', { who, n: a.keep ? 1 : 0 }); this.flow(); return ''; }
    if (w.kind === 'fate') { if (a.do === 'keep') { this.fates.shift(); this.flow(); return ''; } if (a.do !== 'free') return 'Play the card, or keep it'; const e = this.play(p, w.card, a, true); if (e) return e; this.fates = this.fates.filter((f) => f.uid !== w.card.uid); this.flow(); return ''; }
    if (a.do === 'play') { const c = s.hand.find((x) => x.uid === a.uid); if (!c) return 'That card is not in your hand'; const e = this.play(p, c, a, false); if (e) return e; this.flow(); return ''; }
    if (a.do === 'end') { this.finish(); this.flow(); return ''; }
    if (a.do === 'attack') { const u = this.find(a.uid); if (!u || u.own !== p) return 'Choose a unit of yours'; if (!this.canAttack(u)) return 'It cannot attack now'; if (!this.reach(u).includes(a.t)) return this.guards(u).length ? 'A Guard is in the way' : 'It cannot reach that'; this.attack(p, u, a.t); this.flow(); return ''; }
    if (a.do === 'spark') { if (!s.sparks || s.sparked) return 'No spark to use now'; s.sparks--; s.sparked = true; s.power++; this.ev('power', { who: p }); return ''; }
    if (a.do === 'swing') { if (!s.arms || s.swung) return 'You have no weapon ready'; const n = this.armsAtk(p), struck = CARDS[s.arms.id].on?.swing; if (isFace(a.t)) { if (a.t !== face(other(p))) return 'Choose an enemy'; s.swung = true; this.ev('swing', { who: p, to: a.t }); this.hurt(other(p), n); if (struck && this.winner === null) this.fx(p, () => struck(this, p, undefined as never, undefined, 0)); } else { const v = this.find(a.t); if (!v || v.own === p || v.hid) return 'Choose an enemy you can see'; s.swung = true; this.ev('swing', { who: p, to: v.uid }); const back = this.atk(v); if (v.ward) { v.ward = false; this.ev('ward', { uid: v.uid }); } else { v.dmg += n; this.ev('dmg', { uid: v.uid, n }); } this.hurt(p, back); } this.sweep(); this.flow(); return ''; }
    if (a.do === 'awaken') { const u = this.find(a.uid), k = u && CARDS[u.id].awaken; if (!u || !k || u.own !== p || u.woke || u.mute) return 'Nothing to awaken'; if (s.power < k.cost) return `Needs ${k.cost} power`; if (k.t && !this.targets(p, k).includes(a.t ?? 0)) return 'Choose a target'; s.power -= k.cost; u.woke = true; this.ev('awaken', { uid: u.uid }); this.from(u.lane, () => this.fx(p, () => k.run(this, p, a.t ?? 0, u))); this.flow(); return ''; }
    return 'You cannot do that now';
  }
  private play(p: P, c: Card, a: { t?: number; t2?: number; lane?: Lane }, free: boolean): string {
    const no = this.why(p, c, free); if (no) return no; const s = this.sides[p], d = CARDS[c.id], t = a.t ?? 0, t2 = a.t2 ?? 0; const lane: Lane = a.lane ?? (this.room(p, 0) ? 0 : 1); if (d.kind === 'unit' && !this.room(p, lane)) return 'That lane is full';
    if (d.t) { const ok = this.targets(p, d); if (ok.length && !ok.includes(t)) return 'Choose a target'; if (d.t2 && ok.length) { const two = this.targets(p, d, true); if (two.length && !two.includes(t2)) return 'Choose the second target'; } }
    if (!free) s.power -= this.cost(c, p); s.hand = s.hand.filter((x) => x !== c); this.ev(free ? 'fate' : 'cast', { who: p, card: c, id: c.id, to: t });
    if (d.kind === 'unit') this.enter(p, c, t, lane);
    else if (d.kind === 'spell') { this.ev('spell', { who: p, id: c.id, to: t }); this.from(isLane(t) ? (-10 - t) as Lane : null, () => this.fx(p, () => d.run?.(this, p, t, undefined as never, t2))); s.void.push(c); if (this.winner === null) this.fire(p, 'cast'); }
    else if (d.kind === 'gear' || d.kind === 'curse') { const u = this.find(t)!; this.fx(p, () => { if (this.stopped(u)) { s.void.push(c); return; } u.gear.push(c); this.ev(d.kind === 'curse' ? 'weaken' : 'gear', { uid: u.uid, id: c.id }); if ((d.sk ?? []).includes('ward')) u.ward = true; if (d.sk?.includes('guard')) u.hid = false; d.run?.(this, p, u.uid, u); }); }
    else if (d.kind === 'relic') { s.relics.push({ ...c, own: p }); this.ev('relic', { who: p, id: c.id, uid: c.uid }); if (d.run) this.fx(p, () => d.run!(this, p, t, undefined as never)); }
    else { this.wield(p, c); if (d.run) this.fx(p, () => d.run!(this, p, t, undefined as never)); }
    return '';
  }

  // ---------- fighting
  private strike(a: Unit, b: Unit, n: number): number { if (n <= 0) return 0; if (b.ward) { b.ward = false; this.ev('ward', { uid: b.uid }); return 0; } const left = Math.max(0, this.hp(b)); b.dmg += n; if (this.has(a, 'deadly')) b.dmg = Math.max(b.dmg, 500); this.ev('dmg', { uid: b.uid, n }); if (this.has(a, 'life')) this.heal(a.own, n); return Math.max(0, n - left); }
  private attack(p: P, u: Unit, t: number): void {
    const o = other(p); u.tired = true; u.hid = false; this.ev('attack', { who: p, uid: u.uid, to: t }); const n = this.skills(u).filter((k) => k.startsWith('rally')).reduce((m, k) => m + +k.slice(5), 0); if (n) this.rally(p, n); this.self(u, 'attack'); if (this.winner !== null || !this.sides[p].units.includes(u)) return;
    let hit = this.atk(u); if (isFace(t)) { if (u.lane === 0) hit++; this.ev('hit', { uid: u.uid, to: t }); this.hurt(o, hit); if (this.winner !== null) return; if (hit > 0) { if (this.has(u, 'life')) this.heal(p, hit); if (this.sides[p].units.includes(u)) this.self(u, 'breach'); } this.sweep(); return; }
    const v = this.find(t); if (!v) return; const back = this.atk(v); this.ev('clash', { uid: u.uid, to: v.uid }); const past = this.strike(u, v, hit), dead = this.hp(v) <= 0; if (!(dead && this.has(u, 'quick'))) this.strike(v, u, back); if (past > 0 && this.has(u, 'over')) this.hurt(o, past); if (this.winner !== null) return; this.sweep(); if (dead && this.winner === null && this.sides[p].units.includes(u)) this.self(u, 'slay');
  }
}
