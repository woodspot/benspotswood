// Ascent: example rocket designs, shown in the Assembly Hall once their parts are researched.
import { DesignPart } from './physics';

const P = (p: DesignPart['p'], n = 1): DesignPart => ({ p, n });

export const FIREFLY: DesignPart[] = [{ p: 'sounding', n: 1 }, { p: 'science', n: 1 }, { p: 'kero_xs', n: 1 }, { p: 'old_sparrow', n: 1 }];
export const LARK: DesignPart[] = [{ p: 'sat_weather', n: 1 }, { p: 'probe', n: 1 }, { p: 'fairing', n: 1 }, { p: 'kero_m', n: 1 }, { p: 'swift', n: 1 }, { p: 'decoupler', n: 1 }, { p: 'kero_l', n: 2 }, { p: 'kestrel', n: 1 }];
export const EMBER: DesignPart[] = [{ p: 'escape', n: 1 }, { p: 'capsule', n: 1 }, { p: 'kero_m', n: 3 }, { p: 'swift', n: 2 }, { p: 'decoupler', n: 1 }, { p: 'kero_l', n: 5 }, { p: 'kestrel', n: 3 }];
export const ARK: DesignPart[] = [{ p: 'escape', n: 1 }, { p: 'capsule', n: 1 }, { p: 'habitat', n: 1 }, { p: 'fairing', n: 1 }, { p: 'legs', n: 1 }, { p: 'hl_m', n: 3 }, { p: 'wren', n: 3 }, { p: 'decoupler', n: 1 }, { p: 'hl_xl', n: 1 }, { p: 'heron', n: 3 }, { p: 'decoupler', n: 1 }, { p: 'hl_xl', n: 3 }, { p: 'condor', n: 3 }, { p: 'decoupler', n: 1 }, { p: 'kero_l', n: 24 }, { p: 'titan', n: 4 }];
export const MULE: DesignPart[] = [{ p: 'probe', n: 1 }, { p: 'cargo', n: 1 }, { p: 'fairing', n: 1 }, { p: 'legs', n: 1 }, { p: 'hl_m', n: 2 }, { p: 'wren', n: 2 }, { p: 'decoupler', n: 1 }, { p: 'hl_xl', n: 1 }, { p: 'heron', n: 4 }, { p: 'decoupler', n: 1 }, { p: 'hl_xl', n: 3 }, { p: 'condor', n: 3 }, { p: 'decoupler', n: 1 }, { p: 'kero_l', n: 26 }, { p: 'titan', n: 4 }];
export const SELENE: DesignPart[] = [{ p: 'probe', n: 1 }, { p: 'science', n: 1 }, { p: 'legs', n: 1 }, { p: 'hl_m', n: 1 }, { p: 'wren', n: 1 }, { p: 'decoupler', n: 1 }, { p: 'hl_l', n: 1 }, { p: 'heron', n: 2 }, { p: 'decoupler', n: 1 }, { p: 'kero_l', n: 6 }, { p: 'kestrel', n: 4 }];
/** A station core and a depot tank, to low Earth orbit. */
export const OUTPOST: DesignPart[] = [{ p: 'station_core', n: 1 }, { p: 'depot_tank', n: 1 }, { p: 'fairing', n: 1 }, { p: 'hl_xl', n: 1 }, { p: 'heron', n: 6 }, { p: 'decoupler', n: 1 }, { p: 'hl_xl', n: 3 }, { p: 'condor', n: 3 }, { p: 'decoupler', n: 1 }, { p: 'kero_l', n: 24 }, { p: 'titan', n: 4 }];
/** From the Moon: a station core to lunar orbit. No air, so no fairing. */
export const GATEWAY: DesignPart[] = [{ p: 'station_core', n: 1 }, { p: 'hl_l', n: 1 }, { p: 'wren', n: 4 }];
/** From the Moon: a reusable tanker. Climbs to lunar orbit, pumps its spare fuel into a depot, and lands again. */
export const FERRY: DesignPart[] = [{ p: 'probe', n: 1 }, { p: 'legs', n: 1 }, { p: 'hl_l', n: 3 }, { p: 'wren', n: 4 }];
/** From the Moon: a one-way tanker that aerobrakes into Earth orbit. */
export const TANKER: DesignPart[] = [{ p: 'probe', n: 1 }, { p: 'heatshield', n: 1 }, { p: 'hl_l', n: 3 }, { p: 'wren', n: 4 }];

/** A Mars probe lander: aerocaptures with its heat shield, then lands on parachutes and engines. */
export const ARES: DesignPart[] = [{ p: 'probe', n: 1 }, { p: 'science', n: 1 }, { p: 'chute', n: 1 }, { p: 'heatshield', n: 1 }, { p: 'legs', n: 1 }, { p: 'hl_m', n: 1 }, { p: 'wren', n: 2 }, { p: 'decoupler', n: 1 }, { p: 'hl_l', n: 2 }, { p: 'heron', n: 3 }, { p: 'decoupler', n: 1 }, { p: 'kero_l', n: 12 }, { p: 'kestrel', n: 7 }];
/** A crew of three and a habitat, to the surface of Mars. */
export const PATHFINDER: DesignPart[] = [{ p: 'escape', n: 1 }, { p: 'capsule', n: 1 }, { p: 'habitat', n: 1 }, { p: 'fairing', n: 1 }, { p: 'chute', n: 1 }, { p: 'heatshield', n: 1 }, { p: 'legs', n: 1 }, { p: 'hl_m', n: 3 }, { p: 'wren', n: 3 }, { p: 'decoupler', n: 1 }, { p: 'hl_xl', n: 1 }, { p: 'heron', n: 3 }, { p: 'decoupler', n: 1 }, { p: 'hl_xl', n: 3 }, { p: 'condor', n: 3 }, { p: 'decoupler', n: 1 }, { p: 'kero_l', n: 24 }, { p: 'titan', n: 4 }];
/** From Mars: a capsule on a methalox stage. Climbs to orbit, then flies home in a return window. */
export const RED_HAWK: DesignPart[] = [{ p: 'capsule', n: 1 }, { p: 'ml_l', n: 2 }, { p: 'osprey_vac', n: 1 }];

/** Heavy lift to low Earth orbit, under a nuclear upper stage. */
const HEAVY: DesignPart[] = [P('decoupler'), P('hl_xl', 3), P('condor', 2), P('decoupler'), P('kero_l', 32), P('titan', 6)];
/** A crew of three and a habitat to Ceres, on a nuclear stage that lands with them. */
export const PROSPECTOR: DesignPart[] = [P('escape'), P('capsule'), P('habitat'), P('fairing'), P('legs'), P('lh2_l', 3), P('lantern', 2), ...HEAVY];
/** A Jupiter orbiter: an RTG for power, and a nuclear stage to get there and stop. */
export const LODESTAR: DesignPart[] = [P('probe'), P('rtg'), P('science'), P('fairing'), P('lh2_m', 3), P('lantern'), P('decoupler'), P('hl_xl'), P('condor'), P('decoupler'), P('kero_l', 16), P('titan', 3)];
/** From Ceres: a capsule on one hydrolox tank. Climbs to orbit, then flies home in a return window. */
export const PEBBLE: DesignPart[] = [P('capsule'), P('hl_l'), P('heron')];

/** A small probe on two little stages. */
export const PIP: DesignPart[] = [P('probe'), P('kero_m'), P('swift'), P('decoupler'), P('kero_m', 3), P('kestrel')];
/** Lark with a pair of strap-on boosters: a big kick off the pad. */
export const BUMBLEBEE: DesignPart[] = [P('sat_comms'), P('probe'), P('fairing'), P('kero_m'), P('swift'), P('decoupler'), P('kero_l', 2), P('kestrel'), P('srb_s', 2)];
/** A survey satellite on a methalox rocket. */
export const SPYGLASS: DesignPart[] = [P('sat_survey'), P('probe'), P('fairing'), P('ml_m'), P('osprey_vac'), P('decoupler'), P('ml_l', 2), P('osprey', 2)];
/** Funky: one wide stage with a cluster of seven engines, and nothing else. */
export const PANCAKE: DesignPart[] = [P('probe'), P('science'), P('fairing'), P('kero_m', 2), P('swift'), P('decoupler'), P('kero_l', 6), P('kestrel', 7)];
/** A crew of three on Ember, with a pair of boosters for a louder liftoff. */
export const FIRECRACKER: DesignPart[] = [P('escape'), P('capsule'), P('kero_m', 3), P('swift', 2), P('decoupler'), P('kero_l', 5), P('kestrel', 3), P('srb_s', 2)];
/** A crew of three up for a look and straight back down, no orbit needed. */
export const HOPPER: DesignPart[] = [P('escape'), P('capsule'), P('kero_m', 3), P('kestrel')];
/** A station with a hab ring for six more crew. */
export const STARHOUSE: DesignPart[] = [P('station_core'), P('hab_ring'), P('fairing'), P('hl_xl'), P('heron', 6), P('decoupler'), P('hl_xl', 3), P('condor', 3), P('decoupler'), P('kero_l', 24), P('titan', 4)];
/** Methalox all the way: a probe to orbit the Moon on Osprey engines. */
export const COMET: DesignPart[] = [P('probe'), P('science'), P('fairing'), P('ml_m', 2), P('osprey_vac'), P('decoupler'), P('ml_l', 3), P('osprey_vac'), P('decoupler'), P('ml_l', 8), P('osprey', 5)];

export const EXAMPLES: { name: string; parts: DesignPart[]; moon?: boolean; mars?: boolean; ceres?: boolean }[] = [
  { name: 'Firefly (sounding rocket)', parts: FIREFLY },
  { name: 'Lark (weather satellite)', parts: LARK },
  { name: 'Pip (a small probe to orbit)', parts: PIP },
  { name: 'Bumblebee (comms satellite, strap-on boosters)', parts: BUMBLEBEE },
  { name: 'Firecracker (crew to orbit, with boosters)', parts: FIRECRACKER },
  { name: 'Pancake (seven engines on one stage, funky)', parts: PANCAKE },
  { name: 'Hopper (crew up and straight back down)', parts: HOPPER },
  { name: 'Ember (crew to orbit)', parts: EMBER },
  { name: 'Ark (Moon colony: crew of 3 and a habitat)', parts: ARK },
  { name: 'Mule (Moon cargo lander, 10 t)', parts: MULE },
  { name: 'Selene (Moon probe)', parts: SELENE },
  { name: 'Spyglass (survey satellite, methalox)', parts: SPYGLASS },
  { name: 'Comet (Moon probe, methalox)', parts: COMET },
  { name: 'Outpost (space station with a fuel depot)', parts: OUTPOST },
  { name: 'Starhouse (space station with a hab ring)', parts: STARHOUSE },
  { name: 'Gateway (lunar station, launched from the Moon)', parts: GATEWAY, moon: true },
  { name: 'Ferry (Moon tanker to a lunar station, reusable)', parts: FERRY, moon: true },
  { name: 'Tanker (Moon fuel to Earth orbit)', parts: TANKER, moon: true },
  { name: 'Ares (Mars probe lander)', parts: ARES },
  { name: 'Pathfinder (Mars colony: crew of 3 and a habitat)', parts: PATHFINDER },
  { name: 'Red Hawk (from Mars: crew back to Earth)', parts: RED_HAWK, mars: true },
  { name: 'Prospector (Ceres colony: crew of 3 and a habitat, nuclear)', parts: PROSPECTOR },
  { name: 'Lodestar (Jupiter orbiter, nuclear)', parts: LODESTAR },
  { name: 'Pebble (from Ceres: crew back to Earth)', parts: PEBBLE, ceres: true },
];
