// Critter Clans: every unit, building and upgrade.
export const TILE = 32;
export const DT = 1 / 30;
export const MAX_SUPPLY = 60;

export type Res = 'food' | 'wood';
export interface Cost { food: number; wood: number }
export type Tag = 'worker' | 'infantry' | 'ranged' | 'mounted' | 'siege' | 'hero' | 'beast' | 'building';
export type UnitKind = 'worker' | 'spear' | 'sling' | 'hare' | 'ram' | 'fox' | 'rat' | 'boar';
export type BKind = 'hall' | 'house' | 'store' | 'den' | 'tower' | 'shop' | 'camp';
export type TechId = 'claws' | 'acorns' | 'hides' | 'baskets';

export interface UnitDef {
  name: string;
  icon: string;
  text: string;
  cost: Cost;
  supply: number;
  hp: number;
  atk: number;
  /** Reach: the gap between the two bodies, in pixels. */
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
  shot?: boolean;
  key: string;
}

export const UNITS: Record<UnitKind, UnitDef> = {
  worker: {
    name: 'Mouse Gatherer', icon: '🐭', key: 'Q',
    text: 'Gathers berries and wood, and builds. Right-click a tree or bush to gather, or a half-built building to help.',
    cost: { food: 50, wood: 0 }, supply: 1, hp: 45, atk: 3, range: 6, rate: 1.2, armor: 0, speed: 72, sight: 6, time: 12, r: 9,
    tags: ['worker'], bonus: {},
  },
  spear: {
    name: 'Spine Guard', icon: '🦔', key: 'Q',
    text: 'A tough hedgehog with a long spine-spear. Strong against Hare Riders.',
    cost: { food: 60, wood: 20 }, supply: 1, hp: 120, atk: 8, range: 8, rate: 1.0, armor: 2, speed: 62, sight: 7, time: 16, r: 11,
    tags: ['infantry'], bonus: { mounted: 2.5, beast: 1.3 },
  },
  sling: {
    name: 'Acorn Slinger', icon: '🐿️', key: 'W',
    text: 'Flings acorns from a distance. Strong against Spine Guards. Keep it behind your front line.',
    cost: { food: 45, wood: 40 }, supply: 1, hp: 70, atk: 8, range: 150, rate: 1.2, armor: 0, speed: 66, sight: 9, time: 16, r: 10,
    tags: ['ranged'], bonus: { infantry: 2.2 }, shot: true,
  },
  hare: {
    name: 'Hare Rider', icon: '🐇', key: 'E',
    text: 'Fast and hard-hitting. Strong against Acorn Slingers and great for raiding gatherers.',
    cost: { food: 80, wood: 30 }, supply: 2, hp: 115, atk: 11, range: 8, rate: 0.9, armor: 1, speed: 118, sight: 9, time: 20, r: 12,
    tags: ['mounted'], bonus: { ranged: 2, worker: 1.5 },
  },
  ram: {
    name: 'Badger Digger', icon: '🦡', key: 'Q',
    text: 'Slow, but digs through walls. Huge damage to buildings, weak against critters.',
    cost: { food: 100, wood: 120 }, supply: 3, hp: 280, atk: 32, range: 8, rate: 2.4, armor: 3, speed: 46, sight: 6, time: 28, r: 14,
    tags: ['siege'], bonus: { building: 3, infantry: 0.3, ranged: 0.3, mounted: 0.3, worker: 0.3, hero: 0.3, beast: 0.3 },
  },
  fox: {
    name: 'Captain Rusty', icon: '🦊', key: 'F',
    text: 'Your hero. Nearby critters hit 10% harder. Rally (R) makes them hit 30% harder and move faster for 10 seconds. Grows stronger with every level.',
    cost: { food: 150, wood: 80 }, supply: 0, hp: 300, atk: 15, range: 8, rate: 1.0, armor: 3, speed: 86, sight: 10, time: 25, r: 13,
    tags: ['hero'], bonus: { beast: 1.3 },
  },
  rat: {
    name: 'Rat Raider', icon: '🐀', key: '',
    text: 'A wild raider. Guards berry patches and attacks anyone nearby.',
    cost: { food: 30, wood: 0 }, supply: 0, hp: 75, atk: 7, range: 6, rate: 1.1, armor: 0, speed: 70, sight: 7, time: 0, r: 10,
    tags: ['beast'], bonus: { worker: 1.5 },
  },
  boar: {
    name: 'Boar Brute', icon: '🐗', key: '',
    text: 'A big wild boar. Hits hard and takes a beating.',
    cost: { food: 90, wood: 0 }, supply: 0, hp: 340, atk: 17, range: 8, rate: 1.5, armor: 2, speed: 58, sight: 7, time: 0, r: 15,
    tags: ['beast'], bonus: { building: 1.5 },
  },
};

export interface BDef {
  name: string;
  icon: string;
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
  roof: string;
}

export const BUILDINGS: Record<BKind, BDef> = {
  hall: {
    name: 'Burrow Hall', icon: '🏡', key: 'H', roof: '#8a5a33',
    text: 'The heart of your clan. Trains gatherers and takes in berries and wood. Gives 10 room.',
    cost: { food: 150, wood: 250 }, hp: 1600, size: 3, time: 60, supply: 10, trains: ['worker', 'fox'], techs: [], drop: true, sight: 10, armor: 4,
  },
  house: {
    name: 'Cozy Nest', icon: '🏠', key: 'E', roof: '#b0683a',
    text: 'A home for 6 more critters.',
    cost: { food: 0, wood: 60 }, hp: 420, size: 2, time: 18, supply: 6, trains: [], techs: [], drop: false, sight: 5, armor: 2,
  },
  store: {
    name: 'Storehouse', icon: '📦', key: 'R', roof: '#7a6a40',
    text: 'Gatherers can drop berries and wood here. Build it next to far-off trees.',
    cost: { food: 0, wood: 80 }, hp: 500, size: 2, time: 20, supply: 0, trains: [], techs: [], drop: true, sight: 5, armor: 2,
  },
  den: {
    name: 'Training Den', icon: '⛺', key: 'D', roof: '#5d7a3a',
    text: 'Trains Spine Guards, Acorn Slingers and Hare Riders.',
    cost: { food: 0, wood: 160 }, hp: 900, size: 3, time: 35, supply: 0, trains: ['spear', 'sling', 'hare'], techs: [], drop: false, sight: 6, armor: 3,
  },
  tower: {
    name: 'Lookout Tree', icon: '🌳', key: 'T', roof: '#3f7a46',
    text: 'Flings acorns at enemies in range.',
    cost: { food: 30, wood: 110 }, hp: 650, size: 2, time: 28, supply: 0, trains: [], techs: [], drop: false,
    atk: 11, range: 200, rate: 1.2, sight: 11, armor: 3,
  },
  shop: {
    name: 'Tinker Workshop', icon: '🛠️', key: 'W', roof: '#5a5f80',
    text: 'Builds Badger Diggers and researches upgrades. Needs a Training Den.',
    cost: { food: 100, wood: 150 }, hp: 800, size: 3, time: 40, supply: 0, trains: ['ram'], techs: ['claws', 'acorns', 'hides', 'baskets'], drop: false, sight: 6, armor: 3, needs: 'den',
  },
  camp: {
    name: 'Raider Camp', icon: '🦴', key: '', roof: '#6a4a3a',
    text: 'A wild camp. Knock it down to stop the raids.',
    cost: { food: 0, wood: 0 }, hp: 900, size: 2, time: 1, supply: 0, trains: [], techs: [], drop: false, sight: 6, armor: 2,
  },
};

/** What a worker can build, in button order. */
export const BUILD_LIST: BKind[] = ['house', 'store', 'den', 'tower', 'shop', 'hall'];

export interface TechDef { name: string; icon: string; text: string; cost: Cost; time: number; key: string }
export const TECHS: Record<TechId, TechDef> = {
  claws: { name: 'Sharp Claws', icon: '🗡️', key: 'A', text: 'Spine Guards, Hare Riders, Badgers and your hero hit 2 harder.', cost: { food: 100, wood: 100 }, time: 30 },
  acorns: { name: 'Hard Acorns', icon: '🌰', key: 'S', text: 'Slingers and Lookout Trees hit 2 harder and reach further.', cost: { food: 100, wood: 120 }, time: 30 },
  hides: { name: 'Thick Hides', icon: '🛡️', key: 'D', text: 'All your fighters take 1 less damage from every hit.', cost: { food: 150, wood: 100 }, time: 35 },
  baskets: { name: 'Big Baskets', icon: '🧺', key: 'F', text: 'Gatherers carry 15 instead of 10, and gather a bit faster.', cost: { food: 80, wood: 80 }, time: 25 },
};

/** Captain Rusty grows with levels. */
export const HERO_XP = [0, 80, 200, 380, 620, 920, 1300, 1800, 2400, 3100];
export const heroLevelFor = (xp: number): number => {
  let lv = 1;
  for (let i = 1; i < HERO_XP.length; i++) if (xp >= HERO_XP[i]) lv = i + 1;
  return lv;
};
export const heroHp = (lv: number) => 300 + 35 * (lv - 1);
export const heroAtk = (lv: number) => 15 + 2 * (lv - 1);

export const TEAM_COLORS = ['#4aa3ff', '#ff5a5a', '#b07aff', '#ffa23a', '#8a6a4a', '#d8d0b8'];
export const TEAM_NAMES = ['Mossbrook', 'Thornback', 'Bramblewood', 'Ashfern', 'Wild', 'Lost'];
export const PLAYER = 0;
export const WILD = 4;
export const LOST = 5;

export const costText = (c: Cost) => [c.food ? `🍎${c.food}` : '', c.wood ? `🌲${c.wood}` : ''].filter(Boolean).join(' ');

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
