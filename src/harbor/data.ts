// Every number, name and list in Night Harbor. No drawing and no rules here.
export const MPH = 2.237, clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v)), num = (n: number) => Math.round(n).toLocaleString('en-US');
export type Rand = () => number;
export const pick = <T,>(r: Rand, l: readonly T[]): T => l[Math.floor(r() * l.length)];
export function shuffle<T>(r: Rand, l: readonly T[]): T[] { const o = [...l]; for (let i = o.length - 1; i > 0; i--) { const k = Math.floor(r() * (i + 1)); [o[i], o[k]] = [o[k], o[i]]; } return o; }

export const DISTRICTS = ['Hillcrest', 'Old Town', 'Downtown', 'Foundry', 'Beachside', 'The Docks', 'Pinewood', 'Eastbank', 'Skerry Field', 'Fernhill', 'Midtown', 'Westgate', 'The Spires', 'Palm Shore', 'Ironside', 'Copper Quay'] as const;
export const HILL = 0, OLD = 1, DOWN = 2, FOUND = 3, BEACH = 4, DOCKS = 5, PINE = 6, EASTB = 7, FIELD = 8, FERN = 9, MID = 10, WESTG = 11, SPIRE = 12, PALM = 13, IRON = 14, COPPER = 15;

// ── Cars ─────────────────────────────────────────────────────────
export type CarId = 'sedan' | 'hatch' | 'wagon' | 'suv' | 'van' | 'pickup' | 'sports' | 'taxi' | 'truck' | 'engine' | 'ambulance' | 'tow';
export const CARS: Record<CarId, { name: string; len: number; wide: number; tire: string; quick: number }> = {
  sedan: { name: 'sedan', len: 4.7, wide: 1.85, tire: 'ordinary car', quick: 1 }, hatch: { name: 'hatchback', len: 3.9, wide: 1.75, tire: 'small car', quick: 0.94 }, wagon: { name: 'station wagon', len: 4.9, wide: 1.85, tire: 'ordinary car', quick: 0.95 },
  suv: { name: 'SUV', len: 4.8, wide: 1.98, tire: 'wide off-road', quick: 0.97 }, van: { name: 'van', len: 5.2, wide: 2.0, tire: 'heavy van', quick: 0.86 }, pickup: { name: 'pickup', len: 5.3, wide: 2.0, tire: 'wide off-road', quick: 0.93 },
  sports: { name: 'sports car', len: 4.4, wide: 1.9, tire: 'low sports', quick: 1.16 }, taxi: { name: 'taxi', len: 4.7, wide: 1.85, tire: 'ordinary car', quick: 1 }, truck: { name: 'box truck', len: 6.6, wide: 2.25, tire: 'heavy truck', quick: 0.78 },
  engine: { name: 'fire engine', len: 8.6, wide: 2.5, tire: 'heavy truck', quick: 0.9 }, ambulance: { name: 'ambulance', len: 6.3, wide: 2.2, tire: 'heavy van', quick: 1 }, tow: { name: 'tow truck', len: 6.9, wide: 2.2, tire: 'heavy truck', quick: 1 },
};
export const PAINTS: [string, number][] = [['white', 0xe6e6e2], ['black', 0x1b1d20], ['silver', 0x9aa2a8], ['red', 0xa3221c], ['blue', 0x1f4f8c], ['green', 0x2d5a3c], ['yellow', 0xd6a21e], ['orange', 0xc8581c], ['brown', 0x5a3d28], ['teal', 0x1f7a7c]];
export const TAXI = 6;

// ── People ───────────────────────────────────────────────────────
export const FIRST = 'Ada Amos Anya Arlo Basil Beatriz Bram Bruno Calla Cato Cleo Corin Dara Dov Edie Elias Emre Esme Ezra Fern Finn Freya Gale Greta Hana Hugo Ida Imani Ines Ivo Jonah Juno Kai Kenji Kira Lars Leona Lev Lina Luca Mabel Magnus Mara Milo Mina Nadia Nico Noor Odile Omar Opal Orla Oscar Otis Pablo Pearl Petra Quinn Rafa Remy Rhea Rosa Rufus Sable Sana Selma Silas Soren Tamsin Tariq Theo Tova Uma Vera Viggo Wanda Wes Yara Yusuf Zadie Zane'.split(' ');
export const LAST = 'Abara Aldous Ashby Bakker Barlow Bellamy Birch Bosko Brandt Calloway Castellan Chen Costa Crane Dacosta Delgado Doyle Drummond Eklund Falk Farrow Finch Gallo Garrick Hale Haddad Hargrove Holm Ibarra Ingram Jansen Kapoor Keane Kowalski Lark Lindqvist Lowell Marlow Mbeki Mercer Moreau Nakamura Novak Okafor Olsen Osei Pascal Petrov Pike Quill Ramos Reyes Rook Sandoval Sato Shaw Skerry Sorel Stroud Tanaka Thorne Tull Vance Varga Voss Walsh Whitlock Wren Yilmaz Zeller'.split(' ');
export const HAIR: [string, string][] = [['black', '#1d1a1c'], ['brown', '#5a3820'], ['blond', '#d2a94e'], ['red', '#a5441f'], ['gray', '#a3a3a0']];
export const SKIN = ['#f1c9a5', '#e0a97e', '#c68656', '#97602f', '#6b4022', '#f6d8c0'];
export const COATS: [string, number][] = [['red', 0xa8322a], ['yellow', 0xd2a52c], ['green', 0x3f6e47], ['blue', 0x2f558c], ['gray', 0x6b7176], ['black', 0x24262a], ['white', 0xd9d6cd], ['purple', 0x65437f], ['orange', 0xc4682a]];
export const HEIGHTS = ['short', 'average height', 'tall'] as const;
export const MOODS = ['polite', 'nervous', 'grumpy', 'chatty', 'smooth'] as const;
export type Mood = typeof MOODS[number];

/** Trades leave traces: what the job leaves on a person's clothes. */
export const JOBS: { job: string; at: string[]; trace: string }[] = [
  { job: 'fish packer', at: ['fish'], trace: 'fish scales' }, { job: 'deckhand', at: ['marina', 'dock'], trace: 'tar' }, { job: 'baker', at: ['bakery', 'cafe'], trace: 'flour' }, { job: 'mechanic', at: ['garage'], trace: 'engine oil' },
  { job: 'carpenter', at: ['timber'], trace: 'sawdust' }, { job: 'teacher', at: ['school'], trace: 'chalk' }, { job: 'painter', at: ['paint', 'gallery'], trace: 'paint' }, { job: 'welder', at: ['works'], trace: 'metal filings' }, { job: 'gardener', at: ['park', 'florist'], trace: 'potting soil' }, { job: 'barista', at: ['cafe'], trace: 'coffee grounds' },
];
/** Trades that came with the newer districts. Only people who moved in later have them. */
export const JOBS2: typeof JOBS = [
  { job: 'stagehand', at: ['theater'], trace: 'gold glitter' }, { job: 'baggage handler', at: ['airport'], trace: 'luggage tags' }, { job: 'aircraft mechanic', at: ['airport', 'air'], trace: 'aircraft grease' }, { job: 'ranger', at: ['ranger'], trace: 'pine needles' }, { job: 'noodle cook', at: ['diner'], trace: 'chili oil' }, { job: 'telescope keeper', at: ['museum'], trace: 'lens polish' },
];
export type PlaceKind = 'fish' | 'marina' | 'dock' | 'bakery' | 'cafe' | 'garage' | 'timber' | 'school' | 'paint' | 'gallery' | 'works' | 'park' | 'florist' | 'bar' | 'shop' | 'bank' | 'hospital' | 'station' | 'hotel' | 'diner' | 'office' | 'museum' | 'arcade' | 'hall' | 'home' | 'theater' | 'airport' | 'air' | 'ranger';
/** Named places: name, kind, district, opening hours, sign color. */
export const PLACES: [string, PlaceKind, number, number, number, string][] = [
  ['Harbor Police', 'station', DOWN, 0, 24, '#7fb4ff'], ['St. Brigid Hospital', 'hospital', DOWN, 0, 24, '#ff7a70'], ['First Tidewater Bank', 'bank', DOWN, 9, 17, '#e8c66a'], ['City Hall', 'hall', DOWN, 8, 18, '#f0e6c8'], ['Meridian Hotel', 'hotel', DOWN, 0, 24, '#ffcf6e'], ['Halloran & Pike', 'office', DOWN, 8, 19, '#cfe3ee'], ['The Glass Eel', 'bar', DOWN, 17, 26, '#4fe0c8'], ['Copper Kettle', 'cafe', DOWN, 6, 21, '#ff9d5c'], ['Lumen Gallery', 'gallery', DOWN, 10, 20, '#f58bd0'], ['Night Owl Diner', 'diner', DOWN, 0, 24, '#ff5f7e'],
  ['Maritime Museum', 'museum', OLD, 9, 18, '#9fd0e8'], ['Crumb & Co', 'bakery', OLD, 5, 17, '#ffd28a'], ['The Drowned Bell', 'bar', OLD, 16, 26, '#63a8ff'], ['Quill Books', 'shop', OLD, 9, 20, '#b7e07a'], ['Marlow Jewelers', 'shop', OLD, 10, 18, '#fff0a8'], ['Fathom Antiques', 'shop', OLD, 10, 18, '#e0a86a'], ['Posy Florist', 'florist', OLD, 8, 18, '#ff9fc0'], ['Tin Cup Coffee', 'cafe', OLD, 6, 19, '#ffb066'], ['Bellamy Music', 'shop', OLD, 10, 20, '#c79bff'], ['Orchard School', 'school', OLD, 7, 17, '#ffe07a'],
  ['Hilltop Market', 'shop', HILL, 7, 22, '#8fe07a'], ['Larkspur Pharmacy', 'shop', HILL, 8, 22, '#7ff0b0'], ['Beacon Garage', 'garage', HILL, 8, 18, '#ffae4a'], ['Hillcrest Library', 'museum', HILL, 9, 20, '#cfd8ff'],
  ['Foundry Works', 'works', FOUND, 6, 22, '#ff8a4a'], ['Kestrel Timber', 'timber', FOUND, 7, 18, '#e8b86a'], ['Brightside Paints', 'paint', FOUND, 8, 18, '#ff70b8'], ['Gasket & Sons', 'garage', FOUND, 8, 20, '#ffd24a'], ['The Slag Heap', 'bar', FOUND, 16, 26, '#ff6a4a'], ['Anvil Canteen', 'diner', FOUND, 5, 22, '#ffc88a'],
  ['Neon Tide Arcade', 'arcade', BEACH, 12, 25, '#ff4fd0'], ['Sandpiper Motel', 'hotel', BEACH, 0, 24, '#4fd8ff'], ['Saltwater Taffy', 'shop', BEACH, 10, 22, '#ff9fd8'], ['The Tipsy Gull', 'bar', BEACH, 15, 26, '#ffe04a'], ['Breaker Surf', 'shop', BEACH, 9, 19, '#5cf0d0'], ['Chowder King', 'diner', BEACH, 11, 24, '#ff7a4a'], ['Pier Pawn', 'shop', BEACH, 10, 23, '#c0ff5c'],
  ['Skerry Fish Co', 'fish', DOCKS, 4, 18, '#8fd0ff'], ['Harbor Marina', 'marina', DOCKS, 6, 22, '#9fe8ff'], ['Port Authority', 'dock', DOCKS, 0, 24, '#e0e8f0'], ['Coldwell Storage', 'dock', DOCKS, 6, 20, '#a8f0ff'], ['The Rusty Anchor', 'bar', DOCKS, 14, 26, '#ff8f5c'], ['Dockside Bait', 'shop', DOCKS, 4, 19, '#b0ff8a'],
  // From here on: the newer districts. Saves count on the order, so add only at the end.
  ['Pinewood Lodge', 'hotel', PINE, 0, 24, '#ffc27a'], ['Starling Observatory', 'museum', PINE, 14, 26, '#a8c4ff'], ['Mossy Mug', 'cafe', PINE, 6, 20, '#a8e07a'], ['Acorn General Store', 'shop', PINE, 7, 21, '#ffd07a'], ['Ranger Station', 'ranger', PINE, 6, 22, '#8fe0a0'], ['Timberline Bar', 'bar', PINE, 16, 26, '#ff9a5c'],
  ['The Orpheum', 'theater', EASTB, 12, 25, '#ffd24a'], ['Jade Market', 'shop', EASTB, 11, 25, '#5cf0a8'], ['Velvet Static', 'bar', EASTB, 18, 28, '#d06aff'], ['Nine Noodles', 'diner', EASTB, 10, 26, '#ff5a4a'], ['Carousel Records', 'shop', EASTB, 11, 22, '#ff8fd0'], ['Moonrise Bakery', 'bakery', EASTB, 5, 18, '#ffe0a0'], ['Paper Crane Hotel', 'hotel', EASTB, 0, 24, '#ff7a90'], ['Eastbank Savings', 'bank', EASTB, 9, 17, '#c8e86a'], ['Ninth Wave Gallery', 'gallery', EASTB, 10, 21, '#6ad8ff'], ['Lucky Lantern', 'arcade', EASTB, 12, 26, '#ff4a6a'],
  ['Skerry Field', 'airport', FIELD, 0, 24, '#bfe4ff'], ['Police Air Unit', 'air', FIELD, 0, 24, '#7fb4ff'], ['Hangar Nine', 'shop', FIELD, 8, 20, '#ffb04a'], ['Prop Wash Diner', 'diner', FIELD, 5, 23, '#ff8a6a'], ['Cloudbase Freight', 'dock', FIELD, 5, 22, '#d8e4ff'],
  // The big boroughs.
  ['Clubhouse Grill', 'diner', FERN, 8, 23, '#b8f08a'], ['Little Acorns School', 'school', FERN, 7, 17, '#ffe07a'], ['The Nineteenth Hole', 'bar', FERN, 14, 25, '#8fe0a0'], ['Hedge & Hearth', 'shop', FERN, 9, 19, '#c8f07a'], ['Buttercup Bakery', 'bakery', FERN, 5, 17, '#ffe48a'], ['Fernhill Motors', 'garage', FERN, 8, 18, '#ffae4a'], ['Fernhill Reading Room', 'museum', FERN, 9, 20, '#cfd8ff'],
  ['Harbor University', 'school', MID, 7, 21, '#ffd88a'], ['The Palladium', 'theater', MID, 12, 25, '#ffd24a'], ['Alabaster Hotel', 'hotel', MID, 0, 24, '#ffe8c0'], ['Midtown Trust', 'bank', MID, 9, 17, '#e8c66a'], ['The Low Note', 'bar', MID, 17, 28, '#7a9aff'], ['Parkside Cafe', 'cafe', MID, 6, 21, '#ff9d5c'], ['Paper Moon Books', 'shop', MID, 9, 21, '#ffe9a0'], ['Griddle & Egg', 'diner', MID, 0, 24, '#ff7a5e'], ['Canvas Row Gallery', 'gallery', MID, 10, 20, '#f58bd0'],
  ['Westgate Hospital', 'hospital', WESTG, 0, 24, '#ff7a70'], ['Westgate Mall', 'shop', WESTG, 9, 22, '#6ad8ff'], ['The Penalty Box', 'bar', WESTG, 13, 26, '#ff5a5a'], ['Corner Slice', 'diner', WESTG, 11, 26, '#ff8a4a'], ['Westgate Tire & Brake', 'garage', WESTG, 8, 20, '#ffd24a'], ['Bargain Barn', 'shop', WESTG, 8, 22, '#ffe04a'], ['Daily Crust', 'bakery', WESTG, 5, 18, '#ffd28a'],
  ['Skyline Hotel', 'hotel', SPIRE, 0, 24, '#8fe8ff'], ['Harbor Mutual', 'bank', SPIRE, 9, 17, '#c8e86a'], ['Vantage Partners', 'office', SPIRE, 8, 20, '#cfe3ee'], ['Cloud Nine', 'bar', SPIRE, 17, 27, '#d06aff'], ['Glasshouse Gallery', 'gallery', SPIRE, 10, 21, '#6affd8'], ['Elevator Coffee', 'cafe', SPIRE, 5, 20, '#ffb066'], ['Forty Floors Deli', 'diner', SPIRE, 6, 22, '#ff9a6a'],
  ['Coral Palace Hotel', 'hotel', PALM, 0, 24, '#ff8fb0'], ['Flamingo Lanes', 'arcade', PALM, 12, 26, '#ff5fb8'], ['The Coconut Bar', 'bar', PALM, 14, 27, '#8affb0'], ['Sunburn Surf Shop', 'shop', PALM, 9, 20, '#5cf0d0'], ['Pancake Beach', 'diner', PALM, 6, 22, '#ffc88a'], ['Gelato Gondola', 'cafe', PALM, 10, 24, '#ffb0d8'], ['Palm Shore Boats', 'marina', PALM, 6, 22, '#9fe8ff'],
  ['Ironside Steel', 'works', IRON, 5, 23, '#ff8a4a'], ['Ironside Salvage', 'garage', IRON, 7, 20, '#e0a86a'], ['Big Bolt Hardware', 'shop', IRON, 7, 20, '#ffd07a'], ['The Rusty Rivet', 'bar', IRON, 14, 26, '#ff6a4a'], ['Lunch Pail Diner', 'diner', IRON, 5, 22, '#ffe07a'], ['Overland Freight', 'dock', IRON, 0, 24, '#d8e4ff'], ['Rasp & Sons Timber', 'timber', IRON, 7, 18, '#e8b86a'],
  ['Copper Quay Terminal', 'dock', COPPER, 0, 24, '#e0e8f0'], ['Silver Scale Fish', 'fish', COPPER, 4, 18, '#8fd0ff'], ['The Brass Barnacle', 'bar', COPPER, 15, 27, '#ffb84a'], ['Quayside Market', 'shop', COPPER, 8, 22, '#5cf0a8'], ['Salt & Vinegar', 'diner', COPPER, 10, 25, '#ffe04a'], ['Dockhand Bakery', 'bakery', COPPER, 4, 17, '#ffe0a0'], ['The Moorings', 'hotel', COPPER, 0, 24, '#7fd0ff'],
];

// ── Traffic law ──────────────────────────────────────────────────
export type OffenseId = 'speed' | 'red' | 'stop' | 'light' | 'phone' | 'weave' | 'license' | 'reg' | 'drunk' | 'load' | 'belt' | 'dark' | 'strap';
export const OFFENSES: Record<OffenseId, { name: string; merit: number }> = {
  speed: { name: 'Speeding', merit: 12 }, red: { name: 'Running a red light', merit: 16 }, stop: { name: 'Rolling a stop sign', merit: 10 }, light: { name: 'Broken tail light', merit: 8 }, phone: { name: 'Using a phone', merit: 12 }, weave: { name: 'Careless driving', merit: 12 },
  license: { name: 'License not valid', merit: 14 }, reg: { name: 'Registration expired', merit: 10 }, drunk: { name: 'Drunk driving', merit: 40 }, load: { name: 'Illegal goods', merit: 45 },
  belt: { name: 'No seat belt', merit: 10 }, dark: { name: 'No headlights', merit: 14 }, strap: { name: 'Load not tied down', merit: 14 },
};
/** Things people drive around with that they should not. What you can see, and what it turns out to be. */
export const LOADS: { id: string; seen: string; found: string; job: string }[] = [
  { id: 'lobster', seen: 'Seawater is dripping out of the trunk. Something in there is clicking.', found: 'Forty undersized lobsters, in a paddling pool.', job: 'poaching lobsters' },
  { id: 'gnome', seen: 'A small red pointed hat is sticking out from under a blanket on the back seat.', found: 'Sixteen garden gnomes, all reported missing from Hillcrest.', job: 'stealing garden ornaments' },
  { id: 'tools', seen: 'There is a crowbar and a glass cutter on the passenger seat, on top of a map with circles on it.', found: 'Jewelry in a pillowcase, still with the shop tags on.', job: 'handling stolen goods' },
  { id: 'smokes', seen: 'The back sits very low, and the rear window is stacked to the roof with plain boxes.', found: 'Nine thousand untaxed cigarettes and one very old sandwich.', job: 'smuggling' },
  { id: 'cash', seen: 'A corner of a banknote is poking out of the glove box. The ink has come off on the dashboard.', found: 'A shoebox of twenties, every one with the same serial number.', job: 'passing forged money' },
  { id: 'phones', seen: 'Something in the trunk is ringing. Then something else. Then all of it.', found: 'Fifty-three phones, none of them theirs.', job: 'stealing phones' },
  { id: 'copper', seen: 'A muddy shovel and bolt cutters are lying on the back seat, with a hard hat that says BILL.', found: 'Two hundred meters of the railway\'s copper cable.', job: 'stealing cable' },
  { id: 'paint', seen: 'Their gloves are covered in wet paint, and there is a gold picture frame in the back.', found: 'A missing harbor painting, and a much worse copy of it.', job: 'art theft' },
];

// ── The career ───────────────────────────────────────────────────
export const RANKS: [string, number][] = [['Probationer', 0], ['Patrol Officer', 150], ['Senior Officer', 420], ['Corporal', 850], ['Sergeant', 1500], ['Detective', 2400], ['Detective Sergeant', 3600], ['Lieutenant', 5200], ['Captain', 7500]];
export type PerkId = 'spikes' | 'engine' | 'tires' | 'bumper' | 'ear' | 'lab' | 'friends' | 'radar' | 'boots' | 'nose' | 'fuel';
export const PERKS: Record<PerkId, [string, string]> = {
  spikes: ['Extra spike strips', 'Two roadblocks in every chase instead of one'], engine: ['Interceptor engine', 'Your car is quicker and reaches a higher speed'], tires: ['Rain tires', 'Much better grip, above all in the wet'], bumper: ['Push bar', 'Nudging a fleeing car works twice as well, and hurts yours half as much'],
  ear: ['An ear for lies', 'You are told when somebody\'s story sounds wrong'], lab: ['Friend in the lab', 'Fingerprints can be compared without a broken alibi'], friends: ['Coffee with everyone', 'Trust grows faster, and people call in more tips'], radar: ['Long-range radar', 'Read plates and speeds from twice as far away'], boots: ['Running shoes', 'You run faster, and for longer'], nose: ['Scent school', 'Your dog clears one more suspect on every trail, and notices illegal goods as you walk up to a car'], fuel: ['Long-range tanks', 'Air support stays twice as long, and gets there faster'],
};
export const SHIFTS: { id: string; name: string; from: number; about: string }[] = [
  { id: 'day', name: 'Day shift', from: 9, about: 'Busy streets and open shops. The best time to find people at work.' }, { id: 'eve', name: 'Evening shift', from: 16, about: 'Rush hour, sunset, and bars filling up. A bit of everything.' }, { id: 'night', name: 'Night shift', from: 21, about: 'Empty streets, drunk drivers and break-ins. The chases happen here.' },
];
/** A shift is this many game hours, and one game minute is this many seconds. */
export const SHIFT_HOURS = 7, MINUTE = 1.75;
export type Weather = 'clear' | 'cloud' | 'rain' | 'fog';
