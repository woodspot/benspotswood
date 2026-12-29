// The paper map of everything west of the old town: small sheets for the corner of the screen, a wide one round the player, and one of the whole region.
import { PIER, SHORE, type City } from './city';
import { built, wide } from './coast';
import { RIMS } from './outskirts';

const GROUND = ['#263546', '#24432f', '#2c3338', '#5a503a'], LAND = '#1c3326', SEA = '#0d2c44';
/** Draw a piece of the map: its middle and half size in meters, at k pixels to the meter. */
function paint(q: CanvasRenderingContext2D, C: City, x0: number, z0: number, x1: number, z1: number, k: number): void {
  const r = (a: number, b: number, c: number, d: number, s: string) => { q.fillStyle = s; q.fillRect((a - x0) * k, (b - z0) * k, (c - a) * k, (d - b) * k); }, S = 28, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, R = Math.max(x1 - x0, z1 - z0) / 2 + 30;
  r(x0, z0, x1, z1, LAND); for (let x = Math.floor(x0 / S) * S; x < x1; x += S) for (let z = Math.floor(z0 / S) * S; z < z1; z += S) { const old = x > -1036 && z < SHORE; if (!old && wide(x + S / 2, z + S / 2) < -0.4 && !(x > -1140 && z < 650)) r(x, z, x + S + 1, z + S + 1, SEA); }
  if (x1 > -1040) for (const [a, b, c, d, g] of RIMS) r(a, b, c, d, ['#7d8b9a', LAND, '#2c3338', '#5a503a', '#39424c', '#5d6b7a'][g]);
  for (const b of C.yards(cx, cz, R)) r(b.x0, b.z0, b.x1, b.z1, GROUND[b.ground]); for (const b of C.about(cx, cz, R * 1.5)) r(b.x - b.w / 2, b.z - b.d / 2, b.x + b.w / 2, b.z + b.d / 2, b.look === 'house' ? '#46607a' : '#3e5570');
  for (const p of C.props.length ? C.small(cx, cz, R).map((o) => o[1]) : []) if (p.kind === 'pond') { q.fillStyle = '#17486a'; q.beginPath(); q.ellipse((p.x - x0) * k, (p.z - z0) * k, 24 * k, 15 * k, 0, 0, 7); q.fill(); }
  q.lineCap = 'round'; for (const e of C.roadsNear(cx, cz, R)) { const A = C.nodes[e.a], B = C.nodes[e.b]; q.strokeStyle = e.limit > 45 ? '#ffd98a' : e.wide ? '#a9b6c4' : '#7d8b9a'; q.lineWidth = e.half * 2 * k * 0.86; q.beginPath(); q.moveTo((A.x - x0) * k, (A.z - z0) * k); q.lineTo((B.x - x0) * k, (B.z - z0) * k); q.stroke(); }
}
const canvas = (w: number, h: number): HTMLCanvasElement => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
/** Sheets for the little round map, made as they are needed. The oldest go first. */
const TILE = 448, tiles = new Map<string, HTMLCanvasElement>();
export function tilesNear(C: City, x: number, z: number, r: number, k: number, put: (c: HTMLCanvasElement, x: number, z: number, size: number) => void): void {
  let made = 0; for (let i = Math.floor((x - r) / TILE); i <= Math.floor((x + r) / TILE); i++) for (let j = Math.floor((z - r) / TILE); j <= Math.floor((z + r) / TILE); j++) { if (i * TILE > -960) continue; const key = `${i},${j}`; let c = tiles.get(key); if (!c) { if (made++) continue; c = canvas(Math.round(TILE * k), Math.round(TILE * k)); paint(c.getContext('2d')!, C, i * TILE, j * TILE, (i + 1) * TILE, (j + 1) * TILE, k); if (tiles.size > 11) tiles.delete(tiles.keys().next().value!); } else tiles.delete(key); tiles.set(key, c); put(c, i * TILE, j * TILE, TILE); }
}
export interface View { name: 'town' | 'near' | 'all'; x0: number; z0: number; k: number; w: number; h: number }
/** A wide sheet round a spot, with street names. */
export function near(C: City, x: number, z: number, k: number): [View, HTMLCanvasElement] {
  const v: View = { name: 'near', x0: Math.round(x - 1400), z0: Math.round(z - 720), k, w: 2800 * k, h: 1440 * k }, c = canvas(v.w, v.h), q = c.getContext('2d')!, x1 = v.x0 + 2800, z1 = v.z0 + 1440; paint(q, C, v.x0, v.z0, x1, z1, k);
  q.font = '650 21px "Segoe UI", sans-serif'; q.textAlign = 'center'; q.fillStyle = '#eef3f8'; q.strokeStyle = 'rgba(8,14,24,.9)'; q.lineWidth = 6; q.lineJoin = 'round'; for (const e of C.roadsNear(x, z, 1420)) { const A = C.nodes[e.a], B = C.nodes[e.b], X = (A.x + B.x) / 2, Z = (A.z + B.z) / 2; if (X < v.x0 || X > x1 || Z < v.z0 || Z > z1 || A.id < C.born) continue; const n = Math.round((e.x ? X - 56 : Z - 56) / 112), o = Math.round((e.x ? Z : X) / 112); if (((n + o * 2) % 5 + 5) % 5) continue; q.save(); q.translate((X - v.x0) * k, (Z - v.z0) * k); if (!e.x) q.rotate(-Math.PI / 2); q.strokeText(e.name, 0, 8, 140); q.fillText(e.name, 0, 8, 140); q.restore(); } return [v, c];
}
/** The whole region on one sheet, drawn once. */
let region: HTMLCanvasElement | null = null; export const REGION: View = { name: 'all', x0: -12100, z0: -4200, k: 0.27, w: 14150 * 0.27, h: 7300 * 0.27 };
export function whole(C: City): HTMLCanvasElement {
  if (region) return region; const v = REGION, k = v.k; region = canvas(v.w, v.h); const q = region.getContext('2d')!, S = 50, p = q.createImageData(1, 1); void p; q.fillStyle = SEA; q.fillRect(0, 0, v.w, v.h); for (let x = v.x0; x < v.x0 + 14150; x += S) for (let z = v.z0; z < v.z0 + 7300; z += S) { const old = x > -1050 && x < 1912 && z > -460 && z < SHORE, h = old ? 0 : wide(x + S / 2, z + S / 2); if (h < -0.4) continue; const b = old ? 0.5 : built(x + S / 2, z + S / 2); q.fillStyle = b > 0.6 ? '#33475c' : b > 0.39 ? '#2b3c4e' : b > 0.08 || old ? '#26383c' : h > 60 ? '#2a4434' : LAND; q.fillRect(Math.floor((x - v.x0) * k), Math.floor((z - v.z0) * k), Math.ceil(S * k) + 1, Math.ceil(S * k) + 1); }
  q.fillStyle = '#4b4a44'; q.fillRect((PIER.x0 - v.x0) * k, (SHORE - v.z0) * k, 9, (PIER.z1 - SHORE) * k); q.fillStyle = LAND; for (const s of C.squares.values()) for (const b of s.plots) if (b.ground === 1 && b.x1 - b.x0 > 150) { q.fillStyle = '#24532f'; q.fillRect((b.x0 - v.x0) * k, (b.z0 - v.z0) * k, (b.x1 - b.x0) * k, (b.z1 - b.z0) * k); }
  for (const pass of [0, 1, 2]) for (const e of C.edges.values()) { const n = e.limit > 45 ? 2 : e.wide ? 1 : 0; if (n !== pass) continue; const A = C.nodes[e.a], B = C.nodes[e.b]; q.strokeStyle = ['rgba(125,139,154,.45)', '#a9b6c4', '#ffd98a'][n]; q.lineWidth = [1.6, 3.4, 7][n]; q.beginPath(); q.moveTo((A.x - v.x0) * k, (A.z - v.z0) * k); q.lineTo((B.x - v.x0) * k, (B.z - v.z0) * k); q.stroke(); } return region;
}
