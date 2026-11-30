// Jelly Siege: the numbers. Jellies wobble along a path; every hit knocks off a layer and the jelly
// underneath is smaller and quicker. Critter towers pop them before they reach the end.

export const W = 1000;
export const H = 600;
export const PATH_W = 44;

// ── Jellies ────────────────────────────────────────────────────

export type JellyId = 'lime' | 'orange' | 'aqua' | 'violet' | 'rose' | 'twin' | 'iron' | 'mirror' | 'ghost' | 'sticky' | 'boss' | 'king';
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
  shield?: boolean; // the first hit bounces off
  ghost?: boolean; // towers can't aim at it unless they can see ghosts
  sticky?: boolean; // gums up the nearest tower when it pops
  about: string;
}

export const JELLY: Record<JellyId, JellyDef> = {
  lime: { name: 'Lime', hp: 1, speed: 70, r: 11, color: '#8fd94f', children: [], reward: 1, about: 'The slowest. One hit pops it.' },
  orange: { name: 'Orange', hp: 1, speed: 92, r: 12, color: '#ff9b3d', children: ['lime'], reward: 1, about: 'A bit quicker than a Lime.' },
  aqua: { name: 'Aqua', hp: 1, speed: 120, r: 13, color: '#3cc8e8', children: ['orange'], reward: 1, about: 'Quick, and the first one with three layers.' },
  violet: { name: 'Violet', hp: 1, speed: 200, r: 13, color: '#9d6bff', children: ['aqua'], reward: 1, about: 'Fast! Towers that fire slowly can miss it.' },
  rose: { name: 'Rose', hp: 1, speed: 235, r: 14, color: '#ff5fa8', children: ['violet'], reward: 1, about: 'The fastest jelly of all. Put towers early on the path.' },
  twin: { name: 'Twin', hp: 1, speed: 120, r: 15, color: '#2f3b63', children: ['rose', 'rose'], reward: 1, about: 'Looks slow, but pops into two of the fastest jellies.' },
  iron: { name: 'Iron', hp: 1, speed: 62, r: 15, color: '#9aa4b0', children: ['twin', 'twin'], reward: 1, armored: true, about: 'Darts, spikes and frost bounce off. Use bombs, lightning, fire or anything that "breaks iron".' },
  mirror: { name: 'Mirror', hp: 1, speed: 110, r: 14, color: '#c9e6f2', children: ['violet'], reward: 2, shield: true, about: 'Shiny! The first hit bounces straight off it, so it takes one more hit than it looks.' },
  ghost: { name: 'Ghost', hp: 1, speed: 140, r: 14, color: '#e9e4ff', children: ['rose'], reward: 2, ghost: true, about: 'Towers cannot aim at it, though stray hits still pop it. Sniper Owls, Storm Orbs and towers near a Wise Turtle can see it.' },
  sticky: { name: 'Toffee', hp: 1, speed: 90, r: 15, color: '#b8742e', children: ['aqua', 'aqua'], reward: 2, sticky: true, about: 'When it pops, the closest tower gets gummed up and stops for a second and a half.' },
  boss: { name: 'Big Wobbler', hp: 220, speed: 30, r: 34, color: '#c24bd6', children: ['iron', 'twin', 'twin', 'iron'], reward: 40, big: true, about: 'A boss with 220 health. When it gets hurt it ducks under the path for a moment, where nothing can hit it (twice). Only half slowed by frost.' },
  king: { name: 'Jelly King', hp: 1400, speed: 20, r: 46, color: '#e2463b', children: ['boss', 'boss'], reward: 200, big: true, about: 'The final boss, on round 40: 1400 health and two Big Wobblers inside. It calls in Twin bodyguards, and when it gets hurt badly it freezes your best tower for a while.' },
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

export type TowerId =
  | 'frog' | 'cactus' | 'roo' | 'bee' | 'snail' | 'frost' | 'crab' | 'dragon' | 'orb' | 'owl'
  | 'turtle' | 'tree' | 'hamster' | 'piggy';
export type Role = 'attack' | 'support' | 'money';
export type Target = 'first' | 'last' | 'strong' | 'close';
export const TARGETS: Target[] = ['first', 'last', 'strong', 'close'];

export interface Stats {
  range: number;
  rate: number; // seconds between shots (0: never shoots)
  dmg: number;
  pierce: number; // jellies one shot can pop (for blasts and flames: the most it hits)
  speed: number; // projectile speed
  type: DmgType;
  count: number; // shots at once
  spread: number; // radians between them
  splash: number; // blast radius
  cluster: number; // little extra blasts around the main one
  slow: number; // 0..1, how much slower
  slowTime: number;
  bossSlow: boolean; // slows bosses fully
  brittle: boolean; // chilled jellies take 1 extra damage from every hit
  chain: number; // extra jumps for lightning
  jump: number; // how far lightning jumps
  bossMul: number; // extra damage to bosses
  cone: number; // half-width of a flame, in radians
  burnDmg: number; // damage every half second while burning
  burnTime: number;
  piles: number; // thorn piles on the path at once
  pileLife: number;
  hitSlow: number; // hits also slow (bees' honey, snail slime)
  shrapnel: number; // a small blast where it hits
  // Support: towers in range get these
  buffRate: number; // shoot this much faster (0.15 = 15%)
  buffRange: number; // see this much further (0.1 = 10%)
  buffPierce: number;
  buffDmg: number;
  buffIron: boolean; // can pop iron
  // Money
  income: number; // coins at the end of each round
  interest: number; // share of your coins paid at the end of each round
  interestCap: number;
  coins: number; // coin bags dropped during a round
  coinValue: number;
  magnet: boolean; // coin bags are picked up straight away
  lucky: number; // chance a coin bag is worth five times as much
  bounty: number; // coins for every pop in range
  seeGhost: boolean; // can aim at ghost jellies
  buffGhost: boolean; // towers in range can see ghosts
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
  role: Role;
  desc: string;
  base: Partial<Stats>;
  paths: [Upgrade[], Upgrade[]];
}

const DEFAULT: Stats = {
  range: 120, rate: 1, dmg: 1, pierce: 1, speed: 600, type: 'sharp', count: 1, spread: 0, splash: 0, cluster: 0,
  slow: 0, slowTime: 0, bossSlow: false, brittle: false, chain: 0, jump: 0, bossMul: 1, cone: 0, burnDmg: 0, burnTime: 0,
  piles: 0, pileLife: 0, hitSlow: 0, shrapnel: 0,
  buffRate: 0, buffRange: 0, buffPierce: 0, buffDmg: 0, buffIron: false,
  income: 0, interest: 0, interestCap: 0, coins: 0, coinValue: 0, magnet: false, lucky: 0, bounty: 0, seeGhost: false, buffGhost: false,
};

const up = (name: string, cost: number, desc: string, apply: (s: Stats) => void): Upgrade => ({ name, cost, desc, apply });

/** Only one path can go past tier 2. */
export const MAX_TIER = 4;
export const CROSS_TIER = 2;
export function canTier(lv: readonly [number, number], path: 0 | 1): 'ok' | 'max' | 'locked' {
  if (lv[path] >= MAX_TIER) return 'max';
  if (lv[path] >= CROSS_TIER && lv[1 - path] > CROSS_TIER) return 'locked';
  return 'ok';
}

export const TOWERS: TowerDef[] = [
  {
    id: 'frog', name: 'Dart Frog', icon: '🐸', cost: 200, r: 18, role: 'attack',
    desc: 'Spits sticky darts at one jelly at a time. Cheap and useful all game.',
    base: { range: 125, rate: 0.85, pierce: 2, speed: 720 },
    paths: [
      [
        up('Sharp Spit', 140, 'Each dart pops 2 more jellies.', (s) => { s.pierce += 2; }),
        up('Sticky Spit', 320, 'Darts do 1 more damage and pop 3 more.', (s) => { s.pierce += 3; s.dmg += 1; }),
        up('Triple Spit', 750, 'Spits three darts at once.', (s) => { s.count = 3; s.spread = 0.22; }),
        up('Spit Storm', 4200, 'Six darts at once, each popping 4 more.', (s) => { s.count = 6; s.spread = 0.16; s.pierce += 4; }),
      ],
      [
        up('Long Tongue', 100, 'Sees 40 further.', (s) => { s.range += 40; }),
        up('Quick Lick', 240, 'Spits 40% faster.', (s) => { s.rate *= 0.7; }),
        up('Frenzy', 950, 'Spits twice as fast again.', (s) => { s.rate *= 0.5; }),
        up('Frog Emperor', 7500, 'Spits 2.5× faster again, darts do 2 more damage.', (s) => { s.rate *= 0.4; s.dmg += 2; }),
      ],
    ],
  },
  {
    id: 'cactus', name: 'Spike Cactus', icon: '🌵', cost: 300, r: 18, role: 'attack',
    desc: 'Shoots a ring of spikes in every direction. Best right next to a bend.',
    base: { range: 88, rate: 1.25, speed: 430, count: 8 },
    paths: [
      [
        up('More Spikes', 220, '12 spikes a time.', (s) => { s.count = 12; }),
        up('Spike Burst', 480, 'Shoots 65% faster.', (s) => { s.rate *= 0.6; }),
        up('Spike Storm', 1600, '16 spikes, twice as often.', (s) => { s.count = 16; s.rate *= 0.5; }),
        up('Cactus Fortress', 6000, '24 spikes that do 2 more damage, even faster.', (s) => { s.count = 24; s.dmg += 2; s.rate *= 0.6; }),
      ],
      [
        up('Long Spikes', 160, 'Reaches 25 further, spikes pop 2.', (s) => { s.range += 25; s.pierce += 1; }),
        up('Hot Spikes', 520, 'Burning spikes do 1 more damage and break iron.', (s) => { s.type = 'fire'; s.dmg += 1; }),
        up('Blaze Ring', 1800, 'Spikes do 2 more damage and pop 2 more.', (s) => { s.dmg += 2; s.pierce += 2; }),
        up('Inferno', 5500, 'Spikes do 4 more damage and set jellies on fire.', (s) => { s.dmg += 4; s.range += 30; s.burnDmg = 2; s.burnTime = 2; }),
      ],
    ],
  },
  {
    id: 'roo', name: 'Boomer Roo', icon: '🦘', cost: 380, r: 18, role: 'attack',
    desc: 'Throws a boomerang that flies out and comes back, hitting jellies both ways.',
    base: { range: 135, rate: 1.1, pierce: 5, speed: 460 },
    paths: [
      [
        up('Big Boomerang', 220, 'Pops 4 more.', (s) => { s.pierce += 4; }),
        up('Twin Rangs', 600, 'Throws two at once.', (s) => { s.count = 2; s.spread = 0.5; }),
        up('Glaive', 1700, 'Does 2 more damage and pops 6 more.', (s) => { s.dmg += 2; s.pierce += 6; }),
        up('Glaive Lord', 6000, 'Four glaives at once, 2 more damage.', (s) => { s.count = 4; s.spread = 0.4; s.dmg += 2; }),
      ],
      [
        up('Quick Throw', 250, 'Throws 40% faster.', (s) => { s.rate *= 0.7; }),
        up('Steel Rang', 500, 'Breaks iron.', (s) => { s.type = 'heavy'; }),
        up('Long Throw', 450, 'Throws 50 further.', (s) => { s.range += 50; }),
        up('Kangaroo Kick', 4000, 'Throws 2.5× faster.', (s) => { s.rate *= 0.4; }),
      ],
    ],
  },
  {
    id: 'bee', name: 'Bee Hive', icon: '🐝', cost: 450, r: 18, role: 'attack',
    desc: 'Sends out bees that chase jellies down, even round corners.',
    base: { range: 150, rate: 0.95, count: 2, speed: 300 },
    paths: [
      [
        up('Busy Bees', 300, 'Three bees at a time.', (s) => { s.count = 3; }),
        up('Swarm', 900, 'Five bees, more often.', (s) => { s.count = 5; s.rate *= 0.75; }),
        up('Killer Bees', 2400, 'Bees do 2 more damage and pop 2 more.', (s) => { s.dmg += 2; s.pierce += 2; }),
        up("Queen's Army", 7000, 'Ten bees at a time.', (s) => { s.count = 10; s.rate *= 0.8; }),
      ],
      [
        up('Sharp Stingers', 250, 'Each bee pops 1 more.', (s) => { s.pierce += 1; }),
        up('Iron Stingers', 600, 'Bees break iron.', (s) => { s.type = 'heavy'; }),
        up('Far Flyers', 500, 'Bees fly further and faster.', (s) => { s.range += 60; s.speed += 120; }),
        up('Honey Trap', 3500, 'Stings leave sticky honey that slows jellies a lot.', (s) => { s.hitSlow = 0.5; s.dmg += 1; }),
      ],
    ],
  },
  {
    id: 'snail', name: 'Thorn Snail', icon: '🐌', cost: 420, r: 17, role: 'attack',
    desc: 'Drops piles of thorns on the path. Each pile pops jellies until it runs out.',
    base: { range: 110, rate: 1.6, pierce: 6, piles: 10, pileLife: 25 },
    paths: [
      [
        up('Bigger Piles', 250, 'Piles pop 10.', (s) => { s.pierce = 10; }),
        up('Slime Trail', 500, 'Thorns are slimy: jellies slow down.', (s) => { s.hitSlow = 0.4; }),
        up('Exploding Thorns', 1500, 'Thorns break iron and pop 6 more.', (s) => { s.type = 'blast'; s.pierce += 6; }),
        up('Thorn Carpet', 5000, 'Drops piles 2.5× faster, each pops 10 more.', (s) => { s.rate *= 0.4; s.pierce += 10; s.piles = 30; }),
      ],
      [
        up('Faster Thorns', 300, 'Drops piles 40% faster.', (s) => { s.rate *= 0.7; }),
        up('Long Reach', 250, 'Reaches 40 further.', (s) => { s.range += 40; }),
        up('Iron Thorns', 800, 'Thorns do 1 more damage and break iron.', (s) => { s.dmg += 1; s.type = 'heavy'; }),
        up('Pile Driver', 3500, 'Thorns do 3 more damage.', (s) => { s.dmg += 3; }),
      ],
    ],
  },
  {
    id: 'frost', name: 'Snow Cloud', icon: '☁️', cost: 340, r: 18, role: 'attack',
    desc: 'Puffs cold air that slows every jelly nearby. Iron jellies are not slowed.',
    base: { range: 95, rate: 1.4, dmg: 0, type: 'cold', slow: 0.5, slowTime: 1.6 },
    paths: [
      [
        up('Deep Chill', 200, 'Slows more.', (s) => { s.slow = 0.65; }),
        up('Brittle Frost', 650, 'Each puff pops a layer (not iron).', (s) => { s.dmg = 1; }),
        up('Blizzard', 1500, 'Bigger, faster and colder.', (s) => { s.range += 40; s.rate *= 0.6; s.slow = 0.75; }),
        up('Ice Age', 5200, 'Each puff does 3 damage and almost stops jellies.', (s) => { s.dmg = 3; s.slow = 0.85; s.rate *= 0.6; }),
      ],
      [
        up('Wide Cloud', 250, 'Covers 30 more path.', (s) => { s.range += 30; }),
        up('Long Freeze', 300, 'Jellies stay slow for longer.', (s) => { s.slowTime = 3; }),
        up('Permafrost', 1200, 'Slows bosses all the way, too.', (s) => { s.bossSlow = true; s.range += 15; }),
        up('Frostbite', 3500, 'Chilled jellies take 1 extra damage from every hit.', (s) => { s.brittle = true; }),
      ],
    ],
  },
  {
    id: 'crab', name: 'Boom Crab', icon: '🦀', cost: 550, r: 19, role: 'attack',
    desc: 'Lobs bombs that pop a whole crowd at once. Breaks iron.',
    base: { range: 175, rate: 1.6, pierce: 14, type: 'blast', splash: 46, speed: 0 },
    paths: [
      [
        up('Bigger Bombs', 420, 'Bigger blast, hits up to 24.', (s) => { s.splash = 62; s.pierce = 24; }),
        up('Heavy Shells', 950, 'Bombs do 2 more damage.', (s) => { s.dmg += 2; }),
        up('Cluster Shells', 2300, 'Each bomb bursts into 4 more.', (s) => { s.cluster = 4; }),
        up('Mega Bomb', 8000, 'Huge blasts that do 6 more damage.', (s) => { s.dmg += 6; s.splash = 90; s.pierce = 60; }),
      ],
      [
        up('Quick Reload', 360, 'Throws 40% faster.', (s) => { s.rate *= 0.7; }),
        up('Rangefinder', 300, 'Throws 70 further.', (s) => { s.range += 70; }),
        up('Boss Buster', 1600, 'Four times the damage to bosses.', (s) => { s.bossMul = 4; }),
        up('Wobbler Wrecker', 6500, 'Ten times the damage to bosses, and faster.', (s) => { s.bossMul = 10; s.rate *= 0.6; }),
      ],
    ],
  },
  {
    id: 'dragon', name: 'Chili Dragon', icon: '🐉', cost: 650, r: 19, role: 'attack',
    desc: 'Breathes short bursts of fire over everything in front of it. Breaks iron.',
    base: { range: 90, rate: 0.4, pierce: 5, type: 'fire', cone: 0.45 },
    paths: [
      [
        up('Hotter Breath', 400, 'Each burst hits 4 more.', (s) => { s.pierce += 4; }),
        up('Wide Flames', 700, 'A wider, longer flame.', (s) => { s.cone = 0.75; s.range += 15; }),
        up('Blue Flame', 2200, 'Does 2 more damage.', (s) => { s.dmg += 2; }),
        up('Ancient Dragon', 8000, 'Does 3 more damage, reaches 40 further, hits 10 more.', (s) => { s.dmg += 3; s.range += 40; s.pierce += 10; }),
      ],
      [
        up('Quick Puffs', 350, 'Breathes 35% faster.', (s) => { s.rate *= 0.75; }),
        up('Lingering Burn', 900, 'Jellies keep burning for 2 seconds.', (s) => { s.burnDmg = 1; s.burnTime = 2; }),
        up('Smoke Clouds', 1500, 'Smoke slows jellies down.', (s) => { s.hitSlow = 0.35; }),
        up('Phoenix', 6500, 'A fierce burn that lasts, and much faster fire.', (s) => { s.burnDmg = 3; s.burnTime = 4; s.rate *= 0.6; }),
      ],
    ],
  },
  {
    id: 'orb', name: 'Storm Orb', icon: '🔮', cost: 600, r: 18, role: 'attack',
    desc: 'Lightning that jumps from jelly to jelly. Breaks iron.',
    base: { range: 130, rate: 1.1, type: 'energy', chain: 4, jump: 80 },
    paths: [
      [
        up('Long Arc', 350, 'Jumps to 7 jellies.', (s) => { s.chain = 7; }),
        up('Storm Arc', 950, 'Jumps to 12, further apart.', (s) => { s.chain = 12; s.jump = 110; }),
        up('Thunderhead', 2600, 'Does 2 more damage, much faster.', (s) => { s.dmg += 2; s.rate *= 0.6; }),
        up('Tempest', 9000, 'Jumps to 25 jellies, 4 more damage.', (s) => { s.chain = 25; s.dmg += 4; }),
      ],
      [
        up('Fast Charge', 300, 'Zaps 40% faster.', (s) => { s.rate *= 0.7; }),
        up('Overcharge', 700, 'Each zap does 1 more damage.', (s) => { s.dmg += 1; }),
        up('Twin Bolts', 1800, 'Two bolts at once, reaches 30 further.', (s) => { s.count = 2; s.range += 30; }),
        up('Ball Lightning', 5000, 'Four bolts at once, and faster.', (s) => { s.count = 4; s.rate *= 0.7; }),
      ],
    ],
  },
  {
    id: 'owl', name: 'Sniper Owl', icon: '🦉', cost: 400, r: 18, role: 'attack',
    desc: 'Sees the whole map and never misses. Slow, but hits hard.',
    base: { range: 9999, rate: 2, dmg: 2 },
    paths: [
      [
        up('Steel Talons', 380, 'Does 4 damage and breaks iron.', (s) => { s.dmg = 4; s.type = 'heavy'; }),
        up('Deadeye', 1200, 'Does 8 damage.', (s) => { s.dmg = 8; }),
        up('Giant Slayer', 3200, 'Does 18, double to bosses.', (s) => { s.dmg = 18; s.bossMul = 2; }),
        up('Night Hunter', 9000, 'Does 50, triple to bosses.', (s) => { s.dmg = 50; s.bossMul = 3; }),
      ],
      [
        up('Sharp Eyes', 300, 'Shoots 50% faster.', (s) => { s.rate *= 0.65; }),
        up('Quick Wings', 1000, 'Shoots twice as fast again.', (s) => { s.rate *= 0.5; }),
        up('Shrapnel', 2200, 'Each shot bursts and pops jellies around it.', (s) => { s.shrapnel = 40; }),
        up('Owl Squad', 4500, 'Shoots really, really fast.', (s) => { s.rate *= 0.4; }),
      ],
    ],
  },
  {
    id: 'turtle', name: 'Wise Turtle', icon: '🐢', cost: 500, r: 19, role: 'support',
    desc: 'Pops nothing, but makes towers around it better. Towers in range see 10% further and can see Ghost jellies.',
    base: { range: 150, rate: 0, dmg: 0, buffRange: 0.1, buffGhost: true },
    paths: [
      [
        up('Sharp Lessons', 400, 'Towers in range pop 1 more with each shot.', (s) => { s.buffPierce = 1; }),
        up('Iron Lessons', 1500, 'Towers in range can break iron.', (s) => { s.buffIron = true; }),
        up('Elder Wisdom', 3000, 'Towers in range do 1 more damage.', (s) => { s.buffDmg = 1; }),
        up('Grand Master', 9000, 'Towers in range shoot 30% faster and pop 3 more.', (s) => { s.buffRate = Math.max(s.buffRate, 0.3); s.buffPierce = 3; }),
      ],
      [
        up('Far Sight', 300, 'Towers in range see 20% further.', (s) => { s.buffRange = 0.2; }),
        up('Big Shell', 500, 'The turtle helps towers 40 further away.', (s) => { s.range += 40; }),
        up('Rally', 1200, 'Towers in range shoot 15% faster.', (s) => { s.buffRate = Math.max(s.buffRate, 0.15); }),
        up('War Drum', 4000, 'Towers in range shoot 30% faster and see 30% further.', (s) => { s.buffRate = Math.max(s.buffRate, 0.3); s.buffRange = 0.3; }),
      ],
    ],
  },
  {
    id: 'tree', name: 'Sun Tree', icon: '🌳', cost: 800, r: 20, role: 'money',
    desc: 'Grows 75 coins at the end of every round. Path 2 makes nearby towers shoot faster instead.',
    base: { range: 140, rate: 0, dmg: 0, income: 75 },
    paths: [
      [
        up('Fruit Bowl', 450, '+40 coins each round.', (s) => { s.income += 40; }),
        up('Big Harvest', 1100, '+90 more each round.', (s) => { s.income += 90; }),
        up('Golden Apples', 2600, '+200 more each round.', (s) => { s.income += 200; }),
        up('World Tree', 7000, '+500 more each round.', (s) => { s.income += 500; }),
      ],
      [
        up('Sunbeam', 400, 'Towers in range shoot 15% faster.', (s) => { s.buffRate = 0.15; }),
        up('Bright Sun', 900, 'Towers in range shoot 25% faster.', (s) => { s.buffRate = 0.25; }),
        up('Midsummer', 2000, '35% faster, and reaches 40 further.', (s) => { s.buffRate = 0.35; s.range += 40; }),
        up('Solar Flare', 6000, 'Towers in range shoot 50% faster.', (s) => { s.buffRate = 0.5; }),
      ],
    ],
  },
  {
    id: 'hamster', name: 'Coin Hamster', icon: '🐹', cost: 700, r: 18, role: 'money',
    desc: 'Digs up 4 bags of 20 coins during each round. Tap them to pick them up (they pick themselves up after a few seconds).',
    base: { range: 160, rate: 0, dmg: 0, coins: 4, coinValue: 20 },
    paths: [
      [
        up('More Digging', 400, '6 bags a round.', (s) => { s.coins = 6; }),
        up('Fat Bags', 900, 'Bags are worth 30.', (s) => { s.coinValue = 30; }),
        up('Gold Rush', 2500, '10 bags of 40.', (s) => { s.coins = 10; s.coinValue = 40; }),
        up('Treasure Hoard', 7000, '16 bags of 60.', (s) => { s.coins = 16; s.coinValue = 60; }),
      ],
      [
        up('Magnet Paws', 300, 'Bags go straight to your coins.', (s) => { s.magnet = true; }),
        up('Lucky Hamster', 800, '1 bag in 6 is worth five times as much.', (s) => { s.lucky = 1 / 6; }),
        up('Pop Bounty', 1500, '+1 coin for every jelly popped in range.', (s) => { s.bounty = 1; }),
        up('Bounty Hunter', 4500, '+3 coins for every jelly popped in range.', (s) => { s.bounty = 3; s.range += 40; }),
      ],
    ],
  },
  {
    id: 'piggy', name: 'Piggy Bank', icon: '🐷', cost: 500, r: 18, role: 'money',
    desc: 'Pays interest: 5% of your coins at the end of each round (up to 75). Saving pays!',
    base: { range: 0, rate: 0, dmg: 0, interest: 0.05, interestCap: 75 },
    paths: [
      [
        up('Better Rate', 400, '8% interest.', (s) => { s.interest = 0.08; }),
        up('Compound', 1200, '12% interest.', (s) => { s.interest = 0.12; }),
        up('Investment Bank', 4000, '18% interest.', (s) => { s.interest = 0.18; }),
        up('Stock Market', 9000, '25% interest.', (s) => { s.interest = 0.25; }),
      ],
      [
        up('Bigger Piggy', 300, 'Pays up to 150.', (s) => { s.interestCap = 150; }),
        up('Vault', 900, 'Pays up to 350.', (s) => { s.interestCap = 350; }),
        up('Treasury', 2500, 'Pays up to 800, plus 50 every round.', (s) => { s.interestCap = 800; s.income += 50; }),
        up('Gold Reserve', 6000, 'Pays up to 2000, plus 150 every round.', (s) => { s.interestCap = 2000; s.income += 150; }),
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

export const breaksIron = (s: Stats) => s.type !== 'sharp' && s.type !== 'cold';

/** A short line of numbers for a tower. */
export function statLine(id: TowerId, s: Stats): string[] {
  const def = TOWER[id];
  const out: string[] = [];
  if (def.role === 'money') {
    if (s.income) out.push(`+${s.income} coins a round`);
    if (s.interest) out.push(`${Math.round(s.interest * 100)}% interest, up to ${s.interestCap}`);
    if (s.coins) out.push(`${s.coins} bags of ${s.coinValue}`);
    if (s.bounty) out.push(`+${s.bounty} per pop nearby`);
    if (s.buffRate) out.push(`towers nearby ${Math.round(s.buffRate * 100)}% faster`);
    return out;
  }
  if (def.role === 'support') {
    if (s.buffRange) out.push(`+${Math.round(s.buffRange * 100)}% range`);
    if (s.buffRate) out.push(`${Math.round(s.buffRate * 100)}% faster`);
    if (s.buffPierce) out.push(`+${s.buffPierce} pops`);
    if (s.buffDmg) out.push(`+${s.buffDmg} damage`);
    if (s.buffIron) out.push('breaks iron');
    if (s.buffGhost) out.push('sees ghosts');
    return out;
  }
  if (s.range < 2000) out.push(`range ${Math.round(s.range)}`);
  else out.push('whole map');
  out.push(`${(1 / s.rate).toFixed(s.rate > 1 ? 1 : 1)} a sec${s.count > 1 ? ` ×${s.count}` : ''}`);
  if (s.dmg) out.push(`${s.dmg} damage`);
  if (id === 'frost') out.push(`slows ${Math.round(s.slow * 100)}%`);
  else if (id === 'orb') out.push(`jumps ${s.chain}`);
  else if (id !== 'owl') out.push(`pops ${s.pierce}`);
  out.push(breaksIron(s) ? 'breaks iron' : 'not iron');
  if (s.seeGhost || id === 'owl' || id === 'orb') out.push('sees ghosts');
  return out;
}

// ── Maps ───────────────────────────────────────────────────────

export type ThemeId = 'meadow' | 'canyon' | 'glacier' | 'beach' | 'lava' | 'night' | 'candy' | 'autumn';
export interface Theme {
  name: string;
  ground: [string, string];
  path: [string, string]; // edge, middle
  deco: string[];
}
export const THEMES: Record<ThemeId, Theme> = {
  meadow: { name: 'Meadow', ground: ['#7ccf5b', '#69bd4a'], path: ['#c99a5c', '#e8c48c'], deco: ['🌼', '🌷', '🍄', '🌿'] },
  canyon: { name: 'Desert', ground: ['#e6b06e', '#d79c58'], path: ['#9c6a3d', '#c08a55'], deco: ['🌵', '🪨', '🦴', '🌾'] },
  glacier: { name: 'Snow', ground: ['#e8f4fb', '#d3e8f4'], path: ['#7fb0cc', '#a9d0e6'], deco: ['❄️', '⛄', '🌲', '🧊'] },
  beach: { name: 'Beach', ground: ['#f3dca0', '#ead08a'], path: ['#3e9fd0', '#6cc4ea'], deco: ['🐚', '🌴', '🦀', '⭐'] },
  lava: { name: 'Volcano', ground: ['#4a3a3a', '#3d2f30'], path: ['#c9431d', '#ff7a2a'], deco: ['🔥', '🪨', '💀', '🌋'] },
  night: { name: 'Night', ground: ['#2b3a5c', '#24314f'], path: ['#5a6a90', '#7b8bb3'], deco: ['🍄', '✨', '🌙', '🦉'] },
  candy: { name: 'Candy', ground: ['#ffd6ec', '#fbc3e0'], path: ['#b67bd8', '#e0b3ff'], deco: ['🍭', '🍬', '🧁', '🍩'] },
  autumn: { name: 'Autumn', ground: ['#c9a04a', '#b88f3c'], path: ['#7b5230', '#a06c40'], deco: ['🍂', '🍁', '🎃', '🌰'] },
};
export const THEME_IDS = Object.keys(THEMES) as ThemeId[];

export type Level = 'Easy' | 'Medium' | 'Hard' | 'Expert' | 'Custom';
export type Pt = [number, number];
export interface MapDef {
  id: string;
  name: string;
  level: Level;
  theme: ThemeId;
  paths: Pt[][]; // jellies take turns on each path
  custom?: boolean;
}

export const MAPS: MapDef[] = [
  {
    id: 'meadow', name: 'Meadow', level: 'Easy', theme: 'meadow',
    paths: [[[-40, 100], [200, 100], [200, 480], [420, 480], [420, 160], [640, 160], [640, 440], [860, 440], [860, 270], [1040, 270]]],
  },
  {
    id: 'orchard', name: 'Autumn Lane', level: 'Easy', theme: 'autumn',
    paths: [[[-40, 520], [120, 520], [120, 80], [300, 80], [300, 300], [480, 300], [480, 80], [660, 80], [660, 520], [880, 520], [880, 120], [1040, 120]]],
  },
  {
    id: 'canyon', name: 'Canyon', level: 'Medium', theme: 'canyon',
    paths: [[[-40, 300], [150, 300], [150, 90], [350, 90], [350, 510], [540, 510], [540, 90], [740, 90], [740, 420], [1040, 420]]],
  },
  {
    id: 'crossroads', name: 'Crossroads', level: 'Medium', theme: 'night',
    paths: [[[500, -40], [500, 460], [180, 460], [180, 140], [820, 140], [820, 460], [600, 460], [600, 640]]],
  },
  {
    id: 'lagoon', name: 'Lagoon', level: 'Medium', theme: 'beach',
    paths: [
      [[-40, 120], [300, 120], [300, 260], [700, 260], [700, 120], [1040, 120]],
      [[-40, 480], [300, 480], [300, 360], [700, 360], [700, 480], [1040, 480]],
    ],
  },
  {
    id: 'volcano', name: 'Volcano', level: 'Hard', theme: 'lava',
    paths: [[[-40, 300], [250, 300], [250, 120], [500, 120], [500, 480], [750, 480], [750, 300], [1040, 300]]],
  },
  {
    id: 'glacier', name: 'Glacier', level: 'Hard', theme: 'glacier',
    paths: [[[-40, 160], [330, 160], [330, 450], [680, 450], [680, 160], [1040, 160]]],
  },
  {
    id: 'spiral', name: 'Candy Spiral', level: 'Expert', theme: 'candy',
    paths: [
      [[-40, 60], [940, 60], [940, 540], [60, 540], [60, 160], [820, 160], [820, 440], [200, 440], [200, 280], [560, 280]],
    ],
  },
  {
    id: 'twin', name: 'Two Rivers', level: 'Expert', theme: 'glacier',
    paths: [
      [[-40, 200], [620, 200], [620, 640]],
      [[1040, 400], [380, 400], [380, -40]],
    ],
  },
];

export type Difficulty = 'easy' | 'normal' | 'hard';
export const DIFF: Record<Difficulty, { name: string; lives: number; costMul: number; cash: number }> = {
  easy: { name: 'Easy', lives: 150, costMul: 0.85, cash: 700 },
  normal: { name: 'Normal', lives: 100, costMul: 1, cash: 650 },
  hard: { name: 'Hard', lives: 40, costMul: 1.15, cash: 600 },
};
export const priceOf = (base: number, diff: Difficulty) => Math.round((base * DIFF[diff].costMul) / 5) * 5;

export type Mode = 'standard' | 'run' | 'speedy' | 'sudden' | 'nomoney' | 'double';
export const MODES: Record<Mode, { name: string; about: string }> = {
  standard: { name: 'Standard', about: 'The normal game.' },
  run: { name: '🍓 Jam Run', about: 'A different game every time: start with 3 random towers. Every 5 rounds pick a card: a new tower, a relic, or a curse that pays.' },
  speedy: { name: 'Speedy', about: 'Every jelly moves 30% faster.' },
  sudden: { name: 'One Life', about: 'A single jelly getting through ends the game.' },
  nomoney: { name: 'No Money Towers', about: 'No Sun Trees, Hamsters or Piggy Banks. Bigger end-of-round bonus.' },
  double: { name: 'Double Trouble', about: 'Twice as many jellies every round.' },
};
export const MODE_IDS = Object.keys(MODES) as Mode[];

export const WIN_ROUND = 40;
