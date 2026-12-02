// A scripted player that only uses normal game actions, to check the early game flows without soft-locks.
import { describe, expect, it } from 'vitest';
import { BKind, BUILDINGS, TechId } from './data';
import { runToEnd } from './physics';
import {
  State, assign, beginLaunch, blds, curSite, endLaunch, freeSpot, idlePeople, newGame, orderRocket, people, placeBuilding, recruit,
  sendExpedition, startResearch, tick, workers, housing,
} from './sim';

const PLAN: BKind[] = ['greenhouse', 'smelter', 'lab', 'beacon', 'shelter', 'handgen', 'workshop', 'greenhouse', 'wind', 'landfill', 'shelter', 'wind', 'assembly', 'pad', 'airsep', 'wind', 'greenhouse', 'shelter'];
const RESEARCH: TechId[] = ['workshop', 'rocketry', 'oil', 'bunkhouse', 'wind'];
const FIREFLY = [{ p: 'sounding' as const, n: 1 }, { p: 'science' as const, n: 1 }, { p: 'kero_xs' as const, n: 1 }, { p: 'old_sparrow' as const, n: 1 }];

function want(s: State, kind: BKind, n: number) {
  const b = blds(curSite(s), kind)[0];
  if (!b) return;
  while (workers(s, b).length < Math.min(n, BUILDINGS[kind].workers ?? 0) && idlePeople(s, s.cur).length > 0) if (assign(s, b.id, 1)) break;
}

function bot(s: State, maxDays: number): number | null {
  const st = curSite(s);
  let planI = 0;
  let launched = false;
  for (let h = 0; h < maxDays * 24; h += 2) {
    // Research
    if (!s.researching) { const t = RESEARCH.find((x) => !s.known.includes(x) && !startResearch(s, x)); if (t) startResearch(s, t); }
    // Jobs: power first, then food, metal, research
    const busy = st.bld.some((b) => !b.done);
    if (busy && !idlePeople(s, st.id).length) for (const k of ['lab', 'smelter', 'workshop', 'landfill'] as BKind[]) { const b = blds(st, k)[0]; if (b && workers(s, b).length) { assign(s, b.id, -1); break; } }
    for (const g of blds(st, 'handgen')) if (st.pUsed > st.pMade && workers(s, g).length < 3) assign(s, g.id, 1);
    const feeders = Math.ceil(people(s, st.id).length / 3) + (st.res.food < 30 ? 1 : 0);
    for (const g of blds(st, 'greenhouse')) { const need = Math.min(3, feeders - blds(st, 'greenhouse').filter((x) => x.id < g.id).reduce((n, x) => n + workers(s, x).length, 0)); while (workers(s, g).length < need && idlePeople(s, st.id).length) if (assign(s, g.id, 1)) break; }
    const sep = blds(st, 'airsep')[0];
    if (sep && !workers(s, sep).length && !idlePeople(s, st.id).length) { const lab = blds(st, 'lab')[0]; if (lab && workers(s, lab).length) assign(s, lab.id, -1); }
    if (!busy) { want(s, 'airsep', 1); want(s, 'assembly', 2); want(s, 'smelter', 1); want(s, 'lab', 2); want(s, 'landfill', 1); want(s, 'workshop', 1); }
    // Build
    const next = PLAN[planI];
    if (next && !busy) {
      const x = freeSpot(st, next, 15);
      if (x >= 0 && placeBuilding(s, st.id, next, x) === '') planI++;
      else if (BUILDINGS[next].tech && !s.known.includes(BUILDINGS[next].tech!)) { /* wait for research */ }
    }
    // Expeditions: scrap and food from the ruins
    if (!s.exps.length) {
      const idle = idlePeople(s, st.id);
      const team = idle.slice(0, Math.min(2, idle.length)).map((p) => p.id);
      if (team.length) sendExpedition(s, st.id, st.zones.industrial > 0.6 && team.length === 2 ? 'industrial' : 'suburbs', team, []);
    }
    // Recruit
    if (blds(st, 'beacon').length && st.res.food > 40 && people(s, st.id).length < housing(st)) recruit(s, st.id);
    // Rockets
    if (blds(st, 'assembly').length && blds(st, 'pad').length && !s.rockets.length && !launched && st.res.oldparts >= 1) orderRocket(s, st.id, 'Firefly', FIREFLY);
    const ready = s.rockets.find((r) => r.done);
    if (ready && st.weather !== 'storm' && st.res.kerosene >= 0.3) {
      const a = beginLaunch(s, ready.id, { target: 'sub', crew: [], cargo: {}, turn: 'normal', altKm: 150 });
      if (typeof a !== 'string') { runToEnd(a); endLaunch(s, a); launched = s.goals.includes('space') || launched; }
    }
    if (s.goals.includes('space')) return s.t / 24;
    s.reports.length = 0;
    s.toasts.length = 0;
    tick(s, 2);
  }
  return null;
}

describe('a scripted playthrough', () => {
  it('reaches space within a sensible time, from a fresh start', () => {
    const days: number[] = [];
    for (const seed of [1, 2, 3]) {
      const s = newGame(seed);
      const d = bot(s, 80);
      const st = curSite(s);
      expect(d, `seed ${seed}: goals ${s.goals.join(',')} known ${s.known.join(',')} res ${JSON.stringify(st.res)} people ${people(s, st.id).length} bld ${st.bld.map((b) => b.kind + (b.done ? "" : "*") + workers(s, b).length).join(",")} rockets ${s.rockets.map((r) => r.done).join(",")} power ${st.pMade.toFixed(1)}/${st.pUsed.toFixed(1)}`).not.toBeNull();
      days.push(Math.round(d!));
    }
    console.log('Days to reach space:', days.join(', '));
  });
});
