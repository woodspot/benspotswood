// Jelly Siege simulation: no DOM, a fixed time step, so it can be tested and run headless.
import {
  canHurt, DIFF, H, JELLY, MAPS, PATH_W, rbe, statsFor, TOWER, TOWERS, W, WIN_ROUND, canTier, breaksIron,
  type Difficulty, type DmgType, type JellyId, type MapDef, type Mode, type Pt, type Stats, type Target, type TowerId,
} from './data';
import {
  CARD_EVERY, COMBO_GAP, COMBOS, JAM_MAX, jamChance, makeOffer, MAX_STARS, newRun, OWL_WATCH, perkChoices, PERKS, SPELLS, SPOON_R, STAR_AT,
  TOFFEE_R, weatherFor, type Card, type PerkId, type Run, type SpellId, type WeatherId, type WeatherPick,
} from './extras';
import { roundSpawns, type Spawn } from './rounds';

export const DT = 1 / 60;

// ── Paths ──────────────────────────────────────────────────────

export interface Path {
  pts: Pt[];
  cum: number[];
  len: number;
}

export function makePath(pts: Pt[]): Path {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, cum, len: cum[cum.length - 1] };
}

export function pointAt(p: Path, d: number): { x: number; y: number } {
  if (d <= 0) return { x: p.pts[0][0], y: p.pts[0][1] };
  let i = 1;
  while (i < p.cum.length - 1 && p.cum[i] < d) i++;
  const [ax, ay] = p.pts[i - 1];
  const [bx, by] = p.pts[i];
  const seg = p.cum[i] - p.cum[i - 1] || 1;
  const f = Math.min(1, (d - p.cum[i - 1]) / seg);
  return { x: ax + (bx - ax) * f, y: ay + (by - ay) * f };
}

export function distToPath(p: Path, x: number, y: number): number {
  let best = Infinity;
  for (let i = 1; i < p.pts.length; i++) {
    const [ax, ay] = p.pts[i - 1];
    const [bx, by] = p.pts[i];
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy || 1;
    const f = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
    best = Math.min(best, Math.hypot(x - (ax + dx * f), y - (ay + dy * f)));
  }
  return best;
}

// ── State ──────────────────────────────────────────────────────

export interface Jelly {
  id: number;
  kind: JellyId;
  hp: number;
  p: number; // which path
  d: number;
  x: number;
  y: number;
  slow: number;
  slowUntil: number;
  burnUntil: number;
  burnNext: number;
  burnDmg: number;
  brittleUntil: number;
  dead: boolean;
  shield: boolean; // a Mirror's first hit bounces off
  touch: number; // how long it has been squashed against one just like it
  next: number; // a boss's next trick: when (the King), or how many dives so far (the Wobbler)
  underUntil: number; // a Big Wobbler under the path
  froze: boolean; // the Jelly King has used its freeze
}

export interface Tower {
  id: number;
  kind: TowerId;
  x: number;
  y: number;
  lv: [number, number];
  target: Target;
  cd: number;
  angle: number;
  spent: number;
  pops: number;
  earned: number;
  stats: Stats; // its own
  eff: Stats; // with help from towers nearby
  drops: number[]; // when this round's coin bags come up
  spots: { p: number; d: number }[]; // bits of path in reach (for thorn piles)
  stunUntil: number; // gummed up or frozen
  stars: number;
  perks: PerkId[];
  combos: string[];
}

export interface Shot {
  kind: 'dart' | 'spike' | 'bee' | 'rang';
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  half: number; // boomerangs turn back after this long
  back: boolean;
  target: number;
  dmg: number;
  pierce: number;
  type: DmgType;
  hit: Set<number>;
  from: Tower;
}

export interface Shell { x0: number; y0: number; tx: number; ty: number; t: number; T: number; from: Tower }
export interface Pile { x: number; y: number; pierce: number; life: number; hit: Set<number>; from: Tower }
export interface Coin { id: number; x: number; y: number; value: number; age: number; jam?: boolean }
export interface Puddle { x: number; y: number; r: number; until: number }
export interface Goo { p: number; d: number; x: number; y: number; until: number; color: string }
export interface Link { a: Tower; b: Tower; combo: string }

/** Things the screen and speakers care about. */
export type GameEvent =
  | { e: 'pop'; x: number; y: number; color: string; big: boolean }
  | { e: 'clang'; x: number; y: number }
  | { e: 'boom'; x: number; y: number; r: number }
  | { e: 'zap'; pts: Pt[] }
  | { e: 'snipe'; x0: number; y0: number; x1: number; y1: number }
  | { e: 'frost'; x: number; y: number; r: number }
  | { e: 'flame'; x: number; y: number; a: number; r: number; cone: number }
  | { e: 'shoot'; tower: TowerId }
  | { e: 'coin'; x: number; y: number; value: number; jam?: boolean }
  | { e: 'reflect'; x: number; y: number }
  | { e: 'gum'; x: number; y: number }
  | { e: 'merge'; x: number; y: number; kind: JellyId }
  | { e: 'dive'; x: number; y: number }
  | { e: 'guards'; x: number; y: number }
  | { e: 'kingFreeze'; x: number; y: number; tower: TowerId }
  | { e: 'combo'; id: string; x: number; y: number }
  | { e: 'star'; tower: Tower }
  | { e: 'weather'; weather: WeatherId }
  | { e: 'spell'; spell: SpellId; x: number; y: number }
  | { e: 'cards' }
  | { e: 'leak'; lives: number }
  | { e: 'roundEnd'; round: number; bonus: number }
  | { e: 'win' }
  | { e: 'lose' };

export interface State {
  map: MapDef;
  paths: Path[];
  diff: Difficulty;
  mode: Mode;
  cash: number;
  lives: number;
  round: number; // the round being played, or the next one to play
  inRound: boolean;
  t: number;
  roundT: number;
  queue: Spawn[];
  qi: number;
  spawned: number;
  jellies: Jelly[];
  towers: Tower[];
  shots: Shot[];
  shells: Shell[];
  piles: Pile[];
  coins: Coin[];
  events: GameEvent[];
  nextId: number;
  won: boolean;
  lost: boolean;
  pops: number;
  seed: number; // 0: the usual rounds
  weatherPick: WeatherPick;
  weather: WeatherId;
  jam: number;
  spellCd: Record<SpellId, number>; // when each spell is ready
  rushUntil: number;
  puddles: Puddle[];
  goo: Goo[];
  links: Link[];
  found: string[]; // combos made this game
  run: Run | null;
  daily: string | null;
  tick: number;
  rng: number; // the game's own dice, so a game can be replayed
}

export interface GameOpts { weather?: WeatherPick; seed?: number; daily?: string | null }

export const ATTACK_IDS = TOWERS.filter((t) => t.role === 'attack').map((t) => t.id);
export const ALL_IDS = TOWERS.map((t) => t.id);

export function newGame(map: MapDef, diff: Difficulty, mode: Mode = 'standard', opts: GameOpts = {}): State {
  const seed = opts.seed ?? 0;
  const weatherPick = opts.weather ?? 'clear';
  return {
    map, paths: map.paths.map(makePath), diff, mode, cash: DIFF[diff].cash, lives: mode === 'sudden' ? 1 : DIFF[diff].lives,
    round: 1, inRound: false, t: 0, roundT: 0, queue: [], qi: 0, spawned: 0, jellies: [], towers: [], shots: [], shells: [],
    piles: [], coins: [], events: [], nextId: 1, won: false, lost: false, pops: 0,
    seed, weatherPick, weather: weatherFor(weatherPick, 1, seed), jam: mode === 'run' ? 2 : 1, spellCd: { rush: 0, spoon: 0, toffee: 0 }, rushUntil: 0,
    puddles: [], goo: [], links: [], found: [], run: mode === 'run' ? newRun(seed, ALL_IDS, ATTACK_IDS) : null, daily: opts.daily ?? null, tick: 0,
    rng: (seed * 2654435761 + 12345) >>> 0,
  };
}

/** A dice roll from 0 to 1, from the game's own seed (mulberry32). */
function rand(s: State): number {
  s.rng = (s.rng + 0x6d2b79f5) >>> 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const has = (s: State, r: string) => !!s.run && ((s.run.relics as string[]).includes(r) || (s.run.curses as string[]).includes(r));

// ── Building ───────────────────────────────────────────────────

/** What something costs in this game: difficulty, plus any Jam Run coupons or inflation. */
export function price(s: State, base: number): number {
  const mul = DIFF[s.diff].costMul * (has(s, 'coupon') ? 0.9 : 1) * (has(s, 'inflation') ? 1.15 : 1);
  return Math.round((base * mul) / 5) * 5;
}
export const towerCost = (s: State, id: TowerId) => price(s, TOWER[id].cost);
export function upgradeCost(s: State, t: Tower, path: 0 | 1): number | null {
  if (canTier(t.lv, path) !== 'ok') return null;
  return price(s, TOWER[t.kind].paths[path][t.lv[path]].cost);
}
export const sellValue = (t: Tower) => (t.perks.includes('thrifty') ? t.spent : Math.floor(t.spent * 0.7));
export const allowed = (s: State, id: TowerId) => !(s.mode === 'nomoney' && TOWER[id].role === 'money') && (!s.run || s.run.pool.includes(id));

/** Why a tower can't go here, or null if it can. */
export function placeProblem(s: State, id: TowerId, x: number, y: number): 'edge' | 'path' | 'tower' | 'mode' | null {
  if (!allowed(s, id)) return 'mode';
  const r = TOWER[id].r;
  if (x < r || y < r || x > W - r || y > H - r) return 'edge';
  if (s.paths.some((p) => distToPath(p, x, y) < PATH_W / 2 + r - 2)) return 'path';
  if (s.towers.some((t) => Math.hypot(t.x - x, t.y - y) < TOWER[t.kind].r + r)) return 'tower';
  return null;
}

/** A tower's own numbers: its upgrades, then its perks. */
export function ownStats(kind: TowerId, lv: readonly [number, number], perks: PerkId[]): Stats {
  const st = statsFor(kind, lv);
  for (const p of perks) PERKS[p].apply(st);
  return st;
}

function makeTower(s: State, kind: TowerId, x: number, y: number, lv: [number, number] = [0, 0], perks: PerkId[] = []): Tower {
  const stats = ownStats(kind, lv, perks);
  return {
    id: s.nextId++, kind, x, y, lv, target: 'first', cd: 0, angle: -Math.PI / 2, spent: 0, pops: 0, earned: 0, stats, eff: stats, drops: [], spots: [],
    stunUntil: 0, stars: 0, perks: [...perks], combos: [],
  };
}

export function place(s: State, id: TowerId, x: number, y: number): Tower | null {
  const cost = towerCost(s, id);
  if (s.cash < cost || placeProblem(s, id, x, y) || s.lost) return null;
  s.cash -= cost;
  const t = makeTower(s, id, x, y);
  t.spent = cost;
  s.towers.push(t);
  refresh(s);
  if (s.inRound) planDrops(s, t);
  return t;
}

export function upgrade(s: State, t: Tower, path: 0 | 1): boolean {
  const cost = upgradeCost(s, t, path);
  if (cost === null || s.cash < cost) return false;
  s.cash -= cost;
  t.spent += cost;
  t.lv[path]++;
  t.stats = ownStats(t.kind, t.lv, t.perks);
  refresh(s);
  return true;
}

// ── Stars and perks ────────────────────────────────────────────

const starRole = (t: Tower) => (TOWER[t.kind].role === 'money' ? 'money' : TOWER[t.kind].role === 'attack' ? 'attack' : null);
function checkStar(s: State, t: Tower): void {
  const role = starRole(t);
  if (!role || t.stars >= MAX_STARS) return;
  const v = role === 'money' ? t.earned : t.pops;
  if (v >= STAR_AT[role][t.stars]) {
    t.stars++;
    s.events.push({ e: 'star', tower: t });
  }
}
/** The perks this tower can pick from now (empty if it has none to pick). */
export function perkOffer(t: Tower): PerkId[] {
  if (t.stars <= t.perks.length) return [];
  return perkChoices(TOWER[t.kind].role, t.id, t.perks.length, t.perks, t.stats);
}
export function choosePerk(s: State, t: Tower, p: PerkId): boolean {
  if (!perkOffer(t).includes(p)) return false;
  t.perks.push(p);
  t.stats = ownStats(t.kind, t.lv, t.perks);
  refresh(s);
  return true;
}
function earn(s: State, t: Tower, v: number): void {
  t.earned += v;
  checkStar(s, t);
}

export function sell(s: State, t: Tower): void {
  s.cash += sellValue(t);
  s.towers = s.towers.filter((x) => x !== t);
  s.piles = s.piles.filter((p) => p.from !== t);
  refresh(s);
}

const touching = (s: State, a: Tower, b: Tower) =>
  Math.hypot(a.x - b.x, a.y - b.y) <= TOWER[a.kind].r + TOWER[b.kind].r + COMBO_GAP * (has(s, 'matchmaker') ? 2 : 1);

/** Work out what every tower gets from the helpers, combos, relics and weather around it. */
export function refresh(s: State): void {
  // Combos first: who is next to whom.
  s.links = [];
  for (const t of s.towers) t.combos = [];
  for (let i = 0; i < s.towers.length; i++)
    for (let k = i + 1; k < s.towers.length; k++) {
      const a = s.towers[i];
      const b = s.towers[k];
      for (const c of COMBOS) {
        if (!((c.a === a.kind && c.b === b.kind) || (c.a === b.kind && c.b === a.kind))) continue;
        if (!touching(s, a, b)) continue;
        s.links.push({ a, b, combo: c.id });
        if (!a.combos.includes(c.id)) a.combos.push(c.id);
        if (!b.combos.includes(c.id)) b.combos.push(c.id);
        if (!s.found.includes(c.id)) {
          s.found.push(c.id);
          s.events.push({ e: 'combo', id: c.id, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        }
      }
    }
  const owls = s.towers.filter((t) => t.kind === 'owl');
  for (const t of s.towers) {
    const b = { rate: 0, range: 0, pierce: 0, dmg: 0, iron: false, ghost: false };
    for (const o of s.towers) {
      if (o === t || Math.hypot(o.x - t.x, o.y - t.y) > o.stats.range) continue;
      const os = o.stats;
      b.rate = Math.max(b.rate, os.buffRate);
      b.range = Math.max(b.range, os.buffRange);
      b.pierce = Math.max(b.pierce, os.buffPierce);
      b.dmg = Math.max(b.dmg, os.buffDmg);
      b.iron ||= os.buffIron;
      b.ghost ||= os.buffGhost;
    }
    const e: Stats = { ...t.stats };
    const role = TOWER[t.kind].role;
    if (role === 'attack') {
      if (e.range < 2000) e.range *= 1 + b.range;
      if (e.rate) e.rate /= 1 + b.rate;
      e.pierce += b.pierce;
      if (e.dmg > 0) e.dmg += b.dmg;
      if (b.iron && !breaksIron(e) && e.type !== 'cold') e.type = 'heavy';
      e.seeGhost ||= b.ghost;
      if (has(s, 'whetstone')) e.pierce += 1;
      if (has(s, 'steeltips') && e.type === 'sharp') e.type = 'heavy';
      if (has(s, 'fog') && e.range < 2000) e.range *= 0.9;
      if (s.weather === 'night' && t.kind !== 'owl' && e.range < 2000 && !owls.some((o) => Math.hypot(o.x - t.x, o.y - t.y) <= OWL_WATCH)) e.range *= 0.7;
    }
    if (e.rate) {
      if (has(s, 'coffee')) e.rate /= 1.1;
      if (s.weather === 'snow') e.rate *= 1.15;
    }
    for (const id of t.combos) COMBOS.find((c) => c.id === id)!.apply(t.kind, e);
    if (role === 'money' && has(s, 'purse')) {
      e.income = Math.round(e.income * 1.25);
      e.coinValue = Math.round(e.coinValue * 1.25);
      e.interestCap = Math.round(e.interestCap * 1.25);
    }
    t.eff = e;
    // Where a snail can drop thorns.
    t.spots = [];
    if (t.kind === 'snail')
      s.paths.forEach((p, pi) => {
        for (let d = 10; d < p.len; d += 12) {
          const q = pointAt(p, d);
          if (q.x > 0 && q.y > 0 && q.x < W && q.y < H && Math.hypot(q.x - t.x, q.y - t.y) <= e.range) t.spots.push({ p: pi, d });
        }
      });
  }
}

// ── Rounds ─────────────────────────────────────────────────────

export function startRound(s: State): boolean {
  if (s.inRound || s.lost || s.run?.offer) return false;
  s.inRound = true;
  s.roundT = 0;
  const w = weatherFor(s.weatherPick, s.round, s.seed);
  if (w !== s.weather) {
    s.weather = w;
    s.events.push({ e: 'weather', weather: w });
    refresh(s);
  }
  let q = roundSpawns(s.round, s.seed);
  if (s.mode === 'double') q = q.flatMap((x) => [x, { t: x.t + 0.12, kind: x.kind }]);
  s.queue = q;
  s.qi = 0;
  for (const t of s.towers) planDrops(s, t);
  return true;
}

function planDrops(s: State, t: Tower): void {
  const n = t.eff.coins;
  t.drops = Array.from({ length: n }, (_, i) => s.roundT + 1 + (i * 16) / Math.max(1, n));
}

function endRound(s: State): void {
  s.inRound = false;
  // Coin bags not dug up yet arrive now.
  for (const t of s.towers) while (t.drops.length) dropCoin(s, t, t.drops.shift()!);
  const before = s.cash;
  let bonus = s.mode === 'nomoney' ? 150 + s.round * 2 : 100 + s.round;
  if (has(s, 'stingy')) bonus = Math.floor(bonus / 2);
  if (has(s, 'rainyday')) bonus += Math.min(150, Math.floor(before * 0.05));
  for (const t of s.towers) {
    const st = t.eff;
    const got = st.income + (st.interest ? Math.min(st.interestCap, Math.floor(before * st.interest)) : 0);
    if (got) earn(s, t, got);
    bonus += got;
  }
  s.cash += bonus;
  s.jam = Math.min(JAM_MAX, s.jam + 1);
  s.puddles = [];
  s.goo = [];
  s.events.push({ e: 'roundEnd', round: s.round, bonus });
  if (s.run && s.round % CARD_EVERY === 0) {
    s.run.offer = makeOffer(s.run, s.seed, s.round, ALL_IDS);
    s.events.push({ e: 'cards' });
  }
  if (s.round === WIN_ROUND && !s.won) {
    s.won = true;
    s.events.push({ e: 'win' });
  }
  s.round++;
  s.shots = [];
}

// ── Jam Run cards ──────────────────────────────────────────────

export function chooseCard(s: State, i: number): Card | null {
  const run = s.run;
  const c = run?.offer?.[i];
  if (!run || !c) return null;
  if (c.kind === 'tower') run.pool.push(c.id);
  else if (c.kind === 'relic') {
    run.relics.push(c.id);
    if (c.id === 'spare') s.lives += 50;
    if (c.id === 'sugarcube') s.jam = Math.min(JAM_MAX, s.jam + 2);
  } else {
    run.curses.push(c.id);
    s.cash += c.pay;
  }
  run.offer = null;
  refresh(s);
  return c;
}

// ── Spells ─────────────────────────────────────────────────────

export const spellReady = (s: State, id: SpellId) => s.spellCd[id] <= s.t;
export const spellWait = (s: State, id: SpellId) => Math.max(0, s.spellCd[id] - s.t);
export function canCast(s: State, id: SpellId): boolean {
  return s.inRound && !s.lost && s.jam >= SPELLS[id].cost && spellReady(s, id);
}
export function cast(s: State, id: SpellId, x = W / 2, y = H / 2): boolean {
  if (!canCast(s, id)) return false;
  s.jam -= SPELLS[id].cost;
  s.spellCd[id] = s.t + SPELLS[id].cd * (has(s, 'sugarcube') ? 0.5 : 1);
  if (id === 'rush') s.rushUntil = s.t + 6;
  else if (id === 'spoon') {
    const list = s.jellies.filter((j) => !j.dead && j.underUntil <= s.t && Math.hypot(j.x - x, j.y - y) <= SPOON_R + JELLY[j.kind].r);
    for (const j of list) hurt(s, j, JELLY[j.kind].big ? 80 : 8, 'heavy');
  } else s.puddles.push({ x, y, r: TOFFEE_R, until: s.t + 8 });
  s.events.push({ e: 'spell', spell: id, x, y });
  return true;
}

// ── Coins ──────────────────────────────────────────────────────

function dropCoin(s: State, t: Tower, _at: number): void {
  const st = t.eff;
  const value = st.coinValue * (rand(s) < st.lucky ? 5 : 1);
  earn(s, t, value);
  if (st.magnet) {
    s.cash += value;
    s.events.push({ e: 'coin', x: t.x, y: t.y - 20, value });
    return;
  }
  const a = rand(s) * Math.PI * 2;
  const r = 30 + rand(s) * 25;
  const x = Math.max(15, Math.min(W - 15, t.x + Math.cos(a) * r));
  const y = Math.max(15, Math.min(H - 15, t.y + Math.sin(a) * r));
  s.coins.push({ id: s.nextId++, x, y, value, age: 0 });
}

/** Pick up a coin bag near (x, y). Returns its value, or 0. */
export function collect(s: State, x: number, y: number, reach = 28): number {
  const c = s.coins.find((c) => Math.hypot(c.x - x, c.y - y) <= reach);
  if (!c) return 0;
  s.coins = s.coins.filter((o) => o !== c);
  if (c.jam) s.jam = Math.min(JAM_MAX, s.jam + c.value);
  else s.cash += c.value;
  s.events.push({ e: 'coin', x: c.x, y: c.y, value: c.value, jam: c.jam });
  return c.value;
}

function dropJam(s: State, x: number, y: number): void {
  if (s.coins.filter((c) => c.jam).length >= 6) return;
  s.coins.push({ id: s.nextId++, x: Math.max(15, Math.min(W - 15, x)), y: Math.max(15, Math.min(H - 15, y - 10)), value: 1, age: 0, jam: true });
}

// ── Hurting jellies ────────────────────────────────────────────

function spawnJelly(s: State, kind: JellyId, p: number, d: number, from?: Jelly): Jelly {
  const q = pointAt(s.paths[p], d);
  const j: Jelly = {
    id: s.nextId++, kind, hp: JELLY[kind].hp, p, d, x: q.x, y: q.y, slow: from?.slow ?? 0, slowUntil: from?.slowUntil ?? 0,
    burnUntil: 0, burnNext: 0, burnDmg: 0, brittleUntil: from?.brittleUntil ?? 0, dead: false,
    shield: !!JELLY[kind].shield, touch: 0, next: kind === 'king' ? s.t + 6 : 0, underUntil: 0, froze: false,
  };
  s.jellies.push(j);
  return j;
}

/** Hit a jelly. Leftover damage carries on into the jelly underneath. Returns layers popped. */
export function hurt(s: State, j: Jelly, amount: number, type: DmgType, bossMul = 1, hit?: Set<number>): number {
  if (j.dead || amount <= 0 || j.underUntil > s.t) return 0;
  const def = JELLY[j.kind];
  if (!canHurt(j.kind, type)) {
    s.events.push({ e: 'clang', x: j.x, y: j.y });
    return 0;
  }
  if (j.shield) {
    j.shield = false;
    s.events.push({ e: 'reflect', x: j.x, y: j.y });
    return 0;
  }
  if (type === 'fire') {
    if (s.weather === 'rain') amount /= 2;
    else if (s.weather === 'heat') amount += 1;
  }
  if (j.brittleUntil > s.t) amount += 1;
  j.hp -= def.big ? amount * bossMul : amount;
  if (j.hp > 0) return 0;
  const over = def.big ? 0 : -j.hp;
  j.dead = true;
  s.cash += def.reward;
  s.pops++;
  if (has(s, 'pennies') && s.pops % 4 === 0) s.cash++;
  for (const t of s.towers)
    if (t.eff.bounty && Math.hypot(t.x - j.x, t.y - j.y) <= t.eff.range) {
      s.cash += t.eff.bounty;
      earn(s, t, t.eff.bounty);
    }
  s.events.push({ e: 'pop', x: j.x, y: j.y, color: def.color, big: !!def.big });
  // Jam jars, and a splash of goo that speeds up whoever slides over it.
  const jamOdds = jamChance(s.round) * (has(s, 'jamjar') ? 2 : 1);
  if (def.big) for (let i = 0; i < 3; i++) dropJam(s, j.x + (i - 1) * 24, j.y);
  else {
    if (rand(s) < jamOdds) dropJam(s, j.x, j.y);
    if (rand(s) < 0.08 && s.goo.length < 30) s.goo.push({ p: j.p, d: j.d, x: j.x, y: j.y, until: s.t + 2.5, color: def.color });
  }
  if (def.sticky) {
    let near: Tower | undefined;
    let nd = 130;
    for (const t of s.towers) {
      const dd = Math.hypot(t.x - j.x, t.y - j.y);
      if (TOWER[t.kind].role === 'attack' && dd < nd) {
        nd = dd;
        near = t;
      }
    }
    if (near) {
      near.stunUntil = Math.max(near.stunUntil, s.t + 1.5);
      s.events.push({ e: 'gum', x: near.x, y: near.y });
    }
  }
  let popped = 1;
  def.children.forEach((c, i) => {
    const kid = spawnJelly(s, c, j.p, Math.max(0, j.d - i * 9), j);
    hit?.add(kid.id);
    if (i === 0 && over > 0) popped += hurt(s, kid, over, type, bossMul, hit);
  });
  return popped;
}

function chill(s: State, j: Jelly, slow: number, time: number, full = false): void {
  const big = JELLY[j.kind].big && !full;
  const amount = (big ? slow / 2 : slow) * (s.weather === 'heat' ? 0.5 : 1);
  j.slow = Math.max(j.slowUntil > s.t ? j.slow : 0, amount);
  j.slowUntil = Math.max(j.slowUntil, s.t + time);
}

/** A tower's hit: damage plus whatever else its upgrades add (burning, honey, slime). */
function strike(s: State, t: Tower, j: Jelly, dmg: number, type: DmgType, hit?: Set<number>): void {
  const st = t.eff;
  if (!canHurt(j.kind, type)) {
    hurt(s, j, dmg, type);
    return;
  }
  if (st.hitSlow) chill(s, j, st.hitSlow, 1.2);
  if (type === 'fire' && has(s, 'hotice')) chill(s, j, 0.25, 1);
  if (st.burnDmg) {
    j.burnDmg = Math.max(j.burnUntil > s.t ? j.burnDmg : 0, st.burnDmg);
    j.burnUntil = s.t + st.burnTime * (s.weather === 'rain' ? 0.5 : 1);
    if (j.burnNext < s.t) j.burnNext = s.t + 0.5;
  }
  const n = hurt(s, j, dmg, type, st.bossMul, hit);
  if (n) {
    t.pops += n;
    checkStar(s, t);
  }
}

// ── Towers at work ─────────────────────────────────────────────

function inRange(s: State, x: number, y: number, range: number): Jelly[] {
  return s.jellies.filter((j) => !j.dead && j.underUntil <= s.t && Math.hypot(j.x - x, j.y - y) <= range + JELLY[j.kind].r);
}
/** Can this tower aim at this jelly? Ghosts need sharp eyes. */
export const sees = (t: Tower, j: Jelly) => !JELLY[j.kind].ghost || t.kind === 'owl' || t.kind === 'orb' || t.eff.seeGhost;

export function pickTarget(list: Jelly[], how: Target, x: number, y: number): Jelly | undefined {
  let best: Jelly | undefined;
  let score = -Infinity;
  for (const j of list) {
    const v = how === 'first' ? j.d : how === 'last' ? -j.d : how === 'strong' ? rbe(j.kind) * 1e5 + j.d : -Math.hypot(j.x - x, j.y - y);
    if (v > score) {
      score = v;
      best = j;
    }
  }
  return best;
}

const effSlow = (s: State, j: Jelly) => 1 - (j.slowUntil > s.t ? j.slow : 0);
export function speedOf(s: State, j: Jelly): number {
  const def = JELLY[j.kind];
  let v = def.speed * (s.mode === 'speedy' ? 1.3 : 1) * effSlow(s, j);
  if (has(s, 'sugarhigh')) v *= 1.1;
  if (s.weather === 'snow') v *= 0.85;
  for (const g of s.goo)
    if (g.p === j.p && Math.abs(g.d - j.d) < 14) {
      v *= 1.2;
      break;
    }
  for (const p of s.puddles)
    if (Math.hypot(p.x - j.x, p.y - j.y) <= p.r) {
      v *= def.big ? 0.5 : 0.25;
      break;
    }
  return v;
}
function lead(s: State, j: Jelly, time: number) {
  return pointAt(s.paths[j.p], j.d + speedOf(s, j) * time);
}

function fire(s: State, t: Tower): boolean {
  const st = t.eff;
  if (t.kind === 'snail') return dropPile(s, t);
  const all = inRange(s, t.x, t.y, st.range);
  // Spikes and frost go everywhere; the rest have to aim, and can't aim at what they can't see.
  const near = t.kind === 'cactus' || t.kind === 'frost' ? all : all.filter((j) => sees(t, j));
  if (!near.length) return false;
  switch (t.kind) {
    case 'frog':
    case 'roo': {
      const j = pickTarget(near, t.target, t.x, t.y)!;
      const speed = st.speed;
      const p = lead(s, j, Math.hypot(j.x - t.x, j.y - t.y) / speed);
      t.angle = Math.atan2(p.y - t.y, p.x - t.x);
      const kind = t.kind === 'frog' ? 'dart' : 'rang';
      const life = t.kind === 'frog' ? (st.range * 1.4) / speed : (st.range * 2.2) / speed;
      for (let i = 0; i < st.count; i++) shoot(s, t, kind, t.angle + (i - (st.count - 1) / 2) * st.spread, life);
      break;
    }
    case 'bee':
      for (let i = 0; i < st.count; i++) {
        const j = near[Math.floor(rand(s) * near.length)];
        const a = Math.atan2(j.y - t.y, j.x - t.x) + (rand(s) - 0.5) * 1.6;
        const sh = shoot(s, t, 'bee', a, 3);
        sh.target = j.id;
      }
      break;
    case 'cactus':
      for (let i = 0; i < st.count; i++) shoot(s, t, 'spike', t.angle + (i / st.count) * Math.PI * 2, st.range / st.speed);
      t.angle += 0.2;
      break;
    case 'frost': {
      for (const j of near) {
        if (!canHurt(j.kind, 'cold') && st.type === 'cold') continue;
        chill(s, j, st.slow, st.slowTime, st.bossSlow);
        if (st.brittle) j.brittleUntil = s.t + st.slowTime;
        const n = hurt(s, j, st.dmg, st.type);
        if (n) {
          t.pops += n;
          checkStar(s, t);
        }
      }
      s.events.push({ e: 'frost', x: t.x, y: t.y, r: st.range });
      break;
    }
    case 'crab': {
      const j = pickTarget(near, t.target, t.x, t.y)!;
      const T = 0.55;
      const p = lead(s, j, T);
      t.angle = Math.atan2(p.y - t.y, p.x - t.x);
      s.shells.push({ x0: t.x, y0: t.y, tx: p.x, ty: p.y, t: 0, T, from: t });
      break;
    }
    case 'dragon': {
      const j = pickTarget(near, t.target, t.x, t.y)!;
      t.angle = Math.atan2(j.y - t.y, j.x - t.x);
      const list = all
        .filter((o) => {
          let da = Math.atan2(o.y - t.y, o.x - t.x) - t.angle;
          da = Math.atan2(Math.sin(da), Math.cos(da));
          return Math.abs(da) <= st.cone || Math.hypot(o.x - t.x, o.y - t.y) < 24;
        })
        .sort((a, b) => Math.hypot(a.x - t.x, a.y - t.y) - Math.hypot(b.x - t.x, b.y - t.y))
        .slice(0, st.pierce);
      const hit = new Set<number>(list.map((o) => o.id));
      for (const o of list) strike(s, t, o, st.dmg, st.type, hit);
      s.events.push({ e: 'flame', x: t.x, y: t.y, a: t.angle, r: st.range, cone: st.cone });
      break;
    }
    case 'orb':
      for (let b = 0; b < st.count; b++) {
        const pool = near.filter((j) => !j.dead);
        const j = b === 0 ? pickTarget(pool, t.target, t.x, t.y) : pool[Math.floor(rand(s) * pool.length)];
        if (!j) break;
        t.angle = Math.atan2(j.y - t.y, j.x - t.x);
        const hit = new Set<number>();
        const pts: Pt[] = [[t.x, t.y]];
        let cur: Jelly | undefined = j;
        for (let k = 0; cur && k <= st.chain; k++) {
          pts.push([cur.x, cur.y]);
          hit.add(cur.id);
          const { x, y } = cur;
          strike(s, t, cur, st.dmg, st.type, hit);
          let next: Jelly | undefined;
          let nd = st.jump;
          for (const o of s.jellies) {
            if (o.dead || hit.has(o.id) || o.underUntil > s.t) continue;
            const dd = Math.hypot(o.x - x, o.y - y);
            if (dd < nd) {
              nd = dd;
              next = o;
            }
          }
          cur = next;
        }
        s.events.push({ e: 'zap', pts });
      }
      break;
    case 'owl': {
      const j = pickTarget(near, t.target, t.x, t.y)!;
      t.angle = Math.atan2(j.y - t.y, j.x - t.x);
      const { x, y } = j;
      s.events.push({ e: 'snipe', x0: t.x, y0: t.y, x1: x, y1: y });
      strike(s, t, j, st.dmg, st.type, new Set([j.id]));
      if (st.shrapnel) blast(s, t, x, y, st.shrapnel, 8, Math.max(1, Math.round(st.dmg / 4)));
      break;
    }
    default:
      return false;
  }
  s.events.push({ e: 'shoot', tower: t.kind });
  return true;
}

function shoot(s: State, t: Tower, kind: Shot['kind'], a: number, life: number): Shot {
  const st = t.eff;
  const sh: Shot = {
    kind, x: t.x + Math.cos(a) * 14, y: t.y + Math.sin(a) * 14, vx: Math.cos(a) * st.speed, vy: Math.sin(a) * st.speed,
    life, half: life / 2, back: false, target: 0, dmg: st.dmg, pierce: st.pierce, type: st.type, hit: new Set(), from: t,
  };
  s.shots.push(sh);
  return sh;
}

function dropPile(s: State, t: Tower): boolean {
  const st = t.eff;
  if (!t.spots.length || s.piles.filter((p) => p.from === t).length >= st.piles) return false;
  // Mostly where jellies are about to be: near the front of the bit of path it can reach.
  const spot = t.spots[Math.floor(rand(s) * t.spots.length)];
  const q = pointAt(s.paths[spot.p], spot.d);
  s.piles.push({ x: q.x + (rand(s) - 0.5) * 16, y: q.y + (rand(s) - 0.5) * 16, pierce: st.pierce, life: st.pileLife, hit: new Set(), from: t });
  return true;
}

function blast(s: State, t: Tower, x: number, y: number, r: number, maxHits: number, dmg = t.eff.dmg): void {
  const st = t.eff;
  const hit = new Set<number>();
  const list = s.jellies
    .filter((j) => !j.dead && j.underUntil <= s.t && Math.hypot(j.x - x, j.y - y) <= r + JELLY[j.kind].r)
    .sort((a, b) => b.d - a.d)
    .slice(0, maxHits);
  for (const j of list) {
    if (hit.has(j.id)) continue;
    hit.add(j.id);
    strike(s, t, j, dmg, st.type === 'sharp' ? 'blast' : st.type, hit);
  }
  s.events.push({ e: 'boom', x, y, r });
}

// ── One step ───────────────────────────────────────────────────

const MERGE_INTO: Partial<Record<JellyId, JellyId>> = { lime: 'orange', orange: 'aqua', aqua: 'violet', violet: 'rose' };
/** Jellies of the same kind squashed together for long enough become one bigger jelly. */
function merges(s: State, dt: number): void {
  const groups = new Map<string, Jelly[]>();
  for (const j of s.jellies) {
    if (j.dead || !MERGE_INTO[j.kind]) {
      j.touch = 0;
      continue;
    }
    const k = j.p + j.kind;
    let g = groups.get(k);
    if (!g) groups.set(k, (g = []));
    g.push(j);
  }
  for (const g of groups.values()) {
    g.sort((a, b) => a.d - b.d);
    const touched = new Set<Jelly>();
    for (let i = 0; i + 1 < g.length; i++) {
      const a = g[i];
      const b = g[i + 1];
      if (b.d - a.d >= 4 || a.dead || b.dead) continue;
      touched.add(a);
      touched.add(b);
      a.touch += dt;
      b.touch += dt;
      if (a.touch >= 1.5 && b.touch >= 1.5) {
        a.dead = true;
        b.kind = MERGE_INTO[b.kind]!;
        b.hp = JELLY[b.kind].hp;
        b.touch = 0;
        s.events.push({ e: 'merge', x: b.x, y: b.y, kind: b.kind });
        i++;
      }
    }
    for (const j of g) if (!touched.has(j)) j.touch = 0;
  }
}

export function step(s: State, dt = DT): void {
  if (s.lost) return;
  s.t += dt;
  s.tick++;
  if (s.inRound) {
    s.roundT += dt;
    while (s.qi < s.queue.length && s.queue[s.qi].t <= s.roundT) spawnJelly(s, s.queue[s.qi++].kind, s.spawned++ % s.paths.length, 0);
    for (const t of s.towers) while (t.drops.length && t.drops[0] <= s.roundT) dropCoin(s, t, t.drops.shift()!);
  }

  // Coin bags pick themselves up after a while.
  for (const c of s.coins) c.age += dt;
  for (const c of s.coins.filter((c) => c.age > 7)) collect(s, c.x, c.y, 1);

  // Jellies move (and burn).
  for (const j of s.jellies) {
    if (j.dead) continue;
    if (j.burnUntil > s.t && s.t >= j.burnNext) {
      j.burnNext = s.t + 0.5;
      hurt(s, j, j.burnDmg, 'fire');
      if (j.dead) continue;
    }
    if (j.kind === 'boss') {
      // Ducks under the path when it gets hurt: at 2/3 and 1/3 health.
      if (j.next < 2 && j.hp <= JELLY.boss.hp * (2 - j.next) / 3) {
        j.next++;
        j.underUntil = s.t + 1;
        s.events.push({ e: 'dive', x: j.x, y: j.y });
      }
    } else if (j.kind === 'king') {
      if (s.t >= j.next) {
        j.next = s.t + 7;
        for (const back of [30, 48]) spawnJelly(s, 'twin', j.p, Math.max(0, j.d - back));
        s.events.push({ e: 'guards', x: j.x, y: j.y });
      }
      if (!j.froze && j.hp < JELLY.king.hp / 2) {
        j.froze = true;
        const best = s.towers.filter((t) => TOWER[t.kind].role === 'attack').sort((a, b) => b.spent - a.spent)[0];
        if (best) {
          best.stunUntil = s.t + 6;
          s.events.push({ e: 'kingFreeze', x: best.x, y: best.y, tower: best.kind });
        }
      }
    }
    j.d += speedOf(s, j) * dt;
    const path = s.paths[j.p];
    if (j.d >= path.len) {
      j.dead = true;
      let cost = Math.ceil(rbe(j.kind) - (JELLY[j.kind].hp - j.hp));
      if (has(s, 'leaky')) cost = Math.ceil(cost * 1.5);
      s.lives -= cost;
      s.events.push({ e: 'leak', lives: cost });
      continue;
    }
    const q = pointAt(path, j.d);
    j.x = q.x;
    j.y = q.y;
  }

  if (s.tick % 4 === 0) merges(s, dt * 4);
  if (s.goo.length) s.goo = s.goo.filter((g) => g.until > s.t);
  if (s.puddles.length) s.puddles = s.puddles.filter((p) => p.until > s.t);

  // Towers shoot.
  const rush = s.rushUntil > s.t ? 2 : 1;
  for (const t of s.towers) {
    if (!t.eff.rate || t.stunUntil > s.t) continue;
    t.cd -= dt * rush;
    if (t.cd <= 0) t.cd = fire(s, t) ? t.eff.rate : 0;
  }

  // Darts, spikes, bees and boomerangs fly.
  for (const sh of s.shots) {
    if (sh.kind === 'bee') steerBee(s, sh, dt);
    if (sh.kind === 'rang') {
      if (!sh.back && sh.life <= sh.half) {
        sh.back = true;
        sh.hit.clear();
      }
      if (sh.back) {
        const sp = sh.from.eff.speed;
        const a = Math.atan2(sh.from.y - sh.y, sh.from.x - sh.x);
        sh.vx += (Math.cos(a) * sp - sh.vx) * Math.min(1, dt * 6);
        sh.vy += (Math.sin(a) * sp - sh.vy) * Math.min(1, dt * 6);
        if (Math.hypot(sh.from.x - sh.x, sh.from.y - sh.y) < 14) sh.life = 0;
      }
    }
    sh.x += sh.vx * dt;
    sh.y += sh.vy * dt;
    sh.life -= dt;
    for (const j of s.jellies) {
      if (sh.pierce <= 0) break;
      if (j.dead || sh.hit.has(j.id) || j.underUntil > s.t) continue;
      const r = JELLY[j.kind].r + 5;
      if (Math.abs(j.x - sh.x) > r || Math.abs(j.y - sh.y) > r || Math.hypot(j.x - sh.x, j.y - sh.y) > r) continue;
      sh.hit.add(j.id);
      strike(s, sh.from, j, sh.dmg, sh.type, sh.hit);
      sh.pierce--;
    }
  }
  s.shots = s.shots.filter((sh) => sh.life > 0 && sh.pierce > 0);

  // Thorn piles.
  for (const p of s.piles) {
    p.life -= dt;
    for (const j of s.jellies) {
      if (p.pierce <= 0) break;
      if (j.dead || p.hit.has(j.id) || j.underUntil > s.t) continue;
      if (Math.hypot(j.x - p.x, j.y - p.y) > JELLY[j.kind].r + 10) continue;
      p.hit.add(j.id);
      strike(s, p.from, j, p.from.eff.dmg, p.from.eff.type, p.hit);
      p.pierce--;
    }
  }
  s.piles = s.piles.filter((p) => p.life > 0 && p.pierce > 0);

  // Bombs land.
  for (const b of s.shells) {
    b.t += dt;
    if (b.t < b.T) continue;
    const st = b.from.eff;
    blast(s, b.from, b.tx, b.ty, st.splash, st.pierce);
    for (let i = 0; i < st.cluster; i++) {
      const a = (i / st.cluster) * Math.PI * 2;
      blast(s, b.from, b.tx + Math.cos(a) * 42, b.ty + Math.sin(a) * 42, st.splash * 0.6, Math.ceil(st.pierce / 2));
    }
  }
  s.shells = s.shells.filter((b) => b.t < b.T);

  s.jellies = s.jellies.filter((j) => !j.dead);

  if (s.lives <= 0) {
    s.lives = 0;
    s.lost = true;
    s.inRound = false;
    s.events.push({ e: 'lose' });
    return;
  }
  if (s.inRound && s.qi >= s.queue.length && !s.jellies.length) endRound(s);
}

function steerBee(s: State, sh: Shot, dt: number): void {
  let target = s.jellies.find((j) => j.id === sh.target && !j.dead);
  if (!target) {
    let best = 320;
    for (const j of s.jellies) {
      if (j.dead || sh.hit.has(j.id) || !sees(sh.from, j) || j.underUntil > s.t) continue;
      const d = Math.hypot(j.x - sh.x, j.y - sh.y);
      if (d < best) {
        best = d;
        target = j;
      }
    }
    sh.target = target?.id ?? 0;
  }
  if (!target) return;
  const sp = sh.from.eff.speed;
  const a = Math.atan2(target.y - sh.y, target.x - sh.x);
  const k = Math.min(1, dt * 7);
  sh.vx += (Math.cos(a) * sp - sh.vx) * k;
  sh.vy += (Math.sin(a) * sp - sh.vy) * k;
  const v = Math.hypot(sh.vx, sh.vy) || 1;
  sh.vx = (sh.vx / v) * sp;
  sh.vy = (sh.vy / v) * sp;
}

// ── Saving between rounds ──────────────────────────────────────

export interface Saved {
  map: string;
  mapDef?: MapDef;
  diff: Difficulty;
  mode?: Mode;
  cash: number;
  lives: number;
  round: number;
  won: boolean;
  seed?: number;
  weather?: WeatherPick;
  jam?: number;
  run?: Run | null;
  daily?: string | null;
  found?: string[];
  towers: { kind: TowerId; x: number; y: number; lv: [number, number]; target: Target; spent: number; pops: number; earned?: number; stars?: number; perks?: PerkId[] }[];
}

export function save(s: State): Saved {
  return {
    map: s.map.id, mapDef: s.map, diff: s.diff, mode: s.mode, cash: s.cash, lives: s.lives, round: s.round, won: s.won,
    seed: s.seed, weather: s.weatherPick, jam: s.jam, run: s.run ? (JSON.parse(JSON.stringify(s.run)) as Run) : null, daily: s.daily, found: [...s.found],
    towers: s.towers.map((t) => ({
      kind: t.kind, x: t.x, y: t.y, lv: [...t.lv] as [number, number], target: t.target, spent: t.spent, pops: t.pops, earned: t.earned, stars: t.stars, perks: [...t.perks],
    })),
  };
}

export function load(d: Saved, map?: MapDef): State {
  const m = map ?? MAPS.find((x) => x.id === d.map) ?? d.mapDef!;
  const s = newGame(m, d.diff, d.mode ?? 'standard', { seed: d.seed ?? 0, weather: d.weather ?? 'clear', daily: d.daily ?? null });
  Object.assign(s, { cash: d.cash, lives: d.lives, round: d.round, won: d.won, jam: d.jam ?? 1, found: [...(d.found ?? [])] });
  if (d.run) s.run = JSON.parse(JSON.stringify(d.run)) as Run;
  s.weather = weatherFor(s.weatherPick, s.round, s.seed);
  for (const t of d.towers) {
    if (!TOWER[t.kind]) continue;
    const lv: [number, number] = [Math.min(4, t.lv[0]), Math.min(4, t.lv[1])];
    const perks = (t.perks ?? []).filter((p) => PERKS[p]);
    const tw = makeTower(s, t.kind, t.x, t.y, lv, perks);
    Object.assign(tw, { target: t.target, spent: t.spent, pops: t.pops, earned: t.earned ?? 0, stars: Math.max(t.stars ?? 0, perks.length) });
    s.towers.push(tw);
  }
  refresh(s);
  s.events.length = 0;
  return s;
}
