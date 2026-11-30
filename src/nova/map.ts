// Nova Frontier: map making. Grass is open space, trees are ore asteroids, bushes are crystal clusters, water is an ion storm and rock is solid asteroid. Every map comes from a seed, so the same seed gives the same map.
import { mulberry32 } from './data';

export const GRASS = 0, WATER = 1, ROCK = 2, TREE = 3, BUSH = 4;
export const TREE_WOOD = 80;
export const BUSH_FOOD = 600;

export type MapStyle = 'meadow' | 'rivers' | 'pass' | 'islands';

export interface Pt { x: number; y: number }

export interface GameMap {
  w: number;
  h: number;
  t: Uint8Array;
  amt: Uint16Array;
  /** Top-left tile of each clan's starting hall (3x3). */
  starts: Pt[];
  /** Open spots away from the starts, for wild camps and rich berry patches. */
  spots: Pt[];
  seed: number;
  style: MapStyle;
}

export interface MapOpts {
  w: number;
  h: number;
  seed: number;
  style: MapStyle;
  /** How many clans start on the map (corners are used in this order). */
  clans: number;
  /** Optional fixed hall spots instead of the corners. */
  at?: Pt[];
  spots?: number;
}

export const walkableTile = (v: number) => v === GRASS;

function noise(w: number, h: number, cell: number, rng: () => number): (x: number, y: number) => number {
  const gw = Math.ceil(w / cell) + 2, gh = Math.ceil(h / cell) + 2;
  const g = new Float32Array(gw * gh);
  for (let i = 0; i < g.length; i++) g[i] = rng();
  return (x, y) => {
    const fx = x / cell, fy = y / cell;
    const ix = Math.floor(fx), iy = Math.floor(fy);
    const tx = fx - ix, ty = fy - iy;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const a = g[iy * gw + ix], b = g[iy * gw + ix + 1], c = g[(iy + 1) * gw + ix], d = g[(iy + 1) * gw + ix + 1];
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}

export function cornerStarts(w: number, h: number): Pt[] {
  const m = 6;
  return [
    { x: m, y: h - m - 3 },
    { x: w - m - 3, y: m },
    { x: w - m - 3, y: h - m - 3 },
    { x: m, y: m },
  ];
}

export function genMap(o: MapOpts): GameMap {
  const { w, h, style } = o;
  const rng = mulberry32(o.seed * 7919 + 17);
  const t = new Uint8Array(w * h);
  const amt = new Uint16Array(w * h);
  const set = (x: number, y: number, v: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    t[y * w + x] = v;
  };
  const get = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? ROCK : t[y * w + x]);

  const forest = noise(w, h, 7, rng);
  const forest2 = noise(w, h, 3, rng);
  const lake = noise(w, h, 11, rng);
  const rock = noise(w, h, 6, rng);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const f = forest(x, y) * 0.75 + forest2(x, y) * 0.25;
      let v = GRASS;
      if (f > 0.64) v = TREE;
      if (style === 'meadow' && lake(x, y) > 0.8) v = WATER;
      if (style === 'islands' && lake(x, y) > 0.66) v = WATER;
      if (rock(x, y) > 0.86) v = ROCK;
      t[y * w + x] = v;
    }
  }

  if (style === 'rivers') {
    // A winding river from top to bottom with three fords.
    const fords = [0.2, 0.5, 0.8].map((f) => Math.floor(h * f));
    const phase = rng() * 6;
    for (let y = 0; y < h; y++) {
      const cx = Math.floor(w / 2 + Math.sin(y / 7 + phase) * 4 + Math.sin(y / 3.1) * 1.2);
      const ford = fords.some((f) => Math.abs(y - f) <= 1);
      for (let x = cx - 2; x <= cx + 2; x++) set(x, y, ford ? GRASS : WATER);
    }
  }
  if (style === 'pass') {
    // Rocky ridges across the map with gaps to squeeze through.
    for (const k of [0.35, 0.65]) {
      const gaps = [0.2 + rng() * 0.1, 0.5 + (rng() - 0.5) * 0.1, 0.8 - rng() * 0.1];
      for (let x = 0; x < w; x++) {
        const fy = Math.floor(h * k + (x - w / 2) * (k < 0.5 ? 0.45 : -0.45) * (h / w) + Math.sin(x / 5) * 1.5);
        const gap = gaps.some((g) => Math.abs(x - Math.floor(w * g)) <= 2);
        if (gap) continue;
        for (let y = fy - 1; y <= fy + 1; y++) set(x, y, ROCK);
      }
    }
  }

  const all = o.at ?? cornerStarts(w, h);
  const starts = all.slice(0, o.clans);
  const center = { x: w / 2, y: h / 2 };
  for (const s of starts) {
    const cx = s.x + 1.5, cy = s.y + 1.5;
    // Clear a meadow round the hall.
    for (let y = Math.floor(cy - 9); y <= cy + 9; y++) {
      for (let x = Math.floor(cx - 9); x <= cx + 9; x++) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        if (d < 7.5) set(x, y, GRASS);
        else if (d < 9.5 && get(x, y) === WATER) set(x, y, GRASS);
      }
    }
    // A wood on the side away from the middle of the map.
    const away = Math.atan2(cy - center.y, cx - center.x);
    for (let y = Math.floor(cy - 12); y <= cy + 12; y++) {
      for (let x = Math.floor(cx - 12); x <= cx + 12; x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
        const d = Math.hypot(dx, dy);
        let da = Math.abs(Math.atan2(dy, dx) - away);
        if (da > Math.PI) da = Math.PI * 2 - da;
        if (d >= 7.5 && d < 11.5 && da < 1.5 && rng() < 0.85) set(x, y, TREE);
      }
    }
    // Three crystal fields close by: two to the sides and one behind.
    for (const turn of [-1, 1, 0]) {
      const a = (turn === 0 ? away : away + Math.PI + turn * 0.95) + (rng() - 0.5) * 0.3;
      const bx = Math.round(cx + Math.cos(a) * 5.4), by = Math.round(cy + Math.sin(a) * 5.4);
      for (const [ox, oy] of [[0, 0], [1, 0], [0, 1], [1, 1], [-1, 0], [0, -1]]) set(bx + ox, by + oy, BUSH);
    }
  }

  // Wild spots: open ground, well away from every start.
  const spots: Pt[] = [];
  const want = o.spots ?? 4;
  for (let tries = 0; tries < 600 && spots.length < want; tries++) {
    const x = 4 + Math.floor(rng() * (w - 8)), y = 4 + Math.floor(rng() * (h - 8));
    if (starts.some((s) => Math.hypot(s.x - x, s.y - y) < 17)) continue;
    if (spots.some((s) => Math.hypot(s.x - x, s.y - y) < 14)) continue;
    spots.push({ x, y });
  }
  for (const s of spots) {
    for (let y = s.y - 3; y <= s.y + 3; y++) for (let x = s.x - 3; x <= s.x + 3; x++) if (Math.hypot(x - s.x, y - s.y) < 3.5) set(x, y, GRASS);
    // A rich berry patch next to every wild spot.
    for (const [ox, oy] of [[3, -1], [3, 0], [4, 0], [3, 1], [4, 1]]) set(s.x + ox, s.y + oy, BUSH);
  }

  // Unguarded crystal fields out in open space, worth claiming with a Refinery.
  const fields: Pt[] = [];
  const wantFields = Math.max(2, Math.round((w * h) / 900));
  for (let tries = 0; tries < 800 && fields.length < wantFields; tries++) {
    const x = 4 + Math.floor(rng() * (w - 8)), y = 4 + Math.floor(rng() * (h - 8));
    if (starts.some((s0) => Math.hypot(s0.x + 1 - x, s0.y + 1 - y) < 13)) continue;
    if (spots.some((p) => Math.hypot(p.x - x, p.y - y) < 8)) continue;
    if (fields.some((p) => Math.hypot(p.x - x, p.y - y) < 10)) continue;
    fields.push({ x, y });
  }
  for (const f of fields) {
    for (let y = f.y - 3; y <= f.y + 3; y++) for (let x = f.x - 3; x <= f.x + 3; x++) if (Math.hypot(x - f.x, y - f.y) < 3.2) set(x, y, GRASS);
    for (const [ox, oy] of [[0, 0], [1, 0], [0, 1], [1, 1], [-1, 0], [0, -1], [-1, 1]]) set(f.x + ox, f.y + oy, BUSH);
    set(f.x - 2, f.y - 2, GRASS);
  }

  // Map edges are rock-free but nothing should be cut off: carve a way from the first start to every other start and spot.
  const carve = (a: Pt, b: Pt) => {
    let x = a.x, y = a.y;
    for (let i = 0; i < w + h; i++) {
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const v = get(x + ox, y + oy);
        if (v === WATER || v === ROCK) set(x + ox, y + oy, GRASS);
      }
      if (x === b.x && y === b.y) break;
      if (Math.abs(b.x - x) > Math.abs(b.y - y)) x += Math.sign(b.x - x);
      else y += Math.sign(b.y - y);
    }
  };
  const reach = (from: Pt): Uint8Array => {
    const seen = new Uint8Array(w * h);
    const q = [from.y * w + from.x];
    seen[q[0]] = 1;
    while (q.length) {
      const i = q.pop()!;
      const x = i % w, y = (i / w) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (seen[j] || !walkableTile(t[j])) continue;
        seen[j] = 1;
        q.push(j);
      }
    }
    return seen;
  };
  const hub = starts[0] ? { x: starts[0].x + 1, y: starts[0].y + 4 } : { x: Math.floor(w / 2), y: Math.floor(h / 2) };
  set(hub.x, hub.y, GRASS);
  const targets = [...starts.slice(1).map((s) => ({ x: s.x + 1, y: s.y + 4 })), ...spots, ...fields.map((f) => ({ x: f.x - 2, y: f.y - 2 }))];
  for (let pass = 0; pass < 3; pass++) {
    const r = reach(hub);
    for (const p of targets) if (!r[p.y * w + p.x]) carve(hub, p);
  }
  // Also open any big pocket of grass that has no way in.
  {
    const r = reach(hub);
    for (let y = 2; y < h - 2; y += 6) for (let x = 2; x < w - 2; x += 6) {
      if (walkableTile(t[y * w + x]) && !r[y * w + x]) {
        const pocket = reach({ x, y });
        let n = 0;
        for (let i = 0; i < pocket.length; i++) n += pocket[i];
        if (n > 20) carve({ x, y }, hub);
      }
    }
  }

  for (let i = 0; i < w * h; i++) {
    if (t[i] === TREE) amt[i] = TREE_WOOD;
    else if (t[i] === BUSH) amt[i] = BUSH_FOOD;
  }
  return { w, h, t, amt, starts, spots, seed: o.seed, style };
}

/** A steady random number for each tile, for decoration. */
export function mulberryHash(seed: number): (x: number, y: number) => number {
  return (x, y) => {
    let h = Math.imul(x * 374761393 + y * 668265263 + seed * 2246822519, 1) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
}
