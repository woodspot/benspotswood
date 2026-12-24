// Gridhaven: every building, price and number the game is balanced on.
export const W = 72, H = 72, N = W * H;
export const SEA = 0, MUD = 1, MEADOW = 2, RIDGE = 3;
export const EMPTY = 0, LANE = 1, AVENUE = 2, HOMES = 3, TRADE = 4, YARDS = 5, BUILDING = 6, WALL = 7;
export const MAX_LEVEL = 5;
export const DAYS = 30;

/** People living in a plot of homes, or working in a plot of trade or yards, at each level. */
export const HOLDS: Record<number, number[]> = {
  [HOMES]: [0, 6, 15, 30, 52, 80],
  [TRADE]: [0, 4, 10, 20, 34, 52],
  [YARDS]: [0, 6, 14, 25, 40, 58],
};
export const LANE_CAP = 150, AVENUE_CAP = 520;

export type Service = 'watch' | 'fire' | 'health' | 'school' | 'joy';
export const SERVICES: Service[] = ['watch', 'fire', 'health', 'school', 'joy'];

export interface Building {
  name: string; about: string; size: number; cost: number; upkeep: number;
  power?: number; water?: number; smoke?: number; shore?: boolean; export?: number;
  service?: Service; reach?: number; strength?: number; roof: string; mark: string;
}
/** Index 0 is unused: tiles store the building's number, and 0 means none. */
export const BUILDINGS: (Building | null)[] = [
  null,
  { name: 'Wind sails', about: 'A little clean power. Half as much again on a ridge.', size: 1, cost: 650, upkeep: 14, power: 260, roof: '#e9e0c8', mark: 'sails' },
  { name: 'Tide mill', about: 'Clean power from the channel. Must touch water.', size: 2, cost: 2400, upkeep: 55, power: 950, shore: true, roof: '#7fa6a8', mark: 'wheel' },
  { name: 'Peat burner', about: 'Plenty of power and plenty of smoke. Keep it away from homes.', size: 2, cost: 1900, upkeep: 110, power: 1700, smoke: 260, roof: '#8c6f5c', mark: 'stack' },
  { name: 'Spring pump', about: 'Fresh water for a small district.', size: 1, cost: 450, upkeep: 16, water: 420, roof: '#b9d3d6', mark: 'drop' },
  { name: 'Waterworks', about: 'Cleans channel water for thousands. Must touch water.', size: 2, cost: 2500, upkeep: 85, water: 2600, shore: true, roof: '#8fb7c4', mark: 'drop' },
  { name: 'Watch house', about: 'Lamplighters and wardens keep crime down nearby.', size: 1, cost: 850, upkeep: 60, service: 'watch', reach: 13, strength: 1, roof: '#5f6f94', mark: 'lamp' },
  { name: 'Bucket house', about: 'A fire crew: fewer fires, and quick to put them out.', size: 1, cost: 850, upkeep: 60, service: 'fire', reach: 13, strength: 1, roof: '#b9543f', mark: 'bell' },
  { name: 'Infirmary', about: 'Keeps people well. Needed for the tallest homes.', size: 2, cost: 1700, upkeep: 115, service: 'health', reach: 16, strength: 1, roof: '#e6ddd2', mark: 'cross' },
  { name: 'Schoolhouse', about: 'Skilled people draw better shops and cleaner yards.', size: 2, cost: 1500, upkeep: 100, service: 'school', reach: 15, strength: 1, roof: '#c98d4b', mark: 'book' },
  { name: 'Garden', about: 'A small green that lifts the plots around it.', size: 1, cost: 110, upkeep: 4, service: 'joy', reach: 5, strength: 0.5, roof: '#9cba7f', mark: 'tree' },
  { name: 'Band pavilion', about: 'Music on summer nights. Lifts a whole district.', size: 2, cost: 1900, upkeep: 60, service: 'joy', reach: 13, strength: 0.9, roof: '#d59aa6', mark: 'note' },
  { name: 'Trading quay', about: 'Ships carry goods away, so the town can support more yards. Must touch water.', size: 2, cost: 2600, upkeep: 75, shore: true, export: 260, roof: '#a98c62', mark: 'anchor' },
];

export type ToolId = 'pan' | 'ask' | 'lane' | 'avenue' | 'homes' | 'trade' | 'yards' | 'wall' | 'clear' | `b${number}`;
export const PRICE = { lane: 12, avenue: 42, homes: 10, trade: 12, yards: 12, wall: 45, clear: 4 };
export const STAGES: [number, string, number][] = [
  [0, 'Landing', 0], [100, 'Hamlet', 500], [500, 'Village', 1000], [2000, 'Market town', 2500],
  [6000, 'Harbor town', 5000], [12000, 'Large town', 10000], [25000, 'Grand haven', 20000],
];
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
