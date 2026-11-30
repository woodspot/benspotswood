// What comes down the path each round. The first ten are written by hand to teach the game; after
// that each round has a budget (in pops) that grows, spent on a few groups of jellies.
import { rbe, WIN_ROUND, type JellyId } from './data';

export interface Spawn {
  t: number; // seconds into the round
  kind: JellyId;
}

interface Group {
  kind: JellyId;
  count: number;
  gap: number;
  at: number;
}
const g = (kind: JellyId, count: number, gap: number, at = 0): Group => ({ kind, count, gap, at });

const EARLY: Group[][] = [
  [g('lime', 20, 0.9)],
  [g('lime', 35, 0.6)],
  [g('lime', 25, 0.6), g('orange', 6, 1, 8)],
  [g('orange', 18, 0.7), g('lime', 15, 0.4, 4)],
  [g('orange', 25, 0.5), g('aqua', 4, 1.2, 6)],
  [g('aqua', 14, 0.8), g('orange', 15, 0.4, 3)],
  [g('orange', 40, 0.3), g('aqua', 12, 0.6, 4)],
  [g('aqua', 25, 0.5), g('lime', 40, 0.15, 2)],
  [g('violet', 6, 1.2), g('aqua', 20, 0.5, 3)],
  [g('orange', 80, 0.18)],
];

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Pops' worth of jellies in round n (not counting bosses). */
export const budget = (n: number) => Math.round(40 + 3 * Math.pow(n, 1.72));

/** Which jellies can turn up in round n. */
export function unlocked(n: number): JellyId[] {
  const out: JellyId[] = ['lime', 'orange'];
  if (n >= 5) out.push('aqua');
  if (n >= 9) out.push('violet');
  if (n >= 13) out.push('rose');
  if (n >= 15) out.push('twin');
  if (n >= 17) out.push('iron');
  if (n >= 22) out.push('mirror');
  if (n >= 24) out.push('ghost');
  if (n >= 27) out.push('sticky');
  return out;
}

/** Bosses in round n: a Big Wobbler every 10 from 20 (more each time), the Jelly King at the end. */
export function bossesFor(n: number): JellyId[] {
  if (n === WIN_ROUND) return ['king'];
  if (n > WIN_ROUND && n % 10 === 0) return Array.from({ length: Math.floor(n / 20) }, () => 'king' as JellyId);
  if (n >= 20 && n % 10 === 0) return Array.from({ length: n / 10 - 1 }, () => 'boss' as JellyId);
  if (n >= 25 && n % 5 === 0) return ['boss'];
  return [];
}

function groupsFor(n: number, seed: number): Group[] {
  if (n <= EARLY.length) return EARLY[n - 1];
  const rng = mulberry32(n * 977 + 13 + seed * 7919);
  const bosses = bossesFor(n);
  const kinds = unlocked(n);
  // Boss rounds have fewer small jellies.
  let left = budget(n) * (bosses.length ? 0.45 : 1);
  const nGroups = 3 + Math.floor(n / 12);
  const out: Group[] = [];
  for (let i = 0; i < nGroups; i++) {
    // Mostly the newest few kinds, sometimes a big crowd of small ones.
    const pick = rng() < 0.25 ? kinds[Math.floor(rng() * kinds.length)] : kinds[Math.max(0, kinds.length - 1 - Math.floor(rng() * 3))];
    const share = i === nGroups - 1 ? left : left * (0.25 + rng() * 0.3);
    const count = Math.max(1, Math.floor(share / rbe(pick)));
    left -= count * rbe(pick);
    const dur = 8 + rng() * 10;
    out.push(g(pick, count, Math.min(1.4, Math.max(0.08, dur / count)), i * 4 + rng() * 3));
  }
  bosses.forEach((b, i) => out.push(g(b, 1, 1, 6 + i * 7)));
  return out;
}

/** What comes in round n. A seed (for daily games) shuffles rounds after the first ten. */
export function roundSpawns(n: number, seed = 0): Spawn[] {
  const out: Spawn[] = [];
  for (const gr of groupsFor(n, seed)) for (let i = 0; i < gr.count; i++) out.push({ t: gr.at + i * gr.gap, kind: gr.kind });
  return out.sort((a, b) => a.t - b.t);
}

export const roundRbe = (n: number) => roundSpawns(n).reduce((a, s) => a + rbe(s.kind), 0);

/** The first round a kind of jelly comes down the path (not counting ones inside others). */
export function firstRound(kind: JellyId): number | null {
  for (let n = 1; n <= WIN_ROUND; n++) if (roundSpawns(n).some((s) => s.kind === kind)) return n;
  return null;
}
