// Era 6: the nuclear engine, Ceres (windows, landing, a colony, the trip home) and a probe to Jupiter.
import { describe, expect, it } from 'vitest';
import { TECHS } from './data';
import { DesignPart, PLANETS, runToEnd } from './physics';
import {
  State, beginLaunch, blds, curSite, designInfo, endLaunch, freeSpot, fromPlanet, fromPlanetWhy, idlePeople, land, landCheck, launchCheck,
  TURNS, Turn, newGame, newSandbox, orderRocket, people, placeBuilding, planetWindow, returnHome, surfaceLaunch, synodicH, tick, toPlanet, toPlanetWhy, vesselDv,
} from './sim';
import { LODESTAR, PEBBLE, PROSPECTOR } from './designs';

function rich(s: State) {
  const st = curSite(s);
  for (const r of Object.keys(st.res) as (keyof typeof st.res)[]) st.res[r] = 20000;
  st.bld.push({ id: 9000 + st.id, kind: 'reactor', x: 0, level: 1, prog: 30, done: true });
}
function build(s: State, kind: Parameters<typeof placeBuilding>[2]) {
  const st = curSite(s);
  const x = freeSpot(st, kind, 6);
  expect(placeBuilding(s, st.id, kind, x)).toBe('');
  const b = st.bld[st.bld.length - 1];
  for (let i = 0; i < 600 && !b.done; i++) tick(s, 1);
  expect(b.done).toBe(true);
  return b;
}
function earthBase(seed: number) {
  const s = newGame(seed);
  s.known = TECHS.map((t) => t.id);
  rich(s);
  build(s, 'assembly'); build(s, 'tracking');
  build(s, 'pad').level = 3;
  return s;
}
function flyFromEarth(s: State, parts: DesignPart[], crew: number[] = []) {
  const st = s.sites[0];
  s.cur = st.id;
  st.weather = 'clear';
  expect(orderRocket(s, st.id, 'Test', parts)).toBe('');
  const r = s.rockets[s.rockets.length - 1];
  r.done = true;
  const a = beginLaunch(s, r.id, { target: 'orbit', crew, cargo: {}, turn: 'normal', altKm: 200 });
  if (typeof a === 'string') throw new Error(a);
  a.cfg.failures.length = 0;
  runToEnd(a);
  const rep = endLaunch(s, a);
  expect(rep.good, rep.lines.join(' / ')).toBe(true);
  return s.vessels[s.vessels.length - 1];
}
function waitForWindow(s: State, p: 'ceres' | 'jupiter', home = false) {
  const w = planetWindow(p, s.t, home);
  if (!w.open) { for (const v of s.vessels) if (v.loc === 'transfer') { v.t0 += w.hours + 1; v.t1 += w.hours + 1; } s.t += w.hours + 1; }
  expect(planetWindow(p, s.t, home).open).toBe(true);
}
const arrive = (s: State) => { for (const v of s.vessels) if (v.loc === 'transfer') v.t1 = s.t + 1; tick(s, 2); };

describe('the Lantern', () => {
  it('cannot fire in Earth air, and gives twice the Δv of chemical engines', () => {
    const s = earthBase(60);
    expect(orderRocket(s, s.cur, 'Bad', [{ p: 'probe', n: 1 }, { p: 'lh2_m', n: 1 }, { p: 'lantern', n: 1 }])).toBe('');
    const r = s.rockets[s.rockets.length - 1]; r.done = true;
    expect(launchCheck(s, r.id, { target: 'orbit', crew: [], cargo: {}, turn: 'normal', altKm: 200 }).errors.join()).toContain('Nuclear');
    const nuc = designInfo(s, [{ p: 'probe', n: 1 }, { p: 'lh2_l', n: 1 }, { p: 'lantern', n: 1 }]);
    expect(nuc.dvVac).toBeGreaterThan(9000);
  });
});

describe('the deep-space examples', () => {
  it('reach orbit with enough left for the trip, at any height and ascent profile', () => {
    const need = { pros: PLANETS.ceres.depart + PLANETS.ceres.capture + PLANETS.ceres.land, lode: PLANETS.jupiter.depart + PLANETS.jupiter.capture };
    for (const [k, d] of [['pros', PROSPECTOR], ['lode', LODESTAR]] as const) for (const altKm of [120, 150, 200, 300]) for (const turn of Object.keys(TURNS) as Turn[]) {
      const s = newSandbox(3);
      s.sites[0].weather = 'clear';
      expect(orderRocket(s, s.cur, 'T', d)).toBe('');
      const a = beginLaunch(s, s.rockets[s.rockets.length - 1].id, { target: 'orbit', crew: [], cargo: {}, turn, altKm });
      if (typeof a === 'string') throw new Error(a);
      a.cfg.failures.length = 0;
      runToEnd(a);
      const rep = endLaunch(s, a);
      expect(rep.good, `${k} ${altKm} ${turn}: ${rep.lines.join(' / ')}`).toBe(true);
      expect(vesselDv(s.vessels[s.vessels.length - 1]), `${k} ${altKm} ${turn}`).toBeGreaterThan(need[k]);
    }
  });
});

describe('windows to Ceres and Jupiter', () => {
  it('open once a synodic period, and the ways out and back never overlap', () => {
    for (const p of ['ceres', 'jupiter'] as const) {
      const syn = synodicH(p);
      let open = 0, both = 0;
      for (let t = 0; t < syn; t += 6) { const o = planetWindow(p, t).open; if (o) open += 6; if (o && planetWindow(p, t, true).open) both++; }
      expect(open).toBeGreaterThan(900);
      expect(open).toBeLessThan(1000);
      if (PLANETS[p].canReturn) expect(both).toBe(0);
    }
  });
});

describe('Ceres', () => {
  it('a Prospector crew founds a colony, and a Pebble flies them home', () => {
    const s = earthBase(61);
    for (let i = 0; i < 3; i++) s.survivors.push({ id: 700 + i, name: 'C' + i, spec: 'none', site: s.cur, job: { t: 'idle' }, injuredUntil: 0 });
    const crew = idlePeople(s, s.cur).slice(0, 3).map((p) => p.id);
    const v = flyFromEarth(s, PROSPECTOR, crew);
    waitForWindow(s, 'ceres');
    expect(toPlanetWhy(s, v, 'ceres')).toEqual({ why: '', warn: '' });
    expect(toPlanet(s, v.id, 'ceres')).toBe('');
    arrive(s);
    expect(v.loc).toBe('lco');
    expect(s.goals).toContain('ceresorbit');
    const lc = landCheck(s, v, 'ceres');
    expect(lc.errors.concat(lc.hard)).toEqual([]);
    const rep = land(s, v.id, 'ceres');
    expect(typeof rep === 'string' ? rep : rep.good).toBe(true);
    const col = s.sites.find((x) => x.body === 'ceres')!;
    expect(people(s, col.id).length).toBe(3);
    expect(s.goals).toContain('cerescolony');
    // The colony: no weather, weak sun, an Ore Mill makes metal from rock.
    s.cur = col.id;
    rich(s);
    const mill = build(s, 'oremill');
    expect(blds(col, 'oremill').length).toBe(1);
    void mill;
    for (let i = 0; i < 50; i++) tick(s, 1);
    expect(col.weather).toBe('clear');
    build(s, 'assembly');
    build(s, 'pad');
    expect(orderRocket(s, col.id, 'Pebble', PEBBLE)).toBe('');
    const r = s.rockets[s.rockets.length - 1]; r.done = true;
    const o = { target: 'orbit' as const, crew, cargo: {}, turn: 'normal' as const, altKm: 100 };
    expect(launchCheck(s, r.id, o).errors).toEqual([]);
    let up = surfaceLaunch(s, r.id, o);
    for (let i = 0; i < 5 && typeof up !== 'string' && !up.good; i++) {
      orderRocket(s, col.id, 'Pebble', PEBBLE); const r2 = s.rockets[s.rockets.length - 1]; r2.done = true;
      up = surfaceLaunch(s, r2.id, o);
    }
    if (typeof up === 'string') throw new Error(up);
    expect(up.good).toBe(true);
    const peb = s.vessels[s.vessels.length - 1];
    expect(peb.loc).toBe('lco');
    waitForWindow(s, 'ceres', true);
    expect(fromPlanetWhy(s, peb)).toBe('');
    expect(fromPlanet(s, peb.id)).toBe('');
    arrive(s);
    expect(peb.loc).toBe('leo');
    expect(returnHome(s, peb.id)).toBe('');
    expect(s.flags.ceresReturn).toBe(true);
  });
});

describe('Jupiter', () => {
  it('needs an RTG, and a Lodestar reaches orbit', () => {
    const s = earthBase(62);
    const bare = flyFromEarth(s, LODESTAR.filter((x) => x.p !== 'rtg'));
    expect(toPlanetWhy(s, bare, 'jupiter').why).toContain('RTG');
    const v = flyFromEarth(s, LODESTAR);
    waitForWindow(s, 'jupiter');
    expect(vesselDv(v)).toBeGreaterThan(PLANETS.jupiter.depart + PLANETS.jupiter.capture);
    expect(toPlanet(s, v.id, 'jupiter')).toBe('');
    arrive(s);
    expect(v.loc).toBe('ljo');
    expect(s.goals).toContain('jupiter');
    expect(s.flags.era6).toBe(true);
    expect(fromPlanetWhy(s, v)).toContain('no way home');
    const rp = s.rp;
    tick(s, 24);
    expect(s.rp).toBeGreaterThan(rp);
  });
  it('the sandbox can fly anywhere', () => {
    const s = newSandbox(7);
    expect(s.sites.some((x) => x.body === 'ceres')).toBe(true);
  });
});
