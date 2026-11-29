// Home-made maps: the points you click, turned into a playable map, saved in this browser and
// shared as a short code.
import { H, THEMES, W, type MapDef, type Pt, type ThemeId } from './data';
import { distToPath, makePath } from './sim';

export interface Draft {
  id: string;
  name: string;
  theme: ThemeId;
  paths: Pt[][]; // the points you put down (the ends get stretched to the edge)
}

const OUT = 40;
const STORE = 'jellysiege.maps';

/** Where a path should start or finish: straight out to the nearest edge. */
function toEdge([x, y]: Pt): Pt {
  const d = [x, W - x, y, H - y];
  const i = d.indexOf(Math.min(...d));
  return i === 0 ? [-OUT, y] : i === 1 ? [W + OUT, y] : i === 2 ? [x, -OUT] : [x, H + OUT];
}

export function extend(pts: Pt[]): Pt[] {
  if (pts.length < 2) return pts;
  const first = pts[0];
  const last = pts[pts.length - 1];
  const out = [...pts];
  if (first[0] > 0 && first[1] > 0 && first[0] < W && first[1] < H) out.unshift(toEdge(first));
  if (last[0] > 0 && last[1] > 0 && last[0] < W && last[1] < H) out.push(toEdge(last));
  return out;
}

export const snap = (v: number, step = 20) => Math.round(v / step) * step;

export function toMap(d: Draft): MapDef {
  return { id: d.id, name: d.name || 'My map', level: 'Custom', theme: d.theme, paths: d.paths.filter((p) => p.length >= 2).map(extend), custom: true };
}

/** What's wrong with a draft, if anything. */
export function problems(d: Draft): string[] {
  const out: string[] = [];
  const paths = d.paths.filter((p) => p.length >= 2);
  if (!paths.length) out.push('Put down at least two points to make a path.');
  for (const p of paths.map(extend)) {
    const len = makePath(p).len;
    if (len < 900) out.push(`A path is very short (${Math.round(len)}). It'll be hard: try adding more bends.`);
  }
  // Is there anywhere to build?
  if (paths.length) {
    const ps = paths.map((p) => makePath(extend(p)));
    let room = 0;
    for (let x = 30; x < W; x += 40) for (let y = 30; y < H; y += 40) if (ps.every((p) => distToPath(p, x, y) > 45)) room++;
    if (room < 25) out.push('There is hardly any room left for towers.');
  }
  return out;
}

export function loadDrafts(): Draft[] {
  try {
    const list = JSON.parse(localStorage.getItem(STORE) ?? '[]') as Draft[];
    return list.filter((d) => d && Array.isArray(d.paths) && THEMES[d.theme]);
  } catch {
    return [];
  }
}
export function saveDraft(d: Draft): void {
  const list = loadDrafts().filter((x) => x.id !== d.id);
  list.push(d);
  localStorage.setItem(STORE, JSON.stringify(list));
}
export function deleteDraft(id: string): void {
  localStorage.setItem(STORE, JSON.stringify(loadDrafts().filter((x) => x.id !== id)));
}
export const newId = () => `c${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;

// ── Share codes: "JS1." and the map squeezed into base64 ───────

export function encode(d: Draft): string {
  const body = [d.name.replace(/[|;,]/g, ' ').slice(0, 30), d.theme, d.paths.map((p) => p.map(([x, y]) => `${Math.round(x / 10)},${Math.round(y / 10)}`).join(' ')).join(';')].join('|');
  return 'JS1.' + btoa(unescape(encodeURIComponent(body)));
}

export function decode(code: string): Draft | null {
  try {
    const m = code.trim().match(/^JS1\.([A-Za-z0-9+/=]+)$/);
    if (!m) return null;
    const [name, theme, paths] = decodeURIComponent(escape(atob(m[1]))).split('|');
    if (!THEMES[theme as ThemeId]) return null;
    const ps = paths.split(';').map((p) =>
      p.split(' ').filter(Boolean).map((xy) => {
        const [x, y] = xy.split(',').map(Number);
        if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('bad');
        return [Math.max(-4, Math.min(104, x)) * 10, Math.max(-4, Math.min(64, y)) * 10] as Pt;
      }),
    );
    if (!ps.some((p) => p.length >= 2) || ps.length > 3) return null;
    return { id: newId(), name: name || 'Shared map', theme: theme as ThemeId, paths: ps };
  } catch {
    return null;
  }
}
