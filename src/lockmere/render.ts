// Draws the prison as a small tabletop model seen from a corner: low walls, tiny furniture and peg people.
// The buildings are painted once onto a big canvas; people, light and trouble go on top each frame.
import { LEVELS, MID, N, ROOMS, S, STAFF, TICKS, type RoomId } from './data';
import { weather, type Inmate, type Person, type Prison, type Room, type Worker } from './sim';
const A = 24, B = 12, K = Math.min(screen.width, screen.height) < 700 ? 1.5 : 2, TOP = 60, WIDE = S * A * 2, TALL = S * B * 2 + TOP + 50;
const SHORE = 4; // rows of lake along the far edge
const px = (x: number, y: number) => (x - y) * A + S * A, py = (x: number, y: number) => (x + y) * B + TOP;
const rnd = (a: number, b: number) => ((Math.imul(a * 73 + b * 1931 + 5, 2654435761) >>> 0) % 1000) / 1000;
const SKIN = ['#f0cfae', '#d9a97e', '#b47f56', '#8a5a3b', '#5f3e2b'];
function shade(hex: string, f: number): string { const n = parseInt(hex.slice(1), 16), q = (v: number) => Math.max(0, Math.min(255, Math.round(v * f))); return `rgb(${q(n >> 16)},${q((n >> 8) & 255)},${q(n & 255)})`; }
export type View = '' | 'anger' | 'goods' | 'cover';
/** Ground colors by place, then season: inside the fence, outside it. */
const TURF: [string, string][][] = [
  [['#93a878', '#7a9068'], ['#9fac72', '#879560'], ['#a69f6c', '#8f8a5c'], ['#e3e9ec', '#d3dce1']],
  [['#94a07a', '#87806f'], ['#a0a276', '#8d7a86'], ['#a89a70', '#8f7078'], ['#e2e7ea', '#d2d8de']],
  [['#c2a67a', '#c08d64'], ['#c9a878', '#c58a5e'], ['#c0a074', '#b98260'], ['#dcd5cb', '#d2c1b2']],
];
export interface Ghost { x: number; y: number; w: number; h: number; ok: boolean }

export class Model {
  cam = { x: px(MID, MID + 3), y: py(MID, MID + 3), z: 1.1 };
  private lamps: [number, number][] = [];
  private sheet = document.createElement('canvas'); private s: CanvasRenderingContext2D; private g: CanvasRenderingContext2D;
  constructor(public canvas: HTMLCanvasElement) { this.sheet.width = WIDE * K; this.sheet.height = TALL * K; this.s = this.sheet.getContext('2d')!; this.g = canvas.getContext('2d')!; }
  toTile(cx: number, cy: number): [number, number] {
    const r = this.canvas.getBoundingClientRect(), X = (cx - r.left - r.width / 2) / this.cam.z + this.cam.x - S * A, Y = (cy - r.top - r.height / 2) / this.cam.z + this.cam.y - TOP;
    return [Math.floor((X / A + Y / B) / 2), Math.floor((Y / B - X / A) / 2)];
  }
  toScreen(x: number, y: number): [number, number] { const r = this.canvas.getBoundingClientRect(); return [(px(x + 0.5, y + 0.5) - this.cam.x) * this.cam.z + r.width / 2, (py(x + 0.5, y + 0.5) - this.cam.y) * this.cam.z + r.height / 2]; }
  spot(x: number, y: number): [number, number] { return [px(x + 0.5, y + 0.5), py(x + 0.5, y + 0.5) - 8]; }
  look(x: number, y: number): void { this.cam.x = px(x, y); this.cam.y = py(x, y); }
  limit(): void { const c = this.cam; c.z = Math.max(0.35, Math.min(4, c.z)); c.x = Math.max(200, Math.min(WIDE - 200, c.x)); c.y = Math.max(100, Math.min(TALL - 100, c.y)); }

  private quad(g: CanvasRenderingContext2D, p: number[], col: string): void { g.fillStyle = col; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill(); }
  private flat(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, col: string): void { this.quad(g, [px(x, y), py(x, y), px(x + w, y), py(x + w, y), px(x + w, y + h), py(x + w, y + h), px(x, y + h), py(x, y + h)], col); }
  /** A block standing on the floor: lit on top, darker on its two near sides. */
  private box(x: number, y: number, w: number, h: number, up: number, col: string, z = 0): void {
    const g = this.s, X = x + w, Y = y + h, t = up + z;
    this.quad(g, [px(x, Y), py(x, Y) - z, px(X, Y), py(X, Y) - z, px(X, Y), py(X, Y) - t, px(x, Y), py(x, Y) - t], shade(col, 0.8));
    this.quad(g, [px(X, y), py(X, y) - z, px(X, Y), py(X, Y) - z, px(X, Y), py(X, Y) - t, px(X, y), py(X, y) - t], shade(col, 0.62));
    this.quad(g, [px(x, y), py(x, y) - t, px(X, y), py(X, y) - t, px(X, Y), py(X, Y) - t, px(x, Y), py(x, Y) - t], col);
  }
  private furnish(t: RoomId, x: number, y: number, a: number, b: number, r: Room): void {
    const q = (dx: number, dy: number, w: number, h: number, up: number, col: string, z = 0) => { if (!z && up > 2) this.flat(this.s, x + dx + 0.05, y + dy + 0.04, w + Math.min(0.22, up * 0.018), h + 0.05, 'rgba(25,25,40,.2)'); this.box(x + dx, y + dy, w, h, up, col, z); };
    switch (t) {
      case 'cells': if (b % 2 === 0) { q(0.12, 0.14, 0.76, 0.46, 4, '#59636f'); q(0.14, 0.16, 0.72, 0.42, 2, '#e9e3d4', 4); q(0.36, 0.15, 0.5, 0.44, 1, ['#5f7f93', '#7d6f8c', '#6f8a78'][Math.floor(rnd(x, y) * 3)], 6); q(0.16, 0.2, 0.16, 0.34, 1.5, '#fbf8ef', 6); } else if (a % 3 === 0) q(0.2, 0.55, 0.3, 0.3, 5, '#c9cdd0'); break;
      case 'quiet': if (a % 2 === 0 && b % 2 === 0) q(0.15, 0.2, 0.7, 0.4, 4, '#59636f'); break;
      case 'reception': if (b === 1 && a < r.w - 1) q(0, 0.3, 1, 0.4, 9, '#8d6b4c'); else if (b === 0 && a % 2) q(0.2, 0.2, 0.5, 0.4, 13, '#77808a'); break;
      case 'kitchen': if (b === 0) { q(0, 0.12, 1, 0.55, 9, '#b9c0c2'); if (a % 2) { q(0.3, 0.25, 0.35, 0.3, 4, '#454b50', 9); } } else if (b % 2 === 0) q(0.1, 0.3, 0.8, 0.4, 8, '#caa476'); break;
      case 'canteen': if (b % 2 === 1 && a % 3 !== 2) { q(0, 0.35, 1, 0.3, 7, '#a9764a'); if (rnd(x, y) < 0.6) q(0.35, 0.42, 0.25, 0.16, 1, '#f2ede0', 7); } else if (b % 2 === 0 && a % 3 !== 2) q(0.1, 0.6, 0.8, 0.15, 4, '#85603f'); break;
      case 'showers': if (b === 0) { q(0.42, 0.1, 0.12, 0.12, 15, '#dfe7ea'); this.flat(this.s, x + 0.3, y + 0.35, 0.4, 0.4, '#83aab1'); } break;
      case 'yard': if (r.w > 5 && r.h > 5 && (a === 2 || a === r.w - 3) && b === (r.h >> 1)) { q(0.4, 0.4, 0.12, 0.12, 20, '#6b5a48'); q(0.2, 0.4, 0.5, 0.1, 7, '#efe9db', 15); } else if ((a + b) % 5 === 0 && (a === 0 || b === 0)) q(0.1, 0.3, 0.75, 0.3, 4, '#85603f'); break;
      case 'workshop': if (b % 2 === 0) { q(0.05, 0.2, 0.85, 0.5, 8, '#8a6a48'); q(0.25, 0.3, 0.3, 0.25, 5, a % 2 ? '#4f7a72' : '#a5543c', 8); } break;
      case 'classroom': if (b === 0 && a > 0 && a < r.w - 1) q(0, 0.12, 1, 0.08, 15, '#3f5a4c'); else if (b > 0) { q(0.2, 0.3, 0.55, 0.35, 6, '#c08f57'); if (rnd(x, y) < 0.5) q(0.35, 0.38, 0.2, 0.18, 1, '#f5f0e2', 6); } break;
      case 'counsel': if ((a + b) % 2 === 0) { q(0.25, 0.25, 0.5, 0.5, 5, '#8c6690'); q(0.25, 0.25, 0.5, 0.12, 5, '#7a5780', 5); } break;
      case 'library': if (b === 0 || b % 3 === 0) for (let k = 0; k < 4; k++) q(k * 0.25, 0.2, 0.24, 0.3, 14, ['#8c4a3a', '#46688a', '#7a7a42', '#6e4c70'][(k + a + b) % 4]); else if (a % 2) q(0.25, 0.3, 0.5, 0.4, 5, '#a9764a'); break;
      case 'clinic': if (b % 2 === 0) { q(0.12, 0.15, 0.75, 0.45, 6, '#f4f6f3'); q(0.12, 0.15, 0.2, 0.45, 2, '#9cc4bd', 6); } break;
      case 'visiting': if (a % 2 === 0 && b % 2 === 0) { q(0.25, 0.25, 0.5, 0.5, 7, '#a65f56'); } else if (a % 2 === 0) q(0.35, 0.15, 0.3, 0.3, 4, '#d9b8a4'); break;
      case 'staff': if (a === 0) q(0.15, 0.1, 0.45, 0.8, 5, '#54688a'); else if (b === 0) q(0.1, 0.15, 0.8, 0.4, 9, '#c4b494'); break;
      case 'chapel': if (b === 0) { if (a === (r.w >> 1)) { q(0.2, 0.2, 0.6, 0.35, 9, '#8d6b4c'); q(0.45, 0.32, 0.1, 0.1, 8, '#f4dfa0', 9); } } else if (a !== r.w >> 1 || r.w < 4) q(0.08, 0.35, 0.84, 0.28, 5, '#85603f'); break;
      case 'gym': if ((a + b) % 3 === 0) { q(0.15, 0.3, 0.7, 0.35, 4, '#3f4852'); q(0.05, 0.42, 0.9, 0.06, 2, '#d5dade', 9); q(0.03, 0.36, 0.08, 0.2, 5, '#20262c', 7); q(0.89, 0.36, 0.08, 0.2, 5, '#20262c', 7); } else if ((a + b) % 3 === 1 && b > 0) q(0.2, 0.2, 0.6, 0.6, 1.5, ['#a5543c', '#4f7a72'][a % 2]); break;
      case 'laundry': if (b === 0) { q(0.1, 0.12, 0.8, 0.55, 12, '#e6eaec'); q(0.35, 0.64, 0.3, 0.05, 6, '#5b8a9c', 3); } else if ((a + b) % 2) q(0.25, 0.25, 0.5, 0.45, 6, '#f1ece0'); break;
      case 'farm': for (const k of [0.12, 0.45, 0.78]) { this.flat(this.s, x + 0.05, y + k, 0.9, 0.16, '#5d4730'); if (this.season !== 3) for (const e of [0.12, 0.4, 0.68]) q(e, k + 0.02, 0.14, 0.12, this.season === 0 ? 3 : 6, this.season === 2 ? ['#c98a3a', '#b5573a'][(a + b) % 2] : ['#6f9a4a', '#86ab52'][(a + b) % 2]); } break;
      case 'kennel': if (b % 2 === 0) { q(0.15, 0.2, 0.7, 0.55, 8, '#a9764a'); q(0.1, 0.15, 0.8, 0.65, 3, '#8d4f44', 8); q(0.38, 0.72, 0.24, 0.04, 6, '#2a211d'); } break;
      case 'armory': if (b === 0) { q(0.1, 0.12, 0.8, 0.3, 14, '#4d565f'); q(0.2, 0.42, 0.22, 0.05, 9, '#8fb4c0', 3); q(0.55, 0.42, 0.22, 0.05, 9, '#8fb4c0', 3); } else if (a % 2 === 0) q(0.25, 0.3, 0.5, 0.4, 5, '#59636f'); break;
      case 'tower': if (a === 0 && b === 0) { this.box(x + 0.35, y + 0.35, 1.3, 1.3, 40, '#7c8691'); this.box(x + 0.15, y + 0.15, 1.7, 1.7, 5, '#59636f', 40); this.box(x + 0.35, y + 0.35, 1.3, 1.3, 10, '#d8c98a', 45); this.box(x + 0.1, y + 0.1, 1.8, 1.8, 4, '#8d4f44', 55); } break;
    }
  }
  /** Boards, tiles, turf or plain concrete, by kind of room. */
  private floor(t: RoomId, x: number, y: number, col: string): void {
    const s = this.s, v = rnd(x, y), L = (x1: number, y1: number, x2: number, y2: number, c: string, w = 0.6) => { s.strokeStyle = c; s.lineWidth = w; s.beginPath(); s.moveTo(px(x + x1, y + y1), py(x + x1, y + y1)); s.lineTo(px(x + x2, y + y2), py(x + x2, y + y2)); s.stroke(); };
    if (t === 'farm') { this.flat(s, x, y, 1.02, 1.02, this.season === 3 ? '#cfd0cc' : shade(col, 0.95 + v * 0.1)); return; }
    if (t === 'yard') { const turf = TURF[this.place][this.season][0]; this.flat(s, x, y, 1.02, 1.02, shade(this.season === 0 && !this.place ? col : turf, 0.94 + v * 0.06)); if (this.season === 3 || this.place === 2) return; for (let k = 0; k < 5; k++) { const a = rnd(x + k, y * 3), b = rnd(y + k * 7, x), X = px(x + a, y + b), Y = py(x + a, y + b); s.strokeStyle = k % 2 ? 'rgba(70,95,50,.45)' : 'rgba(190,205,130,.45)'; s.lineWidth = 0.7; s.beginPath(); s.moveTo(X, Y); s.lineTo(X + 0.8, Y - 2.4); s.stroke(); } return; }
    this.flat(s, x, y, 1.02, 1.02, shade(col, 0.98 + v * 0.05));
    if (['canteen', 'classroom', 'library', 'workshop', 'visiting', 'counsel', 'chapel'].includes(t)) { for (const k of [0, 0.25, 0.5, 0.75]) { L(0, k, 1, k, 'rgba(60,35,15,.2)'); const e = rnd(x * 5 + k * 40, y); L(e, k, e, k + 0.25, 'rgba(60,35,15,.22)'); } }
    else if (['showers', 'kitchen', 'clinic', 'laundry'].includes(t)) for (const k of [0, 0.5]) { L(0, k, 1, k, 'rgba(255,255,255,.4)'); L(k, 0, k, 1, 'rgba(255,255,255,.4)'); if (v > 0.5) this.flat(s, x + k, y + (0.5 - k), 0.5, 0.5, 'rgba(40,80,90,.06)'); }
    else { L(0, 0, 1, 0, 'rgba(40,40,50,.14)'); L(0, 0, 0, 1, 'rgba(40,40,50,.14)'); s.fillStyle = 'rgba(40,40,50,.12)'; for (let k = 0; k < 3; k++) s.fillRect(px(x + rnd(x, y + k * 9), y + rnd(y, x + k * 5)), py(x + rnd(x, y + k * 9), y + rnd(y, x + k * 5)), 1.2, 0.8); }
  }
  /** Half-size copy for zoomed-out views: shrinking the full picture every frame is slow. */
  private half = document.createElement('canvas');
  private land = document.createElement('canvas'); private landFor = '';
  private ground(p: Prison): void {
    const s = this.s; this.box(0, 0, S, S, 0.01, '#7a9068');
    // The model stands on a thick slab: turf over soil over a wooden base.
    for (const [z, h, l, d] of [[0, 9, '#8a6d4d', '#6d553d'], [9, 14, '#6e5a49', '#574638'], [23, 7, '#a77c50', '#85613d']] as [number, number, string, string][]) { this.quad(s, [px(0, S), py(0, S) + z, px(S, S), py(S, S) + z, px(S, S), py(S, S) + z + h, px(0, S), py(0, S) + z + h], l); this.quad(s, [px(S, 0), py(S, 0) + z, px(S, S), py(S, S) + z, px(S, S), py(S, S) + z + h, px(S, 0), py(S, 0) + z + h], d); }
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const inn = p.inside(x, y), patch = Math.sin(x * 0.37 + y * 0.21) * 0.035 + Math.sin(x * 0.13 - y * 0.41) * 0.035;
      this.flat(s, x, y, 1.03, 1.03, shade(TURF[this.place][this.season][inn ? 0 : 1], 1 + patch + rnd(x, y) * 0.035));
      if (this.place === 2 || this.season === 3) { if (rnd(x + 9, y) < 0.3) { s.fillStyle = this.season === 3 ? 'rgba(150,170,185,.35)' : 'rgba(120,70,40,.3)'; s.beginPath(); s.ellipse(px(x + 0.5, y + 0.5), py(x + 0.5, y + 0.5), 3 + rnd(y, x) * 5, 1.4, 0, 0, 7); s.fill(); } continue; }
      for (let k = 0; k < (inn ? 3 : 6); k++) { const a = x + rnd(x * 3 + k, y), b = y + rnd(y * 5 + k, x), X = px(a, b), Y = py(a, b); if (k === 5 && rnd(x, y * 7) < 0.12) { s.fillStyle = ['#e9dfa6', '#d7a6b4', '#f1efe6'][x % 3]; s.fillRect(X, Y - 1.5, 1.7, 1.7); } else { s.strokeStyle = k % 2 ? 'rgba(52,76,48,.4)' : 'rgba(182,198,132,.4)'; s.lineWidth = 0.7; s.beginPath(); s.moveTo(X, Y); s.lineTo(X + 0.9, Y - 2.6); s.stroke(); } }
    }
    // The lake, as smooth bands from beach to deep water.
    if (!this.place) {
    const shore = (x: number) => SHORE + Math.sin(x * 0.55) * 0.5 + Math.sin(x * 0.21) * 0.5;
    for (const [off, col] of [[0.75, '#b9b58c'], [0.55, '#cbbd96'], [-0.35, '#a9b7a4'], [-0.6, '#6c9da3'], [-1.5, '#4d8191'], [-2.7, '#3f6f80']] as [number, string][]) {
      s.fillStyle = col; s.beginPath(); s.moveTo(px(0, 0), py(0, 0)); for (let x = 0; x <= S; x += 0.25) { const y = Math.max(0, shore(x) + off + Math.sin(x * 1.7 + off * 3) * 0.12); s.lineTo(px(x, y), py(x, y)); } s.lineTo(px(S, 0), py(S, 0)); s.closePath(); s.fill();
    }
    for (let k = 0; k < 170; k++) { const x = rnd(k, 21) * S, y = shore(x) + rnd(k, 33) * 0.8 - 0.2; s.fillStyle = k % 3 ? '#a99d80' : '#8f8c80'; s.beginPath(); s.ellipse(px(x, y), py(x, y), 1.6, 1, 0, 0, 7); s.fill(); }
    }
    // The road in, with worn edges.
    for (let y = MID + p.half; y < S; y++) { this.flat(s, MID - 0.6, y, 2.2, 1.02, '#a39a86'); this.flat(s, MID - 0.4, y, 1.8, 1.02, '#77757a'); if (y % 2) this.flat(s, MID + 0.45, y + 0.2, 0.1, 0.6, '#e6dfca'); }
  }
  /** A pine built from three lit cones, or a round broadleaf. */
  private tree(x: number, y: number): void {
    const s = this.s, X = px(x + 0.5, y + 0.5), Y = py(x + 0.5, y + 0.5), v = rnd(y, x), u = 26 + rnd(x + 3, y) * 18, g = s.createRadialGradient(X + 7, Y + 3, 1, X + 7, Y + 3, 17);
    g.addColorStop(0, 'rgba(20,32,30,.36)'); g.addColorStop(1, 'rgba(20,32,30,0)'); s.fillStyle = g; s.beginPath(); s.ellipse(X + 7, Y + 3, 17, 7, 0.15, 0, 7); s.fill();
    if (this.place === 2) { // canyon: warm boulders and cactus
      if (v < 0.55) { const h = 5 + v * 16, c = ['#b5714c', '#a8643f', '#c0825a'][Math.floor(rnd(x, y + 5) * 3)]; this.quad(s, [X - 9, Y + 1, X - 6, Y - h, X + 1, Y - h - 3, X + 1, Y + 4], shade(c, 1.12)); this.quad(s, [X + 1, Y + 4, X + 1, Y - h - 3, X + 7, Y - h + 1, X + 10, Y], shade(c, 0.76)); }
      else { s.strokeStyle = '#5f8156'; s.lineCap = 'round'; s.lineWidth = 4.4; s.beginPath(); s.moveTo(X, Y); s.lineTo(X, Y - u * 0.62); s.stroke(); s.lineWidth = 3; s.beginPath(); s.moveTo(X, Y - u * 0.25); s.lineTo(X + 5, Y - u * 0.28); s.lineTo(X + 5, Y - u * 0.46); s.moveTo(X, Y - u * 0.33); s.lineTo(X - 5, Y - u * 0.35); s.lineTo(X - 5, Y - u * 0.52); s.stroke(); s.lineCap = 'butt'; }
      return;
    }
    if (this.place === 1 && v < 0.72) { // moor: heather, and a rock here and there
      for (let k = 0; k < 9; k++) { const a = rnd(x + k, y) * 20 - 10, b = rnd(y, x + k) * 9 - 5; s.fillStyle = this.season === 3 ? ['#dfe6ea', '#c3ccd2'][k % 2] : [['#7c8a5c', '#8b7a8c', '#6f7f56'], ['#a9739f', '#93608c', '#7f8a5c'], ['#8a6a5c', '#7b5f62', '#94855a']][Math.min(2, this.season)][k % 3]; s.beginPath(); s.ellipse(X + a, Y + b, 3.6, 2.6, 0, 0, 7); s.fill(); }
      if (v < 0.2) { this.quad(s, [X - 8, Y + 2, X - 5, Y - 8, X + 1, Y - 10, X + 1, Y + 5], '#a4a6a3'); this.quad(s, [X + 1, Y + 5, X + 1, Y - 10, X + 7, Y - 6, X + 9, Y + 1], '#777b7c'); } return;
    }
    s.fillStyle = '#5b4534'; s.fillRect(X - 1.4, Y - 6, 2.8, 7);
    if (v < 0.24) {
      if (this.season === 3) { s.strokeStyle = '#6b5646'; s.lineWidth = 1.3; s.beginPath(); for (const [a, b] of [[-7, -18], [6, -20], [-3, -25], [3, -26], [9, -13]]) { s.moveTo(X, Y - 6); s.lineTo(X + a, Y + b); } s.stroke(); return; }
      const c = [['#8aa858', '#c79fae', '#7f9c55'], ['#6f8c4d', '#7a9450', '#64854a'], ['#b5803a', '#a5583a', '#c29a42'], ['#fff', '#fff', '#fff']][this.season][Math.floor(v * 12)]; for (const [a, b, q, f] of [[2, -13, 9, 0.72], [-4, -15, 8, 0.9], [2, -20, 8, 1], [-2, -23, 5, 1.2]]) { s.fillStyle = shade(c, f); s.beginPath(); s.arc(X + a, Y + b, q, 0, 7); s.fill(); } return; }
    const c = ['#3f6250', '#486c4c', '#38594d'][Math.floor(rnd(y, x + 9) * 3)];
    for (let k = 0; k < 3; k++) { const base = Y - 4 - k * u * 0.24, top = base - u * 0.46, w = 11 - k * 2.8; this.quad(s, [X - w, base, X, top, X + 1, base + 3.4], shade(c, 1.22 + k * 0.06)); this.quad(s, [X + w, base, X, top, X + 1, base + 3.4], shade(c, 0.78 + k * 0.05)); if (this.season === 3) this.quad(s, [X - w * 0.62, base - (base - top) * 0.38, X, top, X + w * 0.35, base - (base - top) * 0.62, X - w * 0.1, base - (base - top) * 0.3], '#f0f4f6'); }
  }
  private season = 0; private place = 0;
  private fence(p: Prison, back: boolean): void {
    const h = p.half, a = MID - h, z = MID + h, wall = p.fence === 2, s = this.s;
    const run = (x1: number, y1: number, dx: number, dy: number, gate: boolean) => {
      for (let k = 0; k < h * 2; k++) {
        const x = x1 + dx * k, y = y1 + dy * k; if (gate && x === MID) { this.box(x - 0.1, y, 0.2, 0.2, 26, '#8d4f44'); this.box(x + 0.95, y, 0.2, 0.2, 26, '#8d4f44'); this.box(x - 0.1, y, 1.25, 0.2, 5, '#c0a05a', 24); continue; }
        if (wall) { this.box(x, y, dx || 0.25, dy || 0.25, 20, '#a9a294'); continue; }
        for (let n = 0; n <= p.fence; n++) { const o = n * 0.45; s.strokeStyle = 'rgba(70,80,92,.75)'; s.lineWidth = 0.7; const X1 = px(x + (dy ? o : 0), y + (dx ? o : 0)), Y1 = py(x + (dy ? o : 0), y + (dx ? o : 0)), X2 = X1 + (dx - dy) * A, Y2 = Y1 + (dx + dy) * B; s.beginPath(); for (const u of [4, 9, 14, 18]) { s.moveTo(X1, Y1 - u); s.lineTo(X2, Y2 - u); } s.moveTo(X1, Y1); s.lineTo(X2, Y2 - 18); s.moveTo(X1, Y1 - 18); s.lineTo(X2, Y2); s.stroke(); s.lineWidth = 1.6; s.beginPath(); s.moveTo(X1, Y1); s.lineTo(X1, Y1 - 20); s.stroke(); }
      }
    };
    if (back) { run(a, a, 1, 0, false); run(a, a, 0, 1, false); } else { run(z, a, 0, 1, false); run(a, z, 1, 0, true); }
  }
  private paint(p: Prison): void {
    const s = this.s; s.setTransform(K, 0, 0, K, 0, 0); s.clearRect(0, 0, WIDE, TALL); this.lamps = [];
    // Bare ground only changes when land is bought, so it is kept as a picture.
    this.season = p.season; this.place = p.place; const key = `${p.half}:${p.season}:${p.place}`;
    if (this.landFor === key) { s.setTransform(1, 0, 0, 1, 0, 0); s.drawImage(this.land, 0, 0); s.setTransform(K, 0, 0, K, 0, 0); }
    else { this.ground(p); this.landFor = key; this.land.width = this.sheet.width; this.land.height = this.sheet.height; this.land.getContext('2d')!.drawImage(this.sheet, 0, 0); }
    // Paths: a soft edge, then paving slabs.
    for (let i = 0; i < p.path.length; i++) if (p.path[i]) { const x = i % S, y = (i / S) | 0; this.flat(s, x - 0.08, y - 0.08, 1.16, 1.16, this.season === 3 ? '#c3cace' : this.place === 2 ? '#a98a66' : '#a7a78a'); }
    for (let i = 0; i < p.path.length; i++) if (p.path[i]) {
      const x = i % S, y = (i / S) | 0; this.flat(s, x, y, 1.01, 1.01, '#b5ad9b');
      for (const [a, b] of [[0, 0], [0.5, 0], [0, 0.5], [0.5, 0.5]]) this.flat(s, x + a + 0.03, y + b + 0.03, 0.45, 0.45, shade('#d6cebb', 0.95 + rnd(x * 2 + a * 2, y * 2 + b * 2) * 0.08));
    }
    for (let n = 0; n < S * 2; n++) for (let x = Math.max(0, n - S + 1); x <= Math.min(n, S - 1); x++) { const y = n - x; if (y > (p.place ? 0 : SHORE + 1) && !p.inside(x, y) && !p.inside(x + 1, y) && !p.inside(x, y + 1) && !(x >= MID - 1 && x <= MID + 2 && y > MID) && rnd(x, y) < 0.16 && y < MID + p.half) this.tree(x, y); }
    this.fence(p, true);
    // Buildings throw soft shade on the ground beside them.
    for (const r of p.rooms) if (r.type !== 'yard' && r.type !== 'farm') { this.flat(s, r.x + 0.25, r.y + r.h, r.w + 0.2, 0.38, 'rgba(28,34,44,.24)'); this.flat(s, r.x + r.w, r.y + 0.25, 0.42, r.h, 'rgba(28,34,44,.3)'); }
    const order = p.rooms.flatMap((r) => { const o: [Room, number, number][] = []; for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) o.push([r, x, y]); return o; }).sort((m, n) => m[1] + m[2] - n[1] - n[2]);
    for (const [r, x, y] of order) {
      const q = ROOMS[r.type], yard = r.type === 'yard' || r.type === 'tower' || r.type === 'farm', a = x - r.x, b = y - r.y, col = yard ? '#a9865c' : '#e9e1cf', door = (k: number) => r.doors.includes((y * S + x) * 4 + k), high = yard ? 6 : 22, low = yard ? 5 : 6;
      this.floor(r.type, x, y, q.floor);
      if (!yard && a === 0) { this.flat(s, x, y, 0.42, 1, 'rgba(25,28,45,.13)'); this.flat(s, x, y, 0.24, 1, 'rgba(25,28,45,.15)'); }
      if (!yard && b === 0) { this.flat(s, x, y, 1, 0.42, 'rgba(25,28,45,.13)'); this.flat(s, x, y, 1, 0.24, 'rgba(25,28,45,.15)'); }
      const pane = (west: boolean) => { // a barred window in a back wall
        const at = (u: number, z: number) => (west ? [px(x + 0.15, y + u), py(x + 0.15, y + u) - z] : [px(x + u, y + 0.15), py(x + u, y + 0.15) - z]);
        const poly = (u1: number, u2: number, z1: number, z2: number, c: string) => this.quad(s, [...at(u1, z1), ...at(u2, z1), ...at(u2, z2), ...at(u1, z2)], c);
        poly(0.2, 0.8, 9, 19, '#f7f2e4'); poly(0.26, 0.74, 10, 18, '#8fb4c0'); poly(0.26, 0.5, 13, 18, '#b9d3d6'); if (r.type === 'cells' || r.type === 'quiet' || r.type === 'reception') for (const u of [0.38, 0.5, 0.62]) poly(u - 0.015, u + 0.015, 10, 18, '#4b535c');
      };
      const skirt = (west: boolean) => { const X = west ? [x + 0.14, y, x + 0.14, y + 1] : [x, y + 0.14, x + 1, y + 0.14]; this.quad(s, [px(X[0], X[1]), py(X[0], X[1]), px(X[2], X[3]), py(X[2], X[3]), px(X[2], X[3]), py(X[2], X[3]) - 7, px(X[0], X[1]), py(X[0], X[1]) - 7], shade(q.floor, west ? 0.62 : 0.74)); };
      const sill = (dx: number, dy: number, w: number, h: number) => this.flat(s, x + dx, y + dy, w, h, '#7d4b39');
      if (a === 0) { if (door(2)) { sill(0, 0.12, 0.34, 0.76); if (!yard) { this.box(x, y, 0.16, 0.12, high, '#a9674b'); this.box(x, y + 0.12, 0.16, 0.76, 4, '#a9674b', high - 4); this.box(x, y + 0.88, 0.16, 0.12, high, '#a9674b'); } } else { this.box(x, y, 0.14, 1, high, col); if (!yard) { skirt(true); if (b % 2 === 1) pane(true); } } }
      if (b === 0) { if (door(0)) { sill(0.12, 0, 0.76, 0.34); if (!yard) { this.box(x, y, 0.12, 0.16, high, '#a9674b'); this.box(x + 0.12, y, 0.76, 0.16, 4, '#a9674b', high - 4); this.box(x + 0.88, y, 0.12, 0.16, high, '#a9674b'); } } else { this.box(x, y, 1, 0.14, high, col); if (!yard) { skirt(false); if (a % 2 === 1) pane(false); } } }
      this.furnish(r.type, x, y, a, b, r);
      if (a === r.w - 1) { if (door(3)) sill(0.66, 0.12, 0.34, 0.76); else this.box(x + 0.86, y, 0.14, 1, low, col); }
      if (b === r.h - 1) { if (door(1)) sill(0.12, 0.66, 0.76, 0.34); else this.box(x, y + 0.86, 1, 0.14, low, col); }
    }
    // Lamp posts on open ground beside the paths.
    for (let i = 0; i < p.path.length; i++) if (p.path[i]) {
      const x = i % S, y = (i / S) | 0; if ((x + y * 2) % 7) continue;
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { const a = x + dx, b = y + dy; if (!p.inside(a, b) || p.path[b * S + a] || p.roomAt(a, b)) continue; const lx = a + 0.5 - dx * 0.36, ly = b + 0.5 - dy * 0.36; this.box(lx - 0.04, ly - 0.04, 0.08, 0.08, 27, '#3b444c'); this.box(lx - 0.1, ly - 0.1, 0.2, 0.2, 4, '#f4dfa0', 27); this.lamps.push([px(lx, ly), py(lx, ly)]); break; }
    }
    this.fence(p, false);
    for (let n = 0; n < S * 2; n++) for (let x = Math.max(0, n - S + 1); x <= Math.min(n, S - 1); x++) { const y = n - x; if (y >= MID + p.half + 1 && !(x >= MID - 2 && x <= MID + 3) && rnd(x, y) < 0.16) this.tree(x, y); }
  }
  private person(p: Person, f: number, now: number, coat: string, kind: 'inmate' | 'staff' | 'guest', near: boolean, asleep: boolean): [number, number] {
    const g = this.g, off = asleep ? 0 : 0.045, x = p.px + (p.x - p.px) * f + ((p.id * 37) % 11 - 5) * off, y = p.py + (p.y - p.py) * f + ((p.id * 53) % 11 - 5) * off, dx = p.x - p.px, dy = p.y - p.py, go = Math.hypot(dx, dy) > 0.03, X = px(x + 0.5, y + 0.5), Y = py(x + 0.5, y + 0.5);
    const skin = SKIN[(p.id * 7) % 5], hair = ['#2c2320', '#4a3424', '#9a948c', '#7a5230', '#1d1b1e'][(p.id * 13) % 5];
    if (asleep) { // tucked up along the bed, head on the pillow
      const hx = px(x + 0.25, y + 0.37), hy = py(x + 0.25, y + 0.37) - 9, tx = px(x + 0.8, y + 0.38), ty = py(x + 0.8, y + 0.38) - 8, b = Math.sin(now / 900 + p.id) * 0.4;
      g.lineCap = 'round'; g.strokeStyle = shade(coat, 0.75); g.lineWidth = 7 + b; g.beginPath(); g.moveTo(hx + 5, hy + 2.6); g.lineTo(tx, ty); g.stroke(); g.strokeStyle = coat; g.lineWidth = 5 + b; g.beginPath(); g.moveTo(hx + 5, hy + 1.6); g.lineTo(tx, ty - 1); g.stroke(); g.lineCap = 'butt';
      g.fillStyle = skin; g.beginPath(); g.arc(hx, hy, 2.9, 0, 7); g.fill(); g.fillStyle = hair; g.beginPath(); g.arc(hx - 0.7, hy - 0.6, 2.9, 2.4, 5.6); g.fill(); return [hx, hy + 8];
    }
    const side = dx - dy >= 0 ? 1 : -1, away = go && dx + dy < -0.02, w = now / 85 + p.id, sw = go ? Math.sin(w) * 2.3 : 0, hop = go ? Math.abs(Math.cos(w)) * 1.1 : Math.sin(now / 700 + p.id) * 0.25, dark = shade(coat, 0.72), top = Y - 13.5 - hop;
    const gr = g.createRadialGradient(X + 1.5, Y, 0.5, X + 1.5, Y, 7); gr.addColorStop(0, 'rgba(20,24,34,.42)'); gr.addColorStop(1, 'rgba(20,24,34,0)'); g.fillStyle = gr; g.beginPath(); g.ellipse(X + 1.5, Y, 7, 3.4, 0, 0, 7); g.fill();
    g.lineCap = 'round'; g.strokeStyle = kind === 'staff' ? '#2a2f3a' : dark; g.lineWidth = 2.5; g.beginPath(); g.moveTo(X - 1.4, Y - 6 - hop); g.lineTo(X - 1.4 + sw * side, Y - 0.8); g.moveTo(X + 1.4, Y - 6 - hop); g.lineTo(X + 1.4 - sw * side, Y - 0.8); g.stroke();
    g.strokeStyle = dark; g.lineWidth = 2.1; g.beginPath(); g.moveTo(X - 3.2 * side, top + 2.4); g.lineTo(X - 3.9 * side + sw * 0.8, top + 7.4); g.stroke();
    g.fillStyle = coat; g.beginPath(); g.moveTo(X - 3.2, Y - 5 - hop); g.lineTo(X - 3.5, top + 2.2); g.quadraticCurveTo(X - 3.2, top, X, top); g.quadraticCurveTo(X + 3.2, top, X + 3.5, top + 2.2); g.lineTo(X + 3.2, Y - 5 - hop); g.closePath(); g.fill();
    g.fillStyle = 'rgba(20,20,40,.16)'; g.fillRect(X + 0.9, top + 1.2, 2.4, 7);
    if (near && kind !== 'guest') { if (kind === 'inmate') { g.fillStyle = 'rgba(255,255,255,.62)'; g.fillRect(X - 3.3, top + 4, 6.6, 1.1); g.fillRect(X - 3.2, top + 6.4, 6.4, 0.7); } else { g.fillStyle = '#e2c15e'; g.fillRect(X - 1.9, top + 2.6, 1.3, 1.3); g.fillStyle = 'rgba(15,18,28,.7)'; g.fillRect(X - 3.2, top + 7.2, 6.4, 1.1); } }
    g.strokeStyle = shade(coat, 0.9); g.lineWidth = 2.1; g.beginPath(); g.moveTo(X + 3.2 * side, top + 2.4); g.lineTo(X + 3.9 * side - sw * 0.8, top + 7.2); g.stroke(); g.fillStyle = skin; g.beginPath(); g.arc(X + 3.9 * side - sw * 0.8, top + 8, 1.1, 0, 7); g.fill(); g.lineCap = 'butt';
    const hy = top - 2.6; g.fillStyle = skin; g.beginPath(); g.arc(X, hy, 3.2, 0, 7); g.fill();
    g.fillStyle = kind === 'staff' ? shade(coat, coat === '#2f4468' ? 0.8 : 1) : hair; g.beginPath(); if (away) g.arc(X, hy - 0.2, 3.35, 0, 7); else g.arc(X, hy - 0.5, 3.4, Math.PI * 0.96, Math.PI * 0.04); g.fill();
    if (kind === 'staff' && !away) { g.fillStyle = '#1c2536'; g.fillRect(X - 3.6 + side * 0.8, hy - 1.1, 7.2, 1); }
    if (near && !away) { g.fillStyle = '#2a211d'; g.fillRect(X + side * 1.5 - 0.35, hy + 0.2, 0.8, 1); g.fillRect(X - side * 0.5 - 0.35, hy + 0.2, 0.8, 1); }
    return [X, Y - hop];
  }
  /** A pool of warm light. */
  private glow(x: number, y: number, r: number, a: number): void { const g = this.g, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(255,205,125,${a})`); q.addColorStop(0.45, `rgba(255,175,90,${a * 0.38})`); q.addColorStop(1, 'rgba(255,160,70,0)'); g.fillStyle = q; g.save(); g.translate(0, y * 0.5); g.scale(1, 0.5); g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.restore(); }
  private light(p: Prison, now: number, h: number, dark: number, view: () => void, screenful: () => void): void {
    const g = this.g; g.save();
    // Glints on the lake and slow cloud shadows by day.
    for (let k = 0; k < (p.place ? 0 : 46); k++) { const x = rnd(k, 3) * S, y = 0.3 + rnd(k, 8) * (SHORE - 1.5), t = Math.sin(now / 900 + k * 2.1); if (t < 0) continue; g.strokeStyle = `rgba(225,242,245,${t * 0.5})`; g.lineWidth = 0.9; const X = px(x, y) + Math.sin(now / 2400 + k) * 5, Y = py(x, y); g.beginPath(); g.moveTo(X - 5, Y); g.quadraticCurveTo(X, Y - 1.6, X + 5, Y); g.stroke(); }
    if (dark < 0.1) for (let k = 0; k < 4; k++) { const X = ((now / 90 + k * 760) % (WIDE + 900)) - 450, Y = 220 + k * 270, q = g.createRadialGradient(X, Y, 20, X, Y, 260); q.addColorStop(0, 'rgba(30,45,70,.13)'); q.addColorStop(1, 'rgba(30,45,70,0)'); g.fillStyle = q; g.beginPath(); g.ellipse(X, Y, 260, 120, 0, 0, 7); g.fill(); }
    screenful(); const cw = this.canvas.clientWidth, ch = this.canvas.clientHeight, low = Math.max(0, 1 - Math.abs(h - 6.6) / 1.6, 1 - Math.abs(h - 18.7) / 1.8);
    if (low > 0) { g.globalCompositeOperation = 'soft-light'; g.fillStyle = `rgba(255,150,70,${low * 0.5})`; g.fillRect(0, 0, cw, ch); }
    if (dark > 0) {
      g.globalCompositeOperation = 'multiply'; g.fillStyle = `rgba(42,56,108,${dark * 1.65})`; g.fillRect(0, 0, cw, ch); view(); g.globalCompositeOperation = 'lighter'; const v = dark / 0.42;
      const out = p.spell('blackout');
      if (!out) for (const r of p.rooms) { if (r.type === 'yard' || r.type === 'farm' || r.type === 'tower' || (r.type === 'cells' && p.plan[0][p.hour] === 'sleep')) continue; g.fillStyle = `rgba(255,185,95,${0.1 * v})`; g.beginPath(); g.moveTo(px(r.x, r.y), py(r.x, r.y) - 20); g.lineTo(px(r.x + r.w, r.y), py(r.x + r.w, r.y) - 10); g.lineTo(px(r.x + r.w, r.y + r.h), py(r.x + r.w, r.y + r.h)); g.lineTo(px(r.x, r.y + r.h), py(r.x, r.y + r.h) - 10); g.fill(); this.glow(px(r.x + r.w / 2, r.y + r.h / 2), py(r.x + r.w / 2, r.y + r.h / 2), (r.w + r.h) * 11, 0.26 * v); }
      if (!out) for (const [x, y] of this.lamps) { this.glow(x, y, 62, 0.55 * v); const q = g.createRadialGradient(x, y - 29, 0, x, y - 29, 9); q.addColorStop(0, `rgba(255,236,180,${0.9 * v})`); q.addColorStop(1, 'rgba(255,200,110,0)'); g.fillStyle = q; g.beginPath(); g.arc(x, y - 29, 9, 0, 7); g.fill(); }
      if (!out) for (const r of p.rooms) if (r.type === 'tower') { const a = now / 2600 + r.id, X = px(r.x + 1, r.y + 1), Y = py(r.x + 1, r.y + 1), ex = X + Math.cos(a) * 230, ey = Y + Math.sin(a) * 115, q = g.createLinearGradient(X, Y - 50, ex, ey); q.addColorStop(0, `rgba(255,248,215,${0.42 * v})`); q.addColorStop(1, 'rgba(255,248,215,0)'); g.fillStyle = q; g.beginPath(); g.moveTo(X, Y - 50); g.lineTo(ex - Math.sin(a) * 38, ey + Math.cos(a) * 19); g.lineTo(ex + Math.sin(a) * 38, ey - Math.cos(a) * 19); g.fill(); this.glow(ex * 0.8 + X * 0.2, ey * 0.8 + Y * 0.2, 48, 0.3 * v); }
    }
    // Rain on some days: grey light, falling streaks and rings on the ground. Only for looks.
    const { wet, snow } = weather(p.t);
    if (wet > 0) {
      g.globalCompositeOperation = 'source-over'; screenful(); g.fillStyle = `rgba(70,88,108,${wet * 0.24})`; g.fillRect(0, 0, cw, ch);
      if (snow) {
        g.fillStyle = `rgba(255,255,255,${wet * 0.85})`; for (let k = 0; k < 190; k++) { const v = 0.05 + rnd(k, 5) * 0.06, Y = (rnd(k, 2) * ch + now * v) % (ch + 20) - 10, X = (rnd(k, 9) * (cw + 60) + Math.sin(now / 1100 + k) * 14 + now * 0.012) % (cw + 60) - 30, q = 1 + rnd(k, 13) * 1.7; g.beginPath(); g.arc(X, Y, q, 0, 7); g.fill(); }
      } else {
      g.strokeStyle = `rgba(215,228,238,${wet * 0.36})`; g.lineWidth = 1; g.beginPath();
      for (let k = 0; k < 170; k++) { const v = 0.75 + rnd(k, 5) * 0.5, Y = (rnd(k, 2) * ch + now * v) % (ch + 30) - 15, X = (rnd(k, 9) * (cw + 80) - Y * 0.16 + cw + 80) % (cw + 80) - 20; g.moveTo(X, Y); g.lineTo(X - 2.4, Y + 13 * v); } g.stroke();
      view(); g.lineWidth = 0.8; for (let k = 0; k < 160; k++) { const u = now / 600 + rnd(k, 6), n = Math.floor(u), t = u - n, x = rnd(k, n % 997) * S, y = rnd(n % 991, k + 3) * S; g.strokeStyle = `rgba(220,232,240,${wet * (1 - t) * 0.45})`; g.beginPath(); g.ellipse(px(x, y), py(x, y), 1 + t * 6, 0.5 + t * 3, 0, 0, 7); g.stroke(); }
      }
    }
    g.globalCompositeOperation = 'source-over'; screenful(); const q = g.createRadialGradient(cw / 2, ch / 2, Math.min(cw, ch) * 0.45, cw / 2, ch / 2, Math.max(cw, ch) * 0.75); q.addColorStop(0, 'rgba(15,22,32,0)'); q.addColorStop(1, 'rgba(15,22,32,.3)'); g.fillStyle = q; g.fillRect(0, 0, cw, ch); g.restore();
  }
  private shown: Prison | null = null;
  /** Tint rooms or ground by what the chosen view is about. */
  private overlay(p: Prison, map: View): void {
    const g = this.g, hue = (v: number, a = 0.5) => `hsla(${Math.round(130 - 130 * Math.max(0, Math.min(1, v)))},70%,48%,${a})`;
    if (map === 'cover') { for (let i = 0; i < N; i++) { const x = i % S, y = (i / S) | 0; if (!p.inside(x, y)) continue; const near = p.rooms.some((r) => r.type === 'tower' && Math.hypot(r.x + 1 - x, r.y + 1 - y) < 11); this.flat(g, x, y, 1.01, 1.01, hue(1 - Math.max(p.seen[i] * 1.4, near ? 0.75 : 0), 0.42)); } return; }
    for (const r of p.rooms) {
      if (map === 'goods') { this.flat(g, r.x, r.y, r.w, r.h, hue((p.heat[r.id]?.goods ?? 0) / 4, 0.5)); continue; }
      const l = p.inmates.filter((i) => i.room === r.id); if (l.length) this.flat(g, r.x, r.y, r.w, r.h, hue((l.reduce((q, i) => q + i.anger, 0) / l.length - 20) / 45 + (p.heat[r.id]?.fights ?? 0) * 0.05, 0.5)); else this.flat(g, r.x, r.y, r.w, r.h, 'rgba(70,80,90,.35)');
    }
  }
  private dog(X: number, Y: number, now: number, id: number): void { const g = this.g, w = Math.sin(now / 90 + id); g.fillStyle = 'rgba(20,24,34,.3)'; g.beginPath(); g.ellipse(X, Y, 5, 2, 0, 0, 7); g.fill(); g.strokeStyle = '#4a3527'; g.lineWidth = 1.2; g.beginPath(); for (const a of [-3, -1.6, 1.6, 3]) { g.moveTo(X + a, Y - 3); g.lineTo(X + a + w * (a > 0 ? 0.7 : -0.7), Y); } g.moveTo(X - 4, Y - 5); g.lineTo(X - 6.4, Y - 7 + w); g.stroke(); g.fillStyle = '#6a4a33'; g.beginPath(); g.ellipse(X, Y - 4.4, 4.4, 2, 0, 0, 7); g.fill(); g.beginPath(); g.arc(X + 4.4, Y - 6.4, 1.9, 0, 7); g.fill(); g.fillStyle = '#2f2119'; g.fillRect(X + 3.2, Y - 9, 1.2, 2); }
  /** The bus comes up the road before eight, waits, and leaves by nine. */
  private coach(p: Prison): void {
    const h = (p.t / TICKS) % 24, since = (p.t - p.bus) / TICKS; let k = 0; if (p.coming.length && h >= 7 && h < 8) k = Math.min(1, (h - 7) / 0.8); else if (since >= 0 && since < 0.6) k = 1; else if (since >= 0.6 && since < 1.4) k = 1 - (since - 0.6) / 0.8; if (k <= 0) return;
    const g = this.g, near = MID + p.half + 0.7, y = near + (1 - k * k * (3 - 2 * k)) * Math.max(6, S - near), x = MID - 0.15, w = 1.25, l = 2.7, up = 19; g.save(); g.globalAlpha = Math.max(0, Math.min(1, (S + 5 - y) / 5));
    const P = (a: number, b: number, z: number): [number, number] => [px(a, b), py(a, b) - z], quad = (c: string, ...q: [number, number][]) => this.quad(g, q.flat(), c);
    this.flat(g, x - 0.05, y + 0.05, w + 0.25, l + 0.1, 'rgba(20,24,34,.3)');
    quad('#c9d3d6', P(x, y, up), P(x + w, y, up), P(x + w, y + l, up), P(x, y + l, up)); quad('#4d6f8c', P(x, y + l, 3), P(x + w, y + l, 3), P(x + w, y + l, up), P(x, y + l, up)); quad('#3b566e', P(x + w, y, 3), P(x + w, y + l, 3), P(x + w, y + l, up), P(x + w, y, up));
    for (let n = 0; n < 5; n++) { const a = y + 0.2 + n * 0.5; quad('#a9c6cf', P(x + w, a, 10), P(x + w, a + 0.36, 10), P(x + w, a + 0.36, 16), P(x + w, a, 16)); } quad('#a9c6cf', P(x + 0.15, y + l, 9), P(x + w - 0.15, y + l, 9), P(x + w - 0.15, y + l, 16), P(x + 0.15, y + l, 16));
    g.fillStyle = '#1d2126'; for (const a of [y + 0.5, y + 2.2]) { const [X, Y] = P(x + w, a, 2); g.beginPath(); g.ellipse(X, Y, 3, 3.8, 0, 0, 7); g.fill(); } g.restore();
  }
  draw(p: Prison, now: number, f: number, ghost: Ghost | null, pick: { person?: Person; room?: Room }, plans: boolean, map: View = '', route: number[] = []): void {
    if (p.changed || p !== this.shown) { this.shown = p; this.paint(p); p.changed = false; const c = this.half; c.width = this.sheet.width >> 1; c.height = this.sheet.height >> 1; const q = c.getContext('2d')!; q.imageSmoothingQuality = 'medium'; q.drawImage(this.sheet, 0, 0, c.width, c.height); }
    const g = this.g, cv = this.canvas, d = Math.min(2, devicePixelRatio || 1), cw = cv.clientWidth, ch = cv.clientHeight, { x, y, z } = this.cam;
    if (cv.width !== Math.round(cw * d) || cv.height !== Math.round(ch * d)) { cv.width = Math.round(cw * d); cv.height = Math.round(ch * d); }
    const screenful = () => g.setTransform(d, 0, 0, d, 0, 0), view = () => g.setTransform(d * z, 0, 0, d * z, d * (cw / 2 - x * z), d * (ch / 2 - y * z));
    screenful(); const bg = g.createLinearGradient(0, 0, 0, ch); bg.addColorStop(0, '#5b7480'); bg.addColorStop(1, '#33444f'); g.fillStyle = bg; g.fillRect(0, 0, cw, ch);
    view(); g.imageSmoothingQuality = 'low'; g.drawImage(d * z < K * 0.62 ? this.half : this.sheet, 0, 0, WIDE, TALL);
    if (map) this.overlay(p, map);
    if (pick.room) { const r = pick.room; g.strokeStyle = '#f2c14e'; g.lineWidth = 2; g.beginPath(); g.moveTo(px(r.x, r.y), py(r.x, r.y)); g.lineTo(px(r.x + r.w, r.y), py(r.x + r.w, r.y)); g.lineTo(px(r.x + r.w, r.y + r.h), py(r.x + r.w, r.y + r.h)); g.lineTo(px(r.x, r.y + r.h), py(r.x, r.y + r.h)); g.closePath(); g.stroke(); }
    if (ghost) { this.flat(g, ghost.x, ghost.y, ghost.w, ghost.h, ghost.ok ? 'rgba(120,220,190,.55)' : 'rgba(225,85,65,.55)'); }
    const crowd: [Person, string, 'inmate' | 'staff' | 'guest'][] = [...p.inmates.map((i): [Person, string, 'inmate'] => [i, LEVELS[i.level].coat, 'inmate']), ...p.workers.filter((w) => !w.away).map((w): [Person, string, 'staff'] => [w, STAFF[w.type].coat, 'staff']), ...p.guests.map((q): [Person, string, 'guest'] => [q, q.coat, 'guest'])];
    crowd.sort((a, b) => a[0].x + a[0].y - b[0].x - b[0].y);
    for (const [who, coat, kind] of crowd) {
      const i = who as Inmate, at = kind === 'inmate' && i.state === 'ok' && i.goal === i.cell && i.room === i.cell && i.spot >= 0 && i.x === i.spot % S && i.y === ((i.spot / S) | 0) && p.hourFor(i) === 'sleep';
      const [X, Y] = this.person(who, f, now, coat, kind, z > 1.1, at);
      if (kind === 'inmate' && i.state !== 'ok') { const u = Math.sin(now / 110 + i.id) * 1.5; g.fillStyle = i.state === 'run' ? '#f2c14e' : '#dd3f2c'; g.beginPath(); g.arc(X, Y - 24 + u, 4.2, 0, 7); g.fill(); g.fillStyle = '#fff'; g.fillRect(X - 0.8, Y - 26.8 + u, 1.6, 3.6); g.fillRect(X - 0.8, Y - 22.6 + u, 1.6, 1.4); }
      if (kind === 'staff' && (who as Worker).dog) this.dog(X + 11, Y + 3, now, who.id);
      if (kind === 'inmate' && i.star) { g.fillStyle = '#f2c14e'; g.beginPath(); for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5 - Math.PI / 2, q = k % 2 ? 1.7 : 4; g.lineTo(X + Math.cos(a) * q, Y - 27 + Math.sin(a) * q); } g.fill(); }
      if (kind === 'inmate' && i.sick > 0 && z > 0.8) { g.fillStyle = '#8fbf5a'; g.beginPath(); g.arc(X + 6, Y - 21, 1.9, 0, 7); g.fill(); }
      if (pick.person === who) { g.strokeStyle = '#f2c14e'; g.lineWidth = 1.6; g.beginPath(); g.ellipse(X, Y, 8, 4, 0, 0, 7); g.stroke(); }
    }
    this.coach(p);
    if (route.length) { g.strokeStyle = '#3f8fd0'; g.lineWidth = 2; g.setLineDash([5, 4]); g.lineDashOffset = -now / 60; g.beginPath(); for (const i of [...route, route[0]]) g.lineTo(px(i % S + 0.5, ((i / S) | 0) + 0.5), py(i % S + 0.5, ((i / S) | 0) + 0.5)); g.stroke(); g.setLineDash([]); route.forEach((i, n) => { const X = px(i % S + 0.5, ((i / S) | 0) + 0.5), Y = py(i % S + 0.5, ((i / S) | 0) + 0.5); g.fillStyle = '#2f6fa8'; g.beginPath(); g.arc(X, Y - 5, 8, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = '700 10px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText(String(n + 1), X, Y - 1.5); }); }
    const h = (p.t / TICKS) % 24, dark = h < 5 || h > 21 ? 0.42 : h < 7 ? 0.42 * (7 - h) / 2 : h > 18.5 ? 0.42 * (h - 18.5) / 2.5 : 0;
    this.light(p, now, h, dark, view, screenful); view();
    if (plans || z > 0.75) { g.textAlign = 'center'; for (const r of p.rooms) { if (r.w * r.h < 9 && z < 1.3 && !plans) continue; const X = px(r.x + r.w / 2, r.y + r.h / 2), Y = py(r.x + r.w / 2, r.y + r.h / 2), t = ROOMS[r.type].name + (r.doors.length || r.type === 'tower' ? '' : ' (no path)'), u = 11 / Math.max(0.8, Math.min(1.5, z)); g.font = `600 ${u}px system-ui, sans-serif`; const w = g.measureText(t).width; g.globalAlpha = plans ? 0.95 : 0.7; g.fillStyle = r.doors.length || r.type === 'tower' ? '#26323c' : '#a83a2a'; g.beginPath(); g.roundRect(X - w / 2 - 6, Y - u * 0.8 - 2, w + 12, u + 6, 5); g.fill(); g.fillStyle = '#fff'; g.fillText(t, X, Y + u * 0.15); g.globalAlpha = 1; } }
  }
}
