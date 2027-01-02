// The other two jobs and the merit shop, as plain facts: ranks, rewards, prices, and what everybody says. No rules here.
import type { CarId } from './data';
import type { PlaneId } from './hangar';

export const rankIn = (l: [string, number][], m: number): number => l.reduce((b, [, n], k) => (m >= n ? k : b), 0);
const steps = (names: string[]): [string, number][] => names.map((n, k) => [n, [0, 150, 420, 850, 1500, 2600, 4200, 6500][k]]);

// ── Tow and repo ─────────────────────────────────────────────────
export const TOW_RANKS = steps(['Trainee', 'Tow Driver', 'Night Hook', 'Repo Agent', 'Senior Repo Agent', 'Shift Boss', 'Yard Boss', 'Legend of the Hook']);
export type TowId = 'cable' | 'quiet' | 'pull' | 'straps' | 'charm' | 'rates';
export const TOW_PERKS: Record<TowId, [string, string]> = {
  cable: ['Longer cable', 'Hook a car up from twice as far away'], quiet: ['Rubber hook', 'You make half as much noise on a repo'], pull: ['Bigger diesel', 'The truck is quicker, and hardly notices what it is towing'],
  straps: ['Soft straps', 'The car you are towing takes half the damage'], charm: ['Good with people', 'Owners listen when you show them the papers'], rates: ['Better rates', 'Every delivery pays a fifth more'],
};
export interface TowCareer { merit: number; rank: number; day: number; owed: number; perks: TowId[]; stats: { wrecks: number; parked: number; repos: number; quiet: number } }
export const newTow = (): TowCareer => ({ merit: 0, rank: 0, day: 1, owed: 0, perks: [], stats: { wrecks: 0, parked: 0, repos: 0, quiet: 0 } });

/** How each wreck happened, on the radio and then in the driver's own words. */
export const WRECKS: [string, string][] = [
  ['Car against a lamp post. The lamp post is winning.', '"The lamp post came out of nowhere," they say. The lamp post has been here since 1961.'],
  ['Breakdown in the road. The driver says it is making a noise like a duck.', '"It went quack," they say. "Then it went quack again, but sadly."'],
  ['Somebody put diesel in a gas car, and then drove it as far as it would go.', '"The green handle looked friendlier," they say.'],
  ['Car stopped dead in the lane. A family of squirrels has moved into the engine.', '"They looked so comfortable," they say. "I did not like to ask them to leave."'],
  ['Minor crash. The driver was looking at a very handsome dog.', '"You would have looked too," they say. They show you a photo. They are right.'],
  ['No fuel. The driver says the needle has been on empty for a week, and that it was fine all week.', '"I was going for a personal best," they say.'],
  ['Steering wheel came off. They still have it.', 'They are holding the steering wheel. Neither of you mentions it for a while.'],
  ['Car in the road with steam coming out. The driver has been boiling an egg on it.', '"Six more minutes," they say, and nod at the egg.'],
];
/** Where it should not be, what the owner says when they come running, and whether that is a good reason. */
export const PARKED: { radio: string; says: string; fair: boolean }[] = [
  { radio: 'Car parked across a hydrant, with a note on it that says BACK IN FIVE. The note is from Tuesday.', says: '"It says five!" they shout. "It does not say five what!"', fair: false },
  { radio: 'Car on a hydrant. The fire department would like a word, and so would the hydrant.', says: 'They come running with an old woman on one arm. "My mother fell on the stairs. I only just got her down." She has a bandage on her knee, and she waves.', fair: true },
  { radio: 'Somebody has parked on a hydrant and gone in for a haircut.', says: 'Half of their hair is done. "You cannot do this to me," they say. "Look at me. Not now."', fair: false },
  { radio: 'Hydrant blocked by a car with eleven parking tickets on it.', says: '"I am collecting them," they say. "I need one more for the set."', fair: false },
  { radio: 'Car left on a hydrant with the door open. Neighbors are complaining.', says: 'They are out of breath and holding a small wet dog. "He went in the canal. I just stopped and jumped." The dog sneezes on you.', fair: true },
  { radio: 'Car on a hydrant. The windshield has a permit on it, drawn in crayon.', says: '"That is an official permit," they say. "I am an official. Of my own house."', fair: false },
  { radio: 'Blocked hydrant. The owner says it is art.', says: '"It is an installation," they say. "It is called Traffic." You ask how long it is on for. "Until I finish my lunch."', fair: false },
  { radio: 'A car on a hydrant, hazard lights going. Been there for ten minutes.', says: '"I drive the school lunches," they say. The trunk is open, and it is full of small sandwiches. "Two minutes. There are forty kids up there."', fair: true },
];
/** Why the bank wants it back. */
export const REPOS = [
  'Nine payments behind. They sent the bank a drawing of a check instead.', 'Has not paid since March. Told the bank the car had moved to Portugal.', 'Seven payments behind. They have spent the money on a bigger garage for it.',
  'Paid the first month in coins, and nothing since.', 'Told the bank they were dead. Then renewed their library card.', 'Fourteen payments behind. The bank has stopped being polite.', 'Says the car was a gift. The bank says it was not.', 'They sold the bank its own calendar. Eight payments behind.',
];
export const CHASED = ['"That is my car! That is my CAR!" Somebody in a bathrobe is running down the drive.', 'A porch light goes on. A door bangs. Somebody is coming, wearing one boot.', '"I will pay tomorrow!" somebody shouts. They are getting closer.', 'A window flies up. "BARBARA, THEY FOUND IT!"'];

// ── News ─────────────────────────────────────────────────────────
export const NEWS_RANKS = steps(['Intern', 'Weather Stand-in', 'Traffic Reporter', 'Field Reporter', 'Sky Reporter', 'Star Reporter', 'Prime Time Star', 'Household Name']);
export type NewsId = 'zoom' | 'steady' | 'tips' | 'jet' | 'anchor' | 'jam';
export const NEWS_PERKS: Record<NewsId, [string, string]> = {
  zoom: ['Long lens', 'Good pictures from much farther away'], steady: ['Steady mount', 'Moving fast no longer spoils the picture'], tips: ['Friends on every corner', 'You hear about two stories at once'],
  jet: ['Newer helicopter', 'Sky Nine flies a quarter faster'], anchor: ['A famous anchor', 'Every story is worth a fifth more'], jam: ['Channel 6 gets lost', 'The other helicopter takes much longer to arrive'],
};
export interface NewsCareer { merit: number; rank: number; day: number; owed: number; perks: NewsId[]; stats: { stories: number; firsts: number; best: number } }
export const newNews = (): NewsCareer => ({ merit: 0, rank: 0, day: 1, owed: 0, perks: [], stats: { stories: 0, firsts: 0, best: 0 } });
export type Beat = 'fire' | 'chase' | 'crash' | 'goat' | 'crowd' | 'star';
/** Each kind of story: its title, the tip, what it pays, minutes until the bulletin, and three headlines: the plain truth, the loud one, and the kind one. */
export const BEATS: Record<Beat, { title: string; tips: string[]; pay: number; mins: number; heads: [string, string, string][] }> = {
  fire: { title: 'Building on fire', tips: ['There is smoke over the rooftops. Get the camera on it.', 'Big fire. The crew is already there. We need pictures.'], pay: 30, mins: 95, heads: [['FIRE CREW TACKLES BLAZE', 'IS YOUR HOUSE NEXT?', 'NEIGHBORS BRING SOUP TO FIRE CREW'], ['BLAZE UNDER CONTROL', 'INFERNO! INFERNO! INFERNO!', 'EVERYONE OUT SAFE, INCLUDING THE CAT']] },
  chase: { title: 'Police chase', tips: ['Police are chasing a car all over town. Do not lose it.', 'Car chase, live, right now. This is why we bought a helicopter.'], pay: 38, mins: 90, heads: [['DRIVER FLEES POLICE', 'MADMAN AT THE WHEEL', 'POLICE KEEP CALM, AND KEEP UP'], ['CHASE CROSSES THE CITY', 'WHEELS OF DOOM', 'NOBODY HURT IN LONG CHASE']] },
  crash: { title: 'Cars in a tangle', tips: ['Two cars have met in the middle of the road. Traffic is stuck behind them.', 'Crash downtown. The drivers are fine, and arguing.'], pay: 24, mins: 95, heads: [['CRASH BLOCKS ROAD', 'CARNAGE! WELL, DENTS!', 'STRANGERS STOP TO HELP'], ['TWO CARS COLLIDE', 'ROADS OF TERROR', 'DRIVERS SWAP NUMBERS, THEN RECIPES']] },
  goat: { title: 'The goat is out again', tips: ['The goat. It is out. People love the goat. Go.', 'Forget everything else. The goat is walking down the street.'], pay: 34, mins: 85, heads: [['GOAT SEEN IN STREET', 'GOAT DEMANDS CITY', 'GOAT HAS LOVELY DAY OUT'], ['GOAT AT LARGE', 'NO FENCE CAN HOLD IT', 'LOCAL GOAT MAKES NEW FRIENDS']] },
  crowd: { title: 'Angry crowd', tips: ['A crowd is protesting against pigeons. The pigeons have turned up too.', 'People are out with signs about the price of doughnuts. Feelings are high.', 'Two hundred people were invited to a birthday party by mistake. Some of them came.'], pay: 26, mins: 95, heads: [['CROWD GATHERS PEACEFULLY', 'CITY ON THE BRINK', 'CROWD TIDIES UP AFTER ITSELF'], ['PEOPLE HAVE OPINIONS', 'MOB RULE!', 'PROTEST ENDS WITH GROUP HUG']] },
  star: { title: 'Somebody famous', tips: ['Movie star seen walking about in a false mustache. Find them.', 'That singer who said they had retired? Out for a walk. Alone. Go.'], pay: 36, mins: 85, heads: [['ACTOR VISITS CITY', 'WHAT IS THE STAR HIDING?', 'STAR STOPS TO PET EVERY DOG'], ['SINGER SEEN OUT WALKING', 'SECRET MUSTACHE SHAME', 'FAMOUS FACE TIPS CAFE GENEROUSLY']] },
};

// ── Harbor Patrol ────────────────────────────────────────────────
export const SEA_RANKS = steps(['Deckhand', 'Able Sailor', 'Boatswain', 'Coxswain', 'Skipper', 'Harbor Master', 'Commodore', 'Legend of the Harbor']);
export type SeaId = 'props' | 'ring' | 'hull' | 'pump' | 'radar' | 'rope';
export const SEA_PERKS: Record<SeaId, [string, string]> = {
  props: ['Bigger propellers', 'Your boats go a tenth faster, and get there sooner'], ring: ['A good throwing arm', 'The marker moves slower when you throw a ring or a line'], hull: ['Double hull', 'Knocks do half the damage'],
  pump: ['A bigger pump', 'The water cannon puts fires out half as fast again'], radar: ['New radar', 'You see smugglers from farther away, and they lose their nerve sooner'], rope: ['Rope that means it', 'You can tow a good deal faster before the line snaps'],
};
export interface SeaCareer { merit: number; rank: number; day: number; owed: number; perks: SeaId[]; stats: { saved: number; caught: number; fires: number; towed: number; checked: number } }
export const newSea = (): SeaCareer => ({ merit: 0, rank: 0, day: 1, owed: 0, perks: [], stats: { saved: 0, caught: 0, fires: 0, towed: 0, checked: 0 } });

// ── A day off ────────────────────────────────────────────────────
export const OFF_RANKS = steps(['New in Town', 'Known at the Diner', 'Regular', 'Local Talent', 'Name on a Mug', 'Talk of the Town', 'Harbor Hero', 'Legend of Night Harbor']);
export type OffId = 'nitro' | 'springs' | 'nose' | 'luck' | 'hands' | 'mate';
export const OFF_PERKS: Record<OffId, [string, string]> = {
  nitro: ['A second bottle', 'Your boost is ready again in half the time'], springs: ['Soft springs', 'Your own cars take half the damage, and land like a cat'], nose: ['An eye for brass', 'Brass gulls show on the map from much farther away'],
  luck: ['Friends in the crowd', 'Races and jumps pay a quarter more'], hands: ['Steady hands', 'The marker moves slower at penalties and at the claw machine'], mate: ['A friend with a wrench', 'Every upgrade for your cars costs a third less'],
};
export type OwnId = 'hatch' | 'sedan' | 'taxi' | 'wagon' | 'pickup' | 'van' | 'suv' | 'truck' | 'sports';
/** What a car of your own costs. The first one was free, and it shows. */
export const LOT: Record<OwnId, [string, string, number]> = {
  hatch: ['The hatchback', 'It was your aunt\'s. There is still a cardigan in the back.', 60], taxi: ['An old taxi', 'Strangers will keep getting in.', 90], wagon: ['The station wagon', 'Seats five, and all of their luggage.', 110], sedan: ['The sedan', 'Sensible, quick enough, and never remembered by witnesses.', 140], van: ['The van', 'Smells of flowers. Nobody knows why.', 150],
  pickup: ['The pickup', 'For people who sometimes move a sofa.', 190], suv: ['The SUV', 'You can see over everything, except what is right in front.', 240], truck: ['The box truck', 'The worst car for racing. That is the point.', 260], sports: ['The sports car', 'Low, loud, and faster than anything the police have.', 480],
};
// ── A citizen, more or less ──────────────────────────────────────
export const CIT_RANKS = steps(['Nobody Special', 'Known to the Bus Driver', 'Person of Interest', 'Regular at the Station', 'Local Headache', 'Household Problem', 'Public Nuisance No. 2', 'Public Nuisance No. 1']);
export type CitId = 'lawyer' | 'scanner' | 'plates' | 'tires' | 'pockets' | 'fingers' | 'bottle' | 'uncle';
export const CIT_PERKS: Record<CitId, [string, string]> = {
  lawyer: ['A cheap lawyer', 'Every ticket and fine costs a third less. He works from a van'], scanner: ['A police scanner', 'Patrol cars show on the map from much farther away'], plates: ['Flip-over plates', 'The police lose track of you half again as fast'], tires: ['Run-flat tires', 'Spikes do nothing to your own cars, apart from the noise'],
  pockets: ['Deep pockets', 'Every job pays a quarter more'], fingers: ['Light fingers', 'The marker moves slower when you are borrowing things'], bottle: ['A bigger bottle', 'Your boost is ready again in half the time'], uncle: ['An uncle with a garage', 'Repairs and new plates cost half as much'],
};
/** What the other garage pays for a car, and no questions. */
export const CHOP: Partial<Record<CarId, number>> = { hatch: 120, sedan: 170, wagon: 150, van: 190, pickup: 230, suv: 260, truck: 300, sports: 480, taxi: 140 };
export interface CitCareer { merit: number; rank: number; day: number; owed: number; perks: CitId[]; /** Dollars. */ cash: number; stats: { jobs: number; shady: number; tickets: number; busted: number; away: number; stolen: number; top: number; earned: number } }
export const newCit = (): CitCareer => ({ merit: 0, rank: 0, day: 1, owed: 0, perks: [], cash: 200, stats: { jobs: 0, shady: 0, tickets: 0, busted: 0, away: 0, stolen: 0, top: 0, earned: 0 } });
export type HomeId = 'motel' | 'noodle' | 'cabin' | 'beach' | 'sky';
export const HOMES: Record<HomeId, { name: string; at: string; about: string; cost: number }> = {
  motel: { name: 'Room 9 at the Sandpiper', at: 'Sandpiper Motel', about: 'A bed, a lamp, and a view of the ice machine. It is free, because of the ice machine.', cost: 0 },
  noodle: { name: 'A room over Nine Noodles', at: 'Nine Noodles', about: 'Small and warm, and it always smells of dinner.', cost: 200 },
  cabin: { name: 'A cabin in Pinewood', at: 'Pinewood Lodge', about: 'A stove, a rug, and an owl who has opinions.', cost: 400 },
  beach: { name: 'The house at Palm Shore', at: 'Sunburn Surf Shop', about: 'Big windows, blue walls, and sand in absolutely everything.', cost: 700 },
  sky: { name: 'The penthouse', at: 'Skyline Hotel', about: 'The whole top floor. The elevator says good evening.', cost: 1400 },
};
export interface Own { type: OwnId; color: number; tune: number }
export interface OffCareer { merit: number; rank: number; day: number; owed: number; perks: OffId[]; stats: { races: number; wins: number; jumps: number; goals: number; far: number }; homes: HomeId[]; home: HomeId; cars: Own[]; at: number; best: Record<string, number>; wins: string[]; air: Record<string, number>; gulls: number[]; prizes: string[]; look: number; plane?: { id: string; color: number } }
export const newOff = (): OffCareer => ({ merit: 0, rank: 0, day: 1, owed: 0, perks: [], stats: { races: 0, wins: 0, jumps: 0, goals: 0, far: 0 }, homes: ['motel'], home: 'motel', cars: [{ type: 'hatch', color: 0x2d5a3c, tune: 0 }], at: 0, best: {}, wins: [], air: {}, gulls: [], prizes: [], look: 0 });

// ── The merit shop ───────────────────────────────────────────────
export type RigId = 'police' | 'engine' | 'ambulance' | 'tow' | 'heli' | 'sky' | 'plane';
export const RIGS: Record<RigId, [string, number]> = { police: ['Patrol car', 0xffffff], engine: ['Fire engine', 0xb3150f], ambulance: ['Ambulance', 0xffffff], tow: ['Tow truck', 0xd8781c], heli: ['Police helicopter', 0x16264a], sky: ['News helicopter', 0xf0f0ee], plane: ['Cargo plane', 0xe9b23a] };
export const COATS: Record<string, [string, number, number]> = { black: ['Midnight black', 0x17191d, 120], teal: ['Harbor teal', 0x137c80, 120], blue: ['Deep sea blue', 0x1c3f9a, 120], orange: ['Sunset orange', 0xe0601a, 120], lime: ['Lime', 0x86c226, 160], pink: ['Bubblegum pink', 0xf07ab0, 200], purple: ['Purple reign', 0x5c2a9c, 200], gold: ['Solid gold', 0xe0a82a, 500] };
export type GoodId = 'priya' | 'moses' | 'dale' | 'ines' | 'cinder' | 'nut' | 'coffee' | 'bunks' | 'goat';
export const GOODS: Record<GoodId, { name: string; group: 'Crew' | 'Station dogs' | 'The station'; about: string; cost: number }> = {
  priya: { name: 'Priya Vane, records clerk', group: 'Crew', about: 'Police work pays 15% more merit. Has never lost a file. Has lost three pens, and knows who has them.', cost: 300 },
  moses: { name: 'Moses Okafor, firefighter', group: 'Crew', about: 'The marker moves slower when you cut, press and lift. Hums while working.', cost: 300 },
  dale: { name: 'Dale, just Dale', group: 'Crew', about: 'Lines the tow truck up for you in no time, and without a sound. Eats while doing it.', cost: 300 },
  ines: { name: 'Ines Marlowe, camera operator', group: 'Crew', about: 'Your news camera fills up a quarter faster. Afraid of heights. Does not talk about it.', cost: 300 },
  cinder: { name: 'Cinder, the firehouse dog', group: 'Station dogs', about: 'Rides on the fire engine and follows you around at the scene. Believes that the siren is singing.', cost: 250 },
  nut: { name: 'Lug Nut, the yard dog', group: 'Station dogs', about: 'A dachshund who guards the tow yard. Follows you everywhere on tow shifts, and fears nothing.', cost: 250 },
  coffee: { name: 'A proper coffee machine', group: 'The station', about: 'Everybody works better. 5% more merit in every job.', cost: 400 },
  bunks: { name: 'Better mattresses', group: 'The station', about: 'You start every shift rested, and run a third longer before you are out of breath.', cost: 220 },
  goat: { name: 'A golden statue of the goat', group: 'The station', about: 'Stands outside Harbor Police for everybody to see. The goat has visited it twice.', cost: 700 },
};

// ── Flying ───────────────────────────────────────────────────────
export const AIR_RANKS = steps(['Plane Washer', 'Junior Pilot', 'Island Hopper', 'Bush Pilot', 'First Officer', 'Captain', 'Senior Captain', 'Legend of the Bay']);
export type AirId = 'engines' | 'seats' | 'straps' | 'tires' | 'tips' | 'otto';
export const AIR_PERKS: Record<AirId, [string, string]> = {
  engines: ['Bigger engines', 'The plane flies a sixth faster, and leaves the ground sooner'], seats: ['Soft seats', 'Passengers only mind half as much'], straps: ['Proper straps', 'Cargo only suffers half as much'],
  tires: ['Big soft tires', 'Every landing feels gentler than it was'], tips: ['Known on every island', 'Every job is worth a fifth more'], otto: ["Otto's license", 'You get full merit when Otto lands for you'],
};
export interface AirCareer { merit: number; rank: number; day: number; owed: number; perks: AirId[]; stats: { flights: number; people: number; cargo: number; butter: number; trips?: number; tricks?: number }; /** The plane last flown, the balloons found, and the best times and scores. */ plane?: PlaneId; found?: number[]; best?: Record<string, number> }
export const newAir = (): AirCareer => ({ merit: 0, rank: 0, day: 1, owed: 0, perks: [], stats: { flights: 0, people: 0, cargo: 0, butter: 0 } });
