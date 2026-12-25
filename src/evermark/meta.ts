// What a player owns and has done: cards, coins, decks, the Nine and the Gauntlet. Kept in this browser.
import type { Act, P } from './engine';
import { CARDS, Def, Mark, PAIRS, POOL, Rarity } from './cards';
import { COPIES, Deck, SPELLS, build } from './decks';

export interface Bout { decks: [string[], string[]]; seed: number; acts: Act[]; kind: 'nine' | 'gauntlet' | 'chance' | 'draft'; n: number; name: string; mark: Mark; mine: Mark; skill: number; art: string; first?: P; hp?: number; rules?: number }
/** A draft under way. `sets` are the pairs of marks on offer; `keep` is set once the fighting is over. */
export interface Draft { seed: number; sets: string[]; marks: string; picks: string[]; wins: number; losses: number; keep: boolean }
/** Matches saved under older rules cannot be carried on. */
export const RULES = 2;
export interface Save { v: 1; own: Record<string, number>; coins: number; shards: number; packs: number; decks: Deck[]; cur: number; beaten: string[]; run: { wins: number; losses: number; deck: Deck; seed: number } | null; bout: Bout | null; draft: Draft | null; drafts: number; bestDraft: number; won: number; lost: number; best: number; tips: string[]; quality: 'auto' | 'low' | 'medium' | 'high'; volume: number; music: number; fast: boolean }
const KEY = 'evermark.save';
export const fresh = (): Save => ({ v: 1, own: {}, coins: 0, shards: 0, packs: 0, decks: [], cur: 0, beaten: [], run: null, bout: null, draft: null, drafts: 0, bestDraft: 0, won: 0, lost: 0, best: 0, tips: [], quality: 'auto', volume: 0.7, music: 0.4, fast: false });
export function load(): Save { try { const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Save | null; if (!s || s.v !== 1) return fresh(); const o = { ...fresh(), ...s }; for (const id in o.own) if (!CARDS[id]) delete o.own[id]; for (const d of [...o.decks, ...(o.run ? [o.run.deck] : [])]) for (const id in d.cards) if (!CARDS[id]) delete d.cards[id]; if (o.bout && (o.bout.rules !== RULES || o.bout.decks.flat().some((id) => !CARDS[id]))) o.bout = null; if (o.draft?.picks.some((id) => !CARDS[id])) o.draft = null; return o; } catch { return fresh(); } }
export function store(s: Save): void { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* Private browsing: play on without saving. */ } }
export function dice(seed: number): () => number { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** The Nine: each is a legend, and yours once beaten. */
export interface Rival { id: string; marks: string; mark: Mark; skill: number; tier: number; seed: number; hp: number; line: string }
export const NINE: Rival[] = [
  { id: 'ser-aldric', marks: 'O', mark: 'O', skill: 0, tier: 0.1, seed: 9, hp: 15, line: 'Raise your guard, friend. Everyone starts somewhere.' },
  { id: 'vashka', marks: 'E', mark: 'E', skill: 0, tier: 0.3, seed: 11, hp: 18, line: 'You think too much. I will finish before you do.' },
  { id: 'rime-king', marks: 'T', mark: 'T', skill: 1, tier: 0.15, seed: 8, hp: 17, line: 'Hold still. Everything does, in the end.' },
  { id: 'veyra', marks: 'D', mark: 'D', skill: 1, tier: 0.15, seed: 21, hp: 13, line: 'You never see the first knife. That is the kind one.' },
  { id: 'khepra', marks: 'SO', mark: 'S', skill: 1, tier: 0.2, seed: 4, hp: 19, line: 'I watched the first dawn. I can wait for you.' },
  { id: 'eirun', marks: 'ET', mark: 'T', skill: 1, tier: 0.3, seed: 30, hp: 20, line: 'Speak a word against me and the sky will answer.' },
  { id: 'cinder-dragon', marks: 'ES', mark: 'E', skill: 1, tier: 0.35, seed: 17, hp: 19, line: 'Little lantern. Shall I blow you out?' },
  { id: 'ilyane', marks: 'SO', mark: 'O', skill: 2, tier: 0.35, seed: 42, hp: 22, line: 'I take no joy in this. I take no wounds, either.' },
  { id: 'morrow', marks: 'SD', mark: 'D', skill: 2, tier: 0.45, seed: 9, hp: 28, line: 'Every road you know ends at my door.' },
];
export const rivalDeck = (r: Rival): Deck => { const d = build(r.marks, dice(r.seed * 991), r.tier, CARDS[r.id].name); d.cards[r.id] = Math.max(d.cards[r.id] ?? 0, r.tier > 0.4 ? 2 : 1); return d; };
/** Gauntlet: seven fights, two losses allowed to come before the end. */
export const ROUNDS = 7, LIVES = 2, TOUGH = [15, 17, 18, 18, 20, 22, 23];
const FIRST = ['Bram', 'Odile', 'Tam', 'Ysolde', 'Corin', 'Maud', 'Hesper', 'Rook', 'Anselm', 'Wren', 'Ivo', 'Sabeth'], LAST = ['of the Low Road', 'Half-Hand', 'the Quiet', 'Brightcoat', 'the Ferryman', 'Twice-Drowned', 'of Nine Gates', 'the Younger', 'Saltbeard', 'Emberheart'];
const nameOf = (r: () => number) => `${FIRST[Math.floor(r() * FIRST.length)]} ${LAST[Math.floor(r() * LAST.length)]}`, topOf = (deck: Deck) => Object.keys(deck.cards).filter((id) => CARDS[id].kind === 'unit').sort((a, b) => 'curl'.indexOf(CARDS[b].rare) - 'curl'.indexOf(CARDS[a].rare) || CARDS[b].cost - CARDS[a].cost)[0];
export function challenger(seed: number, n: number, again = 0): { deck: Deck; name: string; mark: Mark; skill: number; art: string } { const r = dice(seed * 77 + n * 1013 + again * 5077), sets = [...'ESOTD', ...Object.keys(PAIRS)], marks = sets[Math.floor(r() * sets.length)], name = nameOf(r), deck = build(marks, r, 0.05 + n * 0.09, name); return { deck, name, mark: marks[Math.floor(r() * marks.length)] as Mark, skill: [0, 0, 1, 1, 2, 2, 2][Math.min(6, n)], art: topOf(deck) }; }
export const prize = (wins: number): { coins: number; packs: number } => ({ coins: 20 + wins * 25 + (wins >= ROUNDS ? 100 : 0), packs: wins >= ROUNDS ? 3 : wins >= 5 ? 2 : wins >= 2 ? 1 : 0 });

/** Draft: choose two marks, then one card of three, over and over. Rivals draft the same way. */
export const DRAFT = { cost: 100, wins: 7, lives: 3 }, DRAFT_SKILL = [0, 1, 1, 2, 2, 2, 2], DRAFT_HP = [22, 24, 26, 26, 28, 30, 32];
export function newDraft(seed: number): Draft { const r = dice(seed), all = Object.keys(PAIRS), sets: string[] = []; while (sets.length < 3) { const p = all[Math.floor(r() * all.length)]; if (!sets.includes(p)) sets.push(p); } return { seed, sets, marks: '', picks: [], wins: 0, losses: 0, keep: false }; }
/** The three cards on offer for pick `n`. Always the same for the same draft. */
export function offer(seed: number, marks: string, n: number): string[] { const r = dice(seed * 131 + n * 7919), q = r(), best = n % 9 === 0, rare: Rarity = best ? (q < 0.3 ? 'l' : 'r') : q < 0.56 ? 'c' : q < 0.88 ? 'u' : 'r', out: string[] = []; for (let t = 0; out.length < 3 && t < 200; t++) { const k = r(), m = k < 0.42 ? marks[0] : k < 0.84 ? marks[1] : marks, all = POOL.filter((d) => d.marks === m && (d.rare === rare || (m === marks && t > 40))), d = all[Math.floor(r() * all.length)]; if (d && !out.includes(d.id)) out.push(d.id); } return out; }
export const drafted = (picks: string[], name = 'Your draft'): Deck => { const cards: Record<string, number> = {}; for (const id of picks) cards[id] = (cards[id] ?? 0) + 1; return { name, cards }; };
/** Drafts a whole deck the way a careful player might: good cards, mostly units, and enough cheap ones. */
export function selfDraft(seed: number, marks: string, name: string): Deck { const r = dice(seed), picks: string[] = [], at = Array(9).fill(0) as number[], want = [0, 4, 6, 6, 5, 3, 2, 1, 1]; let spells = 0; for (let n = 0; n < SPELLS; n++) { const v = (id: string) => { const d = CARDS[id], c = Math.min(8, d.cost); return (d.kind === 'unit' ? 1.1 : spells > 8 ? -1.5 : 0.4) + (want[c] - at[c]) * 0.35 + (d.t === 'relic' ? -1 : 0) + r(); }, id = offer(seed, marks, n).sort((a, b) => v(b) - v(a))[0], d = CARDS[id]; picks.push(id); at[Math.min(8, d.cost)]++; if (d.kind !== 'unit') spells++; } return drafted(picks, name); }
export function draftRival(d: Draft): { deck: Deck; name: string; mark: Mark; skill: number; hp: number; art: string } { const r = dice(d.seed * 53 + d.wins * 997 + d.losses * 4801), sets = Object.keys(PAIRS), marks = sets[Math.floor(r() * sets.length)], name = nameOf(r), deck = selfDraft(1 + Math.floor(r() * 1e9), marks, name), n = Math.min(6, d.wins); return { deck, name, mark: marks[Math.floor(r() * 2)] as Mark, skill: DRAFT_SKILL[n], hp: DRAFT_HP[n], art: topOf(deck) }; }
export const draftPrize = (wins: number): { coins: number; packs: number; keep: number } => ({ coins: 25 + wins * 25, packs: 1 + (wins >= 4 ? 1 : 0) + (wins >= DRAFT.wins ? 1 : 0), keep: Math.min(8, wins + 1) });

export const STARTERS: { marks: string; name: string; what: string; seed: number }[] = [
  { marks: 'EO', name: 'The Bronze Charge', what: 'Quick knights and hot tempers. Attack early and never stop.', seed: 3 }, { marks: 'OT', name: 'Over the Walls', what: 'Flyers they cannot reach, with spells to keep the ground quiet.', seed: 6 }, { marks: 'SO', name: 'The Long Dawn', what: 'Hold the line, grow your power, then send in the giants.', seed: 12 }, { marks: 'ET', name: 'Steam and Thunder', what: 'Burn, freeze and shock. Your spells do the fighting.', seed: 15 }, { marks: 'SD', name: 'What the Tomb Kept', what: 'Trade everything. What dies comes back to you.', seed: 27 },
];
const PLAIN = Object.fromEntries(POOL.map((d) => [d.id, { c: 3, u: 2, r: 1, l: 0 }[d.rare]]));
export const starter = (i: number): Deck => build(STARTERS[i].marks, dice(STARTERS[i].seed * 313), 0.35, STARTERS[i].name, PLAIN);
export const PACK = 100, BACK: Record<Rarity, number> = { c: 5, u: 15, r: 50, l: 150 }, CRAFT: Record<Rarity, number> = { c: 30, u: 80, r: 250, l: 700 };
/** Adds a card, or its shards when you already have all you can use. */
export function give(s: Save, id: string): boolean { if ((s.own[id] ?? 0) >= COPIES) { s.shards += BACK[CARDS[id].rare]; return false; } s.own[id] = (s.own[id] ?? 0) + 1; return true; }
export function openPack(s: Save, r: () => number = Math.random): { id: string; kept: boolean }[] { const pick = (k: Rarity): Def => { const all = POOL.filter((d) => d.rare === k), lack = all.filter((d) => (s.own[d.id] ?? 0) < COPIES), from = lack.length && r() < 0.6 ? lack : all; return from[Math.floor(r() * from.length)]; }, q = r(), slots: Rarity[] = ['c', 'c', 'c', 'u', q < 0.09 ? 'l' : q < 0.5 ? 'r' : 'u']; return slots.map((k) => { const d = pick(k); return { id: d.id, kept: give(s, d.id) }; }); }
export function craft(s: Save, id: string): string { const c = CRAFT[CARDS[id].rare]; if ((s.own[id] ?? 0) >= COPIES) return 'You have all you can use'; if (s.shards < c) return `Needs ${c} shards`; s.shards -= c; s.own[id] = (s.own[id] ?? 0) + 1; return ''; }
