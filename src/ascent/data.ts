// Ascent: every resource, building, tech, rocket part, ruin zone and site, as data.

export type Res =
  | 'scrap' | 'metal' | 'electronics' | 'oldparts' | 'crude' | 'kerosene' | 'lox' | 'lh2' | 'solid'
  | 'water' | 'food' | 'regolith' | 'methane';
export type Cost = Partial<Record<Res, number>>;

export const RES: Record<Res, { name: string; icon: string; about: string }> = {
  scrap: { name: 'Scrap', icon: '🔩', about: 'Junk from the ruins. A Smelter turns it into metal.' },
  metal: { name: 'Metal', icon: '🧱', about: 'Structure, tanks and buildings.' },
  electronics: { name: 'Electronics', icon: '💾', about: 'Guidance, probes and satellites. Salvaged, or made in a Workshop.' },
  oldparts: { name: 'Old-world parts', icon: '📦', about: 'Pre-collapse rocket parts, found deep in the ruins. Cheap engines, but worn.' },
  crude: { name: 'Crude oil', icon: '🛢️', about: 'Refined into kerosene and solid fuel.' },
  kerosene: { name: 'Kerosene', icon: '⛽', about: 'Rocket fuel. Burns with liquid oxygen (about 3 parts LOX to 1 kerosene).' },
  lox: { name: 'Liquid oxygen', icon: '🧊', about: 'Oxidiser for every liquid engine. From an Air Separator or Electrolysis.' },
  lh2: { name: 'Liquid hydrogen', icon: '❄️', about: 'The most efficient chemical fuel. Made by splitting water.' },
  solid: { name: 'Solid fuel', icon: '🧨', about: 'Packed into boosters and escape towers.' },
  water: { name: 'Water', icon: '💧', about: 'For electrolysis and, off Earth, for growing food.' },
  food: { name: 'Food', icon: '🥕', about: 'Each survivor eats 2 a day.' },
  regolith: { name: 'Regolith', icon: '🌑', about: 'Moon and Mars dust: smelted into metal and oxygen.' },
  methane: { name: 'Liquid methane', icon: '💨', about: 'Rocket fuel made on Mars from the CO₂ in the air and water from the ice. Burns with LOX.' },
};
export const RES_LIST = Object.keys(RES) as Res[];
/** Tonnes per unit, for cargo. Fuels are counted in tonnes already. */
export const RES_MASS: Record<Res, number> = {
  scrap: 0.05, metal: 0.05, electronics: 0.02, oldparts: 0.1, crude: 1, kerosene: 1, lox: 1, lh2: 1, solid: 1, water: 0.05, food: 0.02, regolith: 0.05, methane: 1,
};

export function costText(c: Cost): string {
  return (Object.entries(c) as [Res, number][]).filter(([, n]) => n > 0).map(([r, n]) => `${RES[r].icon}${fmt(n)}`).join(' ');
}
export function fmt(n: number): string {
  if (n >= 10000) return Math.round(n / 1000) + 'k';
  if (n >= 100) return String(Math.round(n));
  if (n >= 10) return String(Math.round(n));
  return String(Math.round(n * 10) / 10);
}

// ---------- survivors ----------
export type Spec = 'none' | 'engineer' | 'scientist' | 'scavenger' | 'pilot';
export const SPECS: Record<Spec, { name: string; icon: string; about: string }> = {
  none: { name: 'Survivor', icon: '🧑', about: 'Can do any job.' },
  engineer: { name: 'Engineer', icon: '🧑‍🔧', about: 'Builds, makes parts and assembles rockets 50% faster.' },
  scientist: { name: 'Scientist', icon: '🧑‍🔬', about: '50% more research in a Lab.' },
  scavenger: { name: 'Scavenger', icon: '🧗', about: 'Makes expeditions safer and brings back more.' },
  pilot: { name: 'Pilot', icon: '🧑‍🚀', about: 'Crewed flights with a pilot aboard give extra research.' },
};
export const NAMES = [
  'Ada', 'Bram', 'Cass', 'Dev', 'Esme', 'Finn', 'Gus', 'Hana', 'Ivo', 'Juno', 'Kai', 'Lena', 'Milo', 'Nia', 'Oren', 'Pia',
  'Quin', 'Rosa', 'Sol', 'Tam', 'Uma', 'Vik', 'Wren', 'Xan', 'Yara', 'Zed', 'Arlo', 'Bea', 'Cyd', 'Dara', 'Eli', 'Fay',
  'Gio', 'Hal', 'Isla', 'Jax', 'Kit', 'Lou', 'Mae', 'Ned', 'Ola', 'Pax', 'Remy', 'Sage', 'Teo', 'Vera', 'Wes', 'Zia',
];

// ---------- research ----------
export type TechId =
  | 'workshop' | 'oil' | 'wind' | 'bunkhouse' | 'rocketry' | 'oldmaps'
  | 'guidance' | 'kerolox' | 'solar' | 'fuelgen' | 'solids' | 'satellites' | 'pad2' | 'crew' | 'convoys'
  | 'electrolysis' | 'hydrolox' | 'heavy' | 'landers' | 'habitats' | 'lunarind' | 'reactor'
  | 'lunarlaunch' | 'aerobrake' | 'stations' | 'depots'
  | 'interplanetary' | 'methalox' | 'marsind'
  | 'nuclear' | 'asteroids' | 'outer';

export interface TechDef { id: TechId; name: string; icon: string; era: 1 | 2 | 3 | 4 | 5 | 6; cost: number; req: TechId[]; about: string }
export const TECHS: TechDef[] = [
  { id: 'workshop', name: 'Electronics Workshop', icon: '💾', era: 1, cost: 25, req: [], about: 'Make electronics from scrap. Landfill Mines for steady scrap. Rad suits for dangerous ruins.' },
  { id: 'oil', name: 'Oil & Refining', icon: '🛢️', era: 1, cost: 30, req: [], about: 'Oil Derrick and Refinery for kerosene. Trucks for expeditions.' },
  { id: 'wind', name: 'Wind Power', icon: '🌬️', era: 1, cost: 25, req: [], about: 'Wind Turbines: free power, best on windy days.' },
  { id: 'bunkhouse', name: 'Bunkhouses', icon: '🏚️', era: 1, cost: 30, req: [], about: 'Bigger housing: room for 8.' },
  { id: 'rocketry', name: 'Rocketry', icon: '🚀', era: 1, cost: 40, req: ['workshop'], about: 'Assembly Hall, Launch Pad, Air Separator, and the first rocket parts. Reach space with a sounding rocket.' },
  { id: 'oldmaps', name: 'Old Maps', icon: '🗺️', era: 1, cost: 35, req: ['oil'], about: 'Finds the Old Spaceport in the ruins: full of pre-collapse rocket parts.' },
  { id: 'guidance', name: 'Guidance', icon: '🧭', era: 2, cost: 60, req: ['rocketry'], about: 'Probe cores that steer to orbit, a Tracking Station, and payload fairings.' },
  { id: 'kerolox', name: 'Kerolox Engines', icon: '🔥', era: 2, cost: 70, req: ['rocketry', 'oil'], about: 'Kestrel and Swift engines, bigger kerosene tanks.' },
  { id: 'solar', name: 'Solar Power', icon: '☀️', era: 2, cost: 50, req: ['workshop'], about: 'Solar Arrays and Battery Banks.' },
  { id: 'fuelgen', name: 'Fuel Generators', icon: '🏭', era: 2, cost: 40, req: ['oil'], about: 'Steady power, burning kerosene.' },
  { id: 'solids', name: 'Solid Rockets', icon: '🧨', era: 2, cost: 60, req: ['rocketry', 'oil'], about: 'Chem Works, strap-on boosters and the crew escape tower.' },
  { id: 'satellites', name: 'Satellites', icon: '🛰️', era: 2, cost: 80, req: ['guidance'], about: 'Weather, comms and survey satellites.' },
  { id: 'pad2', name: 'Bigger Pad', icon: '🏗️', era: 2, cost: 80, req: ['kerolox'], about: 'Upgrade a Launch Pad to hold 250 t rockets.' },
  { id: 'crew', name: 'Crew Capsule', icon: '👩‍🚀', era: 2, cost: 100, req: ['guidance', 'solids'], about: 'Fly people to space and bring them home.' },
  { id: 'convoys', name: 'Overland Convoys', icon: '🚚', era: 2, cost: 60, req: ['oil'], about: 'Found new launch sites, and truck supplies between them.' },
  { id: 'electrolysis', name: 'Electrolysis', icon: '⚗️', era: 3, cost: 110, req: ['solar'], about: 'Split water into hydrogen and oxygen. Hydrolox tanks.' },
  { id: 'hydrolox', name: 'Hydrolox Engines', icon: '💠', era: 3, cost: 150, req: ['electrolysis', 'kerolox'], about: 'The Heron: superb in vacuum.' },
  { id: 'heavy', name: 'Heavy Lift', icon: '🏋️', era: 3, cost: 180, req: ['pad2', 'hydrolox'], about: 'Pad for 1500 t rockets, Titan and Condor engines, big boosters.' },
  { id: 'landers', name: 'Landers', icon: '🦵', era: 3, cost: 140, req: ['guidance', 'hydrolox'], about: 'Landing legs and the throttleable Wren engine.' },
  { id: 'habitats', name: 'Habitats', icon: '🏠', era: 3, cost: 160, req: ['crew'], about: 'Habitat modules and cargo pods: everything a colony needs.' },
  { id: 'lunarind', name: 'Lunar Industry', icon: '⛏️', era: 3, cost: 140, req: ['habitats'], about: 'Regolith miners, lunar smelters, ice drills, hydroponics and hab domes.' },
  { id: 'reactor', name: 'Fission Reactor', icon: '☢️', era: 3, cost: 220, req: ['lunarind'], about: 'Big, steady power that does not care about the lunar night.' },
  { id: 'lunarlaunch', name: 'Lunar Launch', icon: '🌕', era: 4, cost: 180, req: ['lunarind', 'landers'], about: 'Launch rockets from a Moon colony: low gravity and no air, so only 1.87 km/s to lunar orbit. Lunar Fab makes electronics from regolith.' },
  { id: 'aerobrake', name: 'Aerobraking', icon: '🔥', era: 4, cost: 140, req: ['lunarlaunch'], about: 'Heat Shields: ships coming back from the Moon skim the air to slow into Earth orbit, almost for free.' },
  { id: 'stations', name: 'Space Stations', icon: '🛰️', era: 4, cost: 220, req: ['habitats', 'heavy'], about: 'Station Cores and Hab Rings: build a station in Earth or lunar orbit, with room for crew and docking for ships.' },
  { id: 'depots', name: 'Fuel Depots', icon: '⛽', era: 4, cost: 160, req: ['stations'], about: 'Depot Tanks for stations: store more fuel in orbit, and refuel any ship that docks.' },
  { id: 'interplanetary', name: 'Interplanetary Flight', icon: '🔴', era: 5, cost: 260, req: ['stations', 'aerobrake'], about: 'Transfers to Mars in its launch windows, aerocapture, and landing through the thin Martian air with a heat shield and parachutes.' },
  { id: 'methalox', name: 'Methalox', icon: '💨', era: 5, cost: 240, req: ['interplanetary', 'hydrolox'], about: 'Osprey engines and methane tanks. On Mars, a Sabatier Plant turns CO₂ and water into methane and oxygen.' },
  { id: 'marsind', name: 'Mars Industry', icon: '🏗️', era: 5, cost: 220, req: ['methalox', 'lunarind'], about: 'Launch rockets from Mars. Hab domes, miners, smelters, fabs and hydroponics all work there too.' },
  { id: 'nuclear', name: 'Nuclear Rockets', icon: '☢️', era: 6, cost: 300, req: ['marsind', 'reactor'], about: 'The Lantern: a reactor heats hydrogen and blasts it out the nozzle. Twice the efficiency of any chemical engine, but heavy and weak. Hydrogen tanks to feed it.' },
  { id: 'asteroids', name: 'Asteroid Mining', icon: '☄️', era: 6, cost: 320, req: ['nuclear'], about: 'Transfers to Ceres, the biggest world in the asteroid belt. Land there, found a colony, and mine its metal-rich rock with an Ore Mill.' },
  { id: 'outer', name: 'Outer Planets', icon: '🟠', era: 6, cost: 340, req: ['nuclear'], about: 'Transfers to Jupiter, and the RTG: a nuclear battery that powers probes where sunlight is too weak.' },
];
export const TECH: Record<TechId, TechDef> = Object.fromEntries(TECHS.map((t) => [t.id, t])) as Record<TechId, TechDef>;

// ---------- buildings ----------
export type BKind =
  | 'shelter' | 'bunkhouse' | 'greenhouse' | 'well' | 'salvage' | 'smelter' | 'handgen' | 'lab' | 'beacon'
  | 'landfill' | 'workshop' | 'derrick' | 'refinery' | 'wind' | 'assembly' | 'pad' | 'airsep' | 'tracking'
  | 'solar' | 'battery' | 'fuelgen' | 'chem' | 'electrolysis'
  | 'habitat' | 'habdome' | 'miner' | 'lsmelter' | 'icedrill' | 'hydroponics' | 'reactor' | 'fab' | 'sabatier' | 'oremill';

export type BodyId = 'earth' | 'moon' | 'mars' | 'ceres';
/** both: anywhere. space: anywhere but Earth. */
export type Where = BodyId | 'space' | 'both';
export const whereOk = (w: Where, body: BodyId) => w === 'both' || w === body || (w === 'space' && body !== 'earth');
export const whereText: Record<Where, string> = { earth: 'Only on Earth', moon: 'Only on the Moon', mars: 'Only on Mars', ceres: 'Only on Ceres', space: 'Only off Earth', both: '' };
export interface BDef {
  kind: BKind; name: string; icon: string; about: string; size: number; cost: Cost; build: number; where: Where;
  tech?: TechId; workers?: number; housing?: number;
  /** Power each worker makes (hand generator) or the building makes outright. */
  powerPerWorker?: number; power?: number;
  /** Power drawn while running. */
  draw?: number;
  /** Resource made / used per worker per hour. */
  makes?: Cost; uses?: Cost;
  solar?: boolean; wind?: boolean; battery?: number; unique?: boolean; research?: number;
  /** Inputs it leaves alone, so there is always some left to build with. */
  keep?: Cost;
}

export const BUILDINGS: Record<BKind, BDef> = {
  shelter: { kind: 'shelter', name: 'Shelter', icon: '⛺', about: 'Room for 4 survivors.', size: 1, cost: { scrap: 25 }, build: 6, where: 'earth', housing: 4 },
  bunkhouse: { kind: 'bunkhouse', name: 'Bunkhouse', icon: '🏚️', about: 'Room for 8 survivors.', size: 2, cost: { metal: 40, scrap: 20 }, build: 16, where: 'earth', tech: 'bunkhouse', housing: 8 },
  greenhouse: { kind: 'greenhouse', name: 'Greenhouse', icon: '🌱', about: 'Grows food. One worker feeds three.', size: 2, cost: { scrap: 30 }, build: 8, where: 'earth', workers: 3, makes: { food: 0.27 } },
  well: { kind: 'well', name: 'Water Pump', icon: '💧', about: 'Pumps water.', size: 1, cost: { scrap: 20, metal: 5 }, build: 6, where: 'earth', workers: 2, draw: 1, makes: { water: 1 } },
  salvage: { kind: 'salvage', name: 'Salvage Yard', icon: '🧰', about: 'Sends expeditions into the ruins and makes their gear.', size: 2, cost: { scrap: 30 }, build: 8, where: 'earth', unique: true },
  smelter: { kind: 'smelter', name: 'Smelter', icon: '🔥', about: 'Melts scrap into metal. Always leaves 25 scrap for building.', keep: { scrap: 25 }, size: 2, cost: { scrap: 40 }, build: 10, where: 'earth', workers: 3, draw: 3, uses: { scrap: 1.2 }, makes: { metal: 0.65 } },
  handgen: { kind: 'handgen', name: 'Hand Generator', icon: '🚲', about: 'Pedal power: 3 ⚡ per worker.', size: 1, cost: { scrap: 15 }, build: 4, where: 'earth', workers: 3, powerPerWorker: 3 },
  lab: { kind: 'lab', name: 'Lab', icon: '🔬', about: 'Research. On the Moon, low-gravity labs do 50% more.', size: 2, cost: { scrap: 30, metal: 10 }, build: 10, where: 'both', workers: 3, draw: 2, research: 0.5 },
  beacon: { kind: 'beacon', name: 'Radio Beacon', icon: '📡', about: 'Calls survivors in from the wastes: 10 🥕 each.', size: 1, cost: { scrap: 25, metal: 10 }, build: 8, where: 'earth', draw: 1, unique: true },
  landfill: { kind: 'landfill', name: 'Landfill Mine', icon: '⛏️', about: 'Digs through old landfill: a steady supply of scrap.', size: 2, cost: { scrap: 40, metal: 30 }, build: 14, where: 'earth', tech: 'workshop', workers: 3, draw: 3, makes: { scrap: 1.4 } },
  workshop: { kind: 'workshop', name: 'Workshop', icon: '💾', about: 'Strips scrap for electronics. Always leaves 25 scrap for building.', keep: { scrap: 25 }, size: 2, cost: { scrap: 30, metal: 20 }, build: 12, where: 'both', tech: 'workshop', workers: 2, draw: 3, uses: { scrap: 1 }, makes: { electronics: 0.15 } },
  derrick: { kind: 'derrick', name: 'Oil Derrick', icon: '🛢️', about: 'Pumps crude oil from old wells.', size: 1, cost: { metal: 30, scrap: 10 }, build: 12, where: 'earth', tech: 'oil', workers: 2, draw: 2, makes: { crude: 0.8 } },
  refinery: { kind: 'refinery', name: 'Refinery', icon: '⚗️', about: 'Crude oil into kerosene.', size: 2, cost: { metal: 40, scrap: 20 }, build: 14, where: 'earth', tech: 'oil', workers: 2, draw: 2, uses: { crude: 1 }, makes: { kerosene: 0.7 } },
  wind: { kind: 'wind', name: 'Wind Turbine', icon: '🌬️', about: 'About 5 ⚡, more when windy. Stops in storms.', size: 1, cost: { metal: 25, scrap: 10 }, build: 10, where: 'earth', tech: 'wind', power: 5, wind: true },
  assembly: { kind: 'assembly', name: 'Assembly Hall', icon: '🏭', about: 'Design and build rockets here.', size: 3, cost: { metal: 60, scrap: 40 }, build: 24, where: 'both', tech: 'rocketry', workers: 4, draw: 4, unique: true },
  pad: { kind: 'pad', name: 'Launch Pad', icon: '🚀', about: 'Launch rockets. Level 1 holds 15 t.', size: 3, cost: { metal: 50, scrap: 30 }, build: 20, where: 'both', tech: 'rocketry', unique: true },
  airsep: { kind: 'airsep', name: 'Air Separator', icon: '🧊', about: 'Chills air into liquid oxygen. Power hungry.', size: 1, cost: { metal: 35, electronics: 5 }, build: 12, where: 'earth', tech: 'rocketry', workers: 1, draw: 5, makes: { lox: 1.5 } },
  tracking: { kind: 'tracking', name: 'Tracking Station', icon: '📡', about: 'Needed to fly to orbit and beyond.', size: 2, cost: { metal: 40, electronics: 20 }, build: 16, where: 'earth', tech: 'guidance', draw: 3, unique: true },
  solar: { kind: 'solar', name: 'Solar Array', icon: '☀️', about: '8 ⚡ in full sun. Nothing at night; cut by cloud and dust.', size: 1, cost: { metal: 20, electronics: 8 }, build: 8, where: 'both', tech: 'solar', power: 8, solar: true },
  battery: { kind: 'battery', name: 'Battery Bank', icon: '🔋', about: 'Stores 200 ⚡h for the night.', size: 1, cost: { metal: 25, electronics: 10 }, build: 8, where: 'both', tech: 'solar', battery: 200 },
  fuelgen: { kind: 'fuelgen', name: 'Fuel Generator', icon: '🏭', about: '12 ⚡, burning kerosene.', size: 1, cost: { metal: 30, scrap: 10 }, build: 8, where: 'earth', tech: 'fuelgen', power: 12, uses: { kerosene: 0.12 } },
  chem: { kind: 'chem', name: 'Chem Works', icon: '🧨', about: 'Makes solid rocket fuel from crude oil.', size: 2, cost: { metal: 40, electronics: 5 }, build: 14, where: 'earth', tech: 'solids', workers: 2, draw: 3, uses: { crude: 0.6, metal: 0.1 }, makes: { solid: 0.6 } },
  electrolysis: { kind: 'electrolysis', name: 'Electrolysis Plant', icon: '⚗️', about: 'Splits water into LH2 and LOX. Very power hungry.', size: 2, cost: { metal: 60, electronics: 20 }, build: 18, where: 'both', tech: 'electrolysis', workers: 2, draw: 12, uses: { water: 2 }, makes: { lh2: 0.25, lox: 1.6 } },
  habitat: { kind: 'habitat', name: 'Habitat Module', icon: '🏠', about: 'Landed from Earth. Room for 4, with its own solar panels and a small battery. Life support uses power.', size: 2, cost: {}, build: 1, where: 'space', housing: 4, power: 5, solar: true, battery: 40 },
  habdome: { kind: 'habdome', name: 'Hab Dome', icon: '🏡', about: 'Room for 6, built from lunar metal.', size: 2, cost: { metal: 70, electronics: 10 }, build: 20, where: 'space', tech: 'lunarind', housing: 6 },
  miner: { kind: 'miner', name: 'Regolith Miner', icon: '⛏️', about: 'Scoops up regolith.', size: 1, cost: { metal: 20 }, build: 8, where: 'space', tech: 'lunarind', workers: 2, draw: 3, makes: { regolith: 1 } },
  lsmelter: { kind: 'lsmelter', name: 'Regolith Smelter', icon: '🔥', about: 'Regolith into metal, with oxygen as a bonus.', size: 2, cost: { metal: 30, electronics: 5 }, build: 12, where: 'space', tech: 'lunarind', workers: 2, draw: 6, uses: { regolith: 1 }, makes: { metal: 0.25, lox: 0.3 } },
  icedrill: { kind: 'icedrill', name: 'Ice Drill', icon: '🧊', about: 'Mines water ice. Only at the lunar poles, on Mars or on Ceres.', size: 1, cost: { metal: 25, electronics: 5 }, build: 10, where: 'space', tech: 'lunarind', workers: 2, draw: 4, makes: { water: 0.7 } },
  hydroponics: { kind: 'hydroponics', name: 'Hydroponics', icon: '🥬', about: 'Grows food from water and light.', size: 2, cost: { metal: 30, electronics: 5 }, build: 10, where: 'space', tech: 'lunarind', workers: 2, draw: 3, uses: { water: 0.05 }, makes: { food: 0.3 } },
  reactor: { kind: 'reactor', name: 'Fission Reactor', icon: '☢️', about: '40 ⚡, day and night.', size: 2, cost: { metal: 120, electronics: 40 }, build: 30, where: 'both', tech: 'reactor', power: 40 },
  sabatier: { kind: 'sabatier', name: 'Sabatier Plant', icon: '💨', about: 'Pulls CO₂ from the Martian air and reacts it with hydrogen split from water: methane and oxygen for rockets.', size: 2, cost: { metal: 70, electronics: 20 }, build: 20, where: 'mars', tech: 'methalox', workers: 2, draw: 12, uses: { water: 1.2 }, makes: { methane: 0.3, lox: 1.05 } },
  oremill: { kind: 'oremill', name: 'Ore Mill', icon: '⚙️', about: 'Crushes Ceres rock, rich in iron and nickel, straight into metal. Far faster than a smelter.', size: 2, cost: { metal: 50, electronics: 15 }, build: 16, where: 'ceres', tech: 'asteroids', workers: 3, draw: 6, uses: { regolith: 1 }, makes: { metal: 0.9, electronics: 0.04 } },
  fab: { kind: 'fab', name: 'Silicon Fab', icon: '💾', about: 'Grows silicon from regolith into electronics. Slow and power hungry.', size: 2, cost: { metal: 60, electronics: 10 }, build: 20, where: 'space', tech: 'lunarlaunch', workers: 2, draw: 8, uses: { regolith: 1.5 }, makes: { electronics: 0.12 } },
};
export const BUILD_ORDER: BKind[] = [
  'shelter', 'bunkhouse', 'habdome', 'greenhouse', 'hydroponics', 'well', 'icedrill', 'handgen', 'wind', 'solar', 'battery', 'fuelgen', 'reactor',
  'salvage', 'beacon', 'landfill', 'smelter', 'workshop', 'fab', 'lab', 'miner', 'lsmelter', 'derrick', 'refinery', 'chem', 'airsep', 'electrolysis', 'sabatier', 'oremill',
  'assembly', 'pad', 'tracking',
];
/** Launch pad limits by level (tonnes). */
export const PAD_MAX = [0, 15, 250, 1500];
export const PAD_UPGRADE: Cost[] = [{}, {}, { metal: 150, electronics: 20 }, { metal: 500, electronics: 80 }];

// ---------- expedition gear ----------
export type Gear = 'crowbar' | 'rope' | 'radsuit' | 'truck';
export const GEAR: Record<Gear, { name: string; icon: string; about: string; cost: Cost; tech?: TechId }> = {
  crowbar: { name: 'Crowbars', icon: '🔨', about: '+25% loot.', cost: { metal: 8 } },
  rope: { name: 'Rope & harness', icon: '➰', about: 'Much less chance of anyone getting trapped.', cost: { scrap: 10 } },
  radsuit: { name: 'Rad suits', icon: '🥼', about: 'Protects against toxic leaks. A must for danger 3+.', cost: { metal: 10, electronics: 4 }, tech: 'workshop' },
  truck: { name: 'Truck', icon: '🚙', about: 'Halves travel time and carries 50% more. Burns 3 ⛽ a trip.', cost: { metal: 60, electronics: 10, oldparts: 1 }, tech: 'oil' },
};

// ---------- ruins ----------
export interface ZoneDef { id: string; name: string; icon: string; hours: number; danger: number; loot: Cost; rescue: number; blueprint: number; hidden?: boolean; about: string }
export const ZONES: Record<string, ZoneDef> = {
  suburbs: { id: 'suburbs', name: 'Suburbs', icon: '🏘️', hours: 6, danger: 1, loot: { scrap: 30, food: 8, electronics: 2, kerosene: 0.5 }, rescue: 0.18, blueprint: 0, about: 'Picked over, but safe.' },
  industrial: { id: 'industrial', name: 'Industrial Park', icon: '🏭', hours: 12, danger: 2, loot: { scrap: 50, metal: 14, crude: 14, kerosene: 4, oldparts: 0.5 }, rescue: 0.1, blueprint: 0.03, about: 'Metal, drums of oil and old fuel, and the odd old part.' },
  citycore: { id: 'citycore', name: 'City Core', icon: '🏙️', hours: 18, danger: 3, loot: { electronics: 18, scrap: 40, oldparts: 1 }, rescue: 0.12, blueprint: 0.08, about: 'Rich in electronics. Toxic leaks: bring rad suits.' },
  spaceport: { id: 'spaceport', name: 'Old Spaceport', icon: '🛰️', hours: 30, danger: 4, loot: { oldparts: 5, electronics: 20, metal: 25 }, rescue: 0.05, blueprint: 0.3, hidden: true, about: 'Where the old rockets flew from. Dangerous, and full of parts.' },
  drownedport: { id: 'drownedport', name: 'Drowned Port', icon: '⚓', hours: 10, danger: 2, loot: { scrap: 45, metal: 20, crude: 10 }, rescue: 0.1, blueprint: 0.02, about: 'Rusting ships in the shallows.' },
  solarfarm: { id: 'solarfarm', name: 'Dead Solar Farm', icon: '🔆', hours: 10, danger: 2, loot: { electronics: 14, metal: 12, scrap: 25 }, rescue: 0.06, blueprint: 0.03, about: 'Acres of cracked panels and wiring.' },
  icestation: { id: 'icestation', name: 'Research Station', icon: '🧪', hours: 14, danger: 3, loot: { electronics: 16, metal: 10, food: 10 }, rescue: 0.12, blueprint: 0.2, about: 'An old science base. Notes worth reading.' },
};

// ---------- weather ----------
export type Weather = 'clear' | 'cloudy' | 'windy' | 'storm' | 'acid';
export const WEATHER: Record<Weather, { name: string; icon: string; solar: number; wind: number; launchRisk: number; about: string }> = {
  clear: { name: 'Clear', icon: '☀️', solar: 1, wind: 0.8, launchRisk: 0, about: 'Good launch weather.' },
  cloudy: { name: 'Cloudy', icon: '☁️', solar: 0.45, wind: 1, launchRisk: 0, about: 'Less solar power.' },
  windy: { name: 'High winds', icon: '🌬️', solar: 0.9, wind: 1.8, launchRisk: 0.1, about: 'Wind turbines love it. Risky for launches.' },
  storm: { name: 'Dust storm', icon: '🌪️', solar: 0.1, wind: 0, launchRisk: 0.4, about: 'Solar cut, turbines stopped, expeditions turn back. Do not launch!' },
  acid: { name: 'Acid rain', icon: '🌧️', solar: 0.4, wind: 1, launchRisk: 0.12, about: 'Greenhouses suffer. Launches risky.' },
};

// ---------- sites ----------
export type SiteType = 'home' | 'equator' | 'polar' | 'desert' | 'mare' | 'pole' | 'mars' | 'ceres';
export interface SiteDef {
  type: SiteType; name: string; icon: string; body: BodyId; lat: number; width: number;
  weather: Partial<Record<Weather, number>>; zones: string[];
  food: number; water: number; solar: number; powerUse: number; about: string; perks: string;
}
export const SITES: Record<SiteType, SiteDef> = {
  home: { type: 'home', name: 'Haven', icon: '🏕️', body: 'earth', lat: 40, width: 30, weather: { clear: 40, cloudy: 30, windy: 15, storm: 8, acid: 7 }, zones: ['suburbs', 'industrial', 'citycore', 'spaceport'], food: 1, water: 1, solar: 1, powerUse: 1, about: 'Your first camp, on the edge of a dead city.', perks: 'Good salvage. No launch bonus.' },
  equator: { type: 'equator', name: 'Cape Meridian', icon: '🌴', body: 'earth', lat: 3, width: 26, weather: { clear: 35, cloudy: 25, windy: 10, storm: 22, acid: 8 }, zones: ['drownedport'], food: 1.2, water: 1, solar: 1.1, powerUse: 1, about: 'A coast on the equator.', perks: 'Earth spins fastest here: +110 m/s over Haven at launch. Stormy.' },
  polar: { type: 'polar', name: 'Frostgate', icon: '🧊', body: 'earth', lat: 68, width: 22, weather: { clear: 35, cloudy: 30, windy: 25, storm: 5, acid: 5 }, zones: ['icestation'], food: 0.6, water: 1.3, solar: 0.6, powerUse: 1.25, about: 'An old research base in the far north.', perks: 'Cold: less food, more power. Old station full of research.' },
  desert: { type: 'desert', name: 'Dry Lake', icon: '🏜️', body: 'earth', lat: 28, width: 26, weather: { clear: 70, cloudy: 5, windy: 10, storm: 15 }, zones: ['solarfarm'], food: 0.8, water: 0.3, solar: 1.35, powerUse: 1, about: 'A flat dry lakebed under clear skies.', perks: 'Clear skies: few weather holds, strong sun. Little water.' },
  mare: { type: 'mare', name: 'Tranquil Base', icon: '🌕', body: 'moon', lat: 1, width: 24, weather: {}, zones: [], food: 1, water: 0, solar: 1, powerUse: 1, about: 'A flat, safe lunar sea.', perks: 'Easy landings. Rich regolith. Two-week nights.' },
  pole: { type: 'pole', name: 'Shackleton Rim', icon: '❄️', body: 'moon', lat: 89, width: 20, weather: {}, zones: [], food: 1, water: 1, solar: 1, powerUse: 1, about: 'A crater rim at the south pole.', perks: 'Water ice! Near-constant sunlight. Harder landing.' },
  ceres: { type: 'ceres', name: 'Occator Camp', icon: '☄️', body: 'ceres', lat: 20, width: 24, weather: {}, zones: [], food: 1, water: 1, solar: 0.13, powerUse: 1, about: 'Beside the bright salt flats of a crater on Ceres, out in the asteroid belt.', perks: 'Ice and metal-rich rock everywhere. Gravity 3% of Earth: rockets climb to orbit for 0.38 km/s. Sunlight is weak: bring a reactor.' },
  mars: { type: 'mars', name: 'Arcadia Base', icon: '🔴', body: 'mars', lat: 46, width: 26, weather: { clear: 78, storm: 22 }, zones: [], food: 1, water: 1, solar: 0.45, powerUse: 1, about: 'An icy plain on Mars.', perks: 'Ice under the dust and CO₂ in the air: make methane fuel. Weak sunlight and dust storms. Days of 24.6 hours.' },
};

// ---------- rocket parts ----------
export type PartKind = 'core' | 'capsule' | 'sat' | 'science' | 'tank' | 'engine' | 'srb' | 'decoupler' | 'fairing' | 'chute' | 'escape' | 'legs' | 'cargo' | 'habitat' | 'station' | 'stationmod' | 'heatshield' | 'power';
export type PartId =
  | 'sounding' | 'probe' | 'capsule' | 'science' | 'sat_weather' | 'sat_comms' | 'sat_survey' | 'cargo' | 'habitat'
  | 'kero_xs' | 'kero_s' | 'kero_m' | 'kero_l' | 'hl_m' | 'hl_l' | 'hl_xl'
  | 'old_sparrow' | 'sparrow' | 'swift' | 'kestrel' | 'old_kestrel' | 'titan' | 'heron' | 'condor' | 'wren'
  | 'srb_s' | 'srb_l' | 'decoupler' | 'fairing' | 'chute' | 'escape' | 'legs'
  | 'station_core' | 'hab_ring' | 'depot_tank' | 'heatshield'
  | 'ml_m' | 'ml_l' | 'osprey' | 'osprey_vac'
  | 'lh2_m' | 'lh2_l' | 'lantern' | 'rtg';
export interface PartDef {
  id: PartId; name: string; icon: string; kind: PartKind; about: string;
  /** Dry mass, tonnes. */ mass: number;
  /** Full mass, tonnes (tanks and boosters). */ wet?: number;
  fuel?: 'kero' | 'hydrolox' | 'methalox' | 'lh2' | 'solid';
  /** Vacuum thrust, kN. */ thrust?: number; ispSL?: number; ispVac?: number; rel?: number;
  seats?: number; guided?: boolean; aero?: boolean; cap?: number; diam: number; color: string;
  /** Station modules: crew room and depot fuel capacity (t). */ room?: number; depot?: number;
  cost: Cost; tech?: TechId; multi?: boolean; salvaged?: boolean;
}
export const PARTS: Record<PartId, PartDef> = {
  sounding: { id: 'sounding', name: 'Sounding Nose', icon: '🔺', kind: 'core', about: 'A simple nose cone with instruments. Flies straight up: no steering.', mass: 0.05, diam: 0.6, color: '#d8dde6', aero: true, cost: { electronics: 2, scrap: 4 }, tech: 'rocketry' },
  probe: { id: 'probe', name: 'Probe Core', icon: '🧠', kind: 'core', about: 'Guidance computer: steers to orbit and flies missions.', mass: 0.3, diam: 1.2, color: '#c9d2e0', guided: true, aero: true, cost: { electronics: 15, metal: 5 }, tech: 'guidance' },
  capsule: { id: 'capsule', name: 'Crew Capsule', icon: '👩‍🚀', kind: 'capsule', about: 'Three seats, a heat shield and a parachute built in. Guided.', mass: 3.5, diam: 3, color: '#e8ecf2', seats: 3, guided: true, aero: true, cost: { metal: 60, electronics: 30 }, tech: 'crew' },
  science: { id: 'science', name: 'Science Package', icon: '🧪', kind: 'science', about: 'Instruments: research for every 10 km above 50 km, and more from orbit.', mass: 0.2, diam: 0.6, color: '#f3c969', aero: true, cost: { electronics: 4, metal: 2 }, tech: 'rocketry' },
  sat_weather: { id: 'sat_weather', name: 'Weather Satellite', icon: '🌦️', kind: 'sat', about: 'Forecasts the weather at every Earth site. Needs a fairing.', mass: 0.8, diam: 1.6, color: '#7ec8ff', cost: { metal: 15, electronics: 25 }, tech: 'satellites' },
  sat_comms: { id: 'sat_comms', name: 'Comms Satellite', icon: '📶', kind: 'sat', about: 'Links Moon colonies home: without one they work at 60%. Needs a fairing.', mass: 1, diam: 1.6, color: '#9fe3a6', cost: { metal: 20, electronics: 35 }, tech: 'satellites' },
  sat_survey: { id: 'sat_survey', name: 'Survey Satellite', icon: '🔭', kind: 'sat', about: 'Maps the ruins from above: reveals the Old Spaceport and makes expeditions 20% richer. Needs a fairing.', mass: 0.9, diam: 1.6, color: '#ffb36b', cost: { metal: 15, electronics: 30 }, tech: 'satellites' },
  cargo: { id: 'cargo', name: 'Cargo Pod', icon: '📦', kind: 'cargo', about: 'Carries up to 10 t of supplies to a Moon colony (500 food, or 200 metal). Needs a fairing.', mass: 1.5, diam: 2.5, color: '#b9a37d', cap: 10, cost: { metal: 30 }, tech: 'habitats' },
  habitat: { id: 'habitat', name: 'Habitat Module', icon: '🏠', kind: 'habitat', about: 'Lands and becomes a home for 4 on the Moon, stocked with food, water and enough metal to start mining, with its own solar panels. Needs a fairing.', mass: 6, diam: 3.5, color: '#e6e1d3', cost: { metal: 120, electronics: 40 }, tech: 'habitats' },
  kero_xs: { id: 'kero_xs', name: 'Tiny Kerosene Tank', icon: '🛢️', kind: 'tank', about: '1 t of kerosene and LOX.', mass: 0.12, wet: 1, fuel: 'kero', diam: 0.6, color: '#e9e4d8', multi: true, cost: { metal: 3, scrap: 3 }, tech: 'rocketry' },
  kero_s: { id: 'kero_s', name: 'Small Kerosene Tank', icon: '🛢️', kind: 'tank', about: '2 t of kerosene and LOX.', mass: 0.18, wet: 2, fuel: 'kero', diam: 1.2, color: '#e9e4d8', multi: true, cost: { metal: 6, scrap: 4 }, tech: 'rocketry' },
  kero_m: { id: 'kero_m', name: 'Kerosene Tank', icon: '🛢️', kind: 'tank', about: '8 t of kerosene and LOX.', mass: 0.6, wet: 8, fuel: 'kero', diam: 2, color: '#ece7da', multi: true, cost: { metal: 18 }, tech: 'kerolox' },
  kero_l: { id: 'kero_l', name: 'Big Kerosene Tank', icon: '🛢️', kind: 'tank', about: '32 t of kerosene and LOX.', mass: 2, wet: 32, fuel: 'kero', diam: 3, color: '#f0ebde', multi: true, cost: { metal: 32 }, tech: 'kerolox' },
  hl_m: { id: 'hl_m', name: 'Hydrolox Tank', icon: '🧪', kind: 'tank', about: '6 t of hydrogen and LOX. Hydrogen is bulky: heavier tanks.', mass: 0.65, wet: 6, fuel: 'hydrolox', diam: 2.5, color: '#f2a95b', multi: true, cost: { metal: 30, electronics: 2 }, tech: 'electrolysis' },
  hl_l: { id: 'hl_l', name: 'Big Hydrolox Tank', icon: '🧪', kind: 'tank', about: '24 t of hydrogen and LOX.', mass: 2.2, wet: 24, fuel: 'hydrolox', diam: 3.5, color: '#f2a95b', multi: true, cost: { metal: 45, electronics: 4 }, tech: 'electrolysis' },
  hl_xl: { id: 'hl_xl', name: 'Huge Hydrolox Tank', icon: '🧪', kind: 'tank', about: '100 t of hydrogen and LOX.', mass: 7.5, wet: 100, fuel: 'hydrolox', diam: 5, color: '#f2a95b', multi: true, cost: { metal: 120, electronics: 10 }, tech: 'heavy' },
  old_sparrow: { id: 'old_sparrow', name: 'Old Sparrow (salvaged)', icon: '🔧', kind: 'engine', about: 'A worn pre-collapse engine. Cheap, but fails 1 time in 6.', mass: 0.15, fuel: 'kero', thrust: 22, ispSL: 230, ispVac: 265, rel: 0.83, diam: 0.6, color: '#8a7a66', multi: true, salvaged: true, cost: { oldparts: 1, scrap: 6 }, tech: 'rocketry' },
  sparrow: { id: 'sparrow', name: 'Sparrow', icon: '🔥', kind: 'engine', about: 'A small, reliable kerosene engine.', mass: 0.15, fuel: 'kero', thrust: 26, ispSL: 240, ispVac: 275, rel: 0.97, diam: 0.6, color: '#9aa3b2', multi: true, cost: { metal: 8, electronics: 3 }, tech: 'rocketry' },
  swift: { id: 'swift', name: 'Swift (vacuum)', icon: '🔥', kind: 'engine', about: 'Upper-stage engine. Big nozzle: weak in air, great in space.', mass: 0.6, fuel: 'kero', thrust: 120, ispSL: 150, ispVac: 340, rel: 0.96, diam: 1.6, color: '#a7b0c0', multi: true, cost: { metal: 25, electronics: 10 }, tech: 'kerolox' },
  kestrel: { id: 'kestrel', name: 'Kestrel', icon: '🔥', kind: 'engine', about: 'The workhorse first-stage engine.', mass: 1.5, fuel: 'kero', thrust: 900, ispSL: 285, ispVac: 315, rel: 0.97, diam: 2, color: '#8f98a8', multi: true, cost: { metal: 35, electronics: 10 }, tech: 'kerolox' },
  old_kestrel: { id: 'old_kestrel', name: 'Old Kestrel (salvaged)', icon: '🔧', kind: 'engine', about: 'Rebuilt from old-world parts. Cheap, fails 1 time in 5.', mass: 1.6, fuel: 'kero', thrust: 860, ispSL: 280, ispVac: 308, rel: 0.8, diam: 2, color: '#7d6d5c', multi: true, salvaged: true, cost: { oldparts: 3, metal: 15 }, tech: 'kerolox' },
  titan: { id: 'titan', name: 'Titan', icon: '🔥', kind: 'engine', about: 'Enormous kerosene engine for heavy lift.', mass: 8, fuel: 'kero', thrust: 7000, ispSL: 290, ispVac: 320, rel: 0.96, diam: 4.5, color: '#7f8899', multi: true, cost: { metal: 120, electronics: 25 }, tech: 'heavy' },
  heron: { id: 'heron', name: 'Heron (vacuum)', icon: '💠', kind: 'engine', about: 'Hydrolox vacuum engine: the best upper stage there is.', mass: 1.3, fuel: 'hydrolox', thrust: 160, ispSL: 200, ispVac: 455, rel: 0.96, diam: 2, color: '#b8c4d8', multi: true, cost: { metal: 40, electronics: 20 }, tech: 'hydrolox' },
  condor: { id: 'condor', name: 'Condor', icon: '💠', kind: 'engine', about: 'Powerful hydrolox booster engine.', mass: 4, fuel: 'hydrolox', thrust: 2200, ispSL: 365, ispVac: 430, rel: 0.95, diam: 3.5, color: '#a9b6cc', multi: true, cost: { metal: 80, electronics: 30 }, tech: 'heavy' },
  wren: { id: 'wren', name: 'Wren (lander)', icon: '💠', kind: 'engine', about: 'Small throttleable hydrolox engine for landers.', mass: 0.4, fuel: 'hydrolox', thrust: 60, ispSL: 250, ispVac: 430, rel: 0.98, diam: 1.2, color: '#c3cbd9', multi: true, cost: { metal: 25, electronics: 12 }, tech: 'landers' },
  ml_m: { id: 'ml_m', name: 'Methalox Tank', icon: '🟤', kind: 'tank', about: '10 t of methane and LOX. Denser than hydrogen: lighter tanks.', mass: 0.75, wet: 10, fuel: 'methalox', diam: 3, color: '#c9cfd8', multi: true, cost: { metal: 25 }, tech: 'methalox' },
  ml_l: { id: 'ml_l', name: 'Big Methalox Tank', icon: '🟤', kind: 'tank', about: '40 t of methane and LOX.', mass: 2.6, wet: 40, fuel: 'methalox', diam: 4.5, color: '#c9cfd8', multi: true, cost: { metal: 70 }, tech: 'methalox' },
  osprey: { id: 'osprey', name: 'Osprey', icon: '🔥', kind: 'engine', about: 'A strong, reliable methalox engine. Good in air and in space.', mass: 1.6, fuel: 'methalox', thrust: 1100, ispSL: 330, ispVac: 355, rel: 0.98, diam: 1.6, color: '#b6bcc6', multi: true, cost: { metal: 45, electronics: 15 }, tech: 'methalox' },
  osprey_vac: { id: 'osprey_vac', name: 'Osprey Vacuum', icon: '🔥', kind: 'engine', about: 'Methalox with a big nozzle: for space and the thin Martian air.', mass: 1.9, fuel: 'methalox', thrust: 1200, ispSL: 200, ispVac: 378, rel: 0.98, diam: 2.4, color: '#c3c9d3', multi: true, cost: { metal: 55, electronics: 20 }, tech: 'methalox' },
  lh2_m: { id: 'lh2_m', name: 'Hydrogen Tank', icon: '❄️', kind: 'tank', about: '6 t of liquid hydrogen, for nuclear engines. Very bulky: big, heavy tanks.', mass: 1.1, wet: 6, fuel: 'lh2', diam: 3.5, color: '#e9f1f8', multi: true, cost: { metal: 35, electronics: 4 }, tech: 'nuclear' },
  lh2_l: { id: 'lh2_l', name: 'Big Hydrogen Tank', icon: '❄️', kind: 'tank', about: '24 t of liquid hydrogen.', mass: 3.6, wet: 24, fuel: 'lh2', diam: 5, color: '#e9f1f8', multi: true, cost: { metal: 90, electronics: 8 }, tech: 'nuclear' },
  lantern: { id: 'lantern', name: 'Lantern (nuclear)', icon: '☢️', kind: 'engine', about: 'Nuclear thermal engine. Isp 900 s: twice any chemical engine, but heavy and weak. Burns pure hydrogen. Not allowed to fire in Earth\'s air.', mass: 5, fuel: 'lh2', thrust: 250, ispSL: 320, ispVac: 900, rel: 0.97, diam: 2.4, color: '#9fb0a2', multi: true, cost: { metal: 120, electronics: 50 }, tech: 'nuclear' },
  rtg: { id: 'rtg', name: 'RTG', icon: '🔋', kind: 'power', about: 'A nuclear battery: decades of power with no sunlight. Probes need one to work out at Jupiter.', mass: 0.1, diam: 0.6, color: '#7d858f', cost: { metal: 10, electronics: 20 }, tech: 'outer' },
  srb_s: { id: 'srb_s', name: 'Strap-on Booster', icon: '🧨', kind: 'srb', about: 'Solid booster, mounted in pairs. Full power until empty, then drops away. Cannot be throttled.', mass: 1.2, wet: 8, fuel: 'solid', thrust: 520, ispSL: 225, ispVac: 250, rel: 0.99, diam: 1.2, color: '#e7e2d6', multi: true, cost: { metal: 15, solid: 7 }, tech: 'solids' },
  srb_l: { id: 'srb_l', name: 'Big Booster', icon: '🧨', kind: 'srb', about: 'Heavy solid booster, mounted in pairs.', mass: 5, wet: 45, fuel: 'solid', thrust: 3100, ispSL: 235, ispVac: 262, rel: 0.99, diam: 2.5, color: '#e7e2d6', multi: true, cost: { metal: 40, solid: 40 }, tech: 'heavy' },
  decoupler: { id: 'decoupler', name: 'Decoupler', icon: '✂️', kind: 'decoupler', about: 'Splits the rocket into stages. Everything below drops off when its fuel runs out.', mass: 0.08, diam: 1.2, color: '#5d6675', cost: { metal: 3 }, tech: 'rocketry' },
  fairing: { id: 'fairing', name: 'Fairing', icon: '🛡️', kind: 'fairing', about: 'A shell that protects everything above it from the air. Satellites, cargo and habitats need one.', mass: 0.25, diam: 2, color: '#f5f5f5', cost: { metal: 6 }, tech: 'guidance' },
  chute: { id: 'chute', name: 'Parachute', icon: '🪂', kind: 'chute', about: 'Brings a capsule (or a sounding nose) home safely.', mass: 0.1, diam: 0.6, color: '#ff8a65', cost: { scrap: 4, metal: 1 }, tech: 'rocketry' },
  escape: { id: 'escape', name: 'Escape Tower', icon: '🗼', kind: 'escape', about: 'Pulls the crew to safety if anything goes wrong on the way up.', mass: 0.8, diam: 0.8, color: '#e95e4a', cost: { metal: 10, solid: 2 }, tech: 'solids' },
  legs: { id: 'legs', name: 'Landing Legs', icon: '🦵', kind: 'legs', about: 'Needed to land on the Moon.', mass: 0.3, diam: 2, color: '#9aa3b2', cost: { metal: 10 }, tech: 'landers' },
  heatshield: { id: 'heatshield', name: 'Heat Shield', icon: '🔥', kind: 'heatshield', about: 'Aerobrake into Earth orbit on the way back from the Moon: 0.1 km/s instead of 3.15. Capsules have one built in.', mass: 1.2, diam: 3.5, color: '#5b4636', cost: { metal: 25, solid: 2 }, tech: 'aerobrake' },
  station_core: { id: 'station_core', name: 'Station Core', icon: '🛰️', kind: 'station', about: 'Becomes a space station once in orbit: docking for ships, room for 4, and a 40 t fuel depot. Guided. Needs a fairing.', mass: 14, diam: 4, color: '#dfe5ee', guided: true, room: 4, depot: 40, cost: { metal: 220, electronics: 80 }, tech: 'stations' },
  hab_ring: { id: 'hab_ring', name: 'Hab Ring', icon: '⭕', kind: 'stationmod', about: 'A station module: room for 6 more crew, who do research in orbit. Needs a fairing.', mass: 9, diam: 4, color: '#e8e2d2', room: 6, cost: { metal: 150, electronics: 40 }, tech: 'stations' },
  depot_tank: { id: 'depot_tank', name: 'Depot Tank', icon: '⛽', kind: 'stationmod', about: 'A station module: stores 150 t of fuel in orbit. Needs a fairing.', mass: 7, diam: 4, color: '#f0c27a', depot: 150, cost: { metal: 140, electronics: 15 }, tech: 'depots' },
};
export const PART_ORDER: PartId[] = [
  'sounding', 'probe', 'capsule', 'science', 'rtg', 'sat_weather', 'sat_comms', 'sat_survey', 'cargo', 'habitat',
  'station_core', 'hab_ring', 'depot_tank',
  'fairing', 'chute', 'escape', 'legs', 'heatshield', 'decoupler',
  'kero_xs', 'kero_s', 'kero_m', 'kero_l', 'hl_m', 'hl_l', 'hl_xl', 'ml_m', 'ml_l', 'lh2_m', 'lh2_l',
  'old_sparrow', 'sparrow', 'swift', 'old_kestrel', 'kestrel', 'titan', 'heron', 'wren', 'condor', 'osprey', 'osprey_vac', 'lantern', 'srb_s', 'srb_l',
];

/** Fuel split for a tonne of propellant. */
export const PROP_SPLIT: Record<'kero' | 'hydrolox' | 'methalox' | 'lh2', Cost> = {
  lh2: { lh2: 1 },
  methalox: { methane: 0.22, lox: 0.78 },
  kero: { kerosene: 0.28, lox: 0.72 },
  hydrolox: { lh2: 0.15, lox: 0.85 },
};

// ---------- milestones / objectives ----------
export interface Goal { id: string; text: string; hint: string; reward: number }
export const GOALS: Goal[] = [
  { id: 'smelt', text: 'Make metal in a Smelter', hint: 'Build a Smelter, then add workers with + in its panel.', reward: 5 },
  { id: 'expedition', text: 'Send a salvage expedition', hint: 'Tap the Salvage Yard to send a team into the ruins for scrap and more.', reward: 5 },
  { id: 'recruit', text: 'Recruit a survivor', hint: 'Build a Radio Beacon (and a spare Shelter) to call more people in.', reward: 5 },
  { id: 'rocketry', text: 'Research Rocketry', hint: 'Open 🔬 Research. A Lab with workers makes research points.', reward: 0 },
  { id: 'pad', text: 'Build an Assembly Hall and a Launch Pad', hint: 'Both appear in the build menu once Rocketry is researched.', reward: 10 },
  { id: 'space', text: 'Reach space (100 km)', hint: 'Build the Firefly in the Assembly Hall. Fuel: kerosene (old drums in the Industrial Park) and liquid oxygen (an Air Separator).', reward: 25 },
  { id: 'orbit', text: 'Put a satellite in orbit', hint: 'Orbit needs about 9.4 km/s of Δv, so use two stages. Needs Guidance, a Tracking Station and a fairing.', reward: 40 },
  { id: 'crew', text: 'Fly a crew to orbit and bring them home', hint: 'A Crew Capsule with a Parachute. Add an Escape Tower to be safe.', reward: 50 },
  { id: 'moonprobe', text: 'Land a probe on the Moon', hint: 'From orbit, 3.15 km/s to reach the Moon, 0.85 km/s to stop, and 1.73 km/s to land. Landing Legs, and TWR above 1 in lunar gravity.', reward: 60 },
  { id: 'colony', text: 'Found a Moon colony', hint: 'Land a Habitat Module with a crew (see the Ark example). Send more supplies on a cargo lander (the Mule).', reward: 80 },
  { id: 'grow', text: 'Grow the colony to 8 people', hint: 'More crew flights, and Hab Domes from Lunar Industry.', reward: 100 },
  { id: 'station', text: 'Build a space station', hint: 'Research Space Stations. Launch a Station Core (inside a fairing) to orbit, then deploy it from the 🌍 Space map. See the Outpost example.', reward: 80 },
  { id: 'moonlaunch', text: 'Launch a rocket from the Moon', hint: 'Research Lunar Launch. Build an Assembly Hall and a Launch Pad at a colony. Hydrolox fuel comes from ice at Shackleton Rim (Ice Drill + Electrolysis).', reward: 80 },
  { id: 'lunarfuel', text: 'Deliver 30 t of Moon-made fuel to a station', hint: 'Fly a tanker (see the Ferry example) from the Moon to a station, and offload its fuel into the depot.', reward: 120 },
  { id: 'refuel', text: 'Refuel a ship at a station', hint: 'Bring a ship to a station in the same orbit and press Refuel.', reward: 60 },
  { id: 'marsorbit', text: 'Put a ship in orbit around Mars', hint: 'Research Interplanetary Flight. Wait for a launch window (🌍 Space map, Solar system view), then 3.6 km/s from Earth orbit. A Heat Shield aerocaptures for almost nothing. Refuelling at a station first helps.', reward: 120 },
  { id: 'marslanding', text: 'Land on Mars', hint: 'From Mars orbit: a Heat Shield, a Parachute and Landing Legs, plus 0.65 km/s and Mars TWR 1.2 for the last part. See the Ares example.', reward: 120 },
  { id: 'marscolony', text: 'Found a colony on Mars', hint: 'Land a Habitat Module with a crew. Ice Drills and a Sabatier Plant make water, methane and oxygen.', reward: 150 },
  { id: 'marslaunch', text: 'Launch a rocket from Mars', hint: 'Research Mars Industry. An Assembly Hall and a Launch Pad on Mars, and methalox from the Sabatier Plant: 4.1 km/s to Mars orbit.', reward: 150 },
  { id: 'marsreturn', text: 'Bring someone home from Mars', hint: 'From Mars orbit, in a return window: 2.1 km/s towards Earth. A capsule aerobrakes into Earth orbit, then splashes down.', reward: 200 },
  { id: 'ceresorbit', text: 'Put a ship in orbit around Ceres', hint: 'Research Asteroid Mining. In a Ceres window: 4.4 km/s from Earth orbit, then 3.7 km/s to stop, with no air to help. That is a job for the Lantern nuclear engine (see the Prospector example).', reward: 200 },
  { id: 'cerescolony', text: 'Found a colony on Ceres', hint: 'Land a Habitat Module with a crew: only 0.38 km/s in the weak gravity. Ore Mills make metal fast; bring a reactor, as sunlight is weak.', reward: 220 },
  { id: 'jupiter', text: 'Put a probe in orbit around Jupiter', hint: 'Research Outer Planets. A probe with an RTG, 6.3 km/s from Earth orbit in a Jupiter window and 1.6 km/s to stop: nearly three years out. See the Lodestar example.', reward: 250 },
];
