// Critter Clans: finding a way across the tile grid (A* with 8 directions, no corner cutting).
export interface Rect { x0: number; y0: number; x1: number; y1: number }

let cap = 0;
let g = new Float32Array(0);
let from = new Int32Array(0);
let stamp = new Uint32Array(0);
let closed = new Uint32Array(0);
let gen = 0;
let heap: number[] = [];
let fval = new Float32Array(0);

function ensure(n: number) {
  if (n <= cap) return;
  cap = n;
  g = new Float32Array(n);
  from = new Int32Array(n);
  stamp = new Uint32Array(n);
  closed = new Uint32Array(n);
  fval = new Float32Array(n);
}

function push(i: number) {
  heap.push(i);
  let k = heap.length - 1;
  while (k > 0) {
    const p = (k - 1) >> 1;
    if (fval[heap[p]] <= fval[heap[k]]) break;
    [heap[p], heap[k]] = [heap[k], heap[p]];
    k = p;
  }
}
function pop(): number {
  const top = heap[0];
  const last = heap.pop()!;
  if (heap.length) {
    heap[0] = last;
    let k = 0;
    for (;;) {
      const l = k * 2 + 1, r = l + 1;
      let m = k;
      if (l < heap.length && fval[heap[l]] < fval[heap[m]]) m = l;
      if (r < heap.length && fval[heap[r]] < fval[heap[m]]) m = r;
      if (m === k) break;
      [heap[m], heap[k]] = [heap[k], heap[m]];
      k = m;
    }
  }
  return top;
}

const SQ2 = Math.SQRT2;
const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, SQ2], [1, -1, SQ2], [-1, 1, SQ2], [-1, -1, SQ2]];

/**
 * Tiles from (sx,sy) to any free tile inside `goal`. If the goal can't be reached it returns the way to the closest tile it found.
 * The start tile itself is not included.
 */
export function findPath(free: (x: number, y: number) => boolean, w: number, h: number, sx: number, sy: number, goal: Rect, maxNodes = 4000): { x: number; y: number }[] {
  ensure(w * h);
  gen++;
  heap = [];
  const hfun = (x: number, y: number) => {
    const dx = x < goal.x0 ? goal.x0 - x : x > goal.x1 ? x - goal.x1 : 0;
    const dy = y < goal.y0 ? goal.y0 - y : y > goal.y1 ? y - goal.y1 : 0;
    return Math.max(dx, dy) + (SQ2 - 1) * Math.min(dx, dy);
  };
  const s = sy * w + sx;
  stamp[s] = gen;
  g[s] = 0;
  from[s] = -1;
  fval[s] = hfun(sx, sy);
  push(s);
  let best = s, bestH = fval[s];
  let found = -1;
  let n = 0;
  while (heap.length && n < maxNodes) {
    const i = pop();
    if (closed[i] === gen) continue;
    closed[i] = gen;
    n++;
    const x = i % w, y = (i / w) | 0;
    const hh = hfun(x, y);
    if (hh === 0 && (i === s || free(x, y))) { found = i; break; }
    if (hh < bestH) { bestH = hh; best = i; }
    for (const [dx, dy, c] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      if (!free(nx, ny)) continue;
      if (dx && dy && (!free(x + dx, y) || !free(x, y + dy))) continue;
      const j = ny * w + nx;
      if (closed[j] === gen) continue;
      const ng = g[i] + c;
      if (stamp[j] === gen && ng >= g[j]) continue;
      stamp[j] = gen;
      g[j] = ng;
      from[j] = i;
      fval[j] = ng + hfun(nx, ny) * 1.001;
      push(j);
    }
  }
  let end = found >= 0 ? found : best;
  const out: { x: number; y: number }[] = [];
  while (end !== s && end >= 0) {
    out.push({ x: end % w, y: (end / w) | 0 });
    end = from[end];
  }
  out.reverse();
  return out;
}

/** The free tile nearest to (x,y), searching outward ring by ring. */
export function nearestFree(free: (x: number, y: number) => boolean, w: number, h: number, x: number, y: number, maxR = 12): { x: number; y: number } | null {
  if (x >= 0 && y >= 0 && x < w && y < h && free(x, y)) return { x, y };
  for (let r = 1; r <= maxR; r++) {
    let bestD = Infinity, best: { x: number; y: number } | null = null;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || !free(nx, ny)) continue;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = { x: nx, y: ny }; }
    }
    if (best) return best;
  }
  return null;
}
