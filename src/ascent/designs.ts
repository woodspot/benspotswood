// Ascent: example rocket designs, shown in the Assembly Hall once their parts are researched.
import { DesignPart } from './physics';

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

const P = (p: DesignPart['p'], n = 1): DesignPart => ({ p, n });
/** Heavy lift to low Earth orbit, under a nuclear upper stage. */
const HEAVY: DesignPart[] = [P('decoupler'), P('hl_xl', 3), P('condor', 2), P('decoupler'), P('kero_l', 32), P('titan', 6)];
/** A crew of three and a habitat to Ceres, on a nuclear stage that lands with them. */
export const PROSPECTOR: DesignPart[] = [P('escape'), P('capsule'), P('habitat'), P('fairing'), P('legs'), P('lh2_l', 3), P('lantern', 2), ...HEAVY];
/** A Jupiter orbiter: an RTG for power, and a nuclear stage to get there and stop. */
export const LODESTAR: DesignPart[] = [P('probe'), P('rtg'), P('science'), P('fairing'), P('lh2_m', 3), P('lantern'), P('decoupler'), P('hl_xl'), P('condor'), P('decoupler'), P('kero_l', 16), P('titan', 3)];
/** From Ceres: a capsule on one hydrolox tank. Climbs to orbit, then flies home in a return window. */
export const PEBBLE: DesignPart[] = [P('capsule'), P('hl_l'), P('heron')];

export const EXAMPLES: { name: string; parts: DesignPart[]; moon?: boolean; mars?: boolean; ceres?: boolean }[] = [
  { name: 'Firefly (sounding rocket)', parts: FIREFLY },
  { name: 'Lark (weather satellite)', parts: LARK },
  { name: 'Ember (crew to orbit)', parts: EMBER },
  { name: 'Ark (Moon colony: crew of 3 and a habitat)', parts: ARK },
  { name: 'Mule (Moon cargo lander, 10 t)', parts: MULE },
  { name: 'Selene (Moon probe)', parts: SELENE },
  { name: 'Outpost (space station with a fuel depot)', parts: OUTPOST },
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
