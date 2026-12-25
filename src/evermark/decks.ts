// Decks: 28 or more cards of your choice plus power, which the game fills in to suit them.
import { CARDS, Def, Mark, PAIRS, POOL, SIGILS, bannerOf } from './cards';

export interface Deck { name: string; cards: Record<string, number>; power: number }
export const SPELLS = 28, MOST = 36, COPIES = 3, POWER_MIN = 14, POWER_MAX = 22, POWER = 17;
export const size = (d: Deck): number => Object.values(d.cards).reduce((n, k) => n + k, 0);
/** The marks a deck asks for, heaviest first. */
export function marksIn(cards: Record<string, number>): [Mark, number][] { const n: Partial<Record<Mark, number>> = {}; for (const id in cards) for (const m of CARDS[id].need) n[m as Mark] = (n[m as Mark] ?? 0) + cards[id]; return (Object.entries(n) as [Mark, number][]).sort((a, b) => b[1] - a[1]); }
/** The power cards for a deck, split by what its cards ask for. */
export function powers(cards: Record<string, number>, n: number): string[] {
  const m = marksIn(cards), out: string[] = []; if (!m.length) return Array(n).fill(SIGILS.E); if (m.length > 1) { const pair = Object.keys(PAIRS).find((p) => p.includes(m[0][0]) && p.includes(m[1][0]))!; for (let k = 0; k < 6; k++) out.push(bannerOf(pair)); }
  const left = n - out.length, all = m.reduce((s, x) => s + x[1], 0), give = m.map(([k, v]) => [k, Math.max(m.length > 1 ? 3 : 0, Math.floor(left * v / all))] as [Mark, number]); let sum = give.reduce((s, x) => s + x[1], 0); for (let k = 0; sum < left; k = (k + 1) % give.length) { give[k][1]++; sum++; } while (sum > left) { give[0][1]--; sum--; }
  for (const [k, v] of give) for (let i = 0; i < v; i++) out.push(SIGILS[k]); return out;
}
export const list = (d: Deck): string[] => [...Object.entries(d.cards).flatMap(([id, n]) => Array<string>(n).fill(id)), ...powers(d.cards, d.power)];
export function wrong(d: Deck, own?: Record<string, number>): string {
  const n = size(d); if (n < SPELLS) return `Add ${SPELLS - n} more card${SPELLS - n > 1 ? 's' : ''}`; if (n > MOST) return `Take out ${n - MOST} card${n - MOST > 1 ? 's' : ''}`; if (marksIn(d.cards).length > 3) return 'Use three marks at most';
  for (const id in d.cards) { if (d.cards[id] > COPIES) return `No more than ${COPIES} of one card`; if (own && d.cards[id] > (own[id] ?? 0)) return `You do not own ${d.cards[id]} of ${CARDS[id].name}`; } return '';
}
const WORTH = { c: 1, u: 1.5, r: 2, l: 2.4 };
/** Builds a sensible deck for these marks. `tier` 0 to 1 is how many of the better cards it may use; `have` limits it to cards owned. */
export function build(marks: string, rnd: () => number, tier = 0.6, name = '', have?: Record<string, number>): Deck {
  const fits = (d: Def) => [...d.marks].every((m) => marks.includes(m)), pool = POOL.filter((d) => fits(d) && (!have || have[d.id] > 0)), cards: Record<string, number> = {}, want = [0, 4, 7, 6, 5, 3, 2, 1, 1]; let n = 0;
  const score = (d: Def) => WORTH[d.rare] * (0.4 + tier) + rnd() * 2.2 + (d.kind === 'unit' ? 0.9 : ['relic', 'arms', 'curse'].includes(d.kind) ? -0.4 : 0.2) + (d.marks.length > 1 ? 0.8 : 0) - (d.need.length > 2 && marks.length > 1 ? 0.5 : 0) - (d.id === 'unweave' || d.t === 'relic' ? 2 : 0);
  const ranked = pool.map((d) => ({ d, s: score(d) })).sort((a, b) => b.s - a.s), at = [...want].map(() => 0); let spells = 0;
  const add = (d: Def, most: number) => { const k = Math.min(most, SPELLS - n, have ? have[d.id] : COPIES); if (k <= 0) return; cards[d.id] = k; n += k; at[Math.min(8, d.cost)] += k; if (d.kind !== 'unit') spells += k; };
  for (const { d } of ranked) { const c = Math.min(8, d.cost), room = want[c] - at[c]; if (room <= 0 || (d.kind !== 'unit' && spells >= 9)) continue; const most = d.rare === 'l' ? 1 : d.rare === 'r' ? 2 : 3; if ((d.rare === 'r' || d.rare === 'l') && rnd() > tier + 0.25) continue; add(d, Math.min(room, most)); }
  for (const { d } of ranked) if (n < SPELLS && !cards[d.id] && (d.kind === 'unit' || spells < 11)) add(d, 2);
  for (const { d } of ranked) if (n < SPELLS) { const more = Math.min(SPELLS - n, (have ? have[d.id] : COPIES) - (cards[d.id] ?? 0), COPIES - (cards[d.id] ?? 0)); if (more > 0) { cards[d.id] = (cards[d.id] ?? 0) + more; n += more; } }
  return { name, cards, power: POWER };
}
