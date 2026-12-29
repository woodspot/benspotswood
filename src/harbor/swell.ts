// The waves. One set of numbers is read by the boats, which ride them, and by the picture, which draws them.
const pi2 = Math.PI * 2;
/** Direction x and z, length in meters, and height. */
const SET: [number, number, number, number][] = [[0.35, 0.94, 46, 0.5], [-0.6, 0.8, 27, 0.3], [0.9, 0.43, 15, 0.16]];
const TRAIN = SET.map(([x, z, len, a]) => { const k = pi2 / len; return { x: x * k, z: z * k, w: Math.sqrt(9.8 * k), a }; });
const clamp = (v: number) => Math.max(0, Math.min(1, v));
/** The bay is sheltered; the open sea is not. Against the quay there is hardly anything. */
export const open = (z: number): number => (0.45 + 0.55 * clamp((z - 760) / 900)) * clamp((z - 636) / 30);
/** How far the water is above its middle, for waves of about `amp` meters. */
export function swell(x: number, z: number, t: number, amp: number): number { let h = 0; for (const w of TRAIN) h += w.a * Math.sin(x * w.x + z * w.z - t * w.w); return h * amp * open(z); }
/** The same, for the picture: vec3 of the height and how it slopes. */
export const SWELL = `vec3 swell(vec2 p, float t, float amp) { float o = (0.45 + 0.55 * clamp((p.y - 760.0) / 900.0, 0.0, 1.0)) * clamp((p.y - 636.0) / 30.0, 0.0, 1.0) * amp, a; vec3 r = vec3(0.0); ${TRAIN.map((w) => `a = p.x * ${w.x.toFixed(6)} + p.y * ${w.z.toFixed(6)} - t * ${w.w.toFixed(6)}; r += ${w.a.toFixed(3)} * vec3(sin(a), ${w.x.toFixed(6)} * cos(a), ${w.z.toFixed(6)} * cos(a));`).join(' ')} return r * o; }`;
