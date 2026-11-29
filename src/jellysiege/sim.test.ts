import { describe, expect, it } from 'vitest';
import { H, JELLY, MAPS, rbe, TOWERS, W, WIN_ROUND, type TowerId } from './data';
import { bossesFor, budget, roundRbe, roundSpawns } from './rounds';
import {
  distToPath, hurt, load, newGame, place, placeProblem, save, sell, sellValue, startRound, step, upgrade, upgradeCost, type State,
} from './sim';

const meadow = MAPS[0];

function playRound(s: State): void {
  startRound(s);
  for (let i = 0; i < 60 * 600 && s.inRound; i++) step(s);
}

/** A simple player: good spots near the path, a mix of towers, upgrades when rich. */
function bot(s: State): void {
  const want: TowerId[] = ['frog', 'frog', 'cactus', 'crab', 'frog', 'orb', 'frost', 'owl', 'crab', 'orb', 'tree', 'crab', 'orb', 'owl'];
  for (;;) {
    const kind = want[Math.min(s.towers.length, want.length - 1)];
    const nextCost = TOWERS.find((t) => t.id === kind)!.cost;
    let cheapest = Infinity;
    for (const t of s.towers) for (const p of [0, 1] as const) cheapest = Math.min(cheapest, upgradeCost(s, t, p) ?? Infinity);
    if (s.towers.length < want.length && s.cash >= nextCost && (cheapest > nextCost * 0.6 || s.towers.length < 3)) {
      let best: [number, number] | null = null;
      let bestScore = -1;
      for (let x = 30; x < W; x += 20)
        for (let y = 30; y < H; y += 20) {
          if (placeProblem(s, kind, x, y)) continue;
          // How much path is in reach (sampled), with a nudge towards the start.
          let score = 0;
          for (let d = 0; d < s.path.len; d += 25) {
            const i = Math.floor(d / 25);
            const px = s.path.pts;
            void px;
            const p = pointOn(s, d);
            if (Math.hypot(p.x - x, p.y - y) < Math.min(150, kind === 'owl' ? 150 : 110)) score += 1 + (i < 20 ? 0.02 : 0);
          }
          if (score > bestScore) {
            bestScore = score;
            best = [x, y];
          }
        }
      if (best && place(s, kind, best[0], best[1])) continue;
    }
    // Upgrade the cheapest thing on offer.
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
import { pointAt } from './sim';
const pointOn = (s: State, d: number) => pointAt(s.path, d);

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
    s.jellies.push({ id: 99, kind: 'aqua', hp: 1, d: 300, x: 0, y: 0, slow: 0, slowUntil: 0, dead: false });
    const cash = s.cash;
    expect(hurt(s, s.jellies[0], 2, 'sharp')).toBe(2);
    expect(s.cash).toBe(cash + 2);
    expect(s.jellies.filter((j) => !j.dead).map((j) => j.kind)).toEqual(['lime']);
  });

  it('iron jellies shrug off darts but not bombs', () => {
    const s = newGame(meadow, 'normal');
    s.jellies.push({ id: 99, kind: 'iron', hp: 1, d: 300, x: 0, y: 0, slow: 0, slowUntil: 0, dead: false });
    expect(hurt(s, s.jellies[0], 5, 'sharp')).toBe(0);
    expect(hurt(s, s.jellies[0], 1, 'blast')).toBe(1);
    expect(s.jellies.filter((j) => !j.dead).map((j) => j.kind)).toEqual(['twin', 'twin']);
  });

  it('towers stay off the path and off each other', () => {
    const s = newGame(meadow, 'normal');
    expect(placeProblem(s, 'frog', 200, 300)).toBe('path');
    expect(place(s, 'frog', 300, 300)).not.toBeNull();
    expect(placeProblem(s, 'frog', 310, 300)).toBe('tower');
    expect(distToPath(s.path, 300, 300)).toBeGreaterThan(30);
  });

  it('upgrades cost money and selling gives most of it back', () => {
    const s = newGame(meadow, 'normal');
    const t = place(s, 'frog', 300, 300)!;
    const before = t.stats.pierce;
    expect(upgrade(s, t, 0)).toBe(true);
    expect(t.stats.pierce).toBeGreaterThan(before);
    const cash = s.cash;
    sell(s, t);
    expect(s.cash).toBe(cash + sellValue(t));
    expect(s.towers.length).toBe(0);
  });

  it('rounds get bigger, with bosses and the Jelly King at the end', () => {
    for (let n = 11; n < 60; n++) expect(budget(n)).toBeGreaterThan(budget(n - 1));
    expect(roundRbe(30)).toBeGreaterThan(roundRbe(10));
    expect(bossesFor(20)).toEqual(['boss']);
    expect(bossesFor(WIN_ROUND)).toEqual(['king']);
    for (let n = 1; n <= 60; n++) expect(roundSpawns(n).length).toBeGreaterThan(0);
    expect(roundSpawns(12)).toEqual(roundSpawns(12)); // the same every time
  });

  it('with no towers, jellies get through and the game is lost', () => {
    const s = newGame(meadow, 'normal');
    let n = 0;
    while (!s.lost && n++ < 20) playRound(s);
    expect(s.lost).toBe(true);
    expect(s.lives).toBe(0);
  });

  it('saves and loads between rounds', () => {
    const s = newGame(MAPS[1], 'hard');
    const t = place(s, 'frog', 250, 300)!;
    upgrade(s, t, 1);
    const back = load(JSON.parse(JSON.stringify(save(s))), MAPS[1]);
    expect(back.towers[0].lv).toEqual([0, 1]);
    expect(back.cash).toBe(s.cash);
    expect(back.diff).toBe('hard');
  });

  for (const map of MAPS)
    it(`a sensible player can beat ${map.name} on normal`, () => {
      const s = newGame(map, 'normal');
      while (!s.lost && s.round <= WIN_ROUND) {
        bot(s);
        playRound(s);
      }
      expect(s.round).toBeGreaterThan(map.level === 'Hard' ? 15 : 25);
    }, 60000);

  it('every jelly has a colour', () => {
    for (const j of Object.values(JELLY)) expect(j.color).toMatch(/^#/);
  });
});
