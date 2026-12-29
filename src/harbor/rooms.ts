// Buildings you can walk into. Each one really stands far away from the city, where nothing else is.
import type { City } from './city';
import { clamp } from './data';

export type RoomId = 'mall' | 'arena' | 'home';
export interface Room { id: RoomId; name: string; /** The middle of it, out there. */ x: number; z: number; /** Half its size. */ w: number; d: number; /** Things to walk round, measured from the middle. */ solid: [number, number, number, number][]; /** Where you come in, and which way you face. */ into: [number, number, number]; /** The street outside. */ door: { x: number; z: number }; high: number }
export const FAR = 9000;
const near = (C: City, name: string): { x: number; z: number } => { const p = C.places.find((q) => q.name === name)!; return { x: p.x, z: p.z }; };
/** One home is bigger than another, but they all have a bed. */
export const SIZES: Record<string, [number, number]> = { motel: [4.4, 3.6], noodle: [5, 4.2], cabin: [6.4, 5], beach: [7.6, 5.6], sky: [10.5, 7] };
export function room(C: City, id: RoomId, home = 'motel', at?: { x: number; z: number }): Room {
  if (id === 'mall') return { id, name: 'Westgate Mall', x: 0, z: FAR, w: 24, d: 13, solid: [[-3.4, -3.4, 3.4, 3.4], [-23, -13, -9, -9.6], [9, -13, 23, -9.6], [-7, -13, 7, -9.6], [-19.6, 2.4, -14.4, 11.6], [-12.6, 2.4, -7.4, 11.6], [12, 6, 15, 9], [18, 4, 23, 11]], into: [0, 7.2, Math.PI], door: near(C, 'Westgate Mall'), high: 9 };
  if (id === 'arena') return { id, name: 'The Arena', x: 300, z: FAR, w: 34, d: 25, solid: [[-4.2, -21.6, 4.2, -18.9]], into: [0, 20, Math.PI], door: { x: -761, z: 163 }, high: 14 };
  const [w, d] = SIZES[home] ?? SIZES.motel; return { id: 'home', name: 'Home', x: 600, z: FAR, w, d, solid: [[-w, -d, -w + 2.3, -d + 1.9], [w - 2.6, -d, w, -d + 0.75], [-0.9, -0.5, 0.9, 0.5], ...(home === 'beach' || home === 'sky' ? [[w - 1.5, -0.35, w, 2.35] as [number, number, number, number]] : home === 'cabin' ? [[-w, 0.2, -w + 1.05, 1.05] as [number, number, number, number]] : [])], into: [0, d - 1.3, Math.PI], door: at ?? { x: 0, z: 0 }, high: 3.2 };
}
/** Keep somebody inside, and out of the furniture. */
export function keep(r: Room, o: { x: number; z: number }, fat: number): void { let x = o.x - r.x, z = o.z - r.z; for (const [a, b, c, d] of r.solid) { const l = x - a + fat, e = c + fat - x, n = z - b + fat, s = d + fat - z; if (l <= 0 || e <= 0 || n <= 0 || s <= 0) continue; const k = Math.min(l, e, n, s); if (k === l) x = a - fat; else if (k === e) x = c + fat; else if (k === n) z = b - fat; else z = d + fat; } o.x = r.x + clamp(x, -r.w + fat, r.w - fat); o.z = r.z + clamp(z, -r.d + fat, r.d - fat); }
