// Nova Frontier: the game world. No drawing here, so it can run headless in tests.
import {
  BUILDINGS, BKind, Cost, DT, HERO_XP, LOST, MAX_SUPPLY, PLAYER, Res, TECHS, TEAM_COLORS, TEAM_NAMES, TILE, Tag, TechId,
  UNITS, UPGRADES, UnitKind, WILD, heroAtk, heroHp, heroLevelFor, mulberry32, stationName, techCost, techTime,
} from './data';
import { BUSH, GameMap, GRASS, Pt, TREE } from './map';
import { Rect, findPath, nearestFree } from './path';

export type Order =
  | { t: 'idle' }
  | { t: 'move'; x: number; y: number; amove: boolean }
  | { t: 'attack'; id: number; hold?: boolean; then?: Order }
  | { t: 'gather'; tx: number; ty: number }
  | { t: 'ret' }
  | { t: 'build'; id: number }
  | { t: 'hold' }
  | { t: 'patrol'; x0: number; y0: number; x1: number; y1: number; leg: number }
  | { t: 'explore'; tx: number; ty: number; roam?: boolean };

export interface Unit {
  id: number;
  team: number;
  kind: UnitKind;
  unit: true;
  x: number;
  y: number;
  px: number;
  py: number;
  hp: number;
  cd: number;
  order: Order;
  path: Pt[];
  goal: Rect | null;
  goalPt: Pt | null;
  needPath: boolean;
  repathAt: number;
  carry: number;
  carryRes: Res | null;
  gtx: number;
  gty: number;
  xp: number;
  level: number;
  home: Pt | null;
  face: number;
  /** Which way the ship points, in radians. */
  ang: number;
  flash: number;
  buff: number;
  abilityCd: number;
  scanAt: number;
  hitBy: number;
  stuck: number;
  checkAt: number;
  lastX: number;
  lastY: number;
  swing: number;
  /** Most hull it can have (grows with the flagship's level and some upgrades). */
  mhp: number;
  /** A fighter's Carrier. */
  parent: number;
  /** When a Carrier can launch its next fighter, or a Tender repair next. */
  launchAt: number;
  dead: boolean;
}

export interface QItem { kind: UnitKind | TechId | 'up'; tech: boolean; up?: boolean; t: number; total: number; cost: Cost }

export interface Bld {
  id: number;
  team: number;
  kind: BKind;
  unit: false;
  tx: number;
  ty: number;
  x: number;
  y: number;
  size: number;
  hp: number;
  done: boolean;
  progress: number;
  queue: QItem[];
  rally: Pt | null;
  cd: number;
  /** Which way a turret points. */
  ang: number;
  /** Station level (1 to 3), raised with upgrades. */
  level: number;
  flash: number;
  seen: boolean;
  dead: boolean;
}

export type Ent = Unit | Bld;

export interface Shot { x: number; y: number; target: number; dmg: number; team: number; from: number; base: number; bonus: Partial<Record<Tag, number>>; splash: number; speed: number; sx: number; sy: number }
export interface Fx { x: number; y: number; t: number; life: number; kind: 'puff' | 'hit' | 'ring' | 'text' | 'dust' | 'beam'; text?: string; color?: string; r?: number; x2?: number; y2?: number }
export interface Player { team: number; res: Cost; techs: TechId[]; ai: boolean; alive: boolean; gather: number; name: string; color: string }
export interface Ev { t: string; x?: number; y?: number; team?: number; text?: string; kind?: string; id?: number }
export interface Stats { gathered: Cost; trained: Partial<Record<UnitKind, number>>; built: Partial<Record<BKind, number>>; kills: number; lost: number; campsDown: number }

/** The computer clan's memory (the thinking lives in ai.ts). */
export interface Brain {
  team: number;
  diff: 'easy' | 'normal' | 'hard';
  next: number;
  attackAt: number;
  wave: number;
  attacking: boolean;
  target: number;
  builds: number;
  hold: boolean;
}

export interface MissionRun { id: string; flags: Record<string, number>; done: boolean[] }

export interface State {
  map: GameMap;
  occ: Int32Array;
  units: Unit[];
  blds: Bld[];
  shots: Shot[];
  fx: Fx[];
  players: Player[];
  byId: Map<number, Ent>;
  nextId: number;
  time: number;
  tick: number;
  vis: Uint8Array;
  revealAll: boolean;
  events: Ev[];
  rng: () => number;
  over: null | 'win' | 'lose';
  overText: string;
  stats: Stats;
  heroOk: boolean;
  heroXp: number[];
  mission: MissionRun | null;
  brains: Brain[];
  alertAt: number;
  pathsThisTick: number;
  hash: Map<number, Unit[]>;
  heroes: Unit[];
  mapDirty: boolean;
  /** Unexplored tiles an explorer couldn't reach, so nobody keeps trying. */
  noExplore: Set<number>;
  /** Set once the whole map has been charted and explorers have started roaming. */
  charted: boolean;
  /** Most crew a fleet can have (Infinity for no limit). */
  supplyCap: number;
  /** Which fleets have Repair Nanites (worked out each tick). */
  regen: boolean[];
}

const CELL = 64;
const MELEE_REACH = 6;
/** How close a gatherer or builder has to be to work. */
const REACH = 10;

export function newState(map: GameMap, teams: { team: number; ai: boolean }[], opts: { heroOk?: boolean; heroXp?: number; res?: Cost; seed?: number; cap?: number } = {}): State {
  const players: Player[] = [];
  for (let t = 0; t < 6; t++) {
    const p = teams.find((x) => x.team === t);
    players.push({
      team: t, res: { ...(opts.res ?? { food: 200, wood: 150 }) }, techs: [], ai: p?.ai ?? t !== PLAYER, alive: !!p,
      gather: 1, name: TEAM_NAMES[t], color: TEAM_COLORS[t],
    });
  }
  const heroXp = [0, 0, 0, 0, 0, 0];
  heroXp[PLAYER] = opts.heroXp ?? 0;
  return {
    map, occ: new Int32Array(map.w * map.h), units: [], blds: [], shots: [], fx: [], players, byId: new Map(), nextId: 1,
    time: 0, tick: 0, vis: new Uint8Array(map.w * map.h), revealAll: false, events: [], rng: mulberry32((opts.seed ?? map.seed) * 31 + 5),
    over: null, overText: '', stats: { gathered: { food: 0, wood: 0 }, trained: {}, built: {}, kills: 0, lost: 0, campsDown: 0 },
    heroOk: opts.heroOk ?? true, heroXp, mission: null, brains: [], alertAt: -99, pathsThisTick: 0, hash: new Map(), heroes: [], mapDirty: true, noExplore: new Set(), charted: false, supplyCap: opts.cap ?? MAX_SUPPLY, regen: [],
  };
}

// ---------- the grid ----------
export const tileOf = (p: number) => Math.floor(p / TILE);
export const center = (t: number) => t * TILE + TILE / 2;
export function free(s: State, x: number, y: number): boolean {
  const { w, h, t } = s.map;
  if (x < 0 || y < 0 || x >= w || y >= h) return false;
  const i = y * w + x;
  return t[i] === GRASS && s.occ[i] === 0;
}
const freeFn = (s: State) => (x: number, y: number) => free(s, x, y);
function blockedPx(s: State, x: number, y: number): boolean {
  return !free(s, Math.floor(x / TILE), Math.floor(y / TILE));
}
function blockedCircle(s: State, x: number, y: number, r: number): boolean {
  const k = r * 0.7;
  return blockedPx(s, x - k, y) || blockedPx(s, x + k, y) || blockedPx(s, x, y - k) || blockedPx(s, x, y + k);
}
export const isRes = (v: number) => v === TREE || v === BUSH;
export const resOf = (v: number): Res => (v === TREE ? 'wood' : 'food');

export function hostile(a: number, b: number): boolean {
  if (a === b || a === LOST || b === LOST) return false;
  const clan = (t: number) => t >= 1 && t <= 3;
  if (clan(a) && clan(b)) return false;
  return true;
}

// ---------- making things ----------
export function addUnit(s: State, team: number, kind: UnitKind, x: number, y: number): Unit {
  const tx = tileOf(x), ty = tileOf(y);
  const spot = free(s, tx, ty) ? null : nearestFree(freeFn(s), s.map.w, s.map.h, tx, ty, 10);
  if (spot) { x = center(spot.x); y = center(spot.y); }
  const level = kind === 'fox' ? heroLevelFor(s.heroXp[team] ?? 0) : 1;
  const u: Unit = {
    id: s.nextId++, team, kind, unit: true, x, y, px: x, py: y, hp: kind === 'fox' ? heroHp(level) : UNITS[kind].hp, cd: 0,
    order: { t: 'idle' }, path: [], goal: null, goalPt: null, needPath: false, repathAt: 0, carry: 0, carryRes: null, gtx: -1, gty: -1, mhp: 0, parent: 0, launchAt: 0,
    xp: kind === 'fox' ? s.heroXp[team] ?? 0 : 0, level, home: team === WILD ? { x, y } : null, face: 1, ang: team === PLAYER ? -Math.PI / 2 : Math.PI / 2, flash: 0, buff: 0, abilityCd: 0,
    scanAt: s.time + ((s.nextId * 7) % 13) / 30, hitBy: 0, stuck: 0, checkAt: 0, lastX: x, lastY: y, swing: 0, dead: false,
  };
  u.mhp = baseHp(s, u);
  u.hp = u.mhp;
  s.units.push(u);
  s.byId.set(u.id, u);
  return u;
}

export function addBld(s: State, team: number, kind: BKind, tx: number, ty: number, done = true): Bld {
  const d = BUILDINGS[kind];
  const b: Bld = {
    id: s.nextId++, team, kind, unit: false, tx, ty, x: (tx + d.size / 2) * TILE, y: (ty + d.size / 2) * TILE, size: d.size,
    hp: done ? d.hp : Math.max(1, d.hp * 0.1), done, progress: done ? d.time : 0, queue: [], rally: null, cd: 0, ang: -Math.PI / 2, level: 1, flash: 0, seen: false, dead: false,
  };
  for (let y = ty; y < ty + d.size; y++) for (let x = tx; x < tx + d.size; x++) {
    if (x >= 0 && y >= 0 && x < s.map.w && y < s.map.h) {
      s.occ[y * s.map.w + x] = b.id;
      s.map.t[y * s.map.w + x] = GRASS;
      s.map.amt[y * s.map.w + x] = 0;
    }
  }
  s.blds.push(b);
  s.byId.set(b.id, b);
  // Push out anyone standing where it went up.
  for (const u of s.units) {
    if (u.x > tx * TILE && u.x < (tx + d.size) * TILE && u.y > ty * TILE && u.y < (ty + d.size) * TILE) {
      const f = nearestFree(freeFn(s), s.map.w, s.map.h, tileOf(u.x), tileOf(u.y), 8);
      if (f) { u.x = u.px = center(f.x); u.y = u.py = center(f.y); u.needPath = !!u.goal; }
    }
  }
  s.mapDirty = true;
  return b;
}

/** A unit's body size. */
export const rad = (u: Unit) => UNITS[u.kind].r;

/** Hall and five gatherers, the standard start for a clan. */
export function placeStart(s: State, team: number, at: Pt, workers = 5): Bld {
  const hall = addBld(s, team, 'hall', at.x, at.y, true);
  for (let i = 0; i < workers; i++) {
    const a = (i / workers) * Math.PI * 2;
    addUnit(s, team, 'worker', hall.x + Math.cos(a) * 70, hall.y + Math.sin(a) * 70);
  }
  return hall;
}

// ---------- stats that change with upgrades ----------
/** How many levels of a research a fleet has. */
export function techLevel(s: State, team: number, t: TechId): number {
  let n = 0;
  for (const x of s.players[team].techs) if (x === t) n++;
  return n;
}
const has = (s: State, team: number, t: TechId) => techLevel(s, team, t) > 0;
const BEAM = new Set<UnitKind>(['spear', 'hare', 'ram', 'fox', 'fighter']);
const MISSILE = new Set<UnitKind>(['sling', 'bomber']);
const warship = (u: Unit) => u.kind !== 'worker' && u.team < WILD;

function baseHp(s: State, u: Unit): number {
  if (u.kind === 'fox') return heroHp(u.level);
  return UNITS[u.kind].hp + (u.kind === 'spear' && has(s, u.team, 'lance') ? 40 : 0);
}
export function maxHp(u: Unit): number { return u.mhp || UNITS[u.kind].hp; }
export function bMaxHp(b: Bld): number { return Math.round(BUILDINGS[b.kind].hp * (1 + 0.4 * (b.level - 1))); }
export function unitAtk(s: State, u: Unit): number {
  let a = u.kind === 'fox' ? heroAtk(u.level) : UNITS[u.kind].atk;
  if (u.team < WILD) {
    if (BEAM.has(u.kind)) a += 2 * techLevel(s, u.team, 'claws');
    if (MISSILE.has(u.kind)) a += 2 * techLevel(s, u.team, 'acorns');
  }
  if (u.kind !== 'fox' && s.heroes.some((h) => h.team === u.team && Math.hypot(h.x - u.x, h.y - u.y) < 180)) a *= 1.1;
  if (u.buff > s.time) a *= 1.3;
  return a;
}
export function unitRange(s: State, u: Unit): number {
  let r = UNITS[u.kind].range;
  if (u.team < WILD && MISSILE.has(u.kind)) r += 15 * techLevel(s, u.team, 'acorns');
  if (u.kind === 'spear' && has(s, u.team, 'lance')) r += 16;
  return r;
}
export function unitArmor(s: State, u: Unit): number {
  return UNITS[u.kind].armor + (warship(u) ? techLevel(s, u.team, 'hides') : 0);
}
export function unitSpeed(s: State, u: Unit): number {
  let v = UNITS[u.kind].speed;
  if (warship(u)) v *= 1 + 0.08 * techLevel(s, u.team, 'thrusters');
  if (u.kind === 'hare' && has(s, u.team, 'afterburn')) v *= 1.25;
  return v * (u.buff > s.time ? 1.15 : 1);
}
export const carryCap = (s: State, team: number) => 10 + 4 * techLevel(s, team, 'baskets');
export function bArmor(s: State, b: Bld): number {
  return BUILDINGS[b.kind].armor + 2 * (b.level - 1) + (b.team < WILD ? 2 * techLevel(s, b.team, 'fort') : 0);
}
/** Turrets, and Command Stations once upgraded, shoot. */
export const armed = (b: Bld) => !!BUILDINGS[b.kind].atk || (b.kind === 'hall' && b.level >= 2);
export function towerAtk(s: State, b: Bld): number {
  const base = b.kind === 'hall' ? (b.level >= 3 ? 18 : 10) : (BUILDINGS[b.kind].atk ?? 0) + 6 * (b.level - 1);
  return base + 2 * techLevel(s, b.team, 'acorns') + 3 * techLevel(s, b.team, 'fort');
}
export function towerRange(s: State, b: Bld): number {
  const base = b.kind === 'hall' ? (b.level >= 3 ? 230 : 190) : (BUILDINGS[b.kind].range ?? 0) + 30 * (b.level - 1);
  return base + 15 * techLevel(s, b.team, 'acorns');
}
const towerRate = (b: Bld) => (b.kind === 'hall' ? 1.3 : b.kind === 'tower' && b.level >= 3 ? 0.85 : BUILDINGS[b.kind].rate ?? 1);
export function supplyOf(b: Bld): number {
  if (b.kind === 'house') return b.level > 1 ? 11 : 6;
  if (b.kind === 'hall') return 10 + 4 * (b.level - 1);
  return BUILDINGS[b.kind].supply;
}
/** How many fighters a Carrier keeps. */
export const hangarSize = (s: State, team: number) => (has(s, team, 'hangar') ? 6 : 4);

export function supply(s: State, team: number): { used: number; cap: number } {
  let used = 0, cap = 0;
  for (const u of s.units) if (u.team === team && !u.dead) used += UNITS[u.kind].supply;
  for (const b of s.blds) {
    if (b.team !== team || b.dead) continue;
    if (b.done) cap += supplyOf(b);
    for (const q of b.queue) if (!q.tech && !q.up) used += UNITS[q.kind as UnitKind].supply;
  }
  return { used, cap: Math.min(s.supplyCap, cap) };
}

// ---------- looking around ----------
function rebuildHash(s: State) {
  s.hash.clear();
  for (const u of s.units) {
    if (u.dead) continue;
    const k = Math.floor(u.x / CELL) + Math.floor(u.y / CELL) * 1024;
    let a = s.hash.get(k);
    if (!a) s.hash.set(k, (a = []));
    a.push(u);
  }
}
export function unitsNear(s: State, x: number, y: number, r: number, out: Unit[] = []): Unit[] {
  const x0 = Math.floor((x - r) / CELL), x1 = Math.floor((x + r) / CELL);
  const y0 = Math.floor((y - r) / CELL), y1 = Math.floor((y + r) / CELL);
  for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
    const a = s.hash.get(cx + cy * 1024);
    if (!a) continue;
    for (const u of a) if (!u.dead && Math.hypot(u.x - x, u.y - y) <= r) out.push(u);
  }
  return out;
}

/** How far apart two bodies are (0 when touching). */
export function gapTo(_s: State, u: Unit, e: Ent): number {
  if (e.unit) return Math.hypot(e.x - u.x, e.y - u.y) - rad(u) - rad(e);
  return rectGap(u.x, u.y, e.tx * TILE, e.ty * TILE, (e.tx + e.size) * TILE, (e.ty + e.size) * TILE) - rad(u);
}
function rectGap(x: number, y: number, x0: number, y0: number, x1: number, y1: number): number {
  const dx = Math.max(x0 - x, 0, x - x1), dy = Math.max(y0 - y, 0, y - y1);
  return Math.hypot(dx, dy);
}
const tileGap = (u: Unit, tx: number, ty: number) => rectGap(u.x, u.y, tx * TILE, ty * TILE, (tx + 1) * TILE, (ty + 1) * TILE) - rad(u);

export function entAt(s: State, x: number, y: number, pad = 0): Ent | null {
  let best: Ent | null = null, bd = Infinity;
  for (const u of unitsNear(s, x, y, 24 + pad)) {
    const d = Math.hypot(u.x - x, u.y - y) - rad(u) - pad;
    if (d < 4 && d < bd) { bd = d; best = u; }
  }
  if (best) return best;
  const tx = tileOf(x), ty = tileOf(y);
  if (tx < 0 || ty < 0 || tx >= s.map.w || ty >= s.map.h) return null;
  const id = s.occ[ty * s.map.w + tx];
  return id ? (s.byId.get(id) ?? null) : null;
}

export function visibleTo0(s: State, x: number, y: number): boolean {
  if (s.revealAll) return true;
  const tx = tileOf(x), ty = tileOf(y);
  if (tx < 0 || ty < 0 || tx >= s.map.w || ty >= s.map.h) return false;
  return s.vis[ty * s.map.w + tx] === 2;
}

export function updateVision(s: State) {
  const { w, h } = s.map;
  const v = s.vis;
  for (let i = 0; i < v.length; i++) if (v[i] === 2) v[i] = 1;
  const mark = (cx: number, cy: number, r: number) => {
    const tx = tileOf(cx), ty = tileOf(cy);
    const r2 = r * r;
    for (let y = Math.max(0, ty - r); y <= Math.min(h - 1, ty + r); y++) {
      for (let x = Math.max(0, tx - r); x <= Math.min(w - 1, tx + r); x++) {
        const dx = x - tx, dy = y - ty;
        if (dx * dx + dy * dy <= r2) v[y * w + x] = 2;
      }
    }
  };
  for (const u of s.units) if (u.team === PLAYER && !u.dead) mark(u.x, u.y, UNITS[u.kind].sight);
  for (const b of s.blds) if (b.team === PLAYER && !b.dead) mark(b.x, b.y, b.done ? BUILDINGS[b.kind].sight : 3);
  for (const b of s.blds) if (b.team !== PLAYER && !b.seen) {
    if (s.revealAll || v[tileOf(b.y) * w + tileOf(b.x)] === 2) b.seen = true;
  }
}

// ---------- moving ----------
function goTo(_s: State, u: Unit, rect: Rect, pt: Pt | null) {
  u.goal = rect;
  u.goalPt = pt;
  u.needPath = true;
  u.path = [];
  u.stuck = 0;
}
function stopMoving(u: Unit) {
  u.goal = null;
  u.goalPt = null;
  u.needPath = false;
  u.path = [];
}
function lineClear(s: State, ax: number, ay: number, bx: number, by: number, r: number): boolean {
  const d = Math.hypot(bx - ax, by - ay);
  const n = Math.ceil(d / 8);
  for (let i = 1; i <= n; i++) {
    const k = i / n;
    if (blockedCircle(s, ax + (bx - ax) * k, ay + (by - ay) * k, r)) return false;
  }
  return true;
}
function makePath(s: State, u: Unit) {
  if (!u.goal) { u.needPath = false; return; }
  if (s.pathsThisTick >= 24) return;
  s.pathsThisTick++;
  u.needPath = false;
  u.repathAt = s.time + 2 + (u.id % 10) / 10;
  const tiles = findPath(freeFn(s), s.map.w, s.map.h, tileOf(u.x), tileOf(u.y), u.goal);
  const pts = tiles.map((t) => ({ x: center(t.x), y: center(t.y) }));
  const last = tiles[tiles.length - 1];
  const reached = !!last && last.x >= u.goal.x0 && last.x <= u.goal.x1 && last.y >= u.goal.y0 && last.y <= u.goal.y1;
  if (u.goalPt && (reached || !tiles.length) && !blockedCircle(s, u.goalPt.x, u.goalPt.y, rad(u))) {
    if (pts.length) pts[pts.length - 1] = u.goalPt;
    else pts.push(u.goalPt);
  }
  // Cut corners where the way is clear.
  const out: Pt[] = [];
  let cx = u.x, cy = u.y, i = 0;
  const r = rad(u) * 0.9;
  while (i < pts.length) {
    let j = Math.min(pts.length - 1, i + 14);
    while (j > i && !lineClear(s, cx, cy, pts[j].x, pts[j].y, r)) j--;
    out.push(pts[j]);
    cx = pts[j].x;
    cy = pts[j].y;
    i = j + 1;
  }
  u.path = out;
}

function moveBy(s: State, u: Unit, dx: number, dy: number) {
  const r = rad(u);
  if (blockedPx(s, u.x, u.y)) {
    const f = nearestFree(freeFn(s), s.map.w, s.map.h, tileOf(u.x), tileOf(u.y), 6);
    if (f) { u.x += (center(f.x) - u.x) * 0.3; u.y += (center(f.y) - u.y) * 0.3; }
    return;
  }
  if (!blockedCircle(s, u.x + dx, u.y, r)) u.x += dx;
  if (!blockedCircle(s, u.x, u.y + dy, r)) u.y += dy;
}

/** Walk along the path. True once there is nowhere left to go. */
function follow(s: State, u: Unit): boolean {
  if (u.needPath) makePath(s, u);
  if (u.needPath) return false;
  if (!u.path.length) return true;
  const p = u.path[0];
  const dx = p.x - u.x, dy = p.y - u.y;
  const d = Math.hypot(dx, dy);
  const lastPt = u.path.length === 1;
  if (d <= (lastPt ? 3 : 8)) {
    u.path.shift();
    return !u.path.length;
  }
  const step = Math.min(d, unitSpeed(s, u) * DT);
  moveBy(s, u, (dx / d) * step, (dy / d) * step);
  if (Math.abs(dx) > 1) u.face = dx < 0 ? -1 : 1;
  turnTo(u, Math.atan2(dy, dx));
  // Stuck behind something? Look for a new way.
  if (s.time >= u.checkAt) {
    const moved = Math.hypot(u.x - u.lastX, u.y - u.lastY);
    u.stuck = moved < unitSpeed(s, u) * 0.12 ? u.stuck + 1 : 0;
    u.lastX = u.x;
    u.lastY = u.y;
    u.checkAt = s.time + 0.5;
    if (u.stuck === 2 || u.stuck === 5) u.needPath = true;
  }
  return false;
}

function steerTo(s: State, u: Unit, x: number, y: number) {
  const dx = x - u.x, dy = y - u.y;
  const d = Math.hypot(dx, dy);
  if (d < 1) return;
  const step = Math.min(d, unitSpeed(s, u) * DT);
  moveBy(s, u, (dx / d) * step, (dy / d) * step);
  if (Math.abs(dx) > 1) u.face = dx < 0 ? -1 : 1;
  turnTo(u, Math.atan2(dy, dx));
}

/** Turn smoothly towards an angle. */
export function turnTo(u: Unit, a: number) {
  let d = a - u.ang;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  u.ang += Math.max(-0.35, Math.min(0.35, d));
}

/** Close but not touching: walk straight at the nearest edge of a box of tiles. */
function approach(s: State, u: Unit, x0: number, y0: number, x1: number, y1: number) {
  const px = Math.max(x0 * TILE, Math.min((x1 + 1) * TILE, u.x));
  const py = Math.max(y0 * TILE, Math.min((y1 + 1) * TILE, u.y));
  steerTo(s, u, px, py);
}

function separate(s: State) {
  for (const u of s.units) {
    if (u.dead) continue;
    const r = rad(u);
    const busy = u.order.t === 'gather' || u.order.t === 'build';
    for (const o of unitsNear(s, u.x, u.y, r + 16)) {
      if (o === u || o.id < u.id) continue;
      let dx = o.x - u.x, dy = o.y - u.y;
      if (Math.abs(dx) + Math.abs(dy) < 0.5) {
        // Right on top of each other: pick a direction from their ids.
        const a = (o.id * 2.39996) % (Math.PI * 2);
        dx = Math.cos(a); dy = Math.sin(a);
      }
      const d = Math.hypot(dx, dy) || 0.01;
      const min = r + rad(o) - 2;
      if (d >= min) continue;
      // Gatherers at work slip past each other.
      if (busy && (o.order.t === 'gather' || o.order.t === 'build')) continue;
      const push = (min - d) * 0.35;
      const ux = dx / d, uy = dy / d;
      const uStill = u.order.t === 'idle' || u.order.t === 'hold' ? 1.4 : 1;
      const oStill = o.order.t === 'idle' || o.order.t === 'hold' ? 1.4 : 1;
      moveBy(s, u, -ux * push * (2 - oStill) * 0.8, -uy * push * (2 - oStill) * 0.8);
      moveBy(s, o, ux * push * (2 - uStill) * 0.8, uy * push * (2 - uStill) * 0.8);
    }
  }
}

// ---------- fighting ----------
function tagsOf(e: Ent): Tag[] { return e.unit ? UNITS[e.kind].tags : ['building']; }
function bonusFor(bonus: Partial<Record<Tag, number>>, e: Ent): number {
  for (const t of tagsOf(e)) if (bonus[t] != null) return bonus[t]!;
  return 1;
}

export function hurt(s: State, e: Ent, raw: number, team: number, fromId: number) {
  if (e.dead) return;
  const armor = e.unit ? unitArmor(s, e) : bArmor(s, e);
  const dmg = Math.max(1, raw - armor);
  e.hp -= dmg;
  e.flash = 0.15;
  if (e.team === PLAYER && hostile(team, PLAYER) && s.time - s.alertAt > 12) {
    s.alertAt = s.time;
    s.events.push({ t: 'alert', x: e.x, y: e.y, text: e.unit && e.kind === 'worker' ? 'Your mining drones are under attack!' : 'Your base is under attack!' });
  }
  const from = s.byId.get(fromId);
  if (e.unit) {
    e.hitBy = fromId;
    if (from && from.unit && !from.dead) {
      // Fight back, and call nearby friends.
      if (canFight(e) && (e.order.t === 'idle' || e.order.t === 'patrol' || (e.order.t === 'move' && e.order.amove))) setAttack(e, from.id, e.order.t === 'idle' ? undefined : e.order);
      for (const o of unitsNear(s, e.x, e.y, 170)) {
        if (o.team === e.team && canFight(o) && o.order.t === 'idle') setAttack(o, from.id);
      }
    }
  }
  if (e.hp <= 0) kill(s, e, team);
}

const canFight = (u: Unit) => u.kind !== 'worker' && !UNITS[u.kind].unarmed && u.team !== LOST;

function xpValue(e: Ent): number {
  if (!e.unit) return 25;
  if (e.kind === 'fox') return 120;
  const c = UNITS[e.kind].cost;
  return Math.round((c.food + c.wood) / 4);
}

function kill(s: State, e: Ent, team: number) {
  e.dead = true;
  e.hp = 0;
  s.fx.push({ x: e.x, y: e.y, t: 0, life: e.unit ? 0.6 : 1.2, kind: 'puff', r: e.unit ? 16 : e.size * 18 });
  s.events.push({ t: 'die', x: e.x, y: e.y, team: e.team, kind: e.kind, id: e.id });
  if (team === PLAYER) s.stats.kills++;
  if (e.team === PLAYER && e.unit) s.stats.lost++;
  if (!e.unit && e.kind === 'camp') s.stats.campsDown++;
  // Heroes nearby learn from every fight.
  for (const h of s.heroes) {
    if (h.team !== team || h.dead || Math.hypot(h.x - e.x, h.y - e.y) > 420) continue;
    giveXp(s, h, xpValue(e));
  }
}

export function giveXp(s: State, h: Unit, n: number) {
  h.xp += n;
  s.heroXp[h.team] = h.xp;
  const lv = heroLevelFor(h.xp);
  if (lv > h.level) {
    const gain = heroHp(lv) - heroHp(h.level);
    h.level = lv;
    h.mhp = heroHp(lv);
    h.hp += gain;
    s.fx.push({ x: h.x, y: h.y, t: 0, life: 1.2, kind: 'ring', color: '#ffd54a', r: 60 });
    s.fx.push({ x: h.x, y: h.y - 30, t: 0, life: 1.6, kind: 'text', text: `Level ${lv}!`, color: '#ffd54a' });
    s.events.push({ t: 'level', x: h.x, y: h.y, team: h.team, text: `${UNITS.fox.name} reached level ${lv}` });
  }
}
export const nextLevelXp = (lv: number) => HERO_XP[lv] ?? null;

function setAttack(u: Unit, id: number, then?: Order, hold = false) {
  u.order = { t: 'attack', id, hold, then: then && (then.t === 'move' || then.t === 'patrol') ? then : undefined };
  stopMoving(u);
}

function acquire(s: State, u: Unit, radius: number): Ent | null {
  let best: Ent | null = null, bd = Infinity;
  for (const o of unitsNear(s, u.x, u.y, radius + 20)) {
    if (!hostile(u.team, o.team)) continue;
    const d = Math.hypot(o.x - u.x, o.y - u.y) - rad(o);
    // Fighters first, then gatherers.
    const score = d + (o.kind === 'worker' ? 60 : 0);
    if (d <= radius && score < bd) { bd = score; best = o; }
  }
  if (best) return best;
  for (const b of s.blds) {
    if (b.dead || !hostile(u.team, b.team)) continue;
    const d = gapTo(s, u, b);
    if (d <= radius && d + 200 < bd) { bd = d + 200; best = b; }
  }
  return best;
}

function swingAt(s: State, u: Unit, t: Ent) {
  const d = UNITS[u.kind];
  u.cd = d.rate;
  // A Carrier doesn't shoot: its fighters do.
  if (u.kind === 'carrier') return;
  u.swing = 0.2;
  const base = unitAtk(s, u);
  const dmg = base * bonusFor(d.bonus, t);
  if (d.shot) {
    const splash = d.splash ? d.splash * (has(s, u.team, 'cluster') ? 1.4 : 1) : 0;
    s.shots.push({ x: u.x, y: u.y, sx: u.x, sy: u.y, target: t.id, dmg, team: u.team, from: u.id, base, bonus: d.bonus, splash, speed: splash ? 260 : 380 });
    s.events.push({ t: 'shoot', x: u.x, y: u.y, team: u.team });
  } else {
    hurt(s, t, dmg, u.team, u.id);
    s.fx.push({ x: u.x, y: u.y, x2: t.x, y2: t.y, t: 0, life: u.kind === 'ram' ? 0.35 : 0.18, kind: 'beam', color: s.players[u.team].color, r: u.kind === 'ram' ? 5 : u.kind === 'fox' ? 3.5 : 2.5 });
    s.fx.push({ x: t.x, y: t.y, t: 0, life: 0.25, kind: 'hit' });
    s.events.push({ t: 'hit', x: t.x, y: t.y, team: u.team, kind: u.kind });
  }
}

// ---------- each unit ----------
function updateUnit(s: State, u: Unit) {
  u.cd -= DT;
  u.flash = Math.max(0, u.flash - DT);
  u.swing = Math.max(0, u.swing - DT);
  const def = UNITS[u.kind];
  const o = u.order;
  const scan = s.time >= u.scanAt;
  if (scan) u.scanAt = s.time + 0.4;
  if (u.hp < u.mhp && s.regen[u.team] && u.kind !== 'worker') u.hp = Math.min(u.mhp, u.hp + 1.2 * DT);
  if (u.kind === 'carrier') carrierStep(s, u);
  if (u.kind === 'fighter' && fighterStep(s, u)) return;
  if (def.heal && s.time >= u.launchAt) repairStep(s, u, def.heal);

  // Wild critters guard their home and won't chase too far.
  if (u.home && o.t === 'attack' && Math.hypot(u.x - u.home.x, u.y - u.home.y) > 330) {
    u.order = { t: 'move', x: u.home.x, y: u.home.y, amove: false };
    goTo(s, u, tileRect(u.home.x, u.home.y), u.home);
    return;
  }

  switch (o.t) {
    case 'idle': {
      if (u.home && Math.hypot(u.x - u.home.x, u.y - u.home.y) < 40) u.hp = Math.min(maxHp(u), u.hp + 4 * DT);
      if (scan && canFight(u)) {
        const t = acquire(s, u, def.sight * TILE * 0.75);
        if (t) setAttack(u, t.id);
      }
      break;
    }
    case 'hold': {
      if (scan && canFight(u)) {
        const t = acquire(s, u, unitRange(s, u) + rad(u) + 4);
        if (t) setAttack(u, t.id, undefined, true);
      }
      break;
    }
    case 'move': {
      if (o.amove && scan && canFight(u)) {
        const t = acquire(s, u, def.sight * TILE * 0.8);
        if (t) { setAttack(u, t.id, o); break; }
      }
      const done = follow(s, u);
      if (done) {
        u.order = { t: 'idle' };
        stopMoving(u);
        if (u.home && Math.hypot(u.x - u.home.x, u.y - u.home.y) < 50) u.hp = maxHp(u);
      } else if (u.stuck >= 6 || (u.stuck >= 2 && Math.hypot(u.x - o.x, u.y - o.y) < 50)) {
        u.order = { t: 'idle' };
        stopMoving(u);
      }
      break;
    }
    case 'attack': {
      const t = s.byId.get(o.id);
      if (!t || t.dead || (t.unit && t.team !== PLAYER && u.team === PLAYER && !visibleTo0(s, t.x, t.y) && !s.revealAll)) {
        // Target gone: look for another close by, or carry on.
        const next = canFight(u) ? acquire(s, u, o.hold ? unitRange(s, u) + rad(u) : def.sight * TILE * 0.75) : null;
        if (next) { setAttack(u, next.id, o.then, o.hold); break; }
        if (o.then && o.then.t === 'move') {
          u.order = o.then;
          goTo(s, u, tileRect(o.then.x, o.then.y), { x: o.then.x, y: o.then.y });
        } else if (o.then && o.then.t === 'patrol') {
          u.order = o.then;
          stopMoving(u);
        } else {
          u.order = o.hold ? { t: 'hold' } : { t: 'idle' };
          stopMoving(u);
        }
        break;
      }
      const reach = unitRange(s, u) + (def.shot ? 0 : MELEE_REACH);
      const gap = gapTo(s, u, t);
      if (gap <= reach) {
        stopMoving(u);
        if (Math.abs(t.x - u.x) > 1) u.face = t.x < u.x ? -1 : 1;
        turnTo(u, Math.atan2(t.y - u.y, t.x - u.x));
        if (u.cd <= 0) swingAt(s, u, t);
        break;
      }
      if (o.hold) { u.order = { t: 'hold' }; break; }
      // Ranged and melee fighters switch to a closer enemy if one gets in the way.
      if (scan && t.unit === false) {
        const near = acquire(s, u, reach + 10);
        if (near && near.unit) { setAttack(u, near.id, o.then); break; }
      }
      if (t.unit && gap < 120 && lineClear(s, u.x, u.y, t.x, t.y, rad(u) * 0.9)) {
        stopMoving(u);
        steerTo(s, u, t.x, t.y);
      } else {
        if (!u.goal || s.time >= u.repathAt || (!u.path.length && !u.needPath)) {
          goTo(s, u, t.unit ? tileRect(t.x, t.y, 1) : { x0: t.tx - 1, y0: t.ty - 1, x1: t.tx + t.size, y1: t.ty + t.size }, t.unit ? { x: t.x, y: t.y } : null);
        }
        follow(s, u);
      }
      break;
    }
    case 'patrol': {
      if (scan && canFight(u)) {
        const t = acquire(s, u, def.sight * TILE * 0.8);
        if (t) { setAttack(u, t.id, o); break; }
      }
      const tx = o.leg ? o.x1 : o.x0, ty = o.leg ? o.y1 : o.y0;
      if (!u.goal && !u.needPath) goTo(s, u, tileRect(tx, ty), { x: tx, y: ty });
      const done = follow(s, u);
      if (done || u.stuck >= 5 || (u.stuck >= 2 && Math.hypot(u.x - tx, u.y - ty) < 60)) {
        o.leg = o.leg ? 0 : 1;
        stopMoving(u);
      }
      break;
    }
    case 'explore': exploreStep(s, u, o); break;
    case 'gather': gatherStep(s, u, o); break;
    case 'ret': returnStep(s, u); break;
    case 'build': buildStep(s, u, o); break;
  }
}

function tileRect(x: number, y: number, grow = 0): Rect {
  const tx = tileOf(x), ty = tileOf(y);
  return { x0: tx - grow, y0: ty - grow, x1: tx + grow, y1: ty + grow };
}

function hasOpenSide(s: State, x: number, y: number): boolean {
  return free(s, x + 1, y) || free(s, x - 1, y) || free(s, x, y + 1) || free(s, x, y - 1);
}
export function nearestRes(s: State, tx: number, ty: number, res: Res, maxR = 12): Pt | null {
  const { w, h, t, amt } = s.map;
  let best: Pt | null = null, bd = Infinity;
  for (let y = Math.max(0, ty - maxR); y <= Math.min(h - 1, ty + maxR); y++) {
    for (let x = Math.max(0, tx - maxR); x <= Math.min(w - 1, tx + maxR); x++) {
      const i = y * w + x;
      if (!isRes(t[i]) || resOf(t[i]) !== res || amt[i] <= 0) continue;
      const d = (x - tx) ** 2 + (y - ty) ** 2;
      if (d < bd && hasOpenSide(s, x, y)) { bd = d; best = { x, y }; }
    }
  }
  return best;
}

function gatherStep(s: State, u: Unit, o: { tx: number; ty: number }) {
  const { w, t, amt } = s.map;
  let i = o.ty * w + o.tx;
  const cap = carryCap(s, u.team);
  if (u.carry >= cap) { u.order = { t: 'ret' }; stopMoving(u); return; }
  if (!isRes(t[i]) || amt[i] <= 0) {
    const n = nearestRes(s, o.tx, o.ty, u.carryRes ?? 'wood', 10);
    if (!n) { u.order = u.carry > 0 ? { t: 'ret' } : { t: 'idle' }; stopMoving(u); return; }
    o.tx = n.x; o.ty = n.y;
    i = o.ty * w + o.tx;
    stopMoving(u);
  }
  const res = resOf(t[i]);
  if (u.carryRes && u.carryRes !== res) u.carry = 0;
  u.carryRes = res;
  u.gtx = o.tx; u.gty = o.ty;
  if (tileGap(u, o.tx, o.ty) <= REACH) {
    stopMoving(u);
    u.face = center(o.tx) < u.x ? -1 : 1;
    turnTo(u, Math.atan2(center(o.ty) - u.y, center(o.tx) - u.x));
    if (u.cd <= 0) {
      const base = res === 'wood' ? 0.8 : 0.62;
      u.cd = base * (has(s, u.team, 'baskets') ? 0.85 : 1);
      u.swing = 0.15;
      amt[i]--;
      u.carry++;
      if (amt[i] <= 0) {
        t[i] = GRASS;
        s.mapDirty = true;
        s.fx.push({ x: center(o.tx), y: center(o.ty), t: 0, life: 0.6, kind: 'dust' });
      }
    }
    return;
  }
  if (!u.goal) {
    if (u.stuck >= 90) {
      // Can't get to that one: try a different tree or bush.
      const n = nearestRes(s, tileOf(u.x), tileOf(u.y), res, 8);
      if (n) { o.tx = n.x; o.ty = n.y; }
      u.stuck = 0;
    }
    goTo(s, u, { x0: o.tx - 1, y0: o.ty - 1, x1: o.tx + 1, y1: o.ty + 1 }, null);
  }
  if (follow(s, u)) {
    approach(s, u, o.tx, o.ty, o.tx, o.ty);
    u.stuck++;
    if (u.stuck >= 90) u.goal = null;
  }
}

export function nearestDrop(s: State, team: number, x: number, y: number): Bld | null {
  let best: Bld | null = null, bd = Infinity;
  for (const b of s.blds) {
    if (b.team !== team || b.dead || !b.done || !BUILDINGS[b.kind].drop) continue;
    const d = Math.hypot(b.x - x, b.y - y);
    if (d < bd) { bd = d; best = b; }
  }
  return best;
}

function returnStep(s: State, u: Unit) {
  const b = nearestDrop(s, u.team, u.x, u.y);
  if (!b || u.carry <= 0) {
    u.order = u.gtx >= 0 && u.carry <= 0 ? { t: 'gather', tx: u.gtx, ty: u.gty } : { t: 'idle' };
    stopMoving(u);
    return;
  }
  if (gapTo(s, u, b) <= REACH) {
    const p = s.players[u.team];
    const n = u.carry * p.gather * (b.kind === 'store' && b.level > 1 ? 1.15 : 1);
    p.res[u.carryRes ?? 'wood'] += n;
    if (u.team === PLAYER) s.stats.gathered[u.carryRes ?? 'wood'] += u.carry;
    if (u.team === PLAYER) s.fx.push({ x: u.x, y: u.y - 18, t: 0, life: 0.9, kind: 'text', text: `+${u.carry}`, color: u.carryRes === 'food' ? '#7ff3ff' : '#ffb870' });
    u.carry = 0;
    stopMoving(u);
    u.order = u.gtx >= 0 ? { t: 'gather', tx: u.gtx, ty: u.gty } : { t: 'idle' };
    return;
  }
  if (!u.goal || u.goal.x0 !== b.tx - 1 || u.goal.y0 !== b.ty - 1) {
    goTo(s, u, { x0: b.tx - 1, y0: b.ty - 1, x1: b.tx + b.size, y1: b.ty + b.size }, null);
  }
  if (follow(s, u)) approach(s, u, b.tx, b.ty, b.tx + b.size - 1, b.ty + b.size - 1);
}

function buildStep(s: State, u: Unit, o: { id: number }) {
  const b = s.byId.get(o.id);
  if (!b || b.unit || b.dead || b.done) {
    // Done: drop-off buildings send their builders straight back to work.
    u.order = u.gtx >= 0 ? { t: 'gather', tx: u.gtx, ty: u.gty } : { t: 'idle' };
    stopMoving(u);
    return;
  }
  if (gapTo(s, u, b) <= REACH) {
    stopMoving(u);
    u.swing = (s.tick % 20) < 4 ? 0.1 : u.swing;
    const d = BUILDINGS[b.kind];
    b.progress += DT;
    b.hp = Math.min(d.hp, b.hp + (d.hp * 0.9 * DT) / d.time);
    if (b.progress >= d.time) finishBuilding(s, b);
    return;
  }
  if (!u.goal) goTo(s, u, { x0: b.tx - 1, y0: b.ty - 1, x1: b.tx + b.size, y1: b.ty + b.size }, null);
  if (follow(s, u)) approach(s, u, b.tx, b.ty, b.tx + b.size - 1, b.ty + b.size - 1);
}

function finishBuilding(s: State, b: Bld) {
  b.done = true;
  b.progress = BUILDINGS[b.kind].time;
  b.hp = Math.min(bMaxHp(b), b.hp + 2);
  s.events.push({ t: 'built', x: b.x, y: b.y, team: b.team, kind: b.kind });
  if (b.team === PLAYER) s.stats.built[b.kind] = (s.stats.built[b.kind] ?? 0) + 1;
}

// ---------- buildings ----------
function spawnSpot(s: State, b: Bld): Pt {
  const want = b.rally ?? { x: b.x, y: b.y + 200 };
  let best: Pt | null = null, bd = Infinity;
  for (let y = b.ty - 1; y <= b.ty + b.size; y++) for (let x = b.tx - 1; x <= b.tx + b.size; x++) {
    const edge = x === b.tx - 1 || y === b.ty - 1 || x === b.tx + b.size || y === b.ty + b.size;
    if (!edge || !free(s, x, y)) continue;
    const d = Math.hypot(center(x) - want.x, center(y) - want.y);
    if (d < bd) { bd = d; best = { x: center(x), y: center(y) }; }
  }
  return best ?? { x: b.x, y: b.y + b.size * 16 + 14 };
}

function updateBld(s: State, b: Bld) {
  b.flash = Math.max(0, b.flash - DT);
  if (!b.done) return;
  const q = b.queue[0];
  if (q) {
    q.t += DT;
    if (q.t >= q.total) {
      b.queue.shift();
      if (q.up) {
        const before = bMaxHp(b);
        b.level++;
        b.hp += bMaxHp(b) - before;
        s.fx.push({ x: b.x, y: b.y, t: 0, life: 1, kind: 'ring', color: '#9ff3ff', r: b.size * 30 });
        s.events.push({ t: 'upgraded', team: b.team, kind: b.kind, x: b.x, y: b.y, text: stationName(b.kind, b.level) });
      } else if (q.tech) {
        const id = q.kind as TechId;
        s.players[b.team].techs.push(id);
        // Phase Lances make every Lancer tougher straight away.
        if (id === 'lance') for (const x of s.units) if (x.team === b.team && x.kind === 'spear') { x.mhp = baseHp(s, x); x.hp += 40; }
        s.events.push({ t: 'research', team: b.team, kind: q.kind, x: b.x, y: b.y, text: `${TECHS[id].name}${TECHS[id].max > 1 ? ' ' + techLevel(s, b.team, id) : ''}` });
      } else {
        const p = spawnSpot(s, b);
        const u = addUnit(s, b.team, q.kind as UnitKind, p.x, p.y);
        if (b.team === PLAYER) s.stats.trained[u.kind] = (s.stats.trained[u.kind] ?? 0) + 1;
        s.events.push({ t: 'trained', team: b.team, kind: u.kind, x: u.x, y: u.y, id: u.id });
        if (b.rally) {
          const rt = s.map.t[tileOf(b.rally.y) * s.map.w + tileOf(b.rally.x)];
          if (u.kind === 'worker' && isRes(rt)) cmdGather(s, [u.id], tileOf(b.rally.x), tileOf(b.rally.y));
          else cmdMove(s, [u.id], b.rally.x, b.rally.y, false);
        }
      }
    }
  }
  if (armed(b)) {
    b.cd -= DT;
    if (b.cd <= 0) {
      const r = towerRange(s, b);
      let best: Unit | null = null, bd = Infinity;
      for (const o of unitsNear(s, b.x, b.y, r + 40)) {
        if (!hostile(b.team, o.team)) continue;
        const d = Math.hypot(o.x - b.x, o.y - b.y) - rad(o) - 16;
        if (d <= r && d < bd) { bd = d; best = o; }
      }
      if (best) {
        b.cd = towerRate(b);
        b.ang = Math.atan2(best.y - b.y, best.x - b.x);
        const dmg = towerAtk(s, b);
        s.shots.push({ x: b.x + Math.cos(b.ang) * 24, y: b.y + Math.sin(b.ang) * 24, sx: b.x, sy: b.y, target: best.id, dmg, team: b.team, from: b.id, base: dmg, bonus: {}, splash: 0, speed: 420 });
        s.events.push({ t: 'shoot', x: b.x, y: b.y, team: b.team });
      }
    }
  }
}

function updateShots(s: State) {
  for (const sh of s.shots) {
    const t = s.byId.get(sh.target);
    if (!t || t.dead) { sh.target = -1; continue; }
    const dx = t.x - sh.x, dy = t.y - sh.y;
    const d = Math.hypot(dx, dy);
    const step = sh.speed * DT;
    if (d <= step + (t.unit ? rad(t) : t.size * 12)) {
      if (sh.splash) {
        // A bomb: it hurts everything close to where it lands (a bit less away from the middle).
        const hit: Ent[] = [t];
        for (const o of unitsNear(s, t.x, t.y, sh.splash + 16)) if (o !== t && hostile(sh.team, o.team) && Math.hypot(o.x - t.x, o.y - t.y) - rad(o) <= sh.splash) hit.push(o);
        for (const b of s.blds) if (b !== t && !b.dead && hostile(sh.team, b.team) && rectGap(t.x, t.y, b.tx * TILE, b.ty * TILE, (b.tx + b.size) * TILE, (b.ty + b.size) * TILE) <= sh.splash) hit.push(b);
        for (const e of hit) hurt(s, e, sh.base * bonusFor(sh.bonus, e) * (e === t ? 1 : 0.7), sh.team, sh.from);
        s.fx.push({ x: t.x, y: t.y, t: 0, life: 0.6, kind: 'puff', r: sh.splash * 0.55 });
        s.fx.push({ x: t.x, y: t.y, t: 0, life: 0.45, kind: 'ring', color: '#ffb84a', r: sh.splash });
        s.events.push({ t: 'boom', x: t.x, y: t.y });
      } else {
        hurt(s, t, sh.dmg, sh.team, sh.from);
        s.events.push({ t: 'thunk', x: t.x, y: t.y });
      }
      sh.target = -1;
    } else {
      sh.x += (dx / d) * step;
      sh.y += (dy / d) * step;
    }
  }
  s.shots = s.shots.filter((x) => x.target !== -1);
}

// ---------- Carriers, fighters, Tenders and explorers ----------
function carrierStep(s: State, c: Unit) {
  if (s.time < c.launchAt) return;
  let n = 0;
  for (const f of s.units) if (f.parent === c.id && !f.dead) n++;
  const cap = hangarSize(s, c.team);
  if (n >= cap) return;
  c.launchAt = s.time + (has(s, c.team, 'hangar') ? 4 : 6);
  const f = addUnit(s, c.team, 'fighter', c.x + Math.cos(c.ang) * 20, c.y + Math.sin(c.ang) * 20);
  f.parent = c.id;
  f.ang = c.ang;
}

/** Fighters stay with their Carrier and go for whatever it is attacking. True when this tick is handled. */
function fighterStep(s: State, f: Unit): boolean {
  const c = s.byId.get(f.parent);
  if (!c || c.dead || !c.unit) {
    // No Carrier to go home to: it runs out of fuel.
    f.hp -= 8 * DT;
    if (f.hp <= 0) { f.dead = true; s.fx.push({ x: f.x, y: f.y, t: 0, life: 0.4, kind: 'puff', r: 8 }); }
    return false;
  }
  const ct = c.order.t === 'attack' ? s.byId.get(c.order.id) : null;
  if (ct && !ct.dead) {
    if (f.order.t !== 'attack' || f.order.id !== ct.id) setAttack(f, ct.id);
    return false;
  }
  if (f.order.t === 'attack') {
    const t = s.byId.get(f.order.id);
    if (t && !t.dead && Math.hypot(t.x - c.x, t.y - c.y) < 320) return false;
    f.order = { t: 'idle' };
    stopMoving(f);
  }
  // Circle round the Carrier.
  const a = s.time * 1.6 + f.id * 1.7;
  const ox = c.x + Math.cos(a) * 46, oy = c.y + Math.sin(a) * 46;
  f.cd -= DT;
  if (Math.hypot(f.x - c.x, f.y - c.y) > 260) {
    if (f.order.t !== 'move') { f.order = { t: 'move', x: c.x, y: c.y, amove: false }; goTo(s, f, tileRect(c.x, c.y), { x: c.x, y: c.y }); }
    follow(s, f);
  } else {
    if (f.order.t === 'move') { f.order = { t: 'idle' }; stopMoving(f); }
    steerTo(s, f, ox, oy);
    const t = s.time >= f.scanAt ? acquire(s, f, 150) : null;
    if (t) setAttack(f, t.id);
  }
  return true;
}

function repairStep(s: State, u: Unit, rate: number) {
  u.launchAt = s.time + 0.5;
  let best: Ent | null = null, worst = 1;
  for (const o of unitsNear(s, u.x, u.y, 150)) {
    if (o === u || o.team !== u.team || o.hp >= o.mhp) continue;
    const k = o.hp / o.mhp;
    if (k < worst) { worst = k; best = o; }
  }
  if (!best) {
    for (const b of s.blds) {
      if (b.team !== u.team || b.dead || !b.done) continue;
      const mh = bMaxHp(b);
      if (b.hp >= mh || gapTo(s, u, b) > 120) continue;
      const k = b.hp / mh;
      if (k < worst) { worst = k; best = b; }
    }
  }
  if (!best) return;
  best.hp = Math.min(best.unit ? best.mhp : bMaxHp(best), best.hp + rate * 0.5);
  s.fx.push({ x: u.x, y: u.y, x2: best.x, y2: best.y, t: 0, life: 0.45, kind: 'beam', color: '#7dff8a', r: 1.6 });
}

/** The nearest open spot nobody has charted yet, preferring the way the ship already faces. */
function exploreTarget(s: State, u: Unit): Pt | null {
  const { w, h, t } = s.map;
  const tx = tileOf(u.x), ty = tileOf(u.y);
  const maxR = Math.max(w, h);
  for (let r = 5; r < maxR; r += 2) {
    let best: Pt | null = null, bd = Infinity;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r && Math.max(Math.abs(dx), Math.abs(dy)) !== r - 1) continue;
      const x = tx + dx, y = ty + dy;
      if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) continue;
      const i = y * w + x;
      if (s.vis[i] !== 0 || t[i] !== GRASS || s.noExplore.has(i)) continue;
      let da = Math.atan2(dy, dx) - u.ang;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      const score = Math.abs(da) + ((x * 13 + y * 7 + u.id) % 5) * 0.05;
      if (score < bd) { bd = score; best = { x, y }; }
    }
    if (best) return best;
  }
  return null;
}

/** Somewhere far off to roam to once everything is charted, preferring places out of sight right now. */
function roamTarget(s: State, u: Unit): Pt | null {
  const { w, h, t } = s.map;
  const tx = tileOf(u.x), ty = tileOf(u.y);
  let fallback: Pt | null = null;
  for (let i = 0; i < 80; i++) {
    const x = 1 + Math.floor(s.rng() * (w - 2)), y = 1 + Math.floor(s.rng() * (h - 2));
    const k = y * w + x;
    if (t[k] !== GRASS || s.occ[k] || s.noExplore.has(k) || Math.hypot(x - tx, y - ty) < 10) continue;
    if (s.vis[k] === 1) return { x, y };
    fallback ??= { x, y };
  }
  return fallback;
}

function exploreStep(s: State, u: Unit, o: { tx: number; ty: number; roam?: boolean }) {
  const w = s.map.w;
  const near = o.tx >= 0 && Math.hypot(center(o.tx) - u.x, center(o.ty) - u.y) < 48;
  const arrived = o.tx >= 0 && (near || (!o.roam && s.vis[o.ty * w + o.tx] !== 0));
  const gaveUp = o.tx >= 0 && (u.stuck >= 5 || (!u.goal && !u.needPath));
  if (o.tx < 0 || arrived || gaveUp) {
    if (gaveUp && !arrived) s.noExplore.add(o.ty * w + o.tx);
    let next = u.team === PLAYER ? exploreTarget(s, u) : null;
    o.roam = !next;
    if (!next) {
      // Nothing left to chart: wander about and keep an eye on things.
      if (u.team === PLAYER && !s.charted) {
        s.charted = true;
        s.events.push({ t: 'msg', text: 'The whole map is charted. Explorers will roam and keep watch.' });
      }
      next = roamTarget(s, u);
    }
    if (!next) { u.order = { t: 'idle' }; stopMoving(u); return; }
    o.tx = next.x; o.ty = next.y;
    u.stuck = 0;
    goTo(s, u, tileRect(center(next.x), center(next.y)), { x: center(next.x), y: center(next.y) });
  }
  if (follow(s, u)) { u.goal = null; }
}

// ---------- orders from the player and the computer clans ----------
const mine = (s: State, ids: number[]) => ids.map((id) => s.byId.get(id)).filter((e): e is Unit => !!e && e.unit && !e.dead);

export function cmdMove(s: State, ids: number[], x: number, y: number, amove: boolean) {
  const us = mine(s, ids);
  const n = us.length;
  const cols = Math.ceil(Math.sqrt(n));
  const rows = Math.ceil(n / cols);
  // Line up behind the point, keeping each critter's place in the group.
  const cx = us.reduce((a, u) => a + u.x, 0) / (n || 1), cy = us.reduce((a, u) => a + u.y, 0) / (n || 1);
  const sorted = [...us].sort((a, b) => (a.y - cy) - (b.y - cy) || (a.x - cx) - (b.x - cx));
  sorted.forEach((u, k) => {
    const gap = 26;
    const ox = n === 1 ? 0 : ((k % cols) - (cols - 1) / 2) * gap;
    const oy = n === 1 ? 0 : (Math.floor(k / cols) - (rows - 1) / 2) * gap;
    let gx = x + ox, gy = y + oy;
    const f = nearestFree(freeFn(s), s.map.w, s.map.h, tileOf(gx), tileOf(gy), 8);
    if (f && !free(s, tileOf(gx), tileOf(gy))) { gx = center(f.x); gy = center(f.y); }
    u.order = { t: 'move', x: gx, y: gy, amove };
    goTo(s, u, tileRect(gx, gy), { x: gx, y: gy });
  });
}

export function cmdAttack(s: State, ids: number[], target: number) {
  for (const u of mine(s, ids)) {
    if (u.kind === 'worker' && u.team === PLAYER && ids.length > 1) continue;
    setAttack(u, target);
  }
}

export function cmdGather(s: State, ids: number[], tx: number, ty: number) {
  for (const u of mine(s, ids)) {
    if (u.kind !== 'worker') continue;
    const v = s.map.t[ty * s.map.w + tx];
    if (isRes(v)) {
      if (u.carryRes && u.carryRes !== resOf(v)) u.carry = 0;
      u.carryRes = resOf(v);
    }
    u.order = { t: 'gather', tx, ty };
    u.gtx = tx; u.gty = ty;
    stopMoving(u);
  }
}

export function cmdReturn(s: State, ids: number[]) {
  for (const u of mine(s, ids)) if (u.kind === 'worker' && u.carry > 0) { u.order = { t: 'ret' }; stopMoving(u); }
}

export function cmdStop(s: State, ids: number[]) {
  for (const u of mine(s, ids)) { u.order = { t: 'idle' }; stopMoving(u); }
}
export function cmdHold(s: State, ids: number[]) {
  for (const u of mine(s, ids)) { if (canFight(u)) { u.order = { t: 'hold' }; stopMoving(u); } }
}

export function cmdPatrol(s: State, ids: number[], x: number, y: number) {
  const us = mine(s, ids).filter((u) => canFight(u) || UNITS[u.kind].unarmed);
  const start = new Map(us.map((u) => [u.id, { x: u.x, y: u.y }]));
  cmdMove(s, us.map((u) => u.id), x, y, true);
  for (const u of us) {
    const o = u.order;
    if (o.t !== 'move') continue;
    const p = start.get(u.id)!;
    u.order = { t: 'patrol', x0: p.x, y0: p.y, x1: o.x, y1: o.y, leg: 1 };
  }
}

export function cmdExplore(s: State, ids: number[]) {
  for (const u of mine(s, ids)) {
    if (u.kind === 'fighter') continue;
    u.order = { t: 'explore', tx: -1, ty: -1 };
    stopMoving(u);
  }
}

export function cmdHelpBuild(s: State, ids: number[], bid: number) {
  for (const u of mine(s, ids)) if (u.kind === 'worker') { u.order = { t: 'build', id: bid }; stopMoving(u); }
}

/** Right-click: attack, gather, help build, drop off, or walk, depending on what is under the pointer. */
export function cmdSmart(s: State, ids: number[], x: number, y: number) {
  const us = mine(s, ids);
  if (!us.length) return 'none';
  const team = us[0].team;
  const e = entAt(s, x, y, 6);
  if (e && !e.dead && hostile(team, e.team) && (team !== PLAYER || visibleTo0(s, e.x, e.y) || (!e.unit && e.seen))) {
    const fighters = us.filter((u) => canFight(u));
    cmdAttack(s, (fighters.length ? fighters : us).map((u) => u.id), e.id);
    return 'attack';
  }
  const workers = us.filter((u) => u.kind === 'worker');
  const others = us.filter((u) => u.kind !== 'worker');
  let did = 'move';
  if (e && !e.unit && e.team === team && workers.length) {
    if (!e.done) { cmdHelpBuild(s, workers.map((u) => u.id), e.id); did = 'build'; }
    else if (BUILDINGS[e.kind].drop && workers.some((u) => u.carry > 0)) { cmdReturn(s, workers.map((u) => u.id)); did = 'gather'; }
    else cmdMove(s, workers.map((u) => u.id), x, y, false);
  } else if (workers.length) {
    const tx = tileOf(x), ty = tileOf(y);
    const v = tx >= 0 && ty >= 0 && tx < s.map.w && ty < s.map.h ? s.map.t[ty * s.map.w + tx] : -1;
    if (isRes(v) && (team !== PLAYER || s.vis[ty * s.map.w + tx] > 0 || s.revealAll)) { cmdGather(s, workers.map((u) => u.id), tx, ty); did = 'gather'; }
    else cmdMove(s, workers.map((u) => u.id), x, y, false);
  }
  if (others.length) cmdMove(s, others.map((u) => u.id), x, y, false);
  return did;
}

export function canAfford(s: State, team: number, c: Cost) {
  const r = s.players[team].res;
  return r.food >= c.food && r.wood >= c.wood;
}
function pay(s: State, team: number, c: Cost) {
  const r = s.players[team].res;
  r.food -= c.food;
  r.wood -= c.wood;
}
function refund(s: State, team: number, c: Cost) {
  const r = s.players[team].res;
  r.food += c.food;
  r.wood += c.wood;
}

export function hasBuilt(s: State, team: number, kind: BKind) {
  return s.blds.some((b) => b.team === team && b.kind === kind && b.done && !b.dead);
}

export function placeOk(s: State, team: number, kind: BKind, tx: number, ty: number): boolean {
  const n = BUILDINGS[kind].size;
  for (let y = ty; y < ty + n; y++) for (let x = tx; x < tx + n; x++) {
    if (!free(s, x, y)) return false;
    if (team === PLAYER && !s.revealAll && s.vis[y * s.map.w + x] === 0) return false;
  }
  // Not on top of an enemy.
  for (const u of unitsNear(s, (tx + n / 2) * TILE, (ty + n / 2) * TILE, n * 24)) {
    if (hostile(team, u.team) && u.x > tx * TILE && u.x < (tx + n) * TILE && u.y > ty * TILE && u.y < (ty + n) * TILE) return false;
  }
  return true;
}

export function buildWhy(s: State, team: number, kind: BKind): string | null {
  const d = BUILDINGS[kind];
  if (d.needs && !hasBuilt(s, team, d.needs)) return `Needs a ${BUILDINGS[d.needs].name}`;
  if (!canAfford(s, team, d.cost)) return 'Not enough ' + (s.players[team].res.wood < d.cost.wood ? 'alloy' : 'crystal');
  return null;
}

export function cmdBuild(s: State, ids: number[], kind: BKind, tx: number, ty: number): Bld | null {
  const us = mine(s, ids).filter((u) => u.kind === 'worker');
  if (!us.length) return null;
  const team = us[0].team;
  if (buildWhy(s, team, kind) || !placeOk(s, team, kind, tx, ty)) return null;
  pay(s, team, BUILDINGS[kind].cost);
  const b = addBld(s, team, kind, tx, ty, false);
  cmdHelpBuild(s, us.map((u) => u.id), b.id);
  return b;
}

/** Knock down a half-built building and get the cost back. */
export function cmdCancelBuild(s: State, bid: number) {
  const b = s.byId.get(bid);
  if (!b || b.unit || b.done || b.dead) return;
  refund(s, b.team, BUILDINGS[b.kind].cost);
  b.dead = true;
}

export function trainWhy(s: State, b: Bld, kind: UnitKind): string | null {
  const d = UNITS[kind];
  if (!b.done) return 'Still being built';
  if (d.needs && !hasBuilt(s, b.team, d.needs)) return `Needs a ${BUILDINGS[d.needs].name}`;
  if (b.queue.length >= 5) return 'Queue is full';
  if (kind === 'fox') {
    if (!s.heroOk) return 'Not in this mission';
    if (s.units.some((u) => u.team === b.team && u.kind === 'fox' && !u.dead) || s.blds.some((x) => x.team === b.team && x.queue.some((q) => q.kind === 'fox'))) return 'Only one flagship';
  }
  if (!canAfford(s, b.team, d.cost)) return 'Not enough ' + (s.players[b.team].res.food < d.cost.food ? 'crystal' : 'alloy');
  const sp = supply(s, b.team);
  if (sp.used + d.supply > sp.cap) return sp.cap >= s.supplyCap ? 'Your fleet is as big as it can get' : 'Build more Habitats';
  return null;
}

export function cmdTrain(s: State, bid: number, kind: UnitKind): boolean {
  const b = s.byId.get(bid);
  if (!b || b.unit || b.dead || !BUILDINGS[b.kind].trains.includes(kind)) return false;
  if (trainWhy(s, b, kind)) return false;
  pay(s, b.team, UNITS[kind].cost);
  const fast = (b.kind === 'den' || b.kind === 'dock') && b.level > 1 ? 0.65 : 1;
  b.queue.push({ kind, tech: false, t: 0, total: UNITS[kind].time * fast, cost: { ...UNITS[kind].cost } });
  return true;
}

/** The level a research would reach if started now (counting any already queued). */
export function nextTechLevel(s: State, team: number, id: TechId): number {
  let queued = 0;
  for (const x of s.blds) if (x.team === team && !x.dead) for (const q of x.queue) if (q.kind === id) queued++;
  return techLevel(s, team, id) + queued + 1;
}
export function techWhy(s: State, b: Bld, id: TechId): string | null {
  if (!b.done) return 'Still being built';
  const lv = nextTechLevel(s, b.team, id);
  if (techLevel(s, b.team, id) >= TECHS[id].max) return 'Done';
  if (lv > TECHS[id].max) return 'Being researched';
  if (b.queue.length >= 5) return 'Queue is full';
  const c = techCost(id, lv);
  if (!canAfford(s, b.team, c)) return 'Not enough ' + (s.players[b.team].res.food < c.food ? 'crystal' : 'alloy');
  return null;
}
export function cmdResearch(s: State, bid: number, id: TechId): boolean {
  const b = s.byId.get(bid);
  if (!b || b.unit || b.dead || !BUILDINGS[b.kind].techs.includes(id) || techWhy(s, b, id)) return false;
  const lv = nextTechLevel(s, b.team, id);
  const c = techCost(id, lv);
  pay(s, b.team, c);
  b.queue.push({ kind: id, tech: true, t: 0, total: techTime(id, lv), cost: c });
  return true;
}

/** Why a station can't be upgraded right now, or null if it can. */
export function upgradeWhy(s: State, b: Bld): string | null {
  const ups = UPGRADES[b.kind];
  if (!ups) return 'No upgrades';
  const next = ups[b.level - 1];
  if (!next) return 'Fully upgraded';
  if (!b.done) return 'Still being built';
  if (b.queue.some((q) => q.up)) return 'Being upgraded';
  if (b.queue.length >= 5) return 'Queue is full';
  if (next.needs && !hasBuilt(s, b.team, next.needs)) return `Needs a ${BUILDINGS[next.needs].name}`;
  if (!canAfford(s, b.team, next.cost)) return 'Not enough ' + (s.players[b.team].res.food < next.cost.food ? 'crystal' : 'alloy');
  return null;
}
export function cmdUpgrade(s: State, bid: number): boolean {
  const b = s.byId.get(bid);
  if (!b || b.unit || b.dead || upgradeWhy(s, b)) return false;
  const next = UPGRADES[b.kind]![b.level - 1];
  pay(s, b.team, next.cost);
  b.queue.push({ kind: 'up', tech: true, up: true, t: 0, total: next.time, cost: { ...next.cost } });
  return true;
}

export function cmdCancel(s: State, bid: number, index = -1) {
  const b = s.byId.get(bid);
  if (!b || b.unit || !b.queue.length) return;
  const i = index < 0 ? b.queue.length - 1 : index;
  const [q] = b.queue.splice(i, 1);
  if (q) refund(s, b.team, q.cost);
}

export function cmdRally(s: State, bid: number, x: number, y: number) {
  const b = s.byId.get(bid);
  if (b && !b.unit) b.rally = { x, y };
}

export const RALLY_CD = 45;
export function cmdAbility(s: State, id: number): boolean {
  const u = s.byId.get(id);
  if (!u || !u.unit || u.kind !== 'fox' || u.abilityCd > s.time) return false;
  u.abilityCd = s.time + RALLY_CD;
  for (const o of unitsNear(s, u.x, u.y, 230)) if (o.team === u.team) o.buff = s.time + 10;
  s.fx.push({ x: u.x, y: u.y, t: 0, life: 0.8, kind: 'ring', color: '#ffd54a', r: 230 });
  s.events.push({ t: 'rally', x: u.x, y: u.y, team: u.team });
  return true;
}

// ---------- one tick ----------
export function step(s: State) {
  s.tick++;
  s.time += DT;
  s.pathsThisTick = 0;
  for (const u of s.units) { u.px = u.x; u.py = u.y; }
  rebuildHash(s);
  s.heroes = s.units.filter((u) => u.kind === 'fox' && !u.dead);
  s.regen = s.players.map((p) => p.techs.includes('nanites'));
  for (const u of s.units) if (!u.dead) updateUnit(s, u);
  separate(s);
  for (const b of s.blds) if (!b.dead) updateBld(s, b);
  updateShots(s);
  for (const f of s.fx) f.t += DT;
  s.fx = s.fx.filter((f) => f.t < f.life);
  if (s.units.some((u) => u.dead)) s.units = s.units.filter((u) => {
    if (u.dead) s.byId.delete(u.id);
    return !u.dead;
  });
  if (s.blds.some((b) => b.dead)) {
    s.blds = s.blds.filter((b) => {
      if (!b.dead) return true;
      s.byId.delete(b.id);
      for (let y = b.ty; y < b.ty + b.size; y++) for (let x = b.tx; x < b.tx + b.size; x++) s.occ[y * s.map.w + x] = 0;
      s.mapDirty = true;
      return false;
    });
  }
  if (s.tick % 6 === 0) updateVision(s);
}

export function teamAlive(s: State, team: number): boolean {
  return s.blds.some((b) => b.team === team && !b.dead);
}
