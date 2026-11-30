// Nova Frontier: the campaign. Six missions for the Aurora Fleet and the flagship Valkyrie.
import { BKind, LOST, PLAYER, TILE, UnitKind, WILD } from './data';
import { Diff, addBrain } from './ai';
import { MapOpts, Pt, genMap } from './map';
import { State, addBld, addUnit, cmdMove, newState, placeStart, supply, teamAlive, updateVision } from './sim';

export interface Objective { text: string | ((s: State) => string); check: (s: State) => boolean; optional?: boolean }

export interface Mission {
  id: string;
  title: string;
  icon: string;
  story: string[];
  goal: string;
  tips: string[];
  map: MapOpts;
  hero: boolean;
  make: (s: State) => void;
  /** The fleets in the mission (the player and the computer ones). */
  teams: { team: number; diff?: Diff; first?: number }[];
  objectives: Objective[];
  lose?: (s: State) => string | null;
  /** Runs once a second. */
  script?: (s: State) => void;
  res?: { food: number; wood: number };
}

export function guards(s: State, at: Pt, kinds: UnitKind[]) {
  kinds.forEach((k, i) => {
    const a = (i / kinds.length) * Math.PI * 2;
    addUnit(s, WILD, k, (at.x + 0.5) * TILE + Math.cos(a) * 30, (at.y + 0.5) * TILE + Math.sin(a) * 30);
  });
}

/** Pirates who fly at a spot. */
export function raid(s: State, from: Pt, to: Pt, kinds: UnitKind[]) {
  const ids: number[] = [];
  kinds.forEach((k, i) => {
    const u = addUnit(s, WILD, k, from.x + (i % 3) * 26 - 26, from.y + Math.floor(i / 3) * 26);
    u.home = null;
    ids.push(u.id);
  });
  cmdMove(s, ids, to.x, to.y, true);
}

const count = (s: State, team: number, kind: BKind) => s.blds.filter((b) => b.team === team && b.kind === kind && !b.dead).length;
const built = (s: State, kind: BKind) => s.blds.some((b) => b.team === PLAYER && b.kind === kind && b.done && !b.dead);
const fighters = (s: State) => (s.stats.trained.spear ?? 0) + (s.stats.trained.sling ?? 0) + (s.stats.trained.hare ?? 0);
const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const hall = (s: State) => s.blds.find((b) => b.team === PLAYER && b.kind === 'hall' && !b.dead);
const noneLeft = (s: State) => (!teamAlive(s, PLAYER) && !s.units.some((u) => u.team === PLAYER && !u.dead) ? 'Your fleet has nothing left.' : null);
const flagshipDown = (s: State) => s.mission?.flags.rusty && !s.units.some((u) => u.team === PLAYER && u.kind === 'fox' && !u.dead) && !s.blds.some((b) => b.team === PLAYER && b.kind === 'hall' && !b.dead)
  ? 'The Valkyrie was destroyed, with no Command Station left to rebuild it.' : null;
const stationsLeft = (s: State, team: number) => s.blds.filter((b) => b.team === team && !b.dead).length;

/** Puts the flagship in place. */
function flagship(s: State, at: Pt) {
  addUnit(s, PLAYER, 'fox', at.x, at.y);
  if (s.mission) s.mission.flags.rusty = 1;
}

export const MISSIONS: Mission[] = [
  {
    id: 'm1', title: 'First Light', icon: '🛰️',
    story: [
      'The Aurora Fleet has jumped into the Kepler Reach, an empty star system rich in crystal and ore. Your Command Station is up, and the first mining drones are waiting for orders.',
      'Mine crystal and alloy, build a Habitat and a Shipyard, and build a few warships. Space pirates have set up an outpost to the north-east, and it needs clearing out.',
    ],
    goal: 'Build up your base and clear out the pirate outpost.',
    tips: [
      'Pick a drone (tap it, or drag a box round several), then right-click or tap a blue crystal cluster or an ore asteroid.',
      'Drones carry what they mine back to the Command Station by themselves.',
      'Pick a drone, press Build (B), then pick a station and put it on the map.',
      'Pick the Shipyard to build warships. They come out ready to fly.',
      'Pick your warships and right-click or tap the pirate outpost to attack it. Attack-move (A) fights anything on the way.',
    ],
    map: { w: 48, h: 48, seed: 101, style: 'meadow', clans: 1, spots: 2 },
    hero: false,
    teams: [{ team: PLAYER }],
    res: { food: 150, wood: 150 },
    make(s) {
      placeStart(s, PLAYER, s.map.starts[0], 4);
      const far = [...s.map.spots].sort((a, b) => b.x - b.y - (a.x - a.y))[0];
      addBld(s, WILD, 'camp', far.x - 1, far.y - 1);
      guards(s, { x: far.x, y: far.y + 2 }, ['rat', 'rat', 'rat']);
      const other = s.map.spots.find((p) => p !== far);
      if (other) guards(s, other, ['rat']);
    },
    objectives: [
      { text: (s) => `Mine 100 crystal (${Math.min(100, Math.floor(s.stats.gathered.food))}) and 100 alloy (${Math.min(100, Math.floor(s.stats.gathered.wood))})`, check: (s) => s.stats.gathered.food >= 100 && s.stats.gathered.wood >= 100 },
      { text: 'Build a Habitat', check: (s) => built(s, 'house') },
      { text: 'Build a Shipyard', check: (s) => built(s, 'den') },
      { text: (s) => `Build 4 warships (${Math.min(4, fighters(s))} / 4)`, check: (s) => fighters(s) >= 4 },
      { text: 'Destroy the pirate outpost', check: (s) => count(s, WILD, 'camp') === 0 },
    ],
    lose: noneLeft,
  },
  {
    id: 'm2', title: 'Pirate Raids', icon: '☄️',
    story: [
      'The pirates did not go far. A bigger outpost has appeared to the east, and they want your crystal.',
      'Raids will come every minute or so, each one bigger than the last. Hold out for six minutes, or fly to the outpost and end it early.',
    ],
    goal: 'Survive 6 minutes, or destroy the Pirate Outpost.',
    tips: [
      'A Defense Turret near your station shoots raiders while your drones work.',
      'Strikers fire from behind a line of Lancers.',
      'Press H (Hold) to keep warships in place, so they do not chase too far.',
    ],
    map: { w: 56, h: 56, seed: 202, style: 'meadow', clans: 1, spots: 3, at: [{ x: 6, y: 25 }] },
    hero: false,
    teams: [{ team: PLAYER }],
    res: { food: 250, wood: 300 },
    make(s) {
      const st = s.map.starts[0];
      placeStart(s, PLAYER, st, 6);
      addBld(s, PLAYER, 'house', st.x + 4, st.y - 3);
      addBld(s, PLAYER, 'den', st.x + 4, st.y + 3);
      (['spear', 'spear', 'spear', 'sling', 'sling'] as UnitKind[]).forEach((k, i) => addUnit(s, PLAYER, k, (st.x + 5 + (i % 3)) * TILE, (st.y + 1 + Math.floor(i / 3)) * TILE));
      const east = [...s.map.spots].sort((a, b) => b.x - a.x)[0];
      addBld(s, WILD, 'camp', east.x - 1, east.y - 1);
      guards(s, { x: east.x - 2, y: east.y + 2 }, ['boar', 'rat', 'rat']);
      s.mission!.flags.cx = east.x;
      s.mission!.flags.cy = east.y;
    },
    script(s) {
      const f = s.mission!.flags;
      const t = Math.floor(s.time);
      if (count(s, WILD, 'camp') === 0 || t >= 360) return;
      if (t >= 45 && (t - 45) % 50 === 0) {
        const k = (t - 45) / 50;
        const kinds: UnitKind[] = [];
        for (let i = 0; i < 2 + k; i++) kinds.push('rat');
        for (let i = 0; i < Math.floor(k / 2); i++) kinds.push('boar');
        const h = hall(s);
        if (h) raid(s, { x: (f.cx - 2) * TILE, y: f.cy * TILE }, { x: h.x, y: h.y }, kinds);
        s.events.push({ t: 'alert', x: f.cx * TILE, y: f.cy * TILE, text: `Pirate raid ${k + 1} incoming!` });
      }
    },
    objectives: [
      { text: (s) => count(s, WILD, 'camp') === 0 ? 'The Pirate Outpost is destroyed!' : `Hold out until 6:00 (${clock(Math.min(360, s.time))}), or destroy the Pirate Outpost`, check: (s) => s.time >= 360 || count(s, WILD, 'camp') === 0 },
    ],
    lose: (s) => (hall(s) ? null : 'The pirates destroyed your Command Station.'),
  },
  {
    id: 'm3', title: 'Lost Signal', icon: '📡',
    story: [
      'The flagship Valkyrie has arrived from the home fleet: the fastest, toughest ship the Aurora Fleet has.',
      'A survey crew went silent beyond the asteroid belt. Take the Valkyrie and a small task force, find them, and help make their station safe again.',
    ],
    goal: 'Find the stranded crew, then clear the pirates from their station.',
    tips: [
      'The Valkyrie gains a level as your fleet wins battles near it, and keeps its levels for later missions.',
      'With the Valkyrie picked, press R (Overdrive): ships near it hit 30% harder for 10 seconds.',
      'If the Valkyrie is destroyed, a Command Station can rebuild it.',
    ],
    map: { w: 60, h: 60, seed: 303, style: 'pass', clans: 2, spots: 4 },
    hero: true,
    teams: [{ team: PLAYER }],
    res: { food: 100, wood: 100 },
    make(s) {
      const [a, b] = s.map.starts;
      flagship(s, { x: (a.x + 1.5) * TILE, y: (a.y + 1.5) * TILE });
      (['spear', 'spear', 'spear', 'spear', 'sling', 'sling', 'sling'] as UnitKind[]).forEach((k, i) => addUnit(s, PLAYER, k, (a.x + 3 + (i % 4)) * TILE, (a.y + 1 + Math.floor(i / 4)) * TILE));
      const lost = addBld(s, LOST, 'hall', b.x, b.y);
      lost.hp = Math.round(lost.hp * 0.4);
      for (let i = 0; i < 6; i++) addUnit(s, LOST, 'worker', lost.x - 60 + i * 20, lost.y + 70);
      // Pirates took the crystal field next to the station.
      addBld(s, WILD, 'camp', b.x - 6, b.y + 6);
      guards(s, { x: b.x - 4, y: b.y + 8 }, ['boar', 'boar', 'rat']);
      for (const p of s.map.spots) guards(s, p, p.y > 30 ? ['rat', 'rat'] : ['boar', 'rat']);
    },
    script(s) {
      const f = s.mission!.flags;
      if (f.found) return;
      const lost = s.units.filter((u) => u.team === LOST && !u.dead);
      const mine = s.units.filter((u) => u.team === PLAYER && !u.dead && u.kind !== 'worker');
      if (lost.some((l) => mine.some((m) => Math.hypot(m.x - l.x, m.y - l.y) < 6 * TILE))) {
        f.found = 1;
        for (const u of lost) u.team = PLAYER;
        for (const b of s.blds) if (b.team === LOST) b.team = PLAYER;
        s.players[PLAYER].res.food += 150;
        s.players[PLAYER].res.wood += 200;
        s.events.push({ t: 'rescue', text: 'You found the stranded crew! Their station is yours now (+150 crystal, +200 alloy).' });
        updateVision(s);
      }
    },
    objectives: [
      { text: 'Find the stranded crew beyond the asteroids (top right)', check: (s) => !!s.mission?.flags.found },
      { text: 'Destroy the pirate outpost next to their station', check: (s) => count(s, WILD, 'camp') === 0 },
      { text: (s) => `Grow your fleet to 18 crew (${supply(s, PLAYER).used} / 18)`, check: (s) => supply(s, PLAYER).used >= 18 },
    ],
    lose: (s) => {
      const r = flagshipDown(s);
      if (r) return r;
      if (!s.mission?.flags.found && !s.units.some((u) => u.team === PLAYER && !u.dead)) return 'Your task force was destroyed.';
      return s.mission?.flags.found ? noneLeft(s) : null;
    },
  },
  {
    id: 'm4', title: 'Red Sky', icon: '🔴',
    story: [
      'The Crimson Armada has jumped into the Kepler Reach. They say the whole system is theirs, and they have started mining your asteroids.',
      'Build up, raise a fleet, and destroy every Crimson station. Their base is new too, so strike before it gets strong.',
    ],
    goal: 'Destroy every Crimson Armada station.',
    tips: [
      'Lancers beat Interceptors, Interceptors beat Strikers, and Strikers beat Lancers. Mix them.',
      'A Research Lab builds Siege Cruisers, which tear down stations fast.',
      'Ctrl + a number saves a group. Press the number to pick it again.',
    ],
    map: { w: 64, h: 64, seed: 404, style: 'meadow', clans: 2, spots: 4 },
    hero: true,
    teams: [{ team: PLAYER }, { team: 1, diff: 'easy', first: 480 }],
    res: { food: 200, wood: 200 },
    make(s) {
      const h = placeStart(s, PLAYER, s.map.starts[0]);
      flagship(s, { x: h.x + 70, y: h.y - 60 });
      placeStart(s, 1, s.map.starts[1]);
      for (const p of s.map.spots) guards(s, p, ['rat', 'rat']);
    },
    objectives: [
      { text: (s) => `Destroy every Crimson station (${stationsLeft(s, 1)} left)`, check: (s) => !teamAlive(s, 1) },
    ],
    lose: (s) => flagshipDown(s) ?? noneLeft(s),
  },
  {
    id: 'm5', title: 'The Rift', icon: '🌀',
    story: [
      'The Crimson Armada fell back across the Ion Rift and dug in, angrier and better organised.',
      'Only three calm gaps cross the rift. Whoever holds them holds the system. Defense Turrets by a gap make any crossing painful.',
    ],
    goal: 'Cross the rift and destroy the Crimson Armada.',
    tips: [
      'Research upgrades at the Research Lab: Plasma Edge, Long-Range Missiles and Reinforced Hulls all add up.',
      'Build a Refinery next to far-off asteroids so your drones fly less.',
    ],
    map: { w: 72, h: 72, seed: 505, style: 'rivers', clans: 2, spots: 5 },
    hero: true,
    teams: [{ team: PLAYER }, { team: 1, diff: 'normal', first: 360 }],
    make(s) {
      const h = placeStart(s, PLAYER, s.map.starts[0]);
      flagship(s, { x: h.x + 70, y: h.y - 60 });
      placeStart(s, 1, s.map.starts[1]);
      for (const p of s.map.spots) guards(s, p, ['boar', 'rat']);
    },
    objectives: [
      { text: (s) => `Destroy every Crimson station (${stationsLeft(s, 1)} left)`, check: (s) => !teamAlive(s, 1) },
      { text: (s) => `Bonus: build 2 Defense Turrets (${Math.min(2, s.stats.built.tower ?? 0)} / 2)`, check: (s) => (s.stats.built.tower ?? 0) >= 2, optional: true },
    ],
    lose: (s) => flagshipDown(s) ?? noneLeft(s),
  },
  {
    id: 'm6', title: 'Twin Suns', icon: '☀️',
    story: [
      'The Crimson Armada has joined forces with the Void Syndicate, and both fleets are coming for you at once.',
      'Hold the asteroid belt, grow fast, and destroy them both. This is the big one.',
    ],
    goal: 'Destroy both the Crimson Armada and the Void Syndicate.',
    tips: [
      'Two enemies means attacks from two sides. Keep a few warships and a Defense Turret at home.',
      'Interceptors are quick enough to catch enemy mining drones off guard.',
    ],
    map: { w: 80, h: 80, seed: 606, style: 'pass', clans: 3, spots: 6 },
    hero: true,
    teams: [{ team: PLAYER }, { team: 1, diff: 'normal', first: 420 }, { team: 2, diff: 'normal', first: 540 }],
    make(s) {
      const h = placeStart(s, PLAYER, s.map.starts[0]);
      flagship(s, { x: h.x + 70, y: h.y - 60 });
      placeStart(s, 1, s.map.starts[1]);
      placeStart(s, 2, s.map.starts[2]);
      for (const p of s.map.spots) guards(s, p, ['boar', 'rat', 'rat']);
    },
    objectives: [
      { text: (s) => (teamAlive(s, 1) ? 'Destroy the Crimson Armada (top right)' : 'The Crimson Armada is beaten!'), check: (s) => !teamAlive(s, 1) },
      { text: (s) => (teamAlive(s, 2) ? 'Destroy the Void Syndicate (bottom right)' : 'The Void Syndicate is beaten!'), check: (s) => !teamAlive(s, 2) },
    ],
    lose: (s) => flagshipDown(s) ?? noneLeft(s),
  },
];

export function newMission(m: Mission, heroXp: number): State {
  const map = genMap(m.map);
  const s = newState(map, [...m.teams.map((t) => ({ team: t.team, ai: t.team !== PLAYER })), { team: WILD, ai: true }, { team: LOST, ai: true }], {
    heroOk: m.hero, heroXp, res: m.res, seed: m.map.seed,
  });
  s.mission = { id: m.id, flags: {}, done: m.objectives.map(() => false) };
  m.make(s);
  for (const t of m.teams) if (t.team !== PLAYER) addBrain(s, t.team, t.diff ?? 'normal', { firstAttack: t.first });
  updateVision(s);
  return s;
}

export const missionOf = (s: State) => MISSIONS.find((m) => m.id === s.mission?.id) ?? null;
export const objText = (o: Objective, s: State) => (typeof o.text === 'string' ? o.text : o.text(s));

/** Once a second: run the script, tick off objectives, and check for a win or a loss. */
export function missionStep(s: State) {
  const m = missionOf(s);
  if (!m || !s.mission || s.over) return;
  m.script?.(s);
  m.objectives.forEach((o, i) => {
    if (s.mission!.done[i] || !o.check(s)) return;
    s.mission!.done[i] = true;
    s.events.push({ t: 'objective', text: objText(o, s) });
  });
  if (m.objectives.every((o, i) => o.optional || s.mission!.done[i])) {
    s.over = 'win';
    s.overText = m.goal;
    return;
  }
  const why = m.lose?.(s);
  if (why) {
    s.over = 'lose';
    s.overText = why;
  }
}
