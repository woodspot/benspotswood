// The cislunar era: stations, depots, Moon launches and Moon-made fuel.
import { describe, expect, it } from 'vitest';
import { TechId } from './data';
import { DV, DesignPart, runToEnd } from './physics';
import {
  State, beginLaunch, curSite, deployStation, endLaunch, freeSpot, idlePeople, land, launchCheck, load, makeSite, moonLaunch, moveCrew,
  newGame, offloadFuel, offloadable, orderRocket, placeBuilding, refuel, save, stationDepot, stationFuel, tick, toEarthOrbit, transfer, vesselDv,
} from './sim';
import { EMBER, FERRY, GATEWAY, OUTPOST, TANKER } from './designs';

const ALL: TechId[] = ['workshop', 'rocketry', 'guidance', 'kerolox', 'solids', 'crew', 'oil', 'solar', 'electrolysis', 'hydrolox', 'landers', 'pad2', 'heavy', 'habitats', 'lunarind', 'lunarlaunch', 'aerobrake', 'stations', 'depots'];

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
  s.known.push(...ALL);
  rich(s);
  build(s, 'assembly'); build(s, 'tracking');
  build(s, 'pad').level = 3;
  return s;
}
function flyFromEarth(s: State, parts: DesignPart[], opts: Partial<Parameters<typeof beginLaunch>[2]> = {}) {
  const st = s.sites[0];
  s.cur = st.id;
  st.weather = 'clear';
  expect(orderRocket(s, st.id, 'Test', parts)).toBe('');
  const r = s.rockets[s.rockets.length - 1];
  r.done = true;
  const a = beginLaunch(s, r.id, { target: 'orbit', crew: [], cargo: {}, turn: 'normal', altKm: 200, ...opts });
  if (typeof a === 'string') throw new Error(a);
  a.cfg.failures.length = 0;
  runToEnd(a);
  return endLaunch(s, a);
}
/** A colony at Shackleton Rim with a pad and plenty of everything. */
function moonBase(s: State) {
  const col = makeSite(s, 'pole', s.t);
  s.sites.push(col);
  s.cur = col.id;
  idlePeople(s, s.sites[0].id).slice(0, 2).forEach((p) => { p.site = col.id; });
  col.bld.push({ id: 8000, kind: 'habitat', x: 1, level: 1, prog: 1, done: true });
  rich(s);
  build(s, 'assembly');
  build(s, 'pad');
  return col;
}
function flyFromMoon(s: State, parts: DesignPart[], name = 'Ship') {
  const col = curSite(s);
  const o = { target: 'orbit' as const, crew: [], cargo: {}, turn: 'normal' as const, altKm: 100 };
  for (let tries = 0; tries < 6; tries++) {
    expect(orderRocket(s, col.id, name, parts)).toBe('');
    const r = s.rockets[s.rockets.length - 1];
    r.done = true;
    expect(launchCheck(s, r.id, o).errors).toEqual([]);
    const rep = moonLaunch(s, r.id, o);
    if (typeof rep === 'string') throw new Error(rep);
    if (rep.good) return s.vessels[s.vessels.length - 1];
  }
  throw new Error('every launch failed');
}

describe('space stations', () => {
  it('an Outpost reaches orbit and opens a station with a depot', () => {
    const s = earthBase(21);
    const rep = flyFromEarth(s, OUTPOST);
    expect(rep.good, rep.lines.join(' / ')).toBe(true);
    const v = s.vessels[0];
    expect(deployStation(s, v.id)).toBe('');
    expect(s.stations.length).toBe(1);
    const stn = s.stations[0];
    expect(stn.loc).toBe('leo');
    expect(stationDepot(stn)).toBe(190);
    expect(s.goals).toContain('station');
    expect(s.vessels.length).toBe(0); // the carrier stage had nothing left to steer with
  });
  it('a ship refuels from the depot, and can give fuel back', () => {
    const s = earthBase(22);
    flyFromEarth(s, OUTPOST);
    deployStation(s, s.vessels[0].id);
    const stn = s.stations[0];
    stn.fuel.hydrolox = 120;
    const rep = flyFromEarth(s, EMBER_HL);
    expect(rep.good, rep.lines.join(' / ')).toBe(true);
    const ship = s.vessels[0];
    const before = vesselDv(ship);
    ship.sts[ship.stage].prop.hydrolox *= 0.3;
    expect(vesselDv(ship)).toBeLessThan(before);
    expect(refuel(s, ship.id)).toBe('');
    expect(vesselDv(ship)).toBeGreaterThan(before);
    expect(s.goals).toContain('refuel');
    expect(stn.fuel.hydrolox).toBeLessThan(120);
    const spare = offloadable(s, ship, 1000);
    expect(spare).toBeGreaterThan(0);
    const f0 = stationFuel(stn);
    expect(offloadFuel(s, ship.id, 1000)).toBe('');
    expect(stationFuel(stn)).toBeCloseTo(f0 + spare, 1);
    expect(vesselDv(ship)).toBeGreaterThanOrEqual(999);
  });
  it('crew can move between a ship and the station, and do research there', () => {
    const s = earthBase(23);
    flyFromEarth(s, OUTPOST);
    deployStation(s, s.vessels[0].id);
    const crew = idlePeople(s, s.cur).slice(0, 2).map((p) => p.id);
    const rep = flyFromEarth(s, EMBER, { crew });
    expect(rep.good, rep.lines.join(' / ')).toBe(true);
    const ship = s.vessels[0];
    expect(moveCrew(s, ship.id, crew[0], true)).toBe('');
    expect(s.stations[0].crew).toEqual([crew[0]]);
    s.stations[0].food = 10;
    s.researching = null;
    const rp = s.rp;
    tick(s, 24);
    expect(s.rp).toBeGreaterThan(rp);
    expect(s.stations[0].food).toBeLessThan(10);
    expect(moveCrew(s, ship.id, crew[0], false)).toBe('');
    expect(ship.crew).toContain(crew[0]);
  });
  it('stations survive saving', () => {
    const s = earthBase(27);
    flyFromEarth(s, OUTPOST);
    deployStation(s, s.vessels[0].id);
    const mem: Record<string, string> = {};
    save(s, { setItem: (k, v) => { mem[k] = v; } });
    const s2 = load({ getItem: (k) => mem[k] ?? null })!;
    expect(s2.stations.length).toBe(1);
  });
});

describe('launching from the Moon', () => {
  it('needs the research first', () => {
    const s = earthBase(24);
    s.known = s.known.filter((t) => t !== 'lunarlaunch');
    moonBase(s);
    expect(orderRocket(s, s.cur, 'F', FERRY)).toBe('');
    const r = s.rockets[s.rockets.length - 1]; r.done = true;
    expect(launchCheck(s, r.id, { target: 'orbit', crew: [], cargo: {}, turn: 'normal', altKm: 100 }).errors.join()).toContain('Lunar Launch');
  });
  it('a Gateway opens a station in lunar orbit, and a Ferry fills it with Moon fuel and lands again', () => {
    const s = earthBase(25);
    const col = moonBase(s);
    const gw = flyFromMoon(s, GATEWAY, 'Gateway');
    expect(gw.loc).toBe('llo');
    expect(s.goals).toContain('moonlaunch');
    expect(deployStation(s, gw.id)).toBe('');
    const stn = s.stations.find((x) => x.loc === 'llo')!;
    expect(stn).toBeTruthy();
    const ferry = flyFromMoon(s, FERRY, 'Ferry');
    expect(ferry.moonMade).toBe(true);
    expect(offloadFuel(s, ferry.id, DV.landing + 150)).toBe('');
    expect(stationFuel(stn)).toBeGreaterThan(30);
    expect(s.goals).toContain('lunarfuel');
    const r = land(s, ferry.id, 'pole');
    expect(typeof r === 'string' ? r : r.lines.join(' ')).toContain('fly again');
    expect(s.rockets.some((x) => x.site === col.id && x.done && x.name === 'Ferry')).toBe(true);
  });
  it('a Tanker with a heat shield aerobrakes into Earth orbit', () => {
    const s = earthBase(26);
    moonBase(s);
    const t = flyFromMoon(s, TANKER, 'Tanker');
    const dv0 = vesselDv(t);
    expect(toEarthOrbit(s, t.id)).toBe('');
    tick(s, 80);
    expect(t.loc).toBe('leo');
    expect(dv0 - vesselDv(t)).toBeLessThan(DV.tei + 150);
    expect(transfer(s, t.id)).not.toBe('Only from Earth orbit');
  });
});

/** Ember, but with a hydrolox upper stage, to test the depot. */
const EMBER_HL: DesignPart[] = [{ p: 'probe', n: 1 }, { p: 'hl_l', n: 1 }, { p: 'heron', n: 1 }, { p: 'decoupler', n: 1 }, { p: 'kero_l', n: 5 }, { p: 'kestrel', n: 3 }];
