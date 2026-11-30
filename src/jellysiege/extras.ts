// Jelly Siege extras: jam spells, tower combos, star perks, weather, and the Jam Run cards.
import { breaksIron, MAPS, type Role, type Stats, type TowerId } from './data';
import { mulberry32 } from './rounds';

// ── Jam spells ─────────────────────────────────────────────────

export type SpellId = 'rush' | 'spoon' | 'toffee';
export interface SpellDef { name: string; icon: string; cost: number; cd: number; aim: boolean; desc: string }
export const SPELLS: Record<SpellId, SpellDef> = {
  rush: { name: 'Sugar Rush', icon: '🍬', cost: 2, cd: 25, aim: false, desc: 'Every tower shoots twice as fast for 6 seconds.' },
  spoon: { name: 'Big Spoon', icon: '🥄', cost: 3, cd: 20, aim: true, desc: 'Scoops up a circle of jellies: 8 damage to each one, iron too. Bosses take 80.' },
  toffee: { name: 'Toffee Puddle', icon: '🍯', cost: 2, cd: 15, aim: true, desc: 'Pours sticky toffee on the path. Jellies crawl through it at a quarter speed for 8 seconds.' },
};
export const SPELL_IDS = Object.keys(SPELLS) as SpellId[];
export const SPOON_R = 90;
export const TOFFEE_R = 70;
export const JAM_MAX = 9;
/** Chance a pop drops a jam jar in round n. */
export const jamChance = (n: number) => 1 / (40 + 4 * n);

// ── Combos: two towers side by side ────────────────────────────

export interface Combo {
  id: string;
  a: TowerId;
  b: TowerId;
  name: string;
  icon: string;
  desc: string;
  apply: (who: TowerId, e: Stats) => void;
}
export const COMBO_GAP = 45; // how far apart the edges can be
export const COMBOS: Combo[] = [
  {
    id: 'icedarts', a: 'frog', b: 'frost', name: 'Ice Darts', icon: '🧊', desc: "The Frog's darts slow jellies down, and the Snow Cloud reaches 15 further.",
    apply: (w, e) => { if (w === 'frog') e.hitSlow = Math.max(e.hitSlow, 0.3); else e.range += 15; },
  },
  {
    id: 'steam', a: 'crab', b: 'dragon', name: 'Steam Bombs', icon: '♨️', desc: "The Crab's bombs set jellies on fire, and the Dragon's flames hit 3 more.",
    apply: (w, e) => { if (w === 'crab') { e.burnDmg = Math.max(e.burnDmg, 1); e.burnTime = Math.max(e.burnTime, 2); } else e.pierce += 3; },
  },
  {
    id: 'honey', a: 'bee', b: 'tree', name: 'Honey Money', icon: '🍯', desc: 'Every jelly popped near the Bee Hive pays 1 coin, and the Sun Tree grows 25 more a round.',
    apply: (w, e) => { if (w === 'bee') e.bounty += 1; else e.income += 25; },
  },
  {
    id: 'stormeye', a: 'orb', b: 'owl', name: 'Storm Eye', icon: '⚡', desc: "Lightning jumps 3 more times, and the Owl's shots burst on impact.",
    apply: (w, e) => { if (w === 'orb') e.chain += 3; else e.shrapnel = Math.max(e.shrapnel, 30); },
  },
  {
    id: 'bramble', a: 'cactus', b: 'snail', name: 'Bramble Patch', icon: '🌿', desc: 'Cactus spikes pop 1 more each, and thorn piles pop 4 more.',
    apply: (w, e) => { e.pierce += w === 'cactus' ? 1 : 4; },
  },
  {
    id: 'shelltoss', a: 'roo', b: 'turtle', name: 'Shell Toss', icon: '🐚', desc: 'The Roo throws an extra boomerang. The Turtle lends it a shell.',
    apply: (w, e) => { if (w === 'roo') { e.count += 1; e.spread = Math.max(e.spread, 0.4); } },
  },
  {
    id: 'savings', a: 'hamster', b: 'piggy', name: 'Savings Plan', icon: '🏦', desc: 'The Hamster digs 2 more bags a round, and the Piggy Bank pays up to 100 more.',
    apply: (w, e) => { if (w === 'hamster') e.coins += 2; else e.interestCap += 100; },
  },
  {
    id: 'static', a: 'orb', b: 'frost', name: 'Static Snow', icon: '🌨️', desc: 'Snow Cloud puffs crackle: each one pops a layer, iron too. Lightning jumps 20 further.',
    apply: (w, e) => { if (w === 'frost') { e.dmg = Math.max(e.dmg, 1); e.type = 'energy'; } else e.jump += 20; },
  },
];

// ── Stars and perks ────────────────────────────────────────────

export type PerkId = 'keen' | 'quick' | 'sharp' | 'heavy' | 'hunter' | 'ironbite' | 'golden' | 'lucky' | 'thrifty';
export interface PerkDef { name: string; icon: string; desc: string; role: 'attack' | 'money'; apply: (e: Stats) => void; ok?: (e: Stats) => boolean }
export const PERKS: Record<PerkId, PerkDef> = {
  keen: { name: 'Keen Eyes', icon: '👁️', desc: 'Sees 12% further.', role: 'attack', apply: (e) => { if (e.range < 2000) e.range *= 1.12; }, ok: (e) => e.range < 2000 },
  quick: { name: 'Quick Paws', icon: '💨', desc: 'Shoots 12% faster.', role: 'attack', apply: (e) => { e.rate /= 1.12; } },
  sharp: { name: 'Sharp Edges', icon: '🔪', desc: 'Each shot pops 1 more.', role: 'attack', apply: (e) => { e.pierce += 1; if (e.chain) e.chain += 1; } },
  heavy: { name: 'Heavy Hitter', icon: '🔨', desc: 'Does 1 more damage.', role: 'attack', apply: (e) => { if (e.dmg > 0) e.dmg += 1; }, ok: (e) => e.dmg > 0 },
  hunter: { name: 'Boss Hunter', icon: '🎯', desc: 'Does 50% more damage to bosses.', role: 'attack', apply: (e) => { e.bossMul *= 1.5; } },
  ironbite: { name: 'Iron Bite', icon: '⛓️', desc: 'Breaks iron.', role: 'attack', apply: (e) => { if (!breaksIron(e)) e.type = 'heavy'; }, ok: (e) => !breaksIron(e) && e.type !== 'cold' },
  golden: { name: 'Golden Touch', icon: '✨', desc: 'Makes 25% more money.', role: 'money', apply: (e) => { e.income = Math.round(e.income * 1.25); e.coinValue = Math.round(e.coinValue * 1.25); e.interestCap = Math.round(e.interestCap * 1.25); e.bounty = Math.ceil(e.bounty * 1.25); } },
  lucky: { name: 'Four-Leaf', icon: '🍀', desc: 'Coin bags have an extra 1 in 8 chance to be worth five times as much. Others: +10 a round.', role: 'money', apply: (e) => { if (e.coins) e.lucky += 0.125; else e.income += 10; } },
  thrifty: { name: 'Thrifty', icon: '🧾', desc: 'Sells back for everything you spent on it.', role: 'money', apply: () => {} },
};
/** Pops (attack) or coins earned (money) for each star. */
export const STAR_AT: Record<'attack' | 'money', number[]> = { attack: [150, 600, 2000], money: [400, 1500, 5000] };
export const MAX_STARS = 3;

export function perkChoices(role: Role, id: number, star: number, owned: PerkId[], e: Stats): PerkId[] {
  if (role === 'support') return [];
  const pool = (Object.keys(PERKS) as PerkId[]).filter((p) => PERKS[p].role === role && !owned.includes(p) && (PERKS[p].ok?.(e) ?? true));
  const rng = mulberry32(id * 131 + star * 17);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, 2);
}

// ── Weather ────────────────────────────────────────────────────

export type WeatherId = 'clear' | 'rain' | 'snow' | 'night' | 'heat';
export type WeatherPick = WeatherId | 'changing';
export const WEATHER: Record<WeatherId, { name: string; icon: string; about: string }> = {
  clear: { name: 'Clear', icon: '☀️', about: 'Nothing special.' },
  rain: { name: 'Rain', icon: '🌧️', about: 'Fire does half damage and burns go out quicker.' },
  snow: { name: 'Snow', icon: '❄️', about: 'Everything is slower: jellies move 15% slower, towers shoot 15% slower.' },
  night: { name: 'Night', icon: '🌙', about: 'Towers see 30% less far, unless a Sniper Owl is nearby to keep watch.' },
  heat: { name: 'Heatwave', icon: '🔥', about: 'Fire does 1 more damage, but frost only slows half as much.' },
};
export const WEATHER_PICKS: WeatherPick[] = ['clear', 'rain', 'snow', 'night', 'heat', 'changing'];
export const OWL_WATCH = 180;
/** The weather for round n when it keeps changing: a new one every 5 rounds. */
export function weatherFor(pick: WeatherPick, n: number, seed: number): WeatherId {
  if (pick !== 'changing') return pick;
  const opts: WeatherId[] = ['clear', 'rain', 'snow', 'night', 'heat'];
  const block = Math.floor((n - 1) / 5);
  if (block === 0) return 'clear';
  return opts[Math.floor(mulberry32(seed * 31 + block * 7)() * opts.length)];
}

// ── Jam Run: relics, curses and cards ──────────────────────────

export type RelicId =
  | 'whetstone' | 'coffee' | 'jamjar' | 'matchmaker' | 'coupon' | 'hotice' | 'steeltips' | 'purse' | 'spare' | 'pennies' | 'rainyday' | 'sugarcube';
export type CurseId = 'sugarhigh' | 'inflation' | 'fog' | 'leaky' | 'stingy';
export const RELICS: Record<RelicId, { name: string; icon: string; desc: string }> = {
  whetstone: { name: 'Whetstone', icon: '⚔️', desc: 'Every attack tower pops 1 more with each shot.' },
  coffee: { name: 'Coffee Beans', icon: '☕', desc: 'Every tower shoots 10% faster.' },
  jamjar: { name: 'Big Jam Jar', icon: '🥫', desc: 'Twice as much jam drops.' },
  matchmaker: { name: 'Matchmaker', icon: '💞', desc: 'Combos work from twice as far apart.' },
  coupon: { name: 'Coupon Book', icon: '🎟️', desc: 'Towers and upgrades cost 10% less.' },
  hotice: { name: 'Hot Ice', icon: '🌶️', desc: 'Fire hits also slow jellies down.' },
  steeltips: { name: 'Steel Tips', icon: '🗡️', desc: 'Darts, spikes and other sharp hits break iron.' },
  purse: { name: 'Fat Purse', icon: '👛', desc: 'Money towers make 25% more.' },
  spare: { name: 'Spare Lives', icon: '💖', desc: '+50 lives, right now.' },
  pennies: { name: 'Pop Pennies', icon: '💲', desc: '+1 coin for every 4 jellies popped.' },
  rainyday: { name: 'Rainy Day Fund', icon: '☂️', desc: 'At the end of each round, +5% of your coins (up to 150).' },
  sugarcube: { name: 'Sugar Cube', icon: '🍥', desc: 'Spells are ready again twice as fast, and you get 2 jam now.' },
};
export const CURSES: Record<CurseId, { name: string; icon: string; desc: string }> = {
  sugarhigh: { name: 'Sugar High', icon: '🍭', desc: 'Jellies move 10% faster.' },
  inflation: { name: 'Inflation', icon: '📈', desc: 'Towers and upgrades cost 15% more.' },
  fog: { name: 'Fog', icon: '🌫️', desc: 'Towers see 10% less far.' },
  leaky: { name: 'Leaky Walls', icon: '🕳️', desc: 'Jellies that get through cost 50% more lives.' },
  stingy: { name: 'Stingy', icon: '🧛', desc: 'The end-of-round bonus is halved.' },
};
export type Card = { kind: 'tower'; id: TowerId } | { kind: 'relic'; id: RelicId } | { kind: 'curse'; id: CurseId; pay: number };
export interface Run {
  pool: TowerId[];
  relics: RelicId[];
  curses: CurseId[];
  offer: Card[] | null;
}
export const CARD_EVERY = 5;
export const cursePay = (round: number) => 400 + round * 30;

const STARTERS: TowerId[] = ['frog', 'cactus', 'roo', 'bee', 'snail'];
export function newRun(seed: number, all: TowerId[], attack: TowerId[]): Run {
  const rng = mulberry32(seed * 977 + 5);
  const pick = <T,>(xs: T[]) => xs[Math.floor(rng() * xs.length)];
  const pool: TowerId[] = [pick(STARTERS)];
  while (pool.length < 3) {
    const t = pool.length === 1 ? pick(attack) : pick(all);
    if (!pool.includes(t)) pool.push(t);
  }
  return { pool, relics: [], curses: [], offer: null };
}

export function makeOffer(run: Run, seed: number, round: number, all: TowerId[]): Card[] {
  const rng = mulberry32(seed * 613 + round * 41);
  const pick = <T,>(xs: T[]) => xs[Math.floor(rng() * xs.length)];
  const out: Card[] = [];
  const towers = all.filter((t) => !run.pool.includes(t));
  const relics = (Object.keys(RELICS) as RelicId[]).filter((r) => !run.relics.includes(r) || r === 'spare');
  const curses = (Object.keys(CURSES) as CurseId[]).filter((c) => !run.curses.includes(c));
  if (towers.length) out.push({ kind: 'tower', id: pick(towers) });
  const r1 = pick(relics);
  out.push({ kind: 'relic', id: r1 });
  if (curses.length) out.push({ kind: 'curse', id: pick(curses), pay: cursePay(round) });
  else {
    const rest = relics.filter((r) => r !== r1);
    if (rest.length) out.push({ kind: 'relic', id: pick(rest) });
  }
  return out;
}

// ── Daily Jelly ────────────────────────────────────────────────

export interface Daily { date: string; seed: number; map: string; mode: 'standard' | 'run' | 'speedy' | 'double' | 'nomoney'; weather: WeatherPick }
export function todayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function dailyFor(date: string): Daily {
  let h = 2166136261;
  for (const ch of date) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const rng = mulberry32(h);
  const modes: Daily['mode'][] = ['standard', 'run', 'speedy', 'double', 'nomoney', 'run'];
  const weather: WeatherPick[] = ['clear', 'rain', 'snow', 'night', 'heat', 'changing'];
  return {
    date, seed: (h % 100000) + 1, map: MAPS[Math.floor(rng() * MAPS.length)].id, mode: modes[Math.floor(rng() * modes.length)], weather: weather[Math.floor(rng() * weather.length)],
  };
}
/** Days in a row played, counting back from today (or yesterday, if today isn't played yet). */
export function streak(played: Record<string, number>, today = new Date()): number {
  const d = new Date(today);
  if (played[todayKey(d)] === undefined) d.setDate(d.getDate() - 1);
  let n = 0;
  while (played[todayKey(d)] !== undefined) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}
