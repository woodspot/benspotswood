// Makes a stretch of meadow and the soil under it from a seed: what stands where, what lies buried, and where food falls.
import { FRONT, FindKind, Land, MD, ND, SourceKind, W } from './data';

export type FeatureKind = 'stone' | 'log' | 'flower' | 'tuft' | 'leaf' | 'puddle' | 'clover' | 'toadstool' | 'cactus' | 'twig' | 'bone' | 'acorn';
export interface Feature { kind: FeatureKind; x: number; z: number; r: number; turn: number; seed: number }
export interface Buried { kind: FindKind; x: number; y: number; found: boolean }
export interface Ground { solid: Uint8Array; roots: Uint8Array; block: Uint8Array; features: Feature[]; buried: Buried[]; gate: number; red: { x: number; z: number }; lair: { x: number; z: number }; den: { x: number; z: number } }

export const SOIL = 1, STONE = 2, ROOT = 3;
export function dice(seed: number): () => number { let s = seed >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function makeGround(land: Land, seed: number): Ground {
  const rnd = dice(seed), solid = new Uint8Array(W * ND).fill(SOIL), block = new Uint8Array(W * MD), features: Feature[] = [], buried: Buried[] = [], gate = 48;
  const between = (a: number, b: number) => a + rnd() * (b - a);
  // The soil: stones, roots that hang from the meadow, and things worth finding.
  const clear = (x: number, y: number, r: number) => Math.hypot(x - gate, (y - 9) * 1.2) > 11 + r;
  for (let n = 0, tries = 0; n < 17 && tries < 300; tries++) {
    const x = between(3, W - 3), y = between(8, ND - 2), r = between(1.3, 3.1); if (!clear(x, y, r)) continue; n++;
    const sx = between(0.9, 1.5), lean = between(-0.5, 0.5);
    for (let j = 0; j < ND; j++) for (let i = 0; i < W; i++) { const dx = (i + 0.5 - x) / sx, dy = j + 0.5 - y + dx * lean * 0.4; if (dx * dx + dy * dy < r * r) solid[j * W + i] = STONE; }
  }
  for (let n = 0; n < 7; n++) {
    let x = n < 4 ? between(4, 34) : between(62, W - 4), y = 0.5; const len = between(8, 21), drift = between(-0.4, 0.4);
    for (let k = 0; k < len * 2; k++) { const i = Math.floor(x), j = Math.floor(y); if (i > 0 && i < W - 1 && j >= 0 && j < ND && solid[j * W + i] === SOIL) solid[j * W + i] = ROOT; x += drift * 0.5 + Math.sin(k * 0.5 + n) * 0.28; y += 0.5; }
  }
  const want: FindKind[] = ['amber', 'amber', 'amber', 'cache', 'cache', 'cache', 'grub', 'grub', 'grub', 'spring', 'spring', 'fossil', 'fossil'];
  want.forEach((kind, k) => { for (let t = 0; t < 200; t++) {
    const deep = kind === 'amber' ? 13 + k * 9 : 9, x = Math.floor(between(5, W - 5)), y = Math.floor(between(deep, Math.min(ND - 3, deep + (kind === 'amber' ? 12 : 32))));
    if (!clear(x, y, 1) || solid[y * W + x] !== SOIL || buried.some((b) => Math.hypot(b.x - x, b.y - y) < 8)) continue; buried.push({ kind, x: x + 0.5, y: y + 0.5, found: false }); break;
  } });
  // The meadow.
  const left = rnd() < 0.5, red = { x: left ? between(12, 20) : between(76, 84), z: between(56, 62) }, lair = { x: left ? between(76, 84) : between(12, 20), z: between(52, 60) }, den = { x: between(40, 56), z: between(58, 64) };
  const keep = [{ x: gate, z: 4, r: 10 }, { x: red.x, z: red.z, r: 8 }, { x: lair.x, z: lair.z, r: 6 }, { x: den.x, z: den.z, r: 4 }];
  const free = (x: number, z: number, r: number) => keep.every((k) => Math.hypot(k.x - x, k.z - z) > k.r + r) && features.every((f) => (f.kind !== 'stone' && f.kind !== 'log' && f.kind !== 'puddle') || Math.hypot(f.x - x, f.z - z) > f.r + r + 1.6);
  const put = (kind: FeatureKind, count: number, r0: number, r1: number, z0 = 6, z1 = MD - 4) => { for (let n = 0, t = 0; n < count && t < count * 30; t++) { const r = between(r0, r1), x = between(3, W - 3), z = between(z0, z1); if (!free(x, z, r)) continue; features.push({ kind, x, z, r, turn: rnd() * Math.PI * 2, seed: rnd() }); n++; } };
  const oak = land.trees === 'oak', dune = land.trees === 'dune';
  put('log', oak ? 4 : dune ? 1 : 2, 5.5, 8); put('stone', dune ? 20 : 13, 1.4, 4.2); put('puddle', dune ? 1 : oak ? 4 : 3, 3, 5);
  if (dune) { put('cactus', 9, 1, 1.8); put('bone', 3, 2, 3.5); } else { put('flower', oak ? 12 : 30, 0.5, 1); put('toadstool', oak ? 22 : 6, 0.7, 1.7); }
  put('clover', dune ? 0 : oak ? 26 : 85, 1, 2.2, 3); put('tuft', dune ? 34 : 75, 1, 2.4, 3); put('leaf', oak ? 80 : dune ? 6 : 16, 1.2, 2.6, 3); put('twig', oak ? 26 : 10, 2, 4, 3); if (oak) put('acorn', 9, 0.9, 1.2);
  for (let z = 0; z < MD; z++) for (let x = 0; x < W; x++) if (z < FRONT || x === 0 || x === W - 1 || z === MD - 1) block[z * W + x] = 1;
  for (const f of features) {
    const spots = f.kind === 'stone' || f.kind === 'puddle' ? [[f.x, f.z, f.r * (f.kind === 'stone' ? 0.95 : 0.9)]] : f.kind === 'log' ? Array.from({ length: 13 }, (_, k) => [f.x + Math.cos(f.turn) * f.r * (k / 6 - 1), f.z + Math.sin(f.turn) * f.r * (k / 6 - 1), 1.35]) : f.kind === 'cactus' ? [[f.x, f.z, f.r * 0.7]] : [];
    for (const [cx, cz, r] of spots) for (let z = Math.max(0, Math.floor(cz - r)); z <= Math.min(MD - 1, cz + r); z++) for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(W - 1, cx + r); x++) if (Math.hypot(x + 0.5 - cx, z + 0.5 - cz) < r) block[z * W + x] = 1;
  }
  const roots = new Uint8Array(W * ND); for (let k = 0; k < roots.length; k++) roots[k] = solid[k] === ROOT ? 1 : 0;
  return { solid, roots, block, features, buried, gate, red, lair, den };
}

/** What falls in each kind of land. */
export function crop(land: Land, r: number): SourceKind {
  if (land.trees === 'oak') return r < 0.34 ? 'mushroom' : r < 0.62 ? 'seeds' : r < 0.86 ? 'berry' : 'blossom';
  if (land.trees === 'dune') return r < 0.5 ? 'seeds' : r < 0.72 ? 'mushroom' : 'blossom';
  return r < 0.34 ? 'blossom' : r < 0.6 ? 'seeds' : r < 0.82 ? 'mushroom' : 'berry';
}
