// Real-world ground heights from the free, open Terrarium elevation tiles (AWS Open Data, built from
// SRTM and other public sources). Used for the free-map terrain and, in every mode, for the physics.
const URL = (z: number, x: number, y: number) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
export const MAX_Z = 14;
const MAX_TILES = 180;

type Tile = Float32Array | null;
const cache = new Map<string, Tile>();
const pending = new Map<string, Promise<Tile>>();

function touch(key: string, t: Tile) {
  cache.delete(key);
  cache.set(key, t);
  if (cache.size > MAX_TILES) cache.delete(cache.keys().next().value!);
}

async function fetchTile(z: number, x: number, y: number): Promise<Tile> {
  try {
    const res = await fetch(URL(z, x, y));
    if (!res.ok) return null;
    const bmp = await createImageBitmap(await res.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const cv = new OffscreenCanvas(256, 256);
    const ctx = cv.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(bmp, 0, 0);
    const px = ctx.getImageData(0, 0, 256, 256).data;
    const h = new Float32Array(256 * 256);
    for (let i = 0; i < h.length; i++) h[i] = px[i * 4] * 256 + px[i * 4 + 1] + px[i * 4 + 2] / 256 - 32768;
    return h;
  } catch {
    return null;
  }
}

function tile(z: number, x: number, y: number): Promise<Tile> {
  const n = 1 << z;
  if (y < 0 || y >= n) return Promise.resolve(null);
  x = ((x % n) + n) % n;
  const key = `${z}/${x}/${y}`;
  if (cache.has(key)) return Promise.resolve(cache.get(key)!);
  let p = pending.get(key);
  if (!p) {
    p = fetchTile(z, x, y).then((t) => { pending.delete(key); touch(key, t); return t; });
    pending.set(key, p);
  }
  return p;
}

/** Pixel position (fractional) of a point in Web Mercator at zoom z. lat, lon in degrees. */
function merc(lat: number, lon: number, z: number) {
  const n = 256 * (1 << z);
  const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return { px: ((lon + 180) / 360) * n, py: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n };
}

/** Raw height (sea floor included) from loaded tiles only; undefined if a tile is not here yet. */
function rawSync(lat: number, lon: number, z: number): number | undefined {
  const { px, py } = merc(lat, lon, z);
  const n = 1 << z;
  const fx = px - 0.5, fy = Math.max(0, Math.min(256 * n - 1.001, py - 0.5));
  const x0 = Math.floor(fx), y0 = Math.floor(fy);
  const tx = fx - x0, ty = fy - y0;
  const at = (X: number, Y: number) => {
    const tX = ((Math.floor(X / 256) % n) + n) % n, tY = Math.floor(Y / 256);
    const t = cache.get(`${z}/${tX}/${tY}`);
    if (!t) return undefined;
    return t[(Y - tY * 256) * 256 + (((X % 256) + 256) % 256)];
  };
  const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
  if (a === undefined || b === undefined || c === undefined || d === undefined) return undefined;
  return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
}

/** Ground as drawn and flown on: the open sea is flat at sea level, everything else as measured. */
export const surface = (raw: number) => (raw < -5 ? 0 : raw);
export const isWater = (raw: number) => raw < -5;

function tilesFor(lat: number, lon: number, z: number) {
  const { px, py } = merc(lat, lon, z);
  const out: [number, number][] = [];
  for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
    const k: [number, number] = [Math.floor((px + dx) / 256), Math.floor((py + dy) / 256)];
    if (!out.some((o) => o[0] === k[0] && o[1] === k[1])) out.push(k);
  }
  return out;
}

/** Height at a point, waiting for the tiles it needs. Returns the raw height (negative at sea). */
export async function rawAt(lat: number, lon: number, z = MAX_Z): Promise<number> {
  await Promise.all(tilesFor(lat, lon, z).map(([x, y]) => tile(z, x, y)));
  return rawSync(lat, lon, z) ?? 0;
}

/** Best height from tiles already loaded (most detailed first); starts loading the detailed tiles. */
export function rawNow(lat: number, lon: number): number | undefined {
  for (let z = MAX_Z; z >= 6; z -= 2) {
    const h = rawSync(lat, lon, z);
    if (h !== undefined) {
      if (z < MAX_Z) for (const [x, y] of tilesFor(lat, lon, MAX_Z)) void tile(MAX_Z, x, y);
      return h;
    }
    if (z === MAX_Z || z === MAX_Z - 4) for (const [x, y] of tilesFor(lat, lon, z)) void tile(z, x, y);
  }
  return undefined;
}

/**
 * A heightmap for one tile of Cesium's geographic tiling scheme: a size × size grid from the
 * north-west corner, edges included. Rectangle in degrees.
 */
export async function heightGrid(west: number, south: number, east: number, north: number, size: number, level: number): Promise<Float32Array> {
  const z = Math.max(0, Math.min(MAX_Z, level - 1));
  const a = merc(north, west, z), b = merc(south, east, z);
  const need: Promise<Tile>[] = [];
  for (let x = Math.floor(a.px / 256); x <= Math.floor(b.px / 256); x++)
    for (let y = Math.floor(a.py / 256); y <= Math.min((1 << z) - 1, Math.floor(b.py / 256)); y++) need.push(tile(z, x, y));
  // Grid samples on the tile edge may need a neighbour tile for interpolation.
  for (const [lat, lon] of [[north, west], [north, east], [south, west], [south, east]])
    for (const [x, y] of tilesFor(lat, lon, z)) need.push(tile(z, x, y));
  await Promise.all(need);
  const out = new Float32Array(size * size);
  for (let j = 0; j < size; j++) {
    const lat = north + ((south - north) * j) / (size - 1);
    for (let i = 0; i < size; i++) {
      const lon = west + ((east - west) * i) / (size - 1);
      out[j * size + i] = surface(rawSync(lat, lon, z) ?? 0);
    }
  }
  return out;
}
