// The path through a first colony: one thing at a time, each with a small reward.
import { HALL_AT, PRINCESSES } from './data';
import { Colony } from './sim';

export interface Goal { name: string; how: string; show: 'nest' | 'meadow' | 'food' | 'prey' | ''; gift: [number, number]; done: (c: Colony) => boolean; count?: (c: Colony) => [number, number] }
export const GOALS: Goal[] = [
  { name: 'Send them out', how: 'Choose Gather, then tap the seeds or the mushroom on the meadow. The scent calls your ants.', show: 'food', gift: [15, 15], done: (c) => c.markers.some((m) => m.kind === 'gather') || c.tally.nectar + c.tally.protein > 60 },
  { name: 'Dig a nursery', how: 'Choose Build, then Nursery, and place it in the soil near the surface.', show: 'nest', gift: [20, 25], done: (c) => c.rooms.some((q) => q.kind === 'nursery' && q.ready) },
  { name: 'Raise 20 ants', how: 'Protein becomes eggs. Mushrooms and prey are protein.', show: 'food', gift: [25, 15], done: (c) => c.best >= 20, count: (c) => [c.ants.length, 20] },
  { name: 'Hunt a caterpillar', how: 'Choose Rally and tap a caterpillar. They bite it down, then carry it home together.', show: 'prey', gift: [20, 20], done: (c) => c.tally.killed >= 1 },
  { name: 'Dig a larder', how: 'More room for food means fewer hungry nights.', show: 'nest', gift: [30, 20], done: (c) => c.rooms.some((q) => q.kind === 'larder' && q.ready) },
  { name: 'Raise 5 soldiers', how: 'Open the Colony page and turn up the share of soldier eggs. A raid is coming.', show: '', gift: [20, 40], done: (c) => c.soldiers >= 5, count: (c) => [c.soldiers, 5] },
  { name: 'Beat a red raid', how: 'Soldiers guard the entrance. Rally them, or sound the alarm to bring everyone in.', show: 'meadow', gift: [40, 40], done: (c) => c.raidsBeaten >= 1 || !c.red.alive },
  { name: 'Grow a fungus garden', how: 'Dig it deep: damp gardens grow twice as much.', show: 'nest', gift: [30, 30], done: (c) => c.rooms.some((q) => q.kind === 'garden' && q.ready) },
  { name: `Reach ${HALL_AT} ants`, how: 'Nurseries for speed, other chambers for space, protein for eggs.', show: '', gift: [60, 60], done: (c) => c.best >= HALL_AT, count: (c) => [c.ants.length, HALL_AT] },
  { name: 'Dig the flight hall', how: 'A big chamber for the princesses. It costs a lot, so save up.', show: 'nest', gift: [40, 40], done: (c) => c.rooms.some((q) => q.kind === 'hall' && q.ready) },
  { name: 'Raise five princesses', how: 'Tap the flight hall and raise them one by one.', show: 'nest', gift: [0, 0], done: (c) => c.princesses >= PRINCESSES, count: (c) => [c.princesses, PRINCESSES] },
  { name: 'Let them fly', how: 'On a dry day, tap the flight hall and open the doors.', show: 'nest', gift: [0, 0], done: (c) => c.over === 'won' || c.endless },
];
