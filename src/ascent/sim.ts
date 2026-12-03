// Ascent: the whole game state and its rules. Pure (seeded RNG, no DOM), so it can be saved, tested and,
// one day, run on a server.
import {
  BDef, BKind, BUILDINGS, Cost, GEAR, GOALS, Gear, NAMES, PAD_MAX, PAD_UPGRADE, PARTS, PART_ORDER, PROP_SPLIT, PartId, RES, RES_LIST, RES_MASS, Res,
  SITES, SPECS, SiteType, Spec, TECH, TECHS, TechId, WEATHER, Weather, ZONES, costText, whereOk, whereText,
} from './data';
import {
  Ascent, AscentCfg, CERES, DV, DesignPart, EARTH, Failure, LFUELS, LFuel, MARS, MARS_DV, MOON, PLANETS, PStage, Planet, StageInfo, StageState,
  TRANSFER_H, WINDOW_HALF_H, YEAR_H, activeThrust, analyze, noProp,
  cloneStates, dvLeft, freshStates, massFrom, newAscent, spendDv, toStages,
} from './physics';
import { BodyId, Craft, FS, SB, advance, airVel, circularFs, kepOf, lowOrbitOf } from './space';
import { checkDesign } from './checks';

export const SAVE_VERSION = 1;
/** Game hours per real second at 1×. */
export const HOURS_PER_SEC = 0.5;

export type Job =
  | { t: 'idle' } | { t: 'work'; b: number } | { t: 'exp'; e: number } | { t: 'crew'; v: number } | { t: 'convoy'; c: number } | { t: 'flight' };
export interface Survivor {
  id: number; name: string; spec: Spec; site: number | null; job: Job; injuredUntil: number;
  trapped?: { zone: string; until: number };
}
export interface Bld { id: number; kind: BKind; x: number; level: number; prog: number; done: boolean; damagedUntil?: number; queue?: number; qProg?: number }
export interface Site {
  id: number; type: SiteType; name: string; body: Body; bld: Bld[]; res: Record<Res, number>; gear: Record<Gear, number>;
  weather: Weather; wUntil: number; wNext: Weather; morale: number; battery: number; zones: Record<string, number>; founded: number;
  /** For the UI: last hour's power and resource flows. */
  pMade: number; pUsed: number; flow: Partial<Record<Res, number>>;
}
export interface Expedition { id: number; site: number; zone: string; team: number[]; gear: Gear[]; start: number; end: number; stormed?: boolean }
export interface Design { id: number; name: string; parts: DesignPart[] }
export interface Rocket { id: number; name: string; parts: DesignPart[]; site: number; prog: number; need: number; done: boolean }
export type Body = 'earth' | 'moon' | 'mars' | 'ceres';
/** Low orbits: Earth, the Moon, Mars, Ceres and Jupiter. */
export type VLoc = 'leo' | 'transfer' | 'llo' | 'lmo' | 'lco' | 'ljo' | 'free';
export interface Vessel {
  id: number; name: string; parts: DesignPart[]; stage: number; sts: StageState[]; loc: VLoc; t0: number; t1: number;
  crew: number[]; cargo: Cost; home: number; phase: number;
  /** Transfers: 'out' is Earth orbit to the Moon, 'in' is lunar orbit back to Earth orbit. 'tomars' and 'frommars' are the
   *  trips out to a planet and back home from one: the planet is dest (Mars when missing, as in older saves). */
  dir?: 'out' | 'in' | 'tomars' | 'frommars';
  dest?: Planet;
  /** Launched from the Moon: its fuel counts as Moon-made. */
  moonMade?: boolean;
  /** Has come back from Mars, or Ceres (for goals and reports). */
  fromMars?: boolean;
  fromCeres?: boolean;
  /** Flown by hand (loc 'free'): where it is and where it is going, and the worlds it has been near. */
  fs?: FS;
  been?: BodyId[];
  chuteOpen?: boolean;
}
export type Orbit = Exclude<VLoc, 'transfer' | 'free'>;
/** On the way somewhere: not parked in an orbit the rest of the game knows. */
export const moving = (v: Vessel) => v.loc === 'transfer' || v.loc === 'free';
export const ORBIT_NAME: Record<Orbit, string> = { leo: '🌍 Low Earth orbit', llo: '🌕 Lunar orbit', lmo: '🔴 Mars orbit', lco: '☄️ Ceres orbit', ljo: '🟠 Jupiter orbit' };
/** The planet a low orbit circles, if it is not Earth or the Moon. */
export const planetAt = (loc: VLoc | Orbit): Planet | null => (loc === 'lmo' ? 'mars' : loc === 'lco' ? 'ceres' : loc === 'ljo' ? 'jupiter' : null);
/** No air: no weather, and the sky is black. */
export const airless = (b: Body) => b === 'moon' || b === 'ceres';
export interface Station {
  id: number; name: string; loc: Orbit; mods: Partial<Record<PartId, number>>; crew: number[];
  /** Fuel in the depot, tonnes of propellant (already mixed). */
  fuel: Record<LFuel, number>;
  food: number; phase: number;
}
export type SatKind = 'weather' | 'comms' | 'survey';
export interface Sat { id: number; kind: SatKind; name: string; phase: number; alt: number }
export interface Convoy { id: number; from: number; to: number | null; type?: SiteType; team: number[]; cargo: Cost; start: number; end: number }
export interface Report { title: string; icon: string; lines: string[]; good: boolean; log?: { t: number; text: string; kind?: string }[]; /** Offer to fly this ship. */ fly?: number;
  /** Advice after a failure, a design that might work, and a rocket ready to try again. */ tips?: string[]; fix?: { parts: DesignPart[]; changes: string[]; name: string }; relaunch?: number }
export interface LogLine { t: number; text: string; kind: 'good' | 'bad' | 'info' }
export interface FlightMeta {
  rocket: Rocket; site: number; target: 'sub' | 'orbit'; crew: number[]; cargo: Cost; targetAlt: number; guided: boolean; escape: boolean; name: string;
}

export interface State {
  v: number; seed: number; rng: number; t: number;
  sites: Site[]; cur: number; survivors: Survivor[]; nextId: number;
  known: TechId[]; researching: TechId | null; rp: number;
  designs: Design[]; rockets: Rocket[]; exps: Expedition[]; convoys: Convoy[]; vessels: Vessel[]; sats: Sat[]; stations: Station[];
  landers: { site: SiteType; name: string }[];
  goals: string[]; log: LogLine[]; reports: Report[]; toasts: string[];
  flags: Record<string, boolean>; science: Record<string, number>;
  stats: { launches: number; failures: number; expeditions: number; recruits: number; lost: number; moonFuel?: number; refuels?: number; moonLaunches?: number; marsLaunches?: number; ceresLaunches?: number };
  flight: FlightMeta | null; won: boolean;
  /** The ship being flown by hand right now (its free flight is driven by the flight screen, not by tick). */
  flying?: number | null;
}

// ---------- random ----------
export function rand(s: State): number {
  let t = (s.rng = (s.rng + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = <T,>(s: State, arr: T[]): T => arr[Math.floor(rand(s) * arr.length)];
function weighted<T extends string>(s: State, w: Partial<Record<T, number>>): T {
  const entries = Object.entries(w) as [T, number][];
  let total = 0;
  for (const [, n] of entries) total += n;
  let r = rand(s) * total;
  for (const [k, n] of entries) { r -= n; if (r <= 0) return k; }
  return entries[0][0];
}

// ---------- helpers ----------
export const zeroRes = (): Record<Res, number> => Object.fromEntries(RES_LIST.map((r) => [r, 0])) as Record<Res, number>;
export const site = (s: State, id: number) => s.sites.find((x) => x.id === id)!;
export const curSite = (s: State) => site(s, s.cur);
export const survivor = (s: State, id: number) => s.survivors.find((x) => x.id === id)!;
export const knows = (s: State, t?: TechId) => !t || s.known.includes(t);
export const hasSat = (s: State, k: SatKind) => s.sats.some((x) => x.kind === k);
export const blds = (st: Site, kind: BKind, done = true) => st.bld.filter((b) => b.kind === kind && (!done || b.done));
export const people = (s: State, siteId: number) => s.survivors.filter((p) => p.site === siteId);
export const healthy = (s: State, p: Survivor) => p.injuredUntil <= s.t && !p.trapped;
export const idlePeople = (s: State, siteId: number) => people(s, siteId).filter((p) => p.job.t === 'idle' && healthy(s, p));
export const workers = (s: State, b: Bld) => s.survivors.filter((p) => p.job.t === 'work' && p.job.b === b.id);
export function housing(st: Site): number {
  return st.bld.reduce((n, b) => n + (b.done ? BUILDINGS[b.kind].housing ?? 0 : 0), 0);
}
export function canAfford(st: Site, c: Cost): boolean {
  return (Object.entries(c) as [Res, number][]).every(([r, n]) => st.res[r] >= n - 1e-9);
}
export function pay(st: Site, c: Cost) {
  for (const [r, n] of Object.entries(c) as [Res, number][]) st.res[r] = Math.max(0, st.res[r] - n);
}
export function addRes(st: Site, c: Cost, k = 1) {
  for (const [r, n] of Object.entries(c) as [Res, number][]) st.res[r] += n * k;
}
export function missing(st: Site, c: Cost): string {
  const m = (Object.entries(c) as [Res, number][]).filter(([r, n]) => st.res[r] < n - 1e-9).map(([r, n]) => `${RES[r].icon}${Math.ceil(n - st.res[r])}`);
  return m.length ? `Need ${m.join(' ')} more` : '';
}
function say(s: State, text: string, kind: LogLine['kind'] = 'info', toast = true) {
  s.log.push({ t: s.t, text, kind });
  if (s.log.length > 200) s.log.splice(0, s.log.length - 200);
  if (toast) s.toasts.push(text);
}
export function dayOf(t: number) { return Math.floor(t / 24) + 1; }
export function clock(t: number) {
  const h = Math.floor(t % 24), m = Math.floor((t % 1) * 60);
  return `Day ${dayOf(t)}, ${String(h).padStart(2, '0')}:${String(m - (m % 10)).padStart(2, '0')}`;
}
const newId = (s: State) => s.nextId++;

function makeSurvivor(s: State, siteId: number, spec: Spec = 'none'): Survivor {
  const used = new Set(s.survivors.map((p) => p.name));
  const free = NAMES.filter((n) => !used.has(n));
  const name = free.length ? pick(s, free) : `${pick(s, NAMES)} ${s.nextId}`;
  const p: Survivor = { id: newId(s), name, spec, site: siteId, job: { t: 'idle' }, injuredUntil: 0 };
  s.survivors.push(p);
  return p;
}

export function makeSite(s: State, type: SiteType, t: number): Site {
  const d = SITES[type];
  const st: Site = {
    id: newId(s), type, name: d.name, body: d.body, bld: [], res: zeroRes(), gear: { crowbar: 0, rope: 0, radsuit: 0, truck: 0 },
    weather: 'clear', wUntil: t + 10, wNext: 'cloudy', morale: 1, battery: 0, zones: {}, founded: t, pMade: 0, pUsed: 0, flow: {},
  };
  for (const z of d.zones) st.zones[z] = 1;
  if (!airless(d.body)) st.wNext = weighted(s, d.weather);
  return st;
}

export function newGame(seed = Date.now() % 1e9): State {
  const s: State = {
    v: SAVE_VERSION, seed, rng: seed | 0, t: 7, sites: [], cur: 0, survivors: [], nextId: 1,
    known: [], researching: null, rp: 0, designs: [], rockets: [], exps: [], convoys: [], vessels: [], sats: [], stations: [], landers: [],
    goals: [], log: [], reports: [], toasts: [], flags: {}, science: {},
    stats: { launches: 0, failures: 0, expeditions: 0, recruits: 0, lost: 0 }, flight: null, won: false,
  };
  const home = makeSite(s, 'home', s.t);
  s.sites.push(home);
  s.cur = home.id;
  home.res.scrap = 110;
  home.res.food = 40;
  home.res.metal = 10;
  home.bld.push({ id: newId(s), kind: 'shelter', x: 13, level: 1, prog: 6, done: true });
  home.bld.push({ id: newId(s), kind: 'handgen', x: 15, level: 1, prog: 4, done: true });
  home.bld.push({ id: newId(s), kind: 'salvage', x: 9, level: 1, prog: 8, done: true });
  for (let i = 0; i < 3; i++) makeSurvivor(s, home.id, i === 0 ? 'scavenger' : 'none');
  s.designs.push({ id: newId(s), name: 'Firefly (sounding rocket)', parts: [{ p: 'sounding', n: 1 }, { p: 'science', n: 1 }, { p: 'kero_xs', n: 1 }, { p: 'old_sparrow', n: 1 }] });
  say(s, 'Day 1. Three survivors, one shelter, and a dream of leaving.', 'info', false);
  return s;
}

// ---------- building ----------
export function buildWhy(s: State, st: Site, kind: BKind): string {
  const d = BUILDINGS[kind];
  if (!knows(s, d.tech)) return `Needs research: ${TECH[d.tech!].name}`;
  if (!whereOk(d.where, st.body)) return whereText[d.where];
  if (kind === 'icedrill' && st.type !== 'pole' && st.body !== 'mars' && st.body !== 'ceres') return 'Only at the lunar poles, on Mars or on Ceres';
  if (kind === 'habitat') return 'Landed from Earth';
  if (d.unique && st.bld.some((b) => b.kind === kind)) return 'Only one per site';
  return missing(st, d.cost);
}
export function placeOk(st: Site, kind: BKind, x: number): boolean {
  const w = BUILDINGS[kind].size;
  if (x < 0 || x + w > SITES[st.type].width) return false;
  return !st.bld.some((b) => x < b.x + BUILDINGS[b.kind].size && b.x < x + w);
}
export function freeSpot(st: Site, kind: BKind, near: number): number {
  const W = SITES[st.type].width;
  for (let d = 0; d < W; d++) {
    for (const x of [near + d, near - d]) if (placeOk(st, kind, x)) return x;
  }
  return -1;
}
export function placeBuilding(s: State, siteId: number, kind: BKind, x: number): string {
  const st = site(s, siteId);
  const why = buildWhy(s, st, kind);
  if (why) return why;
  if (!placeOk(st, kind, x)) return 'No room there';
  pay(st, BUILDINGS[kind].cost);
  st.bld.push({ id: newId(s), kind, x, level: 1, prog: 0, done: false });
  return '';
}
export function demolish(s: State, bId: number) {
  for (const st of s.sites) {
    const b = st.bld.find((x) => x.id === bId);
    if (!b || b.kind === 'habitat') continue;
    for (const p of workers(s, b)) p.job = { t: 'idle' };
    addRes(st, BUILDINGS[b.kind].cost, b.done ? 0.5 : 1);
    st.bld = st.bld.filter((x) => x !== b);
    if (b.kind === 'assembly') s.rockets = s.rockets.filter((r) => r.site !== st.id || r.done);
  }
}
export function upgradeWhy(s: State, st: Site, b: Bld): string {
  if (b.kind === 'pad') {
    if (b.level >= 3) return 'Fully upgraded';
    if (b.level === 1 && !knows(s, 'pad2')) return `Needs research: ${TECH.pad2.name}`;
    if (b.level === 2 && !knows(s, 'heavy')) return `Needs research: ${TECH.heavy.name}`;
    return missing(st, PAD_UPGRADE[b.level + 1]);
  }
  if (b.kind === 'beacon') return b.level >= 2 ? 'Fully upgraded' : missing(st, { metal: 40, electronics: 15 });
  return 'Cannot upgrade';
}
export function upgrade(s: State, siteId: number, bId: number): string {
  const st = site(s, siteId);
  const b = st.bld.find((x) => x.id === bId);
  if (!b) return 'Gone';
  const why = upgradeWhy(s, st, b);
  if (why) return why;
  pay(st, b.kind === 'pad' ? PAD_UPGRADE[b.level + 1] : { metal: 40, electronics: 15 });
  b.level++;
  say(s, `${BUILDINGS[b.kind].name} upgraded to level ${b.level}.`, 'good');
  return '';
}
/** Pads are rated by weight, so in lower gravity they hold more mass. */
export const BODY_G: Record<Body, number> = { earth: 9.81, moon: MOON.g, mars: MARS.g, ceres: CERES.g };
export const padMax = (st: Site) => { const p = blds(st, 'pad')[0]; return p ? Math.round(PAD_MAX[p.level] * 9.81 / BODY_G[st.body]) : 0; };

const specBonus = (kind: BKind, sp: Spec) =>
  (sp === 'scientist' && kind === 'lab') || (sp === 'engineer' && (kind === 'workshop' || kind === 'assembly' || kind === 'smelter' || kind === 'lsmelter')) ? 1.5 : 1;

/** Put one more (or one fewer) survivor to work in a building. */
export function assign(s: State, bId: number, delta: 1 | -1): string {
  const st = s.sites.find((x) => x.bld.some((b) => b.id === bId));
  if (!st) return 'Gone';
  const b = st.bld.find((x) => x.id === bId)!;
  const d = BUILDINGS[b.kind];
  const ws = workers(s, b);
  if (delta > 0) {
    if (!d.workers) return 'No jobs here';
    if (ws.length >= d.workers) return 'Full';
    const idle = idlePeople(s, st.id);
    if (!idle.length) return 'Nobody is free. Recruit more survivors, or move someone.';
    idle.sort((a, c) => specBonus(b.kind, c.spec) - specBonus(b.kind, a.spec));
    idle[0].job = { t: 'work', b: b.id };
  } else {
    if (!ws.length) return '';
    ws.sort((a, c) => specBonus(b.kind, a.spec) - specBonus(b.kind, c.spec));
    ws[0].job = { t: 'idle' };
  }
  return '';
}

// ---------- research ----------
export function techWhy(s: State, t: TechId): string {
  if (s.known.includes(t)) return 'Done';
  const miss = TECH[t].req.filter((r) => !s.known.includes(r));
  return miss.length ? `Needs ${miss.map((r) => TECH[r].name).join(', ')}` : '';
}
export function startResearch(s: State, t: TechId | null): string {
  if (t && techWhy(s, t)) return techWhy(s, t);
  s.researching = t;
  return '';
}
function addResearch(s: State, n: number) {
  s.rp += n;
  while (s.researching && s.rp >= TECH[s.researching].cost) {
    const t = TECH[s.researching];
    s.rp -= t.cost;
    s.known.push(t.id);
    say(s, `Research complete: ${t.icon} ${t.name}`, 'good');
    if (t.id === 'oldmaps') revealSpaceport(s, 'Old maps show the way to the Old Spaceport!');
    // Leftover points stay banked for whatever is picked next.
    s.researching = null;
  }
}
function revealSpaceport(s: State, why: string) {
  if (s.flags.spaceport) return;
  s.flags.spaceport = true;
  say(s, why, 'good');
}

// ---------- recruiting ----------
export function recruitCost(): Cost { return { food: 10 }; }
export function recruit(s: State, siteId: number): string {
  const st = site(s, siteId);
  const b = blds(st, 'beacon')[0];
  if (!b) return 'Build a Radio Beacon first';
  const pending = (b.queue ?? 0);
  if (people(s, st.id).length + pending >= housing(st)) return 'No room: build more housing';
  const m = missing(st, recruitCost());
  if (m) return m;
  pay(st, recruitCost());
  b.queue = pending + 1;
  return '';
}
export const recruitHours = (b: Bld) => (b.level >= 2 ? 8 : 12);

// ---------- expeditions ----------
export function zoneVisible(s: State, z: string) { return !ZONES[z].hidden || s.flags.spaceport; }
export function expeditionRisk(s: State, st: Site, zone: string, team: number[], gear: Gear[]): { risk: number; hints: string[] } {
  const z = ZONES[zone];
  const hints: string[] = [];
  let risk = 0.05 + z.danger * 0.08;
  risk -= 0.03 * (team.length - 1);
  const scav = team.filter((id) => survivor(s, id).spec === 'scavenger').length;
  risk -= 0.05 * scav;
  if (gear.includes('rope')) risk -= 0.04;
  if (z.danger >= 3) {
    if (gear.includes('radsuit')) risk -= 0.08;
    else { risk += 0.15; hints.push('Bring rad suits: toxic leaks are likely here.'); }
  }
  if (st.weather === 'storm') { risk += 0.15; hints.push('A dust storm is blowing.'); }
  if (st.weather === 'acid') { risk += 0.06; hints.push('Acid rain makes the ruins slick.'); }
  if (!gear.includes('rope') && z.danger >= 2) hints.push('Rope cuts the chance of getting trapped.');
  if (team.length === 1 && z.danger >= 2) hints.push('A bigger team is safer.');
  if (!scav && z.danger >= 2) hints.push('A Scavenger specialist helps a lot.');
  return { risk: Math.max(0.02, Math.min(0.85, risk)), hints };
}
export function riskLabel(r: number) { return r < 0.12 ? 'Low' : r < 0.25 ? 'Moderate' : r < 0.45 ? 'High' : 'Extreme'; }
export function expeditionHours(st: Site, zone: string, gear: Gear[]) {
  void st;
  return ZONES[zone].hours * (gear.includes('truck') ? 0.5 : 1);
}
export function sendExpedition(s: State, siteId: number, zone: string, team: number[], gear: Gear[]): string {
  const st = site(s, siteId);
  if (!blds(st, 'salvage').length) return 'Build a Salvage Yard first';
  if (!st.zones[zone] && st.zones[zone] !== 0) return 'Not reachable from here';
  if (!zoneVisible(s, zone)) return 'Unknown';
  if (!team.length || team.length > 4) return 'Pick 1 to 4 people';
  for (const id of team) {
    const p = survivor(s, id);
    if (p.site !== siteId || !healthy(s, p) || (p.job.t !== 'idle' && p.job.t !== 'work')) return `${p.name} cannot go`;
  }
  for (const g of gear) if (st.gear[g] < 1) return `No ${GEAR[g].name}`;
  if (gear.includes('truck') && st.res.kerosene < 3) return 'The truck needs 3 ⛽';
  if (gear.includes('truck')) st.res.kerosene -= 3;
  for (const g of gear) st.gear[g]--;
  const e: Expedition = { id: newId(s), site: siteId, zone, team, gear, start: s.t, end: s.t + expeditionHours(st, zone, gear) };
  s.exps.push(e);
  for (const id of team) survivor(s, id).job = { t: 'exp', e: e.id };
  s.stats.expeditions++;
  return '';
}
export function craftGear(s: State, siteId: number, g: Gear): string {
  const st = site(s, siteId);
  if (!blds(st, 'salvage').length) return 'Build a Salvage Yard first';
  if (!knows(s, GEAR[g].tech)) return `Needs research: ${TECH[GEAR[g].tech!].name}`;
  const m = missing(st, GEAR[g].cost);
  if (m) return m;
  pay(st, GEAR[g].cost);
  st.gear[g]++;
  return '';
}

function resolveExpedition(s: State, e: Expedition) {
  const st = site(s, e.site);
  const z = ZONES[e.zone];
  const team = e.team.map((id) => survivor(s, id)).filter(Boolean);
  const lines: string[] = [];
  const { risk } = expeditionRisk(s, st, e.zone, e.team, e.gear);
  const rich = st.zones[e.zone] ?? 0.5;
  const scav = team.filter((p) => p.spec === 'scavenger').length;
  let mult = (0.25 + 0.75 * rich) * (0.6 + 0.2 * team.length) * (1 + 0.15 * scav);
  if (e.gear.includes('crowbar')) mult *= 1.25;
  if (e.gear.includes('truck')) mult *= 1.5;
  if (hasSat(s, 'survey')) mult *= 1.2;
  if (e.stormed) { mult *= 0.3; lines.push('🌪️ A dust storm drove the team back early.'); }
  let good = true;
  const keepGear = new Set(e.gear);
  // Bad luck
  let bads = rand(s) < risk ? 1 : 0;
  if (bads && rand(s) < risk * 0.5) bads++;
  const trappedIds: number[] = [];
  for (let i = 0; i < bads; i++) {
    const w: Record<string, number> = { injury: 40, gear: e.gear.length ? 20 : 0, trapped: e.gear.includes('rope') ? 6 : 18, toxic: z.danger >= 3 && !e.gear.includes('radsuit') ? 30 : 4 };
    const ev = weighted(s, w);
    good = false;
    if (ev === 'injury') {
      const p = pick(s, team);
      p.injuredUntil = s.t + 36 + rand(s) * 24;
      lines.push(`🩹 ${p.name} was hurt in a fall and needs ${Math.round(p.injuredUntil - s.t)} hours to recover.`);
    } else if (ev === 'gear') {
      const g = pick(s, e.gear);
      keepGear.delete(g);
      lines.push(`💔 The ${GEAR[g].name.toLowerCase()} ${g === 'truck' ? 'broke down and was left behind' : 'were lost'}.`);
    } else if (ev === 'trapped' && team.length) {
      const free = team.filter((p) => !trappedIds.includes(p.id));
      if (free.length) {
        const p = pick(s, free);
        trappedIds.push(p.id);
        p.trapped = { zone: e.zone, until: s.t + 48 };
        lines.push(`🧱 A floor gave way and ${p.name} is trapped in the ${z.name}! Send a team there within 48 hours to dig them out.`);
      }
    } else {
      const hurt = team.filter(() => rand(s) < 0.6);
      if (!hurt.length) hurt.push(pick(s, team));
      for (const p of hurt) p.injuredUntil = s.t + 30 + rand(s) * 20;
      lines.push(`☣️ A toxic leak! ${hurt.map((p) => p.name).join(', ')} got sick.`);
      mult *= 0.6;
    }
  }
  // Loot
  const loot: Cost = {};
  for (const [r, n] of Object.entries(z.loot) as [Res, number][]) {
    let v = n * mult * (0.6 + rand(s) * 0.8);
    if (r === 'oldparts') v = Math.floor(v + rand(s));
    else v = Math.round(v);
    if (v > 0) loot[r] = v;
  }
  // Good luck
  if (!e.stormed && rand(s) < 0.06 + 0.03 * scav) {
    const r = z.loot.electronics ? 'electronics' : 'metal';
    loot[r] = (loot[r] ?? 0) + Math.round(10 + rand(s) * 15);
    lines.push(`🎁 They found a sealed cache: extra ${RES[r].name.toLowerCase()}!`);
  }
  if (!e.stormed && rand(s) < z.blueprint) {
    const n = 20 + Math.round(rand(s) * 25);
    addResearch(s, n);
    lines.push(`📜 Old blueprints! +${n} research.`);
  }
  // Rescue anyone trapped here
  for (const p of s.survivors) {
    if (p.trapped && p.trapped.zone === e.zone && p.site === e.site && !team.includes(p) && !trappedIds.includes(p.id)) {
      if (rand(s) < 0.85) {
        p.trapped = undefined;
        p.injuredUntil = s.t + 24;
        lines.push(`🙌 They dug ${p.name} out! Bruised, but alive.`);
      } else lines.push(`😟 They searched for ${p.name} but could not reach them yet.`);
    }
  }
  let joined = 0;
  if (!e.stormed && rand(s) < z.rescue + 0.04 * scav) {
    const room = housing(st) - people(s, st.id).length - (blds(st, 'beacon')[0]?.queue ?? 0);
    if (room > 0) {
      const spec: Spec = rand(s) < 0.35 ? pick(s, ['engineer', 'scientist', 'scavenger', 'pilot'] as Spec[]) : 'none';
      const p = makeSurvivor(s, st.id, spec);
      joined++;
      lines.push(`🤝 They met ${p.name}${spec !== 'none' ? `, ${SPECS[spec].name.toLowerCase() === 'pilot' ? 'a pilot' : 'an ' + SPECS[spec].name.toLowerCase()}` : ''}, who came back with them.`);
    } else lines.push('👋 They met a survivor, but there was no room at camp. Build more housing!');
  }
  addRes(st, loot);
  for (const g of keepGear) st.gear[g]++;
  st.zones[e.zone] = Math.max(0, rich - 0.06);
  for (const p of team) if (!trappedIds.includes(p.id)) p.job = { t: 'idle' };
  for (const id of trappedIds) survivor(s, id).job = { t: 'idle' };
  const lootTxt = costText(loot);
  lines.unshift(lootTxt ? `Brought back ${lootTxt}.` : 'Came back empty-handed.');
  if (rich < 0.3) lines.push(`The ${z.name} is nearly picked clean.`);
  s.reports.push({ title: `${z.name} expedition is back`, icon: z.icon, lines, good: good && !e.stormed });
  say(s, `Expedition back from the ${z.name}. ${lootTxt}`, good ? 'good' : 'bad', false);
  void joined;
}

// ---------- convoys and new sites ----------
export const FOUND_COST: Cost = { food: 30, metal: 50, kerosene: 10 };
export function foundWhy(s: State, fromId: number, type: SiteType, team: number[]): string {
  if (!knows(s, 'convoys')) return `Needs research: ${TECH.convoys.name}`;
  if (s.sites.some((x) => x.type === type) || s.convoys.some((c) => c.type === type)) return 'Already there';
  const st = site(s, fromId);
  if (st.body !== 'earth') return 'Convoys leave from Earth sites';
  if (team.length !== 2) return 'Send 2 settlers';
  for (const id of team) {
    const p = survivor(s, id);
    if (p.site !== fromId || !healthy(s, p) || (p.job.t !== 'idle' && p.job.t !== 'work')) return `${p.name} cannot go`;
  }
  return missing(st, FOUND_COST);
}
export function foundSite(s: State, fromId: number, type: SiteType, team: number[]): string {
  const why = foundWhy(s, fromId, type, team);
  if (why) return why;
  const st = site(s, fromId);
  pay(st, FOUND_COST);
  const c: Convoy = { id: newId(s), from: fromId, to: null, type, team, cargo: { food: 20, metal: 40, scrap: 40 }, start: s.t, end: s.t + 48 };
  s.convoys.push(c);
  for (const id of team) { const p = survivor(s, id); p.job = { t: 'convoy', c: c.id }; p.site = null; }
  say(s, `A convoy sets out to found ${SITES[type].name}.`, 'info');
  return '';
}
export function sendSupplies(s: State, fromId: number, toId: number, cargo: Cost): string {
  if (!knows(s, 'convoys')) return `Needs research: ${TECH.convoys.name}`;
  const st = site(s, fromId), to = site(s, toId);
  if (st.body !== 'earth' || to.body !== 'earth') return 'Trucks only drive between Earth sites';
  const total = Object.values(cargo).reduce((a, b) => a + (b ?? 0), 0);
  if (total <= 0) return 'Load something';
  if (total > 150) return 'A convoy carries 150 at most';
  const need: Cost = { ...cargo, kerosene: (cargo.kerosene ?? 0) + 4 };
  const m = missing(st, need);
  if (m) return m;
  pay(st, need);
  s.convoys.push({ id: newId(s), from: fromId, to: toId, team: [], cargo, start: s.t, end: s.t + 24 });
  return '';
}
function arriveConvoy(s: State, c: Convoy) {
  let cargo = c.cargo;
  let lostTxt = '';
  if (rand(s) < 0.06) {
    cargo = Object.fromEntries(Object.entries(cargo).map(([r, n]) => [r, Math.floor((n ?? 0) * 0.75)]));
    lostTxt = ' A flash flood washed out the road and some cargo was lost.';
  }
  if (c.to === null && c.type) {
    const st = makeSite(s, c.type, s.t);
    s.sites.push(st);
    st.bld.push({ id: newId(s), kind: 'shelter', x: Math.floor(SITES[c.type].width / 2) - 1, level: 1, prog: 6, done: true });
    addRes(st, cargo);
    for (const id of c.team) { const p = survivor(s, id); p.site = st.id; p.job = { t: 'idle' }; }
    s.reports.push({ title: `${st.name} founded`, icon: SITES[c.type].icon, good: true, lines: [SITES[c.type].about, SITES[c.type].perks, lostTxt].filter(Boolean) });
    say(s, `${st.name} founded!`, 'good');
  } else if (c.to !== null) {
    addRes(site(s, c.to), cargo);
    say(s, `Supply convoy reached ${site(s, c.to).name}.${lostTxt}`, lostTxt ? 'bad' : 'good');
  }
}

// ---------- rockets ----------
export interface DesignInfo {
  stages: PStage[]; info: StageInfo[]; mass: number; dvVac: number; dvAscent: number; cost: Cost; hours: number; prop: Cost;
  guided: boolean; seats: number; sats: SatKind[]; unprotected: string[]; legs: boolean; chute: boolean; escape: boolean; cargoCap: number;
  habitat: number; science: number; cda: number; problems: string[]; locked: PartId[];
}
export const cargoT = (c: Cost) => (Object.entries(c) as [Res, number][]).reduce((a, [r, n]) => a + (n ?? 0) * RES_MASS[r], 0);
export const cargoKg = (c: Cost) => cargoT(c) * 1000;
export function designInfo(s: State | null, parts: DesignPart[], g = 9.81, atmo = true, cargo: Cost = {}): DesignInfo {
  const stages = toStages(parts, cargoKg(cargo));
  const info = parts.length ? analyze(stages, g, atmo) : [];
  const cost: Cost = {};
  const prop: Cost = {};
  let dry = 0, maxD = 0, srbArea = 0, nParts = 0;
  let guided = false, seats = 0, legs = false, chute = false, escape = false, cargoCap = 0, habitat = 0, science = 0;
  const sats: SatKind[] = [];
  const unprotected: string[] = [];
  const locked: PartId[] = [];
  for (let i = parts.length - 1; i >= 0; i--) {
    const { p, n } = parts[i];
    const d = PARTS[p];
    if (s && !knows(s, d.tech)) locked.push(p);
    const k = d.kind === 'srb' ? n * 2 : n;
    for (const [r, c] of Object.entries(d.cost) as [Res, number][]) cost[r] = (cost[r] ?? 0) + c * k;
    nParts += k;
    dry += d.mass * k;
    if (d.kind === 'srb') srbArea += k * Math.PI * (d.diam / 2) ** 2;
    else maxD = Math.max(maxD, d.diam);
    if (d.kind === 'tank') {
      const t = (d.wet! - d.mass) * n;
      for (const [r, f] of Object.entries(PROP_SPLIT[d.fuel as 'kero' | 'hydrolox']) as [Res, number][]) prop[r] = (prop[r] ?? 0) + t * f;
    }
    if (d.guided) guided = true;
    if (d.seats) seats += d.seats * n;
    if (d.kind === 'legs') legs = true;
    if (d.kind === 'chute' || d.kind === 'capsule') chute = true;
    if (d.kind === 'escape') escape = true;
    if (d.cap) cargoCap += d.cap * n;
    if (d.kind === 'habitat') habitat += n;
    if (d.kind === 'science') science += n;
    if (d.kind === 'sat') for (let j = 0; j < n; j++) sats.push(p === 'sat_weather' ? 'weather' : p === 'sat_comms' ? 'comms' : 'survey');
  }
  // A fairing protects everything listed above it (the list runs top to bottom).
  for (let i = 0; i < parts.length; i++) {
    const d = PARTS[parts[i].p];
    if (d.kind === 'sat' || d.kind === 'cargo' || d.kind === 'habitat' || d.kind === 'station' || d.kind === 'stationmod') {
      const protectedBy = parts.slice(i + 1).some((x) => PARTS[x.p].kind === 'fairing');
      if (!protectedBy) unprotected.push(d.name);
    }
  }
  const mass = info.length ? info[0].m0 / 1000 : dry;
  const dvVac = info.reduce((a, x) => a + x.dvVac, 0);
  const dvAscent = info.reduce((a, x, i) => a + (i === 0 ? x.dvAtm : x.dvVac), 0);
  const problems: string[] = [];
  info.forEach((x, i) => x.warnings.forEach((w) => problems.push(`Stage ${i + 1}: ${w}`)));
  if (info.length && info[0].twr < 1) problems.push(`TWR ${info[0].twr.toFixed(2)} at launch: it will not lift off. Add thrust or lose weight.`);
  if (parts.length && PARTS[parts[0].p].kind !== 'core' && PARTS[parts[0].p].kind !== 'capsule' && !parts.some((x) => PARTS[x.p].kind === 'core' || PARTS[x.p].kind === 'capsule' || PARTS[x.p].guided)) problems.push('No nose or core: add a Sounding Nose, Probe Core or Crew Capsule.');
  if (unprotected.length) problems.push(`${unprotected.join(', ')} need a fairing below them.`);
  const cda = 0.3 * Math.PI * (maxD / 2) ** 2 * (parts.some((x) => PARTS[x.p].kind === 'fairing') ? 0.85 : 1) + 0.3 * srbArea;
  const hours = Math.round(6 + 1.5 * dry + nParts);
  return { stages, info, mass, dvVac, dvAscent, cost, hours, prop, guided, seats, sats, unprotected, legs, chute, escape, cargoCap, habitat, science, cda, problems, locked };
}
export function saveDesign(s: State, name: string, parts: DesignPart[], id?: number): number {
  const ex = id ? s.designs.find((d) => d.id === id) : undefined;
  if (ex) { ex.name = name; ex.parts = parts.map((x) => ({ ...x })); return ex.id; }
  const d: Design = { id: newId(s), name, parts: parts.map((x) => ({ ...x })) };
  s.designs.push(d);
  return d.id;
}
export function deleteDesign(s: State, id: number) { s.designs = s.designs.filter((d) => d.id !== id); }
export function orderWhy(s: State, siteId: number, parts: DesignPart[]): string {
  const st = site(s, siteId);
  if (!blds(st, 'assembly').length) return 'Needs a finished Assembly Hall';
  if (!parts.length) return 'Empty design';
  const di = designInfo(s, parts);
  if (di.locked.length) return `Not researched: ${di.locked.map((p) => PARTS[p].name).join(', ')}`;
  return missing(st, di.cost);
}
export function orderRocket(s: State, siteId: number, name: string, parts: DesignPart[]): string {
  const why = orderWhy(s, siteId, parts);
  if (why) return why;
  const st = site(s, siteId);
  const di = designInfo(s, parts);
  pay(st, di.cost);
  const instant = !!s.flags.sandbox;
  s.rockets.push({ id: newId(s), name, parts: parts.map((x) => ({ ...x })), site: siteId, prog: instant ? di.hours : 0, need: di.hours, done: instant });
  return '';
}
export function scrapRocket(s: State, id: number) {
  const r = s.rockets.find((x) => x.id === id);
  if (!r) return;
  const di = designInfo(s, r.parts);
  addRes(site(s, r.site), di.cost, r.done ? 0.5 : 0.8);
  s.rockets = s.rockets.filter((x) => x !== r);
}

export type Turn = 'gentle' | 'normal' | 'steep';
export const TURNS: Record<Turn, { name: string; end: number; about: string }> = {
  gentle: { name: 'Gentle', end: 80_000, about: 'Climbs steeply first. Best for low-thrust rockets.' },
  normal: { name: 'Normal', end: 60_000, about: 'A good default.' },
  steep: { name: 'Aggressive', end: 42_000, about: 'Turns early to save fuel. Needs high thrust.' },
};
export interface LaunchOpts { target: 'sub' | 'orbit'; crew: number[]; cargo: Cost; turn: Turn; altKm: number; gamble?: boolean }
export function launchCheck(s: State, rocketId: number, o: LaunchOpts): { errors: string[]; warnings: string[]; prop: Cost } {
  const r = s.rockets.find((x) => x.id === rocketId);
  const errors: string[] = [], warnings: string[] = [];
  if (!r) return { errors: ['No rocket'], warnings, prop: {} };
  const st = site(s, r.site);
  const moon = st.body !== 'earth';
  const di = designInfo(s, r.parts, BODY_G[st.body], !moon, o.cargo);
  if (!r.done) errors.push('Still being built');
  if (di.info[0] && di.info[0].twr < 1 && Object.keys(o.cargo).length) errors.push(`With this cargo the launch TWR is ${di.info[0].twr.toFixed(2)}: too heavy to lift off`);
  const pad = blds(st, 'pad')[0];
  if (!pad) errors.push('Needs a finished Launch Pad');
  else if (di.mass > padMax(st)) errors.push(`Too heavy for this pad: ${di.mass.toFixed(1)} t, pad holds ${padMax(st)} t. Upgrade the pad.`);
  if (st.body === 'moon') {
    if (!knows(s, 'lunarlaunch')) errors.push('Research 🌕 Lunar Launch first');
    if (o.target !== 'orbit') errors.push('From the Moon, rockets fly to lunar orbit');
    if (di.dvVac < DV.ascentMoon) errors.push(`Lunar orbit takes ${(DV.ascentMoon / 1000).toFixed(2)} km/s: this has ${(di.dvVac / 1000).toFixed(2)} km/s`);
    if (di.info[0] && di.info[0].twr < 1.1) errors.push(`Lunar TWR ${di.info[0].twr.toFixed(2)}: needs 1.1 to climb away`);
  }
  if (st.body === 'mars') {
    if (!knows(s, 'marsind')) errors.push('Research 🏗️ Mars Industry first');
    if (o.target !== 'orbit') errors.push('From Mars, rockets fly to Mars orbit');
    if (di.dvVac < MARS_DV.ascent) errors.push(`Mars orbit takes ${(MARS_DV.ascent / 1000).toFixed(2)} km/s: this has ${(di.dvVac / 1000).toFixed(2)} km/s`);
    if (di.info[0] && di.info[0].twr < 1.3) errors.push(`Mars TWR ${di.info[0].twr.toFixed(2)}: needs 1.3 to climb away`);
  }
  if (st.body === 'ceres') {
    if (!knows(s, 'asteroids')) errors.push('Research ☄️ Asteroid Mining first');
    if (o.target !== 'orbit') errors.push('From Ceres, rockets fly to Ceres orbit');
    if (di.dvVac < PLANETS.ceres.ascent) errors.push(`Ceres orbit takes ${(PLANETS.ceres.ascent / 1000).toFixed(2)} km/s: this has ${(di.dvVac / 1000).toFixed(2)} km/s`);
    if (di.info[0] && di.info[0].twr < 1.1) errors.push(`Ceres TWR ${di.info[0].twr.toFixed(2)}: needs 1.1 to climb away`);
  }
  if (st.body === 'earth' && di.stages[0]?.engines.some((e) => e.key === 'lantern')) errors.push('Nuclear engines may not fire in Earth\'s air: put the Lantern on an upper stage');
  const prop: Cost = { ...di.prop };
  const m = missing(st, addCost(prop, o.cargo));
  if (m) errors.push(`Fuel and cargo: ${m}`);
  if (o.target === 'orbit') {
    if (!di.guided) errors.push('Orbit needs a Probe Core or Crew Capsule to steer');
    if (!moon && !blds(st, 'tracking').length) errors.push('Orbit needs a Tracking Station at this site');
  }
  if (o.crew.length > di.seats) errors.push(`Only ${di.seats} seats`);
  for (const id of o.crew) {
    const p = survivor(s, id);
    if (p.site !== st.id || !healthy(s, p)) errors.push(`${p.name} cannot fly`);
  }
  const load = cargoT(o.cargo);
  if (load > di.cargoCap + 1e-9) errors.push(`Too much cargo: ${load.toFixed(1)} t, the pods hold ${di.cargoCap} t`);
  if (o.crew.length && !di.escape && !relaxed(s)) warnings.push('No escape tower: if the rocket breaks up, the crew will not survive.');
  if (di.seats && !o.crew.length) warnings.push('The capsule is flying empty.');
  if (!moon && di.unprotected.length) warnings.push(`${di.unprotected.join(', ')} without a fairing will be torn off by the air.`);
  if (!moon && o.target === 'orbit' && di.dvAscent < 8900) warnings.push(`About ${(di.dvAscent / 1000).toFixed(1)} km/s of Δv: orbit usually takes about 9.2 km/s.`);
  const w = WEATHER[st.weather];
  if (!airless(st.body) && w.launchRisk > 0) warnings.push(`${w.icon} ${w.name}: ${Math.round(weatherRisk(s, w.launchRisk) * 100)}% chance the weather destroys the rocket.`);
  const salv = r.parts.filter((x) => PARTS[x.p].salvaged);
  if (salv.length) warnings.push('Salvaged engines are unreliable.');
  di.problems.filter((p) => !p.includes('fairing')).forEach((p) => warnings.push(p));
  return { errors, warnings, prop };
}
function addCost(a: Cost, b: Cost): Cost {
  const out: Cost = { ...a };
  for (const [r, n] of Object.entries(b) as [Res, number][]) out[r] = (out[r] ?? 0) + n;
  return out;
}

/** Relaxed (the default): new engines never fail, worn ones rarely, the weather is kinder, crews always get out, and a lost rocket is mostly recovered. */
export const relaxed = (s: State) => !s.flags.hard;
/** Chance one engine fails during a launch. */
export function engineFailChance(s: State, key: string, rel: number): number {
  if (!relaxed(s)) return 1 - rel;
  return PARTS[key as PartId]?.salvaged ? (1 - rel) * 0.5 : 0;
}
/** Chance the weather wrecks a launch. */
export const weatherRisk = (s: State, risk: number) => risk * (relaxed(s) ? 0.35 : 1);
export function beginLaunch(s: State, rocketId: number, o: LaunchOpts): Ascent | string {
  const chk = launchCheck(s, rocketId, o);
  if (chk.errors.length) return chk.errors[0];
  const r = s.rockets.find((x) => x.id === rocketId)!;
  const st = site(s, r.site);
  const di = designInfo(s, r.parts, 9.81, true, o.cargo);
  pay(st, addCost(chk.prop, o.cargo));
  s.rockets = s.rockets.filter((x) => x !== r);
  for (const id of o.crew) survivor(s, id).job = { t: 'flight' };
  // Engine reliability: decide now which engines will fail, and when.
  const failures: Failure[] = [];
  di.stages.forEach((stg, si) => stg.engines.forEach((e, ei) => {
    for (let k = 0; k < e.n; k++) if (rand(s) < engineFailChance(s, e.key, e.rel)) failures.push({ stage: si, engine: ei, at: 0.05 + rand(s) * 0.85 });
  }));
  const w = WEATHER[st.weather];
  const shearAt = rand(s) < weatherRisk(s, w.launchRisk) ? 12 + rand(s) * 50 : null;
  const sd = SITES[st.type];
  const cfg: AscentCfg = {
    stages: di.stages, body: EARTH, lat: sd.lat, guided: di.guided && o.target === 'orbit', targetAlt: o.target === 'orbit' ? o.altKm * 1000 : 0,
    turnStart: 1200, turnEnd: TURNS[o.turn].end, qLimit: 60_000, payloadQ: di.unprotected.length ? 12_000 : 1e9, cda: di.cda, failures, shearAt,
  };
  s.flight = { rocket: r, site: st.id, target: o.target, crew: [...o.crew], cargo: { ...o.cargo }, targetAlt: cfg.targetAlt, guided: cfg.guided, escape: di.escape || (relaxed(s) && o.crew.length > 0), name: r.name };
  s.stats.launches++;
  return newAscent(cfg);
}

function science(s: State, key: string, base: number): number {
  const n = s.science[key] ?? 0;
  s.science[key] = n + 1;
  return Math.round(base * Math.pow(0.6, n));
}

/** The flight is over: turn what happened into results. */
export function endLaunch(s: State, a: Ascent): Report {
  let flyId: number | undefined;
  const f = s.flight!;
  s.flight = null;
  s.t += a.t / 3600;
  const st = site(s, f.site);
  const di = designInfo(s, f.rocket.parts);
  const lines: string[] = [];
  const crew = f.crew.map((id) => survivor(s, id));
  const pilot = crew.some((p) => p.spec === 'pilot');
  let good = false;
  let rp = 0;
  const reachedSpace = a.maxAlt >= 100_000;
  if (reachedSpace && !s.flags.space) { s.flags.space = true; lines.push('🎉 First flight to space!'); }
  if (a.end === 'orbit') {
    good = true;
    lines.push(`🛰️ ${a.reason}`);
    const parts = f.rocket.parts;
    for (const k of di.sats) {
      const name = { weather: 'Weather Satellite', comms: 'Comms Satellite', survey: 'Survey Satellite' }[k];
      s.sats.push({ id: newId(s), kind: k, name, phase: rand(s) * Math.PI * 2, alt: Math.max(a.pe ?? 150_000, 120_000) });
      lines.push(`Deployed a ${name}.`);
      if (k === 'weather') lines.push('🌦️ You can now see tomorrow\'s weather at every Earth site.');
      if (k === 'survey') { lines.push('🔭 Expeditions are 20% richer.'); revealSpaceport(s, 'The survey satellite spotted the Old Spaceport!'); }
      if (k === 'comms') lines.push('📶 Moon colonies will be linked home.');
    }
    if (di.science) { rp += science(s, 'orbit', 40) * di.science; }
    const keep = parts.some((x) => PARTS[x.p].guided || ['cargo', 'habitat', 'station', 'stationmod'].includes(PARTS[x.p].kind));
    if (keep) {
      const v: Vessel = {
        id: newId(s), name: f.name, parts: parts.filter((x) => PARTS[x.p].kind !== 'sat' && PARTS[x.p].kind !== 'fairing'), stage: 0, sts: [], loc: 'leo', t0: s.t, t1: s.t,
        crew: [...f.crew], cargo: { ...f.cargo }, home: f.site, phase: rand(s) * Math.PI * 2,
      };
      // Rebuild the stage state without the dropped satellites/fairings (they only had dry mass, in the top stage).
      const st2 = toStages(v.parts, cargoKg(v.cargo));
      const sts2 = freshStates(st2);
      const off = di.stages.length - st2.length;
      for (let i = 0; i < st2.length; i++) {
        const src = a.sts[i + off] ?? a.sts[i];
        if (src) sts2[i] = { ...cloneStates([src])[0] };
      }
      v.stage = Math.max(0, a.stage - off);
      v.sts = sts2;
      s.vessels.push(v);
      for (const p of crew) { p.job = { t: 'crew', v: v.id }; p.site = null; }
      const left = dvLeft(st2, v.sts, v.stage);
      lines.push(`${v.name} is in low Earth orbit with ${(left / 1000).toFixed(2)} km/s of Δv left.`);
      if (parts.some((x) => PARTS[x.p].guided)) flyId = v.id;
      if (crew.length) lines.push(`${crew.map((p) => p.name).join(', ')} ${crew.length > 1 ? 'are' : 'is'} in orbit! Open 🌍 Space to bring them home.`);
    } else if (f.cargo && Object.keys(f.cargo).length) {
      lines.push('The cargo had nowhere to go and burnt up.');
    }
  } else if (a.end === 'suborbital' || a.end === 'escape') {
    good = f.target === 'sub' || a.end === 'escape';
    lines.push(`${good ? '✅' : '❌'} ${a.reason}`);
    if (f.target === 'orbit') {
      const st0 = a.cfg.stages;
      lines.push(`Ran out of fuel before orbit, after ${(a.dvUsed / 1000).toFixed(2)} km/s.`);
      void st0;
    }
    if (di.science && a.maxAlt > 50_000) {
      const base = Math.min(40, Math.round((a.maxAlt - 50_000) / 10_000) * 2 + (reachedSpace ? 8 : 0));
      rp += science(s, 'sub', base) * di.science;
    }
    if (di.chute && !crew.length) {
      const back = Object.fromEntries(Object.entries(di.cost).filter(([r]) => r === 'electronics').map(([r, n]) => [r, Math.floor(n * 0.6)]));
      addRes(st, back);
      lines.push('🪂 The nose came back by parachute: some electronics recovered.');
    }
    for (const p of crew) { p.job = { t: 'idle' }; p.site = st.id; }
    if (crew.length) lines.push('🪂 The capsule came down safely under its parachutes.');
  } else if (a.end === 'nolift') {
    lines.push(`🧯 ${a.reason}`);
    lines.push('The fuel was burnt on the pad, but the rocket itself was saved.');
    s.rockets.push({ ...f.rocket, prog: f.rocket.need, done: true });
    for (const p of crew) { p.job = { t: 'idle' }; p.site = st.id; }
  } else {
    lines.push(`💥 ${a.reason}`);
    if (crew.length) {
      if (f.escape) {
        lines.push(f.rocket.parts.some((x) => x.p === 'escape') ? `🗼 The escape tower fired! ${crew.map((p) => p.name).join(', ')} parachuted to safety.` : `🪂 The capsule broke free and came down on its parachute: ${crew.map((p) => p.name).join(', ')} got out safely. (Relaxed mode. In Realistic, fit an Escape Tower.)`);
        for (const p of crew) { p.job = { t: 'idle' }; p.site = st.id; p.injuredUntil = s.t + 12; }
      } else {
        lines.push(`🕯️ ${crew.map((p) => p.name).join(', ')} did not survive. An escape tower would have saved them.`);
        for (const p of crew) loseSurvivor(s, p);
      }
    }
  }
  const failed = !good;
  let tips: ReturnType<typeof launchTips> | undefined;
  let relaunch: number | undefined;
  if (failed && a.end !== 'escape') {
    const crewLost = crew.length > 0 && a.end === 'breakup' && !f.escape;
    tips = launchTips(s, a, f.rocket.parts, f.target, crewLost, padMax(st));
    if (s.flags.sandbox && a.end !== 'nolift') {
      const r2: Rocket = { ...f.rocket, id: newId(s), parts: f.rocket.parts.map((x) => ({ ...x })), prog: f.rocket.need, done: true };
      s.rockets.push(r2);
      relaunch = r2.id;
      lines.push(`🧪 Sandbox: a fresh ${f.name} is back on the pad, ready to try again.`);
    } else if (a.end === 'nolift') relaunch = s.rockets[s.rockets.length - 1]?.id;
  }
  if (failed && relaxed(s) && !s.flags.sandbox && a.end !== 'nolift' && a.end !== 'escape') {
    addRes(st, designInfo(s, f.rocket.parts).cost, 0.7);
    lines.push('♻️ Recovery crews brought back most of the parts: 70% of the materials are back in store.');
  }
  if (failed) {
    s.stats.failures++;
    const n = 4 + Math.round(di.mass / 10);
    rp += n;
    lines.push(`📝 Lessons learned: +${n} research.`);
  }
  if (crew.length && good && a.end !== 'orbit' && pilot) rp = Math.round(rp * 1.5) + 5;
  if (rp > 0) { addResearch(s, rp); if (!failed) lines.push(`🔬 +${rp} research.`); }
  const failedEngines = a.log.filter((l) => l.kind === 'fail' && l.text.startsWith('Engine'));
  if (failedEngines.length && di.stages.some((x) => x.engines.some((e) => PARTS[e.key as PartId].salvaged))) lines.push('Salvaged engines are cheap, but fail often. New ones are far more reliable.');
  const rep: Report = {
    title: good ? `${f.name}: success` : `${f.name}: ${a.end === 'nolift' ? 'scrubbed' : 'failed'}`, icon: good ? '🚀' : '💥', lines, good, log: a.log, fly: flyId,
    tips: tips?.tips.length ? tips.tips : undefined, fix: tips?.fix ? { ...tips.fix, name: f.name } : undefined, relaunch,
  };
  s.reports.push(rep);
  say(s, rep.title, good ? 'good' : 'bad', false);
  checkGoals(s);
  return rep;
}

// ---------- after a failure: what to change ----------
/** Δv a design should have (with air) for each target from Earth, with a little to spare. */
export const GOAL_DV = { sub: 2600, orbit: 9400 };
const pname = (p: PartId) => PARTS[p].name.replace(/ \(.*\)$/, '');

/** Small changes to a design that try to reach `goalDv`: more tanks, more engines, boosters, or a new upper stage.
 *  Returns the improved design and what changed, or null if nothing helps. */
export function improveDesign(s: State | null, parts: DesignPart[], goalDv: number, maxMass = Infinity): { parts: DesignPart[]; changes: string[]; dv: number } | null {
  const known = (p: PartId) => !s || knows(s, PARTS[p].tech);
  const score = (ps: DesignPart[]) => {
    const di = designInfo(s, ps);
    if (!di.info.length) return { v: -1e9, dv: 0, ok: false };
    let pen = 0;
    if (di.info[0].twr < 1.25) pen += (1.25 - di.info[0].twr) * 20_000;
    di.info.forEach((x, i) => {
      if (i > 0 && x.thrust > 0 && x.twr < 0.55) pen += (0.55 - x.twr) * 8_000;
    });
    if (di.mass > maxMass) pen += (di.mass - maxMass) * 200;
    di.problems.forEach((p) => { if (p.includes('but no') || p.includes('with no')) pen += 3000; });
    return { v: Math.min(di.dvAscent, goalDv) - pen + di.dvAscent * 0.001 - di.mass * 0.5, dv: di.dvAscent, ok: pen === 0 && di.dvAscent >= goalDv };
  };
  const options = (ps: DesignPart[]): DesignPart[][] => {
    const out: DesignPart[][] = [];
    const copy = () => ps.map((y) => ({ ...y }));
    ps.forEach((x, i) => {
      const k = PARTS[x.p].kind;
      if ((k === 'tank' || k === 'engine' || k === 'srb') && x.n < 9) { const c = copy(); c[i].n++; out.push(c); }
      // A bigger tank of the same fuel.
      if (k === 'tank') {
        const bigger = PART_ORDER.filter((p) => PARTS[p].kind === 'tank' && PARTS[p].fuel === PARTS[x.p].fuel && PARTS[p].wet! > PARTS[x.p].wet! && known(p));
        if (bigger.length) { const c = copy(); c[i] = { p: bigger[0], n: x.n }; out.push(c); }
      }
    });
    const stg = partStages(ps);
    if (known('srb_s') && !ps.some((x, j) => stg[j] === 0 && PARTS[x.p].kind === 'srb')) out.push([...copy(), { p: 'srb_s', n: 1 }]);
    // A new upper stage, between the payload and the rest.
    const k = ps.findIndex((x) => ['tank', 'engine', 'srb'].includes(PARTS[x.p].kind));
    if (k >= 0 && ps.length < 30) {
      const eng = (['heron', 'swift', 'sparrow'] as PartId[]).find(known);
      if (eng) {
        const fuel = PARTS[eng].fuel;
        const tank = PART_ORDER.filter((p) => PARTS[p].kind === 'tank' && PARTS[p].fuel === fuel && known(p) && PARTS[p].wet! <= 10).pop();
        if (tank) out.push([...ps.slice(0, k).map((y) => ({ ...y })), { p: tank, n: 1 }, { p: eng, n: 1 }, { p: 'decoupler', n: 1 }, ...ps.slice(k).map((y) => ({ ...y }))]);
      }
    }
    return out;
  };
  let cur = parts.map((x) => ({ ...x }));
  let best = score(cur);
  const start = best;
  for (let step = 0; step < 16 && !best.ok; step++) {
    let pick: { ps: DesignPart[]; sc: ReturnType<typeof score> } | null = null;
    for (const ps of options(cur)) {
      const sc = score(ps);
      if (!pick || sc.v > pick.sc.v) pick = { ps, sc };
    }
    if (!pick || pick.sc.v <= best.v + 1) break;
    cur = pick.ps; best = pick.sc;
  }
  if (!best.ok && best.dv < start.dv + 300) return null;
  // Describe the difference by part counts.
  const count = (ps: DesignPart[]) => {
    const m = new Map<PartId, number>();
    ps.forEach((x) => m.set(x.p, (m.get(x.p) ?? 0) + (PARTS[x.p].kind === 'srb' ? x.n * 2 : x.n)));
    return m;
  };
  const a = count(parts), b = count(cur);
  const changes: string[] = [];
  for (const [p, n] of b) { const d = n - (a.get(p) ?? 0); if (d > 0) changes.push(`+${d} ${pname(p)}`); }
  for (const [p, n] of a) { const d = n - (b.get(p) ?? 0); if (d > 0) changes.push(`−${d} ${pname(p)}`); }
  return changes.length ? { parts: cur, changes, dv: best.dv } : null;
}

/** Plain advice after a launch went wrong, and possibly a better design to try. */
export function launchTips(s: State | null, a: Ascent, parts: DesignPart[], target: 'sub' | 'orbit', crewLost: boolean, maxMass = Infinity): { tips: string[]; fix?: { parts: DesignPart[]; changes: string[] } } {
  const tips: string[] = [];
  const di = designInfo(s, parts);
  const r = a.reason ?? '';
  const known = (p: PartId) => !s || knows(s, PARTS[p].tech);
  const goal = GOAL_DV[target];
  let wantDv = 0;
  for (const x of checkDesign(parts, true, known)) if (x.level === 'bad') tips.push(`Fix in the designer: ${x.text}`);
  if (r.includes('tore the payload')) {
    tips.push('Put a Fairing directly below the satellite, cargo or habitat. It shields them from the air on the way up.');
  } else if (r.includes('could not hold its height')) {
    const weak = di.info.map((x, i) => ({ x, i })).filter((y) => y.i > 0 && y.x.thrust > 0 && y.x.twr < 0.6);
    tips.push(weak.length
      ? `Stage ${weak[0].i + 1} is too weak for its weight (thrust-to-weight ${weak[0].x.twr.toFixed(2)}; aim for 0.6 or more). Add another engine to it, or carry less.`
      : 'Keep climbing for longer before turning flat.');
    tips.push('The Gentle turn (chosen when you launch) climbs higher before tipping over: it helps weak upper stages.');
    wantDv = goal;
  } else if (r.includes('max-Q')) {
    tips.push('It pushed too hard in the thick, low air. Boosters can\'t throttle down, so use fewer or smaller ones, or fewer first-stage engines.');
    tips.push('The Gentle turn also helps: it climbs out of the thick air sooner.');
  } else if (r.includes('Wind shear')) {
    tips.push('Bad weather, not a bad rocket. Wait for clear skies; a Weather Satellite shows the forecast.');
  } else if (r.includes('no engine that can fire')) {
    tips.push('The bottom stage needs an engine with a matching fuel tank, or boosters.');
  } else if (r.includes('Not enough thrust')) {
    const st0 = di.info[0];
    const eng = di.stages[0]?.engines[0];
    if (st0 && eng) {
      const per = (eng.thrust * eng.ispSL) / eng.ispVac;
      const more = Math.max(1, Math.ceil((1.3 * st0.m0 * 9.81 - st0.thrust) / per));
      tips.push(`Too heavy for its engines. Add about ${more} more ${pname(eng.key as PartId)} engine${more > 1 ? 's' : ''} to the bottom stage${known('srb_s') ? ', or a pair of Strap-on Boosters' : ''}, or carry less fuel.`);
    } else tips.push('Too heavy for its engines: add engines or boosters to the bottom stage, or carry less fuel.');
    wantDv = Math.min(goal, Math.max(GOAL_DV.sub, di.dvAscent));
  } else if (a.end === 'suborbital' && target === 'orbit') {
    const short = goal - di.dvAscent;
    if (short > 0) tips.push(`It needs about ${(short / 1000).toFixed(1)} km/s more Δv to reach orbit (about ${(goal / 1000).toFixed(1)} km/s in all, counting the air). More fuel, or another stage, adds Δv.`);
    if (di.stages.length < 2) tips.push('One stage almost never reaches orbit: the empty tanks are too heavy to carry all the way. Add a decoupler and an upper stage.');
    if (!di.guided) tips.push('Orbit needs a Probe Core or Crew Capsule to steer.');
    if (a.handFlown) tips.push('Flying by hand: start tipping east about 1 km up, follow the suggested pitch, and burn flat near the top to round out the orbit.');
    wantDv = goal;
  }
  if (a.log.some((l) => l.kind === 'fail' && l.text.startsWith('Engine')) && parts.some((x) => PARTS[x.p].salvaged)) {
    const swaps = [...new Set(parts.filter((x) => PARTS[x.p].salvaged).map((x) => (x.p === 'old_sparrow' ? 'Sparrow' : 'Kestrel')))];
    tips.push(`An old salvaged engine failed. New ${swaps.join(' and ')} engines fail far less often.`);
  }
  if (crewLost) tips.push('Always fly crews with an Escape Tower above the capsule: it pulls them clear if the rocket breaks up.');
  let fix: { parts: DesignPart[]; changes: string[] } | undefined;
  if (wantDv > 0) {
    const imp = improveDesign(s, parts, wantDv, maxMass);
    if (imp) {
      fix = { parts: imp.parts, changes: imp.changes };
      tips.push(`Suggested change: ${imp.changes.join(', ')}. That gives about ${(imp.dv / 1000).toFixed(1)} km/s.`);
    }
  }
  return { tips, fix };
}

function loseSurvivor(s: State, p: Survivor) {
  s.survivors = s.survivors.filter((x) => x !== p);
  s.stats.lost++;
}

// ---------- vessels in space ----------
export const vesselStages = (v: Vessel) => toStages(v.parts, cargoKg(v.cargo));
export const vesselDv = (v: Vessel) => dvLeft(vesselStages(v), v.sts, v.stage);
/** Which stage each part belongs to (0 = bottom), matching toStages. */
export function partStages(parts: DesignPart[]): number[] {
  const out: number[] = new Array(parts.length).fill(0);
  let stg = 0;
  for (let i = parts.length - 1; i >= 0; i--) {
    out[i] = stg;
    if (PARTS[parts[i].p].kind === 'decoupler' && i !== parts.length - 1) stg++;
  }
  return out;
}
/** Parts still attached (in stages not yet dropped). */
export function liveParts(v: Vessel): DesignPart[] {
  const ps = partStages(v.parts);
  return v.parts.filter((_, i) => ps[i] >= v.stage);
}
export function vesselHas(v: Vessel, k: string) { return liveParts(v).some((x) => PARTS[x.p].kind === k); }
export function landingTwr(v: Vessel, g = MOON.g): number {
  const st = vesselStages(v);
  const { thrust } = activeThrust(st, v.sts, v.stage);
  return thrust / (massFrom(st, v.sts, v.stage) * g);
}
export function transferWhy(s: State, v: Vessel): { why: string; warn: string } {
  if (v.loc !== 'leo') return { why: 'Only from Earth orbit', warn: '' };
  if (!liveParts(v).some((x) => PARTS[x.p].guided)) return { why: 'Needs a Probe Core or Capsule', warn: '' };
  const dv = vesselDv(v);
  if (dv < DV.tli) return { why: `Needs ${(DV.tli / 1000).toFixed(2)} km/s (has ${(dv / 1000).toFixed(2)} km/s)`, warn: '' };
  if (dv < DV.tli + DV.loi) {
    if (v.crew.length) return { why: `A crew needs enough Δv to stop at the Moon: ${((DV.tli + DV.loi) / 1000).toFixed(2)} km/s`, warn: '' };
    return { why: '', warn: 'Not enough Δv to stop at the Moon: it will fly past (still good science).' };
  }
  void s;
  return { why: '', warn: '' };
}
export function transfer(s: State, vId: number): string {
  const v = s.vessels.find((x) => x.id === vId);
  if (!v) return 'Gone';
  const { why } = transferWhy(s, v);
  if (why) return why;
  const st = vesselStages(v);
  v.stage = spendDv(st, v.sts, v.stage, DV.tli).stage;
  v.loc = 'transfer';
  v.dir = 'out';
  v.t0 = s.t;
  v.t1 = s.t + TRANSFER_H;
  say(s, `${v.name}: trans-lunar injection! Arriving in ${TRANSFER_H} hours.`, 'good');
  return '';
}
function arriveMoon(s: State, v: Vessel) {
  const st = vesselStages(v);
  const dv = dvLeft(st, v.sts, v.stage);
  if (dv >= DV.loi) {
    v.stage = spendDv(st, v.sts, v.stage, DV.loi).stage;
    v.loc = 'llo';
    v.t0 = s.t;
    let rp = 0;
    if (!s.flags.llo) { s.flags.llo = true; rp += 25; }
    if (vesselHas(v, 'science')) rp += science(s, 'llo', 40);
    if (rp) addResearch(s, rp);
    s.reports.push({ title: `${v.name} is orbiting the Moon`, icon: '🌕', good: true, lines: [`Lunar orbit insertion complete. ${(dvLeft(st, v.sts, v.stage) / 1000).toFixed(2)} km/s of Δv left.`, rp ? `🔬 +${rp} research.` : '', 'Open 🌍 Space to choose a landing site.'].filter(Boolean) });
  } else {
    const rp = science(s, 'flyby', 40);
    addResearch(s, rp);
    s.reports.push({ title: `${v.name} flew past the Moon`, icon: '🌘', good: true, lines: ['It did not have the Δv to stop, so it swung past into deep space, sending pictures home.', `🔬 +${rp} research.`] });
    s.vessels = s.vessels.filter((x) => x !== v);
  }
}
export function returnWhy(s: State, v: Vessel): string {
  if (!vesselHas(v, 'capsule')) return 'Only a Crew Capsule can come home';
  if (moving(v)) return v.loc === 'free' ? 'In free flight: fly it into a low orbit first' : 'In transit';
  if (planetAt(v.loc)) return 'Fly back to Earth orbit first';
  if (v.loc === 'llo' && vesselDv(v) < DV.tei) return `Needs ${(DV.tei / 1000).toFixed(2)} km/s to leave lunar orbit (has ${(vesselDv(v) / 1000).toFixed(2)} km/s)`;
  void s;
  return '';
}
export function returnHome(s: State, vId: number): string {
  const v = s.vessels.find((x) => x.id === vId);
  if (!v) return 'Gone';
  const why = returnWhy(s, v);
  if (why) return why;
  bringHome(s, v);
  return '';
}
function bringHome(s: State, v: Vessel) {
  const home = s.sites.find((x) => x.id === v.home && x.body === 'earth') ?? s.sites[0];
  const crew = v.crew.map((id) => survivor(s, id)).filter(Boolean);
  for (const p of crew) { p.site = home.id; p.job = { t: 'idle' }; }
  const lines = [`The capsule splashed down near ${home.name}. ${crew.length ? crew.map((p) => p.name).join(', ') + (crew.length > 1 ? ' are home!' : ' is home!') : ''}`];
  let rp = crew.length ? 15 : 5;
  if (v.loc === 'llo') rp += 30;
  if (crew.some((p) => p.spec === 'pilot')) rp = Math.round(rp * 1.5);
  if (crew.length) s.flags.crewReturned = true;
  if (crew.length && v.fromMars) { s.flags.marsReturn = true; rp += 80; lines.push('🔴 Home from Mars! The first people ever to make the round trip.'); }
  if (crew.length && v.fromCeres) { s.flags.ceresReturn = true; rp += 120; lines.push('☄️ Home from the asteroid belt!'); }
  addResearch(s, rp);
  lines.push(`🔬 +${rp} research.`);
  s.vessels = s.vessels.filter((x) => x !== v);
  s.reports.push({ title: `${v.name} is home`, icon: '🪂', good: true, lines });
  checkGoals(s);
}
export function deorbit(s: State, vId: number) {
  const v = s.vessels.find((x) => x.id === vId);
  if (!v || v.crew.length) return;
  s.vessels = s.vessels.filter((x) => x !== v);
  say(s, v.loc === 'leo' ? `${v.name} was deorbited.` : v.loc === 'ljo' ? `${v.name} dived into the clouds of Jupiter, sending data to the end.` : `${v.name} was sent to crash into ${{ llo: 'the Moon', lmo: 'the Martian desert', lco: 'Ceres' }[v.loc as 'llo']}.`);
}
const HAB_STOCK: Cost = { food: 80, water: 40, metal: 60, electronics: 15 };
const mul = (c: Cost, k: number): Cost => Object.fromEntries(Object.entries(c).map(([r, n]) => [r, (n ?? 0) * k]));
export type LandType = 'mare' | 'pole' | 'mars' | 'ceres';
export const LAND_DV: Record<LandType, number> = { mare: DV.landing, pole: DV.landing + 120, mars: MARS_DV.land, ceres: PLANETS.ceres.land };
export const LAND_TWR: Record<LandType, number> = { mare: 1.15, pole: 1.35, mars: 1.2, ceres: 1.3 };
export const landSites = (v: Vessel): LandType[] => (v.loc === 'llo' ? ['mare', 'pole'] : v.loc === 'lmo' ? ['mars'] : v.loc === 'lco' ? ['ceres'] : []);
const WORLD: Record<Body, { name: string; adj: string; icon: string }> = {
  earth: { name: 'Earth', adj: 'Earth', icon: '🌍' }, moon: { name: 'the Moon', adj: 'Lunar', icon: '🌕' },
  mars: { name: 'Mars', adj: 'Mars', icon: '🔴' }, ceres: { name: 'Ceres', adj: 'Ceres', icon: '☄️' },
};
/** A heat shield protects what it is under. A capsule has its own, but only shields itself. */
export function shielded(v: Vessel): boolean {
  if (vesselHas(v, 'heatshield')) return true;
  return vesselHas(v, 'capsule') && !liveParts(v).some((x) => ['habitat', 'cargo', 'station', 'stationmod'].includes(PARTS[x.p].kind));
}
export function landCheck(s: State, v: Vessel, type: LandType): { errors: string[]; hard: string[] } {
  const errors: string[] = [], hard: string[] = [];
  const mars = type === 'mars';
  const body = SITES[type].body;
  if (!landSites(v).includes(type)) return { errors: [`Must be in ${body === 'moon' ? 'lunar' : WORLD[body].name} orbit`], hard };
  const dv = vesselDv(v);
  if (mars && !shielded(v)) hard.push('No heat shield: it would burn up coming through the Martian air');
  if (mars && !vesselHas(v, 'chute') && !vesselHas(v, 'capsule')) errors.push('No parachute: the air is too thin to land on rockets alone from that speed');
  if (!vesselHas(v, 'legs')) errors.push('No landing legs: it will topple over');
  if (dv < LAND_DV[type]) errors.push(`Needs ${(LAND_DV[type] / 1000).toFixed(2)} km/s to land (has ${(dv / 1000).toFixed(2)} km/s)`);
  const twr = landingTwr(v, BODY_G[body]);
  if (twr < LAND_TWR[type]) errors.push(`${WORLD[body].adj} TWR ${twr.toFixed(2)}: needs ${LAND_TWR[type]} to slow down in time`);
  const colony = s.sites.find((x) => x.type === type);
  if (v.crew.length && !colony && !vesselHas(v, 'habitat')) hard.push('A crew can only land with a Habitat Module, or at an existing colony');
  if (v.crew.length && errors.length) hard.push('Too dangerous for a crew');
  return { errors, hard };
}
export function land(s: State, vId: number, type: LandType): Report | string {
  const v = s.vessels.find((x) => x.id === vId);
  if (!v) return 'Gone';
  const { errors, hard } = landCheck(s, v, type);
  if (hard.length) return hard[0];
  spendDv(vesselStages(v), v.sts, v.stage, LAND_DV[type]);
  return landed(s, v, type, errors[0] ?? '');
}
/** The end of a landing: down safely (crash empty) or wrecked. The fuel is already spent. */
export function landed(s: State, v: Vessel, type: LandType, crash: string): Report {
  const errors = crash ? [crash] : [];
  const sd = SITES[type];
  const lines: string[] = [];
  s.vessels = s.vessels.filter((x) => x !== v);
  if (errors.length) {
    for (const id of v.crew) { const p = s.survivors.find((x) => x.id === id); if (p) loseSurvivor(s, p); }
    const rp = 8;
    addResearch(s, rp);
    const rep: Report = { title: `${v.name} crashed`, icon: '💥', good: false, lines: [`💥 ${errors[0]}.`, v.crew.length ? `🕯️ ${v.crew.length > 1 ? 'The crew were' : 'The pilot was'} lost.` : '', `📝 Lessons learned: +${rp} research.`].filter(Boolean) };
    s.reports.push(rep);
    return rep;
  }
  let rp = 0;
  if (type === 'mars') {
    lines.push(`🔥 The heat shield glowed through the thin air, the parachutes opened, and the engines did the rest.`);
    lines.push(`🔴 Touchdown at ${sd.name}!`);
    if (!s.flags.marsLanding) { s.flags.marsLanding = true; rp += 60; lines.push('🎉 The first landing on Mars!'); }
  } else if (type === 'ceres') {
    lines.push('☄️ A gentle touchdown in a gravity so weak a jump would last half a minute.');
    lines.push(`Down at ${sd.name}, beside the bright salt flats.`);
    if (!s.flags.ceresLanding) { s.flags.ceresLanding = true; rp += 80; lines.push('🎉 The first landing in the asteroid belt!'); }
  } else {
    lines.push(`🌕 Touchdown at ${sd.name}!`);
    if (!s.flags.moonLanding) { s.flags.moonLanding = true; rp += 40; lines.push('🎉 The first landing on the Moon!'); }
  }
  if (vesselHas(v, 'science')) rp += science(s, 'moonsurface', 50);
  const hab = liveParts(v).filter((x) => x.p === 'habitat').reduce((a, x) => a + x.n, 0);
  let col = s.sites.find((x) => x.type === type);
  if (hab && !col) {
    col = makeSite(s, type, s.t);
    s.sites.push(col);
    lines.push(`🏠 ${col.name} colony founded!`);
    col.res.food = 0;
  }
  if (col) {
    for (let i = 0; i < hab; i++) {
      const x = freeSpot(col, 'habitat', Math.floor(SITES[type].width / 2) - 1);
      if (x >= 0) col.bld.push({ id: newId(s), kind: 'habitat', x, level: 1, prog: 1, done: true });
      addRes(col, HAB_STOCK);
    }
    if (hab) lines.push(`🏠 The habitat came stocked with ${costText(mul(HAB_STOCK, hab))}.`);
    addRes(col, v.cargo);
    const ct = costText(v.cargo);
    if (ct) lines.push(`📦 Unloaded ${ct}.`);
    for (const id of v.crew) { const p = survivor(s, id); p.site = col.id; p.job = { t: 'idle' }; }
    if (v.crew.length) lines.push(`${v.crew.map((id) => survivor(s, id).name).join(', ')} stepped onto ${WORLD[sd.body].name}.`);
    if (hab && !knows(s, 'lunarind')) lines.push('Research ⛏️ Lunar Industry to build with regolith.');
    if (!hasSat(s, 'comms')) lines.push('📶 No comms satellite: the colony works at 60% until you launch one.');
    if (!hab && blds(col, 'pad').length && vesselHas(v, 'engine') && liveParts(v).some((x) => PARTS[x.p].guided)) {
      const parts = liveParts(v).map((x) => ({ ...x }));
      s.rockets.push({ id: newId(s), name: v.name, parts, site: col.id, prog: 1, need: 1, done: true });
      lines.push('🚀 It taxied onto the pad: refuel it and it can fly again.');
    }
  } else {
    s.landers.push({ site: type, name: v.name });
    if (Object.keys(v.cargo).length) lines.push('The cargo sits on the surface, waiting for a colony.');
  }
  if (rp) { addResearch(s, rp); lines.push(`🔬 +${rp} research.`); }
  const rep: Report = { title: `${v.name} landed`, icon: WORLD[sd.body].icon, good: true, lines };
  s.reports.push(rep);
  checkGoals(s);
  return rep;
}

// ---------- flying by hand ----------
const ORBIT_BODY: Record<Orbit, BodyId> = { leo: 'earth', llo: 'moon', lmo: 'mars', lco: 'ceres', ljo: 'jupiter' };
const BODY_ORBIT: Partial<Record<BodyId, Orbit>> = { earth: 'leo', moon: 'llo', mars: 'lmo', ceres: 'lco', jupiter: 'ljo' };
/** The ship as the flight physics sees it. Shares the stage state, so burning uses its real fuel. */
export function craftOf(v: Vessel): Craft {
  const live = liveParts(v);
  const n = (k: string) => live.filter((x) => PARTS[x.p].kind === k).reduce((a, x) => a + x.n, 0);
  return { stages: vesselStages(v), sts: v.sts, stage: v.stage, shield: shielded(v), chutes: n('chute') + n('capsule'), chuteOpen: !!v.chuteOpen, legs: n('legs') > 0 };
}
/** Copy what flying changed (staging, the parachutes) back onto the ship. */
export function syncCraft(v: Vessel, c: Craft) { v.stage = c.stage; v.chuteOpen = c.chuteOpen; }
export function flyWhy(v: Vessel): string {
  if (v.loc === 'transfer') return 'On autopilot until it arrives';
  if (!liveParts(v).some((x) => PARTS[x.p].guided)) return 'Needs a Probe Core or Capsule to steer';
  return '';
}
/** Take the controls: a parked ship becomes a free one, in a real orbit. */
export function flyStart(s: State, vId: number): string {
  const v = s.vessels.find((x) => x.id === vId);
  if (!v) return 'Gone';
  const why = flyWhy(v);
  if (why) return why;
  if (v.loc !== 'free') {
    const b = ORBIT_BODY[v.loc as Orbit];
    v.fs = circularFs(b, SB[b].low, v.phase, s.t);
    v.been = [b];
    v.loc = 'free';
  }
  v.fs!.t = s.t;
  s.flying = v.id;
  return '';
}
const firstOrbit = (s: State, v: Vessel, b: BodyId, lines: string[]): number => {
  let rp = 0;
  if (b === 'moon') {
    if (!s.flags.llo) { s.flags.llo = true; rp += 25; }
    if (vesselHas(v, 'science')) rp += science(s, 'llo', 40);
  } else if (b !== 'earth') {
    const p = b as Planet;
    const flag = { mars: 'marsOrbit', ceres: 'ceresOrbit', jupiter: 'jupiterOrbit' }[p];
    if (!s.flags[flag]) { s.flags[flag] = true; rp += p === 'mars' ? 60 : p === 'ceres' ? 90 : 120; if (ARRIVE_TEXT[p].first) lines.push(ARRIVE_TEXT[p].first); }
    if (vesselHas(v, 'science')) rp += science(s, `${p}orbit`, p === 'mars' ? 60 : 100);
  }
  return rp;
};
/** Let go of the controls. Parked in a low orbit, the ship joins the rest of the game there; otherwise it coasts on. */
export function flyEnd(s: State, vId: number): Report | null {
  const v = s.vessels.find((x) => x.id === vId);
  s.flying = null;
  if (!v || v.loc !== 'free' || !v.fs) return null;
  const b = lowOrbitOf(v.fs);
  if (!b) return null;
  return settle(s, v, b);
}
function settle(s: State, v: Vessel, b: BodyId): Report | null {
  const loc = BODY_ORBIT[b]!;
  const f = v.fs!;
  v.loc = loc;
  v.phase = Math.atan2(f.y, f.x);
  v.t0 = s.t;
  v.dir = undefined;
  v.fs = undefined;
  v.chuteOpen = false;
  const been = v.been ?? [];
  const wasNew = been.length > 1 || been[0] !== b;
  v.been = undefined;
  if (b === 'earth') { if (been.includes('mars')) v.fromMars = true; if (been.includes('ceres')) v.fromCeres = true; }
  if (!wasNew) return null;
  const lines: string[] = [];
  const rp = firstOrbit(s, v, b, lines);
  if (rp) addResearch(s, rp);
  const k = kepOf(f);
  const rep: Report = { title: `${v.name} is in ${b === 'moon' ? 'lunar' : SB[b].name} orbit`, icon: SB[b].icon, good: true, lines: [
    `Flown there by hand. Orbit ${Math.round(k.pe / 1000)} × ${Math.round(k.ap / 1000)} km, with ${(vesselDv(v) / 1000).toFixed(2)} km/s of Δv left.`, ...lines, rp ? `🔬 +${rp} research.` : ''].filter(Boolean) };
  s.reports.push(rep);
  checkGoals(s);
  return rep;
}
function lostInSpace(s: State, v: Vessel, title: string, icon: string, line: string): Report {
  s.vessels = s.vessels.filter((x) => x !== v);
  for (const id of v.crew) { const p = s.survivors.find((x) => x.id === id); if (p) loseSurvivor(s, p); }
  const rp = 6;
  addResearch(s, rp);
  const rep: Report = { title, icon, good: false, lines: [line, v.crew.length ? `🕯️ ${v.crew.length > 1 ? 'The crew were' : 'The pilot was'} lost.` : '', `📝 Lessons learned: +${rp} research.`].filter(Boolean) };
  s.reports.push(rep);
  if (s.flying === v.id) s.flying = null;
  return rep;
}
/** Safe touchdown speeds (m/s): straight down, and sideways. */
export const TOUCH_SAFE = { vert: 6, horiz: 5, splash: 30 };
export const touchOk = (vert: number, horiz: number) => -vert <= TOUCH_SAFE.vert && Math.abs(horiz) <= TOUCH_SAFE.horiz;
/** The ship touched the ground (or the sea). Lands, splashes down, or crashes. moonSite picks where on the Moon. */
export function flyTouch(s: State, vId: number, vert: number, horiz: number, moonSite: LandType = 'mare'): Report {
  const v = s.vessels.find((x) => x.id === vId)!;
  const b = v.fs!.ref;
  const sp = Math.hypot(vert, horiz);
  if (b === 'earth') {
    if (vesselHas(v, 'capsule') && sp <= TOUCH_SAFE.splash) {
      if (s.flying === v.id) s.flying = null;
      if ((v.been ?? []).includes('mars')) v.fromMars = true;
      if ((v.been ?? []).includes('ceres')) v.fromCeres = true;
      bringHome(s, v);
      return s.reports[s.reports.length - 1];
    }
    return lostInSpace(s, v, `${v.name} crashed`, '💥', vesselHas(v, 'capsule') ? `💥 It hit the sea at ${Math.round(sp)} m/s. Open the parachutes in time: they need to be below about 300 m/s.` : `💥 It came down at ${Math.round(sp)} m/s. Only a Crew Capsule with a parachute can come home to Earth.`);
  }
  if (b === 'jupiter' || b === 'sun') return lostInSpace(s, v, `${v.name} is gone`, '🌀', `It fell into ${SB[b].name}.`);
  const type: LandType = b === 'moon' ? moonSite : (b as LandType);
  if (s.flying === v.id) s.flying = null;
  let crash = '';
  if (!touchOk(vert, horiz)) crash = `It hit the ground at ${Math.round(sp)} m/s (${Math.round(-vert)} down, ${Math.round(Math.abs(horiz))} sideways). Under ${TOUCH_SAFE.vert} down and ${TOUCH_SAFE.horiz} sideways is safe`;
  else if (!vesselHas(v, 'legs')) crash = 'No landing legs: it touched down and toppled over';
  // A crew with nowhere to live goes straight back up, if it can.
  if (!crash && v.crew.length && !s.sites.some((x) => x.type === type) && !vesselHas(v, 'habitat')) {
    const climb = b === 'mars' ? MARS_DV.ascent : b === 'ceres' ? PLANETS.ceres.ascent : DV.ascentMoon;
    if (vesselDv(v) >= climb) {
      v.stage = spendDv(vesselStages(v), v.sts, v.stage, climb).stage;
      const flag = { moon: 'moonLanding', mars: 'marsLanding', ceres: 'ceresLanding' }[b as 'moon'];
      const lines = ['🏁 They touched down, planted a flag, and with no habitat to live in, lifted off again a few hours later.'];
      let rp = 15;
      if (!s.flags[flag]) { s.flags[flag] = true; rp += 40; lines.push('🎉 A first landing!'); }
      addResearch(s, rp);
      lines.push(`🔬 +${rp} research.`);
      v.loc = BODY_ORBIT[b]!;
      v.fs = undefined; v.been = undefined; v.t0 = s.t;
      const rep: Report = { title: `${v.name} landed`, icon: SB[b].icon, good: true, lines };
      s.reports.push(rep);
      checkGoals(s);
      return rep;
    }
    crash = 'The crew landed with no habitat and no fuel to leave';
  }
  v.fs = undefined;
  return landed(s, v, type, crash);
}
export function flyBurnUp(s: State, vId: number): Report {
  const v = s.vessels.find((x) => x.id === vId)!;
  return lostInSpace(s, v, `${v.name} burned up`, '🔥', `It hit ${SB[v.fs!.ref].name}'s air too fast, with no heat shield in front, and burned up.`);
}
/** Open the parachutes automatically once it is slow enough in the air (ships left coasting). */
export function autoChute(c: Craft, f: FS) {
  if (c.chuteOpen || !c.chutes || SB[f.ref].rho0 <= 0) return;
  const alt = Math.hypot(f.x, f.y) - SB[f.ref].radius;
  const sp = Math.hypot(...airVel(f));
  if (alt < 12_000 && sp < 280) c.chuteOpen = true;
}
/** A ship left coasting: it keeps going, and things happen to it. */
function freeTick(s: State, v: Vessel, dH: number) {
  const f = v.fs!;
  f.t = Math.min(f.t, s.t - dH);
  const c = craftOf(v);
  for (let guard = 0; guard < 8 && f.t < s.t - 1e-9; guard++) {
    autoChute(c, f);
    const { used, ev } = advance(f, c, null, (s.t - f.t) * 3600, 3000);
    syncCraft(v, c);
    if (!ev) { if (used <= 0) break; continue; }
    if (ev.kind === 'touch') { flyTouch(s, v.id, ev.vert, ev.horiz); return; }
    if (ev.kind === 'burnup') { flyBurnUp(s, v.id); return; }
    if (ev.kind === 'soi') {
      v.been = [...new Set([...(v.been ?? []), ev.body])];
      if (ev.body !== 'sun') s.reports.push({ title: `${v.name} is nearing ${SB[ev.body].name}`, icon: SB[ev.body].icon, good: true, fly: v.id,
        lines: [`It has fallen into ${SB[ev.body].name}'s pull.`, kepOf(f).pe < 0 ? '⚠️ On its current path it will hit the surface.' : 'Fly it now to brake into orbit, or it will swing past.'] });
      // Pause on arrival: the rest of this hour waits until the player has seen it.
      return;
    }
  }
}

// ---------- launching from the Moon ----------
/** No air and low gravity: a Moon launch goes straight to lunar orbit, by the numbers. */
export function moonLaunch(s: State, rocketId: number, o: LaunchOpts): Report | string { return surfaceLaunch(s, rocketId, o); }
/** Launch from the Moon or Mars, by the numbers: no flight to watch, just the climb to orbit. */
export function surfaceLaunch(s: State, rocketId: number, o: LaunchOpts): Report | string {
  const chk = launchCheck(s, rocketId, { ...o, target: 'orbit' });
  if (chk.errors.length) return chk.errors[0];
  const r = s.rockets.find((x) => x.id === rocketId)!;
  const st = site(s, r.site);
  const mars = st.body === 'mars', ceres = st.body === 'ceres';
  pay(st, addCost(chk.prop, o.cargo));
  s.rockets = s.rockets.filter((x) => x !== r);
  s.stats.launches++;
  const stages = toStages(r.parts, cargoKg(o.cargo));
  const sts = freshStates(stages);
  const lines: string[] = [];
  // Engines can still fail: a failure on the way up loses the rocket (a crew lands again under abort).
  let failed = '';
  stages.forEach((stg) => stg.engines.forEach((e) => { for (let k = 0; k < e.n; k++) if (!failed && rand(s) < engineFailChance(s, e.key, e.rel)) failed = `${PARTS[e.key as PartId].name} engine`; }));
  if (!failed && mars && rand(s) < weatherRisk(s, WEATHER[st.weather].launchRisk)) failed = 'gust in the dust storm';
  if (failed) {
    s.stats.failures++;
    const rp = 6;
    addResearch(s, rp);
    for (const id of o.crew) { const p = survivor(s, id); p.job = { t: 'idle' }; }
    const rep: Report = { title: `${r.name} failed`, icon: '💥', good: false, lines: [`💥 A ${failed} wrecked the climb.`, o.crew.length ? 'The crew aborted and came down safely, but the rocket is lost.' : `The rocket fell back onto the ${mars ? 'red dust' : ceres ? 'dark rock of Ceres' : 'regolith'}.`, `📝 Lessons learned: +${rp} research.`] };
    s.reports.push(rep);
    return rep;
  }
  const climb = mars ? MARS_DV.ascent : ceres ? PLANETS.ceres.ascent : DV.ascentMoon;
  const stage = spendDv(stages, sts, 0, climb).stage;
  const v: Vessel = {
    id: newId(s), name: r.name, parts: r.parts.map((x) => ({ ...x })), stage, sts, loc: mars ? 'lmo' : ceres ? 'lco' : 'llo', t0: s.t, t1: s.t,
    crew: [...o.crew], cargo: { ...o.cargo }, home: st.id, phase: rand(s) * Math.PI * 2, moonMade: !mars,
  };
  s.vessels.push(v);
  for (const id of o.crew) { const p = survivor(s, id); p.job = { t: 'crew', v: v.id }; p.site = null; }
  let rp = 0;
  if (mars) {
    s.stats.marsLaunches = (s.stats.marsLaunches ?? 0) + 1;
    if (!s.flags.marsLaunch) { s.flags.marsLaunch = true; rp += 50; lines.push('🎉 The first rocket ever launched from Mars!'); }
    lines.push(`🔴 ${r.name} climbed to Mars orbit using ${(climb / 1000).toFixed(2)} km/s. ${(dvLeft(stages, sts, stage) / 1000).toFixed(2)} km/s left.`);
    lines.push('Fuel made from Martian air and ice: the way home no longer has to be carried from Earth.');
  } else if (ceres) {
    s.stats.ceresLaunches = (s.stats.ceresLaunches ?? 0) + 1;
    if (!s.flags.ceresLaunch) { s.flags.ceresLaunch = true; rp += 60; lines.push('🎉 The first rocket ever launched from the asteroid belt!'); }
    lines.push(`☄️ ${r.name} rose to Ceres orbit on just ${(climb / 1000).toFixed(2)} km/s. ${(dvLeft(stages, sts, stage) / 1000).toFixed(2)} km/s left.`);
  } else {
    s.stats.moonLaunches = (s.stats.moonLaunches ?? 0) + 1;
    if (!s.flags.moonLaunch) { s.flags.moonLaunch = true; rp += 30; lines.push('🎉 The first rocket ever launched from the Moon!'); }
    lines.push(`🌕 ${r.name} climbed to lunar orbit using ${(climb / 1000).toFixed(2)} km/s. ${(dvLeft(stages, sts, stage) / 1000).toFixed(2)} km/s left.`);
    lines.push('No air to push through and one sixth of the gravity: this is why fuel made on the Moon is so valuable.');
  }
  if (rp) { addResearch(s, rp); lines.push(`🔬 +${rp} research.`); }
  const rep: Report = { title: `${r.name} is in ${mars ? 'Mars' : ceres ? 'Ceres' : 'lunar'} orbit`, icon: WORLD[st.body].icon, good: true, lines };
  s.reports.push(rep);
  checkGoals(s);
  return rep;
}

// ---------- back to Earth orbit ----------
/** Coming home to orbit: aerobraking with a heat shield (or capsule) is nearly free; otherwise burn to stop. */
export function earthOrbitDv(v: Vessel) {
  return DV.tei + (vesselHas(v, 'heatshield') || vesselHas(v, 'capsule') ? 100 : DV.tli);
}
export function toEarthWhy(s: State, v: Vessel): string {
  if (v.loc !== 'llo') return 'Only from lunar orbit';
  if (!liveParts(v).some((x) => PARTS[x.p].guided)) return 'Needs a Probe Core or Capsule';
  const need = earthOrbitDv(v);
  if (vesselDv(v) < need) return `Needs ${(need / 1000).toFixed(2)} km/s (has ${(vesselDv(v) / 1000).toFixed(2)} km/s)${vesselHas(v, 'heatshield') || vesselHas(v, 'capsule') ? '' : '. A Heat Shield would cut that to 0.95'}`;
  void s;
  return '';
}
export function toEarthOrbit(s: State, vId: number): string {
  const v = s.vessels.find((x) => x.id === vId);
  if (!v) return 'Gone';
  const why = toEarthWhy(s, v);
  if (why) return why;
  v.stage = spendDv(vesselStages(v), v.sts, v.stage, DV.tei).stage;
  v.loc = 'transfer';
  v.dir = 'in';
  v.t0 = s.t;
  v.t1 = s.t + TRANSFER_H;
  say(s, `${v.name} left lunar orbit for Earth. Arriving in ${TRANSFER_H} hours.`, 'good');
  return '';
}
function arriveEarth(s: State, v: Vessel) {
  const aero = vesselHas(v, 'heatshield') || vesselHas(v, 'capsule');
  const st = vesselStages(v);
  const from = v.dir === 'frommars' ? v.dest ?? 'mars' : null;
  const need = aero ? 100 : from ? PLANETS[from].earthCapture : DV.tli;
  if (dvLeft(st, v.sts, v.stage) < need - 1) {
    s.vessels = s.vessels.filter((x) => x !== v);
    for (const id of v.crew) loseSurvivor(s, survivor(s, id));
    s.reports.push({ title: `${v.name} flew past Earth`, icon: '🌘', good: false, lines: [`It needed ${(need / 1000).toFixed(2)} km/s to stop and did not have it.`, 'It sailed on into deep space.'] });
    return;
  }
  if (from === 'mars') v.fromMars = true;
  if (from === 'ceres') v.fromCeres = true;
  v.stage = spendDv(st, v.sts, v.stage, need).stage;
  v.loc = 'leo';
  v.dir = undefined;
  v.dest = undefined;
  v.t0 = s.t;
  s.reports.push({ title: `${v.name} is in Earth orbit`, icon: '🌍', good: true, lines: [aero ? '🔥 It skimmed the upper air, glowing, and slowed into low Earth orbit.' : 'A long braking burn put it into low Earth orbit.', `${(dvLeft(st, v.sts, v.stage) / 1000).toFixed(2)} km/s of Δv left.`] });
}

// ---------- stations ----------
export function stationRoom(stn: Station) {
  return (Object.entries(stn.mods) as [PartId, number][]).reduce((a, [p, n]) => a + (PARTS[p].room ?? 0) * n, 0);
}
export function stationDepot(stn: Station) {
  return (Object.entries(stn.mods) as [PartId, number][]).reduce((a, [p, n]) => a + (PARTS[p].depot ?? 0) * n, 0);
}
export const stationFuel = (stn: Station) => LFUELS.reduce((a, f) => a + (stn.fuel[f] ?? 0), 0);
export const stationAt = (s: State, loc: VLoc) => s.stations.find((x) => x.loc === loc);
const propOf = (st: StageState) => LFUELS.reduce((a, f) => a + (st.prop[f] ?? 0), 0);
const STATION_PARTS = (p: PartId) => PARTS[p].kind === 'station' || PARTS[p].kind === 'stationmod';
export function deployWhy(s: State, v: Vessel): string {
  if (moving(v)) return v.loc === 'free' ? 'In free flight: fly it into a low orbit first' : 'In transit';
  const mods = liveParts(v).filter((x) => STATION_PARTS(x.p));
  if (!mods.length) return 'No station modules aboard';
  const here = stationAt(s, v.loc);
  if (!here && !mods.some((x) => PARTS[x.p].kind === 'station')) return 'A new station needs a Station Core';
  return '';
}
/** Turn the station modules a ship carries into a station (or add them to the one already in this orbit). */
export function deployStation(s: State, vId: number): string {
  const v = s.vessels.find((x) => x.id === vId);
  if (!v) return 'Gone';
  const why = deployWhy(s, v);
  if (why) return why;
  const loc = v.loc as Orbit;
  let stn = stationAt(s, loc);
  const fresh = !stn;
  if (!stn) {
    stn = { id: newId(s), name: { leo: 'Haven Station', llo: 'Selene Gateway', lmo: 'Ares Station', lco: 'Piazzi Station', ljo: 'Galileo Station' }[loc], loc, mods: {}, crew: [], fuel: noProp(), food: 0, phase: rand(s) * Math.PI * 2 };
    s.stations.push(stn);
  }
  const ps = partStages(v.parts);
  const kept: DesignPart[] = [];
  v.parts.forEach((x, i) => {
    if (ps[i] >= v.stage && STATION_PARTS(x.p)) stn!.mods[x.p] = (stn!.mods[x.p] ?? 0) + x.n;
    else kept.push(x);
  });
  v.parts = kept;
  // Food brought along goes into the station's stores.
  if (v.cargo.food) { stn.food += v.cargo.food; delete v.cargo.food; }
  const lines = [fresh ? `🛰️ ${stn.name} is open, in ${{ leo: 'low Earth orbit', llo: 'lunar orbit', lmo: 'Mars orbit', lco: 'Ceres orbit', ljo: 'orbit around Jupiter' }[loc]}!` : `🔧 New modules attached to ${stn.name}.`];
  lines.push(`Room for ${stationRoom(stn)} crew. Depot: ${Math.round(stationDepot(stn))} t of fuel.`);
  // Crew aboard move in, if there is room.
  const room = stationRoom(stn) - stn.crew.length;
  const moving = v.crew.slice(0, Math.max(0, room));
  for (const id of moving) { stn.crew.push(id); survivor(s, id).job = { t: 'crew', v: -stn.id }; }
  v.crew = v.crew.filter((id) => !moving.includes(id));
  if (moving.length) lines.push(`${moving.map((id) => survivor(s, id).name).join(', ')} moved aboard.`);
  // What is left of the ship: keep it if it can still steer or carries crew, otherwise it is just a spent stage.
  if (!v.crew.length && !liveParts(v).some((x) => PARTS[x.p].guided)) {
    s.vessels = s.vessels.filter((x) => x !== v);
    lines.push(loc === 'leo' ? 'The empty carrier stage was sent to burn up.' : 'The empty carrier stage was sent off to crash.');
  } else {
    // Mass changed: rebuild the stage state, keeping the fuel that was left.
    const st2 = toStages(v.parts, cargoKg(v.cargo));
    const sts2 = freshStates(st2);
    for (let i = 0; i < st2.length && i < v.sts.length; i++) sts2[i] = cloneStates([v.sts[i]])[0];
    v.sts = sts2;
  }
  if (fresh) addResearch(s, 30);
  if (fresh) lines.push('🔬 +30 research.');
  s.reports.push({ title: fresh ? `${stn.name} is open` : `${stn.name} grew`, icon: '🛰️', good: true, lines });
  checkGoals(s);
  return '';
}
/** Fuel the ship's tanks could still take, by type (tonnes). */
export function tankSpace(v: Vessel): Record<LFuel, number> {
  const st = vesselStages(v);
  const out: Record<LFuel, number> = noProp();
  for (let i = v.stage; i < st.length; i++) for (const f of LFUELS) out[f] += Math.max(0, st[i].prop[f] - (v.sts[i].prop[f] ?? 0)) / 1000;
  return out;
}
export function refuelWhy(s: State, v: Vessel): string {
  if (moving(v)) return v.loc === 'free' ? 'In free flight: fly it into a low orbit first' : 'In transit';
  const stn = stationAt(s, v.loc);
  if (!stn) return 'No station in this orbit';
  const sp = tankSpace(v);
  if (LFUELS.reduce((a, f) => a + sp[f], 0) < 0.05) return 'Tanks are full';
  if (LFUELS.reduce((a, f) => a + (sp[f] > 0.05 ? stn.fuel[f] ?? 0 : 0), 0) < 0.05) return 'The depot has none of the fuel this ship burns';
  return '';
}
export function refuel(s: State, vId: number): string {
  const v = s.vessels.find((x) => x.id === vId);
  if (!v) return 'Gone';
  const why = refuelWhy(s, v);
  if (why) return why;
  const stn = stationAt(s, v.loc)!;
  const st = vesselStages(v);
  let got = 0;
  // Fill from the top stage down: the stage that fires next is filled last, but all get a share.
  for (let i = st.length - 1; i >= v.stage; i--) {
    for (const f of LFUELS) {
      const want = Math.max(0, st[i].prop[f] - (v.sts[i].prop[f] ?? 0)) / 1000;
      const take = Math.min(want, stn.fuel[f] ?? 0);
      stn.fuel[f] = (stn.fuel[f] ?? 0) - take;
      v.sts[i].prop[f] = (v.sts[i].prop[f] ?? 0) + take * 1000;
      got += take;
    }
  }
  s.stats.refuels = (s.stats.refuels ?? 0) + 1;
  say(s, `⛽ ${v.name} took on ${got.toFixed(1)} t of fuel at ${stn.name}: now ${(vesselDv(v) / 1000).toFixed(2)} km/s.`, 'good');
  checkGoals(s);
  return '';
}
/** How much fuel the ship can give the depot while keeping keepDv for itself. */
export function offloadable(s: State, v: Vessel, keepDv: number): number {
  const st = vesselStages(v);
  const total = (k: number) => { const sts = cloneStates(v.sts); for (let i = v.stage; i < st.length; i++) for (const f of LFUELS) sts[i].prop[f] = (sts[i].prop[f] ?? 0) * k; return dvLeft(st, sts, v.stage); };
  if (total(1) < keepDv) return 0;
  let lo = 0, hi = 1;
  for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (total(m) >= keepDv) hi = m; else lo = m; }
  let fuel = 0;
  for (let i = v.stage; i < st.length; i++) fuel += propOf(v.sts[i]) * (1 - hi) / 1000;
  void s;
  return fuel;
}
export function offloadWhy(s: State, v: Vessel, keepDv: number): string {
  if (moving(v)) return v.loc === 'free' ? 'In free flight: fly it into a low orbit first' : 'In transit';
  const stn = stationAt(s, v.loc);
  if (!stn) return 'No station in this orbit';
  if (stationFuel(stn) >= stationDepot(stn) - 0.05) return 'The depot is full';
  if (offloadable(s, v, keepDv) < 0.05) return keepDv > 0 ? 'Not enough fuel to spare' : 'Tanks are empty';
  return '';
}
/** Pump fuel into the station's depot, keeping keepDv (m/s) for the ship itself. */
export function offloadFuel(s: State, vId: number, keepDv = 0): string {
  const v = s.vessels.find((x) => x.id === vId);
  if (!v) return 'Gone';
  const why = offloadWhy(s, v, keepDv);
  if (why) return why;
  const stn = stationAt(s, v.loc)!;
  const st = vesselStages(v);
  const room = stationDepot(stn) - stationFuel(stn);
  const want = Math.min(room, offloadable(s, v, keepDv));
  // Take evenly from every live stage, in proportion to what it holds.
  let held = 0;
  for (let i = v.stage; i < st.length; i++) held += propOf(v.sts[i]) / 1000;
  const k = held > 0 ? want / held : 0;
  let moved = 0;
  for (let i = v.stage; i < st.length; i++) for (const f of LFUELS) {
    const t = ((v.sts[i].prop[f] ?? 0) / 1000) * k;
    v.sts[i].prop[f] = (v.sts[i].prop[f] ?? 0) - t * 1000;
    stn.fuel[f] = (stn.fuel[f] ?? 0) + t;
    moved += t;
  }
  if (v.moonMade) s.stats.moonFuel = (s.stats.moonFuel ?? 0) + moved;
  say(s, `⛽ ${v.name} pumped ${moved.toFixed(1)} t of ${v.moonMade ? 'Moon-made ' : ''}fuel into ${stn.name}.`, 'good');
  checkGoals(s);
  return '';
}
/** Move crew between a ship and the station in its orbit. toStation: true moves them aboard the station. */
export function moveCrew(s: State, vId: number, pId: number, toStation: boolean): string {
  const v = s.vessels.find((x) => x.id === vId);
  if (!v || moving(v)) return 'No ship here';
  const stn = stationAt(s, v.loc);
  if (!stn) return 'No station in this orbit';
  if (toStation) {
    if (!v.crew.includes(pId)) return 'Not aboard';
    if (stn.crew.length >= stationRoom(stn)) return 'The station is full';
    v.crew = v.crew.filter((x) => x !== pId);
    stn.crew.push(pId);
    survivor(s, pId).job = { t: 'crew', v: -stn.id };
  } else {
    if (!stn.crew.includes(pId)) return 'Not aboard the station';
    const seats = liveParts(v).reduce((a, x) => a + (PARTS[x.p].seats ?? 0) * x.n, 0);
    if (v.crew.length >= seats) return 'No free seats on this ship';
    stn.crew = stn.crew.filter((x) => x !== pId);
    v.crew.push(pId);
    survivor(s, pId).job = { t: 'crew', v: v.id };
  }
  return '';
}
/** A ship can drop its food at the station. */
export function unloadFood(s: State, vId: number): string {
  const v = s.vessels.find((x) => x.id === vId);
  if (!v || moving(v)) return 'No ship here';
  const stn = stationAt(s, v.loc);
  if (!stn) return 'No station in this orbit';
  if (!v.cargo.food) return 'No food aboard';
  stn.food += v.cargo.food;
  delete v.cargo.food;
  return '';
}
const STATION_RP = 0.2;
function stationTick(s: State, stn: Station, dt: number) {
  if (!stn.crew.length) return;
  const eat = (stn.crew.length * 2 * dt) / 24;
  if (stn.food >= eat) {
    stn.food -= eat;
    let rp = STATION_RP * stn.crew.length * dt;
    if (stn.crew.some((id) => survivor(s, id)?.spec === 'scientist')) rp *= 1.3;
    addResearch(s, rp);
  } else if (!s.flags[`hungry${stn.id}`]) {
    s.flags[`hungry${stn.id}`] = true;
    s.reports.push({ title: `${stn.name} is out of food`, icon: '🥫', good: false, lines: ['The crew have stopped their experiments to ration what is left.', 'Send food up in a Cargo Pod, or bring them home in a capsule.'] });
  }
  if (stn.food >= eat) s.flags[`hungry${stn.id}`] = false;
}

// ---------- the planets: Mars, Ceres, Jupiter ----------
/** Hours between launch windows to a planet (its synodic period: about 26 months for Mars). */
export const synodicH = (p: Planet) => 1 / (1 / YEAR_H - 1 / PLANETS[p].yearH);
export const SYNODIC_H = synodicH('mars');
const rad = (deg: number) => (deg * Math.PI) / 180;
/** Where a planet is, ahead of Earth around the Sun (radians). */
export const planetPhase = (p: Planet, t: number) => rad(PLANETS[p].outDeg) - (2 * Math.PI * (t - PLANETS[p].w0)) / synodicH(p);
export const earthAngle = (t: number) => (2 * Math.PI * t) / YEAR_H;
export const planetAngle = (p: Planet, t: number) => earthAngle(t) + planetPhase(p, t);
export const marsPhase = (t: number) => planetPhase('mars', t);
export const marsAngle = (t: number) => planetAngle('mars', t);
/** A launch window: whether it is open, and hours until it opens or closes. home: true for the way back. */
export function planetWindow(p: Planet, t: number, home = false): { open: boolean; hours: number } {
  const d = PLANETS[p], syn = synodicH(p);
  const target = rad(home ? d.backDeg : d.outDeg);
  const toCentre = ((((planetPhase(p, t) - target) / (2 * Math.PI)) * syn) % syn + syn) % syn;
  if (toCentre <= WINDOW_HALF_H) return { open: true, hours: toCentre + WINDOW_HALF_H };
  if (toCentre >= syn - WINDOW_HALF_H) return { open: true, hours: WINDOW_HALF_H - (syn - toCentre) };
  return { open: false, hours: toCentre - WINDOW_HALF_H };
}
export const marsWindow = (t: number, home = false) => planetWindow('mars', t, home);
const aerocaptures = (v: Vessel) => vesselHas(v, 'heatshield') || vesselHas(v, 'capsule');
/** Braking into orbit: a heat shield makes it nearly free where there is air. */
export const captureDv = (v: Vessel, p: Planet) => (PLANETS[p].aero !== null && aerocaptures(v) ? PLANETS[p].aero! : PLANETS[p].capture);
export const marsCaptureDv = (v: Vessel) => captureDv(v, 'mars');
export const earthCaptureDv = (v: Vessel, p: Planet = 'mars') => (aerocaptures(v) ? 100 : PLANETS[p].earthCapture);
/** Planets the player can fly to now. */
export const reachable = (s: State) => (Object.keys(PLANETS) as Planet[]).filter((p) => knows(s, PLANETS[p].tech));
export function toPlanetWhy(s: State, v: Vessel, p: Planet): { why: string; warn: string } {
  const d = PLANETS[p];
  if (v.loc !== 'leo') return { why: 'Only from low Earth orbit', warn: '' };
  if (!knows(s, d.tech)) return { why: `Research ${TECH[d.tech].icon} ${TECH[d.tech].name} first`, warn: '' };
  if (!liveParts(v).some((x) => PARTS[x.p].guided)) return { why: 'Needs a Probe Core or Capsule', warn: '' };
  if (p === 'jupiter' && !vesselHas(v, 'power')) return { why: 'Sunlight at Jupiter is 27 times weaker: a probe needs an RTG for power', warn: '' };
  if (p === 'jupiter' && v.crew.length) return { why: 'Jupiter is too far, and its radiation too fierce, for a crew', warn: '' };
  const w = planetWindow(p, s.t);
  if (!w.open && !s.flags.sandbox) return { why: `No launch window: the next opens in ${Math.ceil(w.hours / 24)} days`, warn: '' };
  const dv = vesselDv(v);
  if (dv < d.depart) return { why: `Needs ${(d.depart / 1000).toFixed(2)} km/s (has ${(dv / 1000).toFixed(2)} km/s). Refuel at a station first?`, warn: '' };
  const stop = d.depart + captureDv(v, p);
  if (dv < stop) {
    if (v.crew.length) return { why: `A crew needs enough Δv to stop at ${d.name}: ${(stop / 1000).toFixed(2)} km/s${d.aero !== null && !aerocaptures(v) ? ' (a Heat Shield cuts that a lot)' : ''}`, warn: '' };
    return { why: '', warn: `Not enough Δv to stop at ${d.name} (${(stop / 1000).toFixed(2)} km/s): it will fly past, sending pictures.` };
  }
  return { why: '', warn: w.open ? '' : 'Outside the window (sandbox): the trip is the same length anyway.' };
}
export const toMarsWhy = (s: State, v: Vessel) => toPlanetWhy(s, v, 'mars');
export function toPlanet(s: State, vId: number, p: Planet): string {
  const v = s.vessels.find((x) => x.id === vId);
  if (!v) return 'Gone';
  const { why } = toPlanetWhy(s, v, p);
  if (why) return why;
  const d = PLANETS[p];
  v.stage = spendDv(vesselStages(v), v.sts, v.stage, d.depart).stage;
  v.loc = 'transfer';
  v.dir = 'tomars';
  v.dest = p;
  v.t0 = s.t;
  v.t1 = s.t + d.transferH;
  say(s, `${v.name} is on its way to ${d.name}! ${Math.round(d.transferH / 24)} days.`, 'good');
  return '';
}
export const toMars = (s: State, vId: number) => toPlanet(s, vId, 'mars');
const ARRIVE_TEXT: Record<Planet, { aero: string; burn: string; flyby: string; first: string }> = {
  mars: { aero: '🔥 It dipped into the thin Martian air, glowing, and slowed into orbit.', burn: 'A long braking burn put it into orbit around Mars.', flyby: 'It could not stop, so it swung past Mars, sending pictures of the red dust and the ice caps.', first: '' },
  ceres: { aero: '', burn: 'A long braking burn matched speed with Ceres: a dark, cratered world dotted with bright salt.', flyby: 'It could not stop, so it raced past Ceres, sending pictures of its craters and bright salt flats.', first: '🎉 The first ship to reach the asteroid belt!' },
  jupiter: { aero: '', burn: 'It skimmed past the cloud tops and burned hard to fall into a long, looping orbit around Jupiter.', flyby: 'It could not stop, so it swung past Jupiter, sending back storms, moons and lightning.', first: '🎉 The first ship to orbit a giant planet!' },
};
function arrivePlanet(s: State, v: Vessel) {
  const p = v.dest ?? 'mars';
  const d = PLANETS[p];
  const st = vesselStages(v);
  const need = captureDv(v, p);
  const txt = ARRIVE_TEXT[p];
  const flag = { mars: 'marsOrbit', ceres: 'ceresOrbit', jupiter: 'jupiterOrbit' }[p];
  if (dvLeft(st, v.sts, v.stage) >= need) {
    const aero = d.aero !== null && aerocaptures(v);
    v.stage = spendDv(st, v.sts, v.stage, need).stage;
    v.loc = d.orbit;
    v.dir = undefined;
    v.t0 = s.t;
    let rp = 0;
    const first = !s.flags[flag];
    if (first) { s.flags[flag] = true; rp += p === 'mars' ? 60 : p === 'ceres' ? 90 : 120; }
    if (vesselHas(v, 'science')) rp += science(s, `${p}orbit`, p === 'mars' ? 60 : 100);
    if (rp) addResearch(s, rp);
    s.reports.push({ title: `${v.name} is orbiting ${d.name}`, icon: d.icon, good: true, lines: [aero ? txt.aero : txt.burn, first ? txt.first : '', `${(dvLeft(st, v.sts, v.stage) / 1000).toFixed(2)} km/s of Δv left.`, rp ? `🔬 +${rp} research.` : '', d.land ? `Open 🌍 Space to land${d.canReturn ? ', or wait for a window home' : ''}.` : ''].filter(Boolean) });
    checkGoals(s);
  } else {
    const rp = science(s, `${p}flyby`, p === 'mars' ? 60 : 90);
    addResearch(s, rp);
    s.reports.push({ title: `${v.name} flew past ${d.name}`, icon: d.icon, good: true, lines: [txt.flyby, `🔬 +${rp} research.`] });
    s.vessels = s.vessels.filter((x) => x !== v);
  }
}
export function fromPlanetWhy(s: State, v: Vessel): string {
  const p = planetAt(v.loc);
  if (!p) return 'Only from orbit around Mars or Ceres';
  const d = PLANETS[p];
  if (!d.canReturn) return `There is no way home from ${d.name}`;
  if (!liveParts(v).some((x) => PARTS[x.p].guided)) return 'Needs a Probe Core or Capsule';
  const w = planetWindow(p, s.t, true);
  if (!w.open && !s.flags.sandbox) return `No window home: the next opens in ${Math.ceil(w.hours / 24)} days`;
  const need = d.tei + earthCaptureDv(v, p);
  if (vesselDv(v) < need) return `Needs ${(need / 1000).toFixed(2)} km/s to leave ${d.name} and stop at Earth (has ${(vesselDv(v) / 1000).toFixed(2)} km/s)${aerocaptures(v) ? '' : '. A Heat Shield would cut the stop at Earth to 0.1'}`;
  return '';
}
export const fromMarsWhy = fromPlanetWhy;
export function fromPlanet(s: State, vId: number): string {
  const v = s.vessels.find((x) => x.id === vId);
  if (!v) return 'Gone';
  const why = fromPlanetWhy(s, v);
  if (why) return why;
  const p = planetAt(v.loc)!;
  const d = PLANETS[p];
  v.stage = spendDv(vesselStages(v), v.sts, v.stage, d.tei).stage;
  v.loc = 'transfer';
  v.dir = 'frommars';
  v.dest = p;
  v.t0 = s.t;
  v.t1 = s.t + d.transferH;
  say(s, `${v.name} left ${d.name} for home. ${Math.round(d.transferH / 24)} days to Earth.`, 'good');
  return '';
}
export const fromMars = fromPlanet;

// ---------- sandbox ----------
/** Free building: every tech, endless resources, rockets built instantly, and pads on Earth, the Moon and Mars. */
export function newSandbox(seed = Date.now() % 1e9): State {
  const s = newGame(seed);
  s.flags.sandbox = true;
  s.known = TECHS.map((t) => t.id);
  s.goals = GOALS.map((g) => g.id);
  s.won = true;
  s.log.length = 0;
  s.toasts.length = 0;
  const kit = (st: Site, earth: boolean) => {
    for (const r of RES_LIST) st.res[r] = 99999;
    const put = (kind: BKind, level = 1) => { const x = freeSpot(st, kind, Math.floor(SITES[st.type].width / 2)); if (x >= 0) st.bld.push({ id: newId(s), kind, x, level, prog: BUILDINGS[kind].build, done: true }); };
    put('assembly'); put('pad', 3); put('reactor');
    if (earth) { put('tracking'); put('bunkhouse'); put('bunkhouse'); } else { put('habdome'); put('habdome'); }
  };
  const home = s.sites[0];
  home.bld = home.bld.filter((b) => b.kind !== 'handgen');
  kit(home, true);
  for (let i = 0; i < 9; i++) makeSurvivor(s, home.id, i < 3 ? 'pilot' : i < 5 ? 'engineer' : 'none');
  for (const type of ['pole', 'mars', 'ceres'] as SiteType[]) {
    const st = makeSite(s, type, s.t);
    s.sites.push(st);
    kit(st, false);
    for (let i = 0; i < 4; i++) makeSurvivor(s, st.id, i === 0 ? 'pilot' : 'none');
  }
  s.cur = home.id;
  say(s, 'Sandbox: everything researched, endless resources, and rockets are built the moment you order them.', 'info', false);
  return s;
}
/** Sandbox only: a ship in transit arrives now. */
export function skipTransit(s: State, vId: number): string {
  const v = s.vessels.find((x) => x.id === vId);
  if (!s.flags.sandbox) return 'Only in the sandbox';
  if (!v || v.loc !== 'transfer') return 'Not in transit';
  v.t1 = s.t;
  tick(s, 0.01);
  return '';
}
/** Sandbox only: jump the clock to the next window (nothing else needs time to pass there). */
export function skipToWindow(s: State, home = false, p: Planet = 'mars'): string {
  if (!s.flags.sandbox) return 'Only in the sandbox';
  const w = planetWindow(p, s.t, home);
  if (w.open) return 'The window is already open';
  const jump = w.hours + 1;
  for (const v of s.vessels) if (v.loc === 'transfer') { v.t0 += jump; v.t1 += jump; }
  s.t += jump;
  return '';
}

// ---------- light, weather, power ----------
export function daylight(st: Site, t: number): number {
  if (st.body === 'moon') {
    if (st.type === 'pole') return 0.8 + 0.2 * Math.sin((2 * Math.PI * t) / 708);
    return Math.max(0, Math.sin((2 * Math.PI * t) / 708));
  }
  if (st.body === 'mars') return Math.max(0, Math.sin(2 * Math.PI * (t / 24.6 - 0.25)));
  if (st.body === 'ceres') return Math.max(0, Math.sin(2 * Math.PI * (t / 9.07 - 0.25)));
  return Math.max(0, Math.sin(2 * Math.PI * (t / 24 - 0.25)));
}
export const isMoonNight = (st: Site, t: number) => st.body === 'moon' && daylight(st, t) <= 0.02;

function weatherTick(s: State, st: Site) {
  if (airless(st.body) || s.t < st.wUntil) return;
  const was = st.weather;
  st.weather = st.wNext;
  st.wNext = weighted(s, SITES[st.type].weather);
  st.wUntil = s.t + 8 + rand(s) * 22;
  if (st.weather === was) return;
  if (st.weather === 'storm') {
    let n = 0;
    for (const e of s.exps) if (e.site === st.id && !e.stormed) { e.stormed = true; e.end = Math.min(e.end, s.t + 2); n++; }
    say(s, `🌪️ Dust storm at ${st.name}!${n ? ' Expeditions are turning back.' : ''} Solar is down and launches should wait.`, 'bad');
  } else if (st.weather === 'acid') say(s, `🌧️ Acid rain at ${st.name}. Greenhouses will suffer.`, 'bad');
  else if (s.sites.length > 1 || was === 'storm' || was === 'acid') say(s, `${WEATHER[st.weather].icon} ${WEATHER[st.weather].name} at ${st.name}.`, 'info', was === 'storm' || was === 'acid');
}

const LIFE_SUPPORT = 0.5;

function siteTick(s: State, st: Site, dt: number) {
  weatherTick(s, st);
  const sd = SITES[st.type];
  const light = daylight(st, s.t);
  const w = WEATHER[st.weather];
  const comms = st.body !== 'earth' && !hasSat(s, 'comms') ? 0.6 : 1;
  const moraleF = 0.5 + 0.5 * st.morale;
  const pop = people(s, st.id);
  const wk = new Map<number, Survivor[]>();
  for (const p of pop) if (p.job.t === 'work' && healthy(s, p)) {
    const arr = wk.get(p.job.b) ?? [];
    arr.push(p);
    wk.set(p.job.b, arr);
  }
  const power = (b: Bld) => {
    const d = BUILDINGS[b.kind];
    if (!b.done) return 0;
    const dmg = b.damagedUntil && b.damagedUntil > s.t ? 0.5 : 1;
    if (d.powerPerWorker) return (wk.get(b.id)?.length ?? 0) * d.powerPerWorker * moraleF;
    if (d.solar) return d.power! * light * (airless(st.body) ? sd.solar : w.solar * sd.solar) * dmg;
    if (d.wind) return st.body === 'earth' ? d.power! * w.wind * dmg : 0;
    if (b.kind === 'fuelgen') return st.res.kerosene > 0.01 ? d.power! : 0;
    return d.power ?? 0;
  };
  // Power
  let made = 0, used = 0;
  for (const b of st.bld) {
    made += power(b);
    const d = BUILDINGS[b.kind];
    if (!b.done || !d.draw) continue;
    const on = d.workers ? (wk.get(b.id)?.length ?? 0) > 0 : true;
    if (on) used += d.draw * sd.powerUse;
  }
  if (st.body !== 'earth') used += pop.length * LIFE_SUPPORT;
  const cap = st.bld.reduce((n, b) => n + (b.done ? BUILDINGS[b.kind].battery ?? 0 : 0), 0);
  let eff = 1;
  if (made >= used) st.battery = Math.min(cap, st.battery + (made - used) * dt);
  else {
    const need = (used - made) * dt;
    if (st.battery >= need) st.battery -= need;
    else { eff = used > 0 ? (made + st.battery / dt) / used : 1; st.battery = 0; }
  }
  st.pMade = made;
  st.pUsed = used;
  const flow: Partial<Record<Res, number>> = {};
  const bump = (r: Res, n: number) => { flow[r] = (flow[r] ?? 0) + n / dt; };
  // Production
  let research = 0;
  for (const b of st.bld) {
    if (!b.done) continue;
    const d: BDef = BUILDINGS[b.kind];
    if (b.kind === 'fuelgen' && st.res.kerosene > 0) {
      const u = Math.min(st.res.kerosene, d.uses!.kerosene! * dt);
      st.res.kerosene -= u;
      bump('kerosene', -u);
      continue;
    }
    const ws = wk.get(b.id);
    if (!ws?.length || (!d.makes && !d.research)) continue;
    let f = ws.reduce((n, p) => n + specBonus(b.kind, p.spec), 0) * moraleF * comms;
    if (d.draw) f *= eff;
    if (b.damagedUntil && b.damagedUntil > s.t) f *= 0.5;
    if (b.kind === 'greenhouse') f *= sd.food * (st.weather === 'acid' ? 0.5 : 1);
    if (b.kind === 'well') f *= sd.water;
    if (d.research) { research += d.research * f * dt * (st.body === 'moon' ? 1.5 : 1); continue; }
    let scale = 1;
    if (d.uses) for (const [r, n] of Object.entries(d.uses) as [Res, number][]) scale = Math.min(scale, Math.max(0, st.res[r] - (d.keep?.[r] ?? 0)) / (n * f * dt));
    scale = Math.max(0, Math.min(1, scale));
    if (scale <= 0) continue;
    if (d.uses) for (const [r, n] of Object.entries(d.uses) as [Res, number][]) { st.res[r] -= n * f * dt * scale; bump(r, -n * f * dt * scale); }
    for (const [r, n] of Object.entries(d.makes!) as [Res, number][]) { st.res[r] += n * f * dt * scale; bump(r, n * f * dt * scale); }
    if (b.kind === 'smelter') s.flags.metalMade = true;
  }
  if (research) addResearch(s, research);
  // Food and morale
  const eat = pop.length * (2 / 24) * dt;
  if (st.res.food >= eat) { st.res.food -= eat; bump('food', -eat); }
  else { bump('food', -st.res.food); st.res.food = 0; }
  const hungry = st.res.food <= 0 && pop.length > 0;
  const dark = st.body !== 'earth' && eff < 0.6;
  if (hungry || dark) {
    const before = st.morale;
    st.morale = Math.max(0.2, st.morale - 0.03 * dt);
    if (before >= 0.7 && st.morale < 0.7) say(s, hungry ? `${st.name} is out of food! Work slows as people go hungry.` : `${st.name} is short of power for life support!`, 'bad');
  } else st.morale = Math.min(1, st.morale + 0.05 * dt);
  st.flow = flow;
  // Construction: free hands build, first come first served
  const pending = st.bld.filter((b) => !b.done);
  if (pending.length) {
    const builders = pop.filter((p) => p.job.t === 'idle' && healthy(s, p));
    // Nobody free? Workers still pitch in a little after their shifts.
    const free = builders.reduce((n, p) => n + (p.spec === 'engineer' ? 1.5 : 1), 0);
    let hands = (free > 0 ? free : pop.length ? 0.3 : 0) * moraleF * dt;
    for (const b of pending) {
      if (hands <= 0) break;
      const need = BUILDINGS[b.kind].build - b.prog;
      const use = Math.min(need, hands);
      b.prog += use;
      hands -= use;
      if (b.prog >= BUILDINGS[b.kind].build - 1e-9) {
        b.done = true;
        say(s, `${BUILDINGS[b.kind].icon} ${BUILDINGS[b.kind].name} built at ${st.name}.`, 'good');
      }
    }
  }
  // Recruiting
  const beacon = blds(st, 'beacon')[0];
  if (beacon && (beacon.queue ?? 0) > 0) {
    beacon.qProg = (beacon.qProg ?? 0) + dt * Math.max(0.3, eff);
    if (beacon.qProg >= recruitHours(beacon)) {
      beacon.qProg = 0;
      beacon.queue!--;
      const chance = beacon.level >= 2 ? 0.35 : 0.15;
      const spec: Spec = rand(s) < chance ? pick(s, ['engineer', 'scientist', 'scavenger', 'pilot'] as Spec[]) : 'none';
      const p = makeSurvivor(s, st.id, spec);
      s.stats.recruits++;
      say(s, `${SPECS[spec].icon} ${p.name}${spec !== 'none' ? ` (${SPECS[spec].name})` : ''} answered the beacon and joined ${st.name}.`, 'good');
    }
  }
  // Rocket assembly
  const hall = blds(st, 'assembly')[0];
  if (hall) {
    const r = s.rockets.find((x) => x.site === st.id && !x.done);
    const ws = wk.get(hall.id) ?? [];
    if (r && ws.length) {
      r.prog += ws.reduce((n, p) => n + specBonus('assembly', p.spec), 0) * moraleF * eff * comms * dt;
      if (r.prog >= r.need) { r.done = true; say(s, `🚀 ${r.name} is assembled and ready to launch at ${st.name}.`, 'good'); }
    }
  }
  // Micrometeorites on the Moon
  if (st.body === 'moon' && rand(s) < 0.002 * dt) {
    const targets = st.bld.filter((b) => b.done && b.kind !== 'habitat');
    if (targets.length) {
      const b = pick(s, targets);
      b.damagedUntil = s.t + 48;
      say(s, `☄️ Micrometeorites hit the ${BUILDINGS[b.kind].name} at ${st.name}: half power for 2 days.`, 'bad');
    }
  }
}

// ---------- goals ----------
export function goalDone(s: State, id: string): boolean {
  switch (id) {
    case 'smelt': return !!s.flags.metalMade;
    case 'expedition': return s.stats.expeditions > 0;
    case 'recruit': return s.stats.recruits > 0;
    case 'rocketry': return knows(s, 'rocketry');
    case 'pad': return s.sites.some((st) => blds(st, 'assembly').length > 0 && blds(st, 'pad').length > 0);
    case 'space': return !!s.flags.space;
    case 'orbit': return s.sats.length > 0;
    case 'crew': return !!s.flags.crewReturned;
    case 'moonprobe': return !!s.flags.moonLanding;
    case 'colony': return s.sites.some((x) => x.body === 'moon');
    case 'grow': return s.sites.some((x) => x.body === 'moon' && people(s, x.id).length >= 8);
    case 'station': return s.stations.length > 0;
    case 'moonlaunch': return (s.stats.moonLaunches ?? 0) > 0;
    case 'lunarfuel': return (s.stats.moonFuel ?? 0) >= 30;
    case 'refuel': return (s.stats.refuels ?? 0) > 0;
    case 'marsorbit': return !!s.flags.marsOrbit;
    case 'marslanding': return !!s.flags.marsLanding;
    case 'marscolony': return s.sites.some((x) => x.body === 'mars');
    case 'marslaunch': return (s.stats.marsLaunches ?? 0) > 0;
    case 'marsreturn': return !!s.flags.marsReturn;
    case 'ceresorbit': return !!s.flags.ceresOrbit;
    case 'cerescolony': return s.sites.some((x) => x.body === 'ceres');
    case 'jupiter': return !!s.flags.jupiterOrbit;
  }
  return false;
}
export function checkGoals(s: State) {
  for (const g of GOALS) {
    if (s.goals.includes(g.id) || !goalDone(s, g.id)) continue;
    s.goals.push(g.id);
    if (g.reward) addResearch(s, g.reward);
    say(s, `⭐ Goal complete: ${g.text}${g.reward ? ` (+${g.reward} research)` : ''}`, 'good');
    if (g.id === 'grow' && !s.won) {
      s.won = true;
      s.reports.push({
        title: 'A home beyond Earth', icon: '🌕', good: true,
        lines: [
          'Eight people now live on the Moon. From a few survivors in the ruins, you built a spacefaring civilisation.',
          `It took ${dayOf(s.t)} days, ${s.stats.launches} launches, and ${s.stats.expeditions} expeditions.`,
          'Next: stations in orbit, rockets launched from the Moon, and Moon-made fuel. New goals and research are open.',
        ],
      });
    }
    if (s.flags.sandbox) continue;
    if (g.id === 'marsreturn' && !s.flags.era5) {
      s.flags.era5 = true;
      s.reports.push({
        title: 'Two worlds', icon: '🔴', good: true,
        lines: [
          'People have been to Mars and come home again, on fuel made from Martian air and ice.',
          `From three survivors in the ruins to an interplanetary civilisation in ${dayOf(s.t)} days, with ${s.stats.launches} launches.`,
          'Next: nuclear rockets, the asteroid belt and the outer planets. Era 6 research is open.',
        ],
      });
    }
    if (g.id === 'jupiter' && !s.flags.era6) {
      s.flags.era6 = true;
      s.reports.push({
        title: 'The outer planets', icon: '🟠', good: true,
        lines: [
          'A probe circles Jupiter, its RTG glowing in the dark five times further from the Sun than home.',
          s.sites.some((x) => x.body === 'ceres') ? 'People live and mine in the asteroid belt.' : 'Ceres and the asteroid belt are waiting for a colony.',
          `From three survivors in the ruins to the outer solar system in ${dayOf(s.t)} days, with ${s.stats.launches} launches.`,
          'This is as far as the story goes for now. Your colonies keep running, and the sandbox (main menu) is there for free building.',
        ],
      });
    }
    if (['station', 'moonlaunch', 'lunarfuel', 'refuel'].every((x) => s.goals.includes(x)) && ['station', 'moonlaunch', 'lunarfuel', 'refuel'].includes(g.id) && !s.flags.era4) {
      s.flags.era4 = true;
      s.reports.push({
        title: 'A cislunar economy', icon: '⛽', good: true,
        lines: [
          'Rockets now fly from the Moon, stations wait in orbit, and Moon-made fuel fills their depots.',
          'A ship leaving Earth no longer has to carry everything with it: refuel in orbit and go much further.',
          `Day ${dayOf(s.t)}: ${s.stats.launches} launches, ${s.stations.length} station${s.stations.length === 1 ? '' : 's'}, ${Math.round(s.stats.moonFuel ?? 0)} t of Moon fuel delivered.`,
        ],
      });
    }
  }
}
export const currentGoal = (s: State) => GOALS.find((g) => !s.goals.includes(g.id)) ?? null;

// ---------- the clock ----------
export const JUPITER_RP = 0.1;
export function tick(s: State, dt: number) {
  if (s.flight) return;
  while (dt > 1e-9) {
    const d = Math.min(0.25, dt);
    dt -= d;
    s.t += d;
    for (const st of s.sites) siteTick(s, st, d);
    for (const e of [...s.exps]) if (s.t >= e.end) { s.exps = s.exps.filter((x) => x !== e); resolveExpedition(s, e); }
    for (const p of [...s.survivors]) {
      if (p.trapped && s.t >= p.trapped.until) {
        loseSurvivor(s, p);
        s.reports.push({ title: `${p.name} is lost`, icon: '🕯️', good: false, lines: [`Nobody reached ${p.name} in the ${ZONES[p.trapped.zone].name} in time.`] });
      }
    }
    for (const c of [...s.convoys]) if (s.t >= c.end) { s.convoys = s.convoys.filter((x) => x !== c); arriveConvoy(s, c); }
    for (const v of [...s.vessels]) if (v.loc === 'free' && v.fs && v.id !== s.flying && s.vessels.includes(v)) freeTick(s, v, d);
    for (const v of [...s.vessels]) if (v.loc === 'transfer' && s.t >= v.t1) { if (v.dir === 'in' || v.dir === 'frommars') arriveEarth(s, v); else if (v.dir === 'tomars') arrivePlanet(s, v); else arriveMoon(s, v); }
    if (s.flags.sandbox) for (const st of s.sites) for (const r of RES_LIST) if (st.res[r] < 50000) st.res[r] = 99999;
    for (const stn of s.stations) stationTick(s, stn, d);
    // A probe circling Jupiter with instruments keeps sending data home.
    for (const v of s.vessels) if (v.loc === 'ljo' && vesselHas(v, 'science')) addResearch(s, JUPITER_RP * d);
    checkGoals(s);
  }
}

// ---------- saving ----------
const KEY = 'ascent.save';
export const SANDBOX_KEY = 'ascent.sandbox';
export function save(s: State, store: Pick<Storage, 'setItem'> = localStorage) {
  if (s.flight) return;
  const copy = { ...s, toasts: [] };
  store.setItem(s.flags.sandbox ? SANDBOX_KEY : KEY, JSON.stringify(copy));
}
export function load(store: Pick<Storage, 'getItem'> = localStorage, key = KEY): State | null {
  try {
    const raw = store.getItem(key);
    if (!raw) return null;
    const s = JSON.parse(raw) as State;
    if (s.v !== SAVE_VERSION || !Array.isArray(s.sites)) return null;
    s.toasts = [];
    s.flight = null;
    s.flying = null;
    s.stations ??= [];
    for (const stn of s.stations) stn.fuel = { ...noProp(), ...stn.fuel };
    for (const p of s.survivors) if (p.job.t === 'flight') p.job = { t: 'idle' };
    return s;
  } catch {
    return null;
  }
}
export const hasSave = (store: Pick<Storage, 'getItem'> = localStorage, key = KEY) => !!store.getItem(key);
export const clearSave = (store: Pick<Storage, 'removeItem'> = localStorage) => store.removeItem(KEY);
