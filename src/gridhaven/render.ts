// Draws the town as a hand-inked survey chart, seen from straight above. The chart is painted once onto a
// big canvas and only the tiles that change are inked again; boats, carts, smoke and fires go on top.
import { AVENUE, BUILDING, BUILDINGS, EMPTY, H, HOMES, LANE, MUD, N, RIDGE, SEA, SERVICES, TRADE, W, WALL, YARDS, type Service } from './data';
import { isPlot, isRoad, step, xy, type City } from './sim';

const P = 28;
const INK = '#3d3a34';
export type View = '' | 'power' | 'water' | 'traffic' | 'smoke' | 'crime' | 'value' | Service;
export const VIEWS: [View, string, string][] = [
  ['', 'Chart', 'The plain map'], ['power', 'Power', 'Lit plots are supplied; red plots are not'], ['water', 'Water', 'Blue plots are supplied; red plots are not'],
  ['traffic', 'Traffic', 'Green flows, red is jammed'], ['smoke', 'Smoke', 'Darker is dirtier air'], ['crime', 'Crime', 'Redder is less safe'], ['value', 'Land value', 'Greener is worth more'],
  ['watch', 'Watch', 'Reach of watch houses'], ['fire', 'Fire crews', 'Reach of bucket houses'], ['health', 'Health', 'Reach of infirmaries'], ['school', 'Schools', 'Reach of schoolhouses'], ['joy', 'Leisure', 'Reach of gardens and pavilions'],
];
const rnd = (i: number, n: number) => ((Math.imul(i * 31 + n * 977 + 13, 2654435761) >>> 0) % 1000) / 1000;
const ROOFS: Record<number, string[]> = {
  [HOMES]: ['#c4694c', '#b85a44', '#cf8057', '#a9573f'], [TRADE]: ['#4f7d92', '#5d8fa0', '#456c86', '#6c9c9f'], [YARDS]: ['#a88645', '#94763f', '#b8964f', '#86704a'],
};
const WASH: Record<number, string> = { [HOMES]: '#eec7b0', [TRADE]: '#c3d8da', [YARDS]: '#e6d29c' };

export class Chart {
  cam = { x: W / 2, y: H / 2, z: 16 };
  view: View = '';
  private sheet = document.createElement('canvas');
  private s: CanvasRenderingContext2D;
  private tint = document.createElement('canvas');
  private tintDay = -1; private tintView: View = '';
  private g: CanvasRenderingContext2D;
  private carts: { i: number; j: number; t: number; c: string }[] = [];
  private boats: { x: number; y: number; a: number }[] = [];
  constructor(public canvas: HTMLCanvasElement) {
    this.sheet.width = W * P; this.sheet.height = H * P; this.s = this.sheet.getContext('2d')!;
    this.tint.width = W; this.tint.height = H; this.g = canvas.getContext('2d')!;
  }
  reset(c: City): void {
    for (let i = 0; i < N; i++) this.tile(c, i);
    for (let i = 0; i < N; i++) if (c.own[i] === i) this.tile(c, i);
    c.dirty.clear(); this.carts = []; this.boats = []; this.tintDay = -1;
  }
  toTile(px: number, py: number): number {
    const r = this.canvas.getBoundingClientRect(), x = Math.floor((px - r.left - r.width / 2) / this.cam.z + this.cam.x), y = Math.floor((py - r.top - r.height / 2) / this.cam.z + this.cam.y);
    return x < 0 || y < 0 || x >= W || y >= H ? -1 : y * W + x;
  }
  limit(): void {
    const c = this.cam; c.z = Math.max(5, Math.min(64, c.z)); c.x = Math.max(0, Math.min(W, c.x)); c.y = Math.max(0, Math.min(H, c.y));
  }

  private line(x1: number, y1: number, x2: number, y2: number, wide = 1, col = INK): void {
    const s = this.s; s.strokeStyle = col; s.lineWidth = wide; s.beginPath(); s.moveTo(x1, y1); s.lineTo(x2, y2); s.stroke();
  }
  /** A pitched roof from above: two slopes, one in shade, with an inked outline. */
  private roof(x: number, y: number, w: number, h: number, col: string): void {
    const s = this.s;
    s.fillStyle = 'rgba(50,40,30,.25)'; s.fillRect(x + 1.5, y + 2, w, h);
    s.fillStyle = col; s.fillRect(x, y, w, h);
    s.fillStyle = 'rgba(255,245,220,.25)';
    if (w >= h) { s.fillRect(x, y, w, h / 2); this.line(x + 1, y + h / 2, x + w - 1, y + h / 2, 0.7); } else { s.fillRect(x, y, w / 2, h); this.line(x + w / 2, y + 1, x + w / 2, y + h - 1, 0.7); }
    s.strokeStyle = INK; s.lineWidth = 0.9; s.strokeRect(x, y, w, h);
  }
  private ground(c: City, i: number, X: number, Y: number): void {
    const s = this.s, e = c.elev[i];
    s.fillStyle = e === SEA ? '#a8c6c2' : e === MUD ? '#d0c19c' : e === RIDGE ? '#d9cfa4' : '#e6e2bd';
    s.fillRect(X, Y, P, P);
    if (e === SEA) { if (rnd(i, 1) < 0.35) { const a = X + rnd(i, 2) * 14, b = Y + 5 + rnd(i, 3) * 18; s.strokeStyle = 'rgba(70,110,115,.4)'; s.lineWidth = 1; s.beginPath(); s.moveTo(a, b); s.quadraticCurveTo(a + 4, b - 3, a + 8, b); s.stroke(); } }
    else if (e === MUD) { s.fillStyle = 'rgba(110,85,50,.35)'; for (let n = 0; n < 4; n++) s.fillRect(X + rnd(i, n) * 26, Y + rnd(i, n + 9) * 26, 1.6, 1.6); }
    else if (e === RIDGE && c.kind[i] === EMPTY) for (let n = 0; n < 3; n++) { const a = X + 4 + n * 8 + rnd(i, n) * 3, b = Y + 5 + rnd(i, n + 5) * 12; this.line(a, b, a - 2, b + 7, 0.8, 'rgba(100,80,45,.5)'); }
    if (e !== SEA) for (const [d, x1, y1, x2, y2] of [[1, P, 0, P, P], [-1, 0, 0, 0, P], [W, 0, P, P, P], [-W, 0, 0, P, 0]]) {
      const j = step(i, d);
      if (j >= 0 && c.elev[j] === SEA) { const w = rnd(i, d + 80) * 2 - 1; s.strokeStyle = INK; s.lineWidth = 1.8; s.beginPath(); s.moveTo(X + x1, Y + y1); s.quadraticCurveTo(X + (x1 + x2) / 2 + w, Y + (y1 + y2) / 2 + w, X + x2, Y + y2); s.stroke(); }
    }
    if (c.wood[i]) for (let n = 0; n < 4; n++) {
      const a = X + 6 + rnd(i, n + 20) * 16, b = Y + 6 + rnd(i, n + 30) * 16;
      s.fillStyle = n % 2 ? '#8fae78' : '#7c9d6a'; s.beginPath(); s.arc(a, b, 4.2, 0, 7); s.fill(); s.strokeStyle = 'rgba(50,70,40,.7)'; s.lineWidth = 0.8; s.stroke();
    }
  }
  private road(c: City, i: number, X: number, Y: number): void {
    const s = this.s, wide = c.kind[i] === AVENUE ? 20 : 12, m = P / 2, h = wide / 2, sea = c.elev[i] === SEA;
    const open = [1, -1, W, -W].map((d) => { const j = step(i, d); return j >= 0 && isRoad(c.kind[j]); });
    const part = (g: number) => {
      s.fillRect(X + m - g, Y + m - g, g * 2, g * 2);
      if (open[0]) s.fillRect(X + m, Y + m - g, m, g * 2); if (open[1]) s.fillRect(X, Y + m - g, m, g * 2);
      if (open[2]) s.fillRect(X + m - g, Y + m, g * 2, m); if (open[3]) s.fillRect(X + m - g, Y, g * 2, m);
    };
    s.fillStyle = INK; part(h + 1.1); s.fillStyle = sea ? '#c9a878' : '#f4ecd6'; part(h);
    if (sea) for (let n = 3; n < P; n += 5) if (open[0] || open[1]) this.line(X + n, Y + m - h, X + n, Y + m + h, 0.6); else this.line(X + m - h, Y + n, X + m + h, Y + n, 0.6);
    else if (wide > 12) { s.fillStyle = '#9cba7f'; for (const [a, b] of [[open[0], 20], [open[1], 4]] as const) if (a) s.fillRect(X + b, Y + m - 1.5, 5, 3); for (const [a, b] of [[open[2], 20], [open[3], 4]] as const) if (a) s.fillRect(X + m - 1.5, Y + b, 3, 5); }
  }
  private plot(c: City, i: number, X: number, Y: number): void {
    const s = this.s, k = c.kind[i], l = c.lvl[i];
    s.fillStyle = WASH[k]; s.globalAlpha = l ? 0.95 : 0.75; s.fillRect(X + 1, Y + 1, P - 2, P - 2); s.globalAlpha = 1;
    if (!l) {
      s.setLineDash([3, 3]); s.strokeStyle = 'rgba(61,58,52,.55)'; s.lineWidth = 0.9; s.strokeRect(X + 2.5, Y + 2.5, P - 5, P - 5); s.setLineDash([]);
      // A small mark as well as a color, so the kinds can be told apart either way.
      s.strokeStyle = 'rgba(61,58,52,.6)'; s.lineWidth = 1.2; s.beginPath();
      if (k === HOMES) { s.moveTo(X + 9, Y + 15); s.lineTo(X + 14, Y + 10); s.lineTo(X + 19, Y + 15); } else if (k === TRADE) s.arc(X + 14, Y + 13, 4, 0, 7); else { s.moveTo(X + 10, Y + 10); s.lineTo(X + 18, Y + 18); s.moveTo(X + 18, Y + 10); s.lineTo(X + 10, Y + 18); }
      s.stroke(); return;
    }
    const col = (n: number) => ROOFS[k][Math.floor(rnd(i, n) * 4)];
    if (l === 1) { this.roof(X + 5 + rnd(i, 1) * 7, Y + 6 + rnd(i, 2) * 6, 10, 8, col(1)); }
    else if (l === 2) { this.roof(X + 3, Y + 4 + rnd(i, 1) * 3, 10, 8, col(1)); this.roof(X + 15, Y + 14 + rnd(i, 2) * 3, 10, 8, col(2)); }
    else if (l === 3) { this.roof(X + 3, Y + 3, 9, 12, col(1)); this.roof(X + 15, Y + 4, 10, 8, col(2)); this.roof(X + 5, Y + 18, 9, 7, col(3)); this.roof(X + 16, Y + 15, 9, 10, col(4)); }
    else if (l === 4) { this.roof(X + 2.5, Y + 2.5, 23, 8, col(1)); this.roof(X + 2.5, Y + 12, 9, 13, col(1)); this.roof(X + 14, Y + 13, 11.5, 12, col(2)); }
    else { this.roof(X + 2, Y + 2, 24, 8, col(1)); this.roof(X + 2, Y + 18, 24, 8, col(1)); this.roof(X + 2, Y + 10, 7, 8, col(1)); this.roof(X + 19, Y + 10, 7, 8, col(1)); s.fillStyle = k === HOMES ? '#9cba7f' : '#efe6cc'; s.fillRect(X + 9, Y + 10, 10, 8); }
    if (k === YARDS && l > 1) { s.fillStyle = '#5c5248'; s.beginPath(); s.arc(X + 22, Y + 6, 2.4, 0, 7); s.fill(); s.stroke(); }
  }
  private building(c: City, o: number): void {
    const s = this.s, b = BUILDINGS[c.type[o]]!, [x, y] = xy(o), X = x * P, Y = y * P, z = b.size * P, m = z / 2, r = z * 0.23;
    s.fillStyle = b.mark === 'tree' || b.mark === 'note' ? '#c3d3a0' : '#ece3cb'; s.fillRect(X + 1, Y + 1, z - 2, z - 2); s.strokeStyle = INK; s.lineWidth = 1.2; s.strokeRect(X + 1.5, Y + 1.5, z - 3, z - 3);
    if (b.mark !== 'tree') this.roof(X + z * 0.13, Y + z * 0.16, z * 0.74, z * 0.66, b.roof);
    s.save(); s.translate(X + m, Y + m); s.strokeStyle = INK; s.fillStyle = '#fbf6e6'; s.lineWidth = Math.max(1.2, z / 28); s.lineCap = 'round';
    if (b.mark !== 'tree' && b.mark !== 'sails') { s.beginPath(); s.arc(0, 0, r * 1.15, 0, 7); s.fill(); s.stroke(); }
    s.beginPath();
    switch (b.mark) {
      case 'sails': for (let n = 0; n < 4; n++) { s.rotate(Math.PI / 2); s.fillStyle = '#fbf6e6'; s.fillRect(0, 1, 11, 4); s.strokeRect(0, 1, 11, 4); } break;
      case 'wheel': for (let n = 0; n < 8; n++) { s.moveTo(0, 0); s.lineTo(Math.cos(n * 0.785) * r, Math.sin(n * 0.785) * r); } s.stroke(); break;
      case 'stack': s.fillStyle = '#4a423b'; s.arc(0, 0, r * 0.6, 0, 7); s.fill(); break;
      case 'drop': s.fillStyle = '#5d9bb0'; s.moveTo(0, -r * 0.8); s.quadraticCurveTo(r * 1.1, r * 0.6, 0, r * 0.7); s.quadraticCurveTo(-r * 1.1, r * 0.6, 0, -r * 0.8); s.fill(); break;
      case 'lamp': s.fillStyle = '#e8b83e'; s.arc(0, 0, r * 0.55, 0, 7); s.fill(); s.stroke(); break;
      case 'bell': s.fillStyle = '#b9543f'; s.arc(0, 0, r * 0.65, Math.PI, 0); s.lineTo(r * 0.8, r * 0.5); s.lineTo(-r * 0.8, r * 0.5); s.closePath(); s.fill(); s.stroke(); break;
      case 'cross': s.strokeStyle = '#4c8a76'; s.lineWidth *= 2.4; s.moveTo(-r * 0.6, 0); s.lineTo(r * 0.6, 0); s.moveTo(0, -r * 0.6); s.lineTo(0, r * 0.6); s.stroke(); break;
      case 'book': s.moveTo(0, -r * 0.4); s.lineTo(0, r * 0.5); s.moveTo(0, -r * 0.4); s.quadraticCurveTo(-r * 0.5, -r * 0.8, -r * 0.8, -r * 0.3); s.lineTo(-r * 0.8, r * 0.5); s.lineTo(r * 0.8, r * 0.5); s.lineTo(r * 0.8, -r * 0.3); s.quadraticCurveTo(r * 0.5, -r * 0.8, 0, -r * 0.4); s.stroke(); break;
      case 'tree': for (const [a, q] of [[-6, -5], [6, -4], [-4, 6], [7, 7]]) { s.beginPath(); s.fillStyle = '#7fa56a'; s.arc(a, q, 4.6, 0, 7); s.fill(); s.stroke(); } break;
      case 'note': s.arc(-r * 0.2, r * 0.4, r * 0.26, 0, 7); s.moveTo(r * 0.06, r * 0.4); s.lineTo(r * 0.06, -r * 0.7); s.lineTo(r * 0.55, -r * 0.4); s.stroke(); break;
      case 'anchor': s.moveTo(0, -r * 0.8); s.lineTo(0, r * 0.7); s.moveTo(-r * 0.45, -r * 0.35); s.lineTo(r * 0.45, -r * 0.35); s.moveTo(-r * 0.7, r * 0.15); s.quadraticCurveTo(0, r * 1.2, r * 0.7, r * 0.15); s.stroke(); break;
    }
    s.restore();
  }
  private tile(c: City, i: number): void {
    const [x, y] = xy(i), X = x * P, Y = y * P, k = c.kind[i];
    this.ground(c, i, X, Y);
    if (isRoad(k)) this.road(c, i, X, Y); else if (isPlot(k)) this.plot(c, i, X, Y);
    else if (k === WALL) { this.s.fillStyle = '#b3aa98'; this.s.fillRect(X + 3, Y + 3, P - 6, P - 6); this.s.strokeStyle = INK; this.s.lineWidth = 1.2; this.s.strokeRect(X + 3, Y + 3, P - 6, P - 6); this.line(X + 3, Y + P / 2, X + P - 3, Y + P / 2, 0.8); this.line(X + P / 2, Y + 3, X + P / 2, Y + P / 2, 0.8); this.line(X + 9, Y + P / 2, X + 9, Y + P - 3, 0.8); }
    if (c.flood[i] && c.elev[i] !== SEA) { this.s.fillStyle = 'rgba(95,150,160,.6)'; this.s.fillRect(X, Y, P, P); }
  }
  private flush(c: City): void {
    if (!c.dirty.size) return;
    const big = new Set<number>();
    for (const i of c.dirty) { this.tile(c, i); if (c.kind[i] === BUILDING) big.add(c.own[i]); }
    for (const o of big) { for (const t of c.footprint(o, BUILDINGS[c.type[o]]!.size)!) this.tile(c, t); this.building(c, o); if (c.flood[o]) { const [x, y] = xy(o), z = BUILDINGS[c.type[o]]!.size * P; this.s.fillStyle = 'rgba(95,150,160,.5)'; this.s.fillRect(x * P, y * P, z, z); } }
    c.dirty.clear();
  }
  repaint(c: City): void { this.reset(c); for (let i = 0; i < N; i++) if (c.own[i] === i) this.building(c, i); }

  private overlay(c: City): void {
    if (this.tintDay === c.day && this.tintView === this.view) return;
    this.tintDay = c.day; this.tintView = this.view;
    const t = this.tint.getContext('2d')!, im = t.createImageData(W, H), v = this.view;
    for (let i = 0; i < N; i++) {
      let r = 0, g = 0, b = 0, a = 0; const k = c.kind[i], used = isPlot(k) || k === BUILDING;
      const heat = (q: number) => { q = Math.max(0, Math.min(1, q)); r = q < 0.5 ? 80 + q * 300 : 225; g = q < 0.5 ? 165 : 165 - (q - 0.5) * 250; b = 75; a = 200; };
      if (v === 'power' || v === 'water') { if (used) { const on = v === 'power' ? c.powered[i] : c.watered[i]; [r, g, b, a] = on ? (v === 'power' ? [240, 190, 50, 205] : [70, 140, 200, 205]) : [205, 60, 45, 215]; } }
      else if (v === 'traffic') { if (isRoad(k)) { heat(c.traffic[i] / 1.4); a = 235; } }
      else if (v === 'smoke') { r = 70; g = 52; b = 48; a = Math.min(225, c.smoke[i] * 5); }
      else if (v === 'crime') { if (c.lvl[i]) heat(c.crime[i] / 65); }
      else if (v === 'value') { if (c.elev[i] !== SEA) heat(1 - (c.value[i] - 15) / 65); a *= 0.8; }
      else if ((SERVICES as string[]).includes(v)) { r = 60; g = 120; b = 150; a = Math.min(190, c.cover[v as Service][i] * 180); }
      im.data.set([r, g, b, a], i * 4);
    }
    t.putImageData(im, 0, 0);
  }

  draw(c: City, now: number, dt: number, ghost: { tiles: number[]; ok: boolean; size?: number } | null, pick: number, still: boolean): void {
    this.flush(c);
    const g = this.g, cv = this.canvas, ratio = Math.min(2, window.devicePixelRatio || 1), cw = cv.clientWidth, ch = cv.clientHeight;
    if (cv.width !== Math.round(cw * ratio) || cv.height !== Math.round(ch * ratio)) { cv.width = Math.round(cw * ratio); cv.height = Math.round(ch * ratio); }
    const { x, y, z } = this.cam;
    g.setTransform(ratio, 0, 0, ratio, 0, 0); g.fillStyle = '#cfc4a4'; g.fillRect(0, 0, cw, ch);
    g.setTransform(ratio * z, 0, 0, ratio * z, ratio * (cw / 2 - x * z), ratio * (ch / 2 - y * z));
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(this.sheet, 0, 0, W, H);
    g.strokeStyle = INK; g.lineWidth = 0.15; g.strokeRect(-0.2, -0.2, W + 0.4, H + 0.4);
    if (!still) this.life(c, g, dt);
    if (this.view) { g.fillStyle = 'rgba(245,238,218,.55)'; g.fillRect(0, 0, W, H); this.overlay(c); g.imageSmoothingEnabled = false; g.drawImage(this.tint, 0, 0, W, H); }
    for (let i = 0; i < N; i++) {
      const [a, b] = xy(i);
      if (c.fire[i]) for (let n = 0; n < 3; n++) { g.fillStyle = ['#d8472b', '#ee8a2c', '#f6cf57'][n]; g.beginPath(); g.arc(a + 0.5 + Math.sin(now / 130 + i + n) * 0.1, b + 0.55 - n * 0.12, 0.42 - n * 0.12 + Math.sin(now / 90 + n * 2 + i) * 0.04, 0, 7); g.fill(); }
      const smoky = !this.view && ((c.own[i] === i && c.type[i] === 3) || (c.kind[i] === YARDS && c.lvl[i] > 3 && i % 3 === 0));
      if (smoky && z > 9) for (let n = 0; n < 3; n++) { const t = (now / 2600 + n / 3 + rnd(i, 1)) % 1; g.fillStyle = `rgba(85,75,70,${0.35 * (1 - t)})`; g.beginPath(); g.arc(a + 0.9 + t * 0.9, b + 0.4 - t * 1.1, 0.12 + t * 0.35, 0, 7); g.fill(); }
      if (!this.view && z > 13 && isPlot(c.kind[i]) && c.net[i] >= 0 && !c.powered[i] && now % 1400 < 900) { g.fillStyle = '#c23a2c'; g.beginPath(); g.moveTo(a + 0.55, b + 0.2); g.lineTo(a + 0.32, b + 0.55); g.lineTo(a + 0.48, b + 0.55); g.lineTo(a + 0.42, b + 0.82); g.lineTo(a + 0.7, b + 0.45); g.lineTo(a + 0.53, b + 0.45); g.fill(); }
    }
    if (ghost) for (const i of ghost.tiles) { const [a, b] = xy(i), q = ghost.size ?? 1; g.fillStyle = ghost.ok ? 'rgba(60,130,110,.45)' : 'rgba(195,60,45,.45)'; g.fillRect(a, b, q, q); }
    if (pick >= 0) { const o = c.own[pick] >= 0 ? c.own[pick] : pick, [a, b] = xy(o), q = c.own[pick] >= 0 ? BUILDINGS[c.type[pick]]!.size : 1; g.strokeStyle = '#c23a2c'; g.lineWidth = 0.12; g.strokeRect(a, b, q, q); }
    if (c.fog) { g.setTransform(ratio, 0, 0, ratio, 0, 0); g.fillStyle = `rgba(228,230,224,${Math.min(0.5, c.fog / 14)})`; g.fillRect(0, 0, cw, ch); }
  }
  private life(c: City, g: CanvasRenderingContext2D, dt: number): void {
    if (this.view) return;
    const want = Math.min(110, Math.floor(c.pop / 60));
    for (let n = 0; n < 6 && this.carts.length < want; n++) { const i = Math.floor(Math.random() * N); if (isRoad(c.kind[i]) && c.traffic[i] > 0.05) this.carts.push({ i, j: i, t: 1, c: ['#8c3f32', '#33576b', '#6a5a2f', '#3d3a34'][n % 4] }); }
    this.carts = this.carts.filter((k) => {
      k.t += dt * 1.6 / (1 + Math.max(0, c.traffic[k.i] - 0.6));
      if (k.t >= 1) {
        const from = k.i; k.i = k.j; k.t = 0;
        const next = [1, -1, W, -W].map((d) => step(k.i, d)).filter((j) => j >= 0 && isRoad(c.kind[j]) && j !== from);
        k.j = next.length ? next[Math.floor(Math.random() * next.length)] : from;
        if (!isRoad(c.kind[k.i]) || !isRoad(c.kind[k.j]) || Math.random() < 0.02 || this.carts.length > want + 5) return false;
      }
      const [a, b] = xy(k.i), [p, q] = xy(k.j), dx = p - a, dy = q - b, X = a + dx * k.t + 0.5 - dy * 0.11, Y = b + dy * k.t + 0.5 + dx * 0.11;
      g.fillStyle = k.c; if (dx) g.fillRect(X - 0.13, Y - 0.07, 0.26, 0.14); else g.fillRect(X - 0.07, Y - 0.13, 0.14, 0.26);
      return true;
    });
    const fleet = c.fog ? 0 : 3 + Math.min(6, Math.floor(c.exports / 200));
    for (let n = 0; n < 8 && this.boats.length < fleet; n++) { const i = Math.floor(Math.random() * N); if (c.elev[i] === SEA && c.kind[i] === EMPTY) { const [a, b] = xy(i); this.boats.push({ x: a + 0.5, y: b + 0.5, a: Math.random() * 6 }); } }
    if (this.boats.length > fleet) this.boats.length = fleet;
    for (const b of this.boats) {
      const X = b.x + Math.cos(b.a) * dt * 0.5, Y = b.y + Math.sin(b.a) * dt * 0.5, L = Math.floor(b.y + Math.sin(b.a) * 0.7) * W + Math.floor(b.x + Math.cos(b.a) * 0.7);
      if (X > 0.7 && Y > 0.7 && X < W - 0.7 && Y < H - 0.7 && c.elev[L] === SEA && c.kind[L] !== LANE && c.kind[L] !== AVENUE) { b.x = X; b.y = Y; b.a += (Math.random() - 0.5) * dt; } else b.a += dt * 2;
      g.save(); g.translate(b.x, b.y); g.rotate(b.a); g.fillStyle = '#7a5637'; g.strokeStyle = INK; g.lineWidth = 0.04;
      g.beginPath(); g.moveTo(0.42, 0); g.quadraticCurveTo(0.1, 0.24, -0.35, 0.14); g.lineTo(-0.35, -0.14); g.quadraticCurveTo(0.1, -0.24, 0.42, 0); g.fill(); g.stroke();
      g.fillStyle = '#f7f0dc'; g.beginPath(); g.moveTo(0.12, -0.32); g.quadraticCurveTo(0.3, 0, 0.12, 0.32); g.lineTo(0.02, 0); g.fill(); g.stroke(); g.restore();
    }
  }
}
