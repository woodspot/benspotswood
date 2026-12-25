// Every number and name in Underfoot. One cell is about one ant long; the simulation runs ten ticks a second.
export const W = 96;            // cells across the slab
export const ND = 46;           // rows of soil under the meadow
export const MD = 72;           // rows of meadow behind the cut face
export const FRONT = 2;         // the first walkable meadow row; the tunnels are this deep behind the cut
export const HZ = 10;
export const DAY = 180 * HZ;    // ticks in a day
export const DUSK = 0.68;       // share of the day that is light

export type RoomKind = 'royal' | 'nursery' | 'larder' | 'garden' | 'barracks' | 'barn' | 'perfume' | 'hall';
export interface RoomDef { name: string; rx: number; ry: number; nectar: number; protein: number; space: number; what: string; where: string; glow: [number, number, number] }
export const ROOMS: Record<RoomKind, RoomDef> = {
  royal: { name: 'Royal chamber', rx: 5, ry: 3, nectar: 0, protein: 0, space: 26, what: 'The queen lives here and lays every egg.', where: '', glow: [1.0, 0.62, 0.24] },
  nursery: { name: 'Nursery', rx: 5, ry: 2.6, nectar: 15, protein: 0, space: 14, what: 'Room for 10 more young, and the queen lays faster.', where: 'Warmest near the surface: young grow up to 40% faster there.', glow: [1.0, 0.5, 0.42] },
  larder: { name: 'Larder', rx: 4.6, ry: 2.6, nectar: 20, protein: 0, space: 10, what: 'Holds 120 more nectar and protein.', where: 'Keep it off the lowest tunnels, where rain collects.', glow: [1.0, 0.66, 0.16] },
  garden: { name: 'Fungus garden', rx: 5, ry: 2.8, nectar: 25, protein: 20, space: 10, what: 'Grows food by itself, day and night, but slowly in winter.', where: 'Loves the damp: up to twice the food when it is deep.', glow: [0.24, 0.85, 0.8] },
  barracks: { name: 'Barracks', rx: 4.6, ry: 2.6, nectar: 30, protein: 25, space: 22, what: 'Soldiers heal here, and each barracks makes them hit 10% harder.', where: 'Close to an entrance, so they arrive in time.', glow: [1.0, 0.34, 0.2] },
  barn: { name: 'Aphid barn', rx: 4.8, ry: 2.6, nectar: 35, protein: 15, space: 10, what: 'Aphids drink from the roots and give nectar, and a little even in winter.', where: 'Beside roots. The more roots around it, the more it gives. Three at most.', glow: [0.55, 0.95, 0.35] },
  perfume: { name: 'Scent chamber', rx: 4, ry: 2.4, nectar: 30, protein: 30, space: 10, what: 'Holds 30 more scent, and all scent comes back a third faster.', where: 'Anywhere.', glow: [0.72, 0.5, 1.0] },
  hall: { name: 'Flight hall', rx: 6.4, ry: 3.4, nectar: 80, protein: 80, space: 10, what: 'Raise five winged princesses here, one at a time, then let them fly in spring. That wins the game.', where: 'Anywhere safe.', glow: [0.72, 0.55, 1.0] },
};
export const BUILDABLE: RoomKind[] = ['nursery', 'larder', 'garden', 'barn', 'barracks', 'perfume', 'hall'];
/** Each finished chamber can be improved once, one way or the other. */
export const UP_COST = 45, UP_TIME = 25;
export const UPS: Partial<Record<RoomKind, [{ name: string; what: string }, { name: string; what: string }]>> = {
  royal: [{ name: 'Royal jelly', what: 'The queen lays 25% faster.' }, { name: 'Deep throne', what: 'The queen can take twice as much, and there is room for 25 more ants.' }],
  nursery: [{ name: 'Feather beds', what: 'Young grow 45% faster here.' }, { name: 'Second shelf', what: 'Six more places for young.' }],
  larder: [{ name: 'Living honeypots', what: 'Holds 200 more nectar.' }, { name: 'Dry shelves', what: 'Holds 90 more of both, and flooding spoils nothing.' }],
  garden: [{ name: 'Leaf beds', what: 'Twice the nectar.' }, { name: 'Fruiting beds', what: 'Two and a half times the protein.' }],
  barracks: [{ name: 'Wrestling floor', what: 'All soldiers hit 15% harder.' }, { name: 'Plate room', what: 'New soldiers are 30% tougher, and soldiers heal twice as fast.' }],
  barn: [{ name: 'Fat aphids', what: 'Half as much nectar again.' }, { name: 'Milking floor', what: 'Gives protein too.' }],
  perfume: [{ name: 'Rally drums', what: 'Rally costs half as much.' }, { name: 'Far call', what: 'Gather lasts twice as long.' }],
};
export const HALL_AT = 150;      // ants needed before a flight hall can be dug
export const PRINCESSES = 5;
export const PRINCESS_COST = 80; // of each food

export type Food = 'nectar' | 'protein';
export const EGG = { worker: 6, soldier: 12 }, GROW = { worker: 32 * HZ, soldier: 46 * HZ, princess: 75 * HZ };
export const EATS = 0.014;     // nectar per ant per second
export const SCENT_COST = { gather: 18, rally: 28 }, SCENT_LIFE = 50 * HZ, SCENT_R = 7;

export type SourceKind = 'seeds' | 'berry' | 'crumb' | 'mushroom' | 'aphids' | 'blossom' | 'carcass' | 'bodies' | 'resin';
export const SOURCES: Record<SourceKind, { name: string; food: Food; amount: number; need: number }> = {
  seeds: { name: 'Fallen seeds', food: 'nectar', amount: 60, need: 0 },
  blossom: { name: 'Blossom nectar', food: 'nectar', amount: 90, need: 0 },
  mushroom: { name: 'Mushroom', food: 'protein', amount: 70, need: 0 },
  aphids: { name: 'Aphid herd', food: 'nectar', amount: 60, need: 0 },
  berry: { name: 'Ripe berry', food: 'nectar', amount: 70, need: 6 },
  crumb: { name: 'Cake crumb', food: 'nectar', amount: 55, need: 5 },
  carcass: { name: 'Carcass', food: 'protein', amount: 60, need: 6 },
  bodies: { name: 'Fallen insects', food: 'protein', amount: 3, need: 0 },
  resin: { name: 'Beetle hoard', food: 'protein', amount: 260, need: 0 },
};

export type FoeKind = 'red' | 'spider' | 'beetle' | 'centipede' | 'caterpillar' | 'ladybird' | 'widow' | 'stag' | 'scorpion' | 'termite' | 'mole';
export interface FoeDef { name: string; hp: number; bite: number; pause: number; speed: number; size: number; sight: number; meat: number; what: string }
export const FOES: Record<FoeKind, FoeDef> = {
  red: { name: 'Red ant', hp: 13, bite: 1.7, pause: 8, speed: 3.9, size: 0.5, sight: 5, meat: 2, what: 'From the rival nest. They raid for your young.' },
  termite: { name: 'Pale one', hp: 15, bite: 1.9, pause: 8, speed: 3.3, size: 0.5, sight: 4, meat: 3, what: 'From the nest below. They tunnel to you, empty your stores and look for your queen.' },
  mole: { name: 'The mole', hp: 2600, bite: 9, pause: 9, speed: 1.35, size: 3.6, sight: 0, meat: 0, what: 'It does not know you are here. Rally on it until it has had enough, or get out of the way.' },
  spider: { name: 'Hunting spider', hp: 120, bite: 7, pause: 9, speed: 4.4, size: 1.7, sight: 9, meat: 60, what: 'Hunts by night. Soldiers together can bring it down.' },
  beetle: { name: 'Ground beetle', hp: 210, bite: 7, pause: 12, speed: 2.4, size: 2.0, sight: 7, meat: 80, what: 'Slow, armored and hungry.' },
  centipede: { name: 'Centipede', hp: 170, bite: 8, pause: 10, speed: 3.4, size: 1.1, sight: 6, meat: 70, what: 'Thin enough to follow your tunnels to the queen.' },
  caterpillar: { name: 'Caterpillar', hp: 46, bite: 0.8, pause: 14, speed: 0.7, size: 1.4, sight: 0, meat: 60, what: 'Slow, soft and full of protein. Rally the ants on it.' },
  ladybird: { name: 'Ladybird', hp: 75, bite: 3, pause: 12, speed: 2.2, size: 1.3, sight: 3, meat: 30, what: 'Eats your aphids until somebody stops it.' },
  widow: { name: 'The Weaver', hp: 1900, bite: 15, pause: 10, speed: 3.3, size: 2.9, sight: 8, meat: 160, what: 'The old spider of the meadow. She sleeps on a hoard.' },
  stag: { name: 'The Stag', hp: 2300, bite: 18, pause: 14, speed: 2.5, size: 3.1, sight: 8, meat: 180, what: 'King of the fallen oak, with a head like a gate.' },
  scorpion: { name: 'The Sting', hp: 2200, bite: 20, pause: 13, speed: 3.1, size: 3.0, sight: 9, meat: 180, what: 'It waits under the warm stones.' },
};
export const BOSSES: FoeKind[] = ['widow', 'stag', 'scorpion'];

// The year. A colony has to live through all of it before its princesses can fly.
export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'], YEAR = [5, 5, 4, 3];
export const PALE_DAY = 8, MOLE_DAY = 16, WINTER_EATS = 0.75, BARNS = 3, DEARER = 0.3; // each chamber of a kind costs this much more than the last

export type PlaceKind = 'shell' | 'gall' | 'ring' | 'resin' | 'feather' | 'ember';
export const PLACES: Record<PlaceKind, { name: string; what: string; gain: string; guard: { kind: FoeKind; n: number } }> = {
  shell: { name: 'Snail shell', what: 'An empty house with a very good roof.', gain: 'Room for 35 more ants', guard: { kind: 'beetle', n: 1 } },
  gall: { name: 'Honey gall', what: 'A gall that never stops dripping.', gain: '18 nectar a minute', guard: { kind: 'red', n: 5 } },
  ring: { name: 'Fairy ring', what: 'Little mushrooms that are back every morning.', gain: '12 protein a minute', guard: { kind: 'beetle', n: 1 } },
  resin: { name: 'Pine resin', what: 'It hardens on the shell like armor.', gain: 'All your ants are 20% tougher', guard: { kind: 'red', n: 6 } },
  feather: { name: 'Jay feather', what: 'It carries scent across the whole meadow.', gain: 'Scent comes back half as fast again', guard: { kind: 'spider', n: 1 } },
  ember: { name: 'Sunstone', what: 'It stays warm all night.', gain: 'Young grow a quarter faster', guard: { kind: 'centipede', n: 1 } },
};
/** Each level adds its line to all the ones before it. */
export const RANKS = ['The year as it comes.', 'Raids are a quarter larger.', 'Winter lasts a day longer.', 'The pale ones wake two days sooner.', 'There is a sixth less food on the meadow.', 'Every enemy is a fifth tougher.', 'You choose from two traits, not three.', 'The mole also comes in summer.'];

export type Rarity = 'common' | 'rare' | 'legend';
export interface Trait { id: string; name: string; what: string; rarity: Rarity; icon: string }
export const TRAITS: Trait[] = [
  { id: 'backs', name: 'Strong backs', what: 'Every load is half as big again.', rarity: 'common', icon: 'load' },
  { id: 'feet', name: 'Quick feet', what: 'All your ants walk 18% faster.', rarity: 'common', icon: 'foot' },
  { id: 'diggers', name: 'Born diggers', what: 'Digging is 70% faster.', rarity: 'common', icon: 'dig' },
  { id: 'plates', name: 'Thick plates', what: 'All your ants take 40% more to kill.', rarity: 'common', icon: 'shield' },
  { id: 'fertile', name: 'Fertile line', what: 'The queen lays 30% faster.', rarity: 'common', icon: 'egg' },
  { id: 'butchers', name: 'Butchers', what: 'Meat and mushrooms give 35% more protein.', rarity: 'common', icon: 'meat' },
  { id: 'tooth', name: 'Sweet tooth', what: 'Seeds, berries and blossom give 30% more nectar.', rarity: 'common', icon: 'drop' },
  { id: 'feelers', name: 'Long feelers', what: 'Everyone sees much further, and there are more scouts.', rarity: 'common', icon: 'eye' },
  { id: 'bellies', name: 'Honey bellies', what: 'Every store holds 60% more.', rarity: 'common', icon: 'pot' },
  { id: 'warm', name: 'Warm brood', what: 'Young grow up 35% faster.', rarity: 'common', icon: 'sun' },
  { id: 'frugal', name: 'Small appetites', what: 'Your ants eat 30% less.', rarity: 'common', icon: 'leaf' },
  { id: 'scent', name: 'Loud scent', what: 'Scent comes back 60% faster.', rarity: 'common', icon: 'scent' },
  { id: 'night', name: 'Night eyes', what: 'Darkness no longer slows anyone. Night work is 15% faster.', rarity: 'common', icon: 'moon' },
  { id: 'jaws', name: 'Sharp jaws', what: 'All your ants bite 35% harder.', rarity: 'common', icon: 'jaw' },
  { id: 'fungus', name: 'Old spores', what: 'Fungus gardens grow twice as much.', rarity: 'rare', icon: 'fungus' },
  { id: 'shepherds', name: 'Shepherds', what: 'Aphids give nectar three times as fast.', rarity: 'rare', icon: 'aphid' },
  { id: 'rafts', name: 'Raft builders', what: 'Nobody drowns, and floods drain three times as fast.', rarity: 'rare', icon: 'wave' },
  { id: 'majors', name: 'Major heads', what: 'New soldiers are giants: 70% tougher, and they hit 40% harder.', rarity: 'rare', icon: 'helm' },
  { id: 'spray', name: 'Acid spray', what: 'Soldiers hit from a distance.', rarity: 'rare', icon: 'spray' },
  { id: 'martyrs', name: 'Last breath', what: 'An ant that dies fighting bursts and burns everything near it.', rarity: 'rare', icon: 'burst' },
  { id: 'nurses', name: 'Healing tongue', what: 'Hurt ants heal quickly anywhere in the nest.', rarity: 'rare', icon: 'heart' },
  { id: 'trails', name: 'Deep trails', what: 'Ants on a busy trail walk 35% faster.', rarity: 'rare', icon: 'trail' },
  { id: 'arms', name: 'Open arms', what: 'One beaten red ant in three changes sides.', rarity: 'legend', icon: 'join' },
  { id: 'golden', name: 'Golden queen', what: 'Eggs cost half as much, and some come in pairs.', rarity: 'legend', icon: 'crown' },
  { id: 'swarm', name: 'One mind', what: 'Workers fight like soldiers when five or more are together.', rarity: 'legend', icon: 'swarm' },
];
export const GROWTH = [16, 28, 44, 64, 90, 120, 155, 195, 240, 290, 350]; // colony sizes that bring a new trait

export interface Land {
  id: string; name: string; what: string; level: string; seed: number; boss: FoeKind;
  red: number; raidFrom: number; raidEvery: number; rain: number; food: number; protein: number; heat: number; hard: number; tough: number; trees: 'clover' | 'oak' | 'dune';
}
export const LANDS: Land[] = [
  { id: 'clover', name: 'Clover meadow', what: 'Soft soil, plenty of blossom, and a red nest across the way.', level: 'Gentle', seed: 41, boss: 'widow', red: 1, raidFrom: 4, raidEvery: 2, rain: 0.35, food: 1.15, protein: 1.1, heat: 0, hard: 1, tough: 0.9, trees: 'clover' },
  { id: 'oak', name: 'Fallen oak', what: 'Autumn under an old tree. Mushrooms everywhere, and a lot of rain.', level: 'Steady', seed: 77, boss: 'stag', red: 1.25, raidFrom: 4, raidEvery: 2, rain: 0.65, food: 0.95, protein: 1.25, heat: 0, hard: 1.1, tough: 1.08, trees: 'oak' },
  { id: 'dune', name: 'Red dunes', what: 'Hot sand, scarce food and a big red nest. Dig deep.', level: 'Harsh', seed: 133, boss: 'scorpion', red: 1.6, raidFrom: 3, raidEvery: 1, rain: 0.12, food: 0.8, protein: 0.9, heat: 1, hard: 1.2, tough: 1.25, trees: 'dune' },
];

export type FindKind = 'amber' | 'cache' | 'grub' | 'spring' | 'fossil';
export const FINDS: Record<FindKind, { name: string; what: string }> = {
  amber: { name: 'Amber', what: 'Something old is trapped inside. Dig it out to choose a trait.' },
  cache: { name: 'Lost acorn', what: 'Dig it out for 90 nectar.' },
  grub: { name: 'Sleeping grub', what: 'Dig it out for 80 protein.' },
  spring: { name: 'Water pocket', what: 'Dig near it and it will flood the tunnel.' },
  fossil: { name: 'Fossil shell', what: 'Dig it out for a permanently larger supply of scent.' },
};
