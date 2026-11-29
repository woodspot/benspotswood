// Jelly Siege: the numbers. Jellies wobble along a path; every hit knocks off a layer and the jelly
// underneath is smaller and quicker. Critter towers pop them before they reach the end.

export const W = 1000;
export const H = 600;
export const PATH_W = 44;

// ── Jellies ────────────────────────────────────────────────────

export type JellyId = 'lime' | 'orange' | 'aqua' | 'violet' | 'rose' | 'twin' | 'iron' | 'boss' | 'king';
export type DmgType = 'sharp' | 'blast' | 'energy' | 'cold' | 'fire' | 'heavy';

export interface JellyDef {
  name: string;
  hp: number;
  speed: number; // px per second
  r: number;
  color: string;
  children: JellyId[];
  reward: number; // coins when this layer pops
  armored?: boolean; // shrugs off sharp and cold hits
  big?: boolean; // a boss: health bar, takes boss-buster bonus, only half slowed
}

export const JELLY: Record<JellyId, JellyDef> = {
  lime: { name: 'Lime', hp: 1, speed: 70, r: 11, color: '#8fd94f', children: [], reward: 1 },
  orange: { name: 'Orange', hp: 1, speed: 92, r: 12, color: '#ff9b3d', children: ['lime'], reward: 1 },
  aqua: { name: 'Aqua', hp: 1, speed: 120, r: 13, color: '#3cc8e8', children: ['orange'], reward: 1 },
  violet: { name: 'Violet', hp: 1, speed: 200, r: 13, color: '#9d6bff', children: ['aqua'], reward: 1 },
  rose: { name: 'Rose', hp: 1, speed: 235, r: 14, color: '#ff5fa8', children: ['violet'], reward: 1 },
  twin: { name: 'Twin', hp: 1, speed: 120, r: 15, color: '#2f3b63', children: ['rose', 'rose'], reward: 1 },
  iron: { name: 'Iron', hp: 1, speed: 62, r: 15, color: '#9aa4b0', children: ['twin', 'twin'], reward: 1, armored: true },
  boss: { name: 'Big Wobbler', hp: 220, speed: 30, r: 34, color: '#c24bd6', children: ['iron', 'twin', 'twin', 'iron'], reward: 40, big: true },
  king: { name: 'Jelly King', hp: 1400, speed: 20, r: 46, color: '#e2463b', children: ['boss', 'boss'], reward: 200, big: true },
};

const rbeCache = new Map<JellyId, number>();
/** How many pops a jelly is worth, all layers included (and the lives it costs if it gets through). */
export function rbe(id: JellyId): number {
  const hit = rbeCache.get(id);
  if (hit !== undefined) return hit;
  const d = JELLY[id];
  const v = d.hp + d.children.reduce((a, c) => a + rbe(c), 0);
  rbeCache.set(id, v);
  return v;
}

export function canHurt(id: JellyId, type: DmgType): boolean {
  return !(JELLY[id].armored && (type === 'sharp' || type === 'cold'));
}

// ── Towers ─────────────────────────────────────────────────────

export type TowerId = 'frog' | 'cactus' | 'frost' | 'crab' | 'orb' | 'owl' | 'tree';
export type Target = 'first' | 'last' | 'strong' | 'close';
export const TARGETS: Target[] = ['first', 'last', 'strong', 'close'];

export interface Stats {
  range: number;
  rate: number; // seconds between shots
  dmg: number;
  pierce: number; // jellies one shot can pop (for blasts: the most it hits)
  speed: number; // projectile speed
  type: DmgType;
  count: number; // shots at once
  spread: number; // radians between them
  splash: number; // blast radius
  cluster: number; // little extra blasts around the main one
  slow: number; // 0..1, how much slower
  slowTime: number;
  bossSlow: boolean; // slows bosses fully
  chain: number; // extra jumps for lightning
  jump: number; // how far lightning jumps
  bossMul: number; // extra damage to bosses
  income: number; // coins at the end of each round
  boost: number; // nearby towers shoot this much faster (0.15 = 15%)
}

export interface Upgrade {
  name: string;
  cost: number;
  desc: string;
  apply: (s: Stats) => void;
}

export interface TowerDef {
  id: TowerId;
  name: string;
  icon: string;
  cost: number;
  r: number;
  desc: string;
  base: Partial<Stats>;
  paths: [Upgrade[], Upgrade[]];
}

const DEFAULT: Stats = {
  range: 120, rate: 1, dmg: 1, pierce: 1, speed: 600, type: 'sharp', count: 1, spread: 0, splash: 0, cluster: 0,
  slow: 0, slowTime: 0, bossSlow: false, chain: 0, jump: 0, bossMul: 1, income: 0, boost: 0,
};

const up = (name: string, cost: number, desc: string, apply: (s: Stats) => void): Upgrade => ({ name, cost, desc, apply });

export const TOWERS: TowerDef[] = [
  {
    id: 'frog', name: 'Dart Frog', icon: '🐸', cost: 200, r: 18,
    desc: 'Spits sticky darts. Cheap and cheerful.',
    base: { range: 125, rate: 0.85, pierce: 2, speed: 720 },
    paths: [
      [
        up('Sharp Spit', 140, 'Each dart pops 2 more jellies.', (s) => { s.pierce += 2; }),
        up('Sticky Spit', 320, 'Darts hit harder and pop 3 more.', (s) => { s.pierce += 3; s.dmg += 1; }),
        up('Triple Spit', 750, 'Spits three darts at once.', (s) => { s.count = 3; s.spread = 0.22; }),
      ],
      [
        up('Long Tongue', 100, 'Sees further.', (s) => { s.range += 40; }),
        up('Quick Lick', 240, 'Spits 40% faster.', (s) => { s.rate *= 0.7; }),
        up('Frenzy', 950, 'Spits twice as fast again.', (s) => { s.rate *= 0.5; }),
      ],
    ],
  },
  {
    id: 'cactus', name: 'Spike Cactus', icon: '🌵', cost: 300, r: 18,
    desc: 'Shoots spikes in every direction.',
    base: { range: 88, rate: 1.25, speed: 430, count: 8 },
    paths: [
      [
        up('More Spikes', 220, '12 spikes a time.', (s) => { s.count = 12; }),
        up('Spike Burst', 480, 'Shoots much faster.', (s) => { s.rate *= 0.6; }),
        up('Spike Storm', 1600, '16 spikes, twice as often.', (s) => { s.count = 16; s.rate *= 0.5; }),
      ],
      [
        up('Long Spikes', 160, 'Reaches further, spikes pop 2.', (s) => { s.range += 25; s.pierce += 1; }),
        up('Hot Spikes', 520, 'Burning spikes melt iron jellies.', (s) => { s.type = 'fire'; s.dmg += 1; }),
        up('Blaze Ring', 1800, 'Spikes do 2 more damage and pop 4.', (s) => { s.dmg += 2; s.pierce += 2; }),
      ],
    ],
  },
  {
    id: 'frost', name: 'Snow Cloud', icon: '☁️', cost: 340, r: 18,
    desc: 'Puffs cold air that slows jellies down.',
    base: { range: 95, rate: 1.4, dmg: 0, type: 'cold', slow: 0.5, slowTime: 1.6 },
    paths: [
      [
        up('Deep Chill', 200, 'Slows more.', (s) => { s.slow = 0.65; }),
        up('Brittle Frost', 650, 'Each puff pops a layer (not iron).', (s) => { s.dmg = 1; }),
        up('Blizzard', 1500, 'Bigger, faster, colder.', (s) => { s.range += 40; s.rate *= 0.6; s.slow = 0.75; }),
      ],
      [
        up('Wide Cloud', 250, 'Covers more path.', (s) => { s.range += 30; }),
        up('Long Freeze', 300, 'Jellies stay slow for longer.', (s) => { s.slowTime = 3; }),
        up('Permafrost', 1200, 'Slows bosses all the way, too.', (s) => { s.bossSlow = true; s.range += 15; }),
      ],
    ],
  },
  {
    id: 'crab', name: 'Boom Crab', icon: '🦀', cost: 550, r: 19,
    desc: 'Lobs bombs that pop a crowd. Breaks iron.',
    base: { range: 175, rate: 1.6, pierce: 14, type: 'blast', splash: 46, speed: 0 },
    paths: [
      [
        up('Bigger Bombs', 420, 'Bigger blast, hits more.', (s) => { s.splash = 62; s.pierce = 24; }),
        up('Heavy Shells', 950, 'Bombs do 2 more damage.', (s) => { s.dmg += 2; }),
        up('Cluster Shells', 2300, 'Each bomb bursts into 4 more.', (s) => { s.cluster = 4; }),
      ],
      [
        up('Quick Reload', 360, 'Throws 30% faster.', (s) => { s.rate *= 0.7; }),
        up('Rangefinder', 300, 'Throws much further.', (s) => { s.range += 70; }),
        up('Boss Buster', 1600, 'Four times the damage to bosses.', (s) => { s.bossMul = 4; }),
      ],
    ],
  },
  {
    id: 'orb', name: 'Storm Orb', icon: '🔮', cost: 600, r: 18,
    desc: 'Lightning that jumps from jelly to jelly. Breaks iron.',
    base: { range: 130, rate: 1.1, type: 'energy', chain: 4, jump: 80 },
    paths: [
      [
        up('Long Arc', 350, 'Jumps to 7 jellies.', (s) => { s.chain = 7; }),
        up('Storm Arc', 950, 'Jumps to 12, further apart.', (s) => { s.chain = 12; s.jump = 110; }),
        up('Thunderhead', 2600, 'Hits 3 times harder, much faster.', (s) => { s.dmg += 2; s.rate *= 0.6; }),
      ],
      [
        up('Fast Charge', 300, 'Zaps 30% faster.', (s) => { s.rate *= 0.7; }),
        up('Overcharge', 700, 'Each zap does 1 more damage.', (s) => { s.dmg += 1; }),
        up('Twin Bolts', 1800, 'Two bolts at once.', (s) => { s.count = 2; s.range += 30; }),
      ],
    ],
  },
  {
    id: 'owl', name: 'Sniper Owl', icon: '🦉', cost: 400, r: 18,
    desc: 'Sees the whole map. Slow, but hits hard.',
    base: { range: 9999, rate: 2, dmg: 2 },
    paths: [
      [
        up('Steel Talons', 380, 'Does 4 damage and breaks iron.', (s) => { s.dmg = 4; s.type = 'heavy'; }),
        up('Deadeye', 1200, 'Does 8 damage.', (s) => { s.dmg = 8; }),
        up('Giant Slayer', 3200, 'Does 18, double to bosses.', (s) => { s.dmg = 18; s.bossMul = 2; }),
      ],
      [
        up('Sharp Eyes', 300, 'Shoots 35% faster.', (s) => { s.rate *= 0.65; }),
        up('Quick Wings', 1000, 'Shoots twice as fast again.', (s) => { s.rate *= 0.5; }),
        up('Owl Squad', 2700, 'Shoots really, really fast.', (s) => { s.rate *= 0.4; }),
      ],
    ],
  },
  {
    id: 'tree', name: 'Sun Tree', icon: '🌳', cost: 900, r: 20,
    desc: 'Grows coins every round. Pops nothing.',
    base: { range: 140, rate: 0, dmg: 0, income: 70 },
    paths: [
      [
        up('Fruit Bowl', 450, '+40 coins each round.', (s) => { s.income += 40; }),
        up('Big Harvest', 1100, '+90 more each round.', (s) => { s.income += 90; }),
        up('Golden Apples', 2600, '+200 more each round.', (s) => { s.income += 200; }),
      ],
      [
        up('Sunbeam', 400, 'Towers nearby shoot 15% faster.', (s) => { s.boost = 0.15; }),
        up('Bright Sun', 900, 'Towers nearby shoot 25% faster.', (s) => { s.boost = 0.25; }),
        up('Midsummer', 2000, '35% faster, and reaches further.', (s) => { s.boost = 0.35; s.range += 40; }),
      ],
    ],
  },
];

export const TOWER: Record<TowerId, TowerDef> = Object.fromEntries(TOWERS.map((t) => [t.id, t])) as Record<TowerId, TowerDef>;

export function statsFor(id: TowerId, lv: readonly [number, number]): Stats {
  const def = TOWER[id];
  const s: Stats = { ...DEFAULT, ...def.base };
  for (let p = 0; p < 2; p++) for (let i = 0; i < lv[p]; i++) def.paths[p][i].apply(s);
  return s;
}

// ── Maps ───────────────────────────────────────────────────────

export interface MapDef {
  id: string;
  name: string;
  level: 'Easy' | 'Medium' | 'Hard';
  ground: [string, string];
  path: [string, string]; // edge, middle
  deco: string[];
  pts: [number, number][];
}

export const MAPS: MapDef[] = [
  {
    id: 'meadow', name: 'Meadow', level: 'Easy', ground: ['#7ccf5b', '#69bd4a'], path: ['#c99a5c', '#e8c48c'], deco: ['🌼', '🌷', '🍄', '🌿'],
    pts: [[-40, 100], [200, 100], [200, 480], [420, 480], [420, 160], [640, 160], [640, 440], [860, 440], [860, 270], [1040, 270]],
  },
  {
    id: 'canyon', name: 'Canyon', level: 'Medium', ground: ['#e6b06e', '#d79c58'], path: ['#9c6a3d', '#c08a55'], deco: ['🌵', '🪨', '🦴', '🌾'],
    pts: [[-40, 300], [150, 300], [150, 90], [350, 90], [350, 510], [540, 510], [540, 90], [740, 90], [740, 420], [1040, 420]],
  },
  {
    id: 'glacier', name: 'Glacier', level: 'Hard', ground: ['#e8f4fb', '#d3e8f4'], path: ['#7fb0cc', '#a9d0e6'], deco: ['❄️', '⛄', '🌲', '🧊'],
    pts: [[-40, 160], [330, 160], [330, 450], [680, 450], [680, 160], [1040, 160]],
  },
];

export type Difficulty = 'easy' | 'normal' | 'hard';
export const DIFF: Record<Difficulty, { name: string; lives: number; costMul: number; cash: number }> = {
  easy: { name: 'Easy', lives: 150, costMul: 0.85, cash: 700 },
  normal: { name: 'Normal', lives: 100, costMul: 1, cash: 650 },
  hard: { name: 'Hard', lives: 40, costMul: 1.15, cash: 600 },
};
export const priceOf = (base: number, diff: Difficulty) => Math.round((base * DIFF[diff].costMul) / 5) * 5;

export const WIN_ROUND = 40;
