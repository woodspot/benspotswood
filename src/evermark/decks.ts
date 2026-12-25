// Decks: 28 to 40 cards of your choice, from two marks at most.
import { CARDS, Def, Mark, POOL } from './cards';

export interface Deck { name: string; cards: Record<string, number> }
export const SPELLS = 28, MOST = 40, COPIES = 3;
export const size = (d: Deck): number => Object.values(d.cards).reduce((n, k) => n + k, 0);
/** The marks a deck asks for, heaviest first. */
export function marksIn(cards: Record<string, number>): [Mark, number][] { const n: Partial<Record<Mark, number>> = {}; for (const id in cards) for (const m of CARDS[id].marks) n[m as Mark] = (n[m as Mark] ?? 0) + cards[id]; return (Object.entries(n) as [Mark, number][]).sort((a, b) => b[1] - a[1]); }
export const list = (d: Deck): string[] => Object.entries(d.cards).flatMap(([id, n]) => Array<string>(n).fill(id));
export function wrong(d: Deck, own?: Record<string, number>): string {
  const n = size(d); if (n < SPELLS) return `Add ${SPELLS - n} more card${SPELLS - n > 1 ? 's' : ''}`; if (n > MOST) return `Take out ${n - MOST} card${n - MOST > 1 ? 's' : ''}`; if (marksIn(d.cards).length > 2) return 'Use two marks at most';
  for (const id in d.cards) { if (d.cards[id] > COPIES) return `No more than ${COPIES} of one card`; if (own && d.cards[id] > (own[id] ?? 0)) return `You do not own ${d.cards[id]} of ${CARDS[id].name}`; } return '';
}
const WORTH = { c: 1, u: 1.5, r: 2, l: 2.4 };
/** Builds a sensible deck for these marks. `tier` 0 to 1 is how many of the better cards it may use; `have` limits it to cards owned. */
export function build(marks: string, rnd: () => number, tier = 0.6, name = '', have?: Record<string, number>): Deck {
  const fits = (d: Def) => [...d.marks].every((m) => marks.includes(m)), pool = POOL.filter((d) => fits(d) && (!have || have[d.id] > 0)), cards: Record<string, number> = {}, want = [0, 4, 6, 6, 5, 3, 2, 1, 1]; let n = 0;
  const score = (d: Def) => WORTH[d.rare] * (0.4 + tier) + rnd() * 2.2 + (d.kind === 'unit' ? 0.9 : ['relic', 'arms', 'curse'].includes(d.kind) ? -0.4 : 0.2) + (d.marks.length > 1 ? 0.8 : 0) - (d.t === 'relic' ? 2 : 0);
  const ranked = pool.map((d) => ({ d, s: score(d) })).sort((a, b) => b.s - a.s), at = [...want].map(() => 0); let spells = 0;
  const add = (d: Def, most: number) => { const k = Math.min(most, SPELLS - n, have ? have[d.id] : COPIES); if (k <= 0) return; cards[d.id] = k; n += k; at[Math.min(8, d.cost)] += k; if (d.kind !== 'unit') spells += k; };
  for (const { d } of ranked) { const c = Math.min(8, d.cost), room = want[c] - at[c]; if (room <= 0 || (d.kind !== 'unit' && spells >= 9)) continue; const most = d.rare === 'l' ? 1 : d.rare === 'r' ? 2 : 3; if ((d.rare === 'r' || d.rare === 'l') && rnd() > tier + 0.25) continue; add(d, Math.min(room, most)); }
  for (const { d } of ranked) if (n < SPELLS && !cards[d.id] && (d.kind === 'unit' || spells < 11)) add(d, 2);
  for (const { d } of ranked) if (n < SPELLS) { const more = Math.min(SPELLS - n, (have ? have[d.id] : COPIES) - (cards[d.id] ?? 0), COPIES - (cards[d.id] ?? 0)); if (more > 0) { cards[d.id] = (cards[d.id] ?? 0) + more; n += more; } }
  return { name, cards };
}
