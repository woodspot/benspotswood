// Mars: launch windows, transfers, aerocapture, landing, launching from Mars, the trip home, and the sandbox.
import { describe, expect, it } from 'vitest';
import { TECHS } from './data';
import { MARS_DV, MARS_TRANSFER_H, DesignPart, runToEnd } from './physics';
import {
  State, beginLaunch, curSite, endLaunch, freeSpot, fromMars, fromMarsWhy, idlePeople, land, landCheck, launchCheck, load, makeSite,
  marsWindow, newGame, newSandbox, orderRocket, placeBuilding, returnHome, save, skipToWindow, surfaceLaunch, tick, toMars, toMarsWhy, vesselDv,
  SYNODIC_H, SANDBOX_KEY, people, blds, hasSave,
} from './sim';
import { ARES, PATHFINDER, RED_HAWK } from './designs';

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
  const rep = endLaunch(s, a);
  expect(rep.good, rep.lines.join(' / ')).toBe(true);
  return s.vessels[s.vessels.length - 1];
}
/** Skip the colony clocks: just move time on to the next window, carrying ships in transit along. */
function waitForWindow(s: State, home = false) {
  const w = marsWindow(s.t, home);
  if (!w.open) { for (const v of s.vessels) if (v.loc === 'transfer') { v.t0 += w.hours + 1; v.t1 += w.hours + 1; } s.t += w.hours + 1; }
  expect(marsWindow(s.t, home).open).toBe(true);
}
function arrive(s: State) { for (const v of s.vessels) if (v.loc === 'transfer') { v.t1 = s.t + 1; } tick(s, 2); }

describe('Mars launch windows', () => {
  it('open for a few weeks every 26 months, out and back at different times', () => {
    expect(SYNODIC_H / 24).toBeGreaterThan(770);
    expect(SYNODIC_H / 24).toBeLessThan(790);
    let open = 0;
    for (let t = 0; t < SYNODIC_H; t += 6) if (marsWindow(t).open) open += 6;
    expect(open).toBeGreaterThan(900);
    expect(open).toBeLessThan(1000);
    // The way home opens at a different time from the way out.
    let both = 0;
    for (let t = 0; t < SYNODIC_H; t += 6) if (marsWindow(t).open && marsWindow(t, true).open) both++;
    expect(both).toBe(0);
  });
  it('a ship cannot leave for Mars outside a window', () => {
    const s = earthBase(31);
    const v = flyFromEarth(s, ARES);
    const w = marsWindow(s.t);
    if (w.open) s.t += w.hours + 10;
    expect(toMarsWhy(s, v).why).toContain('window');
  });
});

describe('to Mars and back', () => {
  it('an Ares probe aerocaptures and lands on Mars', () => {
    const s = earthBase(32);
    const v = flyFromEarth(s, ARES);
    waitForWindow(s);
    expect(toMarsWhy(s, v)).toEqual({ why: '', warn: '' });
    expect(toMars(s, v.id)).toBe('');
    expect(v.t1 - v.t0).toBeCloseTo(MARS_TRANSFER_H);
    arrive(s);
    expect(v.loc).toBe('lmo');
    expect(s.goals).toContain('marsorbit');
    expect(landCheck(s, v, 'mars')).toEqual({ errors: [], hard: [] });
    const r = land(s, v.id, 'mars');
    expect(typeof r === 'string' ? r : r.good).toBe(true);
    expect(s.goals).toContain('marslanding');
  });
  it('without a heat shield a lander cannot come down through the air', () => {
    const s = earthBase(33);
    const v = flyFromEarth(s, ARES.filter((x) => x.p !== 'heatshield'));
    waitForWindow(s);
    expect(toMars(s, v.id)).toBe('');
    arrive(s);
    if (v.loc === 'lmo') expect(landCheck(s, v, 'mars').hard.join()).toContain('heat shield');
  });
  it('a Pathfinder founds a Mars colony, a Red Hawk flies the crew home', () => {
    const s = earthBase(34);
    for (let i = 0; i < 3; i++) s.survivors.push({ id: 600 + i, name: 'M' + i, spec: 'none', site: s.cur, job: { t: 'idle' }, injuredUntil: 0 });
    const crew = idlePeople(s, s.cur).slice(0, 3).map((p) => p.id);
    const v = flyFromEarth(s, PATHFINDER, { crew });
    waitForWindow(s);
    expect(toMarsWhy(s, v).why).toBe('');
    expect(toMars(s, v.id)).toBe('');
    arrive(s);
    expect(v.loc).toBe('lmo');
    const lc = landCheck(s, v, 'mars');
    expect(lc.errors.concat(lc.hard)).toEqual([]);
    land(s, v.id, 'mars');
    const col = s.sites.find((x) => x.body === 'mars')!;
    expect(col).toBeTruthy();
    expect(people(s, col.id).length).toBe(3);
    expect(s.goals).toContain('marscolony');
    // Build up the colony and launch home.
    s.cur = col.id;
    rich(s);
    build(s, 'icedrill');
    build(s, 'sabatier');
    expect(blds(col, 'sabatier').length).toBe(1);
    build(s, 'assembly');
    build(s, 'pad').level = 2;
    expect(orderRocket(s, col.id, 'Red Hawk', RED_HAWK)).toBe('');
    const r = s.rockets[s.rockets.length - 1]; r.done = true;
    col.weather = 'clear';
    const o = { target: 'orbit' as const, crew: crew.slice(0, 3), cargo: {}, turn: 'normal' as const, altKm: 100 };
    expect(launchCheck(s, r.id, o).errors).toEqual([]);
    let rep = surfaceLaunch(s, r.id, o);
    for (let i = 0; i < 5 && typeof rep !== 'string' && !rep.good; i++) {
      orderRocket(s, col.id, 'Red Hawk', RED_HAWK); const r2 = s.rockets[s.rockets.length - 1]; r2.done = true;
      rep = surfaceLaunch(s, r2.id, o);
    }
    if (typeof rep === 'string') throw new Error(rep);
    expect(rep.good).toBe(true);
    expect(s.goals).toContain('marslaunch');
    const hawk = s.vessels[s.vessels.length - 1];
    expect(hawk.loc).toBe('lmo');
    expect(vesselDv(hawk)).toBeGreaterThan(MARS_DV.tei + 100);
    waitForWindow(s, true);
    expect(fromMarsWhy(s, hawk)).toBe('');
    expect(fromMars(s, hawk.id)).toBe('');
    arrive(s);
    expect(hawk.loc).toBe('leo');
    expect(returnHome(s, hawk.id)).toBe('');
    expect(s.goals).toContain('marsreturn');
    expect(s.flags.era5).toBe(true);
  });
});

describe('the sandbox', () => {
  it('has everything, builds instantly, and saves in its own slot', () => {
    const s = newSandbox(5);
    expect(s.known.length).toBe(TECHS.length);
    expect(s.sites.map((x) => x.body)).toEqual(['earth', 'moon', 'mars', 'ceres']);
    expect(orderRocket(s, s.cur, 'Ares', ARES)).toBe('');
    expect(s.rockets[0].done).toBe(true);
    const st = curSite(s);
    st.res.metal = 0;
    tick(s, 1);
    expect(st.res.metal).toBeGreaterThan(1000);
    // A window can be skipped to.
    const w = marsWindow(s.t);
    if (!w.open) expect(skipToWindow(s)).toBe('');
    expect(marsWindow(s.t).open).toBe(true);
    const mem: Record<string, string> = {};
    const store = { setItem: (k: string, v: string) => { mem[k] = v; }, getItem: (k: string) => mem[k] ?? null };
    save(s, store);
    expect(hasSave(store)).toBe(false);
    expect(hasSave(store, SANDBOX_KEY)).toBe(true);
    expect(load(store, SANDBOX_KEY)!.flags.sandbox).toBe(true);
  });
  it('can launch from Mars straight away', () => {
    const s = newSandbox(6);
    const mars = s.sites.find((x) => x.body === 'mars')!;
    s.cur = mars.id;
    mars.weather = 'clear';
    expect(orderRocket(s, mars.id, 'Hawk', RED_HAWK)).toBe('');
    const r = s.rockets[s.rockets.length - 1];
    expect(launchCheck(s, r.id, { target: 'orbit', crew: [], cargo: {}, turn: 'normal', altKm: 100 }).errors).toEqual([]);
  });
});

void makeSite;
