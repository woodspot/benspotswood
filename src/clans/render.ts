// Critter Clans: drawing the world on a canvas.
import { BKind, BUILDINGS, LOST, PLAYER, TILE, UNITS, WILD } from './data';
import { BUSH, BUSH_FOOD, GRASS, ROCK, TREE, WATER, mulberryHash } from './map';
import { Bld, Ent, State, Unit, bMaxHp, maxHp, rad, visibleTo0 } from './sim';

export interface Cam { x: number; y: number; z: number }
export interface Ghost { kind: BKind; tx: number; ty: number; ok: boolean }
export interface Ping { x: number; y: number; t: number; color: string }
export interface View {
  cam: Cam;
  w: number;
  h: number;
  sel: Set<number>;
  box: { x0: number; y0: number; x1: number; y1: number } | null;
  ghost: Ghost | null;
  pings: Ping[];
  alpha: number;
  hover: Ent | null;
}

const EMOJI_FONT = '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';
const glyphs = new Map<string, HTMLCanvasElement>();
export function glyph(icon: string, px: number): HTMLCanvasElement {
  const key = icon + px;
  let c = glyphs.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  const n = Math.ceil(px * 1.35);
  c.width = c.height = n;
  const g = c.getContext('2d')!;
  g.font = `${px}px ${EMOJI_FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(icon, n / 2, n / 2 + px * 0.06);
  glyphs.set(key, c);
  return c;
}

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

export class Renderer {
  private g: CanvasRenderingContext2D;
  private ground: HTMLCanvasElement | null = null;
  private groundFor: unknown = null;
  private fog: HTMLCanvasElement = document.createElement('canvas');
  private fogImg: ImageData | null = null;
  private trees: HTMLCanvasElement[] = [];
  private bushes: HTMLCanvasElement[] = [];
  private miniBase: HTMLCanvasElement = document.createElement('canvas');
  dpr = 1;

  constructor(private canvas: HTMLCanvasElement, private mini: HTMLCanvasElement) {
    this.g = canvas.getContext('2d')!;
    for (let i = 0; i < 3; i++) this.trees.push(this.makeTree(i));
    for (let i = 0; i < 4; i++) this.bushes.push(this.makeBush(i));
  }

  private makeTree(v: number): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = 56; c.height = 64;
    const g = c.getContext('2d')!;
    g.fillStyle = 'rgba(0,0,0,0.22)';
    g.beginPath(); g.ellipse(28, 54, 18, 7, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#6b4a2b';
    g.fillRect(25, 36, 6, 18);
    const greens = [['#2f6b34', '#3f8a40', '#57a84f'], ['#2a5f3a', '#367a48', '#4c9a5a'], ['#3a6b2a', '#4d8a35', '#69a845']][v];
    const blobs = [[28, 26, 17], [17, 32, 11], [39, 32, 11], [28, 16, 11]];
    for (const [k, col] of greens.entries()) {
      g.fillStyle = col;
      for (const [x, y, r] of blobs) {
        g.beginPath();
        g.arc(x - k * 1.5, y - k * 2.5, r - k * 3.2, 0, Math.PI * 2);
        g.fill();
      }
    }
    return c;
  }
  private makeBush(v: number): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = 40; c.height = 40;
    const g = c.getContext('2d')!;
    g.fillStyle = 'rgba(0,0,0,0.2)';
    g.beginPath(); g.ellipse(20, 32, 15, 5, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#3c7d3a';
    for (const [x, y, r] of [[13, 22, 9], [27, 22, 9], [20, 15, 10], [20, 25, 10]]) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#56a24c';
    for (const [x, y, r] of [[16, 15, 5], [25, 17, 4]]) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
    // v = how many berries are left (3 = full).
    const berries = [[12, 20], [22, 13], [28, 24], [17, 27], [25, 19], [14, 14], [30, 17], [20, 22]];
    const n = [0, 3, 5, 8][v];
    for (let i = 0; i < n; i++) {
      const [x, y] = berries[i];
      g.fillStyle = '#d6264a'; g.beginPath(); g.arc(x, y, 3.2, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ff9aaa'; g.beginPath(); g.arc(x - 1, y - 1, 1, 0, Math.PI * 2); g.fill();
    }
    return c;
  }

  /** Grass, water and rock, drawn once per map (and again when buildings or trees change only the minimap needs it). */
  private makeGround(s: State) {
    const { w, h, t } = s.map;
    const c = document.createElement('canvas');
    c.width = w * TILE;
    c.height = h * TILE;
    const g = c.getContext('2d')!;
    const rnd = mulberryHash(s.map.seed);
    // Soft patches of lighter and darker grass, blended so no tile edges show.
    g.fillStyle = '#62a046';
    g.fillRect(0, 0, c.width, c.height);
    for (let pass = 0; pass < 2; pass++) {
      const step = pass ? 2 : 5;
      for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
        const r = rnd(x + pass * 77, y);
        const jx = rnd(y, x + 3) * step * TILE, jy = rnd(x + 9, y) * step * TILE;
        const rad = (pass ? 30 : 90) + r * (pass ? 20 : 60);
        const grad = g.createRadialGradient(x * TILE + jx, y * TILE + jy, 0, x * TILE + jx, y * TILE + jy, rad);
        const col = r > 0.5 ? `rgba(130,185,85,${(r - 0.5) * (pass ? 0.22 : 0.3)})` : `rgba(45,95,35,${(0.5 - r) * (pass ? 0.2 : 0.28)})`;
        grad.addColorStop(0, col);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grad;
        g.fillRect(x * TILE + jx - rad, y * TILE + jy - rad, rad * 2, rad * 2);
      }
    }
    // Grass tufts and the odd flower.
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const r = rnd(x + 999, y);
      if (r < 0.35) {
        g.strokeStyle = 'rgba(40,80,30,0.45)';
        g.lineWidth = 1.5;
        const px = x * TILE + r * 60 % 28 + 2, py = y * TILE + (r * 97) % 26 + 4;
        g.beginPath(); g.moveTo(px, py); g.lineTo(px - 2, py - 5); g.moveTo(px + 2, py); g.lineTo(px + 3, py - 6); g.stroke();
      } else if (r > 0.97) {
        g.fillStyle = r > 0.985 ? '#fff6a0' : '#f4b6e0';
        g.beginPath(); g.arc(x * TILE + 10 + r * 10, y * TILE + 14, 2.4, 0, Math.PI * 2); g.fill();
      }
    }
    const blob = (kind: number, base: string, edge: string, hi: string) => {
      g.fillStyle = edge;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (t[y * w + x] === kind) { g.beginPath(); g.arc(x * TILE + 16, y * TILE + 16, 22, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = base;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (t[y * w + x] === kind) { g.beginPath(); g.arc(x * TILE + 16, y * TILE + 16, 18, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = hi;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (t[y * w + x] === kind && rnd(x, y + 5) > 0.82) {
        g.beginPath(); g.ellipse(x * TILE + 4 + rnd(x, y) * 24, y * TILE + 6 + rnd(y, x) * 20, kind === WATER ? 7 : 5, kind === WATER ? 1.6 : 3, 0, 0, Math.PI * 2); g.fill();
      }
    };
    blob(WATER, '#3b7fc4', '#c9b98a', 'rgba(255,255,255,0.22)');
    blob(ROCK, '#8a8578', '#5e5a52', '#a8a395');
    this.ground = c;
    this.groundFor = s.map;
  }

  private makeMini(s: State) {
    const { w, h, t } = s.map;
    const c = this.miniBase;
    c.width = w; c.height = h;
    const g = c.getContext('2d')!;
    const img = g.createImageData(w, h);
    const col: Record<number, number[]> = { [GRASS]: [96, 150, 70], [WATER]: [59, 127, 196], [ROCK]: [130, 126, 116], [TREE]: [40, 95, 45], [BUSH]: [170, 60, 80] };
    for (let i = 0; i < w * h; i++) {
      const c2 = col[t[i]] ?? col[GRASS];
      img.data[i * 4] = c2[0]; img.data[i * 4 + 1] = c2[1]; img.data[i * 4 + 2] = c2[2]; img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }

  private updateFog(s: State) {
    const { w, h } = s.map;
    if (this.fog.width !== w || this.fog.height !== h || !this.fogImg) {
      this.fog.width = w; this.fog.height = h;
      this.fogImg = this.fog.getContext('2d')!.createImageData(w, h);
    }
    const d = this.fogImg.data;
    for (let i = 0; i < w * h; i++) {
      const v = s.revealAll ? 2 : s.vis[i];
      d[i * 4] = 8; d[i * 4 + 1] = 10; d[i * 4 + 2] = 16;
      d[i * 4 + 3] = v === 2 ? 0 : v === 1 ? 120 : 250;
    }
    this.fog.getContext('2d')!.putImageData(this.fogImg, 0, 0);
  }

  resize(w: number, h: number) {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
  }

  draw(s: State, v: View) {
    const g = this.g;
    if (this.groundFor !== s.map) { this.makeGround(s); this.makeMini(s); s.mapDirty = false; }
    if (s.mapDirty) { this.makeMini(s); s.mapDirty = false; }
    this.updateFog(s);
    const { cam } = v;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.fillStyle = '#0b0d10';
    g.fillRect(0, 0, v.w, v.h);
    g.setTransform(this.dpr * cam.z, 0, 0, this.dpr * cam.z, -cam.x * cam.z * this.dpr, -cam.y * cam.z * this.dpr);
    const vx0 = cam.x, vy0 = cam.y, vx1 = cam.x + v.w / cam.z, vy1 = cam.y + v.h / cam.z;
    g.imageSmoothingEnabled = true;
    // Only the part of the ground that's on screen.
    const sx = Math.max(0, Math.floor(vx0)), sy = Math.max(0, Math.floor(vy0));
    const sw = Math.min(this.ground!.width, Math.ceil(vx1)) - sx, sh = Math.min(this.ground!.height, Math.ceil(vy1)) - sy;
    if (sw > 0 && sh > 0) g.drawImage(this.ground!, sx, sy, sw, sh, sx, sy, sw, sh);

    const { w, t, amt } = s.map;
    const tx0 = Math.max(0, Math.floor(vx0 / TILE) - 1), tx1 = Math.min(s.map.w - 1, Math.ceil(vx1 / TILE) + 1);
    const ty0 = Math.max(0, Math.floor(vy0 / TILE) - 1), ty1 = Math.min(s.map.h - 1, Math.ceil(vy1 / TILE) + 2);

    // Everything that stands up, drawn top to bottom so nearer things overlap.
    type Item = { y: number; f: () => void };
    const items: Item[] = [];
    for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) {
      const k = t[y * w + x];
      if (k === TREE) {
        const img = this.trees[(x * 7 + y * 13) % 3];
        items.push({ y: y * TILE + 30, f: () => g.drawImage(img, x * TILE - 12, y * TILE - 30) });
      } else if (k === BUSH) {
        const a = amt[y * w + x];
        const img = this.bushes[a > BUSH_FOOD * 0.6 ? 3 : a > BUSH_FOOD * 0.3 ? 2 : a > 0 ? 1 : 0];
        items.push({ y: y * TILE + 24, f: () => g.drawImage(img, x * TILE - 4, y * TILE - 6) });
      }
    }
    for (const b of s.blds) {
      if (b.x < vx0 - 120 || b.x > vx1 + 120 || b.y < vy0 - 120 || b.y > vy1 + 140) continue;
      if (b.team !== PLAYER && !b.seen && !s.revealAll) continue;
      items.push({ y: b.y + b.size * 16 - 4, f: () => this.drawBld(s, b, v) });
    }
    for (const u of s.units) {
      const x = u.px + (u.x - u.px) * v.alpha, y = u.py + (u.y - u.py) * v.alpha;
      if (x < vx0 - 40 || x > vx1 + 40 || y < vy0 - 40 || y > vy1 + 40) continue;
      if (u.team !== PLAYER && !visibleTo0(s, u.x, u.y)) continue;
      items.push({ y, f: () => this.drawUnit(s, u, x, y, v) });
    }
    // Selection rings go under everything.
    for (const id of v.sel) {
      const e = s.byId.get(id);
      if (!e || e.dead) continue;
      const col = e.team === PLAYER ? '#7dff8a' : e.team === WILD || e.team === LOST ? '#ffe27a' : '#ff6b6b';
      g.strokeStyle = col;
      g.lineWidth = 2;
      if (e.unit) {
        const x = e.px + (e.x - e.px) * v.alpha, y = e.py + (e.y - e.py) * v.alpha;
        g.beginPath(); g.ellipse(x, y + rad(e) * 0.55, rad(e) + 4, (rad(e) + 4) * 0.5, 0, 0, Math.PI * 2); g.stroke();
      } else {
        g.beginPath(); g.ellipse(e.x, e.y + e.size * 6, e.size * 19, e.size * 11, 0, 0, Math.PI * 2); g.stroke();
        if (e.rally && e.team === PLAYER) {
          g.setLineDash([5, 5]);
          g.strokeStyle = 'rgba(125,255,138,0.7)';
          g.beginPath(); g.moveTo(e.x, e.y); g.lineTo(e.rally.x, e.rally.y); g.stroke();
          g.setLineDash([]);
          g.drawImage(glyph('🚩', 22), e.rally.x - 8, e.rally.y - 26);
        }
      }
    }
    items.sort((a, b) => a.y - b.y);
    for (const it of items) it.f();

    // Acorns in flight.
    g.fillStyle = '#7a4a1e';
    for (const sh of s.shots) {
      if (!visibleTo0(s, sh.x, sh.y)) continue;
      const tgt = s.byId.get(sh.target);
      const total = tgt ? Math.hypot(tgt.x - sh.sx, tgt.y - sh.sy) : 1;
      const done = tgt ? 1 - Math.hypot(tgt.x - sh.x, tgt.y - sh.y) / (total || 1) : 1;
      const arc = Math.sin(Math.max(0, Math.min(1, done)) * Math.PI) * Math.min(40, total * 0.2);
      g.beginPath(); g.ellipse(sh.x, sh.y - arc, 4, 3.2, 0, 0, Math.PI * 2); g.fill();
    }

    for (const f of s.fx) {
      const k = f.t / f.life;
      if (!visibleTo0(s, f.x, f.y)) continue;
      g.globalAlpha = 1 - k;
      if (f.kind === 'puff') {
        g.fillStyle = '#e8e2d0';
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const r = (f.r ?? 16) * (0.4 + k);
          g.beginPath(); g.arc(f.x + Math.cos(a) * r * 0.6, f.y + Math.sin(a) * r * 0.4 - k * 14, r * 0.45, 0, Math.PI * 2); g.fill();
        }
      } else if (f.kind === 'hit') {
        g.strokeStyle = '#fff2b0';
        g.lineWidth = 2;
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2 + 0.6;
          g.beginPath(); g.moveTo(f.x + Math.cos(a) * 4, f.y + Math.sin(a) * 4); g.lineTo(f.x + Math.cos(a) * (8 + k * 8), f.y + Math.sin(a) * (8 + k * 8)); g.stroke();
        }
      } else if (f.kind === 'ring') {
        g.strokeStyle = f.color ?? '#fff';
        g.lineWidth = 4 * (1 - k) + 1;
        g.beginPath(); g.arc(f.x, f.y, (f.r ?? 40) * (0.3 + k * 0.7), 0, Math.PI * 2); g.stroke();
      } else if (f.kind === 'dust') {
        g.fillStyle = '#9a7a4a';
        for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(f.x + (i - 2) * 6, f.y - k * 10 + (i % 2) * 4, 4 * (1 - k) + 1, 0, Math.PI * 2); g.fill(); }
      } else if (f.kind === 'text') {
        g.font = 'bold 13px system-ui, sans-serif';
        g.textAlign = 'center';
        g.fillStyle = '#000';
        g.fillText(f.text ?? '', f.x + 1, f.y - k * 22 + 1);
        g.fillStyle = f.color ?? '#fff';
        g.fillText(f.text ?? '', f.x, f.y - k * 22);
      }
      g.globalAlpha = 1;
    }

    // Fog of war.
    g.imageSmoothingEnabled = true;
    g.drawImage(this.fog, 0, 0, s.map.w, s.map.h, -TILE / 2, -TILE / 2, s.map.w * TILE + TILE, s.map.h * TILE + TILE);

    // Order markers.
    for (const p of v.pings) {
      const k = p.t / 0.6;
      g.strokeStyle = p.color;
      g.globalAlpha = 1 - k;
      g.lineWidth = 2;
      g.beginPath(); g.ellipse(p.x, p.y, 14 * (1 - k * 0.6), 7 * (1 - k * 0.6), 0, 0, Math.PI * 2); g.stroke();
      g.globalAlpha = 1;
    }

    // Placing a building.
    if (v.ghost) {
      const d = BUILDINGS[v.ghost.kind];
      g.globalAlpha = 0.55;
      g.fillStyle = v.ghost.ok ? '#6dff7a' : '#ff5a5a';
      g.fillRect(v.ghost.tx * TILE, v.ghost.ty * TILE, d.size * TILE, d.size * TILE);
      g.globalAlpha = 0.9;
      const gl = glyph(d.icon, d.size * 14);
      g.drawImage(gl, v.ghost.tx * TILE + (d.size * TILE - gl.width) / 2, v.ghost.ty * TILE + (d.size * TILE - gl.height) / 2);
      g.globalAlpha = 1;
      if (d.range) {
        g.strokeStyle = 'rgba(255,255,255,0.4)';
        g.beginPath(); g.arc((v.ghost.tx + d.size / 2) * TILE, (v.ghost.ty + d.size / 2) * TILE, d.range, 0, Math.PI * 2); g.stroke();
      }
    }

    // Drag box (screen space).
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (v.box) {
      const { x0, y0, x1, y1 } = v.box;
      g.strokeStyle = '#7dff8a';
      g.fillStyle = 'rgba(125,255,138,0.12)';
      g.lineWidth = 1.5;
      g.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
      g.strokeRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
    }
  }

  private bar(x: number, y: number, w: number, k: number, col?: string) {
    const g = this.g;
    g.fillStyle = 'rgba(0,0,0,0.65)';
    g.fillRect(x - w / 2 - 1, y - 1, w + 2, 5);
    g.fillStyle = col ?? (k > 0.6 ? '#5ee06a' : k > 0.3 ? '#f2c94c' : '#ef5350');
    g.fillRect(x - w / 2, y, w * Math.max(0, k), 3);
  }

  private drawUnit(s: State, u: Unit, x: number, y: number, v: View) {
    const g = this.g;
    const d = UNITS[u.kind];
    const r = d.r;
    const moving = Math.hypot(u.x - u.px, u.y - u.py) > 0.2;
    const bob = moving ? Math.abs(Math.sin(s.time * 14 + u.id)) * 2.5 : 0;
    const lunge = u.swing > 0 ? Math.sin((u.swing / 0.2) * Math.PI) * 5 * u.face : 0;
    const team = s.players[u.team].color;
    // Shadow and team disc.
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.beginPath(); g.ellipse(x, y + r * 0.6, r * 0.95, r * 0.42, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = team;
    g.globalAlpha = 0.85;
    g.beginPath(); g.ellipse(x, y + r * 0.55, r * 0.8, r * 0.34, 0, 0, Math.PI * 2); g.fill();
    g.globalAlpha = 1;
    if (u.buff > s.time) {
      g.strokeStyle = 'rgba(255,213,74,0.8)';
      g.lineWidth = 2;
      g.beginPath(); g.arc(x, y - 2, r + 4 + Math.sin(s.time * 8) * 1.5, 0, Math.PI * 2); g.stroke();
    }
    const size = Math.round(r * 2.3);
    const img = glyph(d.icon, size);
    g.save();
    g.translate(x + lunge, y - bob - 2);
    // Emoji critters face left: flip them to face where they're going.
    if (u.face > 0) g.scale(-1, 1);
    g.drawImage(img, -img.width / 2, -img.height / 2 - 2);
    g.restore();
    if (u.flash > 0) {
      g.globalAlpha = u.flash / 0.15 * 0.5;
      g.fillStyle = '#fff';
      g.beginPath(); g.arc(x, y - 2, r, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 1;
    }
    if (u.carry > 0) {
      g.fillStyle = u.carryRes === 'food' ? '#d6264a' : '#8a5a2b';
      g.strokeStyle = 'rgba(0,0,0,0.5)';
      g.lineWidth = 1;
      if (u.carryRes === 'food') { g.beginPath(); g.arc(x + r * 0.7, y - r * 0.2, 3.5, 0, Math.PI * 2); g.fill(); g.stroke(); }
      else { g.fillRect(x + r * 0.3, y - r * 0.4, 9, 4); g.strokeRect(x + r * 0.3, y - r * 0.4, 9, 4); }
    }
    if (u.kind === 'fox') {
      g.drawImage(glyph('⭐', 10), x - 7, y - r - 22);
      g.font = 'bold 10px system-ui, sans-serif';
      g.fillStyle = '#ffd54a';
      g.textAlign = 'left';
      g.fillText(String(u.level), x + 4, y - r - 10);
    }
    const mh = maxHp(u);
    if (v.sel.has(u.id) || u.hp < mh || v.hover === u) this.bar(x, y - r - 8, r * 2 + 4, u.hp / mh);
  }

  private drawBld(s: State, b: Bld, v: View) {
    const g = this.g;
    const d = BUILDINGS[b.kind];
    const n = b.size * TILE;
    const x0 = b.tx * TILE, y0 = b.ty * TILE;
    const team = s.players[b.team].color;
    g.globalAlpha = b.done ? 1 : 0.55 + 0.45 * (b.progress / d.time);
    // Shadow.
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.beginPath(); g.ellipse(b.x + 4, y0 + n - 6, n * 0.5, n * 0.2, 0, 0, Math.PI * 2); g.fill();
    const roof = d.roof;
    if (b.kind === 'hall') {
      // A grassy mound with a round door and little windows.
      const base = y0 + n * 0.92;
      const dome = () => {
        g.beginPath();
        g.moveTo(x0 + 2, base);
        g.bezierCurveTo(x0 + 2, base - n * 1.05, x0 + n - 2, base - n * 1.05, x0 + n - 2, base);
        g.closePath();
      };
      dome();
      g.fillStyle = '#7a5434';
      g.fill();
      g.save();
      dome();
      g.clip();
      g.fillStyle = '#5f9a45';
      g.beginPath();
      g.moveTo(x0, base - n * 0.5);
      for (let i = 0; i <= 8; i++) g.lineTo(x0 + (n * i) / 8, base - n * 0.5 + (i % 2 ? 7 : 0));
      g.lineTo(x0 + n, y0 - 10);
      g.lineTo(x0, y0 - 10);
      g.closePath();
      g.fill();
      g.fillStyle = '#7ab85a';
      g.beginPath(); g.ellipse(b.x - n * 0.12, base - n * 0.68, n * 0.16, n * 0.06, 0, 0, Math.PI * 2); g.fill();
      g.restore();
      g.fillStyle = '#2e1c10';
      g.beginPath(); g.arc(b.x, base, n * 0.17, Math.PI, 0); g.fill();
      g.strokeStyle = '#d9b36a'; g.lineWidth = 3;
      g.beginPath(); g.arc(b.x, base, n * 0.17, Math.PI, 0); g.stroke();
      for (const sx of [-1, 1]) {
        g.fillStyle = '#fbe9a0';
        g.beginPath(); g.arc(b.x + sx * n * 0.3, base - n * 0.2, 6, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#5c3d24'; g.lineWidth = 2; g.stroke();
      }
    } else if (b.kind === 'den' || b.kind === 'camp') {
      // A tent.
      g.fillStyle = shade(roof, -0.1);
      g.beginPath(); g.moveTo(b.x, y0 + 4); g.lineTo(x0 + n - 4, y0 + n - 6); g.lineTo(x0 + 4, y0 + n - 6); g.closePath(); g.fill();
      g.fillStyle = shade(roof, 0.2);
      g.beginPath(); g.moveTo(b.x, y0 + 4); g.lineTo(b.x + n * 0.12, y0 + n - 6); g.lineTo(x0 + 4, y0 + n - 6); g.closePath(); g.fill();
      g.fillStyle = '#2a1a10';
      g.beginPath(); g.moveTo(b.x, y0 + n * 0.5); g.lineTo(b.x + n * 0.14, y0 + n - 6); g.lineTo(b.x - n * 0.14, y0 + n - 6); g.closePath(); g.fill();
    } else if (b.kind === 'tower') {
      g.fillStyle = '#6b4a2b';
      g.fillRect(b.x - 6, y0 + n * 0.3, 12, n * 0.62);
      g.fillStyle = '#c9a36a';
      g.fillRect(b.x - n * 0.38, y0 + n * 0.32, n * 0.76, 8);
      for (const [ox, oy, r] of [[0, 0.18, 0.3], [-0.2, 0.28, 0.2], [0.2, 0.28, 0.2]]) {
        g.fillStyle = '#3f7a46';
        g.beginPath(); g.arc(b.x + ox * n, y0 + oy * n, r * n, 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = '#57a84f';
      g.beginPath(); g.arc(b.x - 4, y0 + n * 0.12, n * 0.14, 0, Math.PI * 2); g.fill();
    } else {
      // A little house: walls and a sloped roof.
      g.fillStyle = b.kind === 'store' ? '#b89a64' : '#e2cfa4';
      g.fillRect(x0 + 6, y0 + n * 0.42, n - 12, n * 0.5);
      g.fillStyle = shade(roof, -0.05);
      g.beginPath(); g.moveTo(x0 + 1, y0 + n * 0.46); g.lineTo(b.x, y0 + 3); g.lineTo(x0 + n - 1, y0 + n * 0.46); g.closePath(); g.fill();
      g.fillStyle = shade(roof, 0.18);
      g.beginPath(); g.moveTo(x0 + 1, y0 + n * 0.46); g.lineTo(b.x, y0 + 3); g.lineTo(b.x, y0 + n * 0.46); g.closePath(); g.fill();
      g.fillStyle = '#4a3020';
      g.fillRect(b.x - 6, y0 + n * 0.62, 12, n * 0.3);
    }
    // Team flag.
    const fx = b.kind === 'tower' ? b.x + n * 0.3 : b.kind === 'hall' ? b.x + 4 : x0 + n - 10, fy = y0 + (b.kind === 'hall' ? n * 0.02 - 14 : 2);
    g.fillStyle = '#4a3020';
    g.fillRect(fx, fy, 2, 16);
    g.fillStyle = team;
    g.beginPath(); g.moveTo(fx + 2, fy); g.lineTo(fx + 13, fy + 4); g.lineTo(fx + 2, fy + 8); g.closePath(); g.fill();
    // Icon badge.
    const gl = glyph(d.icon, Math.round(10 + b.size * 4));
    g.drawImage(gl, x0 + 2, y0 + n - gl.height + 2);
    g.globalAlpha = 1;
    if (!b.done) {
      g.strokeStyle = '#8a6a3a';
      g.lineWidth = 2;
      for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(x0 + (n * i) / 4, y0 + n * 0.2); g.lineTo(x0 + (n * i) / 4, y0 + n - 4); g.stroke(); }
      g.beginPath(); g.moveTo(x0 + 4, y0 + n * 0.55); g.lineTo(x0 + n - 4, y0 + n * 0.55); g.stroke();
      this.bar(b.x, y0 + n + 2, n * 0.8, b.progress / d.time, '#7ab8ff');
    }
    if (b.flash > 0) {
      g.globalAlpha = (b.flash / 0.15) * 0.25;
      g.fillStyle = '#fff';
      g.fillRect(x0 + 4, y0 + 4, n - 8, n - 8);
      g.globalAlpha = 1;
    }
    const mh = bMaxHp(b);
    if (v.sel.has(b.id) || b.hp < mh || v.hover === b) this.bar(b.x, y0 - 6, n * 0.8, b.hp / mh);
    if (b.queue.length && b.team === PLAYER) {
      const q = b.queue[0];
      this.bar(b.x, y0 + n + (b.done ? 2 : 8), n * 0.6, q.t / q.total, '#ffd54a');
    }
  }

  drawMini(s: State, v: View) {
    const m = this.mini;
    const g = m.getContext('2d')!;
    const W = m.width, H = m.height;
    const kx = W / s.map.w, ky = H / s.map.h;
    g.imageSmoothingEnabled = false;
    g.drawImage(this.miniBase, 0, 0, W, H);
    for (const b of s.blds) {
      if (b.team !== PLAYER && !b.seen && !s.revealAll) continue;
      g.fillStyle = s.players[b.team].color;
      g.fillRect(b.tx * kx, b.ty * ky, b.size * kx, b.size * ky);
    }
    for (const u of s.units) {
      if (u.team !== PLAYER && !visibleTo0(s, u.x, u.y)) continue;
      g.fillStyle = s.players[u.team].color;
      g.fillRect((u.x / TILE) * kx - 1.5, (u.y / TILE) * ky - 1.5, 3, 3);
    }
    g.imageSmoothingEnabled = true;
    g.drawImage(this.fog, 0, 0, W, H);
    g.strokeStyle = '#fff';
    g.lineWidth = 1;
    g.strokeRect((v.cam.x / TILE) * kx, (v.cam.y / TILE) * ky, (v.w / v.cam.z / TILE) * kx, (v.h / v.cam.z / TILE) * ky);
  }
}
