// The rules of Evermark, with no drawing. One Game holds both players; every change goes through `act`. The screen and the computer player both use it.
import { CARDS, Def, Mark, Skill } from './cards';

export type P = 0 | 1;
/** A card somewhere: a, h and c are lasting changes to its attack, health and cost; sk are skills it has gained. */
export interface Card { uid: number; id: string; a: number; h: number; c: number; sk: Skill[] }
export interface Unit extends Card { own: P; ta: number; th: number; tsk: Skill[]; dmg: number; tired: boolean; sick: boolean; stun: number; ward: boolean; gear: Card[]; mute: boolean; hunted: boolean; woke: boolean; breached: boolean }
export interface Relic extends Card { own: P }
export interface Side { hp: number; max: number; power: number; inf: Record<Mark, number>; hand: Card[]; deck: Card[]; void: Card[]; units: Unit[]; relics: Relic[]; arms: Card | null; armor: number; swung: boolean; powered: boolean; redraws: number; name: string }
export type Why = 'cast' | 'attack' | 'blocks' | 'end';
export type Wait = { kind: 'redraw' | 'main' | 'block' | 'over'; who: P } | { kind: 'reply'; who: P; why: Why } | { kind: 'look'; who: P; card: Card };
export type Act =
  | { do: 'keep' } | { do: 'redraw' } | { do: 'play'; uid: number; t?: number; t2?: number } | { do: 'attack'; ids: number[] } | { do: 'block'; map: Record<number, number> }
  | { do: 'pass' } | { do: 'end' } | { do: 'look'; keep: boolean } | { do: 'hunt'; uid: number; t: number } | { do: 'swing'; t: number } | { do: 'awaken'; uid: number; t?: number } | { do: 'concede' };
export interface SeenUnit { uid: number; id: string; own: P; atk: number; hp: number; max: number; base: [number, number]; sk: Skill[]; ready: boolean; stun: number; ward: boolean; gear: string[]; mute: boolean; woke: boolean; attacking: boolean; blocks: number; card: Card }
export interface SeenSide { hp: number; armor: number; arms: string | null; atk: number; power: number; max: number; inf: Record<Mark, number>; hand: Card[]; deck: number; void: string[]; relics: { uid: number; id: string }[]; swung: boolean }
export interface View { sides: [SeenSide, SeenSide]; units: SeenUnit[]; turn: P; round: number }
export interface Ev { k: string; who?: P; uid?: number; to?: number; n?: number; id?: string; card?: Card; ids?: number[]; view: View }

const START = 25, HAND = 7, HAND_MAX = 10, BOARD = 7;
export const face = (p: P): number => -1 - p;          // how a player is named as a target
export const isFace = (t: number): boolean => t < 0;
export const other = (p: P): P => (1 - p) as P;
const uniq = <T>(a: T[]) => [...new Set(a)];

export class Game {
  sides: [Side, Side]; turn: P = 0; round = 0; met: number[] = []; wait: Wait = { kind: 'redraw', who: 0 }; winner: P | null = null; next = 1; seed: number; attacked = false; attackers: number[] = []; blocks: Record<number, number> = {};
  stack: { card: Card; own: P; t?: number; t2?: number; gone?: boolean }[] = []; looks: P[] = []; after: Wait | null = null;
  /** What happened, for the screen. Null when the computer is only thinking. */
  log: Ev[] | null = []; private by: P | null = null; private safe: number[] = []; private deep = 0; private hits = 0; first: P = 0;
  constructor(decks: [string[], string[]], seed: number, names: [string, string] = ['You', 'Rival'], first?: P, foeHp = START) {
    this.seed = seed >>> 0 || 1; const mk = (name: string): Side => ({ hp: START, max: 0, power: 0, inf: { E: 0, S: 0, O: 0, T: 0, D: 0 }, hand: [], deck: [], void: [], units: [], relics: [], arms: null, armor: 0, swung: false, powered: false, redraws: 0, name });
    this.sides = [mk(names[0]), mk(names[1])]; this.sides[1].hp = foeHp; if (!decks[0]) return;
    ([0, 1] as P[]).forEach((p) => { this.sides[p].deck = this.shuffle(decks[p].map((id) => this.make(id))); }); this.first = this.turn = first ?? (this.rnd() < 0.5 ? 0 : 1);
    ([0, 1] as P[]).forEach((p) => this.deal(p, HAND)); this.wait = { kind: 'redraw', who: this.turn };
  }
  /** A copy to try things out on. Cards are never changed in place outside the board, so they can be shared. */
  clone(): Game {
    const g = Object.create(Game.prototype) as Game; Object.assign(g, this); g.log = null; g.attackers = [...this.attackers]; g.blocks = { ...this.blocks }; g.stack = this.stack.map((s) => ({ ...s })); g.looks = [...this.looks]; g.safe = [];
    g.sides = this.sides.map((s) => ({ ...s, inf: { ...s.inf }, hand: [...s.hand], deck: [...s.deck], void: [...s.void], relics: [...s.relics], units: s.units.map((u) => ({ ...u, sk: [...u.sk], tsk: [...u.tsk], gear: [...u.gear] })) })) as [Side, Side]; return g;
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
  cost(c: Card, p?: P): number { const d = CARDS[c.id]; return Math.max(0, d.cost + c.c + (d.less && p !== undefined ? -d.less(this, p) : 0)); }
  meets(p: P, need: string): boolean { const i = this.sides[p].inf; for (const m of 'ESOTD') if ([...need].filter((x) => x === m).length > i[m as Mark]) return false; return true; }
  frozen(u: Unit): boolean { return this.has(u, 'frozen'); }
  canAttack(u: Unit): boolean { return !u.tired && u.stun === 0 && !this.frozen(u) && (!u.sick || this.has(u, 'charge')) && this.atk(u) >= 0; }
  canBlock(b: Unit, a: Unit): boolean { return !b.tired && b.stun === 0 && !this.frozen(b) && !this.has(a, 'sneak') && (!this.has(a, 'fly') || this.has(b, 'fly')); }
  isFast(c: Card): boolean { const d = CARDS[c.id]; return !!d.fast || (d.sk ?? []).includes('ambush') || c.sk.includes('ambush'); }
  /** Legal targets for a card's first or second choice. */
  targets(p: P, d: Pick<Def, 't' | 't2' | 'ok'>, second = false): number[] {
    const kind = second ? d.t2 : d.t, me = this.sides[p], foe = this.foe(p), pass = (u: Unit) => second || !d.ok || d.ok(this, u, p), ids = (a: Unit[]) => a.filter(pass).map((u) => u.uid);
    switch (kind) {
      case 'unit': return ids([...foe.units, ...me.units]); case 'foe': return ids(foe.units); case 'ally': return ids(me.units); case 'any': return [...ids(foe.units), face(other(p)), ...ids(me.units), face(p)];
      case 'relic': return [...foe.relics.map((r) => r.uid), ...(foe.arms ? [foe.arms.uid] : []), ...foe.units.flatMap((u) => u.gear.filter((w) => CARDS[w.id].kind === 'gear').map((w) => w.uid)), ...me.units.flatMap((u) => u.gear.filter((w) => CARDS[w.id].kind === 'curse').map((w) => w.uid))];
      case 'void': return uniq(me.void.filter((c) => CARDS[c.id].kind === 'unit' && !CARDS[c.id].token && (!d.ok || d.ok(this, c as Unit, p))).map((c) => c.uid)); case 'cast': { const s = this.stack[this.stack.length - 1]; return s && s.own !== p && (!d.ok || d.ok(this, s.card as Unit, p)) ? [s.card.uid] : []; } default: return [];
    }
  }
  /** Why a card can't be played now, or '' when it can. */
  why(p: P, c: Card): string {
    const d = CARDS[c.id], w = this.wait, s = this.sides[p]; if (w.who !== p) return 'It is not your turn to act'; if (w.kind !== 'main' && w.kind !== 'reply') return 'Not now';
    if (d.kind === 'power') return w.kind !== 'main' ? 'Power is played on your own turn' : s.powered ? 'You have already played power this turn' : ''; if (w.kind === 'reply' && !this.isFast(c)) return 'Only fast cards now';
    if (this.cost(c, p) > s.power) return `Needs ${this.cost(c, p)} power`; if (!this.meets(p, d.need)) return 'You do not have the marks for it yet'; if (d.kind === 'unit' && s.units.length >= BOARD) return 'Your side of the table is full';
    const must = d.kind !== 'unit' && d.kind !== 'relic' && d.kind !== 'arms'; if (d.t === 'cast' && !(w.kind === 'reply' && w.why === 'cast')) return 'Play it in answer to a card'; if (must && d.t && !this.targets(p, d).length) return 'Nothing to use it on'; if (must && d.t2 && !this.targets(p, d, true).length) return 'Nothing to use it on'; if (w.kind === 'reply' && w.why === 'cast' && d.t !== 'cast') return 'Only an answer to that card'; return '';
  }
  playable(p: P): Card[] { return this.sides[p].hand.filter((c) => !this.why(p, c)); }
  look(): View {
    const side = (s: Side, p: P): SeenSide => ({ hp: s.hp, armor: s.armor, arms: s.arms?.id ?? null, atk: s.arms ? this.armsAtk(p) : 0, power: s.power, max: s.max, inf: { ...s.inf }, hand: [...s.hand], deck: s.deck.length, void: s.void.map((c) => c.id), relics: s.relics.map((r) => ({ uid: r.uid, id: r.id })), swung: s.swung });
    return { sides: [side(this.sides[0], 0), side(this.sides[1], 1)], turn: this.turn, round: this.round, units: this.sides.flatMap((s) => s.units.map((u) => { const d = CARDS[u.id], a = this.auras(u); return { uid: u.uid, id: u.id, own: u.own, atk: this.atk(u), hp: this.hp(u), max: this.max(u), base: [d.atk ?? 0, d.hp ?? 0] as [number, number], sk: this.skills(u), ready: this.canAttack(u), stun: u.stun, ward: u.ward, gear: u.gear.map((w) => w.id), mute: u.mute, woke: u.woke, attacking: this.attackers.includes(u.uid), blocks: this.blocks[u.uid] ?? 0, card: { uid: u.uid, id: u.id, a: u.a + a.a, h: u.h + a.h, c: u.c, sk: [...u.sk] } }; })) };
  }
  ev(k: string, o: Partial<Ev> = {}): void { if (this.log) this.log.push({ k, ...o, view: this.look() }); }
  armsAtk(p: P): number { const w = this.sides[p].arms; return w ? (CARDS[w.id].atk ?? 0) + w.a : 0; }

  // ---------- things cards do. `me` is whoever is doing it.
  /** Runs an effect, then clears away whatever died of it. */
  fx(me: P, f: () => void): void { const was = this.by, safe = this.safe; this.by = me; if (this.deep === 0) this.safe = []; this.deep++; f(); this.deep--; this.by = was; if (this.deep === 0) { this.sweep(); this.safe = []; } else this.safe = safe; }
  /** True if a ward stops an enemy effect on this unit. The ward is used up, and covers the rest of that effect. */
  private stopped(u: Unit): boolean { if (this.by === null || this.by === u.own) return false; if (this.safe.includes(u.uid)) return true; if (!u.ward) return false; u.ward = false; this.safe.push(u.uid); this.ev('ward', { uid: u.uid }); return true; }
  unitDmg(u: Unit | undefined, n: number, spell = false): number { if (!u || n <= 0) return 0; if (spell && this.by !== null) n += this.sides[this.by].units.reduce((k, x) => k + (!x.mute && this.has(x, 'focus') ? 1 : 0), 0); if (this.stopped(u)) return 0; u.dmg += n; this.ev('dmg', { uid: u.uid, n }); return n; }
  hurt(p: P, n: number): void { if (n <= 0 || this.winner !== null) return; const s = this.sides[p]; const soak = Math.min(s.armor, n); if (soak) { s.armor -= soak; if (!s.armor && s.arms) { s.void.push(s.arms); s.arms = null; this.ev('snap', { who: p }); } } s.hp -= n - soak; this.ev('hurt', { who: p, n, to: face(p) }); if (s.hp <= 0) { this.win(other(p)); return; } if (this.hits < 24) { this.hits++; this.fire(other(p), 'hurtfoe'); this.hits--; } }
  /** Damage to a unit or a player, from a spell or a unit's effect. */
  bolt(t: number, n: number, spell = false): void { if (isFace(t)) { const p = (-1 - t) as P; if (spell && this.by !== null) n += this.sides[this.by].units.filter((x) => this.has(x, 'focus')).length; this.hurt(p, n); } else this.unitDmg(this.find(t), n, spell); }
  heal(p: P, n: number): void { if (n <= 0) return; this.sides[p].hp += n; this.ev('heal', { who: p, n, to: face(p) }); if (this.hits < 24) { this.hits++; this.fire(p, 'heal'); this.hits--; } }
  draw(p: P, n = 1): void {
    const s = this.sides[p]; for (let k = 0; k < n && this.winner === null; k++) { const c = s.deck.shift(); if (!c) { this.ev('empty', { who: p }); this.win(other(p)); return; } const d = CARDS[c.id];
      if (d.sk?.includes('fate') && d.kind === 'unit' && s.units.length < BOARD) { this.ev('fate', { who: p, id: c.id, card: c }); this.enter(p, { ...c }); k--; continue; }
      this.toHand(p, c); if (d.sk?.includes('echo')) { const e = { ...c, uid: this.next++, sk: [...c.sk] }; this.toHand(p, e); this.ev('echo', { who: p, card: e }); } }
  }
  /** Softens the worst draws, for both players alike: a long wait for power, or nothing but power late on. */
  private luck(p: P): void { const s = this.sides[p], pow = (c: Card) => CARDS[c.id].kind === 'power', held = s.hand.filter(pow).length; const dry = !held && s.max < 4, wet = held >= 2 && s.max >= 5; if (!s.deck.length || !(dry || wet) || this.rnd() > 0.6) return; if (pow(s.deck[0]) === dry) return; const k = s.deck.findIndex((c) => pow(c) === dry); if (k > 0) [s.deck[0], s.deck[k]] = [s.deck[k], s.deck[0]]; }
  toHand(p: P, c: Card): void { const s = this.sides[p]; if (s.hand.length >= HAND_MAX) { s.void.push(c); this.ev('burn', { who: p, card: c }); return; } s.hand.push(c); this.ev('draw', { who: p, card: c }); }
  gain(p: P, id: string): void { this.toHand(p, this.make(id)); }
  /** Finds the first matching card in the deck and draws it. */
  fetch(p: P, ok: (d: Def) => boolean): void { const s = this.sides[p], k = s.deck.findIndex((c) => ok(CARDS[c.id])); if (k >= 0) this.toHand(p, s.deck.splice(k, 1)[0]); }
  buff(u: Unit | undefined, a: number, h: number, sk: Skill[] = []): void { if (!u || this.stopped(u)) return; u.a += a; u.h += h; for (const k of sk) if (!u.sk.includes(k)) u.sk.push(k); this.ev(a < 0 || h < 0 ? 'weaken' : 'buff', { uid: u.uid }); }
  boost(u: Unit | undefined, a: number, h: number, sk: Skill[] = []): void { if (!u || this.stopped(u)) return; u.ta += a; u.th += h; u.tsk.push(...sk); this.ev(a < 0 || h < 0 ? 'weaken' : 'buff', { uid: u.uid }); }
  shield(u: Unit | undefined): void { if (u && !u.ward) { u.ward = true; this.ev('shield', { uid: u.uid }); } }
  kill(u: Unit | undefined): void { if (!u || this.stopped(u)) return; u.dmg = 999; this.ev('kill', { uid: u.uid }); }
  stun(u: Unit | undefined): void { if (!u || this.stopped(u)) return; u.stun = Math.max(u.stun, u.own === this.turn ? 1 : 2); u.tired = true; this.pull(u.uid); this.ev('stun', { uid: u.uid }); }
  silence(u: Unit | undefined): void { if (!u || this.stopped(u)) return; u.mute = true; u.sk = []; u.tsk = []; u.ward = false; u.a = Math.min(0, u.a); u.h = Math.min(0, u.h); u.ta = u.th = 0; this.ev('mute', { uid: u.uid }); }
  bounce(u: Unit | undefined, top = false): void { if (!u || this.stopped(u)) return; const s = this.sides[u.own]; this.lift(u); this.ev('bounce', { uid: u.uid }); if (CARDS[u.id].token) return; const c = this.make(u.id); if (top) s.deck.unshift(c); else this.toHand(u.own, c); }
  /** Turns a unit into another one where it stands. */
  morph(u: Unit | undefined, id: string): void { if (!u || this.stopped(u)) return; this.sides[u.own].void.push(...u.gear); Object.assign(u, { id, a: 0, h: 0, ta: 0, th: 0, sk: [], tsk: [], dmg: 0, gear: [], mute: false, ward: false }); this.ev('morph', { uid: u.uid }); }
  discard(p: P): void { const s = this.sides[p], c = this.pick(s.hand); if (!c) return; s.hand = s.hand.filter((x) => x !== c); s.void.push(c); this.ev('discard', { who: p, card: c }); }
  ramp(p: P, n = 1): void { this.sides[p].max += n; this.ev('ramp', { who: p, n }); }
  /** Look at the top card, and keep it there or send it to the bottom. */
  foresee(p: P): void { this.looks.push(p); }
  /** The next unit or weapon in the deck grows. */
  rally(p: P, n: number): void { const s = this.sides[p], k = s.deck.findIndex((c) => ['unit', 'gear', 'arms'].includes(CARDS[c.id].kind)); if (k < 0) return; const c = s.deck[k]; s.deck[k] = { ...c, a: c.a + n, h: c.h + n }; this.ev('rally', { who: p, n }); }
  token(p: P, id: string, n = 1): void { for (let k = 0; k < n; k++) if (this.sides[p].units.length < BOARD) this.enter(p, this.make(id)); }
  /** Two units hit each other. */
  fight(a: Unit | undefined, b: Unit | undefined): void { if (!a || !b || a === b) return; this.ev('clash', { uid: a.uid, to: b.uid }); const x = this.atk(a), y = this.atk(b); this.strike(a, b, x); this.strike(b, a, y); }
  revive(p: P, uid: number, toBoard = false): void { const s = this.sides[p], c = s.void.find((x) => x.uid === uid); if (!c) return; s.void = s.void.filter((x) => x !== c); if (toBoard) this.enter(p, this.make(c.id)); else this.toHand(p, this.make(c.id)); }
  shatter(uid: number): P | null { for (const p of [0, 1] as P[]) { const s = this.sides[p]; const r = s.relics.find((x) => x.uid === uid); if (r) { s.relics = s.relics.filter((x) => x !== r); s.void.push(r); this.ev('snap', { who: p, uid }); return p; } if (s.arms?.uid === uid) { s.void.push(s.arms); s.arms = null; s.armor = 0; this.ev('snap', { who: p }); return p; } for (const u of s.units) { const w = u.gear.find((x) => x.uid === uid); if (w) { u.gear = u.gear.filter((x) => x !== w); this.ev('snap', { who: p, uid: u.uid }); return p; } } } return null; }
  equip(p: P, id: string): void { const c = this.make(id); this.wield(p, c); }
  private wield(p: P, c: Card): void { const s = this.sides[p]; if (s.arms) s.void.push(s.arms); s.arms = c; s.armor = Math.max(1, (CARDS[c.id].hp ?? 1) + c.h); s.swung = false; this.ev('arm', { who: p, id: c.id }); }
  allies(p: P, except?: { uid: number }): Unit[] { return this.sides[p].units.filter((u) => u.uid !== except?.uid); }
  top(p: P): Unit | undefined { return [...this.sides[p].units].sort((a, b) => this.atk(b) + this.hp(b) - this.atk(a) - this.hp(a))[0]; }

  // ---------- comings and goings
  private fire(p: P, k: keyof NonNullable<Def['on']>, ctx?: Unit): void { for (const o of [...this.sides[p].units, ...this.sides[p].relics]) { const f = CARDS[o.id].on?.[k]; if (!f || ('mute' in o && o.mute) || (ctx && ctx.uid === o.uid)) continue; if ('dmg' in o && !this.sides[p].units.includes(o as Unit)) continue; this.ev('spark', { uid: o.uid, who: p }); this.fx(p, () => f(this, p, o as Unit, ctx, 0)); } }
  private self(u: Unit, k: 'summon' | 'death' | 'attack' | 'breach', t = 0): void { const f = CARDS[u.id].on?.[k]; if (f && !u.mute) this.fx(u.own, () => f(this, u.own, u, undefined, t)); }
  enter(p: P, c: Card, t = 0): Unit {
    const sk = CARDS[c.id].sk ?? [], u: Unit = { ...c, sk: [...c.sk], own: p, ta: 0, th: 0, tsk: [], dmg: 0, tired: false, sick: true, stun: 0, ward: sk.includes('ward') || c.sk.includes('ward'), gear: [], mute: false, hunted: false, woke: false, breached: false };
    this.sides[p].units.push(u); this.ev('summon', { uid: u.uid, who: p, id: c.id }); this.self(u, 'summon', t); this.fire(p, 'ally', u); return u;
  }
  private pull(uid: number): void { this.attackers = this.attackers.filter((x) => x !== uid); delete this.blocks[uid]; for (const b in this.blocks) if (this.blocks[b] === uid) this.blocks[b] = -1; }
  private lift(u: Unit): void { const s = this.sides[u.own]; s.units = s.units.filter((x) => x !== u); s.void.push(...u.gear.filter((w) => !CARDS[w.id].token)); const at = this.attackers.includes(u.uid); if (at) this.pull(u.uid); else delete this.blocks[u.uid]; }
  private sweep(): void {
    for (let n = 0; n < 40; n++) { const dead = this.sides.flatMap((s) => s.units.filter((u) => this.hp(u) <= 0)); if (!dead.length) return; for (const u of dead) { this.lift(u); if (!CARDS[u.id].token) this.sides[u.own].void.push({ uid: u.uid, id: u.id, a: 0, h: 0, c: 0, sk: [] }); this.ev('die', { uid: u.uid, who: u.own, id: u.id }); }
      this.deep++; for (const u of dead) { this.self(u, 'death'); this.fire(u.own, 'fallen', u); for (const p of [0, 1] as P[]) this.fire(p, 'anydeath', u); } this.deep--; if (this.winner !== null) return; }
  }
  private win(p: P): void { if (this.winner !== null) return; this.winner = p; this.wait = { kind: 'over', who: p }; this.ev('over', { who: p }); }

  // ---------- turns
  private begin(p: P): void {
    this.turn = p; if (p === this.first) this.round++; const s = this.sides[p]; this.attacked = false; s.power = s.max; s.powered = s.swung = false; this.attackers = []; this.blocks = {};
    for (const u of s.units) { u.sick = false; if (u.stun > 0) u.stun--; u.tired = u.stun > 0; } this.wait = { kind: 'main', who: p }; this.ev('turn', { who: p }); if (!(p === this.first && this.round === 1)) { this.luck(p); this.draw(p); } if (this.winner === null) this.fire(p, 'turn'); this.flow();
  }
  private finish(): void { for (const s of this.sides) for (const u of s.units) { u.ta = u.th = 0; u.tsk = []; u.dmg = 0; } for (const u of this.sides[this.turn].units) if (u.stun === 1) { u.stun = 0; u.tired = false; } this.sweep(); if (this.winner === null) this.begin(other(this.turn)); }
  private open(why: Why, who: P): boolean { this.wait = { kind: 'reply', who, why }; return this.playable(who).length > 0; }
  /** Asks about cards being looked at before anything else goes on. */
  private flow(): void { if (this.winner !== null) { this.wait = { kind: 'over', who: this.winner }; return; } while (this.looks.length && !this.sides[this.looks[0]].deck.length) this.looks.shift(); if (this.looks.length) { if (this.wait.kind !== 'look') this.after = this.wait; const who = this.looks[0]; this.wait = { kind: 'look', who, card: this.sides[who].deck[0] }; } else if (this.after) { this.wait = this.after; this.after = null; } }

  act(a: Act): string {
    const w = this.wait, p = w.who, s = this.sides[p]; if (this.winner !== null) return 'The match is over';
    if (a.do === 'concede') { this.win(1); return ''; }
    if (w.kind === 'redraw') {
      if (a.do === 'redraw' && s.redraws < 1) { s.redraws++; s.deck = this.shuffle([...s.deck, ...s.hand]); s.hand = []; const pw = 2 + Math.floor(this.rnd() * 3), take = (yes: boolean, n: number) => { for (let k = 0; k < n; k++) { const i = s.deck.findIndex((c) => (CARDS[c.id].kind === 'power') === yes); if (i >= 0) s.hand.push(s.deck.splice(i, 1)[0]); } }; take(true, pw); take(false, HAND - pw); this.ev('redraw', { who: p }); return ''; }
      if (a.do !== 'keep') return 'Keep this hand, or draw a new one'; if (p === this.first) this.wait = { kind: 'redraw', who: other(p) }; else this.begin(this.first); return '';
    }
    if (w.kind === 'look') { if (a.do !== 'look') return 'Choose what to do with the card first'; const who = this.looks.shift()!, d = this.sides[who].deck; if (!a.keep && d.length) d.push(d.shift()!); this.ev('looked', { who, n: a.keep ? 1 : 0 }); this.wait = this.after ?? this.wait; this.after = null; this.flow(); return ''; }
    if (a.do === 'play') return this.play(p, a.uid, a.t, a.t2);
    if (w.kind === 'reply') { if (a.do !== 'pass') return 'Play a fast card, or pass'; this.passed(w.why, p); this.flow(); return ''; }
    if (w.kind === 'block') { if (a.do !== 'block') return 'Choose your blockers'; this.blocks = {}; for (const b in a.map) { const u = this.find(+b), v = this.find(a.map[b]); if (u && v && u.own === p && this.attackers.includes(v.uid) && this.canBlock(u, v)) this.blocks[+b] = v.uid; } this.met = Object.values(this.blocks); this.ev('block', { who: p }); if (!this.open('blocks', other(p))) this.passed('blocks', other(p)); this.flow(); return ''; }
    // The rest is for a player's own turn.
    if (a.do === 'end') { const must = s.units.filter((u) => this.has(u, 'reckless') && this.canAttack(u)); if (!this.attacked && must.length) return this.attack(p, must.map((u) => u.uid)); this.ev('ending', { who: p }); if (!this.open('end', other(p))) this.passed('end', other(p)); return ''; }
    if (a.do === 'attack') return this.attack(p, a.ids);
    if (a.do === 'hunt') { const u = this.find(a.uid), v = this.find(a.t); if (!u || !v || u.own !== p || v.own === p) return 'Choose an enemy unit'; if (!this.has(u, 'hunter') || u.hunted || !this.canAttack(u)) return 'It cannot hunt now'; u.hunted = true; u.tired = true; this.fight(u, v); this.sweep(); this.flow(); return ''; }
    if (a.do === 'swing') { if (!s.arms || s.swung) return 'You have no weapon ready'; const n = this.armsAtk(p), struck = CARDS[s.arms.id].on?.swing; s.swung = true; if (isFace(a.t)) { if (a.t !== face(other(p))) return ''; this.ev('swing', { who: p, to: a.t }); this.hurt(other(p), n); if (struck) this.fx(p, () => struck(this, p, undefined as never, undefined, 0)); } else { const v = this.find(a.t); if (!v || v.own === p) { s.swung = false; return 'Choose an enemy'; } this.ev('swing', { who: p, to: v.uid }); const back = this.atk(v); v.dmg += n; this.ev('dmg', { uid: v.uid, n }); this.hurt(p, back); } this.sweep(); this.flow(); return ''; }
    if (a.do === 'awaken') { const u = this.find(a.uid), k = u && CARDS[u.id].awaken; if (!u || !k || u.own !== p || u.woke || u.mute) return 'Nothing to awaken'; if (s.power < k.cost) return `Needs ${k.cost} power`; if (k.t && !this.targets(p, k).includes(a.t ?? 0)) return 'Choose a target'; s.power -= k.cost; u.woke = true; this.ev('awaken', { uid: u.uid }); this.fx(p, () => k.run(this, p, a.t ?? 0, u)); this.flow(); return ''; }
    return 'You cannot do that now';
  }
  private play(p: P, uid: number, t?: number, t2?: number): string {
    const s = this.sides[p], c = s.hand.find((x) => x.uid === uid); if (!c) return 'That card is not in your hand'; const no = this.why(p, c); if (no) return no; const d = CARDS[c.id];
    if (d.t) { const ok = this.targets(p, d); if (ok.length && !ok.includes(t ?? 0)) return 'Choose a target'; if (d.t2 && ok.length) { const two = this.targets(p, d, true); if (two.length && !two.includes(t2 ?? 0)) return 'Choose the second target'; } }
    s.hand = s.hand.filter((x) => x !== c);
    if (d.kind === 'power') { s.powered = true; s.max++; const slow = d.pair && !s.units.length; if (!slow) s.power++; for (const m of d.gives ?? '') s.inf[m as Mark]++; s.void.push(c); this.ev('power', { who: p, card: c, id: c.id }); this.fire(p, 'surge'); this.flow(); return ''; }
    s.power -= this.cost(c, p); this.stack.push({ card: c, own: p, t, t2 }); this.ev('cast', { who: p, card: c, id: c.id, to: t }); if (this.stack.length === 1) this.after0 = this.wait; const o = other(p);
    if (!this.open('cast', o)) this.settle(); this.flow(); return '';
  }
  private after0: Wait = { kind: 'main', who: 0 };
  /** Everything waiting to happen happens, newest first. */
  private settle(): void {
    while (this.stack.length && this.winner === null) { const e = this.stack.pop()!, c = e.card, p = e.own, s = this.sides[p], d = CARDS[c.id]; if (e.gone) { s.void.push(c); this.ev('negate', { who: p, card: c, id: c.id }); continue; }
      if (d.kind === 'unit') this.enter(p, c, e.t ?? 0);
      else if (d.kind === 'spell') { this.ev('spell', { who: p, id: c.id, to: e.t }); this.fx(p, () => d.run?.(this, p, e.t ?? 0, undefined as never, e.t2 ?? 0)); if (!d.token) s.void.push(c); this.fire(p, 'cast'); }
      else if (d.kind === 'gear' || d.kind === 'curse') { // A weapon whose bearer is gone is lost.
        const u = this.find(e.t ?? 0); if (!u) s.void.push(c); else this.fx(p, () => { if (this.stopped(u)) { s.void.push(c); return; } u.gear.push(c); this.ev(d.kind === 'curse' ? 'weaken' : 'gear', { uid: u.uid, id: c.id }); if ((d.sk ?? []).includes('ward')) u.ward = true; d.run?.(this, p, u.uid, u); }); }
      else if (d.kind === 'relic') { s.relics.push({ ...c, own: p }); this.ev('relic', { who: p, id: c.id, uid: c.uid }); d.run && this.fx(p, () => d.run!(this, p, e.t ?? 0, undefined as never)); }
      else { this.wield(p, c); d.run && this.fx(p, () => d.run!(this, p, e.t ?? 0, undefined as never)); } }
    if (this.winner === null) { this.wait = this.after0; if (this.wait.kind === 'reply' && !this.playable(this.wait.who).length) this.passed(this.wait.why, this.wait.who); }
  }
  negate(): void { const s = this.stack[this.stack.length - 1]; if (s) s.gone = true; }
  private attack(p: P, ids: number[]): string {
    if (this.wait.kind !== 'main') return 'Not now'; if (this.attacked) return 'You have already attacked this turn'; const s = this.sides[p], go = s.units.filter((u) => this.canAttack(u) && (ids.includes(u.uid) || this.has(u, 'reckless'))); if (!go.length) return 'Choose who attacks'; this.attacked = true; this.attackers = go.map((u) => u.uid); this.blocks = {}; this.met = [];
    for (const u of go) if (!this.has(u, 'endure')) u.tired = true; this.ev('attack', { who: p, ids: [...this.attackers] }); for (const u of go) { if (!s.units.includes(u)) continue; const n = this.skills(u).filter((k) => k.startsWith('rally')).reduce((m, k) => m + +k.slice(5), 0); if (n) this.rally(p, n); this.self(u, 'attack'); } if (this.winner !== null) return '';
    if (!this.open('attack', other(p))) this.passed('attack', other(p)); this.flow(); return '';
  }
  private passed(why: Why, p: P): void {
    if (this.winner !== null) return; const o = other(p);
    if (why === 'cast') this.settle();
    else if (why === 'end') this.finish();
    else if (why === 'attack') { if (!this.attackers.length) { this.wait = { kind: 'main', who: this.turn }; return; } const at = this.attackers.map((x) => this.find(x)!).filter(Boolean); if (this.sides[p].units.some((b) => at.some((a) => this.canBlock(b, a)))) this.wait = { kind: 'block', who: p }; else { this.blocks = {}; if (!this.open('blocks', o)) this.passed('blocks', o); } }
    else if (p === this.turn) { if (!this.open('blocks', o)) this.combat(); } else this.combat();
  }
  private strike(a: Unit, b: Unit, n: number): number { if (n <= 0) return 0; const left = Math.max(0, this.hp(b)); b.dmg += n; if (this.has(a, 'deadly')) b.dmg = Math.max(b.dmg, 500); this.ev('dmg', { uid: b.uid, n }); if (this.has(a, 'life')) this.heal(a.own, n); return Math.max(0, n - left); }
  private combat(): void {
    const p = this.turn, o = other(p), at = this.attackers.map((x) => this.find(x)).filter((x): x is Unit => !!x), held = new Map<number, number[]>(); for (const b in this.blocks) { const a = this.blocks[b]; if (!held.has(a)) held.set(a, []); held.get(a)!.push(+b); }
    this.wait = { kind: 'main', who: p };
    for (const a of at) { if (this.winner !== null || !this.sides[p].units.includes(a)) continue; const bs = (held.get(a.uid) ?? []).map((x) => this.find(x)).filter((x): x is Unit => !!x); let n = this.atk(a);
      if (!bs.length) { if (this.met.includes(a.uid) && !this.has(a, 'over')) continue; this.ev('hit', { uid: a.uid, to: face(o) }); this.hurt(o, n); if (this.has(a, 'life') && n > 0) this.heal(p, n); if (n > 0 && this.sides[p].units.includes(a)) { this.self(a, 'breach'); a.breached = true; } this.sweep(); continue; }
      this.ev('clash', { uid: a.uid, to: bs[0].uid, ids: bs.map((b) => b.uid) }); const back = new Map(bs.map((b) => [b.uid, this.atk(b)])), quick = this.has(a, 'quick'), over = this.has(a, 'over');
      bs.sort((x, y) => this.hp(x) - this.hp(y)); bs.forEach((b, i) => { const need = this.has(a, 'deadly') ? 1 : Math.max(0, this.hp(b)), give = i === bs.length - 1 && !over ? n : Math.min(n, need); this.strike(a, b, give); n -= give; }); if (over && n > 0) this.hurt(o, n);
      for (const b of bs) if (!quick || this.hp(b) > 0) this.strike(b, a, back.get(b.uid)!); this.sweep(); }
    this.attackers = []; this.blocks = {}; this.ev('settled'); if (this.winner === null && this.wait.kind !== 'over') this.wait = { kind: 'main', who: p };
  }
}
