// The path through a first colony: one thing at a time, each with a small reward.
import { HALL_AT, PRINCESSES } from './data';
import { Colony } from './sim';

export interface Goal { name: string; how: string; show: 'nest' | 'meadow' | 'food' | 'prey' | 'place' | 'pale' | ''; gift: [number, number]; done: (c: Colony) => boolean; count?: (c: Colony) => [number, number] }
export const GOALS: Goal[] = [
  { name: 'Send them out', how: 'Choose Gather, then tap the seeds or the mushroom on the meadow. The scent calls your ants.', show: 'food', gift: [15, 15], done: (c) => c.markers.some((m) => m.kind === 'gather') || c.tally.nectar + c.tally.protein > 60 },
  { name: 'Dig a nursery', how: 'Choose Build, then Nursery, and place it in the soil near the surface.', show: 'nest', gift: [20, 25], done: (c) => c.rooms.some((q) => q.kind === 'nursery' && q.ready) },
  { name: 'Raise 20 ants', how: 'Protein becomes eggs. Mushrooms and prey are protein.', show: 'food', gift: [25, 15], done: (c) => c.best >= 20, count: (c) => [c.ants.length, 20] },
  { name: 'Hunt a caterpillar', how: 'Choose Rally and tap a caterpillar. They bite it down, then carry it home together.', show: 'prey', gift: [20, 20], done: (c) => c.tally.killed >= 1 },
  { name: 'Dig a larder', how: 'More room for food means fewer hungry nights.', show: 'nest', gift: [30, 20], done: (c) => c.rooms.some((q) => q.kind === 'larder' && q.ready) },
  { name: 'Raise 5 soldiers', how: 'Open the Colony page and turn up the share of soldier eggs. A raid is coming.', show: '', gift: [20, 40], done: (c) => c.soldiers >= 5, count: (c) => [c.soldiers, 5] },
  { name: 'Beat a red raid', how: 'Soldiers guard the entrance. Rally them, or sound the alarm to bring everyone in.', show: 'meadow', gift: [40, 40], done: (c) => c.raidsBeaten >= 1 || !c.red.alive },
  { name: 'Grow a fungus garden', how: 'Dig it deep: damp gardens grow twice as much.', show: 'nest', gift: [30, 30], done: (c) => c.rooms.some((q) => q.kind === 'garden' && q.ready) },
  { name: 'Claim a place', how: 'Snail shell, feather, sunstone: six places on the meadow help your colony for as long as you hold them. Rally soldiers on one and beat whatever lives there.', show: 'place', gift: [40, 40], done: (c) => c.claims >= 1 },
  { name: 'Improve a chamber', how: 'Tap a finished chamber and choose one of its two improvements. The choice is for good.', show: 'nest', gift: [30, 30], done: (c) => c.rooms.some((q) => !!q.up) },
  { name: 'Reach 100 ants', how: 'Nurseries for speed, other chambers for space, protein for eggs.', show: '', gift: [50, 50], done: (c) => c.best >= 100, count: (c) => [c.ants.length, 100] },
  { name: 'Hold off the pale ones', how: 'They come from below, through the soil. Rally works inside the nest too.', show: 'pale', gift: [50, 50], done: (c) => c.pale.beaten >= 1 || !c.pale.alive },
  { name: 'Fill the stores for winter', how: 'Nothing grows on the meadow in winter. Larders hold more; barns and gardens go on giving.', show: '', gift: [0, 60], done: (c) => c.classic || c.winter || c.yearAt().year > 1 || (c.season === 2 && c.nectar >= c.winterNeed()), count: (c) => [Math.floor(c.nectar), Math.max(1, c.winterNeed())] },
  { name: 'Dig the flight hall', how: `A big chamber for the princesses. It needs ${HALL_AT} ants and a lot of food.`, show: 'nest', gift: [40, 40], done: (c) => c.rooms.some((q) => q.kind === 'hall' && q.ready), count: (c) => [c.best, HALL_AT] },
  { name: 'Live through the winter', how: 'Keep everyone below, eat what you stored, and listen for digging.', show: '', gift: [40, 40], done: (c) => c.classic || c.yearAt().year > 1 },
  { name: 'Raise five princesses', how: 'Tap the flight hall and raise them one by one.', show: 'nest', gift: [0, 0], done: (c) => c.princesses >= PRINCESSES, count: (c) => [c.princesses, PRINCESSES] },
  { name: 'Let them fly', how: 'On a dry spring day, tap the flight hall and open the doors.', show: 'nest', gift: [0, 0], done: (c) => c.over === 'won' || c.endless },
];
