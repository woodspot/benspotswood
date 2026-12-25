// The computer player. It tries each thing it could do on a copy of the game, scores what it is left with, and does the best one. It never looks at your hand or at either deck.
import { Act, Card, Game, P, Unit, face, isFace, other } from './engine';
import { CARDS, Skill } from './cards';

const SK: Record<string, number> = { fly: 1.3, over: 0.5, quick: 0.8, life: 1.2, endure: 0.6, charge: 0.1, hunter: 0.6, deadly: 1.6, ward: 1.2, sneak: 1.4, reckless: -0.4, focus: 1 };
/** What a unit on the table is worth. */
export function worth(g: Game, u: Unit): number {
  const a = g.atk(u), h = Math.max(0, g.max(u)), sk = g.skills(u); if (h <= 0) return 0; let v = 0.6 + a * 1.05 + h * 0.8; for (const k of sk) v += k.startsWith('rally') ? +k.slice(5) * 0.7 : (SK[k] ?? 0) * (k === 'fly' || k === 'sneak' || k === 'life' ? 0.4 + a * 0.25 : 1);
  const d = CARDS[u.id]; if (!u.mute) { if (d.aura || d.on?.turn || d.on?.cast || d.on?.surge || d.on?.fallen || d.on?.anydeath || d.on?.breach || d.on?.attack) v += 1.6; if (d.on?.death) v -= 0.3; if (d.awaken && !u.woke) v += 0.8; } if (u.ward) v += sk.includes('ward') ? 0 : 1; if (sk.includes('frozen')) v = v * 0.12 + 0.2; else if (u.stun) v -= Math.min(2.2, a * 0.5); return v;
}
const life = (hp: number) => hp <= 0 ? -200 : hp >= 25 ? 14 + (hp - 25) * 0.12 : 14 * Math.pow(hp / 25, 0.62);
export function score(g: Game, me: P): number {
  if (g.winner !== null) return g.winner === me ? 1000 : -1000; const side = (p: P) => { const s = g.sides[p]; let v = life(s.hp) + Math.min(10, s.hand.length) * 2 + Math.min(9, s.max) * 1.1; for (const u of s.units) v += worth(g, u); for (const r of s.relics) v += CARDS[r.id].cost * 1.2; if (s.arms) v += g.armsAtk(p) * 0.7 + s.armor * 0.5; return v; };
  return side(me) - side(other(me));
}

// ---------- combat, worked out with numbers only
interface F { u: Unit; a: number; h: number; v: number; sk: Skill[] }
const fighter = (g: Game, u: Unit): F => ({ u, a: g.atk(u), h: g.hp(u), v: worth(g, u), sk: g.skills(u) });
/** How a set of blocks turns out for the attacker: damage that gets through, and value lost on each side. */
function clash(at: F[], bl: F[], map: number[]): { dmg: number; lostA: number; lostB: number; gainA: number; gainB: number } {
  const r = { dmg: 0, lostA: 0, lostB: 0, gainA: 0, gainB: 0 };
  at.forEach((x, i) => { const bs = bl.filter((_b, j) => map[j] === i), over = x.sk.includes('over'), dead = x.sk.includes('deadly'); if (!bs.length) { r.dmg += x.a; if (x.sk.includes('life')) r.gainA += x.a; return; }
    bs.sort((p, q) => p.h - q.h); let n = x.a, back = 0, killer = false; if (x.sk.includes('life')) r.gainA += x.a; for (const b of bs) { const need = dead ? 1 : b.h, dies = n >= need && x.a > 0; if (dies) { n -= need; r.lostB += b.v; } else n = 0; if (!(dies && x.sk.includes('quick'))) { back += b.a; if (b.a > 0 && b.sk.includes('deadly')) killer = true; if (b.sk.includes('life')) r.gainB += b.a; } }
    if (over) r.dmg += n; if (back >= x.h || killer) r.lostA += x.v; });
  return r;
}
const can = (a: F, b: F) => !a.sk.includes('sneak') && (!a.sk.includes('fly') || b.sk.includes('fly'));
/** What a clash is worth to the defender. */
function forDefender(c: ReturnType<typeof clash>, hp: number, foeHp: number): number { return life(hp - c.dmg + (hp > c.dmg ? c.gainB : 0)) - life(hp) + c.lostA - c.lostB * 1.02 - (life(foeHp + c.gainA) - life(foeHp)); }
function bestBlocks(at: F[], bl: F[], hp: number, foeHp: number): { map: number[]; v: number } {
  const map = bl.map(() => -1); let v = forDefender(clash(at, bl, map), hp, foeHp);
  for (let n = 0; n < 12; n++) { let bi = -1, bt = -1, bv = v + 0.01, bj = -1; for (let j = 0; j < bl.length; j++) for (let i = -1; i < at.length; i++) { if (i === map[j] || (i >= 0 && !can(at[i], bl[j]))) continue; const was = map[j]; map[j] = i; const s = forDefender(clash(at, bl, map), hp, foeHp); if (s > bv) { bv = s; bi = j; bt = i; bj = -1; }
      // Two blocking together can be worth it when neither is alone.
      if (i >= 0) for (let k = j + 1; k < bl.length; k++) if (map[k] !== i && can(at[i], bl[k])) { const w = map[k]; map[k] = i; const t = forDefender(clash(at, bl, map), hp, foeHp); if (t > bv + 0.3) { bv = t; bi = j; bt = i; bj = k; } map[k] = w; } map[j] = was; }
    if (bi < 0) break; map[bi] = bt; if (bj >= 0) map[bj] = bt; v = bv; }
  return { map, v };
}
/** The best attack for whoever's turn it is, and how much better off it leaves them. */
export function bestAttack(g: Game, me: P): { ids: number[]; gain: number } {
  if (g.attacked) return { ids: [], gain: 0 }; const mine = g.sides[me].units.filter((u) => g.canAttack(u)).map((u) => fighter(g, u)).filter((f) => f.a > 0 || CARDS[f.u.id].on?.attack); if (!mine.length) return { ids: [], gain: 0 };
  const foe = other(me), hp = g.sides[foe].hp + g.sides[foe].armor, my = g.sides[me].hp + g.sides[me].armor, bl = g.sides[foe].units.filter((u) => !u.tired && !u.stun && !g.frozen(u)).map((u) => fighter(g, u)), foes = g.sides[foe].units.filter((u) => !g.frozen(u) && !u.stun).map((u) => fighter(g, u)), stay = g.sides[me].units.filter((u) => !g.frozen(u) && !u.tired).map((u) => fighter(g, u));
  const must = mine.filter((f) => f.sk.includes('reckless'));
  const danger = (set: F[]) => { const home = stay.filter((f) => !set.includes(f) || f.sk.includes('endure')); let left = foes.reduce((n, f) => n + f.a, 0); const free = [...home]; for (const a of [...foes].sort((x, y) => y.a - x.a)) { const k = free.findIndex((b) => can(a, b)); if (k >= 0) { free.splice(k, 1); left -= a.a; } } return life(my) - life(my - left); };
  const base = danger([]), value = (set: F[]) => { if (!set.length) return 0; const b = bestBlocks(set, bl, hp, my), c = clash(set, bl, b.map), win = c.dmg >= hp ? 500 : 0; return win - b.v - (danger(set) - base) * 0.75 + set.reduce((n, f) => n + (CARDS[f.u.id].on?.attack && !f.u.mute ? 1.2 : 0) + f.sk.reduce((m, k) => m + (k.startsWith('rally') ? +k.slice(5) * 0.5 : 0), 0), 0); };
  let set = must, v = value(set); const all = value(mine); if (all > v) { set = [...mine]; v = all; }
  for (let n = 0; n < 10; n++) { let best: F[] | null = null; for (const f of mine) { if (must.includes(f)) continue; const t = set.includes(f) ? set.filter((x) => x !== f) : [...set, f], s = value(t); if (s > v + 0.05) { v = s; best = t; } } if (!best) break; set = best; }
  return { ids: set.map((f) => f.u.uid), gain: v };
}

// ---------- choosing
const reseed = (g: Game) => { const c = g.clone(); c.seed = (c.seed * 31 + 77) >>> 0; return c; };
/** Lets a copy run on, with nobody answering, until it is someone's open turn. */
function runOn(g: Game, me: P): void { for (let n = 0; n < 12 && g.winner === null; n++) { const w = g.wait; if (w.kind === 'main') return; if (w.kind === 'reply') { if (w.why === 'end') return; g.act({ do: 'pass' }); } else if (w.kind === 'block') g.act({ do: 'block', map: blocks(g, w.who) }); else if (w.kind === 'look') { g.act({ do: 'look', keep: true }); } else return; } void me; }
function blocks(g: Game, me: P): Record<number, number> { const at = g.attackers.map((x) => g.find(x)!).filter(Boolean).map((u) => fighter(g, u)), bl = g.sides[me].units.filter((u) => !u.tired && !u.stun && !g.frozen(u)).map((u) => fighter(g, u)), b = bestBlocks(at, bl, g.sides[me].hp + g.sides[me].armor, g.sides[other(me)].hp), out: Record<number, number> = {}; bl.forEach((f, j) => { if (b.map[j] >= 0) out[f.u.uid] = at[b.map[j]].u.uid; }); return out; }
const full = (g: Game, me: P) => score(g, me) + (g.winner === null && g.turn === me && g.wait.kind === 'main' ? Math.min(300, bestAttack(g, me).gain) * 0.9 : 0);
/** Every way this card could be played now. */
function ways(g: Game, me: P, c: Card): Act[] {
  const d = CARDS[c.id]; if (!d.t) return [{ do: 'play', uid: c.uid }]; const t = g.targets(me, d); if (!t.length) return [{ do: 'play', uid: c.uid }]; const good = d.t === 'any' ? t.filter((x) => isFace(x) ? x !== face(me) : g.find(x)?.own !== me) : t;
  if (d.t2) return good.concat(d.t === 'ally' ? [] : []).flatMap((a) => g.targets(me, d, true).filter((x) => x !== a && x !== face(me) && (isFace(x) || g.find(x)?.own !== me)).map((b) => ({ do: 'play' as const, uid: c.uid, t: a, t2: b }))); return good.map((a) => ({ do: 'play', uid: c.uid, t: a }));
}
function choosePower(g: Game, me: P): Card | undefined {
  const s = g.sides[me], list = s.hand.filter((c) => CARDS[c.id].kind === 'power'); if (!list.length) return undefined; const wants = s.hand.filter((c) => CARDS[c.id].kind !== 'power');
  const v = (c: Card) => { const inf = { ...s.inf }, d = CARDS[c.id]; for (const m of d.gives ?? '') inf[m as 'E']++; let n = d.pair ? (s.units.length ? 0.6 : -0.2) : 0.1; for (const w of wants) { const need = CARDS[w.id].need; for (const m of new Set(need)) { const k = [...need].filter((x) => x === m).length; n -= Math.max(0, k - inf[m as 'E']) * (1 + 1 / (1 + CARDS[w.id].cost)); } } return n; };
  return [...list].sort((a, b) => v(b) - v(a))[0];
}
/** Decides one thing for whoever the game is waiting on. `skill` 0 is easy, 1 is fair, 2 is as good as it gets. */
export function think(g: Game, skill = 2, rnd: () => number = Math.random): Act {
  const w = g.wait, me = w.who, s = g.sides[me], fuzz = () => skill >= 2 ? 0 : (rnd() - 0.5) * (skill === 1 ? 1.4 : 4);
  if (w.kind === 'redraw') { const n = s.hand.filter((c) => CARDS[c.id].kind === 'power').length; return s.redraws < 1 && (n < 2 || n > 5) ? { do: 'redraw' } : { do: 'keep' }; }
  if (w.kind === 'look') { const d = CARDS[w.card.id], land = s.hand.filter((c) => CARDS[c.id].kind === 'power').length; return { do: 'look', keep: d.kind === 'power' ? s.max + land < 6 : s.max + land >= 3 || d.cost <= 2 }; }
  if (w.kind === 'block') { if (skill === 0 && rnd() < 0.3) return { do: 'block', map: {} }; return { do: 'block', map: blocks(g, me) }; }
  if (w.kind === 'reply') {
    if (w.why === 'cast') { const c = g.stack[g.stack.length - 1]?.card, no = g.playable(me)[0]; return no && c && CARDS[c.id].cost >= 3 - (skill ? 0 : 3) ? { do: 'play', uid: no.uid, t: c.uid } : { do: 'pass' }; }
    const base = reseed(g); base.act({ do: 'pass' }); runOn(base, me); const now = score(w.why === 'end' ? g : base, me); let best: Act = { do: 'pass' }, bv = now + 0.6; if (skill === 0 && rnd() < 0.5) return best;
    for (const c of g.playable(me)) { const temp = w.why === 'end'; for (const a of ways(g, me, c)) { const t = reseed(g); if (t.act(a)) continue; while (t.winner === null && t.wait.kind === 'reply' && t.wait.why === 'cast') t.act({ do: 'pass' }); if (!temp) { if (t.wait.kind === 'reply') t.act({ do: 'pass' }); runOn(t, me); } const v = score(t, me) + fuzz(); if (v > bv) { bv = v; best = a; } } } return best;
  }
  // Our own turn.
  if (!s.powered) { const c = choosePower(g, me); if (c) return { do: 'play', uid: c.uid }; }
  const now = full(g, me), acts: Act[] = []; for (const c of g.playable(me)) { if (skill === 0 && CARDS[c.id].kind !== 'power' && rnd() < 0.25) continue; if (skill >= 1 && CARDS[c.id].sk?.includes('ambush') && !g.attacked) continue; acts.push(...ways(g, me, c)); }
  for (const u of s.units) { if (g.has(u, 'hunter') && !u.hunted && g.canAttack(u)) for (const v of g.sides[other(me)].units) acts.push({ do: 'hunt', uid: u.uid, t: v.uid }); const k = CARDS[u.id].awaken; if (k && !u.woke && !u.mute && s.power >= k.cost) acts.push({ do: 'awaken', uid: u.uid }); }
  if (s.arms && !s.swung) { acts.push({ do: 'swing', t: face(other(me)) }); for (const v of g.sides[other(me)].units) acts.push({ do: 'swing', t: v.uid }); }
  let best: Act | null = null, bv = now + 0.25; for (const a of acts) { const t = reseed(g); if (t.act(a)) continue; for (let n = 0; n < 6 && t.winner === null && t.wait.kind !== 'main'; n++) t.act(t.wait.kind === 'look' ? { do: 'look', keep: true } : { do: 'pass' });
    let v = full(t, me) + fuzz(); if (a.do === 'play') { const c = s.hand.find((x) => x.uid === a.uid)!; v += CARDS[c.id].cost * 0.12; if (CARDS[c.id].on?.surge && s.powered) v -= 0.2; } if (v > bv) { bv = v; best = a; } }
  if (best) return best; if (!g.attacked) { const a = bestAttack(g, me); if (a.ids.length && a.gain + fuzz() * 0.5 > 0.05) return { do: 'attack', ids: a.ids }; } return { do: 'end' };
}
