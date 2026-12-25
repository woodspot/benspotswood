// Lockmere: every room, rule, wage and price the game is balanced on.
export const S = 48, N = S * S, MID = 24;
export const TICKS = 12, DAY = 24 * TICKS; // one tick is five minutes

export type RoomId = 'reception' | 'cells' | 'quiet' | 'kitchen' | 'canteen' | 'showers' | 'yard' | 'workshop' | 'classroom' | 'counsel' | 'library' | 'clinic' | 'visiting' | 'staff' | 'tower' | 'chapel' | 'gym' | 'laundry' | 'farm' | 'kennel' | 'armory' | 'plant' | 'pump' | 'store';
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
  chapel: { name: 'Chapel', about: 'Quiet and hope, for any faith or none. Used in free hours.', min: [3, 3], cost: 60, per: 1.5, unit: 'seats', floor: '#b79f86', upkeep: 0.6 },
  gym: { name: 'Gym', about: 'Works off anger, and keeps people moving when the yard is wet.', min: [3, 3], cost: 70, per: 2, unit: 'places', floor: '#8b8f98', upkeep: 0.9 },
  laundry: { name: 'Laundry', about: 'Work that earns nothing but keeps everybody cleaner for longer.', min: [2, 2], cost: 70, per: 2, unit: 'jobs', floor: '#a9bcc4', upkeep: 1 },
  farm: { name: 'Farm garden', about: 'Outdoor work that cuts the food bill. Almost nothing grows in winter.', min: [4, 3], cost: 22, per: 3, unit: 'jobs', floor: '#7d6243', upkeep: 0.2 },
  kennel: { name: 'Dog kennels', about: 'One dog for each place, paired with an officer. Dogs find more and chase further.', min: [2, 2], cost: 85, per: 2, unit: 'dogs', floor: '#a79a80', upkeep: 3 },
  plant: { name: 'Power house', about: 'Generators that start by themselves when the valley line cannot keep up. They burn fuel, and wear out without a mechanic.', min: [3, 3], cost: 160, per: 1, unit: 'generator bays', floor: '#8d8f8a', upkeep: 1.5, needs: 'mechanic' },
  pump: { name: 'Pump house', about: 'Your own well and water tank. The pumps need power, and a mechanic now and then.', min: [2, 2], cost: 150, per: 1, unit: 'pump bays', floor: '#93a7ae', upkeep: 1.5, needs: 'mechanic' },
  store: { name: 'Storeroom', about: 'Food, supplies and fuel for the days when no truck comes.', min: [3, 3], cost: 45, per: 1, unit: 'shelves', floor: '#b5a58c', upkeep: 0.4 },
  armory: { name: 'Armory', about: 'Shields and helmets end trouble sooner. Nobody likes to see it.', min: [2, 2], cost: 140, per: 4, unit: 'racks', floor: '#6c727b', upkeep: 2 },
};
export const PATH_COST = 8, LAND_COST = [9000, 16000, 26000], HALVES = [12, 16, 20, 23];
export const FENCES: [string, number][] = [['Mesh fence', 0], ['Double fence', 7000], ['Stone wall', 18000]];

export type StaffId = 'officer' | 'cook' | 'teacher' | 'nurse' | 'counselor' | 'mechanic';
export const STAFF: Record<StaffId, { name: string; wage: number; hire: number; about: string; coat: string; per?: number }> = {
  officer: { name: 'Officer', wage: 115, hire: 300, about: 'Patrols, searches and steps in. About one for every five inmates.', coat: '#2f4468' },
  cook: { name: 'Cook', wage: 85, hire: 200, about: 'Each can feed twenty.', coat: '#f2ede0', per: 20 },
  teacher: { name: 'Teacher', wage: 125, hire: 350, about: 'Each can teach ten at a time.', coat: '#7a4f3a', per: 10 },
  nurse: { name: 'Nurse', wage: 135, hire: 400, about: 'Each can treat five at a time.', coat: '#e9f3f0', per: 5 },
  counselor: { name: 'Counselor', wage: 135, hire: 400, about: 'Each can see six at a time.', coat: '#76557c', per: 6 },
  mechanic: { name: 'Mechanic', wage: 120, hire: 350, about: 'Mends blown fuses, looks after generators and pumps, and repairs fire damage.', coat: '#c07a35' },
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

// ── People ─────────────────────────────────────────────────────
export type TraitId = 'peace' | 'hot' | 'reader' | 'schemer' | 'home' | 'worker' | 'joker' | 'loner';
export const TRAITS: Record<TraitId, [string, string]> = {
  peace: ['Peacemaker', 'rarely fights'], hot: ['Hothead', 'quick to fight'], reader: ['Reader', 'learns fast'], schemer: ['Schemer', 'always has something hidden'],
  home: ['Homebody', 'misses family more than most'], worker: ['Hard worker', 'gets more done'], joker: ['Joker', 'makes friends easily'], loner: ['Loner', 'does not mind being alone'],
};
export const BEFORE = 'baker;roofer;bus driver;deckhand;barber;night porter;line cook;welder;florist;stagehand;courier;tiler;card dealer;farmhand;piano tuner;locksmith;fairground hand;bookkeeper'.split(';');
export const HOPES = 'open a small cafe;see the sea again;finish school;mend things with a brother;be home for a birthday;get a dog;drive a truck across the country;learn to swim;pay back an old friend;be forgotten by everyone;teach somebody a trade;sleep with the window open'.split(';');
export const CREW_FIRST = 'Ada Bea Bruno Carla Celia Dinah Dov Edda Elsa Farah Greta Hana Ines Iris Jonas Jude Karim Lena Lotte Magnus Mara Mina Nadia Nils Olga Priya Rosa Ruben Selma Sven Tess Uma Vera Willa Yara Zoe'.split(' ');

// ── Upgrades ───────────────────────────────────────────────────
export type UpgradeId = 'cameras' | 'detectors' | 'scanner' | 'ovens' | 'training' | 'solar' | 'beds' | 'phones' | 'climate' | 'medicine' | 'learning' | 'extinguishers' | 'backup' | 'sprinklers' | 'floors' | 'xray';
export const UPGRADES: { id: UpgradeId; name: string; about: string; cost: number; name_: number }[] = [
  { id: 'phones', name: 'Phone booths', about: 'People miss their families a third less.', cost: 3500, name_: 0 },
  { id: 'extinguishers', name: 'Fire extinguishers', about: 'Staff put fires out more than twice as fast.', cost: 3000, name_: 0 },
  { id: 'backup', name: 'Backup batteries', about: 'When the power fails, cell doors stay shut and a dim light stays on.', cost: 5500, name_: 30 },
  { id: 'detectors', name: 'Metal detectors', about: 'Two thirds fewer tools and blades leave the workshop.', cost: 6000, name_: 35 },
  { id: 'ovens', name: 'Better kitchens', about: 'Kitchens make half as many meals again, for a fifth less money.', cost: 7500, name_: 40 },
  { id: 'beds', name: 'Proper mattresses', about: 'People wake rested, and a little less angry.', cost: 8000, name_: 45 },
  { id: 'cameras', name: 'Cameras', about: 'Every room counts as watched. Fewer fights start, and escapes are harder to plan.', cost: 12000, name_: 50 },
  { id: 'scanner', name: 'Visitor scanner', about: 'Four fifths less gets in through the visiting room.', cost: 9000, name_: 50 },
  { id: 'xray', name: 'Truck scanner', about: 'Finds nearly everything hidden in a delivery, without holding up the driver.', cost: 8000, name_: 45 },
  { id: 'floors', name: 'Deep foundations', about: 'Tunnels take three times as long to dig.', cost: 10000, name_: 50 },
  { id: 'sprinklers', name: 'Sprinklers', about: 'Every room fights its own fires, while there is water.', cost: 12000, name_: 50 },
  { id: 'medicine', name: 'Medical store', about: 'The clinic works half as fast again, and flu does far less harm.', cost: 9500, name_: 50 },
  { id: 'training', name: 'Job training', about: 'Workshop hours prepare people for release almost as well as class.', cost: 11000, name_: 55 },
  { id: 'learning', name: 'Open learning', about: 'Classes teach half as much again.', cost: 13000, name_: 60 },
  { id: 'climate', name: 'Heating and cooling', about: 'Heatwaves and winters stop making people angry.', cost: 14000, name_: 60 },
  { id: 'solar', name: 'Solar roof and batteries', about: 'Rooms cost a quarter less to run, and cell wings never go dark.', cost: 22000, name_: 65 },
];

// ── Workshop products ──────────────────────────────────────────
export type ProductId = 'plates' | 'furniture' | 'bread' | 'clothes' | 'toys';
/** `worth` is the usual price and `swing` how far it moves from day to day. */
export const PRODUCTS: Record<ProductId, { name: string; about: string; worth: number; swing: number }> = {
  plates: { name: 'License plates', about: 'Dull, steady money', worth: 1, swing: 0.02 }, furniture: { name: 'Furniture', about: 'Pays best, and more tools go missing', worth: 1.25, swing: 0.07 },
  bread: { name: 'Bread', about: 'Sells for less, but cuts your food bill by a tenth', worth: 0.88, swing: 0.04 }, clothes: { name: 'Work clothes', about: 'A fair price that moves about', worth: 1.05, swing: 0.09 },
  toys: { name: 'Wooden toys', about: 'Slow in spring, wanted badly before midwinter', worth: 1, swing: 0.05 },
};
export const RETOOL = 300;

export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'], SEASON = 10; // days in each
export const SITES = [{ name: 'Lakeside', about: 'Pines, a beach and cold water' }, { name: 'Moorland', about: 'Heather, rocks and a lot of sky' }, { name: 'Red canyon', about: 'Dry ground and warm stone' }];
export const SITE_COST = 45000, SITE_NAME = 60, SITE_BUILT = 22000;

// ── Power and water ────────────────────────────────────────────
/** What each tile draws when the room is busy: power, then water. Rooms not listed use a little light. */
export const DRAW: Partial<Record<RoomId, [number, number]>> = {
  cells: [0.12, 0.1], quiet: [0.15, 0.1], reception: [0.15, 0], kitchen: [0.8, 0.5], canteen: [0.1, 0.05], showers: [0.3, 0.8], yard: [0, 0], workshop: [0.5, 0], classroom: [0.12, 0], clinic: [0.4, 0.2], tower: [0.75, 0],
  gym: [0.15, 0.05], laundry: [0.6, 0.8], farm: [0, 0.25], kennel: [0.05, 0.1], pump: [0.8, 0], plant: [0, 0], store: [0.15, 0],
};
/** The lines from the valley: what each size carries, and what the next size costs. */
export const MAINS = { power: [60, 110, 180, 270], water: [35, 65, 110, 170] }, MAINS_COST = [0, 3000, 6000, 10000];
export const PLANT = 7, PUMP = 9; // what one tile of generators or pumps gives
export const REPAIR = 700, CREW_COST = 1200;

// ── Deliveries ─────────────────────────────────────────────────
export type StockId = 'food' | 'goods' | 'fuel';
export const STOCKS: Record<StockId, { name: string; unit: string; about: string; price: number }> = {
  food: { name: 'Food', unit: 'meals', about: 'Paid for as it is eaten.', price: 0 }, goods: { name: 'Supplies', unit: 'boxes', about: 'Wood, cloth, soap and bandages. Workshops slow to a crawl without them.', price: 5 }, fuel: { name: 'Fuel', unit: 'cans', about: 'Only burned when the generators run.', price: 6 },
};
export const SUPPLIERS: { name: string; about: string; price: number; risk: number; late: number }[] = [
  { name: 'Barrow Brothers', about: 'An eighth cheaper. Often late, and not careful about who loads the truck', price: 0.88, risk: 0.42, late: 0.16 },
  { name: 'Valley Freight', about: 'Ordinary prices, ordinary drivers', price: 1, risk: 0.18, late: 0.05 },
  { name: 'Marrable and Daughter', about: 'A sixth dearer. Never late, and they seal every box', price: 1.16, risk: 0.04, late: 0 },
];
export const CHECKS: [string, string][] = [['Wave it through', 'Quick. Anything could be in there, coming or going'], ['Look inside', 'One officer for an hour. Finds about half'], ['Unload every box', 'One officer until the afternoon. Finds nearly everything']];

// ── Wings ──────────────────────────────────────────────────────
export const WINGS: [string, string][] = [['Alder', '#5f9a72'], ['Birch', '#c79a3e'], ['Cedar', '#a9526b'], ['Dogwood', '#5a82b8'], ['Elm', '#8a6bb0'], ['Fir', '#4d9a9a'], ['Gorse', '#b8763a'], ['Hazel', '#7c8a4a']];
