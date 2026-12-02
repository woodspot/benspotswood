import { describe, expect, it } from 'vitest';
import { TechId } from './data';
import { DesignPart, runToEnd } from './physics';
import {
  State, assign, beginLaunch, blds, craftGear, curSite, designInfo, endLaunch, foundSite, idlePeople, land, landCheck, load, newGame,
  orderRocket, people, placeBuilding, recruit, save, sendExpedition, startResearch, survivor, tick, transfer, returnHome, vesselDv, freeSpot,
} from './sim';

function build(s: State, kind: Parameters<typeof placeBuilding>[2]) {
  const st = curSite(s);
  const x = freeSpot(st, kind, 5);
  const err = placeBuilding(s, st.id, kind, x);
  expect(err).toBe('');
  const b = st.bld[st.bld.length - 1];
  for (let i = 0; i < 400 && !b.done; i++) tick(s, 1);
  expect(b.done).toBe(true);
  return b;
}
function rich(s: State) {
  const st = curSite(s);
  for (const r of Object.keys(st.res) as (keyof typeof st.res)[]) st.res[r] = 5000;
  // Plenty of power, so tests are about the thing they test.
  st.bld.push({ id: 9999, kind: 'reactor', x: 29, level: 1, prog: 30, done: true });
}
function learn(s: State, ...t: TechId[]) { for (const x of t) if (!s.known.includes(x)) s.known.push(x); }

describe('the base', () => {
  it('starts with three survivors and a shelter', () => {
    const s = newGame(1);
    expect(people(s, s.cur).length).toBe(3);
    expect(blds(curSite(s), 'shelter').length).toBe(1);
  });
  it('idle survivors build, and a smelter makes metal', () => {
    const s = newGame(2);
    const sm = build(s, 'smelter');
    const gen = blds(curSite(s), 'handgen')[0];
    assign(s, gen.id, 1);
    expect(assign(s, sm.id, 1)).toBe('');
    expect(assign(s, sm.id, 1)).toBe('');
    const before = curSite(s).res.metal;
    tick(s, 10);
    expect(curSite(s).res.metal).toBeGreaterThan(before);
    expect(s.goals).toContain('smelt');
  });
  it('food runs out and morale falls, but nobody starves to death', () => {
    const s = newGame(3);
    curSite(s).res.food = 0;
    tick(s, 48);
    expect(curSite(s).morale).toBeLessThan(0.5);
    expect(people(s, s.cur).length).toBe(3);
  });
  it('the beacon recruits into spare housing', () => {
    const s = newGame(4);
    rich(s);
    build(s, 'beacon');
    build(s, 'shelter');
    expect(recruit(s, s.cur)).toBe('');
    tick(s, 14);
    expect(people(s, s.cur).length).toBe(4);
    expect(s.goals).toContain('recruit');
  });
  it('research completes and banks leftovers', () => {
    const s = newGame(5);
    rich(s);
    const lab = build(s, 'lab');
    assign(s, lab.id, 1); assign(s, lab.id, 1);
    expect(startResearch(s, 'workshop')).toBe('');
    tick(s, 60);
    expect(s.known).toContain('workshop');
  });
});

describe('expeditions', () => {
  it('come back with loot, or with a story', () => {
    const s = newGame(6);
    rich(s);

    expect(craftGear(s, s.cur, 'rope')).toBe('');
    const team = idlePeople(s, s.cur).slice(0, 2).map((p) => p.id);
    expect(sendExpedition(s, s.cur, 'suburbs', team, ['rope'])).toBe('');
    expect(survivor(s, team[0]).job.t).toBe('exp');
    tick(s, 7);
    expect(s.exps.length).toBe(0);
    expect(s.reports.some((r) => r.title.includes('Suburbs'))).toBe(true);
  });
  it('the hidden spaceport cannot be reached before it is found', () => {
    const s = newGame(7);
    rich(s);

    const team = idlePeople(s, s.cur).slice(0, 1).map((p) => p.id);
    expect(sendExpedition(s, s.cur, 'spaceport', team, [])).not.toBe('');
  });
});

const SOUNDING: DesignPart[] = [{ p: 'sounding', n: 1 }, { p: 'science', n: 1 }, { p: 'kero_xs', n: 1 }, { p: 'sparrow', n: 1 }];
const ORBITAL: DesignPart[] = [
  { p: 'sat_weather', n: 1 }, { p: 'probe', n: 1 }, { p: 'fairing', n: 1 }, { p: 'kero_m', n: 1 }, { p: 'swift', n: 1 },
  { p: 'decoupler', n: 1 }, { p: 'kero_l', n: 2 }, { p: 'kestrel', n: 1 },
];
const MOONSHOT: DesignPart[] = [
  { p: 'probe', n: 1 }, { p: 'science', n: 1 }, { p: 'legs', n: 1 }, { p: 'hl_m', n: 1 }, { p: 'wren', n: 1 },
  { p: 'decoupler', n: 1 }, { p: 'hl_l', n: 1 }, { p: 'heron', n: 2 },
  { p: 'decoupler', n: 1 }, { p: 'kero_l', n: 6 }, { p: 'kestrel', n: 4 },
];

function launchAndFly(s: State, parts: DesignPart[], opts: Partial<Parameters<typeof beginLaunch>[2]> = {}) {
  const st = curSite(s);
  st.weather = 'clear';
  expect(orderRocket(s, st.id, 'Test', parts)).toBe('');
  const r = s.rockets[s.rockets.length - 1];
  r.done = true;
  const a = beginLaunch(s, r.id, { target: 'orbit', crew: [], cargo: {}, turn: 'normal', altKm: 150, ...opts });
  if (typeof a === 'string') throw new Error(a);
  a.cfg.failures.length = 0;
  runToEnd(a);
  return endLaunch(s, a);
}

describe('rockets', () => {
  it('the designer adds up Δv, cost and fuel', () => {
    const di = designInfo(null, ORBITAL);
    expect(di.info.length).toBe(2);
    expect(di.dvVac).toBeGreaterThan(9000);
    expect(di.prop.kerosene).toBeCloseTo(0.28 * (60 + 7.4), 1);
    expect(di.unprotected.length).toBe(0);
    expect(designInfo(null, [{ p: 'sat_weather', n: 1 }, { p: 'probe', n: 1 }]).unprotected.length).toBe(1);
  });
  it('a sounding rocket reaches space and earns the goal', () => {
    const s = newGame(8);
    rich(s);
    learn(s, 'workshop', 'rocketry');
    build(s, 'assembly'); build(s, 'pad');
    const rep = launchAndFly(s, SOUNDING, { target: 'sub' });
    expect(rep.good).toBe(true);
    expect(s.goals).toContain('space');
  });
  it('a satellite reaches orbit and starts forecasting', () => {
    const s = newGame(9);
    rich(s);
    learn(s, 'workshop', 'rocketry', 'guidance', 'kerolox', 'satellites', 'pad2', 'oil');
    build(s, 'assembly'); build(s, 'tracking');
    const pad = build(s, 'pad');
    pad.level = 2;
    const rep = launchAndFly(s, ORBITAL);
    expect(rep.good, rep.lines.join('\n')).toBe(true);
    expect(s.sats.map((x) => x.kind)).toContain('weather');
    expect(s.goals).toContain('orbit');
  });
  it('a crew flies to orbit and comes home', () => {
    const s = newGame(10);
    rich(s);
    learn(s, 'workshop', 'rocketry', 'guidance', 'kerolox', 'solids', 'crew', 'pad2', 'oil');
    build(s, 'assembly'); build(s, 'tracking');
    build(s, 'pad').level = 2;
    const crew = idlePeople(s, s.cur).slice(0, 2).map((p) => p.id);
    const parts: DesignPart[] = [{ p: 'escape', n: 1 }, { p: 'capsule', n: 1 }, { p: 'kero_m', n: 3 }, { p: 'swift', n: 2 }, { p: 'decoupler', n: 1 }, { p: 'kero_l', n: 5 }, { p: 'kestrel', n: 3 }];
    const rep = launchAndFly(s, parts, { crew });
    expect(rep.good, rep.lines.join('\n')).toBe(true);
    const v = s.vessels[0];
    expect(v.crew).toEqual(crew);
    expect(returnHome(s, v.id)).toBe('');
    expect(survivor(s, crew[0]).site).toBe(s.cur);
    expect(s.goals).toContain('crew');
  });
  it('a probe flies to the Moon and lands', () => {
    const s = newGame(11);
    rich(s);
    learn(s, 'workshop', 'rocketry', 'guidance', 'kerolox', 'solids', 'oil', 'solar', 'electrolysis', 'hydrolox', 'landers', 'pad2', 'heavy');
    build(s, 'assembly'); build(s, 'tracking');
    build(s, 'pad').level = 3;
    const rep = launchAndFly(s, MOONSHOT);
    expect(rep.good, rep.lines.join('\n')).toBe(true);
    const v = s.vessels[0];
    expect(vesselDv(v)).toBeGreaterThan(5730);
    expect(transfer(s, v.id)).toBe('');
    tick(s, 80);
    expect(v.loc).toBe('llo');
    expect(landCheck(s, v, 'mare').errors).toEqual([]);
    const r = land(s, v.id, 'mare');
    expect(typeof r === 'string' ? r : r.good).toBe(true);
    expect(s.goals).toContain('moonprobe');
  });
});

describe('the Moon colony', () => {
  it('an Ark lands a crew, a habitat and supplies, and founds a colony', () => {
    const s = newGame(14);
    rich(s);
    learn(s, 'workshop', 'rocketry', 'guidance', 'kerolox', 'solids', 'crew', 'oil', 'solar', 'electrolysis', 'hydrolox', 'landers', 'pad2', 'heavy', 'habitats');
    build(s, 'assembly'); build(s, 'tracking');
    build(s, 'pad').level = 3;
    for (let i = 0; i < 3; i++) s.survivors.push({ id: 500 + i, name: 'X' + i, spec: 'none', site: s.cur, job: { t: 'idle' }, injuredUntil: 0 });
    const crew = idlePeople(s, s.cur).slice(0, 3).map((p) => p.id);
    const ARK: DesignPart[] = [{ p: 'escape', n: 1 }, { p: 'capsule', n: 1 }, { p: 'habitat', n: 1 }, { p: 'fairing', n: 1 }, { p: 'legs', n: 1 }, { p: 'hl_m', n: 3 }, { p: 'wren', n: 3 }, { p: 'decoupler', n: 1 }, { p: 'hl_xl', n: 1 }, { p: 'heron', n: 3 }, { p: 'decoupler', n: 1 }, { p: 'hl_xl', n: 3 }, { p: 'condor', n: 3 }, { p: 'decoupler', n: 1 }, { p: 'kero_l', n: 24 }, { p: 'titan', n: 4 }];
    const rep = launchAndFly(s, ARK, { crew });
    expect(rep.good, rep.lines.join(' / ')).toBe(true);
    const v = s.vessels[0];
    expect(transfer(s, v.id)).toBe('');
    tick(s, 80);
    expect(v.loc).toBe('llo');
    const lc = landCheck(s, v, 'mare'); expect(lc.errors.concat(lc.hard).join(' / ') + ' dv=' + vesselDv(v)).toBe(' dv=' + vesselDv(v));
    const r = land(s, v.id, 'mare');
    expect(typeof r === 'string' ? r : r.good).toBe(true);
    const col = s.sites.find((x) => x.body === 'moon')!;
    expect(people(s, col.id).length).toBe(3);
    expect(col.res.food).toBeCloseTo(80);
    expect(blds(col, 'habitat').length).toBe(1);
    expect(s.goals).toContain('colony');
  });

  it('a Mule takes 10 t of supplies to lunar orbit, ready to land', () => {
    const s = newGame(15);
    rich(s);
    learn(s, 'workshop', 'rocketry', 'guidance', 'kerolox', 'solids', 'crew', 'oil', 'solar', 'electrolysis', 'hydrolox', 'landers', 'pad2', 'heavy', 'habitats');
    build(s, 'assembly'); build(s, 'tracking');
    build(s, 'pad').level = 3;
    const MULE: DesignPart[] = [{ p: 'probe', n: 1 }, { p: 'cargo', n: 1 }, { p: 'fairing', n: 1 }, { p: 'legs', n: 1 }, { p: 'hl_m', n: 2 }, { p: 'wren', n: 2 }, { p: 'decoupler', n: 1 }, { p: 'hl_xl', n: 1 }, { p: 'heron', n: 4 }, { p: 'decoupler', n: 1 }, { p: 'hl_xl', n: 3 }, { p: 'condor', n: 3 }, { p: 'decoupler', n: 1 }, { p: 'kero_l', n: 26 }, { p: 'titan', n: 4 }];
    const rep = launchAndFly(s, MULE, { cargo: { food: 250, metal: 100 } });
    expect(rep.good, rep.lines.join(' / ')).toBe(true);
    const v = s.vessels[0];
    expect(transfer(s, v.id)).toBe('');
    tick(s, 80);
    expect(landCheck(s, v, 'mare').errors).toEqual([]);
  });
});

describe('sites and saving', () => {
  it('a convoy founds a new launch site', () => {
    const s = newGame(12);
    rich(s);
    learn(s, 'oil', 'convoys');
    const team = idlePeople(s, s.cur).slice(0, 2).map((p) => p.id);
    expect(foundSite(s, s.cur, 'equator', team)).toBe('');
    tick(s, 50);
    expect(s.sites.length).toBe(2);
    expect(people(s, s.sites[1].id).length).toBe(2);
  });
  it('saves and loads', () => {
    const s = newGame(13);
    tick(s, 30);
    const mem = new Map<string, string>();
    const store = { setItem: (k: string, v: string) => void mem.set(k, v), getItem: (k: string) => mem.get(k) ?? null };
    save(s, store);
    const l = load(store)!;
    expect(l.t).toBeCloseTo(s.t);
    expect(l.survivors.length).toBe(3);
  });
});
