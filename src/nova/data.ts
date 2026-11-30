// Nova Frontier: every ship, station and upgrade.
// Inside the code the ids are short and stay the same; everything the player sees is here.
export const TILE = 32;
export const DT = 1 / 30;
export const MAX_SUPPLY = 80;

/** 'food' is crystal (from crystal clusters), 'wood' is alloy (from ore asteroids). */
export type Res = 'food' | 'wood';
export const RES_NAME: Record<Res, string> = { food: 'crystal', wood: 'alloy' };
export const RES_ICON: Record<Res, string> = { food: '💎', wood: '🔩' };
export interface Cost { food: number; wood: number }
export type Tag = 'worker' | 'infantry' | 'ranged' | 'mounted' | 'siege' | 'hero' | 'beast' | 'capital' | 'building';
export type UnitKind = 'worker' | 'scout' | 'spear' | 'sling' | 'hare' | 'tender' | 'ram' | 'bomber' | 'carrier' | 'fighter' | 'fox' | 'rat' | 'boar';
export type BKind = 'hall' | 'house' | 'store' | 'den' | 'tower' | 'shop' | 'dock' | 'camp';
export type TechId = 'claws' | 'acorns' | 'hides' | 'thrusters' | 'baskets' | 'fort' | 'nanites' | 'lance' | 'afterburn' | 'hangar' | 'cluster';

export interface UnitDef {
  name: string;
  text: string;
  cost: Cost;
  supply: number;
  hp: number;
  atk: number;
  /** Reach: the gap between the two hulls, in pixels. */
  range: number;
  rate: number;
  armor: number;
  speed: number;
  /** In tiles. */
  sight: number;
  time: number;
  r: number;
  tags: Tag[];
  bonus: Partial<Record<Tag, number>>;
  /** Fires missiles that fly (the rest hit at once with a beam). */
  shot?: boolean;
  /** Missiles that blow up and hurt everything this close to where they land. */
  splash?: number;
  /** Repairs this much hull a second on the most damaged friend nearby. */
  heal?: number;
  /** Has no guns of its own. */
  unarmed?: boolean;
  /** A station that must be up before it can be built. */
  needs?: BKind;
  key: string;
}

export const UNITS: Record<UnitKind, UnitDef> = {
  worker: {
    name: 'Mining Drone', key: 'Q',
    text: 'Mines crystal and alloy, and builds stations. Tap or right-click a crystal cluster or ore asteroid to mine it, or a half-built station to help.',
    cost: { food: 50, wood: 0 }, supply: 1, hp: 45, atk: 3, range: 16, rate: 1.2, armor: 0, speed: 72, sight: 6, time: 12, r: 9,
    tags: ['worker'], bonus: {},
  },
  scout: {
    name: 'Scout', key: 'W',
    text: 'Very fast, sees far, and has no guns. Send it to Explore and it charts the map by itself.',
    cost: { food: 40, wood: 20 }, supply: 1, hp: 60, atk: 0, range: 0, rate: 1, armor: 0, speed: 150, sight: 13, time: 10, r: 9,
    tags: ['mounted'], bonus: {}, unarmed: true,
  },
  spear: {
    name: 'Lancer', key: 'Q',
    text: 'A tough, heavily armoured ship with a short plasma lance. Strong against Interceptors and fighters.',
    cost: { food: 60, wood: 20 }, supply: 1, hp: 120, atk: 8, range: 34, rate: 1.0, armor: 2, speed: 62, sight: 7, time: 16, r: 11,
    tags: ['infantry'], bonus: { mounted: 2.5, beast: 1.3 },
  },
  sling: {
    name: 'Striker', key: 'W',
    text: 'Fires missiles from long range. Strong against Lancers and Carriers. Keep it behind your front line.',
    cost: { food: 45, wood: 40 }, supply: 1, hp: 70, atk: 8, range: 150, rate: 1.2, armor: 0, speed: 66, sight: 9, time: 16, r: 10,
    tags: ['ranged'], bonus: { infantry: 2.2, capital: 1.6 }, shot: true,
  },
  hare: {
    name: 'Interceptor', key: 'E',
    text: 'Fast and hard-hitting. Strong against Strikers and Bombers, and great for raiding mining drones.',
    cost: { food: 80, wood: 30 }, supply: 2, hp: 115, atk: 11, range: 24, rate: 0.9, armor: 1, speed: 118, sight: 9, time: 20, r: 12,
    tags: ['mounted'], bonus: { ranged: 2, worker: 1.5 },
  },
  tender: {
    name: 'Repair Tender', key: 'R',
    text: 'No guns, but repairs the most damaged ship or station near it. Needs a Research Lab.',
    cost: { food: 70, wood: 60 }, supply: 2, hp: 110, atk: 0, range: 0, rate: 1, armor: 1, speed: 70, sight: 8, time: 22, r: 12,
    tags: ['infantry'], bonus: {}, unarmed: true, heal: 9, needs: 'shop',
  },
  ram: {
    name: 'Siege Cruiser', key: 'Q',
    text: 'Slow, but its bombardment cannon tears stations apart. Weak against other ships.',
    cost: { food: 100, wood: 120 }, supply: 3, hp: 280, atk: 32, range: 60, rate: 2.4, armor: 3, speed: 46, sight: 7, time: 28, r: 15,
    tags: ['siege'], bonus: { building: 3, infantry: 0.3, ranged: 0.3, mounted: 0.3, worker: 0.3, hero: 0.3, beast: 0.3, capital: 0.5 },
  },
  bomber: {
    name: 'Bomber', key: 'Q',
    text: 'Drops bombs that blow up everything close together. Great against groups, but Interceptors catch it easily.',
    cost: { food: 110, wood: 90 }, supply: 3, hp: 160, atk: 14, range: 110, rate: 2.2, armor: 1, speed: 58, sight: 8, time: 26, r: 14,
    tags: ['ranged'], bonus: { infantry: 1.3, worker: 1.5, building: 1.2 }, shot: true, splash: 55,
  },
  carrier: {
    name: 'Carrier', key: 'W',
    text: 'A huge capital ship with no guns of its own. It launches fighters that swarm whatever it is attacking, and builds new ones as they are lost.',
    cost: { food: 200, wood: 200 }, supply: 5, hp: 520, atk: 0, range: 190, rate: 1, armor: 3, speed: 42, sight: 10, time: 40, r: 20,
    tags: ['capital'], bonus: {},
  },
  fighter: {
    name: 'Fighter', key: '',
    text: 'A small fighter from a Carrier. It never strays far from its Carrier.',
    cost: { food: 0, wood: 0 }, supply: 0, hp: 35, atk: 5, range: 18, rate: 0.7, armor: 0, speed: 150, sight: 6, time: 0, r: 6,
    tags: ['mounted'], bonus: { ranged: 1.3 },
  },
  fox: {
    name: 'Flagship Valkyrie', key: 'F',
    text: 'Your flagship. Ships nearby hit 10% harder. Overdrive (R) makes them hit 30% harder and fly faster for 10 seconds. Gains a level with every battle and keeps it.',
    cost: { food: 150, wood: 80 }, supply: 0, hp: 300, atk: 15, range: 40, rate: 1.0, armor: 3, speed: 86, sight: 10, time: 25, r: 14,
    tags: ['hero'], bonus: { beast: 1.3 },
  },
  rat: {
    name: 'Pirate Raider', key: '',
    text: 'A space pirate. Guards rich crystal fields and attacks anyone who comes close.',
    cost: { food: 30, wood: 0 }, supply: 0, hp: 75, atk: 7, range: 22, rate: 1.1, armor: 0, speed: 70, sight: 7, time: 0, r: 10,
    tags: ['beast'], bonus: { worker: 1.5 },
  },
  boar: {
    name: 'Pirate Gunship', key: '',
    text: 'A big, battered pirate ship. Hits hard and takes a beating.',
    cost: { food: 90, wood: 0 }, supply: 0, hp: 340, atk: 17, range: 34, rate: 1.5, armor: 2, speed: 58, sight: 7, time: 0, r: 15,
    tags: ['beast'], bonus: { building: 1.5 },
  },
};

export interface BDef {
  name: string;
  text: string;
  cost: Cost;
  hp: number;
  size: number;
  time: number;
  supply: number;
  trains: UnitKind[];
  techs: TechId[];
  drop: boolean;
  atk?: number;
  range?: number;
  rate?: number;
  sight: number;
  armor: number;
  needs?: BKind;
  key: string;
}

export const BUILDINGS: Record<BKind, BDef> = {
  hall: {
    name: 'Command Station', key: 'H',
    text: 'The heart of your base. Builds mining drones and Scouts, and takes in crystal and alloy. Gives 10 crew room.',
    cost: { food: 150, wood: 250 }, hp: 1600, size: 3, time: 60, supply: 10, trains: ['worker', 'scout', 'fox'], techs: [], drop: true, sight: 10, armor: 4,
  },
  house: {
    name: 'Habitat', key: 'E',
    text: 'Living space for 6 more crew.',
    cost: { food: 0, wood: 60 }, hp: 420, size: 2, time: 18, supply: 6, trains: [], techs: [], drop: false, sight: 5, armor: 2,
  },
  store: {
    name: 'Refinery', key: 'R',
    text: 'Drones can drop crystal and alloy here. Build it next to far-off asteroids.',
    cost: { food: 0, wood: 80 }, hp: 500, size: 2, time: 20, supply: 0, trains: [], techs: [], drop: true, sight: 5, armor: 2,
  },
  den: {
    name: 'Shipyard', key: 'D',
    text: 'Builds Lancers, Strikers, Interceptors and Repair Tenders, and researches their upgrades.',
    cost: { food: 0, wood: 160 }, hp: 900, size: 3, time: 35, supply: 0, trains: ['spear', 'sling', 'hare', 'tender'], techs: ['lance', 'afterburn'], drop: false, sight: 6, armor: 3,
  },
  tower: {
    name: 'Defense Turret', key: 'T',
    text: 'Fires lasers at enemies in range.',
    cost: { food: 30, wood: 110 }, hp: 650, size: 2, time: 28, supply: 0, trains: [], techs: [], drop: false,
    atk: 11, range: 200, rate: 1.2, sight: 11, armor: 3,
  },
  shop: {
    name: 'Research Lab', key: 'W',
    text: 'Researches upgrades for your whole fleet and builds Siege Cruisers. Needs a Shipyard.',
    cost: { food: 100, wood: 150 }, hp: 800, size: 3, time: 40, supply: 0, trains: ['ram'], techs: ['claws', 'acorns', 'hides', 'thrusters', 'baskets', 'fort', 'nanites'], drop: false, sight: 6, armor: 3, needs: 'den',
  },
  dock: {
    name: 'Capital Dock', key: 'C',
    text: 'Builds the big ships: Bombers and Carriers. Needs a Research Lab.',
    cost: { food: 150, wood: 200 }, hp: 1100, size: 3, time: 50, supply: 0, trains: ['bomber', 'carrier'], techs: ['hangar', 'cluster'], drop: false, sight: 6, armor: 3, needs: 'shop',
  },
  camp: {
    name: 'Pirate Outpost', key: '',
    text: 'A pirate base. Destroy it to stop the raids.',
    cost: { food: 0, wood: 0 }, hp: 900, size: 2, time: 1, supply: 0, trains: [], techs: [], drop: false, sight: 6, armor: 2,
  },
};

/** What a drone can build, in button order. */
export const BUILD_LIST: BKind[] = ['house', 'store', 'den', 'tower', 'shop', 'dock', 'hall'];

export interface TechDef { name: string; icon: string; text: string; cost: Cost; time: number; key: string; max: number; needs?: BKind }
export const TECHS: Record<TechId, TechDef> = {
  claws: { name: 'Plasma Weapons', icon: '⚡', key: 'A', max: 3, text: 'Every beam ship (Lancers, Interceptors, fighters, Siege Cruisers, your flagship) hits 2 harder per level.', cost: { food: 100, wood: 100 }, time: 30 },
  acorns: { name: 'Missile Tech', icon: '🚀', key: 'S', max: 3, text: 'Strikers, Bombers and Defense Turrets hit 2 harder and reach 15 further per level.', cost: { food: 100, wood: 120 }, time: 30 },
  hides: { name: 'Hull Plating', icon: '🛡️', key: 'D', max: 3, text: 'All your warships take 1 less damage from every hit, per level.', cost: { food: 150, wood: 100 }, time: 35 },
  thrusters: { name: 'Ion Thrusters', icon: '💨', key: 'F', max: 2, text: 'All your warships fly 8% faster per level.', cost: { food: 100, wood: 80 }, time: 25 },
  baskets: { name: 'Cargo Pods', icon: '📦', key: 'G', max: 2, text: 'Drones carry 4 more per trip and mine a bit faster, per level.', cost: { food: 80, wood: 80 }, time: 25 },
  fort: { name: 'Station Shields', icon: '🏰', key: 'Z', max: 2, text: 'All your stations take 2 less damage from every hit, and turrets hit 3 harder, per level.', cost: { food: 120, wood: 150 }, time: 35 },
  nanites: { name: 'Repair Nanites', icon: '🧬', key: 'C', max: 1, text: 'All your ships slowly repair themselves.', cost: { food: 150, wood: 150 }, time: 40 },
  lance: { name: 'Phase Lances', icon: '🔱', key: 'A', max: 1, text: 'Lancers get 40 more hull and reach further.', cost: { food: 100, wood: 100 }, time: 30 },
  afterburn: { name: 'Afterburners', icon: '🔥', key: 'S', max: 1, text: 'Interceptors fly 25% faster.', cost: { food: 80, wood: 100 }, time: 25 },
  hangar: { name: 'Hangar Expansion', icon: '🛩️', key: 'A', max: 1, text: 'Carriers hold 6 fighters instead of 4, and build them faster.', cost: { food: 150, wood: 150 }, time: 35 },
  cluster: { name: 'Cluster Bombs', icon: '💥', key: 'S', max: 1, text: 'Bomber blasts are 40% wider.', cost: { food: 120, wood: 120 }, time: 30 },
};
/** Each level of a research costs more than the last. */
export const techCost = (id: TechId, lv: number): Cost => {
  const k = 1 + 0.6 * (lv - 1);
  const c = TECHS[id].cost;
  return { food: Math.round(c.food * k), wood: Math.round(c.wood * k) };
};
export const techTime = (id: TechId, lv: number) => TECHS[id].time + 10 * (lv - 1);
export const ROMAN = ['', 'I', 'II', 'III'];

/** Station upgrades: each entry is the next level (level 2 first). */
export interface BUp { name: string; text: string; cost: Cost; time: number; needs?: BKind }
export const UPGRADES: Partial<Record<BKind, BUp[]>> = {
  hall: [
    { name: 'Command Citadel', text: 'Tougher, armed with a laser battery, and room for 4 more crew.', cost: { food: 200, wood: 250 }, time: 45 },
    { name: 'Star Fortress', text: 'Much tougher, a heavy laser battery that reaches far, and room for 4 more crew. Needs a Research Lab.', cost: { food: 300, wood: 400 }, time: 60, needs: 'shop' },
  ],
  house: [{ name: 'Habitat Ring', text: 'Room for 11 crew instead of 6.', cost: { food: 0, wood: 90 }, time: 20 }],
  store: [{ name: 'Advanced Refinery', text: 'Everything dropped off here is worth 15% more.', cost: { food: 50, wood: 100 }, time: 25 }],
  den: [{ name: 'Orbital Shipyard', text: 'Builds ships 35% faster and is tougher.', cost: { food: 150, wood: 150 }, time: 40 }],
  tower: [
    { name: 'Heavy Turret', text: 'Hits 6 harder, reaches further and is tougher.', cost: { food: 80, wood: 120 }, time: 30 },
    { name: 'Ion Battery', text: 'Hits 6 harder again, reaches further still and fires faster. Needs a Research Lab.', cost: { food: 120, wood: 200 }, time: 40, needs: 'shop' },
  ],
  dock: [{ name: 'Fleet Dock', text: 'Builds Bombers and Carriers 35% faster and is tougher.', cost: { food: 200, wood: 200 }, time: 45 }],
};
export const stationName = (k: BKind, level: number) => (level > 1 ? UPGRADES[k]?.[level - 2]?.name : null) ?? BUILDINGS[k].name;

/** The flagship grows with levels. */
export const HERO_XP = [0, 80, 200, 380, 620, 920, 1300, 1800, 2400, 3100];
export const heroLevelFor = (xp: number): number => {
  let lv = 1;
  for (let i = 1; i < HERO_XP.length; i++) if (xp >= HERO_XP[i]) lv = i + 1;
  return lv;
};
export const heroHp = (lv: number) => 300 + 35 * (lv - 1);
export const heroAtk = (lv: number) => 15 + 2 * (lv - 1);

export const TEAM_COLORS = ['#4fc3ff', '#ff4f5e', '#c77dff', '#ffb02e', '#a0784f', '#d8e0e8'];
export const TEAM_NAMES = ['Aurora Fleet', 'Crimson Armada', 'Void Syndicate', 'Iron Hive', 'Pirates', 'Stranded'];
export const PLAYER = 0;
export const WILD = 4;
export const LOST = 5;

export const costText = (c: Cost) => [c.food ? `${RES_ICON.food}${c.food}` : '', c.wood ? `${RES_ICON.wood}${c.wood}` : ''].filter(Boolean).join(' ');

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
