// What a player owns and has done: cards, coins, decks, the Nine and the Gauntlet. Kept in this browser.
import type { Act, P } from './engine';
import { CARDS, Def, Mark, PAIRS, POOL, Rarity } from './cards';
import { COPIES, Deck, build } from './decks';

export interface Bout { decks: [string[], string[]]; seed: number; acts: Act[]; kind: 'nine' | 'gauntlet' | 'chance'; n: number; name: string; mark: Mark; mine: Mark; skill: number; art: string; first?: P; hp?: number }
export interface Save { v: 1; own: Record<string, number>; coins: number; shards: number; packs: number; decks: Deck[]; cur: number; beaten: string[]; run: { wins: number; losses: number; deck: Deck; seed: number } | null; bout: Bout | null; won: number; lost: number; best: number; tips: string[]; quality: 'auto' | 'low' | 'medium' | 'high'; volume: number; music: number; fast: boolean }
const KEY = 'evermark.save';
export const fresh = (): Save => ({ v: 1, own: {}, coins: 0, shards: 0, packs: 0, decks: [], cur: 0, beaten: [], run: null, bout: null, won: 0, lost: 0, best: 0, tips: [], quality: 'auto', volume: 0.7, music: 0.4, fast: false });
export function load(): Save { try { const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Save | null; if (!s || s.v !== 1) return fresh(); const o = { ...fresh(), ...s }; for (const id in o.own) if (!CARDS[id]) delete o.own[id]; for (const d of [...o.decks, ...(o.run ? [o.run.deck] : [])]) for (const id in d.cards) if (!CARDS[id]) delete d.cards[id]; if (o.bout?.decks.flat().some((id) => !CARDS[id])) o.bout = null; return o; } catch { return fresh(); } }
export function store(s: Save): void { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* Private browsing: play on without saving. */ } }
export function dice(seed: number): () => number { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** The Nine: each is a legend, and yours once beaten. */
export interface Rival { id: string; marks: string; mark: Mark; skill: number; tier: number; seed: number; hp: number; line: string }
export const NINE: Rival[] = [
  { id: 'ser-aldric', marks: 'O', mark: 'O', skill: 0, tier: 0.1, seed: 9, hp: 15, line: 'Raise your guard, friend. Everyone starts somewhere.' },
  { id: 'vashka', marks: 'E', mark: 'E', skill: 0, tier: 0.3, seed: 11, hp: 16, line: 'You think too much. I will finish before you do.' },
  { id: 'rime-king', marks: 'T', mark: 'T', skill: 1, tier: 0.2, seed: 8, hp: 16, line: 'Hold still. Everything does, in the end.' },
  { id: 'veyra', marks: 'D', mark: 'D', skill: 1, tier: 0.3, seed: 21, hp: 17, line: 'You never see the first knife. That is the kind one.' },
  { id: 'khepra', marks: 'SO', mark: 'S', skill: 1, tier: 0.6, seed: 4, hp: 18, line: 'I watched the first dawn. I can wait for you.' },
  { id: 'eirun', marks: 'ET', mark: 'T', skill: 2, tier: 0.7, seed: 30, hp: 30, line: 'Speak a word against me and the sky will answer.' },
  { id: 'cinder-dragon', marks: 'ES', mark: 'E', skill: 2, tier: 0.8, seed: 17, hp: 28, line: 'Little lantern. Shall I blow you out?' },
  { id: 'ilyane', marks: 'SO', mark: 'O', skill: 2, tier: 0.9, seed: 42, hp: 32, line: 'I take no joy in this. I take no wounds, either.' },
  { id: 'morrow', marks: 'SD', mark: 'D', skill: 2, tier: 1, seed: 9, hp: 35, line: 'Every road you know ends at my door.' },
];
export const rivalDeck = (r: Rival): Deck => { const d = build(r.marks, dice(r.seed * 991), r.tier, CARDS[r.id].name); d.cards[r.id] = Math.max(d.cards[r.id] ?? 0, r.tier > 0.6 ? 2 : 1); return d; };
/** Gauntlet: seven fights, two losses allowed to come before the end. */
export const ROUNDS = 7, LIVES = 2, TOUGH = [15, 18, 19, 21, 24, 28, 32];
const FIRST = ['Bram', 'Odile', 'Tam', 'Ysolde', 'Corin', 'Maud', 'Hesper', 'Rook', 'Anselm', 'Wren', 'Ivo', 'Sabeth'], LAST = ['of the Low Road', 'Half-Hand', 'the Quiet', 'Brightcoat', 'the Ferryman', 'Twice-Drowned', 'of Nine Gates', 'the Younger', 'Saltbeard', 'Emberheart'];
export function challenger(seed: number, n: number, again = 0): { deck: Deck; name: string; mark: Mark; skill: number; art: string } { const r = dice(seed * 77 + n * 1013 + again * 5077), sets = [...'ESOTD', ...Object.keys(PAIRS)], marks = sets[Math.floor(r() * sets.length)], name = `${FIRST[Math.floor(r() * FIRST.length)]} ${LAST[Math.floor(r() * LAST.length)]}`, deck = build(marks, r, 0.05 + n * 0.15, name), top = Object.keys(deck.cards).filter((id) => CARDS[id].kind === 'unit').sort((a, b) => 'curl'.indexOf(CARDS[b].rare) - 'curl'.indexOf(CARDS[a].rare) || CARDS[b].cost - CARDS[a].cost)[0]; return { deck, name, mark: marks[Math.floor(r() * marks.length)] as Mark, skill: [0, 0, 1, 1, 2, 2, 2][Math.min(6, n)], art: top }; }
export const prize = (wins: number): { coins: number; packs: number } => ({ coins: 20 + wins * 25 + (wins >= ROUNDS ? 100 : 0), packs: wins >= ROUNDS ? 3 : wins >= 5 ? 2 : wins >= 2 ? 1 : 0 });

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
