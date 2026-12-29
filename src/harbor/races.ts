// Street races and stunt jumps: where they are, and what they are called.
import type { City } from './city';

export interface Race { id: string; name: string; about: string; way: [number, number][]; purse: number; hard: number }
export const RACES: Race[] = [
  { id: 'dash', name: 'The Harbor Dash', about: 'Along the water, once round Old Town, and back to the water. The gulls have seats.', way: [[-664, 620], [530, 620], [530, 276], [176, 276], [176, 620], [-284, 620]], purse: 40, hard: 0 },
  { id: 'ring', name: 'The Westgate Ring', about: 'Two laps round the mall and the arena. Four corners, all of them right-handed, all of them regretted.', way: [[-284, 276], [-664, 276], [-664, 0], [-284, 0], [-284, 276], [-664, 276], [-664, 0], [-284, 0], [-284, 276]], purse: 45, hard: 0.02 },
  { id: 'pine', name: 'Pine to Pier', about: 'From the woods to the sea. Mostly downhill. Mostly.', way: [[176, -235], [436, -235], [436, 276], [750, 276], [750, 620], [436, 620]], purse: 45, hard: 0.03 },
  { id: 'iron', name: 'The Foundry Run', about: 'Long straights, heavy trucks, and a smell of hot metal.', way: [[436, 276], [1446, 276], [1446, -166], [1734, -166], [1734, 620], [1254, 620]], purse: 60, hard: 0.05 },
  { id: 'long', name: 'The Long Way Round', about: 'Once round the whole west of the city. Bring a sandwich.', way: [[750, 0], [-950, 0], [-950, 620], [750, 620], [750, 0]], purse: 90, hard: 0.06 },
];
/** Every crossing on the way, in order. */
export function course(C: City, r: Race): number[] { const l: number[] = []; for (const [x, z] of r.way) { const n = C.nearest(x, z).id; if (!l.length) { l.push(n); continue; } l.push(...C.route(l[l.length - 1], n).slice(1)); } return l; }
/** The crossings that have to be driven through: every corner, and now and then on a straight. */
export function gates(C: City, l: number[]): number[] { const N = C.nodes, o: number[] = []; let since = 0; for (let k = 1; k < l.length; k++) { since++; const a = N[l[k - 1]], b = N[l[k]], c = N[l[k + 1]]; if (!c || Math.abs((b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x)) > 1 || since > 3) { o.push(k); since = 0; } } return o; }

export interface Jump { id: string; name: string; x: number; z: number; h: number; about: string }
const E = Math.PI / 2;
/** Each on a long straight street, which is closed off while you try. */
export const JUMPS: Jump[] = [
  { id: 'sea', name: 'The Seafront Flyer', x: -40, z: 620, h: E, about: 'Salt air, sea view, and a row of buses.' },
  { id: 'old', name: 'Alder Avenue Leap', x: 0, z: 230, h: 0, about: 'Three people have complained already, and you have not even started.' },
  { id: 'pine', name: 'The Pinewood Drop', x: 176, z: 50, h: 0, about: 'The squirrels will be keeping score.' },
  { id: 'west', name: 'Westgate Air', x: -284, z: 50, h: 0, about: 'The arena crowd can see you from here. No pressure.' },
  { id: 'fern', name: 'Fernhill Hop', x: -236, z: -235, h: E, about: 'A quiet street, until now.' },
  { id: 'neon', name: 'The Eastbank Arc', x: 1300, z: 276, h: E, about: 'At night you can see the whole city from the top, very briefly.' },
  { id: 'iron', name: 'Ironside Over', x: 1446, z: 140, h: 0, about: 'The buses are borrowed. The depot would like them back.' },
  { id: 'palm', name: 'The Flamingo', x: -664, z: 230, h: 0, about: 'Land on both legs.' },
];
/** How many buses each try has. */
export const ROWS = [6, 11, 16, 21];
