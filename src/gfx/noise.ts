// Shared by the 3D games: one tiling noise picture, its slopes for lighting, and a small seeded dice.
import * as THREE from 'three';

export function dice(seed: number): () => number { let s = seed >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const S = 256;
function wrap(out: Uint8Array): THREE.DataTexture {
  const t = new THREE.DataTexture(out, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
/** R: soft clouds. G: fine grain. B: round cells (0 at the edges). A: billows, for smoke and cloud. */
export function noiseTexture(): THREE.DataTexture {
  const rnd = dice(9), out = new Uint8Array(S * S * 4), grid = (n: number) => Float32Array.from({ length: n * n }, () => rnd());
  const sm = (t: number) => t * t * (3 - 2 * t);
  const at = (n: number, g: Float32Array, x: number, y: number) => { const fx = x / S * n, fy = y / S * n, ix = Math.floor(fx), iy = Math.floor(fy), u = sm(fx - ix), v = sm(fy - iy), q = (a: number, b: number) => g[((b + n) % n) * n + ((a + n) % n)]; return (q(ix, iy) * (1 - u) + q(ix + 1, iy) * u) * (1 - v) + (q(ix, iy + 1) * (1 - u) + q(ix + 1, iy + 1) * u) * v; };
  const soft = [4, 8, 16, 32].map((n) => ({ n, g: grid(n) })), fine = [32, 64, 128].map((n) => ({ n, g: grid(n) }));
  const cells = (C: number) => { const px = grid(C), py = grid(C); return (x: number, y: number) => { const fx = x / S * C, fy = y / S * C, ix = Math.floor(fx), iy = Math.floor(fy); let a = 9, b = 9; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const k = ((iy + j + C) % C) * C + ((ix + i + C) % C), d = Math.hypot(ix + i + px[k] - fx, iy + j + py[k] - fy); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return [a, b]; }; };
  const c1 = cells(14), w1 = cells(5), w2 = cells(10), w3 = cells(22);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let r = 0, g = 0, w = 0.5; for (const l of soft) { r += at(l.n, l.g, x, y) * w; w *= 0.5; } w = 0.5; for (const l of fine) { g += at(l.n, l.g, x, y) * w; w *= 0.6; }
    const [a, b] = c1(x, y), bil = (1 - w1(x, y)[0]) * 0.55 + (1 - w2(x, y)[0]) * 0.3 + (1 - w3(x, y)[0]) * 0.15, o = (y * S + x) * 4;
    out[o] = r / 0.94 * 255; out[o + 1] = g / 0.98 * 255; out[o + 2] = Math.min(1, (b - a) * 1.6) * 255; out[o + 3] = Math.max(0, Math.min(1, bil * 1.25 - 0.15)) * 255;
  }
  return wrap(out);
}
/** Slopes of the noise, for lighting. RG: soft and cell shapes, BA: grain. */
export function slopeTexture(from: THREE.DataTexture): THREE.DataTexture {
  const src = from.image.data as Uint8Array, out = new Uint8Array(S * S * 4), at = (x: number, y: number, c: number) => src[(((y + S) % S) * S + ((x + S) % S)) * 4 + c] / 255;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const o = (y * S + x) * 4, put = (k: number, c: number, g: number) => { out[o + k] = Math.max(0, Math.min(255, 127.5 + (at(x + 1, y, c) - at(x - 1, y, c)) * g)); out[o + k + 1] = Math.max(0, Math.min(255, 127.5 + (at(x, y + 1, c) - at(x, y - 1, c)) * g)); }; put(0, 0, 900); put(2, 1, 420); }
  return wrap(out);
}
