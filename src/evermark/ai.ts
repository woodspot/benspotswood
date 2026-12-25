// The computer player. It tries each thing it could do on a copy of the game, scores what it is left with, and does the best one. It never looks at your hand or at either deck.
import { Act, Card, Game, Lane, P, SEAL, Unit, face, isFace, other } from './engine';
import { CARDS } from './cards';

const SK: Record<string, number> = { guard: 0.8, fly: 0.9, over: 0.5, quick: 1, life: 1.2, regen: 1, charge: 0.1, hunter: 0.1, deadly: 1.8, ward: 1.3, sneak: 1.2, reckless: -0.5, focus: 1 };
/** What a unit on the table is worth. */
export function worth(g: Game, u: Unit): number {
  const a = g.atk(u), h = Math.max(0, g.hp(u)), sk = g.skills(u); if (h <= 0) return 0; let v = 0.6 + a * 1.1 + h * 0.75; for (const k of sk) v += k.startsWith('rally') ? +k.slice(5) * 0.7 : k === 'ward' ? 0 : (SK[k] ?? 0) * (k === 'life' ? 0.4 + a * 0.25 : 1);
  const d = CARDS[u.id]; if (!u.mute) { if (d.aura || d.thrift || d.on?.turn || d.on?.surge || d.on?.cast || d.on?.fallen || d.on?.anydeath || d.on?.breach || d.on?.attack || d.on?.slay) v += 1.7; if (d.on?.death) v -= 0.3; if (d.awaken && !u.woke) v += 0.8; } if (u.ward) v += SK.ward + a * 0.1; if (u.hid) v += 0.3; if (u.lane === 0 && !sk.includes('guard')) v += CARDS[u.id].atk! >= CARDS[u.id].hp! ? 0.4 : 0.12; if (sk.includes('frozen')) v = v * 0.15 + 0.2; else if (u.stun) v -= Math.min(2.4, a * 0.5); return v;
}
const life = (hp: number) => hp <= 0 ? -200 : hp >= 30 ? 23 + (hp - 30) * 0.12 : 23 * Math.pow(hp / 30, 0.66);
export function score(g: Game, me: P): number {
  if (g.winner !== null) return g.winner === me ? 1000 : -1000; const side = (p: P) => { const s = g.sides[p]; let v = life(s.hp) + Math.min(10, s.hand.length) * 2.1 + Math.min(12, s.max) * 0.9 + s.sparks * 0.5 - s.dry; for (const u of s.units) v += worth(g, u); for (const r of s.relics) v += CARDS[r.id].cost * 1.2; if (s.arms) v += g.armsAtk(p) * 0.7 + s.armor * 0.5; return v; };
  return side(me) - side(other(me));
}

// ---------- fighting, worked out with numbers only
interface F { u: Unit; a: number; h: number; v: number; lane: Lane; fly: boolean; sneak: boolean; guard: boolean; deadly: boolean; quick: boolean; ward: boolean; life: boolean; over: boolean; hid: boolean }
const fighter = (g: Game, u: Unit): F => { const k = g.skills(u); return { u, a: g.atk(u), h: g.hp(u), v: worth(g, u), lane: u.lane, fly: k.includes('fly'), sneak: k.includes('sneak'), guard: k.includes('guard') && !k.includes('frozen') && !u.hid, deadly: k.includes('deadly'), quick: k.includes('quick'), ward: u.ward, life: k.includes('life'), over: k.includes('over'), hid: u.hid }; };
/** What the attacks still to come this turn look worth to whoever is to move. The best is taken each time, and the units it leaves are what the next one finds. */
export function toCome(g: Game, me: P): number {
  const at = g.sides[me].units.filter((u) => g.canAttack(u)).map((u) => fighter(g, u)); if (!at.length) return 0; const foe = other(me), fs = g.sides[foe], bl = fs.units.map((u) => fighter(g, u)).map((f) => f.u.stun ? { ...f, guard: false } : f); let hp = fs.hp + fs.armor, seals = fs.seals, sum = 0; const faceOk = (f: F) => !f.u.sick || g.has(f.u, 'charge');
  const held = (f: F) => f.sneak ? [] : bl.filter((b) => b.h > 0 && b.guard && b.lane === f.lane && (!f.fly || b.fly)), free = at.filter((f) => faceOk(f) && !held(f).length).reduce((n, f) => n + punch(f), 0); if (free >= hp) return 400;
  while (at.length) { let best = 0, bi = -1, bt: F | null = null; at.forEach((f, i) => { const gs = held(f); if (!gs.length && faceOk(f)) { const s = hitFace(f, hp, seals) + (CARDS[f.u.id].on?.breach && !f.u.mute ? 2 : 0); if (s > best || bi < 0) { best = s; bi = i; bt = null; } } for (const b of gs.length ? gs : bl) if (b.h > 0 && !b.hid && (f.fly || b.lane === f.lane)) { const s = trade(f, b); if (s > best) { best = s; bi = i; bt = b; } } });
    if (bi < 0 || best <= 0) break; const f = at.splice(bi, 1)[0]; sum += best; const b = bt as F | null; if (!b) { hp -= punch(f); while (seals > 0 && hp <= seals * SEAL) seals--; } else if (b.ward) b.ward = false; else b.h = f.deadly ? 0 : b.h - f.a; }
  return sum;
}
/** What it deals to a player: 1 more from the Road. */
const punch = (f: F) => f.a + (f.lane === 0 ? 1 : 0);
function hitFace(f: F, hp: number, seals: number): number { let k = 0; const a = punch(f); for (let s = seals; s > 0 && hp - a <= s * SEAL; s--) k++; return life(hp) - life(hp - a) + (f.life ? a * 0.35 : 0) - k * 1.5; }
function trade(f: F, b: F): number { const kill = !b.ward && (f.deadly || f.a >= b.h), back = f.ward ? 0 : kill && f.quick ? 0 : b.a, die = !f.ward && back > 0 && (b.deadly || back >= f.h); return (b.ward ? 1.2 : kill ? b.v + 0.3 : Math.min(0.9, f.a / Math.max(1, b.h)) * b.v * 0.5) - (die ? f.v : (back / Math.max(1, f.h)) * f.v * 0.42) - (f.ward && b.a > 0 ? 1.2 : 0) + (f.life ? f.a * 0.35 : 0); }
/** How dangerous the table is to me once the enemy gets to move. */
function danger(g: Game, me: P): number {
  const s = g.sides[me], hp = s.hp + s.armor; let left = 0; for (const l of [0, 1] as Lane[]) { const walls = g.at(me, l).filter((u) => g.has(u, 'guard') && !g.frozen(u) && !u.stun), foes = g.at(other(me), l).filter((u) => !g.frozen(u) && u.stun < 1).map((u) => ({ a: g.atk(u) + (l ? 0 : 1), past: g.has(u, 'sneak') || (g.has(u, 'fly') && !walls.some((w) => g.has(w, 'fly'))) })); let wall = walls.reduce((n, w) => n + g.hp(w), 0); for (const f of foes.sort((a, b) => a.a - b.a)) if (f.past || wall <= 0) left += f.a; else wall -= f.a; }
  return left >= hp ? 40 + (left - hp) : (life(hp) - life(hp - left)) * 0.45;
}
const full = (g: Game, me: P): number => { if (g.winner !== null) return score(g, me); const mine = g.turn === me; return score(g, me) + (mine ? Math.min(300, toCome(g, me)) * 0.9 : 0) - danger(g, me); };

// ---------- choosing
const reseed = (g: Game) => { const c = g.clone(); c.seed = (c.seed * 31 + 77) >>> 0; return c; };
/** Answers any question that comes up in a copy of the game, without looking. */
function settle(g: Game): void { for (let n = 0; n < 12 && g.winner === null && g.wait.kind !== 'main'; n++) g.act(g.wait.kind === 'look' ? { do: 'look', keep: true } : { do: 'keep' }); }
/** Every way this card could be played now. */
function ways(g: Game, me: P, c: Card): { t?: number; t2?: number; lane?: Lane }[] {
  const d = CARDS[c.id], t = d.t ? g.targets(me, d) : [], aims = !t.length ? [{}] : (d.t === 'any' ? t.filter((x) => isFace(x) ? x !== face(me) : g.find(x)?.own !== me) : t).flatMap((a) => d.t2 ? g.targets(me, d, true).filter((x) => x !== a && x !== face(me) && (isFace(x) || g.find(x)?.own !== me)).map((b) => ({ t: a, t2: b })) : [{ t: a }]);
  return d.kind === 'unit' ? ([0, 1] as Lane[]).filter((l) => g.room(me, l)).flatMap((lane) => aims.map((a) => ({ ...a, lane }))) : aims;
}
/** Decides one thing for whoever the game is waiting on. `skill` 0 is easy, 1 is fair, 2 is as good as it gets. */
export function think(g: Game, skill = 2, rnd: () => number = Math.random): Act {
  const w = g.wait, me = w.who, s = g.sides[me], fuzz = () => skill >= 2 ? 0 : (rnd() - 0.5) * (skill === 1 ? 1.4 : 4);
  if (w.kind === 'swap') return { do: 'swap', ids: s.hand.filter((c) => CARDS[c.id].cost > (skill ? 3 : 5)).map((c) => c.uid) };
  if (w.kind === 'look') { const c = CARDS[w.card.id].cost; return { do: 'look', keep: c <= s.max + 2 && !(s.max >= 7 && c <= 1) }; }
  if (w.kind === 'fate') { let best: Act = { do: 'keep' }, bv = -1e9; const k = reseed(g); k.act(best); settle(k); bv = full(k, me); for (const a of ways(g, me, w.card)) { const t = reseed(g); if (t.act({ do: 'free', ...a })) continue; settle(t); const v = full(t, me); if (v > bv) { bv = v; best = { do: 'free', ...a }; } } return best; }
  // Our own turn.
  const now = full(g, me); let best: Act | null = null, bv = now + 0.2; const bonus = (c: Card) => CARDS[c.id].cost * 0.12, tryAll = (from: Game, first: Act | null) => {
    for (const c of from.playable(me)) { if (skill === 0 && rnd() < 0.25) continue; for (const a of ways(from, me, c)) { const t = reseed(from); if (t.act({ do: 'play', uid: c.uid, ...a })) continue; settle(t); const v = full(t, me) + bonus(c) + fuzz(); if (v > bv) { bv = v; best = first ?? { do: 'play', uid: c.uid, ...a }; } } } };
  tryAll(g, null); const other1: Act[] = []; for (const u of s.units) { for (const t of g.reach(u)) other1.push({ do: 'attack', uid: u.uid, t }); const k = CARDS[u.id].awaken; if (k && !u.woke && !u.mute && s.power >= k.cost) other1.push({ do: 'awaken', uid: u.uid }); }
  if (s.arms && !s.swung) { other1.push({ do: 'swing', t: face(other(me)) }); for (const v of g.sides[other(me)].units) if (!v.hid) other1.push({ do: 'swing', t: v.uid }); }
  for (const a of other1) { const t = reseed(g); if (t.act(a)) continue; settle(t); const v = full(t, me) + fuzz() * 0.6 + (a.do === 'attack' ? 0.25 : 0); if (v > bv) { bv = v; best = a; } }
  // A spark is worth using when it lets a card out this turn that could not come out otherwise.
  if (s.sparks && !s.sparked && s.max < 7 && s.hand.some((c) => g.cost(c, me) === s.power + 1)) { const t = g.clone(); t.act({ do: 'spark' }); bv += 0.9; tryAll(t, { do: 'spark' }); }
  return best ?? { do: 'end' };
}
