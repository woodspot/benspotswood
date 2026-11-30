// Critter Clans: the campaign. Six missions for the Mossbrook clan and Captain Rusty.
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
  /** Builds the clans and teams. */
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

/** Wild raiders who march on a spot. */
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
const noneLeft = (s: State) => !teamAlive(s, PLAYER) && !s.units.some((u) => u.team === PLAYER && !u.dead) ? 'Your clan has nothing left.' : null;
const rustyDown = (s: State) => s.mission?.flags.rusty && !s.units.some((u) => u.team === PLAYER && u.kind === 'fox' && !u.dead) && !s.blds.some((b) => b.team === PLAYER && b.kind === 'hall' && !b.dead)
  ? 'Captain Rusty was knocked out, with no Burrow Hall to bring him back.' : null;

/** Puts Rusty next to the first hall (or at a spot). */
function rusty(s: State, at: Pt) {
  addUnit(s, PLAYER, 'fox', at.x, at.y);
  if (s.mission) s.mission.flags.rusty = 1;
}

export const MISSIONS: Mission[] = [
  {
    id: 'm1', title: 'A New Burrow', icon: '🏡',
    story: [
      'Spring has come to Mossbrook Wood, and the Mossbrook mice have found a dry hollow under an old oak.',
      'Gather berries and wood, build homes, and train a few Spine Guards. A pack of rats has made camp to the north-east, and they will need moving on.',
    ],
    goal: 'Build up your burrow and chase off the rats.',
    tips: [
      'Click a gatherer (or drag a box round several), then right-click a berry bush or tree.',
      'Gatherers carry what they pick back to the Burrow Hall by themselves.',
      'Pick a gatherer, press Build (B), then pick a building and click the map to place it.',
      'Click the Training Den to train fighters. They come out ready to go.',
      'Select your fighters and right-click the rat camp to attack it. A (attack-move) fights anything on the way.',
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
      { text: (s) => `Gather 100 berries (${Math.min(100, Math.floor(s.stats.gathered.food))}) and 100 wood (${Math.min(100, Math.floor(s.stats.gathered.wood))})`, check: (s) => s.stats.gathered.food >= 100 && s.stats.gathered.wood >= 100 },
      { text: 'Build a Cozy Nest', check: (s) => built(s, 'house') },
      { text: 'Build a Training Den', check: (s) => built(s, 'den') },
      { text: (s) => `Train 4 fighters (${Math.min(4, fighters(s))} / 4)`, check: (s) => fighters(s) >= 4 },
      { text: 'Knock down the rat camp', check: (s) => count(s, WILD, 'camp') === 0 },
    ],
    lose: noneLeft,
  },
  {
    id: 'm2', title: 'Rat Raids', icon: '🐀',
    story: [
      'The rats did not go far. They have dug a bigger camp to the east and they want your berries.',
      'Raids will come every minute or so, each one bigger than the last. Hold out for six minutes, or march on the camp and end it early.',
    ],
    goal: 'Survive 6 minutes, or knock down the Raider Camp.',
    tips: [
      'A Lookout Tree near your hall shoots raiders while your critters work.',
      'Acorn Slingers hit from behind a line of Spine Guards.',
      'Press H to make fighters hold still, so they don\'t chase too far.',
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
        s.events.push({ t: 'alert', x: f.cx * TILE, y: f.cy * TILE, text: `Raid ${k + 1} is on its way!` });
      }
    },
    objectives: [
      { text: (s) => count(s, WILD, 'camp') === 0 ? 'The Raider Camp is down!' : `Hold out until 6:00 (${clock(Math.min(360, s.time))}), or knock down the Raider Camp`, check: (s) => s.time >= 360 || count(s, WILD, 'camp') === 0 },
    ],
    lose: (s) => (hall(s) ? null : 'The rats knocked down your Burrow Hall.'),
  },
  {
    id: 'm3', title: 'The Lost Litter', icon: '🦊',
    story: [
      'A fox has come to Mossbrook: Captain Rusty, once a guard of the old forest roads. Foxes and mice don\'t usually get along, but Rusty owes your clan a favour.',
      'A family of mice went missing on the far side of the ridges. Take Rusty and a few fighters, find them, and help them make their burrow safe again.',
    ],
    goal: 'Find the lost mice, then clear the boars from their burrow.',
    tips: [
      'Captain Rusty grows a level as he and his friends win fights, and keeps his levels for later missions.',
      'Press R with Rusty picked to Rally: critters near him hit 30% harder for 10 seconds.',
      'If Rusty is knocked out, the Burrow Hall can bring him back.',
    ],
    map: { w: 60, h: 60, seed: 303, style: 'pass', clans: 2, spots: 4 },
    hero: true,
    teams: [{ team: PLAYER }],
    res: { food: 100, wood: 100 },
    make(s) {
      const [a, b] = s.map.starts;
      rusty(s, { x: (a.x + 1.5) * TILE, y: (a.y + 1.5) * TILE });
      (['spear', 'spear', 'spear', 'spear', 'sling', 'sling', 'sling'] as UnitKind[]).forEach((k, i) => addUnit(s, PLAYER, k, (a.x + 3 + (i % 4)) * TILE, (a.y + 1 + Math.floor(i / 4)) * TILE));
      const lost = addBld(s, LOST, 'hall', b.x, b.y);
      lost.hp = Math.round(lost.hp * 0.4);
      for (let i = 0; i < 6; i++) addUnit(s, LOST, 'worker', lost.x - 60 + i * 20, lost.y + 70);
      // The boars took the berry patch next to the burrow.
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
        s.events.push({ t: 'rescue', text: 'You found the lost mice! Their burrow is yours now (+150 berries, +200 wood).' });
        updateVision(s);
      }
    },
    objectives: [
      { text: 'Find the lost mice beyond the ridges (top right)', check: (s) => !!s.mission?.flags.found },
      { text: 'Knock down the boar camp next to their burrow', check: (s) => count(s, WILD, 'camp') === 0 },
      { text: (s) => `Grow the clan to 18 critters (${supply(s, PLAYER).used} / 18)`, check: (s) => supply(s, PLAYER).used >= 18 },
    ],
    lose: (s) => {
      const r = rustyDown(s);
      if (r) return r;
      if (!s.mission?.flags.found && !s.units.some((u) => u.team === PLAYER && !u.dead)) return 'Your search party was beaten.';
      return s.mission?.flags.found ? noneLeft(s) : null;
    },
  },
  {
    id: 'm4', title: 'Neighbours', icon: '🦔',
    story: [
      'Over the hill lives the Thornback clan. They say the whole wood is theirs, and they have started cutting down Mossbrook trees.',
      'Build up, train an army, and knock down every Thornback building. They are new at this too, so strike before they get strong.',
    ],
    goal: 'Knock down every Thornback building.',
    tips: [
      'Spine Guards beat Hare Riders, Hare Riders beat Acorn Slingers, and Slingers beat Spine Guards. Mix them.',
      'A Tinker Workshop trains Badger Diggers, which knock down buildings fast.',
      'Ctrl + a number saves a group. Press the number to pick it again.',
    ],
    map: { w: 64, h: 64, seed: 404, style: 'meadow', clans: 2, spots: 4 },
    hero: true,
    teams: [{ team: PLAYER }, { team: 1, diff: 'easy', first: 480 }],
    res: { food: 200, wood: 200 },
    make(s) {
      const h = placeStart(s, PLAYER, s.map.starts[0]);
      rusty(s, { x: h.x + 70, y: h.y - 60 });
      placeStart(s, 1, s.map.starts[1]);
      for (const p of s.map.spots) guards(s, p, ['rat', 'rat']);
    },
    objectives: [
      { text: (s) => `Knock down every Thornback building (${s.blds.filter((b) => b.team === 1 && !b.dead).length} left)`, check: (s) => !teamAlive(s, 1) },
    ],
    lose: (s) => rustyDown(s) ?? noneLeft(s),
  },
  {
    id: 'm5', title: 'Across the River', icon: '🏞️',
    story: [
      'The Thornbacks fled across the Bramble River and dug in, angrier and better organised.',
      'Three shallow fords cross the river. Whoever holds them holds the wood. Lookout Trees by a ford will make any crossing painful.',
    ],
    goal: 'Cross the river and knock down the Thornback clan.',
    tips: [
      'Research upgrades at the Tinker Workshop: Sharp Claws, Hard Acorns and Thick Hides all add up.',
      'Build a Storehouse next to far-off trees so your gatherers walk less.',
    ],
    map: { w: 72, h: 72, seed: 505, style: 'rivers', clans: 2, spots: 5 },
    hero: true,
    teams: [{ team: PLAYER }, { team: 1, diff: 'normal', first: 360 }],
    make(s) {
      const h = placeStart(s, PLAYER, s.map.starts[0]);
      rusty(s, { x: h.x + 70, y: h.y - 60 });
      placeStart(s, 1, s.map.starts[1]);
      for (const p of s.map.spots) guards(s, p, ['boar', 'rat']);
    },
    objectives: [
      { text: (s) => `Knock down every Thornback building (${s.blds.filter((b) => b.team === 1 && !b.dead).length} left)`, check: (s) => !teamAlive(s, 1) },
      { text: (s) => `Bonus: build 2 Lookout Trees (${Math.min(2, s.stats.built.tower ?? 0)} / 2)`, check: (s) => (s.stats.built.tower ?? 0) >= 2, optional: true },
    ],
    lose: (s) => rustyDown(s) ?? noneLeft(s),
  },
  {
    id: 'm6', title: 'Two Clans', icon: '👑',
    story: [
      'The Thornbacks have made friends with the Bramblewood clan, and both are coming for Mossbrook at once.',
      'Hold the ridge, grow fast, and knock down both clans. This is the big one.',
    ],
    goal: 'Knock down both the Thornback and Bramblewood clans.',
    tips: [
      'Two clans means attacks from two sides. Keep a few fighters and a Lookout Tree at home.',
      'Hare Riders are quick enough to catch enemy gatherers off guard.',
    ],
    map: { w: 80, h: 80, seed: 606, style: 'pass', clans: 3, spots: 6 },
    hero: true,
    teams: [{ team: PLAYER }, { team: 1, diff: 'normal', first: 420 }, { team: 2, diff: 'normal', first: 540 }],
    make(s) {
      const h = placeStart(s, PLAYER, s.map.starts[0]);
      rusty(s, { x: h.x + 70, y: h.y - 60 });
      placeStart(s, 1, s.map.starts[1]);
      placeStart(s, 2, s.map.starts[2]);
      for (const p of s.map.spots) guards(s, p, ['boar', 'rat', 'rat']);
    },
    objectives: [
      { text: (s) => (teamAlive(s, 1) ? 'Knock down the Thornback clan (top right)' : 'The Thornbacks are beaten!'), check: (s) => !teamAlive(s, 1) },
      { text: (s) => (teamAlive(s, 2) ? 'Knock down the Bramblewood clan (bottom right)' : 'The Bramblewoods are beaten!'), check: (s) => !teamAlive(s, 2) },
    ],
    lose: (s) => rustyDown(s) ?? noneLeft(s),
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
