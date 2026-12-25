// The six places on the meadow, the pale queen in her cave, and a flag for whatever is yours.
import * as THREE from 'three';
import { PlaceKind } from './data';
import { dice } from './land';
import { ball, join, rod } from './models';

type Bits = ReturnType<typeof ball>[];
const spiral = (turns: number, n: number, f: (t: number, a: number) => Bits[number]): Bits => Array.from({ length: n }, (_, k) => f(k / (n - 1), k / (n - 1) * turns * Math.PI * 2));

export function placeShape(kind: PlaceKind): THREE.BufferGeometry {
  const b: Bits = [], r = dice(kind.length * 31 + kind.charCodeAt(0));
  if (kind === 'shell') { // A snail's house on its side, with a dark doorway.
    b.push(...spiral(3.1, 74, (t, a) => { const s = (1 - t) ** 1.25, d = 1.75 * s + 0.05; return ball(Math.cos(a) * d, 1.55 + Math.sin(a) * d * 0.86, 0.15 + t * 1.25, 0.2 + 0.98 * s, 0.2 + 0.98 * s, 0.24 + 1.02 * s, [0xd9b98a, 0xc99a63, 0xe8cfa4, 0xa8713f][Math.floor(t * 40) % 4], 12); }));
    b.push(ball(2.05, 0.95, 0.42, 0.62, 0.86, 0.95, 0xf0dcb8, 16), ball(2.36, 0.9, 0.46, 0.42, 0.68, 0.76, 0x1c0f08, 14));
  } else if (kind === 'gall') { // A fallen oak twig with a dripping gall.
    b.push(rod([-2.6, 0.2, 0.3], [0.2, 0.9, 0], 0.2, 0.17, 0x6b4f36, 8), rod([0.2, 0.9, 0], [2.4, 1.9, -0.5], 0.17, 0.08, 0x7a5a3d, 7), rod([-0.9, 0.62, 0.1], [-1.5, 1.9, -0.8], 0.1, 0.05, 0x6b4f36, 6), ball(0.35, 1.55, 0.1, 1.02, 0.96, 1.0, 0xc9722c, 22), ball(0.05, 1.9, 0.45, 0.62, 0.5, 0.55, 0xe09a45, 16), ball(-1.55, 2.0, -0.85, 0.42, 0.4, 0.42, 0xb8602a, 14));
    for (let k = 0; k < 9; k++) { const a = k * 0.72, y = 0.95 + (k % 3) * 0.34; b.push(ball(0.35 + Math.cos(a) * 0.98, y, 0.1 + Math.sin(a) * 0.96, 0.17, 0.24, 0.17, 0xffb01f, 9)); } b.push(ball(0.5, 0.05, 0.9, 1.1, 0.07, 0.75, 0xffa51a, 18));
  } else if (kind === 'ring') { // Little caps in a circle.
    for (let k = 0; k < 13; k++) { const a = k / 13 * 6.283, d = 2.25 + r() * 0.3, x = Math.cos(a) * d, z = Math.sin(a) * d, h = 0.75 + r() * 0.95, w = 0.3 + r() * 0.24, lean = (r() - 0.5) * 0.25; b.push(rod([x, 0, z], [x + lean, h, z], 0.085, 0.06, 0xf2e8d2, 7), ball(x + lean, h, z, w, w * 0.62, w, k % 3 ? 0xf2c9a0 : 0xe8a98a, 13), ball(x + lean, h - 0.05, z, w * 0.93, w * 0.3, w * 0.93, 0xb98a6a, 11)); } for (let k = 0; k < 9; k++) { const a = r() * 6.28, d = r() * 1.6; b.push(ball(Math.cos(a) * d, 0.04, Math.sin(a) * d, 0.3, 0.07, 0.24, 0x7fae4a, 8)); }
  } else if (kind === 'resin') { // A slab of bark that has bled amber.
    for (let k = 0; k < 7; k++) b.push(ball(-1.5 + k * 0.5, 1.15, -0.4 + Math.sin(k * 2) * 0.12, 0.36, 1.3 + Math.sin(k * 1.7) * 0.32, 0.34, k % 2 ? 0x5e4330 : 0x74543a, 10)); for (let k = 0; k < 16; k++) { const x = -1.2 + r() * 2.4, y = 0.25 + r() * 1.5; b.push(ball(x, y, -0.02 + r() * 0.2, 0.18 + r() * 0.2, 0.3 + r() * 0.4, 0.2, k % 3 ? 0xff9a1c : 0xffbe45, 11)); } b.push(ball(0, 0.12, 0.75, 1.5, 0.2, 0.85, 0xff9416, 20), ball(0.75, 0.2, 1.15, 0.55, 0.22, 0.4, 0xffb136, 14));
  } else if (kind === 'feather') { // Blue, barred, stuck in the ground.
    const at = (t: number): [number, number, number] => [Math.sin(t * 1.25) * 1.5 - 0.6, 0.1 + t * 4.9, -t * t * 0.7]; for (let k = 0; k < 14; k++) b.push(rod(at(k / 14), at((k + 1) / 14), 0.075 * (1 - k / 18), 0.07 * (1 - k / 17), 0xf0ead8, 6)); for (let k = 0; k < 34; k++) { const t = 0.2 + k / 34 * 0.78, [x, y, z] = at(t), w = 0.95 * Math.sin(Math.min(1, (t - 0.12) * 1.25) * Math.PI) ** 0.6 + 0.08, tint = [0x2f7fd6, 0x2f7fd6, 0x123a7a, 0x9fd4ff, 0xe8f4ff][k % 5]; for (const d of [1, -1]) b.push(rod([x, y, z], [x + d * w * 0.92, y + w * 0.62, z + 0.06 * d], 0.07, 0.025, d > 0 ? tint : 0x24303f, 4)); }
  } else { // The sunstone: a cracked pebble with warmth in it.
    for (let k = 0; k < 9; k++) { const a = k * 0.7, d = k ? 1.05 + (k % 2) * 0.3 : 0; b.push(ball(Math.cos(a) * d, k ? 0.5 : 1.0, Math.sin(a) * d, k ? 0.62 : 1.3, k ? 0.5 : 1.12, k ? 0.6 : 1.2, k ? [0x6d5a50, 0x83695a][k % 2] : 0xff8a3a, 14)); } for (let k = 0; k < 230; k++) { const y = 1 - (k + 0.5) / 230 * 1.5, a = k * 2.39996, w = Math.sqrt(1 - y * y), crack = Math.sin(a * 3 + y * 5) + Math.sin(a * 5 - y * 9 + 1) * 0.8; if (Math.abs(crack) < 0.42) continue; b.push(ball(Math.cos(a) * w * 1.29, 1.0 + y * 1.11, Math.sin(a) * w * 1.19, 0.17, 0.13, 0.17, crack > 0 ? 0x7a5a4a : 0x5f463c, 6)); }
  } return join(b);
}

/** Pole and pennant: amber when it is yours. */
export function flagShape(): THREE.BufferGeometry { const b: Bits = [rod([0, 0, 0], [0.05, 3.4, 0], 0.07, 0.045, 0xe2cfa4, 6), ball(0.05, 3.5, 0, 0.12, 0.12, 0.12, 0xffd36e, 8)]; for (let k = 0; k < 7; k++) b.push(ball(0.2 + k * 0.17, 3.05 + Math.sin(k * 0.9) * 0.06, Math.sin(k * 0.9) * 0.1, 0.13, 0.42 * (1 - k * 0.12), 0.05, k % 2 ? 0xffa51f : 0xffbf48, 9)); return join(b); }

/** The mother of the pale ones, seen from above: a small dark head on an enormous belly. */
export function paleQueen(): THREE.Group {
  const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, emissive: 0x5a3a24, emissiveIntensity: 0.12 }), belly = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, to: THREE.Object3D) => { const q = new THREE.Mesh(geo, m); q.castShadow = q.receiveShadow = true; to.add(q); }, b: Bits = [ball(0, 0, 0, 2.25, 0.86, 0.72, 0xf3dfba, 26)];
  for (let k = 0; k < 9; k++) { const x = -1.8 + k * 0.45, w = Math.sqrt(1 - (x / 2.25) ** 2); b.push(ball(x, 0, 0.02, 0.075, 0.87 * w, 0.735 * w, 0x9a6238, 16)); } add(join(b), belly); g.add(belly); g.userData.belly = belly;
  add(join([ball(2.45, 0, 0.05, 0.4, 0.34, 0.3, 0xa8683a, 14), ball(2.95, 0, 0.08, 0.3, 0.3, 0.25, 0x7a3f1c, 14), ...[1, -1].flatMap((d) => [rod([3.1, 0.12 * d, 0.1], [3.55, 0.42 * d, 0.25], 0.04, 0.02, 0x7a3f1c, 5), ...[0, 1, 2].map((k) => rod([2.25 + k * 0.18, 0.26 * d, 0.02], [2.0 + k * 0.42, 0.95 * d, -0.1], 0.06, 0.025, 0x8a5228, 5))])]), g); return g;
}
/** Pale crumbs of chewed wood that light the cave. */
export function combShape(): THREE.BufferGeometry { const b: Bits = [], r = dice(77); for (let k = 0; k < 46; k++) { const a = r() * 6.283, d = Math.sqrt(r()), x = Math.cos(a) * d * 5.7, y = Math.sin(a) * d * 2.3; if (Math.abs(x) < 3.2 && Math.abs(y) < 1.1) continue; b.push(ball(x, y, r() * 0.2, 0.2 + r() * 0.26, 0.2 + r() * 0.22, 0.2, k % 3 ? 0xcdb79a : 0xeaf2d8, 8)); } return join(b); }
/** Aphids on a root, for the barn. */
export function barnShape(): THREE.BufferGeometry { const b: Bits = [], r = dice(9); for (const [x0, x1, y] of [[-4.2, 4.2, 0.95], [-4.4, 3.4, -0.6]] as const) { for (let k = 0; k < 9; k++) { const t = k / 9, u = (k + 1) / 9, w = (v: number) => y + Math.sin(v * 7 + y) * 0.24; b.push(rod([x0 + (x1 - x0) * t, w(t), 0.12], [x0 + (x1 - x0) * u, w(u), 0.12], 0.17 - t * 0.05, 0.16 - t * 0.05, 0x8a5f3c, 7)); } for (let k = 0; k < 11; k++) { const t = 0.06 + k / 12, x = x0 + (x1 - x0) * t, yy = y + Math.sin(t * 7 + y) * 0.24 + (k % 2 ? 0.17 : -0.17), s = 0.2 + r() * 0.07; b.push(ball(x, yy, 0.34, s, s * 1.25, s, k % 4 ? 0x9fd65a : 0xe2f29a, 10), ball(x, yy + s * 1.25, 0.36, s * 0.45, s * 0.4, s * 0.4, 0x4f7a2a, 6), rod([x + 0.06, yy - s, 0.4], [x + 0.1, yy - s * 1.7, 0.5], 0.022, 0.015, 0x3f5a22, 3), rod([x - 0.06, yy - s, 0.4], [x - 0.1, yy - s * 1.7, 0.5], 0.022, 0.015, 0x3f5a22, 3)); } } return join(b); }
/** Glands and a drum skin, for the scent chamber. */
export function perfumeShape(): THREE.BufferGeometry { const b: Bits = [ball(0, 0, 0.1, 1.15, 1.0, 0.26, 0x6f4a8a, 22), ball(0, 0, 0.26, 0.95, 0.82, 0.16, 0xd9b8ff, 22)]; for (let k = 0; k < 14; k++) { const a = k / 14 * 6.283, x = Math.cos(a) * 2.5, y = Math.sin(a) * 1.45, s = 0.24 + (k % 3) * 0.08; b.push(ball(x, y, 0.25, s, s, s * 1.2, k % 2 ? 0xb48aff : 0x8f63d8, 11), ball(x, y, 0.25 + s, s * 0.35, s * 0.35, s * 0.3, 0xf6e6ff, 7)); } return join(b); }
