// The planes in the hangar, and what makes each one different to fly.
export type PlaneId = 'kite' | 'moth' | 'heron' | 'hornet' | 'atlas' | 'comet';
export interface Craft {
  id: PlaneId; name: string; what: string; about: string; /** All the slow speeds, next to the Kite's: how fast it must go to fly, take off and land. */ u: number; top: number; /** How hard it pulls away. */ push: number; /** How fast it leans over. */ quick: number; /** How tightly it turns. */ turn: number; /** The wheels can be put away. */ fold: boolean; /** It floats, this deep. */ float?: number; /** Loops and rolls. */ stunts?: boolean; /** Room for cargo and passengers. */ room: boolean; /** How far back to watch it from. */ back: number; color: number; /** How high the engines sound. */ tone: number; ceiling: number; /** Sits on its tail when it is slow on the ground, leaning back this far. */ sit?: number;
}
export const CRAFT: Record<PlaneId, Craft> = {
  kite: { id: 'kite', name: 'Kite', what: 'Cargo plane', about: 'Two propellers and a big door. Forgives nearly everything.', u: 1, top: 78, push: 1, quick: 1, turn: 1, fold: false, room: true, back: 1, color: 0xe9b23a, tone: 1, ceiling: 620 },
  moth: { id: 'moth', name: 'Moth', what: 'Stunt biplane', about: 'Slow, light, and happy upside down. Loops, rolls, and lands in a garden.', u: 0.74, top: 58, push: 1.15, quick: 1.5, turn: 1.2, fold: false, stunts: true, room: false, sit: 0.2, back: 0.72, color: 0xc8322a, tone: 0.84, ceiling: 620 },
  heron: { id: 'heron', name: 'Heron', what: 'Seaplane', about: 'Lands on water with the wheels up, and on runways with the wheels down. Scoops up the sea, and drops it anywhere.', u: 0.95, top: 72, push: 1.05, quick: 0.92, turn: 1, fold: true, float: 1.05, room: true, back: 1.1, color: 0xe05a28, tone: 0.95, ceiling: 620 },
  hornet: { id: 'hornet', name: 'Hornet', what: 'Vintage fighter', about: 'One huge engine with a seat behind it. Fast, sharp, and good at tricks.', u: 1.08, top: 122, push: 1.7, quick: 1.6, turn: 1.55, fold: true, stunts: true, room: false, sit: 0.15, back: 0.8, color: 0x4a6076, tone: 1.18, ceiling: 760 },
  atlas: { id: 'atlas', name: 'Atlas', what: 'Heavy hauler', about: 'Four engines, and room for a small house. Think about your turns early.', u: 1.1, top: 90, push: 0.82, quick: 0.55, turn: 0.82, fold: true, room: true, back: 1.6, color: 0x5d7d8c, tone: 0.7, ceiling: 620 },
  comet: { id: 'comet', name: 'Comet', what: 'Jet', about: 'Twice as fast as anything else here. The runway arrives sooner than you think.', u: 1.22, top: 158, push: 1.8, quick: 1.3, turn: 1.75, fold: true, stunts: true, room: true, back: 0.98, color: 0x2456a8, tone: 2.1, ceiling: 940 },
};
export const PLANES = Object.keys(CRAFT) as PlaneId[];
export type Trick = 'loop' | 'roll' | 'flip';
