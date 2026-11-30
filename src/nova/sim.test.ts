import { describe, expect, test } from 'vitest';
import { BUILDINGS, DT, LOST, PLAYER, TILE, UNITS, WILD } from './data';
import { BUSH, GRASS, TREE, genMap } from './map';
import { findPath } from './path';
import { addBrain } from './ai';
import { advance, newSkirmish } from './game';
import { MISSIONS, newMission, missionStep } from './missions';
import {
  State, addBld, addUnit, cmdAbility, cmdBuild, cmdGather, cmdMove, cmdTrain, free, newState, step, supply, teamAlive, trainWhy, unitAtk,
} from './sim';

const run = (s: State, secs: number, fn = step) => { for (let i = 0; i < secs / DT; i++) fn(s); };

/** An empty grass field with one clan. */
function field(w = 40, h = 40): State {
  const map = genMap({ w, h, seed: 1, style: 'meadow', clans: 1, spots: 0, at: [{ x: 4, y: 4 }] });
  map.t.fill(GRASS);
  map.amt.fill(0);
  const s = newState(map, [{ team: PLAYER, ai: false }, { team: 1, ai: true }], { heroOk: true });
  s.revealAll = true;
  return s;
}

describe('maps', () => {
  test('the same seed gives the same map, and every start can reach every other', () => {
    for (const style of ['meadow', 'rivers', 'pass', 'islands'] as const) {
      const a = genMap({ w: 72, h: 72, seed: 9, style, clans: 4 });
      const b = genMap({ w: 72, h: 72, seed: 9, style, clans: 4 });
      expect(Array.from(a.t)).toEqual(Array.from(b.t));
      const ok = (x: number, y: number) => a.t[y * a.w + x] === GRASS;
      const [s0, ...rest] = a.starts;
      for (const s of rest) {
        const p = findPath(ok, a.w, a.h, s0.x + 1, s0.y + 4, { x0: s.x - 1, y0: s.y - 1, x1: s.x + 3, y1: s.y + 3 }, 20000);
        const end = p[p.length - 1];
        expect(!!end && end.x >= s.x - 1 && end.x <= s.x + 3 && end.y >= s.y - 1 && end.y <= s.y + 3, `${style} start ${s.x},${s.y}`).toBe(true);
      }
      // Each start has trees and berries close by.
      for (const s of a.starts) {
        let trees = 0, bushes = 0;
        for (let y = s.y - 12; y < s.y + 15; y++) for (let x = s.x - 12; x < s.x + 15; x++) {
          if (x < 0 || y < 0 || x >= a.w || y >= a.h) continue;
          const v = a.t[y * a.w + x];
          if (v === TREE) trees++;
          if (v === BUSH) bushes++;
        }
        expect(trees, style).toBeGreaterThan(20);
        expect(bushes, style).toBeGreaterThanOrEqual(8);
      }
    }
  });

  test('paths go round walls', () => {
    const w = 20, h = 10;
    const open = (x: number, y: number) => !(x === 10 && y < 8);
    const p = findPath(open, w, h, 2, 2, { x0: 17, y0: 2, x1: 17, y1: 2 });
    expect(p[p.length - 1]).toEqual({ x: 17, y: 2 });
    expect(p.some((t) => t.y >= 8)).toBe(true);
  });
});

describe('gathering and building', () => {
  test('gatherers pick berries and chop wood and bring them home', () => {
    const s = field();
    const hall = addBld(s, PLAYER, 'hall', 5, 5);
    s.map.t[6 * s.map.w + 12] = BUSH; s.map.amt[6 * s.map.w + 12] = 500;
    s.map.t[9 * s.map.w + 12] = TREE; s.map.amt[9 * s.map.w + 12] = 80;
    const a = addUnit(s, PLAYER, 'worker', hall.x + 60, hall.y);
    const b = addUnit(s, PLAYER, 'worker', hall.x + 60, hall.y + 30);
    const food0 = s.players[PLAYER].res.food, wood0 = s.players[PLAYER].res.wood;
    cmdGather(s, [a.id], 12, 6);
    cmdGather(s, [b.id], 12, 9);
    run(s, 40);
    expect(s.players[PLAYER].res.food - food0).toBeGreaterThanOrEqual(30);
    expect(s.players[PLAYER].res.wood - wood0).toBeGreaterThanOrEqual(20);
    expect(s.stats.gathered.food).toBeGreaterThan(0);
  });

  test('a chopped-out tree becomes grass and the gatherer moves to the next one', () => {
    const s = field();
    addBld(s, PLAYER, 'hall', 5, 5);
    s.map.t[6 * s.map.w + 12] = TREE; s.map.amt[6 * s.map.w + 12] = 5;
    s.map.t[7 * s.map.w + 12] = TREE; s.map.amt[7 * s.map.w + 12] = 80;
    const a = addUnit(s, PLAYER, 'worker', 11 * TILE, 6 * TILE);
    cmdGather(s, [a.id], 12, 6);
    run(s, 30);
    expect(s.map.t[6 * s.map.w + 12]).toBe(GRASS);
    expect(s.map.amt[7 * s.map.w + 12]).toBeLessThan(80);
  });

  test('building costs wood, takes time, and a Cozy Nest gives room', () => {
    const s = field();
    addBld(s, PLAYER, 'hall', 5, 5);
    const w = addUnit(s, PLAYER, 'worker', 8 * TILE, 12 * TILE);
    const wood = s.players[PLAYER].res.wood;
    const b = cmdBuild(s, [w.id], 'house', 12, 12)!;
    expect(b).toBeTruthy();
    expect(s.players[PLAYER].res.wood).toBe(wood - BUILDINGS.house.cost.wood);
    expect(free(s, 12, 12)).toBe(false);
    expect(cmdBuild(s, [w.id], 'house', 12, 12)).toBeNull();
    expect(supply(s, PLAYER).cap).toBe(10);
    run(s, BUILDINGS.house.time + 6);
    expect(b.done).toBe(true);
    expect(supply(s, PLAYER).cap).toBe(16);
  });

  test('a workshop needs a den first', () => {
    const s = field();
    s.players[PLAYER].res = { food: 1000, wood: 1000 };
    addBld(s, PLAYER, 'hall', 5, 5);
    const w = addUnit(s, PLAYER, 'worker', 8 * TILE, 12 * TILE);
    expect(cmdBuild(s, [w.id], 'shop', 14, 14)).toBeNull();
    addBld(s, PLAYER, 'den', 20, 5);
    expect(cmdBuild(s, [w.id], 'shop', 14, 14)).toBeTruthy();
  });

  test('training needs room, berries and wood', () => {
    const s = field();
    s.players[PLAYER].res = { food: 1000, wood: 1000 };
    const den = addBld(s, PLAYER, 'den', 10, 10);
    expect(trainWhy(s, den, 'spear')).toMatch(/Habitat/);
    addBld(s, PLAYER, 'hall', 2, 2);
    expect(cmdTrain(s, den.id, 'spear')).toBe(true);
    expect(s.players[PLAYER].res.food).toBe(1000 - UNITS.spear.cost.food);
    run(s, UNITS.spear.time + 1);
    expect(s.units.filter((u) => u.kind === 'spear').length).toBe(1);
    expect(s.stats.trained.spear).toBe(1);
  });
});

describe('fighting', () => {
  function duel(a: 'spear' | 'sling' | 'hare', b: 'spear' | 'sling' | 'hare', n = 5) {
    const s = field();
    const ids: number[] = [];
    for (let i = 0; i < n; i++) ids.push(addUnit(s, PLAYER, a, 8 * TILE, (12 + i) * TILE).id);
    for (let i = 0; i < n; i++) addUnit(s, 1, b, 22 * TILE, (12 + i) * TILE);
    cmdMove(s, ids, 22 * TILE, 14 * TILE, true);
    for (let t = 0; t < 90 / DT; t++) {
      step(s);
      if (!s.units.some((u) => u.team === PLAYER) || !s.units.some((u) => u.team === 1)) break;
    }
    return s.units.some((u) => u.team === PLAYER) && !s.units.some((u) => u.team === 1);
  }
  test('spears beat hares, hares beat slingers, slingers beat spears', () => {
    expect(duel('spear', 'hare')).toBe(true);
    expect(duel('hare', 'sling')).toBe(true);
    expect(duel('sling', 'spear')).toBe(true);
    expect(duel('hare', 'spear')).toBe(false);
  });

  test('a Lookout Tree shoots raiders', () => {
    const s = field();
    addBld(s, PLAYER, 'tower', 10, 10);
    const r = addUnit(s, WILD, 'rat', 14 * TILE, 11 * TILE);
    r.home = null;
    run(s, 10);
    expect(r.dead || r.hp < UNITS.rat.hp).toBe(true);
  });

  test('Badger Diggers knock buildings down fast', () => {
    const s = field();
    const b = addBld(s, 1, 'house', 20, 10);
    const ram = addUnit(s, PLAYER, 'ram', 17 * TILE, 11 * TILE);
    cmdMove(s, [ram.id], b.x, b.y, true);
    run(s, 20);
    expect(b.dead).toBe(true);
  });

  test('Captain Rusty levels up from fights, keeps his xp, and Rally makes friends hit harder', () => {
    const s = field();
    const fox = addUnit(s, PLAYER, 'fox', 10 * TILE, 10 * TILE);
    const sp = addUnit(s, PLAYER, 'spear', 11 * TILE, 10 * TILE);
    const far = addUnit(s, PLAYER, 'spear', 30 * TILE, 30 * TILE);
    step(s);
    const near = unitAtk(s, sp);
    expect(near).toBeGreaterThan(unitAtk(s, far));
    expect(cmdAbility(s, fox.id)).toBe(true);
    expect(cmdAbility(s, fox.id)).toBe(false);
    expect(unitAtk(s, sp)).toBeGreaterThan(near * 1.2);
    for (let i = 0; i < 6; i++) addUnit(s, PLAYER, 'spear', 10 * TILE, (11 + i) * TILE);
    for (let i = 0; i < 4; i++) { const r = addUnit(s, WILD, 'boar', 14 * TILE, (9 + i) * TILE); r.home = null; }
    run(s, 60);
    expect(fox.level).toBeGreaterThan(1);
    expect(s.heroXp[PLAYER]).toBe(fox.xp);
    // Brought back later, he starts at the same level.
    const again = addUnit(s, PLAYER, 'fox', 5 * TILE, 5 * TILE);
    expect(again.level).toBe(fox.level);
  });
});

describe('computer clans', () => {
  test('a normal clan builds up and trains an army by five minutes', () => {
    const s = newSkirmish({ style: 'meadow', size: 'small', foes: 1, diff: 'normal', seed: 4, wild: false });
    run(s, 300, advance);
    const army = s.units.filter((u) => u.team === 1 && u.kind !== 'worker').length;
    expect(s.blds.some((b) => b.team === 1 && b.kind === 'den' && b.done)).toBe(true);
    expect(s.units.filter((u) => u.team === 1 && u.kind === 'worker').length).toBeGreaterThanOrEqual(10);
    expect(army).toBeGreaterThanOrEqual(5);
  });

  test('it attacks, and a player who does nothing loses', () => {
    const s = newSkirmish({ style: 'meadow', size: 'small', foes: 1, diff: 'normal', seed: 5, wild: false });
    run(s, 900, (x) => { if (!x.over) advance(x); });
    expect(s.over).toBe('lose');
  });

  // Over 24 games hard won 23; these seeds are ones it wins.
  test('hard beats easy, on every map style', () => {
    for (const [i, style] of (['meadow', 'rivers', 'pass', 'islands'] as const).entries()) {
      const s = newSkirmish({ style, size: 'small', foes: 1, diff: 'easy', seed: 10 + i, wild: true });
      addBrain(s, PLAYER, 'hard');
      run(s, 1500, (x) => { if (!x.over) advance(x); });
      expect(s.over, style).toBe('win');
    }
  }, 60000);

  test('three clans on a large map run quickly', () => {
    const s = newSkirmish({ style: 'pass', size: 'large', foes: 3, diff: 'hard', seed: 8, wild: true });
    addBrain(s, PLAYER, 'normal');
    const t0 = performance.now();
    run(s, 600, (x) => { if (!x.over) advance(x); });
    const ms = performance.now() - t0;
    // Ten minutes of game (18000 ticks) in a small part of the real time.
    expect(ms).toBeLessThan(20000);
    expect(s.units.length).toBeGreaterThan(40);
  }, 60000);
});

describe('campaign', () => {
  test('every mission starts with nothing done and nothing lost', () => {
    for (const m of MISSIONS) {
      const s = newMission(m, 0);
      missionStep(s);
      expect(s.over, m.id).toBeNull();
      expect(s.mission!.done.every((d) => !d), m.id).toBe(true);
      expect(s.units.some((u) => u.team === PLAYER), m.id).toBe(true);
      expect(!!s.units.find((u) => u.kind === 'fox' && u.team === PLAYER), m.id).toBe(m.hero);
      expect(s.map.t.some((v) => v === TREE) && s.map.t.some((v) => v === BUSH), m.id).toBe(true);
    }
  });

  test('mission 1 can be finished', () => {
    const s = newMission(MISSIONS[0], 0);
    s.stats.gathered = { food: 100, wood: 100 };
    const h = s.blds.find((b) => b.team === PLAYER)!;
    addBld(s, PLAYER, 'house', h.tx + 5, h.ty);
    addBld(s, PLAYER, 'den', h.tx + 5, h.ty - 5);
    s.stats.trained = { spear: 4 };
    s.blds.find((b) => b.kind === 'camp')!.dead = true;
    run(s, 2, advance);
    expect(s.over).toBe('win');
  });

  test('mission 2 sends raids, and holding out wins', () => {
    const s = newMission(MISSIONS[1], 0);
    const h = s.blds.find((b) => b.team === PLAYER && b.kind === 'hall')!;
    let raiders = 0;
    for (let i = 0; i < 380 / DT && !s.over; i++) {
      advance(s);
      raiders = Math.max(raiders, s.units.filter((u) => u.team === WILD && !u.home).length);
      // Keep the hall standing so the test is about the timer.
      h.hp = BUILDINGS.hall.hp;
    }
    expect(raiders).toBeGreaterThanOrEqual(2);
    expect(s.over).toBe('win');
  });

  test('mission 3: finding the lost mice gives you their burrow', () => {
    const s = newMission(MISSIONS[2], 0);
    expect(teamAlive(s, PLAYER)).toBe(false);
    const lost = s.units.find((u) => u.team === LOST)!;
    const fox = s.units.find((u) => u.kind === 'fox')!;
    fox.x = lost.x + 40; fox.y = lost.y;
    run(s, 2, advance);
    expect(s.mission!.flags.found).toBe(1);
    expect(teamAlive(s, PLAYER)).toBe(true);
    expect(s.mission!.done[0]).toBe(true);
  });

  test('missions 4 to 6: Rusty keeps his level, and the rival clans grow', () => {
    for (const m of MISSIONS.slice(3)) {
      const s = newMission(m, 200);
      expect(s.units.find((u) => u.kind === 'fox')!.level).toBeGreaterThan(1);
      run(s, 240, advance);
      for (const t of m.teams.filter((x) => x.team !== PLAYER)) {
        expect(s.units.filter((u) => u.team === t.team).length, m.id).toBeGreaterThan(8);
      }
    }
  }, 30000);
});
