import { describe, expect, it } from 'vitest';
import { canTier, H, JELLY, MAPS, rbe, statLine, statsFor, TOWERS, W, WIN_ROUND, type MapDef, type TowerId } from './data';
import { COMBOS, dailyFor, makeOffer, newRun, streak, todayKey, weatherFor } from './extras';
import { decode, encode, extend, problems, toMap } from './mapkit';
import { bossesFor, budget, roundRbe, roundSpawns } from './rounds';
import {
  ALL_IDS, ATTACK_IDS, canCast, cast, chooseCard, choosePerk, collect, distToPath, hurt, load, newGame, perkOffer, place, placeProblem, pointAt,
  save, sell, sellValue, speedOf, startRound, step, towerCost, upgrade, upgradeCost, type Jelly, type State,
} from './sim';

const meadow = MAPS[0];
const byId = (id: string) => MAPS.find((m) => m.id === id)!;

function playRound(s: State): void {
  startRound(s);
  for (let i = 0; i < 60 * 600 && s.inRound; i++) step(s);
}

const jelly = (kind: Jelly['kind'], d = 300, id = 9999): Jelly => ({
  id, kind, hp: JELLY[kind].hp, p: 0, d, x: 0, y: 0, slow: 0, slowUntil: 0, burnUntil: 0, burnNext: 0, burnDmg: 0, brittleUntil: 0, dead: false,
  shield: !!JELLY[kind].shield, touch: 0, next: 0, underUntil: 0, froze: false,
});

/** Best open spot for a tower: as much path in reach as possible. */
function bestSpot(s: State, kind: TowerId, reach: number): [number, number] | null {
  let best: [number, number] | null = null;
  let bestScore = -1;
  for (let x = 30; x < W; x += 20)
    for (let y = 30; y < H; y += 20) {
      if (placeProblem(s, kind, x, y)) continue;
      let score = 0;
      for (const p of s.paths)
        for (let d = 0; d < p.len; d += 25) {
          const q = pointAt(p, d);
          if (Math.hypot(q.x - x, q.y - y) < reach) score++;
        }
      if (score > bestScore) {
        bestScore = score;
        best = [x, y];
      }
    }
  return best;
}

/** A simple player: good spots near the path, a mix of towers, upgrades when rich. */
function bot(s: State, want: TowerId[]): void {
  for (;;) {
    const kind = want[Math.min(s.towers.length, want.length - 1)];
    const nextCost = TOWERS.find((t) => t.id === kind)!.cost;
    let cheapest = Infinity;
    for (const t of s.towers) for (const p of [0, 1] as const) cheapest = Math.min(cheapest, upgradeCost(s, t, p) ?? Infinity);
    if (s.towers.length < want.length && s.cash >= nextCost && (cheapest > nextCost * 0.6 || s.towers.length < 3)) {
      const spot = bestSpot(s, kind, 110);
      if (spot && place(s, kind, spot[0], spot[1])) continue;
    }
    let pick: { t: State['towers'][0]; p: 0 | 1; c: number } | null = null;
    for (const t of s.towers)
      for (const p of [0, 1] as const) {
        const c = upgradeCost(s, t, p);
        if (c !== null && (!pick || c < pick.c)) pick = { t, p, c };
      }
    if (pick && s.cash >= pick.c) {
      upgrade(s, pick.t, pick.p);
      continue;
    }
    return;
  }
}

const CLASSIC: TowerId[] = ['frog', 'frog', 'cactus', 'crab', 'frog', 'orb', 'frost', 'owl', 'crab', 'orb', 'tree', 'crab', 'orb', 'owl'];
const NEW: TowerId[] = ['roo', 'bee', 'snail', 'dragon', 'turtle', 'hamster', 'dragon', 'bee', 'piggy', 'roo', 'dragon', 'bee'];

function playTo(map: MapDef, want: TowerId[], last = WIN_ROUND): State {
  const s = newGame(map, 'normal');
  while (!s.lost && s.round <= last) {
    bot(s, want);
    playRound(s);
  }
  return s;
}

describe('jelly siege', () => {
  it('counts layers', () => {
    expect(rbe('lime')).toBe(1);
    expect(rbe('rose')).toBe(5);
    expect(rbe('twin')).toBe(11);
    expect(rbe('iron')).toBe(23);
    expect(rbe('boss')).toBe(220 + 2 * 23 + 2 * 11);
  });

  it('a hard hit carries on into the jelly underneath', () => {
    const s = newGame(meadow, 'normal');
    s.jellies.push(jelly('aqua'));
    const cash = s.cash;
    expect(hurt(s, s.jellies[0], 2, 'sharp')).toBe(2);
    expect(s.cash).toBe(cash + 2);
    expect(s.jellies.filter((j) => !j.dead).map((j) => j.kind)).toEqual(['lime']);
  });

  it('iron jellies shrug off darts but not bombs', () => {
    const s = newGame(meadow, 'normal');
    s.jellies.push(jelly('iron'));
    expect(hurt(s, s.jellies[0], 5, 'sharp')).toBe(0);
    expect(hurt(s, s.jellies[0], 1, 'blast')).toBe(1);
    expect(s.jellies.filter((j) => !j.dead).map((j) => j.kind)).toEqual(['twin', 'twin']);
  });

  it('towers stay off every path and off each other', () => {
    const s = newGame(meadow, 'normal');
    expect(placeProblem(s, 'frog', 200, 300)).toBe('path');
    expect(place(s, 'frog', 300, 300)).not.toBeNull();
    expect(placeProblem(s, 'frog', 310, 300)).toBe('tower');
    expect(distToPath(s.paths[0], 300, 300)).toBeGreaterThan(30);
    const lagoon = newGame(byId('lagoon'), 'normal');
    expect(placeProblem(lagoon, 'frog', 150, 480)).toBe('path'); // the second path
  });

  it('upgrades: four tiers a path, only one path past tier 2', () => {
    const s = newGame(meadow, 'normal');
    s.cash = 1e6;
    const t = place(s, 'frog', 300, 300)!;
    const before = t.stats.pierce;
    expect(upgrade(s, t, 0)).toBe(true);
    expect(t.stats.pierce).toBeGreaterThan(before);
    upgrade(s, t, 0);
    upgrade(s, t, 1);
    upgrade(s, t, 1);
    expect(t.lv).toEqual([2, 2]);
    expect(upgrade(s, t, 0)).toBe(true); // path 1 goes to 3
    expect(canTier(t.lv, 1)).toBe('locked');
    expect(upgrade(s, t, 1)).toBe(false);
    expect(upgrade(s, t, 0)).toBe(true);
    expect(canTier(t.lv, 0)).toBe('max');
    expect(t.lv).toEqual([4, 2]);
    const cash = s.cash;
    sell(s, t);
    expect(s.cash).toBe(cash + sellValue(t));
  });

  it('every tower and upgrade has a name, a price and a description', () => {
    expect(TOWERS.length).toBeGreaterThanOrEqual(14);
    for (const t of TOWERS) {
      expect(t.desc.length).toBeGreaterThan(10);
      for (const path of t.paths) {
        expect(path.length).toBe(4);
        for (const u of path) {
          expect(u.desc.length).toBeGreaterThan(5);
          expect(u.cost).toBeGreaterThan(0);
        }
      }
      expect(statLine(t.id, statsFor(t.id, [4, 2])).length).toBeGreaterThan(0);
    }
    expect(TOWERS.filter((t) => t.role === 'money').length).toBeGreaterThanOrEqual(3);
  });

  it('money towers pay: trees, interest and coin bags', () => {
    const s = newGame(meadow, 'normal');
    s.cash = 5000;
    place(s, 'tree', 300, 300);
    place(s, 'piggy', 300, 370);
    const h = place(s, 'hamster', 520, 300)!;
    const before = s.cash;
    playRound(s);
    // Bags not picked up yet are still on the map; pick them all up.
    for (const c of [...s.coins]) collect(s, c.x, c.y);
    const income = 75 + Math.min(75, Math.floor(before * 0.05)) + 4 * 20;
    expect(s.cash - before).toBeGreaterThanOrEqual(income + 100); // plus the round bonus and pops
    expect(h.earned).toBe(80);
  });

  it('a Wise Turtle teaches nearby darts to break iron', () => {
    const s = newGame(meadow, 'normal');
    s.cash = 1e6;
    const f = place(s, 'frog', 300, 300)!;
    expect(f.eff.type).toBe('sharp');
    const t = place(s, 'turtle', 300, 360)!;
    upgrade(s, t, 0);
    upgrade(s, t, 0);
    expect(f.eff.type).toBe('heavy');
    expect(f.eff.range).toBeGreaterThan(f.stats.range);
  });

  it('two-path maps send jellies down both', () => {
    const s = newGame(byId('lagoon'), 'normal');
    startRound(s);
    for (let i = 0; i < 60 * 5; i++) step(s);
    expect(new Set(s.jellies.map((j) => j.p))).toEqual(new Set([0, 1]));
  });

  it('modes: one life, no money towers, double trouble', () => {
    expect(newGame(meadow, 'normal', 'sudden').lives).toBe(1);
    const nm = newGame(meadow, 'normal', 'nomoney');
    expect(placeProblem(nm, 'tree', 300, 300)).toBe('mode');
    const dbl = newGame(meadow, 'normal', 'double');
    startRound(dbl);
    expect(dbl.queue.length).toBe(roundSpawns(1).length * 2);
  });

  it('rounds get bigger, with bosses and the Jelly King at the end', () => {
    for (let n = 11; n < 60; n++) expect(budget(n)).toBeGreaterThan(budget(n - 1));
    expect(roundRbe(30)).toBeGreaterThan(roundRbe(10));
    expect(bossesFor(20)).toEqual(['boss']);
    expect(bossesFor(WIN_ROUND)).toEqual(['king']);
    for (let n = 1; n <= 60; n++) expect(roundSpawns(n).length).toBeGreaterThan(0);
    expect(roundSpawns(12)).toEqual(roundSpawns(12));
  });

  it('with no towers, jellies get through and the game is lost', () => {
    const s = newGame(meadow, 'normal');
    let n = 0;
    while (!s.lost && n++ < 20) playRound(s);
    expect(s.lost).toBe(true);
    expect(s.lives).toBe(0);
  });

  it('saves and loads between rounds, custom maps included', () => {
    const s = newGame(byId('canyon'), 'hard', 'speedy');
    const t = place(s, 'frog', 250, 300)!;
    upgrade(s, t, 1);
    const back = load(JSON.parse(JSON.stringify(save(s))));
    expect(back.towers[0].lv).toEqual([0, 1]);
    expect(back.cash).toBe(s.cash);
    expect(back.diff).toBe('hard');
    expect(back.mode).toBe('speedy');
    const mine = toMap({ id: 'cx', name: 'Mine', theme: 'lava', paths: [[[100, 100], [500, 100], [500, 500], [900, 500]]] });
    const again = load(JSON.parse(JSON.stringify(save(newGame(mine, 'easy')))));
    expect(again.map.paths).toEqual(mine.paths);
  });

  it('home-made maps: ends reach the edge, and codes go there and back', () => {
    expect(extend([[100, 100], [500, 100], [500, 560]])).toEqual([[-40, 100], [100, 100], [500, 100], [500, 560], [500, 640]]);
    const d = { id: 'x', name: 'Zig zag', theme: 'candy' as const, paths: [[[100, 100], [500, 100], [500, 500]], [[900, 80], [900, 520]]] as [number, number][][] };
    const back = decode(encode(d))!;
    expect(back.name).toBe('Zig zag');
    expect(back.theme).toBe('candy');
    expect(back.paths).toEqual(d.paths);
    expect(decode('nonsense')).toBeNull();
    expect(problems({ ...d, paths: [[[100, 100]]] }).length).toBeGreaterThan(0);
    // A playable custom map really plays.
    const s = newGame(toMap(d), 'normal');
    playRound(s);
    expect(s.round).toBe(2);
  });

  it('every built-in map plays and its paths stay apart from towers', () => {
    for (const m of MAPS) {
      const s = newGame(m, 'normal');
      expect(bestSpot(s, 'frog', 110)).not.toBeNull();
      playRound(s);
      expect(s.round, m.name).toBe(2);
    }
  });

  for (const id of ['meadow', 'canyon', 'glacier'])
    it(`a simple player gets well into ${id} on normal`, () => {
      const s = playTo(byId(id), CLASSIC);
      expect(s.round).toBeGreaterThan(byId(id).level === 'Hard' ? 15 : 25);
    }, 60000);

  it('the new towers can hold their own too', () => {
    // Past round 17, where iron jellies stop towers that can't break them.
    const s = playTo(byId('meadow'), NEW, 30);
    expect(s.round).toBeGreaterThan(18);
  }, 60000);

  // ── The extras ──

  it('spells cost jam, wait to recharge, and work', () => {
    const s = newGame(meadow, 'normal');
    startRound(s);
    expect(s.jam).toBe(1);
    expect(canCast(s, 'rush')).toBe(false); // needs 2
    s.jam = 9;
    expect(cast(s, 'rush')).toBe(true);
    expect(s.jam).toBe(7);
    expect(cast(s, 'rush')).toBe(false); // recharging
    // Big Spoon pops what is under it, iron too.
    const j = { ...jelly('iron', 200), id: s.nextId++, ...pointAt(s.paths[0], 200) };
    s.jellies.push(j);
    expect(cast(s, 'spoon', j.x, j.y)).toBe(true);
    expect(j.dead).toBe(true);
    // Toffee slows jellies on it to a quarter.
    const k = { ...jelly('lime', 400), id: s.nextId++, ...pointAt(s.paths[0], 400) };
    s.jellies.push(k);
    const before = speedOf(s, k);
    cast(s, 'toffee', k.x, k.y);
    expect(speedOf(s, k)).toBeCloseTo(before / 4);
  });

  it('jam jars are picked up as jam, not coins', () => {
    const s = newGame(meadow, 'normal');
    s.coins.push({ id: 1, x: 100, y: 100, value: 1, age: 0, jam: true });
    const cash = s.cash;
    collect(s, 100, 100);
    expect(s.jam).toBe(2);
    expect(s.cash).toBe(cash);
  });

  it('combos join towers that sit side by side', () => {
    const s = newGame(meadow, 'normal');
    s.cash = 99999;
    const frog = place(s, 'frog', 300, 300)!;
    expect(frog.eff.hitSlow).toBe(0);
    const cloud = place(s, 'frost', 340, 300)!;
    expect(s.links.length).toBe(1);
    expect(frog.combos).toContain('icedarts');
    expect(frog.eff.hitSlow).toBeGreaterThan(0);
    expect(cloud.eff.range).toBe(cloud.stats.range + 15);
    expect(s.events.some((e) => e.e === 'combo')).toBe(true);
    sell(s, cloud);
    expect(s.links.length).toBe(0);
    expect(frog.eff.hitSlow).toBe(0);
    for (const c of COMBOS) expect(c.a).not.toBe(c.b);
  });

  it('towers earn stars and pick perks', () => {
    const s = newGame(meadow, 'normal');
    const t = place(s, 'frog', 300, 300)!;
    t.pops = 149;
    for (let i = 0; i < 300 && !t.stars; i++) {
      if (!s.jellies.length) s.jellies.push({ ...jelly('lime'), id: s.nextId++, x: t.x + 30, y: t.y });
      step(s);
    }
    expect(t.stars).toBe(1);
    const offer = perkOffer(t);
    expect(offer.length).toBe(2);
    expect(choosePerk(s, t, offer[0])).toBe(true);
    expect(t.perks).toEqual([offer[0]]);
    expect(perkOffer(t).length).toBe(0);
    expect(choosePerk(s, t, offer[1])).toBe(false);
    // Perks survive a save.
    const back = load(JSON.parse(JSON.stringify(save(s))));
    expect(back.towers[0].perks).toEqual(t.perks);
    expect(back.towers[0].stars).toBe(1);
  });

  it('mirrors shrug off the first hit, ghosts hide from most towers', () => {
    const s = newGame(meadow, 'normal');
    const m = { ...jelly('mirror'), id: s.nextId++ };
    s.jellies.push(m);
    expect(hurt(s, m, 1, 'sharp')).toBe(0);
    expect(m.dead).toBe(false);
    expect(hurt(s, m, 1, 'sharp')).toBe(1);
    s.cash = 99999;
    const frog = place(s, 'frog', 300, 300)!;
    expect(frog.eff.seeGhost).toBe(false);
    place(s, 'turtle', 360, 300);
    expect(frog.eff.seeGhost).toBe(true);
  });

  it('same jellies squashed together merge into a bigger one', () => {
    const s = newGame(meadow, 'normal');
    s.jellies.push({ ...jelly('lime', 300), id: s.nextId++ }, { ...jelly('lime', 301), id: s.nextId++ });
    for (let i = 0; i < 60 * 3 && s.jellies.length > 1; i++) step(s);
    expect(s.jellies.length).toBe(1);
    expect(s.jellies[0].kind).toBe('orange');
  });

  it('the Big Wobbler dives out of reach', () => {
    const s = newGame(meadow, 'normal');
    s.inRound = true;
    s.queue = [{ t: 0, kind: 'boss' }];
    step(s);
    const boss = s.jellies.find((j) => j.kind === 'boss')!;
    expect(boss.underUntil).toBe(0);
    // Hurt it to two thirds: next step it ducks under, and hits do nothing.
    hurt(s, boss, JELLY.boss.hp / 3 + 1, 'blast');
    step(s);
    expect(boss.underUntil).toBeGreaterThan(s.t);
    const hp = boss.hp;
    expect(hurt(s, boss, 50, 'blast')).toBe(0);
    expect(boss.hp).toBe(hp);
    for (let i = 0; i < 70; i++) step(s);
    expect(boss.underUntil).toBeLessThan(s.t);
  });

  it('weather changes the game', () => {
    const night = newGame(meadow, 'normal', 'standard', { weather: 'night' });
    night.cash = 99999;
    const f = place(night, 'frog', 300, 300)!;
    expect(f.eff.range).toBeCloseTo(f.stats.range * 0.7);
    place(night, 'owl', 300, 380);
    expect(f.eff.range).toBeCloseTo(f.stats.range);
    const rain = newGame(meadow, 'normal', 'standard', { weather: 'rain' });
    const j = { ...jelly('lime'), id: 1 };
    rain.jellies.push(j);
    hurt(rain, j, 1, 'fire');
    expect(j.dead).toBe(false);
    expect(weatherFor('changing', 1, 5)).toBe('clear');
    expect(weatherFor('snow', 12, 5)).toBe('snow');
  });

  it('Jam Run: a small pool of towers, and a card every 5 rounds', () => {
    const s = newGame(meadow, 'normal', 'run', { seed: 42 });
    expect(s.run!.pool.length).toBe(3);
    expect(ATTACK_IDS).toContain(s.run!.pool[0]);
    const other = ALL_IDS.find((t) => !s.run!.pool.includes(t))!;
    s.cash = 99999;
    expect(place(s, other, 300, 300)).toBeNull();
    s.round = 5;
    startRound(s);
    s.queue = [];
    for (let i = 0; i < 10 && s.inRound; i++) step(s);
    expect(s.run!.offer!.length).toBe(3);
    expect(startRound(s)).toBe(false); // pick a card first
    const i = s.run!.offer!.findIndex((c) => c.kind === 'curse');
    const cash = s.cash;
    expect(chooseCard(s, i)!.kind).toBe('curse');
    expect(s.cash).toBeGreaterThan(cash);
    expect(startRound(s)).toBe(true);
    const back = load(JSON.parse(JSON.stringify(save(s))));
    expect(back.run!.curses).toEqual(s.run!.curses);
    // Relics change things.
    const r = newGame(meadow, 'normal', 'run', { seed: 1 });
    const base = towerCost(r, r.run!.pool[0]);
    r.run!.relics.push('coupon');
    expect(towerCost(r, r.run!.pool[0])).toBeLessThan(base);
    // Offers never repeat a tower you have.
    const run = newRun(7, ALL_IDS, ATTACK_IDS);
    for (let n = 5; n <= 60; n += 5)
      for (const c of makeOffer(run, 7, n, ALL_IDS)) if (c.kind === 'tower') expect(run.pool).not.toContain(c.id);
  });

  it('a Jam Run can be played a long way', () => {
    for (const seed of [3, 11, 29]) {
      const s = newGame(meadow, 'normal', 'run', { seed });
      while (!s.lost && s.round <= 25) {
        if (s.run!.offer) chooseCard(s, Math.max(0, s.run!.offer.findIndex((c) => c.kind === 'tower')));
        const attack = s.run!.pool.filter((t) => ATTACK_IDS.includes(t));
        bot(s, [...attack, ...attack, ...attack, ...attack]);
        playRound(s);
      }
      expect(s.round, `seed ${seed}`).toBeGreaterThan(12);
    }
  }, 120000);

  it('the daily game is the same all day and differs between days', () => {
    expect(dailyFor('2026-11-30')).toEqual(dailyFor('2026-11-30'));
    const days = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03'].map((d) => JSON.stringify({ ...dailyFor(d), date: '' }));
    expect(new Set(days).size).toBeGreaterThan(1);
    expect(roundSpawns(20, 123)).not.toEqual(roundSpawns(20, 0));
    expect(roundSpawns(5, 123)).toEqual(roundSpawns(5, 0));
    const now = new Date(2026, 10, 30);
    const y = new Date(2026, 10, 29);
    expect(streak({ [todayKey(now)]: 3, [todayKey(y)]: 0 }, now)).toBe(2);
    expect(streak({ [todayKey(y)]: 4 }, now)).toBe(1);
    expect(streak({}, now)).toBe(0);
  });

  it('rain and night still give a simple player a good game', () => {
    for (const weather of ['rain', 'night'] as const) {
      const s = newGame(meadow, 'normal', 'standard', { weather });
      while (!s.lost && s.round <= 30) {
        bot(s, CLASSIC);
        playRound(s);
      }
      expect(s.round, weather).toBeGreaterThan(18);
    }
  }, 120000);
});
