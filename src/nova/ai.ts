// Nova Frontier: the computer fleets. They gather, build, train, defend and attack using the same orders as the player.
import { BKind, BUILDINGS, PLAYER, TILE, TechId, UnitKind, WILD } from './data';
import { Pt } from './map';
import {
  Bld, Brain, State, Unit, buildWhy, cmdBuild, cmdGather, cmdHelpBuild, cmdMove, cmdResearch, cmdTrain, free, hostile,
  nearestRes, placeOk, supply, techWhy, teamAlive, tileOf, trainWhy,
  cmdUpgrade, upgradeWhy,
} from './sim';

export type Diff = Brain['diff'];

export const DIFFS: Record<Diff, { workers: number; first: number; wave: number; gap: number; gather: number; towers: number; label: string }> = {
  easy: { workers: 9, first: 420, wave: 4, gap: 260, gather: 0.8, towers: 0, label: 'Easy' },
  normal: { workers: 13, first: 300, wave: 7, gap: 200, gather: 1, towers: 1, label: 'Normal' },
  hard: { workers: 17, first: 220, wave: 9, gap: 160, gather: 1.25, towers: 2, label: 'Hard' },
};

export function addBrain(s: State, team: number, diff: Diff, opts: { firstAttack?: number; hold?: boolean } = {}): Brain {
  const D = DIFFS[diff];
  const b: Brain = { team, diff, next: 1 + team * 0.3, attackAt: opts.firstAttack ?? D.first, wave: D.wave, attacking: false, target: 0, builds: 0, hold: !!opts.hold };
  s.players[team].gather = D.gather;
  s.players[team].ai = true;
  s.brains.push(b);
  return b;
}

export function aiStep(s: State) {
  for (const b of s.brains) {
    if (s.time < b.next) continue;
    b.next = s.time + 1;
    if (!teamAlive(s, b.team)) continue;
    think(s, b);
  }
}

const isArmy = (u: Unit) => u.kind !== 'worker' && u.kind !== 'fox' && u.kind !== 'fighter' && u.kind !== 'scout';

function think(s: State, br: Brain) {
  const team = br.team;
  const D = DIFFS[br.diff];
  const p = s.players[team];
  const units = s.units.filter((u) => u.team === team && !u.dead);
  const workers = units.filter((u) => u.kind === 'worker');
  const army = units.filter(isArmy);
  const blds = s.blds.filter((b) => b.team === team && !b.dead);
  const halls = blds.filter((b) => b.kind === 'hall' && b.done);
  const home: Pt = halls[0] ?? blds[0];
  if (!home) return;
  const count = (k: BKind) => blds.filter((b) => b.kind === k).length;
  const sp = supply(s, team);

  // Finish anything left half built.
  for (const b of blds) {
    if (b.done) continue;
    const busy = workers.some((w) => w.order.t === 'build' && w.order.id === b.id);
    if (!busy) {
      const w = pickWorker(workers, b);
      if (w) cmdHelpBuild(s, [w.id], b.id);
    }
  }

  // Gatherers: keep about half on berries and half on wood.
  let onFood = workers.filter((w) => w.carryRes === 'food' && (w.order.t === 'gather' || w.order.t === 'ret')).length;
  let onWood = workers.filter((w) => w.carryRes === 'wood' && (w.order.t === 'gather' || w.order.t === 'ret')).length;
  for (const w of workers) {
    if (w.order.t !== 'idle') continue;
    const lean = p.res.wood > p.res.food + 300 ? 'food' : p.res.food > p.res.wood + 300 ? 'wood' : null;
    const res = lean ?? (onFood <= onWood * (s.time < 240 ? 1.2 : 1) ? 'food' : 'wood');
    const from = { x: tileOf(home.x), y: tileOf(home.y) };
    const n = nearestRes(s, from.x, from.y, res, 30) ?? nearestRes(s, from.x, from.y, res === 'food' ? 'wood' : 'food', 30);
    if (n) {
      cmdGather(s, [w.id], n.x, n.y);
      if (res === 'food') onFood++; else onWood++;
    }
  }

  // Move a gatherer across when one pile is far bigger than the other.
  if (s.tick % 150 < 30) {
    const short = p.res.wood > p.res.food + 500 ? 'food' : p.res.food > p.res.wood + 500 ? 'wood' : null;
    if (short) {
      const w = workers.find((x) => x.order.t === 'gather' && x.carryRes !== short && x.carry === 0);
      const n = nearestRes(s, tileOf(home.x), tileOf(home.y), short, 30);
      if (w && n) cmdGather(s, [w.id], n.x, n.y);
    }
  }

  // More gatherers.
  const wantWorkers = Math.min(D.workers + Math.floor(s.time / 240), D.workers + 6);
  for (const h of halls) {
    if (workers.length + h.queue.length < wantWorkers && h.queue.length < 2 && !trainWhy(s, h, 'worker')) cmdTrain(s, h.id, 'worker');
  }

  // Room for more critters.
  const building = (k: BKind) => blds.some((b) => b.kind === k && !b.done);
  // With no limit the computer still stops growing at 200 crew, so games stay smooth.
  if (sp.cap < Math.min(s.supplyCap, 200) && sp.cap - sp.used <= 4 + Math.floor(sp.cap / 15) && !building('house')) tryBuild(s, br, 'house', home, workers);

  // Build order.
  if (count('den') === 0 && (workers.length >= 7 || s.time > 100)) tryBuild(s, br, 'den', home, workers);
  else if (count('den') >= 1 && count('tower') < D.towers && s.time > 200) tryBuild(s, br, 'tower', towardEnemy(s, team, home), workers);
  else if (count('den') >= 1 && count('shop') === 0 && s.time > 330) tryBuild(s, br, 'shop', home, workers);
  else if (count('shop') >= 1 && count('dock') === 0 && br.diff !== 'easy' && s.time > 560 && p.res.wood > 250) tryBuild(s, br, 'dock', home, workers);
  else if (count('den') < (br.diff === 'easy' ? 2 : 3) && s.time > 420 && p.res.wood > 400 && p.res.food > 300 && !building('den')) tryBuild(s, br, 'den', home, workers);
  // A storehouse by the wood once the near trees are gone.
  if (count('store') < 2 && s.time > 150 && !building('store')) {
    const t = nearestRes(s, tileOf(home.x), tileOf(home.y), 'wood', 30);
    if (t && Math.hypot(t.x - tileOf(home.x), t.y - tileOf(home.y)) > 11 + count('store') * 6) {
      const drops = blds.filter((b) => BUILDINGS[b.kind].drop);
      if (!drops.some((d) => Math.hypot(tileOf(d.x) - t.x, tileOf(d.y) - t.y) < 9)) tryBuild(s, br, 'store', { x: t.x * TILE, y: t.y * TILE }, workers);
    }
  }

  // Upgrades once the army is going.
  const shop = blds.find((b) => b.kind === 'shop' && b.done);
  if (shop && ((army.length >= 5 && br.diff !== 'easy') || s.time > 700)) {
    for (const id of ['claws', 'hides', 'acorns', 'baskets', 'thrusters', 'claws', 'hides', 'fort', 'nanites'] as TechId[]) {
      if (!techWhy(s, shop, id) && p.res.food > 250 && p.res.wood > 250) { cmdResearch(s, shop.id, id); break; }
    }
  }

  // Fighters.
  const dens = blds.filter((b) => b.kind === 'den' && b.done);
  for (const d of dens) {
    if (d.queue.length >= (p.res.food > 500 ? 3 : 2)) continue;
    const k = pickKind(army);
    if (!trainWhy(s, d, k) && (workers.length >= Math.min(6, wantWorkers) || army.length < 2)) cmdTrain(s, d.id, k);
  }
  if (shop && army.length >= 8 && army.filter((u) => u.kind === 'ram').length < 2 && shop.queue.length === 0 && !trainWhy(s, shop, 'ram')) cmdTrain(s, shop.id, 'ram');
  // Big ships and repair ships later on.
  const dock = blds.find((b) => b.kind === 'dock' && b.done);
  if (dock && dock.queue.length === 0) {
    const want: UnitKind = army.filter((u) => u.kind === 'carrier').length <= army.filter((u) => u.kind === 'bomber').length ? 'carrier' : 'bomber';
    if (!trainWhy(s, dock, want) && p.res.food > 250) cmdTrain(s, dock.id, want);
  }
  const den0 = dens[0];
  if (den0 && shop && army.length >= 10 && army.filter((u) => u.kind === 'tender').length < 2 && !trainWhy(s, den0, 'tender')) cmdTrain(s, den0.id, 'tender');
  // Station upgrades once there is money to spare.
  if (br.diff !== 'easy' && s.time > 420 && p.res.food > 400 && p.res.wood > 450) {
    const order: BKind[] = ['hall', 'den', 'tower', 'house', 'hall', 'tower'];
    for (const k of order) {
      const b = blds.find((x) => x.kind === k && x.done && !upgradeWhy(s, x));
      if (b) { cmdUpgrade(s, b.id); break; }
    }
  }

  // Defend the base.
  const threats = s.units.filter((u) => !u.dead && hostile(team, u.team) && blds.some((b) => Math.hypot(b.x - u.x, b.y - u.y) < 12 * TILE));
  if (threats.length) {
    const t = threats[0];
    const free = army.filter((u) => u.order.t === 'idle' || (u.order.t === 'move' && !br.attacking));
    if (free.length) cmdMove(s, free.map((u) => u.id), t.x, t.y, true);
  }
  if (br.hold) return;

  // Attack in waves that grow each time.
  if (!br.attacking && s.time >= br.attackAt && army.length >= br.wave) {
    br.attacking = true;
    sendWave(s, br, army);
  } else if (br.attacking) {
    if (army.length <= Math.max(1, Math.floor(br.wave * 0.25))) {
      br.attacking = false;
      br.attackAt = s.time + D.gap;
      br.wave = Math.min(26, br.wave + 2);
    } else if (s.tick % 240 < 30) {
      const idle = army.filter((u) => u.order.t === 'idle');
      if (idle.length) sendWave(s, br, idle);
    }
  }
}

function pickKind(army: Unit[]): UnitKind {
  const n = (k: UnitKind) => army.filter((u) => u.kind === k).length;
  const total = army.length + 1;
  if (n('spear') / total < 0.4) return 'spear';
  if (n('sling') / total < 0.35) return 'sling';
  return 'hare';
}

function pickWorker(workers: Unit[], near: Pt): Unit | null {
  let best: Unit | null = null, bd = Infinity;
  for (const w of workers) {
    if (w.order.t === 'build') continue;
    const d = Math.hypot(w.x - near.x, w.y - near.y) + w.carry * 10;
    if (d < bd) { bd = d; best = w; }
  }
  return best;
}

function towardEnemy(s: State, team: number, home: Pt): Pt {
  const foe = s.blds.find((b) => !b.dead && hostile(team, b.team) && b.team !== WILD);
  if (!foe) return home;
  const dx = foe.x - home.x, dy = foe.y - home.y;
  const d = Math.hypot(dx, dy) || 1;
  return { x: home.x + (dx / d) * 6 * TILE, y: home.y + (dy / d) * 6 * TILE };
}

/** A spot near `near` that leaves a walkway all round and doesn't block trees or bushes. */
export function findSpot(s: State, team: number, kind: BKind, near: Pt): Pt | null {
  const n = BUILDINGS[kind].size;
  const cx = tileOf(near.x) - Math.floor(n / 2), cy = tileOf(near.y) - Math.floor(n / 2);
  for (let r = 2; r <= 16; r++) {
    const cands: Pt[] = [];
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      cands.push({ x: cx + dx, y: cy + dy });
    }
    // Same order every time for the same map, but not always the same corner first.
    const rot = (team * 7 + r * 3) % (cands.length || 1);
    for (let i = 0; i < cands.length; i++) {
      const c = cands[(i + rot) % cands.length];
      if (!placeOk(s, team, kind, c.x, c.y)) continue;
      let ok = true;
      for (let y = c.y - 1; y <= c.y + n && ok; y++) for (let x = c.x - 1; x <= c.x + n; x++) {
        const edge = x === c.x - 1 || y === c.y - 1 || x === c.x + n || y === c.y + n;
        if (!edge) continue;
        if (x < 0 || y < 0 || x >= s.map.w || y >= s.map.h) continue;
        if (!free(s, x, y)) { ok = false; break; }
      }
      if (ok) return c;
    }
  }
  return null;
}

function tryBuild(s: State, br: Brain, kind: BKind, near: Pt, workers: Unit[]): Bld | null {
  if (buildWhy(s, br.team, kind)) return null;
  const spot = findSpot(s, br.team, kind, near);
  if (!spot) return null;
  const w = pickWorker(workers, { x: spot.x * TILE, y: spot.y * TILE });
  if (!w) return null;
  const b = cmdBuild(s, [w.id], kind, spot.x, spot.y);
  if (b) br.builds++;
  return b;
}

function sendWave(s: State, br: Brain, army: Unit[]) {
  const cx = army.reduce((a, u) => a + u.x, 0) / army.length;
  const cy = army.reduce((a, u) => a + u.y, 0) / army.length;
  // Go for the nearest enemy building (the player's clan first), or its critters if it has none left.
  let best: Pt | null = null, bd = Infinity;
  for (const b of s.blds) {
    if (b.dead || !hostile(br.team, b.team) || b.team === WILD) continue;
    const d = Math.hypot(b.x - cx, b.y - cy) - (b.team === PLAYER ? 400 : 0);
    if (d < bd) { bd = d; best = b; }
  }
  if (!best) {
    const u = s.units.find((x) => !x.dead && x.team === PLAYER);
    if (u) best = u;
  }
  if (!best) return;
  cmdMove(s, army.map((u) => u.id), best.x, best.y, true);
}

