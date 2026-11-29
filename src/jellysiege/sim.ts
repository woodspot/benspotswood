// Jelly Siege simulation: no DOM, a fixed time step, so it can be tested and run headless.
import {
  canHurt, DIFF, H, JELLY, MAPS, PATH_W, priceOf, rbe, statsFor, TOWER, W, WIN_ROUND, canTier, breaksIron,
  type Difficulty, type DmgType, type JellyId, type MapDef, type Mode, type Pt, type Stats, type Target, type TowerId,
} from './data';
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
export interface Coin { id: number; x: number; y: number; value: number; age: number }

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
  | { e: 'coin'; x: number; y: number; value: number }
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
}

export function newGame(map: MapDef, diff: Difficulty, mode: Mode = 'standard'): State {
  return {
    map, paths: map.paths.map(makePath), diff, mode, cash: DIFF[diff].cash, lives: mode === 'sudden' ? 1 : DIFF[diff].lives,
    round: 1, inRound: false, t: 0, roundT: 0, queue: [], qi: 0, spawned: 0, jellies: [], towers: [], shots: [], shells: [],
    piles: [], coins: [], events: [], nextId: 1, won: false, lost: false, pops: 0,
  };
}

// ── Building ───────────────────────────────────────────────────

export const towerCost = (s: State, id: TowerId) => priceOf(TOWER[id].cost, s.diff);
export function upgradeCost(s: State, t: Tower, path: 0 | 1): number | null {
  if (canTier(t.lv, path) !== 'ok') return null;
  return priceOf(TOWER[t.kind].paths[path][t.lv[path]].cost, s.diff);
}
export const sellValue = (t: Tower) => Math.floor(t.spent * 0.7);
export const allowed = (s: State, id: TowerId) => !(s.mode === 'nomoney' && TOWER[id].role === 'money');

/** Why a tower can't go here, or null if it can. */
export function placeProblem(s: State, id: TowerId, x: number, y: number): 'edge' | 'path' | 'tower' | 'mode' | null {
  if (!allowed(s, id)) return 'mode';
  const r = TOWER[id].r;
  if (x < r || y < r || x > W - r || y > H - r) return 'edge';
  if (s.paths.some((p) => distToPath(p, x, y) < PATH_W / 2 + r - 2)) return 'path';
  if (s.towers.some((t) => Math.hypot(t.x - x, t.y - y) < TOWER[t.kind].r + r)) return 'tower';
  return null;
}

function makeTower(s: State, kind: TowerId, x: number, y: number, lv: [number, number] = [0, 0]): Tower {
  const stats = statsFor(kind, lv);
  return {
    id: s.nextId++, kind, x, y, lv, target: 'first', cd: 0, angle: -Math.PI / 2, spent: 0, pops: 0, earned: 0, stats, eff: stats, drops: [], spots: [],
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
  t.stats = statsFor(t.kind, t.lv);
  refresh(s);
  return true;
}

export function sell(s: State, t: Tower): void {
  s.cash += sellValue(t);
  s.towers = s.towers.filter((x) => x !== t);
  s.piles = s.piles.filter((p) => p.from !== t);
  refresh(s);
}

/** Work out what every tower gets from the helpers around it. */
export function refresh(s: State): void {
  for (const t of s.towers) {
    const b = { rate: 0, range: 0, pierce: 0, dmg: 0, iron: false };
    for (const o of s.towers) {
      if (o === t || Math.hypot(o.x - t.x, o.y - t.y) > o.stats.range) continue;
      const os = o.stats;
      b.rate = Math.max(b.rate, os.buffRate);
      b.range = Math.max(b.range, os.buffRange);
      b.pierce = Math.max(b.pierce, os.buffPierce);
      b.dmg = Math.max(b.dmg, os.buffDmg);
      b.iron ||= os.buffIron;
    }
    const e: Stats = { ...t.stats };
    if (TOWER[t.kind].role === 'attack') {
      if (e.range < 2000) e.range *= 1 + b.range;
      if (e.rate) e.rate /= 1 + b.rate;
      e.pierce += b.pierce;
      if (e.dmg > 0) e.dmg += b.dmg;
      if (b.iron && !breaksIron(e)) e.type = e.type === 'cold' ? 'cold' : 'heavy';
      if (b.iron && e.type === 'cold') e.bossSlow ||= false;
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
  if (s.inRound || s.lost) return false;
  s.inRound = true;
  s.roundT = 0;
  let q = roundSpawns(s.round);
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
  for (const t of s.towers) {
    const st = t.eff;
    const got = st.income + (st.interest ? Math.min(st.interestCap, Math.floor(before * st.interest)) : 0);
    t.earned += got;
    bonus += got;
  }
  s.cash += bonus;
  s.events.push({ e: 'roundEnd', round: s.round, bonus });
  if (s.round === WIN_ROUND && !s.won) {
    s.won = true;
    s.events.push({ e: 'win' });
  }
  s.round++;
  s.shots = [];
}

// ── Coins ──────────────────────────────────────────────────────

function dropCoin(s: State, t: Tower, _at: number): void {
  const st = t.eff;
  const value = st.coinValue * (Math.random() < st.lucky ? 5 : 1);
  t.earned += value;
  if (st.magnet) {
    s.cash += value;
    s.events.push({ e: 'coin', x: t.x, y: t.y - 20, value });
    return;
  }
  const a = Math.random() * Math.PI * 2;
  const r = 30 + Math.random() * 25;
  const x = Math.max(15, Math.min(W - 15, t.x + Math.cos(a) * r));
  const y = Math.max(15, Math.min(H - 15, t.y + Math.sin(a) * r));
  s.coins.push({ id: s.nextId++, x, y, value, age: 0 });
}

/** Pick up a coin bag near (x, y). Returns its value, or 0. */
export function collect(s: State, x: number, y: number, reach = 28): number {
  const c = s.coins.find((c) => Math.hypot(c.x - x, c.y - y) <= reach);
  if (!c) return 0;
  s.coins = s.coins.filter((o) => o !== c);
  s.cash += c.value;
  s.events.push({ e: 'coin', x: c.x, y: c.y, value: c.value });
  return c.value;
}

// ── Hurting jellies ────────────────────────────────────────────

function spawnJelly(s: State, kind: JellyId, p: number, d: number, from?: Jelly): Jelly {
  const q = pointAt(s.paths[p], d);
  const j: Jelly = {
    id: s.nextId++, kind, hp: JELLY[kind].hp, p, d, x: q.x, y: q.y, slow: from?.slow ?? 0, slowUntil: from?.slowUntil ?? 0,
    burnUntil: 0, burnNext: 0, burnDmg: 0, brittleUntil: from?.brittleUntil ?? 0, dead: false,
  };
  s.jellies.push(j);
  return j;
}

/** Hit a jelly. Leftover damage carries on into the jelly underneath. Returns layers popped. */
export function hurt(s: State, j: Jelly, amount: number, type: DmgType, bossMul = 1, hit?: Set<number>): number {
  if (j.dead || amount <= 0) return 0;
  const def = JELLY[j.kind];
  if (!canHurt(j.kind, type)) {
    s.events.push({ e: 'clang', x: j.x, y: j.y });
    return 0;
  }
  if (j.brittleUntil > s.t) amount += 1;
  j.hp -= def.big ? amount * bossMul : amount;
  if (j.hp > 0) return 0;
  const over = def.big ? 0 : -j.hp;
  j.dead = true;
  s.cash += def.reward;
  s.pops++;
  for (const t of s.towers)
    if (t.eff.bounty && Math.hypot(t.x - j.x, t.y - j.y) <= t.eff.range) {
      s.cash += t.eff.bounty;
      t.earned += t.eff.bounty;
    }
  s.events.push({ e: 'pop', x: j.x, y: j.y, color: def.color, big: !!def.big });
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
  const amount = big ? slow / 2 : slow;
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
  if (st.burnDmg) {
    j.burnDmg = Math.max(j.burnUntil > s.t ? j.burnDmg : 0, st.burnDmg);
    j.burnUntil = s.t + st.burnTime;
    if (j.burnNext < s.t) j.burnNext = s.t + 0.5;
  }
  t.pops += hurt(s, j, dmg, type, st.bossMul, hit);
}

// ── Towers at work ─────────────────────────────────────────────

function inRange(s: State, x: number, y: number, range: number): Jelly[] {
  return s.jellies.filter((j) => !j.dead && Math.hypot(j.x - x, j.y - y) <= range + JELLY[j.kind].r);
}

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
const speedOf = (s: State, j: Jelly) => JELLY[j.kind].speed * (s.mode === 'speedy' ? 1.3 : 1) * effSlow(s, j);
function lead(s: State, j: Jelly, time: number) {
  return pointAt(s.paths[j.p], j.d + speedOf(s, j) * time);
}

function fire(s: State, t: Tower): boolean {
  const st = t.eff;
  if (t.kind === 'snail') return dropPile(s, t);
  const near = inRange(s, t.x, t.y, st.range);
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
        const j = near[Math.floor(Math.random() * near.length)];
        const a = Math.atan2(j.y - t.y, j.x - t.x) + (Math.random() - 0.5) * 1.6;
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
        t.pops += hurt(s, j, st.dmg, st.type);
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
      const list = near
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
        const j = b === 0 ? pickTarget(pool, t.target, t.x, t.y) : pool[Math.floor(Math.random() * pool.length)];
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
            if (o.dead || hit.has(o.id)) continue;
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
  const spot = t.spots[Math.floor(Math.random() * t.spots.length)];
  const q = pointAt(s.paths[spot.p], spot.d);
  s.piles.push({ x: q.x + (Math.random() - 0.5) * 16, y: q.y + (Math.random() - 0.5) * 16, pierce: st.pierce, life: st.pileLife, hit: new Set(), from: t });
  return true;
}

function blast(s: State, t: Tower, x: number, y: number, r: number, maxHits: number, dmg = t.eff.dmg): void {
  const st = t.eff;
  const hit = new Set<number>();
  const list = s.jellies
    .filter((j) => !j.dead && Math.hypot(j.x - x, j.y - y) <= r + JELLY[j.kind].r)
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

export function step(s: State, dt = DT): void {
  if (s.lost) return;
  s.t += dt;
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
    j.d += speedOf(s, j) * dt;
    const path = s.paths[j.p];
    if (j.d >= path.len) {
      j.dead = true;
      const cost = Math.ceil(rbe(j.kind) - (JELLY[j.kind].hp - j.hp));
      s.lives -= cost;
      s.events.push({ e: 'leak', lives: cost });
      continue;
    }
    const q = pointAt(path, j.d);
    j.x = q.x;
    j.y = q.y;
  }

  // Towers shoot.
  for (const t of s.towers) {
    if (!t.eff.rate) continue;
    t.cd -= dt;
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
      if (j.dead || sh.hit.has(j.id)) continue;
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
      if (j.dead || p.hit.has(j.id)) continue;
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
      if (j.dead || sh.hit.has(j.id)) continue;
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
  towers: { kind: TowerId; x: number; y: number; lv: [number, number]; target: Target; spent: number; pops: number; earned?: number }[];
}

export function save(s: State): Saved {
  return {
    map: s.map.id, mapDef: s.map, diff: s.diff, mode: s.mode, cash: s.cash, lives: s.lives, round: s.round, won: s.won,
    towers: s.towers.map((t) => ({ kind: t.kind, x: t.x, y: t.y, lv: [...t.lv] as [number, number], target: t.target, spent: t.spent, pops: t.pops, earned: t.earned })),
  };
}

export function load(d: Saved, map?: MapDef): State {
  const m = map ?? MAPS.find((x) => x.id === d.map) ?? d.mapDef!;
  const s = newGame(m, d.diff, d.mode ?? 'standard');
  Object.assign(s, { cash: d.cash, lives: d.lives, round: d.round, won: d.won });
  for (const t of d.towers) {
    if (!TOWER[t.kind]) continue;
    const lv: [number, number] = [Math.min(4, t.lv[0]), Math.min(4, t.lv[1])];
    const tw = makeTower(s, t.kind, t.x, t.y, lv);
    Object.assign(tw, { target: t.target, spent: t.spent, pops: t.pops, earned: t.earned ?? 0 });
    s.towers.push(tw);
  }
  refresh(s);
  return s;
}
