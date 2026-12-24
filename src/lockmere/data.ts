// Lockmere: every room, rule, wage and price the game is balanced on.
export const S = 48, N = S * S, MID = 24;
export const TICKS = 12, DAY = 24 * TICKS; // one tick is five minutes

export type RoomId = 'reception' | 'cells' | 'quiet' | 'kitchen' | 'canteen' | 'showers' | 'yard' | 'workshop' | 'classroom' | 'counsel' | 'library' | 'clinic' | 'visiting' | 'staff' | 'tower';
export interface RoomType { name: string; about: string; min: [number, number]; cost: number; per: number; unit: string; floor: string; upkeep: number; needs?: StaffId }
/** `per` is how many floor tiles each place takes; cost and upkeep are per tile. */
export const ROOMS: Record<RoomId, RoomType> = {
  reception: { name: 'Reception', about: 'New arrivals are checked in and searched here.', min: [3, 3], cost: 40, per: 2, unit: 'places', floor: '#b9b3a4', upkeep: 0.6 },
  cells: { name: 'Cell wing', about: 'Where people sleep. More floor each means less friction.', min: [3, 3], cost: 70, per: 3, unit: 'beds', floor: '#a8a29a', upkeep: 1 },
  quiet: { name: 'Isolation', about: 'Holds people apart after violence. Safe for others, hard on them.', min: [2, 2], cost: 90, per: 3, unit: 'places', floor: '#7f8790', upkeep: 1.2 },
  kitchen: { name: 'Kitchen', about: 'Each tile makes three meals a sitting. Needs cooks.', min: [3, 2], cost: 90, per: 1 / 3, unit: 'meals', floor: '#d8d3c0', upkeep: 1.5, needs: 'cook' },
  canteen: { name: 'Canteen', about: 'Where meals are eaten.', min: [3, 3], cost: 45, per: 0.9, unit: 'seats', floor: '#c9b58d', upkeep: 0.6 },
  showers: { name: 'Showers', about: 'Used in wash hours.', min: [2, 2], cost: 60, per: 0.5, unit: 'places', floor: '#9fc0c4', upkeep: 1 },
  yard: { name: 'Yard', about: 'Fresh air, exercise and company. Rivals meet here too.', min: [4, 4], cost: 12, per: 2, unit: 'places', floor: '#8fa56f', upkeep: 0.2 },
  workshop: { name: 'Workshop', about: 'Work earns money for the prison. Tools go missing from here.', min: [3, 3], cost: 75, per: 3, unit: 'jobs', floor: '#b08e63', upkeep: 1.2 },
  classroom: { name: 'Classroom', about: 'Skills for life outside. Needs teachers.', min: [3, 3], cost: 65, per: 2, unit: 'desks', floor: '#c7a878', upkeep: 0.8, needs: 'teacher' },
  counsel: { name: 'Counseling', about: 'Treatment for anger and addiction. Needs counselors.', min: [2, 2], cost: 75, per: 2, unit: 'chairs', floor: '#b7a3b5', upkeep: 0.8, needs: 'counselor' },
  library: { name: 'Library', about: 'A calm place to spend free hours.', min: [3, 3], cost: 55, per: 2, unit: 'places', floor: '#a98a72', upkeep: 0.6 },
  clinic: { name: 'Clinic', about: 'Heals injury and illness. Needs nurses.', min: [2, 2], cost: 100, per: 3, unit: 'beds', floor: '#cfdcd6', upkeep: 1.5, needs: 'nurse' },
  visiting: { name: 'Visiting room', about: 'Family visits steady people. They also let things slip in.', min: [3, 3], cost: 55, per: 3, unit: 'tables', floor: '#c4a5a0', upkeep: 0.7 },
  staff: { name: 'Staff room', about: 'Rested officers notice more. One place per four staff.', min: [2, 2], cost: 50, per: 1, unit: 'places', floor: '#94a0b3', upkeep: 0.6 },
  tower: { name: 'Lookout', about: 'Watches the fence around it, day and night.', min: [2, 2], cost: 350, per: 4, unit: 'post', floor: '#6f7884', upkeep: 4 },
};
export const PATH_COST = 8, LAND_COST = [9000, 16000, 26000], HALVES = [12, 16, 20, 23];
export const FENCES: [string, number][] = [['Mesh fence', 0], ['Double fence', 7000], ['Stone wall', 18000]];

export type StaffId = 'officer' | 'cook' | 'teacher' | 'nurse' | 'counselor';
export const STAFF: Record<StaffId, { name: string; wage: number; hire: number; about: string; coat: string; per?: number }> = {
  officer: { name: 'Officer', wage: 115, hire: 300, about: 'Patrols, searches and steps in. About one for every five inmates.', coat: '#2f4468' },
  cook: { name: 'Cook', wage: 85, hire: 200, about: 'Each can feed twenty.', coat: '#f2ede0', per: 20 },
  teacher: { name: 'Teacher', wage: 125, hire: 350, about: 'Each can teach ten at a time.', coat: '#7a4f3a', per: 10 },
  nurse: { name: 'Nurse', wage: 135, hire: 400, about: 'Each can treat five at a time.', coat: '#e9f3f0', per: 5 },
  counselor: { name: 'Counselor', wage: 135, hire: 400, about: 'Each can see six at a time.', coat: '#76557c', per: 6 },
};

export type Hour = 'sleep' | 'meal' | 'wash' | 'yard' | 'work' | 'free' | 'lock';
export const HOURS: Record<Hour, { name: string; color: string }> = {
  sleep: { name: 'Sleep', color: '#46506b' }, meal: { name: 'Meal', color: '#d39a4a' }, wash: { name: 'Wash', color: '#79aeb6' }, yard: { name: 'Yard', color: '#83a35d' },
  work: { name: 'Work and class', color: '#a8714d' }, free: { name: 'Free time', color: '#c9b26b' }, lock: { name: 'Locked in', color: '#7b7580' },
};
export const PLAN: Hour[] = ['sleep', 'sleep', 'sleep', 'sleep', 'sleep', 'sleep', 'wash', 'meal', 'work', 'work', 'work', 'yard', 'meal', 'work', 'work', 'yard', 'free', 'free', 'meal', 'free', 'free', 'lock', 'sleep', 'sleep'];

export interface Rule { id: RuleId; name: string; options: [string, string][] }
export type RuleId = 'search' | 'visits' | 'pay' | 'meals' | 'answer' | 'manner' | 'program' | 'crowd';
export const RULES: Rule[] = [
  { id: 'search', name: 'Searches', options: [['None', 'No friction, but anything gets in'], ['Now and then', 'A light touch'], ['Regular', 'Finds most things, and annoys people'], ['Constant', 'Finds nearly everything. Deeply resented']] },
  { id: 'visits', name: 'Family visits', options: [['Not allowed', 'Nothing slips in, and hope runs out'], ['Some free hours', 'Half of free time'], ['Every free hour', 'Best for morale, worst for smuggling']] },
  { id: 'pay', name: 'Pay for work', options: [['Nothing', 'All the profit is yours'], ['Token', '10 a day each'], ['Fair', '25 a day each. People take pride in it']] },
  { id: 'meals', name: 'Meals', options: [['Cheap', '4 a meal'], ['Decent', '7 a meal'], ['Good', '12 a meal']] },
  { id: 'answer', name: 'After a fight', options: [['Talk it through', 'Slow, builds trust, risks a repeat'], ['Lose free time', 'Kept in the cell for a day'], ['Isolation', 'Two days apart, if there is room']] },
  { id: 'manner', name: 'Officer manner', options: [['Friendly', 'Calmer, but slower to act'], ['Firm but fair', 'A balance'], ['Harsh', 'Quick control, growing anger, and inspectors notice']] },
  { id: 'program', name: 'Work hours go to', options: [['Mostly work', 'Money first'], ['An even split', 'Some of each'], ['Mostly learning', 'Fewer people come back']] },
  { id: 'crowd', name: 'Cell sharing', options: [['Room to breathe', 'Three quarters of beds used'], ['Full', 'Every bed used'], ['Double up', 'Half as many again. Cheap and tense']] },
];
export const LEVELS = [
  { name: 'Low risk', pay: 78, coat: '#7fa08a', days: [5, 14] }, { name: 'Medium risk', pay: 108, coat: '#d0a24c', days: [9, 24] }, { name: 'High risk', pay: 158, coat: '#8d4f6e', days: [16, 40] },
] as const;
export const CREWS = ['', 'the Lanterns', 'North Shore', 'the Tallymen'];
export const FIRST = 'Abel Amos Anton Bako Basil Benno Caspar Cato Dario Desmond Edric Elias Emil Enzo Farid Felix Gideon Hale Hugo Idris Ivo Jarek Jonah Kaleb Kofi Lars Leon Luca Malik Marek Milo Nico Oren Otis Pavel Quinn Rafi Remy Rolf Samir Silas Tariq Theo Tobias Umar Viktor Wade Yusuf Zane'.split(' ');
export const LAST = 'Ashdown Barrow Birch Calloway Crane Dell Drummond Eastman Fenn Foss Garrick Hale Harker Holt Ingram Kessler Lomax Marlow Mercer Nash Oakes Pell Pryor Quarry Rook Sable Sexton Strand Tarn Thorne Vane Voss Wexley Yarrow'.split(' ');
