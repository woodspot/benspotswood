// Draws the prison as a small tabletop model seen from a corner: low walls, tiny furniture and peg people.
// The buildings are painted once onto a big canvas; people, light and trouble go on top each frame.
import { LEVELS, MID, ROOMS, S, STAFF, TICKS, type RoomId } from './data';
import type { Inmate, Person, Prison, Room } from './sim';
const A = 24, B = 12, K = 1.5, TOP = 40, WIDE = S * A * 2, TALL = S * B * 2 + TOP + 30;
const px = (x: number, y: number) => (x - y) * A + S * A, py = (x: number, y: number) => (x + y) * B + TOP;
const rnd = (a: number, b: number) => ((Math.imul(a * 73 + b * 1931 + 5, 2654435761) >>> 0) % 1000) / 1000;
const SKIN = ['#f0cfae', '#d9a97e', '#b47f56', '#8a5a3b', '#5f3e2b'];
function shade(hex: string, f: number): string { const n = parseInt(hex.slice(1), 16), q = (v: number) => Math.max(0, Math.min(255, Math.round(v * f))); return `rgb(${q(n >> 16)},${q((n >> 8) & 255)},${q(n & 255)})`; }
export interface Ghost { x: number; y: number; w: number; h: number; ok: boolean }

export class Model {
  cam = { x: px(MID, MID + 3), y: py(MID, MID + 3), z: 1.1 };
  private sheet = document.createElement('canvas'); private s: CanvasRenderingContext2D; private g: CanvasRenderingContext2D;
  constructor(public canvas: HTMLCanvasElement) { this.sheet.width = WIDE * K; this.sheet.height = TALL * K; this.s = this.sheet.getContext('2d')!; this.g = canvas.getContext('2d')!; }
  toTile(cx: number, cy: number): [number, number] {
    const r = this.canvas.getBoundingClientRect(), X = (cx - r.left - r.width / 2) / this.cam.z + this.cam.x - S * A, Y = (cy - r.top - r.height / 2) / this.cam.z + this.cam.y - TOP;
    return [Math.floor((X / A + Y / B) / 2), Math.floor((Y / B - X / A) / 2)];
  }
  toScreen(x: number, y: number): [number, number] { const r = this.canvas.getBoundingClientRect(); return [(px(x + 0.5, y + 0.5) - this.cam.x) * this.cam.z + r.width / 2, (py(x + 0.5, y + 0.5) - this.cam.y) * this.cam.z + r.height / 2]; }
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
    const q = (dx: number, dy: number, w: number, h: number, up: number, col: string, z = 0) => this.box(x + dx, y + dy, w, h, up, col, z);
    switch (t) {
      case 'cells': if (b % 2 === 0) { q(0.15, 0.15, 0.7, 0.42, 5, '#6d7d94'); q(0.15, 0.15, 0.2, 0.42, 2, '#efe9db', 5); } else if (a % 3 === 0) q(0.2, 0.55, 0.3, 0.3, 5, '#c9cdd0'); break;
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
      case 'tower': if (a === 0 && b === 0) { this.box(x + 0.35, y + 0.35, 1.3, 1.3, 40, '#7c8691'); this.box(x + 0.15, y + 0.15, 1.7, 1.7, 5, '#59636f', 40); this.box(x + 0.35, y + 0.35, 1.3, 1.3, 10, '#d8c98a', 45); this.box(x + 0.1, y + 0.1, 1.8, 1.8, 4, '#8d4f44', 55); } break;
    }
  }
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
    const s = this.s; s.setTransform(K, 0, 0, K, 0, 0); s.clearRect(0, 0, WIDE, TALL);
    this.flat(s, 0, 0, S, S, '#7f9472');
    this.flat(s, 0, 0, S, 1.5, '#5f8896'); this.flat(s, 0, 1.5, S, 0.3, '#c9bd98'); // the lake shore
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const inn = p.inside(x, y);
      if (inn) this.flat(s, x, y, 1, 1, (x + y) % 2 ? '#93a57e' : '#8ea07a');
      else if (y > 2 && rnd(x, y) < 0.13 && !(x === MID || x === MID + 1)) { const c = ['#4f6b51', '#5b7855', '#486450'][Math.floor(rnd(y, x) * 3)], X = px(x + 0.5, y + 0.5), Y = py(x + 0.5, y + 0.5), u = 18 + rnd(x + 3, y) * 14; s.fillStyle = 'rgba(30,40,35,.2)'; s.beginPath(); s.ellipse(X + 4, Y + 1, 10, 4, 0, 0, 7); s.fill(); this.quad(s, [X - 8, Y, X, Y - u, X, Y + 3], shade(c, 1.15)); this.quad(s, [X + 8, Y, X, Y - u, X, Y + 3], shade(c, 0.85)); }
      if (!inn && x === MID && y >= MID + p.half) this.flat(s, x - 0.5, y, 2, 1, '#8b877d');
      if (p.path[y * S + x]) { this.flat(s, x, y, 1, 1, '#cdc5b2'); this.flat(s, x + 0.05, y + 0.05, 0.9, 0.9, (x + y) % 2 ? '#d9d2c0' : '#d3cbb8'); }
    }
    this.fence(p, true);
    const order = p.rooms.flatMap((r) => { const o: [Room, number, number][] = []; for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) o.push([r, x, y]); return o; }).sort((m, n) => m[1] + m[2] - n[1] - n[2]);
    for (const [r, x, y] of order) {
      const q = ROOMS[r.type], yard = r.type === 'yard' || r.type === 'tower', a = x - r.x, b = y - r.y, col = yard ? '#a58f6a' : '#e4dcc8', door = (k: number) => r.doors.includes((y * S + x) * 4 + k), high = yard ? 5 : 15, low = yard ? 4 : 5;
      this.flat(s, x, y, 1, 1, q.floor); this.flat(s, x + 0.03, y + 0.03, 0.94, 0.94, shade(q.floor, (x + y) % 2 ? 1.06 : 1.01));
      if (a === 0) { if (door(2)) this.flat(s, x, y + 0.15, 0.3, 0.7, '#7d4b39'); else this.box(x, y, 0.13, 1, high, col); }
      if (b === 0) { if (door(0)) this.flat(s, x + 0.15, y, 0.7, 0.3, '#7d4b39'); else this.box(x, y, 1, 0.13, high, col); }
      this.furnish(r.type, x, y, a, b, r);
      if (a === r.w - 1) { if (door(3)) this.flat(s, x + 0.7, y + 0.15, 0.3, 0.7, '#7d4b39'); else this.box(x + 0.87, y, 0.13, 1, low, col); }
      if (b === r.h - 1) { if (door(1)) this.flat(s, x + 0.15, y + 0.7, 0.7, 0.3, '#7d4b39'); else this.box(x, y + 0.87, 1, 0.13, low, col); }
    }
    this.fence(p, false);
  }
  private person(p: Person, f: number, now: number, coat: string, kind: 'inmate' | 'staff', zoomed: boolean): [number, number] {
    const g = this.g, x = p.px + (p.x - p.px) * f + ((p.id * 37) % 11 - 5) * 0.045, y = p.py + (p.y - p.py) * f + ((p.id * 53) % 11 - 5) * 0.045, X = px(x + 0.5, y + 0.5), Y = py(x + 0.5, y + 0.5), go = Math.hypot(p.x - p.px, p.y - p.py) > 0.03, hop = go ? Math.abs(Math.sin(now / 70 + p.id)) * 1.6 : 0;
    g.fillStyle = 'rgba(25,30,35,.28)'; g.beginPath(); g.ellipse(X, Y, 4.6, 2.3, 0, 0, 7); g.fill();
    g.fillStyle = shade(coat.startsWith('#') ? coat : '#888888', 0.7); g.fillRect(X - 2.8, Y - 4 - hop, 2.2, 4); g.fillRect(X + 0.6, Y - 4, 2.2, 4 - hop * 0.4);
    g.fillStyle = coat; g.beginPath(); g.moveTo(X - 3.6, Y - 3.4 - hop); g.quadraticCurveTo(X - 3.4, Y - 11.5 - hop, X, Y - 11.5 - hop); g.quadraticCurveTo(X + 3.4, Y - 11.5 - hop, X + 3.6, Y - 3.4 - hop); g.fill();
    if (kind === 'inmate' && zoomed) { g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(X - 3.3, Y - 7.6 - hop, 6.6, 1.2); }
    g.fillStyle = SKIN[(p.id * 7) % 5]; g.beginPath(); g.arc(X, Y - 14 - hop, 3.1, 0, 7); g.fill();
    g.fillStyle = kind === 'staff' ? coat : ['#2c2320', '#4a3424', '#8b8680', '#6b4a2c'][(p.id * 13) % 4]; g.beginPath(); g.arc(X, Y - 14.6 - hop, 3.2, Math.PI, 0); g.fill();
    return [X, Y - hop];
  }
  draw(p: Prison, now: number, f: number, ghost: Ghost | null, pick: { person?: Person; room?: Room }, plans: boolean): void {
    if (p.changed) { this.paint(p); p.changed = false; }
    const g = this.g, cv = this.canvas, d = Math.min(2, devicePixelRatio || 1), cw = cv.clientWidth, ch = cv.clientHeight, { x, y, z } = this.cam;
    if (cv.width !== Math.round(cw * d) || cv.height !== Math.round(ch * d)) { cv.width = Math.round(cw * d); cv.height = Math.round(ch * d); }
    g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = '#4c6470'; g.fillRect(0, 0, cw, ch);
    g.setTransform(d * z, 0, 0, d * z, d * (cw / 2 - x * z), d * (ch / 2 - y * z)); g.imageSmoothingQuality = 'high'; g.drawImage(this.sheet, 0, 0, WIDE, TALL);
    if (pick.room) { const r = pick.room; g.strokeStyle = '#f2c14e'; g.lineWidth = 2; g.beginPath(); g.moveTo(px(r.x, r.y), py(r.x, r.y)); g.lineTo(px(r.x + r.w, r.y), py(r.x + r.w, r.y)); g.lineTo(px(r.x + r.w, r.y + r.h), py(r.x + r.w, r.y + r.h)); g.lineTo(px(r.x, r.y + r.h), py(r.x, r.y + r.h)); g.closePath(); g.stroke(); }
    if (ghost) { this.flat(g, ghost.x, ghost.y, ghost.w, ghost.h, ghost.ok ? 'rgba(120,220,190,.55)' : 'rgba(225,85,65,.55)'); }
    const crowd: [Person, string, 'inmate' | 'staff'][] = [...p.inmates.map((i): [Person, string, 'inmate'] => [i, LEVELS[i.level].coat, 'inmate']), ...p.workers.map((w): [Person, string, 'staff'] => [w, STAFF[w.type].coat, 'staff'])];
    crowd.sort((a, b) => a[0].x + a[0].y - b[0].x - b[0].y);
    for (const [who, coat, kind] of crowd) {
      const [X, Y] = this.person(who, f, now, coat, kind, z > 1.4); const i = who as Inmate;
      if (kind === 'inmate' && i.state !== 'ok') { const u = Math.sin(now / 110 + i.id) * 1.5; g.fillStyle = i.state === 'run' ? '#f2c14e' : '#dd3f2c'; g.beginPath(); g.arc(X, Y - 24 + u, 4.2, 0, 7); g.fill(); g.fillStyle = '#fff'; g.fillRect(X - 0.8, Y - 26.8 + u, 1.6, 3.6); g.fillRect(X - 0.8, Y - 22.6 + u, 1.6, 1.4); }
      if (pick.person === who) { g.strokeStyle = '#f2c14e'; g.lineWidth = 1.6; g.beginPath(); g.ellipse(X, Y, 8, 4, 0, 0, 7); g.stroke(); }
    }
    const h = (p.t / TICKS) % 24, dark = h < 5 || h > 21 ? 0.42 : h < 7 ? 0.42 * (7 - h) / 2 : h > 18.5 ? 0.42 * (h - 18.5) / 2.5 : 0;
    if (dark > 0) { g.save(); g.setTransform(d, 0, 0, d, 0, 0); g.globalCompositeOperation = 'multiply'; g.fillStyle = `rgba(48,62,110,${dark * 1.5})`; g.fillRect(0, 0, cw, ch); g.restore(); }
    if (plans || z > 0.75) { g.textAlign = 'center'; for (const r of p.rooms) { if (r.w * r.h < 9 && z < 1.3 && !plans) continue; const X = px(r.x + r.w / 2, r.y + r.h / 2), Y = py(r.x + r.w / 2, r.y + r.h / 2), t = ROOMS[r.type].name + (r.doors.length ? '' : ' (no path)'), u = 11 / Math.max(0.8, Math.min(1.5, z)); g.font = `600 ${u}px system-ui, sans-serif`; const w = g.measureText(t).width; g.globalAlpha = plans ? 0.95 : 0.7; g.fillStyle = r.doors.length ? '#26323c' : '#a83a2a'; g.fillRect(X - w / 2 - 4, Y - u * 0.8 - 1, w + 8, u + 4); g.fillStyle = '#fff'; g.fillText(t, X, Y + u * 0.15); g.globalAlpha = 1; } }
  }
}
