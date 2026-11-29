// Jelly Siege simulation: no DOM, a fixed time step, so it can be tested and run headless.
import {
  canHurt, DIFF, H, JELLY, PATH_W, priceOf, rbe, statsFor, TOWER, W, WIN_ROUND,
  type Difficulty, type DmgType, type JellyId, type MapDef, type Stats, type Target, type TowerId,
} from './data';
import { roundSpawns, type Spawn } from './rounds';

export const DT = 1 / 60;

// ── The path ───────────────────────────────────────────────────

export interface Path {
  pts: [number, number][];
  cum: number[];
  len: number;
}

export function makePath(pts: [number, number][]): Path {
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
  d: number;
  x: number;
  y: number;
  slow: number;
  slowUntil: number;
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
  stats: Stats;
}

export interface Shot {
  kind: 'dart' | 'spike';
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  dmg: number;
  pierce: number;
  type: DmgType;
  bossMul: number;
  hit: Set<number>;
  from: Tower;
}

export interface Shell {
  x0: number;
  y0: number;
  tx: number;
  ty: number;
  t: number;
  T: number;
  from: Tower;
}

/** Things the screen and speakers care about. */
export type GameEvent =
  | { e: 'pop'; x: number; y: number; color: string; big: boolean }
  | { e: 'clang'; x: number; y: number }
  | { e: 'boom'; x: number; y: number; r: number }
  | { e: 'zap'; pts: [number, number][] }
  | { e: 'snipe'; x0: number; y0: number; x1: number; y1: number }
  | { e: 'frost'; x: number; y: number; r: number }
  | { e: 'shoot'; tower: TowerId }
  | { e: 'leak'; lives: number }
  | { e: 'roundEnd'; round: number; bonus: number }
  | { e: 'win' }
  | { e: 'lose' };

export interface State {
  map: MapDef;
  path: Path;
  diff: Difficulty;
  cash: number;
  lives: number;
  round: number; // the round being played, or the next one to play
  inRound: boolean;
  t: number;
  roundT: number;
  queue: Spawn[];
  qi: number;
  jellies: Jelly[];
  towers: Tower[];
  shots: Shot[];
  shells: Shell[];
  events: GameEvent[];
  nextId: number;
  won: boolean;
  lost: boolean;
  pops: number;
}

export function newGame(map: MapDef, diff: Difficulty): State {
  return {
    map, path: makePath(map.pts), diff, cash: DIFF[diff].cash, lives: DIFF[diff].lives, round: 1, inRound: false,
    t: 0, roundT: 0, queue: [], qi: 0, jellies: [], towers: [], shots: [], shells: [], events: [], nextId: 1,
    won: false, lost: false, pops: 0,
  };
}

// ── Building ───────────────────────────────────────────────────

export const towerCost = (s: State, id: TowerId) => priceOf(TOWER[id].cost, s.diff);
export function upgradeCost(s: State, t: Tower, path: 0 | 1): number | null {
  const u = TOWER[t.kind].paths[path][t.lv[path]];
  return u ? priceOf(u.cost, s.diff) : null;
}
export const sellValue = (t: Tower) => Math.floor(t.spent * 0.7);

/** Why a tower can't go here, or null if it can. */
export function placeProblem(s: State, id: TowerId, x: number, y: number): 'edge' | 'path' | 'tower' | null {
  const r = TOWER[id].r;
  if (x < r || y < r || x > W - r || y > H - r) return 'edge';
  if (distToPath(s.path, x, y) < PATH_W / 2 + r - 2) return 'path';
  if (s.towers.some((t) => Math.hypot(t.x - x, t.y - y) < TOWER[t.kind].r + r)) return 'tower';
  return null;
}

export function place(s: State, id: TowerId, x: number, y: number): Tower | null {
  const cost = towerCost(s, id);
  if (s.cash < cost || placeProblem(s, id, x, y) || s.lost) return null;
  s.cash -= cost;
  const t: Tower = { id: s.nextId++, kind: id, x, y, lv: [0, 0], target: 'first', cd: 0, angle: -Math.PI / 2, spent: cost, pops: 0, stats: statsFor(id, [0, 0]) };
  s.towers.push(t);
  return t;
}

export function upgrade(s: State, t: Tower, path: 0 | 1): boolean {
  const cost = upgradeCost(s, t, path);
  if (cost === null || s.cash < cost) return false;
  s.cash -= cost;
  t.spent += cost;
  t.lv[path]++;
  t.stats = statsFor(t.kind, t.lv);
  return true;
}

export function sell(s: State, t: Tower): void {
  s.cash += sellValue(t);
  s.towers = s.towers.filter((x) => x !== t);
}

// ── Rounds ─────────────────────────────────────────────────────

export function startRound(s: State): boolean {
  if (s.inRound || s.lost) return false;
  s.inRound = true;
  s.roundT = 0;
  s.queue = roundSpawns(s.round);
  s.qi = 0;
  return true;
}

function endRound(s: State): void {
  s.inRound = false;
  const income = s.towers.reduce((a, t) => a + t.stats.income, 0);
  const bonus = 100 + s.round + income;
  s.cash += bonus;
  s.events.push({ e: 'roundEnd', round: s.round, bonus });
  if (s.round === WIN_ROUND && !s.won) {
    s.won = true;
    s.events.push({ e: 'win' });
  }
  s.round++;
  s.shots = [];
}

// ── Hurting jellies ────────────────────────────────────────────

function spawnJelly(s: State, kind: JellyId, d: number, slow = 0, slowUntil = 0): Jelly {
  const p = pointAt(s.path, d);
  const j: Jelly = { id: s.nextId++, kind, hp: JELLY[kind].hp, d, x: p.x, y: p.y, slow, slowUntil, dead: false };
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
  j.hp -= def.big ? amount * bossMul : amount;
  if (j.hp > 0) return 0;
  const over = def.big ? 0 : -j.hp;
  j.dead = true;
  s.cash += def.reward;
  s.pops++;
  s.events.push({ e: 'pop', x: j.x, y: j.y, color: def.color, big: !!def.big });
  let popped = 1;
  def.children.forEach((c, i) => {
    const kid = spawnJelly(s, c, Math.max(0, j.d - i * 9), j.slow, j.slowUntil);
    hit?.add(kid.id);
    if (i === 0 && over > 0) popped += hurt(s, kid, over, type, bossMul, hit);
  });
  return popped;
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

/** How much faster a tower shoots thanks to Sun Trees nearby. */
function boostAt(s: State, t: Tower): number {
  let b = 0;
  for (const o of s.towers) if (o.stats.boost > b && o !== t && Math.hypot(o.x - t.x, o.y - t.y) <= o.stats.range) b = o.stats.boost;
  return b;
}

function fire(s: State, t: Tower): boolean {
  const st = t.stats;
  const near = inRange(s, t.x, t.y, st.range);
  if (!near.length) return false;
  switch (t.kind) {
    case 'frog': {
      const j = pickTarget(near, t.target, t.x, t.y)!;
      // Aim a little ahead of where it's going.
      const lead = pointAt(s.path, j.d + JELLY[j.kind].speed * effSlow(s, j) * (Math.hypot(j.x - t.x, j.y - t.y) / st.speed));
      t.angle = Math.atan2(lead.y - t.y, lead.x - t.x);
      for (let i = 0; i < st.count; i++) shoot(s, t, 'dart', t.angle + (i - (st.count - 1) / 2) * st.spread, (st.range * 1.4) / st.speed);
      break;
    }
    case 'cactus':
      for (let i = 0; i < st.count; i++) shoot(s, t, 'spike', t.angle + (i / st.count) * Math.PI * 2, st.range / st.speed);
      t.angle += 0.2;
      break;
    case 'frost': {
      for (const j of near) {
        const big = JELLY[j.kind].big && !st.bossSlow;
        j.slow = Math.max(j.slow * Number(j.slowUntil > s.t), big ? st.slow / 2 : st.slow);
        j.slowUntil = s.t + st.slowTime;
        t.pops += hurt(s, j, st.dmg, st.type);
      }
      s.events.push({ e: 'frost', x: t.x, y: t.y, r: st.range });
      break;
    }
    case 'crab': {
      const j = pickTarget(near, t.target, t.x, t.y)!;
      const T = 0.55;
      const lead = pointAt(s.path, j.d + JELLY[j.kind].speed * effSlow(s, j) * T);
      t.angle = Math.atan2(lead.y - t.y, lead.x - t.x);
      s.shells.push({ x0: t.x, y0: t.y, tx: lead.x, ty: lead.y, t: 0, T, from: t });
      break;
    }
    case 'orb':
      for (let b = 0; b < st.count; b++) {
        const pool = b === 0 ? near : near.filter((j) => !j.dead);
        const j = b === 0 ? pickTarget(pool, t.target, t.x, t.y) : pool[Math.floor(pool.length / 2)];
        if (!j) break;
        t.angle = Math.atan2(j.y - t.y, j.x - t.x);
        const hit = new Set<number>();
        const pts: [number, number][] = [[t.x, t.y]];
        let cur: Jelly | undefined = j;
        for (let k = 0; cur && k <= st.chain; k++) {
          pts.push([cur.x, cur.y]);
          hit.add(cur.id);
          const { x, y } = cur;
          t.pops += hurt(s, cur, st.dmg, st.type, st.bossMul, hit);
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
      s.events.push({ e: 'snipe', x0: t.x, y0: t.y, x1: j.x, y1: j.y });
      t.pops += hurt(s, j, st.dmg, st.type, st.bossMul, new Set([j.id]));
      break;
    }
    case 'tree':
      return false;
  }
  s.events.push({ e: 'shoot', tower: t.kind });
  return true;
}

function shoot(s: State, t: Tower, kind: Shot['kind'], a: number, life: number): void {
  const st = t.stats;
  s.shots.push({
    kind, x: t.x + Math.cos(a) * 14, y: t.y + Math.sin(a) * 14, vx: Math.cos(a) * st.speed, vy: Math.sin(a) * st.speed,
    life, dmg: st.dmg, pierce: st.pierce, type: st.type, bossMul: st.bossMul, hit: new Set(), from: t,
  });
}

function blast(s: State, t: Tower, x: number, y: number, r: number, maxHits: number): void {
  const st = t.stats;
  const hit = new Set<number>();
  const list = s.jellies
    .filter((j) => !j.dead && Math.hypot(j.x - x, j.y - y) <= r + JELLY[j.kind].r)
    .sort((a, b) => b.d - a.d)
    .slice(0, maxHits);
  for (const j of list) {
    if (hit.has(j.id)) continue;
    hit.add(j.id);
    t.pops += hurt(s, j, st.dmg, st.type, st.bossMul, hit);
  }
  s.events.push({ e: 'boom', x, y, r });
}

const effSlow = (s: State, j: Jelly) => 1 - (j.slowUntil > s.t ? j.slow : 0);

// ── One step ───────────────────────────────────────────────────

export function step(s: State, dt = DT): void {
  if (s.lost) return;
  s.t += dt;
  if (s.inRound) {
    s.roundT += dt;
    while (s.qi < s.queue.length && s.queue[s.qi].t <= s.roundT) spawnJelly(s, s.queue[s.qi++].kind, 0);
  }

  // Jellies move.
  for (const j of s.jellies) {
    if (j.dead) continue;
    j.d += JELLY[j.kind].speed * effSlow(s, j) * dt;
    if (j.d >= s.path.len) {
      j.dead = true;
      const cost = rbe(j.kind) - (JELLY[j.kind].hp - j.hp);
      s.lives -= Math.ceil(cost);
      s.events.push({ e: 'leak', lives: Math.ceil(cost) });
      continue;
    }
    const p = pointAt(s.path, j.d);
    j.x = p.x;
    j.y = p.y;
  }

  // Towers shoot.
  for (const t of s.towers) {
    if (!t.stats.rate) continue;
    t.cd -= dt * (1 + boostAt(s, t));
    if (t.cd <= 0) t.cd = fire(s, t) ? t.stats.rate : 0;
  }

  // Darts and spikes fly.
  for (const sh of s.shots) {
    sh.x += sh.vx * dt;
    sh.y += sh.vy * dt;
    sh.life -= dt;
    for (const j of s.jellies) {
      if (sh.pierce <= 0) break;
      if (j.dead || sh.hit.has(j.id)) continue;
      const r = JELLY[j.kind].r + 5;
      if (Math.abs(j.x - sh.x) > r || Math.abs(j.y - sh.y) > r || Math.hypot(j.x - sh.x, j.y - sh.y) > r) continue;
      sh.hit.add(j.id);
      sh.from.pops += hurt(s, j, sh.dmg, sh.type, sh.bossMul, sh.hit);
      sh.pierce--;
    }
  }
  s.shots = s.shots.filter((sh) => sh.life > 0 && sh.pierce > 0);

  // Bombs land.
  for (const b of s.shells) {
    b.t += dt;
    if (b.t < b.T) continue;
    const st = b.from.stats;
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

// ── Saving between rounds ──────────────────────────────────────

export interface Saved {
  map: string;
  diff: Difficulty;
  cash: number;
  lives: number;
  round: number;
  won: boolean;
  towers: { kind: TowerId; x: number; y: number; lv: [number, number]; target: Target; spent: number; pops: number }[];
}

export function save(s: State): Saved {
  return {
    map: s.map.id, diff: s.diff, cash: s.cash, lives: s.lives, round: s.round, won: s.won,
    towers: s.towers.map((t) => ({ kind: t.kind, x: t.x, y: t.y, lv: [...t.lv] as [number, number], target: t.target, spent: t.spent, pops: t.pops })),
  };
}

export function load(d: Saved, map: MapDef): State {
  const s = newGame(map, d.diff);
  Object.assign(s, { cash: d.cash, lives: d.lives, round: d.round, won: d.won });
  for (const t of d.towers) {
    if (!TOWER[t.kind]) continue;
    s.towers.push({ id: s.nextId++, kind: t.kind, x: t.x, y: t.y, lv: t.lv, target: t.target, cd: 0, angle: -Math.PI / 2, spent: t.spent, pops: t.pops, stats: statsFor(t.kind, t.lv) });
  }
  return s;
}
