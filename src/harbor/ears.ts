// What the officer can hear from where they are: worked out from the game, with no sound of its own.
import { SHORE } from './city';
import type { Rig as Rescuer } from './rescue';
type Rig = Rescuer | 'tow';
import { clamp, type CarId, type PlaceKind } from './data';
import { isOpen } from './folk';
import type { Game } from './game';
import { place } from './isles';
import { RIVER } from './outskirts';
import type { Inputs } from './traffic';

export interface Near { id: number; far: number; /** -1 is left, 1 is right. */ pan: number; v: number; /** How fast it is coming closer. */ close: number; hot: boolean; siren: boolean; type: CarId }
export interface World {
  v: number; gas: number; slip: number; siren: boolean; yelp: boolean; hurt: number; /** How clearly your own car is heard: 1 at the wheel. */ car: number; foot: boolean; air: boolean; heli: number; heliV: number; heliPan: number; /** Propellers: how hard they are working. */ prop: number; /** How high they sound: 1 for the Kite, 2 for a jet. */ tone: number;
  rain: boolean; night: number; hour: number; fog: boolean; city: number; sea: number; seaPan: number; wild: number; zone: number; near: Near[]; stride: number; soft: boolean; run: boolean; paws: number; dog: number; /** Tall walls on both sides send sounds back. */ walls: number; /** Music through a door, people talking over cups, and games bleeping: how near, and which side. */ bar: number; barPan: number; cafe: number; cafePan: number; games: number; gamesPan: number; talk: boolean; quiet: boolean; danger: number; /** The big trucks, a fire close by, and water from the hose. */ rig: Rig | null; fire: number; firePan: number; hose: number;
}
export const CALM: World = { v: 0, gas: 0, slip: 0, siren: false, yelp: false, hurt: 0, car: 0, foot: false, air: false, heli: 0, heliV: 0, heliPan: 0, prop: 0, tone: 1, rain: true, night: 1, hour: 22, fog: false, city: 0.5, sea: 0.25, seaPan: 0, wild: 0, zone: 2, near: [], stride: 0, soft: false, run: false, paws: 0, dog: 0, walls: 0.6, bar: 0, barPan: 0, cafe: 0, cafePan: 0, games: 0, gamesPan: 0, talk: false, quiet: true, danger: 0, rig: null, fire: 0, firePan: 0, hose: 0 };
/** How built-up each district sounds, and how wild. */
const TOWN = [0.3, 0.7, 1, 0.8, 0.55, 0.65, 0.06, 0.85, 0.25], WILD = [0.7, 0.12, 0, 0, 0.12, 0, 1, 0, 0.55];
/** How shut in a spot is: tall buildings close by. Worked out now and then, since walls do not move. */
let boxed = 0, boxAt = [1e9, 0];
function walls(g: Game, x: number, z: number): number { if (Math.hypot(x - boxAt[0], z - boxAt[1]) > 9) { boxAt = [x, z]; boxed = 0; for (const b of g.city.buildings) { const d = Math.hypot(Math.max(0, Math.abs(b.x - x) - b.w / 2), Math.max(0, Math.abs(b.z - z) - b.d / 2)); if (d < 30) boxed += clamp((b.h + b.base - 4) / 30, 0, 1) * (1 - d / 30) * 0.42; } boxed = Math.min(1, boxed); } return boxed; }
const BAR: PlaceKind[] = ['bar'], CAFE: PlaceKind[] = ['cafe', 'diner', 'bakery'], GAMES: PlaceKind[] = ['arcade'];
export function hear(g: Game, i: Inputs, yaw: number): World {
  const t = g.tr, m = t.me, h = t.here, s = Math.sin(yaw), k = Math.cos(yaw), side = (x: number, z: number, far: number) => clamp((-(x - h.x) * k + (z - h.z) * s) / Math.max(6, far), -1, 1) * 0.85, mx = m.air ? g.heli.vx : m.foot ? 0 : m.vx, mz = m.air ? g.heli.vz : m.foot ? 0 : m.vz, up = m.air ? g.heli.y : 0;
  let fire = 0, firePan = 0; for (const j of g.fires) if (j.blaze?.burning) { const d = Math.hypot(j.x - h.x, j.z - h.z), n = clamp(1 - d / 70, 0, 1) ** 1.7 * (0.45 + 0.55 * Math.min(1, j.blaze.size * 1.6)); if (n > fire) { fire = n; firePan = side(j.x, j.z, d) * 0.7; } }
  const near = t.cars.filter((c) => c.v > 1 && Math.abs(c.x - h.x) < 150 && Math.abs(c.z - h.z) < 150).map((c): Near => { const dx = c.x - h.x, dz = c.z - h.z, flat = Math.hypot(dx, dz), far = Math.hypot(flat, up); return { id: c.id, far, pan: side(c.x, c.z, flat), v: c.v, close: -((Math.sin(c.h) * c.v - mx) * dx + (Math.cos(c.h) * c.v - mz) * dz) / Math.max(2, far), hot: c.doing === 'flee', siren: c.police && !!(g.chase || g.guided), type: c.ride.type }; }).filter((c) => c.far < (c.siren ? 150 : c.hot ? 110 : 55)).sort((a, b) => a.far - b.far);
  const zone = t.city.district(h.x, h.z), river = Math.max(0, RIVER.x0 - h.x, h.x - RIVER.x1), shore = Math.max(0, SHORE - h.z), water = Math.min(river * 1.6, shore), H = g.heli, far = Math.hypot(H.x - h.x, H.z - h.z), hour = g.hour, D = g.dog, high = clamp(1 - up / 90, 0.25, 1) * (g.air && place(h.x, h.z) !== 'Night Harbor' ? 0.12 : 1);
  const door = (kinds: PlaceKind[], reach: number): [number, number] => { let v = 0, pan = 0; for (const p of t.city.places) if (kinds.includes(p.kind) && Math.abs(p.x - h.x) < reach && Math.abs(p.z - h.z) < reach && isOpen(p, hour)) { const d = Math.hypot(p.x - h.x, p.z - h.z, up), n = clamp(1 - d / reach, 0, 1) ** 1.6; if (n > v) { v = n; pan = side(p.x, p.z, d); } } return [v, pan]; }, [bar, barPan] = door(BAR, 48), [cafe, cafePan] = door(CAFE, 26), [games, gamesPan] = door(GAMES, 38);
  return { v: m.v, gas: i.gas, slip: m.slip, siren: m.siren && m.lights, yelp: !!g.chase, hurt: m.hurt, car: m.air ? 0 : m.foot ? clamp(1 - Math.hypot(m.x - m.fx, m.z - m.fz) / 14, 0, 1) * 0.4 : 1, foot: m.foot && !m.air, air: m.air, prop: g.air ? H.spin : 0, tone: g.air?.plane.C.tone ?? 1, heli: g.air ? 0 : H.spin * (m.air ? 1 : clamp(1 - far / 190, 0, 1) ** 1.5 * 0.8), heliV: H.speed, heliPan: m.air ? 0 : side(H.x, H.z, far),
    rain: g.sh.weather === 'rain', fog: g.sh.weather === 'fog', night: hour > 20 || hour < 5.5 ? 1 : hour > 18.5 || hour < 7 ? 0.5 : 0, hour, city: TOWN[zone] * high, sea: clamp(1 - water / 130, 0, 1) * high, seaPan: river * 1.6 < shore ? side(h.x < RIVER.x0 ? RIVER.x0 : RIVER.x1, h.z, river) * 0.7 : side(h.x, SHORE, shore) * 0.7, wild: WILD[zone] * high, zone, near, stride: m.step * 1.9 / Math.PI, soft: !t.city.onRoad(h.x, h.z) && (zone === 6 || zone === 8 || zone === 4), run: m.fv > 4, paws: D ? D.step * 2 / Math.PI : 0, dog: D && D.mode !== 'car' ? clamp(1 - t.far(D) / 14, 0, 1) * (D.v > 0.3 ? 1 : 0) : 0, walls: walls(g, h.x, h.z) * high, bar, barPan, cafe, cafePan, games, gamesPan, talk: !!g.talk, quiet: false, danger: g.chase ? clamp(g.chase.danger / 100, 0, 1) : 0, rig: g.rescue?.rig ?? (g.tow ? 'tow' : null), fire, firePan, hose: g.rescue?.spraying ? (g.rescue.foam ? 0.7 : 1) : 0 };
}
