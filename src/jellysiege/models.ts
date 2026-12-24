// Every Jelly Siege model: jellies, critter towers, things that fly, and what grows on the maps.
// One unit is 20 map pixels. Critters look toward +z, which is toward the player.
import * as THREE from 'three';
import { Maker, type Look } from '../gfx/maker';
import type { JellyId, TowerId } from './data';

/** Moving parts are marked with `id`: wings flap, tails swing, eyes blink, plants sway, glass swirls. */
export const FLAP = 0.1, TAIL = 0.2, BLINK = 0.4, SWAY = 0.5, SWIRL = 0.6;

const k = (c: number, rough = 0.55, more: Partial<Look> = {}): Look => ({ c, rough, ...more });
const WHITE = k(0xffffff, 0.18), INK = k(0x14101e, 0.12), GOLD = k(0xffc23a, 0.25, { metal: 0.85 }), STEEL = k(0xb9c4d2, 0.28, { metal: 0.9 }), WOOD = k(0x8a5a34, 0.85), DARKWOOD = k(0x5d3a22, 0.9), ROSY = k(0xff8f8f, 0.7);

function eye(m: Maker, x: number, y: number, z: number, r: number, iris?: number, look = 0): void {
  m.ball(x, y, z, r, { ...WHITE, id: BLINK }, 1, 1.12, 0.8, 12);
  if (iris !== undefined) m.ball(x + look, y, z + r * 0.36, r * 0.78, k(iris, 0.2, { id: BLINK }), 1, 1.1, 0.62, 12);
  m.ball(x + look, y - r * 0.02, z + r * 0.48, r * 0.62, { ...INK, id: BLINK }, 1, 1.15, 0.66, 10);
  m.ball(x + look + r * 0.2, y + r * 0.3, z + r * 0.84, r * 0.17, { ...WHITE, glow: 0.6, id: BLINK }, 1, 1, 0.6, 6);
}
const smile = (m: Maker, x: number, y: number, z: number, w: number, tilt = 0, c = INK, t = 0.026, up = false): Maker => m.add(new THREE.TorusGeometry(w, t, 6, 14, Math.PI), c, x, y, z, tilt, 0, up ? 0 : Math.PI, 1, 0.75, 1);
const cone = (m: Maker, x: number, y: number, z: number, r: number, h: number, c: Look, rx = 0, rz = 0, seg = 8): Maker => m.add(new THREE.ConeGeometry(r, h, seg), c, x, y, z, rx, 0, rz);

/** A wobbly mold of jelly: `lobes` gives it pudding ridges. It stands on y = 0 and is one unit in radius. */
function mold(h = 1.42, lobes = 0, amp = 0, seg = 30, rows = 18, step = 0): THREE.BufferGeometry {
  const v: number[] = [], ix: number[] = [];
  for (let j = 0; j <= rows; j++) {
    const t = j / rows, a = t * Math.PI * 0.5, foot = Math.min(1, t * 9);
    let r = Math.cos(Math.max(0, a - 0.16) / (Math.PI * 0.5 - 0.16) * Math.PI * 0.5) ** 0.62 * (0.9 + 0.1 * Math.sqrt(foot)), y = h * Math.sin(a) ** 1.08; if (j === 0) { r = 0.8; y = 0; }
    if (step) { r *= 1 - 0.16 * Math.max(0, Math.sin(t * Math.PI * step)); y += 0; }
    for (let i = 0; i < seg; i++) { const q = i / seg * Math.PI * 2, f = r * (1 + amp * Math.cos(q * lobes) * Math.min(1, (1 - t) * 2.2)); v.push(Math.sin(q) * f, y, Math.cos(q) * f); }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const a = j * seg + i, b = j * seg + (i + 1) % seg, c = a + seg, d = b + seg; ix.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}

// ── Jellies ────────────────────────────────────────────────────

/** The see-through part. */
export function jellyBody(kind: JellyId, m = new Maker(), tint?: number): Maker {
  const c: Look = tint === undefined ? { c: 0xffffff, a: 1, rough: 0.1 } : k(tint, 0.15);
  if (kind === 'twin') { m.add(mold(1.3), tint === undefined ? { c: 0xff5fa8, rough: 0.1 } : k(0xff5fa8, 0.15), -0.46, 0, 0, 0, 0, 0.1, 0.68); m.add(mold(1.3), tint === undefined ? { c: 0x9d6bff, rough: 0.1 } : k(0x9d6bff, 0.15), 0.46, 0, 0.04, 0, 0, -0.1, 0.68); }
  else if (kind === 'boss') m.add(mold(1.3, 12, 0.07, 72, 22), c);
  else if (kind === 'king') m.add(mold(1.4, 10, 0.09, 80, 26, 3), c);
  else if (kind === 'ghost') {
    const g = new THREE.SphereGeometry(0.92, 30, 20), p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); if (y < 0.1) { const q = Math.atan2(x, z), t = (0.1 - y) / 1.02, f = 0.92 * (1 + t * 0.16 + t * 0.1 * Math.sin(q * 7)) / Math.max(0.05, Math.hypot(x, z)); x *= f; z *= f; y = 0.1 - t * 0.78 + t * 0.13 * Math.cos(q * 7); } p.setXYZ(i, x, y + 0.9, z); }
    g.computeVertexNormals(); m.add(g, c);
  } else m.add(mold(), c);
  return m;
}

/** The solid part: faces, crowns, iron plates and toppings. */
export function jellyTrim(kind: JellyId, m = new Maker()): Maker {
  const face = (y = 0.72, z = 0.9, s = 1, x0 = 0, cross = false) => {
    for (const x of [-1, 1]) { eye(m, x0 + x * 0.32 * s, y, z - 0.07, 0.2 * s, undefined, -x * 0.02); m.ball(x0 + x * 0.56 * s, y - 0.23 * s, z - 0.2, 0.1 * s, k(0xff7d9d, 0.6), 1.2, 0.7, 0.5, 8); if (cross) m.add(new THREE.CapsuleGeometry(0.05 * s, 0.26 * s, 3, 8), INK, x0 + x * 0.33 * s, y + 0.27 * s, z - 0.06, -0.3, 0, Math.PI / 2 + x * 0.42); }
    if (cross) smile(m, x0, y - 0.36 * s, z + 0.02, 0.17 * s, 0, INK, 0.036 * s, true); else { m.ball(x0, y - 0.24 * s, z + 0.0, 0.1 * s, k(0x5a1030, 0.4), 1.15, 0.85, 0.5, 10); m.ball(x0, y - 0.285 * s, z + 0.028, 0.06 * s, k(0xff6b7d, 0.4), 1.1, 0.6, 0.6, 8); }
  };
  const crown = (y: number, r: number, h: number, c: Look, gems: number[]) => {
    m.add(new THREE.CylinderGeometry(r * 1.06, r, h * 0.45, 28, 1, true), c, 0, y + h * 0.22, 0); m.add(new THREE.CylinderGeometry(r * 0.99, r * 0.94, h * 0.45, 28, 1, true).scale(-1, 1, 1), c, 0, y + h * 0.22, 0); m.ring(0, y, 0, r, 0.05, c); m.ring(0, y + h * 0.42, 0, r * 1.05, 0.035, c);
    for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2, x = Math.sin(a) * r * 1.05, z = Math.cos(a) * r * 1.05; cone(m, x, y + h * 0.72, z, r * 0.26, h * 0.62, c, 0, 0, 4); m.ball(x, y + h * 1.05, z, r * 0.1, c, 1, 1, 1, 8); m.ball(x * 1.03, y + h * 0.22, z * 1.03, r * 0.11, k(gems[i % gems.length], 0.08, { glow: 0.5 }), 1, 1, 1, 8); }
  };
  switch (kind) {
    case 'twin':
      face(0.62, 0.62, 0.72, -0.46); face(0.62, 0.66, 0.72, 0.46);
      m.add(new THREE.TorusGeometry(1, 0.1, 8, 40), k(0x2f3b63, 0.4), 0, 0.3, 0.02, Math.PI / 2, 0, 0, 1.16, 0.74, 1); m.ball(0, 0.33, 0.77, 0.15, GOLD, 1.2, 1, 0.5, 10); break;
    case 'iron': {
      const g = mold(1.42, 0, 0, 30, 18), p = g.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) if (p.getY(i) < 0.86) { const t = 0.86; p.setY(i, t); } g.computeVertexNormals();
      m.add(g, STEEL, 0, 0.0, 0, 0, 0, 0, 1.09, 1.06, 1.09); m.ring(0, 0.92, 0, 0.98, 0.09, k(0x7f8b9b, 0.35, { metal: 0.9 })); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; m.ball(Math.sin(a) * 1.05, 0.92, Math.cos(a) * 1.05, 0.065, k(0xe8eef6, 0.25, { metal: 0.9 }), 1, 1, 1, 6); }
      for (const z of [-0.55, -0.2, 0.2, 0.55]) m.ball(0, 1.53 - z * z * 0.5, z, 0.08, k(0xe8eef6, 0.25, { metal: 0.9 }), 1, 1, 1, 6); m.add(new THREE.TorusGeometry(0.82, 0.05, 6, 24, Math.PI), k(0x7f8b9b, 0.35, { metal: 0.9 }), 0, 0.78, 0, 0, Math.PI / 2, 0, 1, 0.92, 1);
      face(0.56, 0.99, 0.9, 0, true); m.ring(0, 0.08, 0, 0.93, 0.08, k(0x7f8b9b, 0.35, { metal: 0.9 })); break; }
    case 'mirror': m.add(mold(), k(0xa9cbe2, 0.05, { metal: 1 }), 0, 0, 0, 0, 0, 0, 1.02); face(); for (const [x, y, z, r] of [[0.72, 1.35, 0.3, 0.16], [-0.78, 1.15, 0.35, 0.1], [0.5, 1.62, 0, 0.08]]) for (const a of [0, Math.PI / 2]) m.add(new THREE.OctahedronGeometry(1), k(0xffffff, 0.1, { glow: 1 }), x, y, z, 0, 0, a, r * 0.28, r, r * 0.28); break;
    case 'ghost': for (const x of [-1, 1]) { m.ball(x * 0.3, 1.08, 0.8, 0.15, k(0x2a2050, 0.15), 0.85, 1.35, 0.6, 12); m.ball(x * 0.3 + 0.04, 1.17, 0.9, 0.04, { ...WHITE, glow: 0.8 }, 1, 1, 1, 6); m.ball(x * 0.52, 0.84, 0.74, 0.1, k(0xff9ad0, 0.6), 1.2, 0.7, 0.5, 8); } m.ball(0, 0.74, 0.88, 0.13, k(0x2a2050, 0.3), 0.85, 1.2, 0.5, 10); break;
    case 'sticky': face(0.74, 0.92, 1); for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283 + 0.3; m.ball(Math.sin(a) * 0.93, 0.2 + (i * 7 % 4) * 0.06, Math.cos(a) * 0.93, 0.15, k(0x6e3a10, 0.12), 0.8, 1.9, 0.8, 8); } m.ball(0.12, 1.4, 0, 0.46, k(0x7a4414, 0.1), 1, 0.3, 0.9, 14); m.add(new THREE.CylinderGeometry(0.06, 0.06, 0.8, 8), k(0xf7ead2, 0.7), 0.15, 1.72, -0.05, 0, 0, -0.25); break;
    case 'boss': face(0.66, 0.99, 0.95, 0, true); crown(1.22, 0.42, 0.42, STEEL, [0x54d6ff, 0xff7de3]); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; m.ball(Math.sin(a) * 0.98, 0.07, Math.cos(a) * 0.98, 0.13, k(0xffe9f6, 0.35), 1, 0.8, 1, 8); } break;
    case 'king':
      face(0.7, 1.0, 0.98, 0, true); crown(1.32, 0.46, 0.56, GOLD, [0xff3b4e, 0x3ec6ff, 0x57e08a]); m.ball(0, 1.6, 0, 0.36, k(0x9a1230, 0.8), 1, 0.8, 1, 14); m.ball(0, 1.95, 0, 0.1, GOLD, 1, 1, 1, 8);
      for (let i = 0; i < 20; i++) { const a = i / 20 * 6.283; m.ball(Math.sin(a) * 1.05, 0.09, Math.cos(a) * 1.05, 0.15, k(i % 2 ? 0xffffff : 0xffeccf, 0.5), 1, 0.9, 1, 8); }
      for (const x of [-1, 1]) m.add(new THREE.TorusGeometry(0.16, 0.05, 8, 14, Math.PI * 1.2), k(0x4a1410, 0.4), x * 0.17, 0.5, 1.0, 0, 0, x > 0 ? Math.PI * 1.02 : Math.PI * 0.78); break;
    default: {
      face(); const leaf = (x: number, c: number) => m.ball(x, 1.52, 0, 0.17, k(c, 0.5), 1.5, 0.3, 0.75, 8);
      if (kind === 'lime') { m.cyl(0, 1.36, 0, 0.04, 0.03, 0.2, k(0x4a7a25)); leaf(0.2, 0x58b52f); }
      if (kind === 'orange') { m.cyl(0, 1.36, 0, 0.05, 0.04, 0.18, k(0x5c7a25)); leaf(0.2, 0x4fa83a); leaf(-0.2, 0x6cc04a); }
      if (kind === 'aqua') { m.ball(0, 1.46, 0, 0.17, k(0x9ff0ff, 0.08), 1, 1, 1, 10); cone(m, 0.03, 1.68, 0, 0.12, 0.3, k(0x9ff0ff, 0.08), 0, -0.2, 10); }
      if (kind === 'violet') for (const x of [-1, 1]) cone(m, x * 0.42, 1.4, 0, 0.14, 0.42, k(0xffd166, 0.3), 0, -x * 0.35, 10);
      if (kind === 'rose') { for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283; m.ball(0.3 + Math.sin(a) * 0.15, 1.38 + Math.cos(a) * 0.05, 0.12 + Math.cos(a) * 0.15, 0.12, k(0xffffff, 0.5), 1, 0.6, 1, 8); } m.ball(0.3, 1.45, 0.14, 0.1, GOLD, 1, 0.7, 1, 8); }
    }
  }
  return m;
}

// ── Critter towers ─────────────────────────────────────────────

/** What a tower stands on: wood at first, then stone, then gold. `a` takes the color of its job. */
export function plinth(level: number): THREE.BufferGeometry {
  const m = new Maker(), top: Look = { c: 0xffffff, a: 1, rough: 0.7 };
  if (level === 0) { m.cyl(0, -0.1, 0, 0.98, 0.95, 0.24, WOOD, 28); m.cyl(0, 0.13, 0, 0.88, 0.86, 0.05, top, 28); m.ring(0, 0.05, 0, 0.97, 0.035, DARKWOOD); }
  else { const s = level === 1 ? k(0xb7b2a6, 0.75) : k(0xf6efe0, 0.3), t = level === 1 ? k(0x8d887c, 0.8) : GOLD; m.cyl(0, -0.1, 0, 1.03, 1.0, 0.14, t, 28); for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283; m.add(new THREE.BoxGeometry(0.4, 0.18, 0.16), s, Math.sin(a) * 0.88, 0.12, Math.cos(a) * 0.88, 0, a, 0); } m.cyl(0, 0.02, 0, 0.88, 0.86, 0.17, top, 28); m.ring(0, 0.21, 0, 0.93, level === 1 ? 0.035 : 0.05, t); }
  return m.geo();
}

const TOWERS: Record<TowerId, (m: Maker) => void> = {
  frog(m) {
    const G = k(0x4fb52e, 0.35), L = k(0xe2f59a, 0.45), D = k(0x2f8a22, 0.4);
    m.ball(0, 0.52, -0.08, 0.52, G, 1.05, 0.95, 1); m.ball(0, 0.47, 0.1, 0.43, L, 1, 1, 0.95);
    m.ball(0, 1.02, 0.08, 0.53, G, 1.16, 0.68, 0.96, 18); m.ball(0, 0.93, 0.12, 0.5, L, 1.14, 0.5, 0.95, 18);
    m.add(new THREE.TorusGeometry(0.535, 0.022, 6, 24, Math.PI), INK, 0, 0.965, 0.09, Math.PI / 2 - 0.05, 0, 0, 1.13, 0.96, 1);
    for (const x of [-1, 1]) { m.ball(x * 0.33, 1.34, 0.1, 0.24, G); eye(m, x * 0.34, 1.38, 0.2, 0.19, 0xffb52e); m.ball(x * 0.52, 0.3, -0.06, 0.28, D, 0.85, 0.95, 1.3); m.ball(x * 0.52, 0.09, 0.36, 0.17, G, 1.15, 0.45, 1.5); m.ball(x * 0.36, 0.34, 0.42, 0.11, D, 0.9, 1.9, 0.9); m.ball(x * 0.38, 0.1, 0.52, 0.12, G, 1.2, 0.45, 1.2); m.ball(x * 0.44, 0.98, 0.48, 0.09, ROSY, 1.1, 0.7, 0.5, 8); m.ball(x * 0.08, 1.12, 0.56, 0.025, INK, 1, 1, 1, 6); }
    for (const [x, y, z, r] of [[0.2, 0.9, -0.46, 0.13], [-0.24, 0.72, -0.5, 0.16], [0, 1.32, -0.2, 0.12], [0.3, 0.55, -0.5, 0.1]]) m.ball(x, y, z, r, D, 1, 0.8, 0.6, 8);
  },
  cactus(m) {
    const G = k(0x3f9e4d, 0.55), P = k(0xc8643a, 0.75), N = k(0xfff6d8, 0.5);
    m.turn(0, 0, 0, [[0, 0], [0.42, 0], [0.55, 0.4], [0.63, 0.4], [0.63, 0.55], [0.5, 0.55], [0.48, 0.46], [0, 0.46]], P, 22); m.cyl(0, 0.42, 0, 0.5, 0.5, 0.06, k(0x4d3322, 0.95));
    m.add(mold(2.55, 10, 0.075, 60, 18), G, 0, 0.42, 0, 0, 0, 0, 0.5, 0.52, 0.5);
    for (const x of [-1, 1]) { const y = x > 0 ? 0.98 : 0.82; m.ball(x * 0.52, y, 0, 0.17, G, 1.3, 1, 1); m.add(new THREE.CapsuleGeometry(0.17, 0.28, 6, 12), G, x * 0.72, y + 0.2, 0); }
    for (let r = 0; r < 4; r++) for (let i = 0; i < 10; i++) { const a = (i + (r % 2) / 2) / 10 * 6.283, y = 0.62 + r * 0.27, q = [0.52, 0.51, 0.45, 0.33][r]; if (Math.cos(a) > 0.75 && (r === 1 || r === 2)) continue; m.add(new THREE.ConeGeometry(0.022, 0.2, 4), N, Math.sin(a) * q, y, Math.cos(a) * q, Math.PI / 2, a, 0); }
    for (const x of [-1, 1]) { eye(m, x * 0.19, 1.16, 0.42, 0.13); m.ball(x * 0.32, 0.98, 0.39, 0.07, ROSY, 1.1, 0.7, 0.5, 8); } smile(m, 0, 0.99, 0.5, 0.09);
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; m.ball(Math.sin(a) * 0.15, 1.78, Math.cos(a) * 0.15, 0.13, k(0xff6fae, 0.5), 0.9, 0.5, 0.9, 8); } m.ball(0, 1.83, 0, 0.09, GOLD, 1, 1, 1, 8);
  },
  roo(m) {
    const T = k(0xc9803f, 0.7), C = k(0xf6dcb0, 0.75), D = k(0x9a5a2a, 0.75);
    m.ball(0, 0.66, -0.1, 0.45, T, 1, 1.3, 1); m.ball(0, 0.58, 0.1, 0.35, C, 0.95, 1.25, 0.85); m.add(new THREE.TorusGeometry(0.22, 0.035, 6, 16, Math.PI), D, 0, 0.62, 0.37, 0.15, 0, Math.PI, 1, 0.8, 1);
    m.ball(0, 1.38, 0.1, 0.32, T, 1, 0.95, 1.05); m.ball(0, 1.29, 0.36, 0.2, C, 1, 0.8, 1.1); m.ball(0, 1.36, 0.56, 0.075, INK, 1.3, 0.9, 1, 8);
    for (const x of [-1, 1]) { eye(m, x * 0.16, 1.48, 0.33, 0.1); m.add(new THREE.SphereGeometry(0.15, 10, 8), T, x * 0.2, 1.84, 0, 0, 0, -x * 0.22, 0.75, 2, 0.5); m.add(new THREE.SphereGeometry(0.1, 10, 8), k(0xffb0a0, 0.8), x * 0.2, 1.83, 0.05, 0, 0, -x * 0.22, 0.7, 2.1, 0.35); m.ball(x * 0.36, 0.32, -0.02, 0.26, T, 0.8, 1.05, 1.3); m.ball(x * 0.32, 0.08, 0.28, 0.13, D, 1, 0.6, 2.6); }
    for (let i = 0; i < 8; i++) m.ball(0, 0.38 - Math.sin(i / 7 * 2.2) * 0.26, -0.42 - i * 0.11, 0.18 - i * 0.012, { ...T, id: TAIL }, 1, 1, 1, 8);
    m.add(new THREE.TorusGeometry(0.27, 0.07, 6, 18), k(0xe8352e, 0.7), 0, 1.12, 0.06, Math.PI / 2 - 0.15); m.ball(0, 1.0, 0.34, 0.1, k(0xe8352e, 0.7), 1.3, 1.4, 0.4, 8);
    m.add(new THREE.CapsuleGeometry(0.085, 0.32, 4, 8), T, -0.4, 0.86, 0.22, -0.9, 0, -0.3); m.add(new THREE.CapsuleGeometry(0.085, 0.34, 4, 8), T, 0.47, 1.06, 0.14, -0.5, 0, 0.9); rang(m, 0.74, 1.3, 0.24, 0.42);
  },
  bee(m) {
    const H = [0xf0b040, 0xe69c2c]; const r = [0.6, 0.66, 0.67, 0.62, 0.54, 0.43, 0.29];
    m.cyl(0, 0, 0, 0.62, 0.62, 0.14, WOOD, 20); for (let i = 0; i < 7; i++) m.add(new THREE.TorusGeometry(r[i], 0.135, 8, 26), k(H[i % 2], 0.6), 0, 0.26 + i * 0.2, 0, Math.PI / 2); m.cyl(0, 0.2, 0, 0.6, 0.3, 1.25, k(0xd08a22, 0.7), 20); m.ball(0, 1.52, 0, 0.2, k(H[0], 0.6), 1, 0.7, 1); m.ball(0, 1.68, 0, 0.09, k(H[1], 0.6));
    m.ball(0, 0.4, 0.62, 0.21, k(0x3a1c08, 0.9), 1, 1, 0.55, 14); m.add(new THREE.TorusGeometry(0.21, 0.045, 6, 18), DARKWOOD, 0, 0.4, 0.72);
    for (const x of [-1, 1]) { eye(m, x * 0.22, 0.92, 0.66, 0.15); m.ball(x * 0.42, 0.74, 0.66, 0.08, ROSY, 1.1, 0.7, 0.5, 8); } smile(m, 0, 0.77, 0.78, 0.1);
    for (const [a, y, l] of [[0.9, 1.05, 2.2], [1.25, 1.15, 1.5], [-0.95, 1.18, 1.9], [2.6, 1.1, 2.4]]) m.ball(Math.sin(a) * 0.68, y, Math.cos(a) * 0.68, 0.09, k(0xffd24a, 0.06, { glow: 0.12 }), 1, l, 0.7, 8);
    m.ball(0.55, 0.14, 0.55, 0.12, k(0x58b52f, 0.6), 1.5, 0.3, 0.8, 8); m.ball(-0.58, 0.16, 0.5, 0.1, k(0xffffff, 0.6), 1, 0.5, 1, 8); m.ball(-0.58, 0.2, 0.52, 0.05, GOLD, 1, 1, 1, 6);
  },
  snail(m) {
    const B = k(0xe8c58e, 0.4), S = k(0xa14f7d, 0.35), S2 = k(0xd67aa8, 0.35);
    m.ball(0, 0.17, 0.0, 0.36, B, 0.95, 0.5, 2.3, 16); m.ball(0, 0.42, 0.62, 0.24, B, 0.95, 1.5, 0.9); m.ball(0, 0.76, 0.7, 0.27, B, 1, 0.9, 1);
    for (const x of [-1, 1]) { m.rod([x * 0.12, 0.92, 0.66], [x * 0.23, 1.26, 0.72], 0.04, B); eye(m, x * 0.23, 1.32, 0.74, 0.13, 0x5aa04a); m.ball(x * 0.2, 0.7, 0.91, 0.07, ROSY, 1.1, 0.7, 0.5, 8); } smile(m, 0, 0.74, 0.96, 0.09);
    m.ball(0, 0.78, -0.18, 0.56, S, 0.72, 1, 1, 20);
    for (const x of [-1, 1]) for (let i = 0; i < 26; i++) { const a = i * 0.42, q = 0.5 * (1 - i / 27); m.ball(x * (0.28 + i * 0.008), 0.78 + Math.sin(a) * q, -0.18 + Math.cos(a) * q, 0.11 - i * 0.0018, S2, 0.8, 1, 1, 6); }
    for (let i = 0; i < 9; i++) { const a = -0.35 + i * 0.44; cone(m, 0, 0.78 + Math.sin(a) * 0.68, -0.18 + Math.cos(a) * 0.68, 0.085, 0.32, k(0xfff2cf, 0.4), Math.PI / 2 - a, 0, 6); }
  },
  frost(m) {
    const C = k(0xdde8f4, 0.95), D = k(0xa9c8e8, 0.95), I = k(0xa9e2ff, 0.05, { glow: 0.12 });
    for (const [x, y, z, r, d] of [[0, 1.02, 0, 0.5, 0], [-0.46, 0.9, 0, 0.36, 0], [0.48, 0.92, -0.02, 0.38, 0], [-0.24, 1.3, -0.06, 0.34, 0], [0.24, 1.36, -0.04, 0.37, 0], [0, 0.86, 0.22, 0.36, 0], [-0.75, 0.84, 0, 0.2, 1], [0.78, 0.85, 0, 0.21, 1], [0, 0.8, -0.25, 0.42, 1], [-0.3, 0.78, 0.2, 0.26, 1], [0.32, 0.78, 0.2, 0.26, 1]]) m.ball(x, y, z, r, d ? D : C, 1, 0.92, 1, 18);
    for (const x of [-1, 1]) { eye(m, x * 0.22, 1.08, 0.52, 0.14, 0x4aa8ff); m.ball(x * 0.42, 0.93, 0.44, 0.1, k(0x9ccfff, 0.7), 1.2, 0.8, 0.5, 8); } m.ball(0, 0.88, 0.58, 0.085, k(0x3a5f92, 0.4), 1, 1.1, 0.5, 10);
    for (let i = 0; i < 9; i++) { const a = i * 2.4, q = 0.15 + (i % 3) * 0.18; cone(m, Math.sin(a) * q, 0.5 - (i % 2) * 0.05, Math.cos(a) * q * 0.7, 0.07, 0.3 + (i % 3) * 0.1, I, Math.PI, 0, 6); }
    m.lump(0, 0.06, 0, 0.62, k(0xeaf5ff, 0.8), 3, 0.12, 2, 0.28); for (const [x, z, h] of [[-0.42, 0.3, 0.4], [0.5, 0.2, 0.5], [0.3, 0.48, 0.26]]) cone(m, x, h / 2, z, 0.1, h, I, 0.1, x * 0.4, 5);
    m.add(new THREE.TorusGeometry(0.42, 0.07, 6, 20, Math.PI), k(0x3f7ff0, 0.8), 0, 0.78, 0.2, Math.PI / 2 + 0.25, 0, 0);
  },
  crab(m) {
    const R = k(0xe8432e, 0.32), D = k(0xb52a1d, 0.4), L = k(0xffb08a, 0.5), IR = k(0x3a3f4d, 0.35, { metal: 0.7 });
    m.ball(0, 0.46, 0, 0.6, R, 1.15, 0.62, 0.88, 20); m.ball(0, 0.36, 0.08, 0.55, L, 1.1, 0.5, 0.86, 18);
    for (const x of [-1, 1]) {
      m.rod([x * 0.2, 0.75, 0.3], [x * 0.24, 1.05, 0.38], 0.05, D); eye(m, x * 0.24, 1.12, 0.4, 0.15); m.rod([x * 0.6, 0.48, 0.2], [x * 0.88, 0.62, 0.36], 0.09, D);
      for (let i = 0; i < 3; i++) { const z = 0.12 - i * 0.24; m.rod([x * 0.55, 0.36, z], [x * 0.86, 0.4, z - 0.05], 0.06, D); m.rod([x * 0.86, 0.4, z - 0.05], [x * 0.98, 0.04, z - 0.08], 0.045, D); }
      m.ball(x * 0.92, 0.86, 0.42, 0.24, R, 0.85, 1.05, 0.7); m.add(new THREE.SphereGeometry(0.13, 10, 8), R, x * 1.02, 1.14, 0.42, 0, 0, -x * 0.25, 0.7, 1.7, 0.8); m.add(new THREE.SphereGeometry(0.11, 10, 8), D, x * 0.79, 1.1, 0.44, 0, 0, x * 0.35, 0.6, 1.5, 0.8); m.ball(x * 0.36, 0.42, 0.5, 0.08, ROSY, 1.2, 0.7, 0.5, 8);
    }
    smile(m, 0, 0.5, 0.57, 0.13);
    m.add(new THREE.CylinderGeometry(0.2, 0.27, 0.62, 18), IR, 0, 0.98, -0.12, 0.55); m.add(new THREE.TorusGeometry(0.21, 0.055, 8, 20), GOLD, 0, 1.24, 0.04, 0.55 + Math.PI / 2); m.add(new THREE.CylinderGeometry(0.15, 0.15, 0.02, 16), INK, 0, 1.25, 0.05, 0.55); m.add(new THREE.TorusGeometry(0.27, 0.05, 8, 20), GOLD, 0, 0.77, -0.25, 0.55 + Math.PI / 2);
  },
  dragon(m) {
    const R = k(0xdc3522, 0.34), Y = k(0xffc95a, 0.5), G = k(0x3fa040, 0.45), O = k(0xff8a2a, 0.55);
    m.ball(0, 0.56, -0.1, 0.46, R, 1, 1.15, 1.05); m.ball(0, 0.52, 0.1, 0.36, Y, 0.95, 1.15, 0.9); m.ball(0, 1.0, 0.04, 0.26, R, 1, 1.3, 1);
    m.ball(0, 1.36, 0.14, 0.36, R, 1.05, 0.9, 1.05, 18); m.ball(0, 1.24, 0.46, 0.24, R, 1.15, 0.78, 1.1); m.ball(0, 1.17, 0.46, 0.21, Y, 1.15, 0.6, 1.1);
    for (const x of [-1, 1]) {
      eye(m, x * 0.2, 1.52, 0.38, 0.13, 0x6fdc3a); m.ball(x * 0.1, 1.34, 0.7, 0.045, INK, 1, 1, 1, 6); m.add(new THREE.ConeGeometry(0.085, 0.42, 8), Y, x * 0.24, 1.76, -0.06, -0.5, 0, -x * 0.3); m.ball(x * 0.36, 0.2, 0.08, 0.22, R, 0.9, 1, 1.4); m.ball(x * 0.32, 0.72, 0.36, 0.09, R, 0.9, 0.9, 1.7, 8); m.ball(x * 0.34, 1.22, 0.52, 0.07, ROSY, 0.8, 0.8, 0.6, 8);
      const w = new THREE.Shape([[0, 0], [0.32, 0.62], [0.72, 0.72], [0.98, 0.34], [0.74, 0.38], [0.66, 0.1], [0.46, 0.18], [0.32, -0.1]].map(([a, b]) => new THREE.Vector2(a, b))), g = new THREE.ExtrudeGeometry(w, { depth: 0.045, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.015, bevelSegments: 1 }); m.add(g, { ...O, id: FLAP }, x * 0.26, 0.82, -0.3, 0, x > 0 ? 0.3 : Math.PI - 0.3, 0); m.rod([x * 0.26, 0.84, -0.3], [x * 0.92, 1.5, -0.5], 0.035, { ...R, id: FLAP });
    }
    for (let i = 0; i < 8; i++) m.ball(Math.sin(i * 0.4) * 0.1, 0.32 - Math.sin(i / 7 * 2) * 0.16 + i * i * 0.008, -0.45 - i * 0.1, 0.19 - i * 0.018, { ...R, id: TAIL }, 1, 1, 1, 8); cone(m, 0.05, 0.62, -1.24, 0.13, 0.26, { ...G, id: TAIL }, -0.5, 0, 4);
    for (const [y, z, s] of [[1.72, -0.04, 1.1], [1.5, -0.22, 1], [1.18, -0.24, 0.9], [0.9, -0.44, 1], [0.62, -0.6, 0.8]]) cone(m, 0, y, z, 0.1 * s, 0.28 * s, G, -0.6, 0, 4);
  },
  orb(m) {
    const B = k(0x6b4a9e, 0.35, { metal: 0.4 });
    m.turn(0, 0, 0, [[0, 0], [0.56, 0], [0.58, 0.1], [0.34, 0.2], [0.24, 0.34], [0.34, 0.5], [0.42, 0.56], [0, 0.56]], B, 24); m.ring(0, 0.1, 0, 0.57, 0.045, GOLD); m.ring(0, 0.52, 0, 0.4, 0.05, GOLD);
    for (let i = 0; i < 4; i++) { const a = i / 4 * 6.283 + 0.785; m.add(new THREE.TorusGeometry(0.3, 0.05, 6, 10, 1.7), GOLD, Math.sin(a) * 0.32, 0.8, Math.cos(a) * 0.32, 0, a - Math.PI / 2, -0.9); }
    m.ball(0, 1.12, 0, 0.55, k(0x8a4dff, 0.04, { glow: 0.5, id: SWIRL }), 1, 1, 1, 30); m.add(new THREE.TorusGeometry(0.74, 0.028, 6, 40), GOLD, 0, 1.12, 0, Math.PI / 2 + 0.38, 0.2); for (const a of [0.4, 2.5, 4.6]) m.add(new THREE.OctahedronGeometry(0.085), k(0xaef3ff, 0.1, { glow: 0.9 }), Math.cos(a) * 0.74, 1.12 - Math.sin(a) * 0.27, Math.sin(a) * 0.69, 0, a, 0, 1, 1.5, 1);
    for (const x of [-1, 1]) { m.ball(x * 0.17, 1.17, 0.5, 0.075, { ...WHITE, glow: 1, id: BLINK }, 1, 1.4, 0.5, 10); } smile(m, 0, 1.03, 0.54, 0.07, 0, { ...WHITE, glow: 1 }, 0.018);
  },
  owl(m) {
    const B = k(0x8a5a36, 0.8), D = k(0x5e3a24, 0.85), C = k(0xf2dcb4, 0.8), Y = k(0xffb52e, 0.4);
    m.add(new THREE.CylinderGeometry(0.13, 0.15, 1.5, 10), WOOD, 0, 0.18, 0.08, 0, 0, Math.PI / 2); m.cyl(0.0, 0, 0.05, 0.18, 0.15, 0.2, DARKWOOD, 10); m.ball(0.66, 0.36, 0.08, 0.12, k(0x58b52f, 0.6), 1.5, 0.4, 0.9, 8);
    m.ball(0, 0.78, -0.04, 0.5, B, 1, 1.12, 0.92, 20); m.ball(0, 0.7, 0.13, 0.4, C, 0.95, 1.12, 0.82, 18); m.ball(0, 1.3, 0.02, 0.46, B, 1.08, 0.86, 0.94, 20);
    for (let r = 0; r < 3; r++) for (let i = -1; i <= 1; i++) if (r !== 2 || i === 0) m.add(new THREE.TorusGeometry(0.06, 0.02, 5, 8, Math.PI), D, i * 0.15 + (r % 2) * 0.0, 0.82 - r * 0.14, 0.46 - Math.abs(i) * 0.03 - r * 0.01, 0, 0, Math.PI);
    for (const x of [-1, 1]) { m.ball(x * 0.21, 1.33, 0.34, 0.25, C, 1, 1, 0.45, 16); eye(m, x * 0.21, 1.34, 0.43, 0.17, 0xffc21e); cone(m, x * 0.32, 1.76, -0.02, 0.13, 0.36, D, -0.1, -x * 0.35, 6); m.add(new THREE.SphereGeometry(0.3, 12, 10), { ...D, id: FLAP }, x * 0.47, 0.76, -0.06, 0.1, 0, x * 0.14, 0.42, 1.35, 0.95); for (const i of [-1, 0, 1]) m.ball(x * 0.18 + i * 0.07, 0.29, 0.2, 0.05, Y, 0.9, 0.9, 1.7, 6); }
    m.add(new THREE.ConeGeometry(0.075, 0.2, 6), Y, 0, 1.2, 0.5, Math.PI - 0.35); m.add(new THREE.TorusGeometry(0.2, 0.03, 8, 22), GOLD, 0.21, 1.34, 0.54); m.add(new THREE.CylinderGeometry(0.19, 0.19, 0.01, 18), k(0x9fe8ff, 0.03, { glow: 0.12 }), 0.21, 1.34, 0.6, Math.PI / 2, 0, 0, 0.001);
    m.add(new THREE.CylinderGeometry(0.075, 0.075, 0.95, 12), k(0x2c3242, 0.35, { metal: 0.6 }), 0.42, 0.72, 0.5, Math.PI / 2); m.add(new THREE.CylinderGeometry(0.11, 0.09, 0.2, 12), GOLD, 0.42, 0.72, 1.0, Math.PI / 2);
  },
  turtle(m) {
    const S = k(0x3f8f55, 0.4), P = k(0x2a6b40, 0.45), B = k(0x9acb6a, 0.5), C = k(0xf0e2a8, 0.6);
    m.add(mold(1.0, 0, 0, 30, 14), S, 0, 0.26, -0.12, 0, 0, 0, 0.72, 0.72, 0.72); m.add(new THREE.TorusGeometry(0.7, 0.1, 8, 28), C, 0, 0.3, -0.12, Math.PI / 2); m.ball(0, 0.26, -0.08, 0.6, C, 1, 0.35, 1);
    m.ball(0, 0.98, -0.12, 0.24, P, 1, 0.3, 1, 6); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; m.add(new THREE.SphereGeometry(0.2, 6, 6), P, Math.sin(a) * 0.45, 0.76, -0.12 + Math.cos(a) * 0.45, Math.cos(a) * 0.85, 0, -Math.sin(a) * 0.85, 1, 0.3, 1); }
    m.ball(0, 0.52, 0.6, 0.2, B, 0.95, 1.4, 0.9); m.ball(0, 0.88, 0.7, 0.3, B, 1.02, 0.92, 1, 18);
    for (const x of [-1, 1]) { eye(m, x * 0.14, 0.94, 0.93, 0.1); m.add(new THREE.TorusGeometry(0.13, 0.02, 6, 18), GOLD, x * 0.145, 0.94, 1.03); m.add(new THREE.CapsuleGeometry(0.04, 0.13, 3, 8), k(0xffffff, 0.95), x * 0.17, 1.13, 0.92, 0, 0, Math.PI / 2 + x * 0.3); m.ball(x * 0.48, 0.14, 0.34, 0.17, B, 1, 0.85, 1.3); m.ball(x * 0.48, 0.12, -0.5, 0.15, B, 1, 0.8, 1.2); }
    m.add(new THREE.ConeGeometry(0.15, 0.4, 10), k(0xffffff, 0.95), 0, 0.58, 0.95, Math.PI - 0.15); m.ball(0, 0.77, 0.98, 0.08, k(0xffffff, 0.95), 1.7, 0.6, 0.8, 8);
    m.rod([0.72, 0, 0.42], [0.74, 1.5, 0.36], 0.05, WOOD); m.add(new THREE.TorusGeometry(0.15, 0.045, 6, 14, 5), WOOD, 0.74, 1.62, 0.36, 0, 0, -0.9); m.ball(0.74, 1.62, 0.36, 0.1, k(0x7dffb0, 0.1, { glow: 1.1 }), 1, 1, 1, 12);
  },
  tree(m) {
    const T = k(0x8c5c38, 0.85), L = [0x4fa83a, 0x63bd43, 0x3f9433];
    m.turn(0, 0, 0, [[0.5, 0], [0.34, 0.12], [0.27, 0.34], [0.25, 0.7], [0.32, 1.0], [0, 1.0]], T, 14); for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283 + 0.6; m.add(new THREE.SphereGeometry(0.13, 8, 6), T, Math.sin(a) * 0.42, 0.05, Math.cos(a) * 0.42, 0, a, 0, 0.8, 0.7, 2); }
    for (const [x, y, z, r, i] of [[0, 1.5, -0.05, 0.6, 0], [-0.48, 1.28, 0, 0.42, 2], [0.5, 1.3, 0.02, 0.44, 1], [0.08, 1.9, -0.08, 0.42, 1], [0, 1.28, 0.34, 0.36, 1], [0, 1.25, -0.42, 0.42, 2]]) m.lump(x, y, z, r, k(L[i], 0.8, { id: SWAY }), i + x * 3, 0.13, 3);
    for (const [x, y, z] of [[-0.5, 1.4, 0.38], [0.1, 1.42, 0.68], [0.6, 1.22, 0.4], [0.32, 1.85, 0.3], [-0.24, 1.86, 0.32], [-0.75, 1.16, 0.18], [0.82, 1.5, 0]]) { m.ball(x, y, z, 0.13, k(0xffc52e, 0.2, { glow: 0.55, id: SWAY }), 1, 0.95, 1, 12); m.ball(x, y + 0.13, z, 0.04, k(0x4a7a25, 0.6, { id: SWAY }), 1.6, 0.5, 1, 6); }
    for (const x of [-1, 1]) { eye(m, x * 0.12, 0.66, 0.25, 0.085); m.ball(x * 0.21, 0.55, 0.23, 0.05, ROSY, 1.1, 0.7, 0.5, 8); } smile(m, 0, 0.56, 0.28, 0.06, 0, INK, 0.018);
  },
  hamster(m) {
    const O = k(0xe99a45, 0.85), W = k(0xfff4e2, 0.85), P = k(0xffa6a0, 0.7);
    for (let i = 0; i < 22; i++) { const a = i * 2.4, q = 0.42 + (i % 4) * 0.12; m.add(new THREE.CylinderGeometry(0.15, 0.15, 0.05, 14), GOLD, Math.sin(a) * q, 0.05 + (i % 3) * 0.055, Math.cos(a) * q, Math.sin(i * 3) * 0.5, 0, Math.cos(i * 5) * 0.5); }
    m.ball(0, 0.62, -0.02, 0.52, O, 1.04, 1.05, 0.95, 20); m.ball(0, 0.56, 0.14, 0.42, W, 1, 1.08, 0.9, 18); m.ball(0, 1.18, 0.05, 0.46, O, 1.08, 0.88, 0.95, 20);
    for (const x of [-1, 1]) { m.ball(x * 0.26, 1.02, 0.32, 0.23, W, 1.05, 0.9, 0.95); eye(m, x * 0.2, 1.28, 0.42, 0.11); m.ball(x * 0.34, 1.56, -0.02, 0.15, O, 1, 1, 0.5); m.ball(x * 0.34, 1.55, 0.05, 0.1, P, 1, 1, 0.4, 10); m.ball(x * 0.42, 1.0, 0.5, 0.08, P, 1.2, 0.8, 0.5, 8); m.ball(x * 0.26, 0.66, 0.5, 0.1, P, 0.8, 0.8, 1.1, 8); m.ball(x * 0.28, 0.12, 0.42, 0.13, P, 1, 0.6, 1.5, 8); }
    m.ball(0, 1.13, 0.56, 0.06, k(0xff7f86, 0.4), 1.3, 0.9, 0.8, 8); m.box(0, 0.93, 0.55, 0.1, 0.1, 0.03, WHITE); m.ball(0, 1.5, -0.04, 0.2, W, 0.5, 0.5, 1.5, 8);
    m.add(new THREE.CylinderGeometry(0.24, 0.24, 0.07, 22), GOLD, 0, 0.68, 0.62, Math.PI / 2 - 0.12); m.add(new THREE.TorusGeometry(0.2, 0.02, 6, 20), k(0xffe9a0, 0.3, { metal: 0.7 }), 0, 0.68, 0.66, -0.12);
  },
  piggy(m) {
    const P = k(0xff9dbb, 0.14), D = k(0xf0749c, 0.2);
    m.ball(0, 0.68, -0.05, 0.58, P, 1, 0.92, 1.16, 24); m.ball(0, 0.88, 0.42, 0.4, P, 1.02, 0.92, 0.9, 20); m.add(new THREE.CylinderGeometry(0.19, 0.2, 0.2, 18), D, 0, 0.8, 0.8, Math.PI / 2, 0, 0, 1.1, 1, 0.85);
    for (const x of [-1, 1]) { m.ball(x * 0.075, 0.8, 0.91, 0.045, INK, 0.8, 1.2, 0.5, 8); eye(m, x * 0.2, 1.06, 0.71, 0.1); m.add(new THREE.ConeGeometry(0.17, 0.3, 4), D, x * 0.28, 1.28, 0.36, 0.5, x * 0.4, -x * 0.3); for (const z of [0.34, -0.42]) m.cyl(x * 0.3, 0, z, 0.14, 0.16, 0.32, D, 12); m.ball(x * 0.34, 0.86, 0.72, 0.075, k(0xff6a92, 0.6), 1.1, 0.7, 0.5, 8); }
    m.box(0, 1.19, -0.12, 0.09, 0.05, 0.42, INK); m.add(new THREE.CylinderGeometry(0.22, 0.22, 0.05, 22), GOLD, 0, 1.38, -0.12, 0, 0, Math.PI / 2); m.add(new THREE.TorusGeometry(0.1, 0.035, 6, 14, 5.4), D, 0, 0.82, -0.74, 0, Math.PI / 2, 0);
    m.add(new THREE.TorusGeometry(0.42, 0.045, 6, 24), k(0x3f7ff0, 0.5), 0, 0.72, 0.3, 0.2); m.ball(0, 0.42, 0.62, 0.09, GOLD, 1, 1, 1, 10);
  },
};
export function tower(id: TowerId, m = new Maker()): Maker { TOWERS[id](m); return m; }
/** How tall each critter is, for stars and badges. */
export const TALL: Record<TowerId, number> = { frog: 1.6, cactus: 1.95, roo: 2.1, bee: 1.8, snail: 1.5, frost: 1.75, crab: 1.4, dragon: 2, orb: 1.8, owl: 2, turtle: 1.6, tree: 2.3, hamster: 1.7, piggy: 1.6 };

// ── Small things ───────────────────────────────────────────────

function rang(m: Maker, x = 0, y = 0, z = 0, s = 1): Maker { for (const d of [-1, 1]) { m.add(new THREE.CapsuleGeometry(0.16, 0.8, 4, 10), { c: 0xffffff, a: 1, rough: 0.4 }, x + d * 0.3 * s, y, z + 0.0, 0, 0, d * 0.86, s, s, s * 0.4); m.add(new THREE.TorusGeometry(0.165, 0.03, 5, 12), k(0xe8352e, 0.5), x + d * 0.5 * s, y - 0.17 * s, z, 0.0, d * 1.2, d * 0.5, s * 0.9); } return m; }
export const THINGS: Record<string, (m: Maker) => void> = {
  dart(m) { const c: Look = { c: 0xffffff, a: 1, rough: 0.15 }; m.ball(0, 0, 0, 0.17, c, 0.9, 0.9, 2.4, 10); m.ball(0, 0, 0.32, 0.12, k(0xe6ff9a, 0.1, { glow: 0.7 }), 1, 1, 1.4, 8); m.ball(0.02, 0.02, -0.5, 0.08, c, 1, 1, 1.5, 8); },
  spike(m) { m.add(new THREE.ConeGeometry(0.085, 0.75, 6), { c: 0xffffff, a: 1, rough: 0.35 }, 0, 0, 0, Math.PI / 2); },
  bee(m) { for (let i = 0; i < 4; i++) m.ball(0, 0, 0.18 - i * 0.12, 0.17 - Math.abs(i - 1.2) * 0.025, i % 2 ? INK : k(0xffc52e, 0.5), 1, 0.95, 0.62, 10); cone(m, 0, 0, -0.32, 0.04, 0.16, INK, -Math.PI / 2); for (const x of [-1, 1]) { m.add(new THREE.SphereGeometry(0.16, 8, 6), k(0xe8f7ff, 0.1, { glow: 0.3, id: FLAP }), x * 0.2, 0.16, -0.02, 0, 0, x * 0.35, 1.2, 0.18, 0.7); m.ball(x * 0.08, 0.05, 0.27, 0.05, INK, 1, 1, 1, 6); } },
  rang(m) { rang(m, 0, 0.18, 0, 0.85); },
  bomb(m) { m.ball(0, 0, 0, 0.36, k(0x23252f, 0.2, { metal: 0.3 }), 1, 1, 1, 16); m.add(new THREE.CylinderGeometry(0.11, 0.11, 0.14, 10), k(0x6a7080, 0.4, { metal: 0.6 }), 0.17, 0.34, 0, 0, 0, -0.45); m.ball(0.27, 0.5, 0, 0.08, k(0xffb03a, 0.3, { glow: 4 }), 1, 1, 1, 8); m.ball(-0.12, 0.17, 0.27, 0.06, { ...WHITE, glow: 0.4 }, 1, 1, 0.5, 6); },
  thorn(m) { for (let i = 0; i < 7; i++) { const a = i * 2.4, q = i ? 0.24 + (i % 2) * 0.1 : 0; m.add(new THREE.ConeGeometry(0.1, 0.5 - q * 0.4, 5), { c: 0xffffff, a: 1, rough: 0.4 }, Math.sin(a) * q, 0.18, Math.cos(a) * q, Math.cos(a) * q * 1.4, 0, -Math.sin(a) * q * 1.4); } m.ball(0, 0, 0, 0.36, k(0x4a3a22, 0.9), 1, 0.25, 1, 10); },
  bag(m) { const B = k(0xb8894e, 0.85); m.ball(0, 0.36, 0, 0.42, B, 1, 0.92, 1, 16); m.add(new THREE.ConeGeometry(0.27, 0.4, 14), B, 0, 0.76, 0, Math.PI); m.add(new THREE.TorusGeometry(0.13, 0.05, 6, 14), k(0xe8352e, 0.6), 0, 0.7, 0, Math.PI / 2); m.add(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 20), GOLD, 0, 0.38, 0.39, Math.PI / 2 - 0.1); for (const [x, z] of [[-0.4, 0.25], [0.42, 0.2], [0.2, 0.45]]) m.add(new THREE.CylinderGeometry(0.13, 0.13, 0.05, 14), GOLD, x, 0.05, z, x * 0.6, 0, 0.3); },
  jam(m) { m.cyl(0, 0.02, 0, 0.32, 0.34, 0.5, k(0xe8204e, 0.06, { glow: 0.35 }), 20); m.ball(-0.1, 0.32, 0.3, 0.07, k(0xff7d96, 0.2), 1, 1.5, 0.4, 8); m.box(0, 0.16, 0.315, 0.32, 0.22, 0.04, k(0xfff4dc, 0.8)); m.ball(0, 0.28, 0.345, 0.06, k(0xe8204e, 0.5), 1, 1.1, 0.4, 8); m.cyl(0, 0.52, 0, 0.36, 0.36, 0.12, WHITE, 20); m.lump(0, 0.68, 0, 0.36, k(0xff6f91, 0.8), 2, 0.05, 2, 0.35); },
  spoon(m) { m.add(new THREE.SphereGeometry(1, 24, 16), STEEL, 0, 0.42, 0, 0, 0, 0, 1.25, 0.42, 1.6); m.add(new THREE.CapsuleGeometry(0.16, 4.4, 6, 12), STEEL, 0, 1.9, -3.3, -1.1); m.ball(0, 3.05, -5.4, 0.36, STEEL, 1, 0.6, 1.3); },
  drop(m) { m.ball(0, 0, 0, 1, { c: 0xffffff, a: 1, rough: 0.08, glow: 0.14 }, 1, 1, 1, 8); },
  gem(m) { m.ball(0, 0, 0, 1, { c: 0xffffff, a: 1, rough: 0.1, glow: 0.8 }, 1, 1, 1, 10); },
  star(m) { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283, r = i % 2 ? 0.45 : 1; i ? s.lineTo(Math.sin(a) * r, Math.cos(a) * r) : s.moveTo(0, 1); } const g = new THREE.ExtrudeGeometry(s, { depth: 0.24, bevelEnabled: true, bevelSize: 0.1, bevelThickness: 0.1, bevelSegments: 2 }); g.translate(0, 0, -0.12); m.add(g, k(0xffcf3a, 0.2, { metal: 0.5, glow: 0.35 })); },
  tiara(m) { for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; cone(m, Math.sin(a) * 0.24, 0.2, Math.cos(a) * 0.24, 0.085, 0.28, GOLD, 0, 0, 4); m.ball(Math.sin(a) * 0.25, 0.08, Math.cos(a) * 0.25, 0.045, k(0xff4a6a, 0.1, { glow: 0.5 }), 1, 1, 1, 6); } m.add(new THREE.TorusGeometry(0.24, 0.05, 6, 20), GOLD, 0, 0.06, 0, Math.PI / 2); },
  bubble(m) { m.ball(0, 0, 0, 1, WHITE, 1, 1, 1, 28); },
};

// ── What grows on the maps ─────────────────────────────────────

const petals = (m: Maker, n: number, q: number, y: number, r: number, c: Look, sy = 0.35) => { for (let i = 0; i < n; i++) { const a = i / n * 6.283; m.ball(Math.sin(a) * q, y, Math.cos(a) * q, r, c, 1, sy, 1, 6); } };
const tint: Look = { c: 0xffffff, a: 1, rough: 0.7 };
export const PLANTS: Record<string, (m: Maker) => void> = {
  grass(m) { for (let i = 0; i < 7; i++) { const a = i * 2.4, q = 0.05 + (i % 3) * 0.07, h = 0.2 + (i * 7 % 4) * 0.045, x = Math.sin(a) * q, z = Math.cos(a) * q, g = new THREE.BufferGeometry(), w = 0.035, dx = Math.cos(a) * w, dz = -Math.sin(a) * w; g.setAttribute('position', new THREE.Float32BufferAttribute([x - dx, 0, z - dz, x + dx, 0, z + dz, x + Math.sin(a) * 0.09, h, z + Math.cos(a) * 0.09, x + dx, 0, z + dz, x - dx, 0, z - dz, x + Math.sin(a) * 0.09, h, z + Math.cos(a) * 0.09], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: 18 }, (_, n) => (n % 3 === 1 ? 1 : 0)), 3)); m.add(g, { c: i % 2 ? 0xffffff : 0xd8e8c8, a: 1, rough: 0.9, id: SWAY }); } },
  daisy(m) { m.cyl(0, 0, 0, 0.03, 0.025, 0.4, k(0x4f9a35, 0.8, { id: SWAY }), 5); petals(m, 8, 0.13, 0.42, 0.075, { ...tint, c: 0xd8d8d8, id: SWAY }); m.ball(0, 0.44, 0, 0.075, k(0xffc22e, 0.6, { id: SWAY }), 1, 0.7, 1, 8); m.ball(0.12, 0.1, 0, 0.1, k(0x4f9a35, 0.8), 1.5, 0.3, 0.6, 6); },
  tulip(m) { m.cyl(0, 0, 0, 0.03, 0.025, 0.42, k(0x4f9a35, 0.8, { id: SWAY }), 5); m.ball(0, 0.52, 0, 0.13, { ...tint, id: SWAY }, 1, 1.25, 1, 10); for (let i = 0; i < 3; i++) { const a = i / 3 * 6.283; cone(m, Math.sin(a) * 0.07, 0.66, Math.cos(a) * 0.07, 0.07, 0.14, { ...tint, id: SWAY }, 0, 0, 5); } m.ball(0.09, 0.18, 0, 0.08, k(0x4f9a35, 0.8), 0.5, 2.2, 0.8, 6); },
  shroom(m) { m.turn(0, 0, 0, [[0.13, 0], [0.09, 0.15], [0.1, 0.32], [0, 0.34]], k(0xfff0dc, 0.8), 10); m.add(mold(0.75, 0, 0, 16, 7), tint, 0, 0.26, 0, 0, 0, 0, 0.3); for (let i = 0; i < 6; i++) { const a = i * 1.9; m.ball(Math.sin(a) * 0.2, 0.41 - (i % 2) * 0.05, Math.cos(a) * 0.2, 0.045, k(0xffffff, 0.7), 1, 0.6, 1, 6); } },
  glowcap(m) { m.turn(0, 0, 0, [[0.1, 0], [0.06, 0.25], [0.07, 0.55], [0, 0.57]], k(0xcfe8ff, 0.7), 8); m.add(mold(0.85, 0, 0, 16, 7), { ...tint, glow: 0.8, rough: 0.3 }, 0, 0.45, 0, 0, 0, 0, 0.3); m.turn(0.22, 0, 0.1, [[0.05, 0], [0.04, 0.25], [0, 0.26]], k(0xcfe8ff, 0.7), 6); m.add(mold(0.85, 0, 0, 12, 6), { ...tint, glow: 0.8, rough: 0.3 }, 0.22, 0.2, 0.1, 0, 0, 0, 0.15); },
  rock(m) { m.lump(0, 0.18, 0, 0.42, tint, 4, 0.22, 2, 0.75); m.lump(0.36, 0.08, 0.14, 0.2, tint, 7, 0.22, 1, 0.8); },
  pebble(m) { m.lump(0, 0.02, 0, 0.2, tint, 2, 0.16, 1, 0.75); },
  bush(m) { for (const [x, y, z, r] of [[0, 0.28, 0, 0.42], [-0.36, 0.2, 0.1, 0.3], [0.38, 0.22, 0.04, 0.32], [0.05, 0.2, 0.32, 0.28]]) m.lump(x, y, z, r, { ...tint, rough: 0.9, id: SWAY }, x * 5 + 1, 0.16, 2); },
  tree(m) { m.turn(0, 0, 0, [[0.34, 0], [0.2, 0.3], [0.17, 1.3], [0, 1.3]], k(0x7a4f30, 0.9), 9); for (const [x, y, z, r] of [[0, 2, 0, 0.98], [-0.62, 1.6, 0.15, 0.66], [0.66, 1.66, 0.1, 0.7], [0.1, 2.6, -0.1, 0.68], [0, 1.6, 0.55, 0.6]]) m.lump(x, y, z, r, { ...tint, rough: 0.9, id: SWAY }, x * 4 + y, 0.15, 2); },
  pine(m) { m.cyl(0, 0, 0, 0.18, 0.14, 0.6, k(0x5f3f28, 0.9), 8); for (let i = 0; i < 4; i++) { const r = 1.05 - i * 0.24, y = 0.85 + i * 0.6; m.add(new THREE.ConeGeometry(r, 1, 11), k(0x2f6b52, 0.9, { id: SWAY }), 0, y, 0, 0, i, 0); m.add(new THREE.ConeGeometry(r * 0.72, 0.62, 11), k(0xf6fbff, 0.8, { id: SWAY }), 0, y + 0.23, 0, 0, i, 0); } },
  palm(m) { for (let i = 0; i < 9; i++) m.add(new THREE.CylinderGeometry(0.15 - i * 0.006, 0.18 - i * 0.006, 0.36, 8), k(i % 2 ? 0xa87a4a : 0x94683c, 0.9), i * i * 0.012, 0.16 + i * 0.32, 0, 0, 0, -i * 0.03); for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; for (let j = 0; j < 5; j++) { const q = 0.25 + j * 0.34; m.add(new THREE.SphereGeometry(0.24, 6, 4), k(j % 2 ? 0x4fae45 : 0x3f9a3c, 0.7, { id: SWAY }), 0.95 + Math.sin(a) * q, 3.05 - j * j * 0.07 + 0.12, Math.cos(a) * q, 0.35 * j * 0.5, a, 0, 0.85 - j * 0.1, 0.16, 1.2); } } for (const a of [0, 2, 4]) m.ball(0.95 + Math.sin(a) * 0.2, 2.86, Math.cos(a) * 0.2, 0.15, k(0x6a4526, 0.8), 1, 1, 1, 8); },
  dead(m) { const c = k(0x2c2326, 0.95); m.rod([0, 0, 0], [0.1, 1.2, 0], 0.13, c); m.rod([0.1, 1.1, 0], [0.55, 1.9, 0.1], 0.08, c); m.rod([0.08, 0.9, 0], [-0.5, 1.6, 0.1], 0.07, c); m.rod([0.1, 1.2, 0], [0, 2.1, -0.2], 0.07, c); m.rod([-0.3, 1.36, 0.05], [-0.35, 1.9, 0], 0.045, c); m.rod([0.35, 1.55, 0], [0.8, 1.7, -0.1], 0.045, c); },
  saguaro(m) { const c = k(0x4f8f4a, 0.75); m.add(mold(3.6, 9, 0.08, 45, 14), c, 0, 0, 0, 0, 0, 0, 0.34, 0.62, 0.34); for (const x of [-1, 1]) { m.add(new THREE.CapsuleGeometry(0.17, 0.3, 4, 9), c, x * 0.42, 1.0 + x * 0.12, 0, 0, 0, Math.PI / 2); m.add(new THREE.CapsuleGeometry(0.17, 0.6, 4, 9), c, x * 0.66, 1.34 + x * 0.12, 0); } m.ball(0, 2.22, 0, 0.13, k(0xff7fb0, 0.6), 1, 0.7, 1, 8); },
  skull(m) { const c = k(0xf2e8d0, 0.75); m.ball(0, 0.22, 0, 0.28, c, 1, 0.8, 1.15); m.ball(0, 0.12, 0.34, 0.16, c, 1, 0.75, 1.4); for (const x of [-1, 1]) { m.ball(x * 0.13, 0.26, 0.22, 0.075, k(0x2a1d14, 0.9), 1, 1, 0.8, 8); m.rod([x * 0.22, 0.34, 0], [x * 0.52, 0.44, 0.06], 0.055, c); m.rod([x * 0.52, 0.44, 0.06], [x * 0.6, 0.66, 0.12], 0.035, c); } },
  mesa(m) { for (const [y, r, h, c] of [[0, 4.6, 1.4, 0xb5673a], [1.4, 4.1, 0.6, 0xd98e52], [2, 3.7, 1.5, 0xa85a34], [3.5, 3.4, 0.4, 0xe0a060], [3.9, 3.1, 1.1, 0xb5673a]]) { const g = new THREE.CylinderGeometry(r * 0.94, r, h, 11, 1); m.add(g, k(c, 0.95), 0, y + h / 2, 0, 0, y, 0, 1, 1, 0.8); } },
  shard(m) { for (const [x, z, h, r, t] of [[0, 0, 1.5, 0.28, 0.05], [0.3, 0.1, 0.9, 0.2, -0.35], [-0.28, 0.12, 1.05, 0.2, 0.35], [0.05, 0.3, 0.6, 0.15, 0]]) m.add(new THREE.CylinderGeometry(0.02, r, h, 5), { ...tint, rough: 0.05, glow: 0.12 }, x, h / 2, z, t * 0.5, 0, t); },
  snowman(m) { const s = k(0xf4f9ff, 0.85); m.ball(0, 0.32, 0, 0.4, s); m.ball(0, 0.84, 0, 0.29, s); m.ball(0, 1.24, 0, 0.21, s); cone(m, 0, 1.24, 0.3, 0.05, 0.26, k(0xff8a2a, 0.6), Math.PI / 2); for (const x of [-1, 1]) { m.ball(x * 0.08, 1.31, 0.18, 0.03, INK, 1, 1, 1, 6); m.rod([x * 0.26, 0.9, 0], [x * 0.62, 1.12, 0.05], 0.025, DARKWOOD); } m.cyl(0, 1.4, 0, 0.24, 0.24, 0.04, INK, 14); m.cyl(0, 1.43, 0, 0.15, 0.16, 0.24, INK, 14); m.add(new THREE.TorusGeometry(0.21, 0.06, 6, 16), k(0xe8352e, 0.8), 0, 1.06, 0, Math.PI / 2); },
  shell(m) { for (let i = 0; i < 7; i++) { const a = (i - 3) * 0.36; m.add(new THREE.SphereGeometry(0.09, 8, 6), tint, Math.sin(a) * 0.16, 0.07, -Math.cos(a) * 0.14 + 0.08, 0.2, -a, 0, 0.8, 0.6, 2.2); } m.ball(0, 0.06, 0.16, 0.08, tint, 1.6, 0.8, 0.8, 8); },
  starfish(m) { for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283; for (let j = 0; j < 4; j++) m.ball(Math.sin(a) * j * 0.1, 0.05, Math.cos(a) * j * 0.1, 0.12 - j * 0.02, tint, 1, 0.55, 1, 6); } },
  parasol(m) { m.rod([0, 0, 0], [0.3, 2.3, 0], 0.05, k(0xfff4e2, 0.6)); for (let i = 0; i < 8; i++) m.add(new THREE.ConeGeometry(1.25, 0.6, 3, 1, true, i / 8 * 6.283, 6.283 / 8), k(i % 2 ? 0xffffff : 0xff5f6e, 0.7), 0.3, 2.2, 0, 0, 0, -0.13); m.ball(0.34, 2.54, 0, 0.08, WHITE, 1, 1, 1, 6); m.box(1, 0.02, 0.5, 0.8, 0.04, 1.7, k(0x3cc8e8, 0.9), 0.3); m.box(1, 0.03, 0.5, 0.25, 0.04, 1.72, k(0xffffff, 0.9), 0.3); },
  spire(m) { for (const [x, z, h, r] of [[0, 0, 3.4, 0.8], [0.8, 0.3, 2.2, 0.55], [-0.7, 0.4, 1.7, 0.55], [0.2, 0.8, 1.1, 0.4]]) m.add(new THREE.ConeGeometry(r, h, 6, 3), tint, x, h / 2 - 0.1, z, x * 0.1, x, -x * 0.1); },
  volcano(m) { m.turn(0, 0, 0, [[6, 0], [4.2, 1.4], [2.7, 3.4], [1.7, 5.2], [1.35, 5.3], [1.0, 4.7], [0, 4.6]], k(0x3a2a2c, 0.95), 26); m.cyl(0, 4.62, 0, 1.05, 1.05, 0.12, k(0xff7a1e, 0.6, { glow: 3 }), 20); for (const a of [0.2, 1.4, -0.9]) for (let i = 0; i < 12; i++) { const t = i / 11, r = 1.5 + t * t * 3.6, y = 5.2 - t * 4.6; m.ball(Math.sin(a + Math.sin(i) * 0.05) * r, y, Math.cos(a + Math.sin(i) * 0.05) * r, 0.34, k(0xff5a14, 0.6, { glow: 2 }), 1, 0.7, 1, 6); } },
  lolly(m) { m.cyl(0, 0, 0, 0.05, 0.05, 1.5, WHITE, 8); m.add(new THREE.CylinderGeometry(0.55, 0.55, 0.18, 26), { ...tint, rough: 0.12 }, 0, 1.85, 0, Math.PI / 2); for (const z of [-0.1, 0.1]) for (let i = 0; i < 22; i++) { const a = i * 0.5, q = 0.05 + i * 0.021; m.ball(Math.sin(a) * q, 1.85 + Math.cos(a) * q, z, 0.055, k(0xffffff, 0.15), 1, 1, 0.5, 6); } },
  cane(m) { for (let i = 0; i < 16; i++) { const t = i / 15; const s = i < 10 ? [0, 0.1 + i * 0.17] : [0.36 - Math.cos((i - 9) / 6 * 3.1) * 0.36, 1.63 + Math.sin((i - 9) / 6 * 3.1) * 0.36]; m.add(new THREE.CylinderGeometry(0.11, 0.11, 0.18, 10), k(i % 2 ? 0xffffff : 0xf0364e, 0.15), s[0], s[1], 0, 0, 0, i < 10 ? 0 : -(i - 9) / 6 * 3.1); if (t > 2) break; } },
  gumdrop(m) { m.add(mold(1.3, 0, 0, 18, 9), { ...tint, rough: 0.35, glow: 0.05 }, 0, 0, 0, 0, 0, 0, 0.32); },
  cupcake(m) { m.add(new THREE.CylinderGeometry(0.42, 0.3, 0.42, 16), k(0x7ad0e8, 0.7), 0, 0.21, 0); for (let i = 0; i < 4; i++) m.add(new THREE.TorusGeometry(0.34 - i * 0.09, 0.15 - i * 0.012, 8, 18), { ...tint, rough: 0.4 }, 0, 0.5 + i * 0.16, 0, Math.PI / 2); m.ball(0, 1.12, 0, 0.12, k(0xe8203e, 0.1), 1, 1, 1, 10); },
  donut(m) { m.add(new THREE.TorusGeometry(0.34, 0.17, 10, 22), k(0xd9a05c, 0.7), 0, 0.17, 0, Math.PI / 2); m.add(new THREE.TorusGeometry(0.34, 0.172, 10, 22), { ...tint, rough: 0.15 }, 0, 0.21, 0, Math.PI / 2, 0, 0, 1, 1, 0.85); for (let i = 0; i < 14; i++) { const a = i * 0.9; m.add(new THREE.CapsuleGeometry(0.018, 0.06, 2, 5), k([0xffffff, 0xffd23f, 0x3cc8e8, 0x8fd94f][i % 4], 0.4), Math.sin(a) * (0.27 + i % 3 * 0.06), 0.365, Math.cos(a) * (0.27 + i % 3 * 0.06), Math.PI / 2, 0, i); } },
  cone(m) { m.add(new THREE.ConeGeometry(0.55, 1.5, 14), k(0xd9994c, 0.8), 0, 0.72, 0, Math.PI); m.ball(0, 1.6, 0, 0.62, { ...tint, rough: 0.5 }, 1, 0.95, 1); m.ball(0, 2.25, 0, 0.45, k(0xfff4e2, 0.5)); m.ball(0.05, 2.72, 0, 0.14, k(0xe8203e, 0.1), 1, 1, 1, 8); },
  pumpkin(m) { m.add(mold(1.25, 9, 0.12, 45, 12), k(0xf07a1e, 0.5), 0, 0, 0, 0, 0, 0, 0.38); m.cyl(0, 0.42, 0, 0.06, 0.04, 0.2, k(0x5c7a25, 0.8), 6); },
  acorn(m) { m.ball(0, 0.16, 0, 0.15, k(0xb5762e, 0.4), 1, 1.2, 1, 10); m.ball(0, 0.27, 0, 0.17, k(0x6b4426, 0.9), 1, 0.55, 1, 10); m.cyl(0, 0.34, 0, 0.025, 0.02, 0.1, DARKWOOD, 5); },
  leaves(m) { for (let i = 0; i < 9; i++) { const a = i * 2.4, q = 0.1 + i * 0.05; m.ball(Math.sin(a) * q, 0.03 + (i % 3) * 0.02, Math.cos(a) * q, 0.12, { ...tint, c: [0xffffff, 0xffc89a, 0xff9a7a][i % 3] }, 1, 0.14, 0.7, 6); } },
};

/** Where the jellies come in: a cave made of dripping jam. It faces +z. */
export function den(): THREE.BufferGeometry {
  const m = new Maker(), R = k(0x6a4a7a, 0.85), J = k(0xff4f9a, 0.08, { glow: 0.1 });
  for (let i = 0; i <= 12; i++) { const a = i / 12 * Math.PI, x = Math.cos(a) * 1.6, y = Math.sin(a) * 1.75; m.lump(x, y - 0.05, 0, 0.52 + (i % 3) * 0.07, R, i, 0.2, 2); }
  m.add(new THREE.CircleGeometry(1.5, 28, 0, Math.PI), k(0xff6fc0, 0.5, { glow: 0.7, id: SWIRL }), 0, -0.1, -0.25, 0, 0, 0, 1, 1.08, 1);
  for (let i = 0; i < 11; i++) { const a = (i + 0.5) / 11 * Math.PI; m.ball(Math.cos(a) * 1.5, Math.sin(a) * 1.75 + 0.36, 0.2, 0.34, J, 1.1, 0.7, 1, 10); m.ball(Math.cos(a) * 1.32, Math.sin(a) * 1.62 - 0.1 - (i % 3) * 0.13, 0.42, 0.11, J, 1, 2 + (i % 3) * 0.7, 1, 8); }
  for (const x of [-1, 1]) m.lump(x * 2.1, 0.1, 0.3, 0.42, R, x + 3, 0.2, 2); return m.geo();
}
/** What you are guarding: the kitchen gate, with a flag. It faces +z. */
export function gate(): THREE.BufferGeometry {
  const m = new Maker(), S = k(0xe9dcc4, 0.8), T = k(0xcdbb9c, 0.85), R = k(0x3f8fd8, 0.6);
  for (const x of [-1, 1]) { m.cyl(x * 1.75, -0.2, 0, 0.56, 0.5, 2.5, S, 14); m.cyl(x * 1.75, 2.2, 0, 0.56, 0.62, 0.26, T, 14); m.add(new THREE.ConeGeometry(0.72, 1.1, 14), R, x * 1.75, 3, 0); m.ball(x * 1.75, 3.6, 0, 0.1, GOLD); m.box(x * 1.75, 1.3, 0.47, 0.18, 0.42, 0.1, k(0xffd98a, 0.4, { glow: 0.9 })); for (let i = 0; i < 6; i++) m.box(x * 1.75 + Math.sin(i * 2.2) * 0.44, 0.2 + i * 0.32, Math.cos(i * 2.2) * 0.44, 0.3, 0.14, 0.2, T, i * 2.2); }
  m.box(0, 1.75, 0, 2.7, 0.6, 0.6, S); for (let i = 0; i < 5; i++) m.box(-1.05 + i * 0.525, 2.35, 0, 0.3, 0.26, 0.62, T); m.add(new THREE.TorusGeometry(1.22, 0.14, 8, 22, Math.PI), T, 0, 0.62, 0.12); m.add(new THREE.CircleGeometry(1.2, 22, 0, Math.PI), k(0x2a1a2c, 0.9), 0, 0.62, -0.2); m.box(0, -0.2, -0.24, 2.4, 0.84, 0.06, k(0x2a1a2c, 0.9));
  for (const x of [-1, 1]) m.ball(x * 0.13, 2.1, 0.32, 0.18, k(0xff3f66, 0.2, { glow: 0.25 }), 1, 1, 0.5, 12); m.add(new THREE.ConeGeometry(0.29, 0.36, 4), k(0xff3f66, 0.2, { glow: 0.25 }), 0, 1.9, 0.32, Math.PI, 0, 0, 1, 1, 0.35); return m.geo();
}
