// Gridhaven: every building, price and number the game is balanced on.
export const W = 72, H = 72, N = W * H;
export const SEA = 0, MUD = 1, MEADOW = 2, RIDGE = 3;
export const EMPTY = 0, LANE = 1, AVENUE = 2, HOMES = 3, TRADE = 4, YARDS = 5, BUILDING = 6, WALL = 7, SPAN = 8, RAIL = 9;
/** What a tile's track layer holds: tram rails laid in a road, and railway. A road with railway is a level crossing. */
export const TRAM = 1, TRAIN = 2;
export const MAX_LEVEL = 5;
export const DAYS = 30;

/** People living in a plot of homes, or working in a plot of trade or yards, at each level. */
export const HOLDS: Record<number, number[]> = {
  [HOMES]: [0, 6, 15, 30, 52, 80],
  [TRADE]: [0, 4, 10, 20, 34, 52],
  [YARDS]: [0, 6, 14, 25, 40, 58],
};
export const LANE_CAP = 150, AVENUE_CAP = 520, SPAN_CAP = 1600;

export type Service = 'watch' | 'fire' | 'health' | 'school' | 'joy';
export const SERVICES: Service[] = ['watch', 'fire', 'health', 'school', 'joy'];

export interface Building {
  name: string; about: string; size: number; cost: number; upkeep: number;
  power?: number; water?: number; smoke?: number; shore?: boolean; export?: number;
  service?: Service; reach?: number; strength?: number; roof: string; mark: string;
  /** A second thing it does, at its own strength. */ also?: [Service, number];
  /** The town must have grown to this stage. */ stage?: number;
  /** Landmarks: only one of each, and each one lifts everybody's mood. */ grand?: boolean;
  /** Visitors it brings, and beds for them. */ draw?: number; beds?: number;
  /** Extra shoppers it brings to trade. */ shoppers?: number; travel?: boolean;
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
  { name: 'Gasworks', about: 'Power for thousands, with a third of the smoke of peat for what it gives.', size: 3, cost: 7800, upkeep: 260, power: 5200, smoke: 240, stage: 4, roof: '#5d6a6e', mark: 'gas' },
  { name: 'Reservoir', about: 'Water for a whole town, and a pleasant place to walk.', size: 3, cost: 6400, upkeep: 170, water: 7800, stage: 3, service: 'joy', reach: 7, strength: 0.4, roof: '#7e9a8c', mark: 'drop' },
  { name: 'Watch hall', about: 'Cells, clerks and night patrols. Does the work of three watch houses.', size: 2, cost: 3400, upkeep: 165, service: 'watch', reach: 23, strength: 1.15, stage: 3, roof: '#46557a', mark: 'lamp' },
  { name: 'Engine house', about: 'Steam pumps and long ladders. Does the work of three bucket houses.', size: 2, cost: 3400, upkeep: 165, service: 'fire', reach: 23, strength: 1.15, stage: 3, roof: '#8f3527', mark: 'bell' },
  { name: 'Hospital', about: 'Wards and surgeons for a whole side of town.', size: 3, cost: 7000, upkeep: 330, service: 'health', reach: 29, strength: 1.15, stage: 4, roof: '#c9d2cc', mark: 'cross' },
  { name: 'College', about: 'Skilled people for a whole side of town: cleaner yards, better shops, and students who visit.', size: 3, cost: 7000, upkeep: 320, service: 'school', reach: 28, strength: 1.15, stage: 4, draw: 25, roof: '#7a5a3a', mark: 'book' },
  { name: 'Library', about: 'Quiet, warm and free. Part school, part pleasure.', size: 2, cost: 2100, upkeep: 85, service: 'school', reach: 14, strength: 0.65, also: ['joy', 0.4], stage: 2, roof: '#5f7a62', mark: 'book' },
  { name: 'Resting ground', about: 'A peaceful place for those who have gone. From a Market town on, people want one for every 6,000 of them.', size: 2, cost: 1200, upkeep: 30, service: 'joy', reach: 5, strength: 0.15, stage: 2, roof: '#6c7f66', mark: 'tree' },
  { name: 'Market hall', about: 'Stalls under glass. Shoppers come from all over, so the town can support more trade.', size: 2, cost: 2800, upkeep: 90, service: 'joy', reach: 9, strength: 0.4, shoppers: 130, draw: 15, stage: 2, roof: '#4f7f7a', mark: 'stall' },
  { name: 'Bathhouse', about: 'Hot water and good company. Part health, part pleasure.', size: 2, cost: 2300, upkeep: 95, service: 'joy', reach: 12, strength: 0.7, also: ['health', 0.5], stage: 2, draw: 10, roof: '#5f9aa3', mark: 'drop' },
  { name: 'Great park', about: 'A lake, a lawn and long walks. Lifts everything around it.', size: 3, cost: 2900, upkeep: 60, service: 'joy', reach: 14, strength: 1.05, stage: 2, draw: 12, roof: '#86ab66', mark: 'tree' },
  { name: 'Sports ground', about: 'Ten thousand voices on a Saturday. Loved for miles around, and a crowd on the roads.', size: 3, cost: 8200, upkeep: 240, service: 'joy', reach: 25, strength: 1, stage: 4, draw: 70, shoppers: 60, roof: '#a8583f', mark: 'note' },
  { name: 'Harbor inn', about: 'Beds for 60 visitors. Without beds, most of them go home at dusk.', size: 1, cost: 900, upkeep: 26, beds: 60, stage: 2, roof: '#a5562f', mark: 'bed' },
  { name: 'Lighthouse', about: 'Sea fog clears twice as fast and never stops the ships, and quays carry a fifth more. Must touch water.', size: 1, cost: 2600, upkeep: 45, shore: true, draw: 12, stage: 2, roof: '#b8412f', mark: 'light' },
  { name: 'Tram depot', about: 'Runs trams on every tram line joined to it, for up to 900 riders. Put it beside the line.', size: 2, cost: 2600, upkeep: 110, stage: 2, travel: true, roof: '#4a6a78', mark: 'tram' },
  { name: 'Ferry landing', about: 'Boats run between all landings on the same water, for up to 350 riders each. Build at least two. Must touch water.', size: 1, cost: 700, upkeep: 40, stage: 1, shore: true, travel: true, draw: 8, roof: '#3f6f86', mark: 'anchor' },
  { name: 'Railway station', about: 'Trains between stations, for up to 1,500 riders each. A line laid to the edge of the map also brings visitors, and carries goods away.', size: 3, cost: 8500, upkeep: 280, stage: 3, travel: true, draw: 20, roof: '#6b5148', mark: 'tram' },
  { name: 'The Great Clock', about: 'Landmark. Nobody in town is late any more, and some even look up.', size: 2, cost: 9000, upkeep: 40, stage: 2, grand: true, service: 'joy', reach: 14, strength: 0.6, draw: 60, roof: '#3f6d63', mark: 'light' },
  { name: 'Palm house', about: 'Landmark. A warm jungle under glass, in the middle of a cold delta.', size: 3, cost: 17000, upkeep: 130, stage: 3, grand: true, service: 'joy', reach: 18, strength: 0.8, draw: 110, roof: '#bfe0d6', mark: 'tree' },
  { name: 'Cathedral of Lamps', about: 'Landmark. Ten thousand small flames, seen from far out at sea.', size: 3, cost: 26000, upkeep: 120, stage: 3, grand: true, service: 'joy', reach: 24, strength: 0.8, draw: 160, roof: '#4c6275', mark: 'light' },
  { name: 'Opera house', about: 'Landmark. The singing is loud, and the hats are enormous.', size: 3, cost: 34000, upkeep: 260, stage: 4, grand: true, service: 'joy', reach: 24, strength: 0.9, draw: 190, shoppers: 80, roof: '#8a3f45', mark: 'note' },
  { name: 'Harbor palace', about: 'Landmark. Four towers, a dome and a hundred and twelve windows on the sea. The delta has a capital now.', size: 4, cost: 60000, upkeep: 420, stage: 5, grand: true, service: 'joy', reach: 30, strength: 1, draw: 330, roof: '#3e7d74', mark: 'light' },
];
/** Building numbers the rules look for by name. */
export const PEAT = 3, GARDEN = 10, REST = 20, PARK = 23, LIGHTHOUSE = 26, DEPOT = 27, FERRY = 28, STATION = 29;

export type ToolId = 'pan' | 'ask' | 'lane' | 'avenue' | 'span' | 'tram' | 'rail' | 'homes' | 'trade' | 'yards' | 'wall' | 'clear' | `b${number}`;
export const PRICE = { lane: 12, avenue: 42, span: 340, tram: 34, rail: 55, homes: 10, trade: 12, yards: 12, wall: 45, clear: 4 };
/** Tools that wait until the town has grown to a stage. */
export const OPENS: Partial<Record<ToolId, number>> = { tram: 2, rail: 3, span: 3 };
export const STAGES: [number, string, number][] = [
  [0, 'Landing', 0], [100, 'Hamlet', 500], [500, 'Village', 1000], [2000, 'Market town', 2500],
  [6000, 'Harbor town', 5000], [12000, 'Large town', 10000], [25000, 'Grand haven', 20000], [45000, 'Queen of the delta', 40000],
];
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Town rules. Each one costs somebody something. The number of rules a town can keep grows with its stage. */
export type LawId = 'schooling' | 'smoke' | 'market' | 'cheap' | 'curfew' | 'rides' | 'gardens' | 'drill' | 'roofs' | 'toll' | 'thrift' | 'guilds';
export interface Law { id: LawId; name: string; good: string; bad: string; stage: number }
export const LAWS: Law[] = [
  { id: 'gardens', name: 'Front gardens', good: 'Land is worth more everywhere', bad: 'Costs 2 crowns a month for every 100 people', stage: 0 },
  { id: 'thrift', name: 'Save water and light', good: 'Plots use a fifth less power and water', bad: 'Mood falls by 4', stage: 0 },
  { id: 'cheap', name: 'Cheap homes', good: 'Many more families want to move in', bad: 'Homes pay a fifth less tax', stage: 1 },
  { id: 'schooling', name: 'Free schooling', good: 'Schools are a third stronger, and mood rises by 3', bad: 'Costs 5 crowns a month for every 100 people', stage: 1 },
  { id: 'drill', name: 'Fire drills', good: 'Half as many fires start, and they spread less', bad: 'Yards are less keen to come', stage: 1 },
  { id: 'market', name: 'Night markets', good: 'Trade pays a quarter more tax', bad: 'Crime rises, most of all around shops', stage: 2 },
  { id: 'smoke', name: 'Smoke rules', good: 'Yards make half the smoke, and burners a third less', bad: 'Yards pay a fifth less tax, and fewer come', stage: 2 },
  { id: 'curfew', name: 'Lamps out at ten', good: 'Crime falls sharply', bad: 'Mood falls by 5, and trade slows', stage: 2 },
  { id: 'rides', name: 'Free rides', good: 'A third more people ride instead of crowding the roads', bad: 'No fares', stage: 2 },
  { id: 'toll', name: 'Harbor toll', good: 'Quays and stations pay the town for every load', bad: 'A quarter fewer goods go out', stage: 3 },
  { id: 'guilds', name: 'Fair wages', good: 'Mood rises by 6, and there are no strikes', bad: 'Trade and yards pay a sixth less tax', stage: 3 },
  { id: 'roofs', name: 'Old roofs kept', good: 'Land is worth much more, and half as many visitors again', bad: 'No more plots grow past size 4', stage: 4 },
];
