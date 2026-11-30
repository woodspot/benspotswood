// Nova Frontier: setting up a game, and running it one tick at a time.
import { PLAYER } from './data';
import { Diff, addBrain, aiStep } from './ai';
import { guards, missionStep } from './missions';
import { MapStyle, genMap } from './map';
import { State, newState, placeStart, step, teamAlive, updateVision } from './sim';

export type MapSize = 'small' | 'medium' | 'large';
export const SIZES: Record<MapSize, { n: number; label: string }> = {
  small: { n: 56, label: 'Small' },
  medium: { n: 72, label: 'Medium' },
  large: { n: 88, label: 'Large' },
};
export const STYLES: Record<MapStyle, { label: string; text: string }> = {
  meadow: { label: '🌌 Open Space', text: 'Wide open space with asteroid fields and the odd ion storm.' },
  rivers: { label: '🌀 The Rift', text: 'An ion rift down the middle, with three calm gaps to cross.' },
  pass: { label: '☄️ Asteroid Belt', text: 'Walls of asteroids with narrow gaps: good for holding a line.' },
  islands: { label: '🟣 Nebula', text: 'Big ion storms and winding ways round them.' },
};

/** cap: most crew a fleet can have; 0 means no limit. */
export interface SkirmishOpts { style: MapStyle; size: MapSize; foes: number; diff: Diff; seed: number; wild: boolean; cap?: number }
export const CAPS: [number, string][] = [[80, '80'], [120, '120'], [200, '200'], [0, 'No limit']];

export function newSkirmish(o: SkirmishOpts): State {
  const n = SIZES[o.size].n;
  const map = genMap({ w: n, h: n, seed: o.seed, style: o.style, clans: o.foes + 1, spots: o.size === 'small' ? 3 : o.size === 'medium' ? 5 : 7 });
  const teams = [{ team: PLAYER, ai: false }];
  for (let t = 1; t <= o.foes; t++) teams.push({ team: t, ai: true });
  const s = newState(map, teams, { heroOk: true, seed: o.seed, cap: o.cap === 0 ? Infinity : o.cap ?? 80 });
  map.starts.forEach((p, i) => placeStart(s, i, p));
  for (let t = 1; t <= o.foes; t++) addBrain(s, t, o.diff);
  if (o.wild) {
    map.spots.forEach((p, i) => guards(s, p, i % 3 === 2 ? ['boar', 'rat', 'rat'] : i % 2 ? ['rat', 'rat', 'rat'] : ['boar', 'rat']));
  }
  updateVision(s);
  return s;
}

/** One tick of everything: the world, the computer clans, the mission. */
export function advance(s: State) {
  if (s.over) return;
  step(s);
  aiStep(s);
  if (s.tick % 30 === 0) {
    if (s.mission) missionStep(s);
    else skirmishEnd(s);
  }
}

function skirmishEnd(s: State) {
  const foes = s.players.filter((p) => p.alive && p.team >= 1 && p.team <= 3);
  for (const p of foes) {
    if (!teamAlive(s, p.team) && p.alive) {
      p.alive = false;
      s.events.push({ t: 'msg', text: `The ${p.name} is beaten!` });
    }
  }
  if (!s.players.some((p) => p.alive && p.team >= 1 && p.team <= 3)) {
    s.over = 'win';
    s.overText = 'Every rival fleet is beaten.';
  } else if (!teamAlive(s, PLAYER) && !s.units.some((u) => u.team === PLAYER && !u.dead)) {
    s.over = 'lose';
    s.overText = 'Your fleet has nothing left.';
  }
}

