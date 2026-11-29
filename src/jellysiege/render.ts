// Drawing Jelly Siege on a canvas: the map (drawn once per size), towers, jellies and effects.
import { H, JELLY, PATH_W, TOWER, W, type JellyId, type MapDef, type TowerId } from './data';
import { DT, makePath, type GameEvent, type State, type Tower } from './sim';

const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';

interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; r: number }
interface Fx { kind: 'ring' | 'boom' | 'zap' | 'snipe' | 'clang' | 'text'; x: number; y: number; r: number; life: number; max: number; pts?: [number, number][]; x1?: number; y1?: number; text?: string }

export interface Ghost { kind: TowerId; x: number; y: number; ok: boolean }

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f)));
  return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`;
}

export class View {
  readonly ctx: CanvasRenderingContext2D;
  scale = 1;
  ox = 0;
  oy = 0;
  private dpr = 1;
  private bg: HTMLCanvasElement | null = null;
  private bgFor = '';
  private sprites = new Map<string, HTMLCanvasElement>();
  private parts: Particle[] = [];
  private fx: Fx[] = [];
  private time = 0;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  resize(): void {
    const r = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.max(1, Math.round(r.width * this.dpr));
    this.canvas.height = Math.max(1, Math.round(r.height * this.dpr));
    this.scale = Math.min(r.width / W, r.height / H);
    this.ox = (r.width - W * this.scale) / 2;
    this.oy = (r.height - H * this.scale) / 2;
    this.bg = null;
    this.sprites.clear();
  }

  toWorld(cx: number, cy: number): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect();
    return { x: (cx - r.left - this.ox) / this.scale, y: (cy - r.top - this.oy) / this.scale };
  }

  // ── Sprites ──────────────────────────────────────────────────

  private emoji(ch: string, size: number): HTMLCanvasElement {
    const px = Math.max(8, Math.round(size * this.scale * this.dpr));
    const key = `e${ch}${px}`;
    let c = this.sprites.get(key);
    if (!c) {
      c = document.createElement('canvas');
      c.width = c.height = Math.ceil(px * 1.3);
      const g = c.getContext('2d')!;
      g.font = `${px}px ${EMOJI_FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(ch, c.width / 2, c.height / 2 + px * 0.06);
      this.sprites.set(key, c);
    }
    return c;
  }

  /** A jelly, drawn once per size: a glossy dome with a face. */
  private jellySprite(kind: JellyId): HTMLCanvasElement {
    const def = JELLY[kind];
    const r = def.r * this.scale * this.dpr;
    const key = `j${kind}${Math.round(r * 10)}`;
    let c = this.sprites.get(key);
    if (c) return c;
    c = document.createElement('canvas');
    const pad = r * 0.6;
    c.width = c.height = Math.ceil(r * 2 + pad * 2);
    const g = c.getContext('2d')!;
    g.translate(c.width / 2, c.height / 2);
    const blob = (rr: number, ox = 0) => {
      g.beginPath();
      g.moveTo(-rr + ox, rr * 0.55);
      g.bezierCurveTo(-rr * 1.05 + ox, -rr * 0.4, -rr * 0.6 + ox, -rr * 1.05, ox, -rr * 1.02);
      g.bezierCurveTo(rr * 0.6 + ox, -rr * 1.05, rr * 1.05 + ox, -rr * 0.4, rr + ox, rr * 0.55);
      g.quadraticCurveTo(rr * 0.5 + ox, rr * 0.95, ox, rr * 0.82);
      g.quadraticCurveTo(-rr * 0.5 + ox, rr * 0.95, -rr + ox, rr * 0.55);
      g.closePath();
    };
    const body = (rr: number, color: string, ox = 0) => {
      blob(rr, ox);
      const gr = g.createRadialGradient(-rr * 0.35 + ox, -rr * 0.45, rr * 0.1, ox, 0, rr * 1.2);
      gr.addColorStop(0, shade(color, 0.45));
      gr.addColorStop(0.55, color);
      gr.addColorStop(1, shade(color, -0.35));
      g.fillStyle = gr;
      g.fill();
      g.lineWidth = Math.max(1, rr * 0.08);
      g.strokeStyle = shade(color, -0.5);
      g.stroke();
      // Shine
      g.beginPath();
      g.ellipse(-rr * 0.38 + ox, -rr * 0.5, rr * 0.28, rr * 0.16, -0.5, 0, Math.PI * 2);
      g.fillStyle = 'rgba(255,255,255,.65)';
      g.fill();
    };
    const eyes = (rr: number, ox = 0, angry = false) => {
      for (const sx of [-1, 1]) {
        g.beginPath();
        g.ellipse(ox + sx * rr * 0.32, rr * 0.02, rr * 0.17, rr * 0.21, 0, 0, Math.PI * 2);
        g.fillStyle = '#fff';
        g.fill();
        g.beginPath();
        g.arc(ox + sx * rr * 0.3, rr * 0.06, rr * 0.1, 0, Math.PI * 2);
        g.fillStyle = '#1b1b2a';
        g.fill();
        if (angry) {
          g.beginPath();
          g.moveTo(ox + sx * rr * 0.55, -rr * 0.3);
          g.lineTo(ox + sx * rr * 0.12, -rr * 0.16);
          g.lineWidth = rr * 0.09;
          g.strokeStyle = '#2a1030';
          g.lineCap = 'round';
          g.stroke();
        }
      }
      g.beginPath();
      g.arc(ox, rr * 0.36, rr * 0.13, angry ? Math.PI * 1.15 : 0.15, angry ? Math.PI * 1.85 : Math.PI - 0.15);
      g.lineWidth = Math.max(1, rr * 0.07);
      g.strokeStyle = '#1b1b2a';
      g.stroke();
    };
    if (kind === 'twin') {
      body(r * 0.72, '#ff5fa8', -r * 0.36);
      body(r * 0.72, '#9d6bff', r * 0.36);
      eyes(r * 0.6, -r * 0.36);
      eyes(r * 0.6, r * 0.36);
      g.lineWidth = r * 0.12;
      g.strokeStyle = '#2f3b63';
      g.beginPath();
      g.ellipse(0, r * 0.2, r * 1.05, r * 0.5, 0, 0.15, Math.PI - 0.15);
      g.stroke();
    } else {
      body(r, def.color);
      if (kind === 'iron') {
        g.fillStyle = '#5b6470';
        for (let i = 0; i < 7; i++) {
          const a = Math.PI * (0.95 + i * 0.185);
          g.beginPath();
          g.arc(Math.cos(a) * r * 0.78, Math.sin(a) * r * 0.78 + r * 0.05, r * 0.07, 0, Math.PI * 2);
          g.fill();
        }
      }
      eyes(r, 0, !!def.big);
      if (def.big) {
        // A crown on top (gold for the King).
        const cw = r * (kind === 'king' ? 0.85 : 0.6);
        const cy = -r * 0.95;
        g.beginPath();
        g.moveTo(-cw, cy);
        g.lineTo(-cw, cy - cw * 0.55);
        g.lineTo(-cw * 0.5, cy - cw * 0.25);
        g.lineTo(0, cy - cw * 0.75);
        g.lineTo(cw * 0.5, cy - cw * 0.25);
        g.lineTo(cw, cy - cw * 0.55);
        g.lineTo(cw, cy);
        g.closePath();
        g.fillStyle = kind === 'king' ? '#ffd23f' : '#d9dde3';
        g.fill();
        g.lineWidth = r * 0.05;
        g.strokeStyle = kind === 'king' ? '#a8761a' : '#8a929c';
        g.stroke();
      }
    }
    this.sprites.set(key, c);
    return c;
  }

  // ── The map ──────────────────────────────────────────────────

  private drawBackground(map: MapDef): HTMLCanvasElement {
    const key = `${map.id}${this.canvas.width}x${this.canvas.height}`;
    if (this.bg && this.bgFor === key) return this.bg;
    const c = document.createElement('canvas');
    c.width = this.canvas.width;
    c.height = this.canvas.height;
    const g = c.getContext('2d')!;
    g.fillStyle = shade(map.ground[1], -0.45);
    g.fillRect(0, 0, c.width, c.height);
    g.setTransform(this.scale * this.dpr, 0, 0, this.scale * this.dpr, this.ox * this.dpr, this.oy * this.dpr);
    g.save();
    g.beginPath();
    g.roundRect(0, 0, W, H, 14);
    g.clip();
    g.fillStyle = map.ground[0];
    g.fillRect(0, 0, W, H);
    const rng = mulberry(map.id.length * 7919 + map.pts.length);
    g.fillStyle = map.ground[1];
    for (let i = 0; i < 70; i++) {
      g.beginPath();
      g.ellipse(rng() * W, rng() * H, 20 + rng() * 50, 10 + rng() * 25, rng() * 3, 0, Math.PI * 2);
      g.fill();
    }
    const path = makePath(map.pts);
    const line = (w: number, color: string, dash?: number[]) => {
      g.beginPath();
      map.pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.lineWidth = w;
      g.lineJoin = 'round';
      g.lineCap = 'round';
      g.strokeStyle = color;
      g.setLineDash(dash ?? []);
      g.stroke();
    };
    line(PATH_W + 14, 'rgba(0,0,0,.12)');
    line(PATH_W + 8, map.path[0]);
    line(PATH_W - 2, map.path[1]);
    line(3, 'rgba(255,255,255,.25)', [10, 16]);
    g.setLineDash([]);
    // Little decorations, away from the path.
    for (let i = 0; i < 26; i++) {
      const x = 20 + rng() * (W - 40);
      const y = 20 + rng() * (H - 40);
      let near = Infinity;
      for (let d = 0; d < path.len; d += 20) {
        const p = pointOnPts(path, d);
        near = Math.min(near, Math.hypot(p.x - x, p.y - y));
      }
      if (near < PATH_W) continue;
      const ch = map.deco[Math.floor(rng() * map.deco.length)];
      const size = 16 + rng() * 10;
      g.globalAlpha = 0.85;
      const sp = this.emoji(ch, size);
      const s = (sp.width / (this.scale * this.dpr));
      g.drawImage(sp, x - s / 2, y - s / 2, s, s);
      g.globalAlpha = 1;
    }
    // The goal at the end of the path.
    g.restore();
    this.bg = c;
    this.bgFor = key;
    return c;
  }

  // ── Effects ──────────────────────────────────────────────────

  take(ev: GameEvent): void {
    switch (ev.e) {
      case 'pop': {
        const n = ev.big ? 26 : 6;
        if (this.parts.length > 500) break;
        for (let i = 0; i < n; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = (ev.big ? 160 : 90) * (0.4 + Math.random());
          this.parts.push({ x: ev.x, y: ev.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.4, max: 0.4, color: ev.color, r: ev.big ? 5 : 3 });
        }
        break;
      }
      case 'boom':
        this.fx.push({ kind: 'boom', x: ev.x, y: ev.y, r: ev.r, life: 0.35, max: 0.35 });
        break;
      case 'frost':
        this.fx.push({ kind: 'ring', x: ev.x, y: ev.y, r: ev.r, life: 0.5, max: 0.5 });
        break;
      case 'zap':
        this.fx.push({ kind: 'zap', x: 0, y: 0, r: 0, life: 0.15, max: 0.15, pts: jag(ev.pts) });
        break;
      case 'snipe':
        this.fx.push({ kind: 'snipe', x: ev.x0, y: ev.y0, x1: ev.x1, y1: ev.y1, r: 0, life: 0.12, max: 0.12 });
        break;
      case 'clang':
        if (this.fx.filter((f) => f.kind === 'clang').length < 6) this.fx.push({ kind: 'clang', x: ev.x, y: ev.y, r: 8, life: 0.2, max: 0.2 });
        break;
      default:
    }
  }

  floatText(x: number, y: number, text: string): void {
    this.fx.push({ kind: 'text', x, y, r: 0, life: 1, max: 1, text });
  }

  // ── Every frame ──────────────────────────────────────────────

  draw(s: State, dt: number, sel: Tower | null, ghost: Ghost | null): void {
    this.time += dt;
    const g = this.ctx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.drawBackground(s.map), 0, 0);
    g.setTransform(this.scale * this.dpr, 0, 0, this.scale * this.dpr, this.ox * this.dpr, this.oy * this.dpr);

    // Range circles
    const circle = (x: number, y: number, r: number, ok = true) => {
      g.beginPath();
      g.arc(x, y, Math.min(r, 1400), 0, Math.PI * 2);
      g.fillStyle = ok ? 'rgba(255,255,255,.16)' : 'rgba(255,60,60,.18)';
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = ok ? 'rgba(255,255,255,.6)' : 'rgba(255,80,80,.7)';
      g.stroke();
    };
    if (sel && sel.stats.range < 2000) circle(sel.x, sel.y, sel.stats.range);
    if (ghost) {
      const st = TOWER[ghost.kind].base.range ?? 120;
      if (st < 2000) circle(ghost.x, ghost.y, st, ghost.ok);
    }

    // Towers
    for (const t of s.towers) this.drawTower(t, t === sel);
    if (ghost) {
      g.globalAlpha = 0.75;
      this.drawTower({ kind: ghost.kind, x: ghost.x, y: ghost.y, lv: [0, 0], angle: -Math.PI / 2, cd: 0 } as Tower, false);
      g.globalAlpha = 1;
    }

    // Jellies (the furthest along drawn on top)
    for (let i = 0; i < s.jellies.length; i++) {
      const j = s.jellies[i];
      const def = JELLY[j.kind];
      const sp = this.jellySprite(j.kind);
      const wob = Math.sin(this.time * (def.big ? 4 : 10) + j.id) * 0.07;
      const size = sp.width / (this.scale * this.dpr);
      g.save();
      g.translate(j.x, j.y + def.r * 0.35);
      g.fillStyle = 'rgba(0,0,0,.18)';
      g.beginPath();
      g.ellipse(0, def.r * 0.45, def.r * 0.9, def.r * 0.3, 0, 0, Math.PI * 2);
      g.fill();
      g.scale(1 + wob, 1 - wob);
      g.drawImage(sp, -size / 2, -size / 2 - def.r * 0.35, size, size);
      if (j.slowUntil > s.t && j.slow > 0) {
        g.globalAlpha = 0.35;
        g.fillStyle = '#bfe9ff';
        g.beginPath();
        g.arc(0, -def.r * 0.35, def.r * 1.05, 0, Math.PI * 2);
        g.fill();
        g.globalAlpha = 1;
      }
      g.restore();
      if (def.big) {
        const w = def.r * 2;
        const f = Math.max(0, j.hp / def.hp);
        g.fillStyle = 'rgba(0,0,0,.5)';
        g.fillRect(j.x - w / 2, j.y - def.r - 26, w, 7);
        g.fillStyle = f > 0.5 ? '#6fdc5a' : f > 0.25 ? '#ffc93c' : '#ff5a5a';
        g.fillRect(j.x - w / 2 + 1, j.y - def.r - 25, (w - 2) * f, 5);
      }
    }

    // Bombs in the air
    for (const b of s.shells) {
      const f = Math.min(1, b.t / b.T);
      const x = b.x0 + (b.tx - b.x0) * f;
      const y = b.y0 + (b.ty - b.y0) * f - Math.sin(f * Math.PI) * 60;
      g.fillStyle = 'rgba(0,0,0,.2)';
      g.beginPath();
      g.ellipse(b.x0 + (b.tx - b.x0) * f, b.y0 + (b.ty - b.y0) * f, 6, 3, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#2b2b33';
      g.beginPath();
      g.arc(x, y, 7, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#ff9b3d';
      g.beginPath();
      g.arc(x + 3, y - 5, 2.5, 0, Math.PI * 2);
      g.fill();
    }

    // Darts and spikes
    for (const sh of s.shots) {
      const a = Math.atan2(sh.vy, sh.vx);
      g.save();
      g.translate(sh.x, sh.y);
      g.rotate(a);
      if (sh.kind === 'dart') {
        g.fillStyle = '#3f8f2a';
        g.beginPath();
        g.ellipse(0, 0, 8, 3, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#c6f28a';
        g.beginPath();
        g.arc(4, 0, 2, 0, Math.PI * 2);
        g.fill();
      } else {
        g.fillStyle = sh.type === 'fire' ? '#ff7a2a' : '#2f6b2a';
        g.beginPath();
        g.moveTo(8, 0);
        g.lineTo(-5, -3);
        g.lineTo(-5, 3);
        g.closePath();
        g.fill();
      }
      g.restore();
    }

    // Particles and effects
    this.parts = this.parts.filter((p) => (p.life -= dt) > 0);
    for (const p of this.parts) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.92;
      p.vy *= 0.92;
      g.globalAlpha = p.life / p.max;
      g.fillStyle = p.color;
      g.beginPath();
      g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    this.fx = this.fx.filter((f) => (f.life -= dt) > 0);
    for (const f of this.fx) {
      const k = 1 - f.life / f.max;
      g.globalAlpha = f.life / f.max;
      switch (f.kind) {
        case 'boom': {
          const gr = g.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r);
          gr.addColorStop(0, 'rgba(255,240,170,.95)');
          gr.addColorStop(0.5, 'rgba(255,150,50,.75)');
          gr.addColorStop(1, 'rgba(255,90,40,0)');
          g.fillStyle = gr;
          g.beginPath();
          g.arc(f.x, f.y, f.r * (0.6 + k * 0.5), 0, Math.PI * 2);
          g.fill();
          break;
        }
        case 'ring':
          g.strokeStyle = 'rgba(220,245,255,.9)';
          g.lineWidth = 6 * (1 - k) + 1;
          g.beginPath();
          g.arc(f.x, f.y, f.r * (0.3 + k * 0.7), 0, Math.PI * 2);
          g.stroke();
          g.fillStyle = 'rgba(200,235,255,.12)';
          g.fill();
          break;
        case 'zap':
          g.lineCap = 'round';
          g.lineJoin = 'round';
          for (const [w, c] of [[6, 'rgba(160,140,255,.5)'], [2, '#fffbe0']] as const) {
            g.beginPath();
            f.pts!.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
            g.lineWidth = w;
            g.strokeStyle = c;
            g.stroke();
          }
          break;
        case 'snipe':
          g.beginPath();
          g.moveTo(f.x, f.y);
          g.lineTo(f.x1!, f.y1!);
          g.lineWidth = 2;
          g.strokeStyle = '#fff6c8';
          g.stroke();
          break;
        case 'clang':
          g.strokeStyle = '#fff';
          g.lineWidth = 2;
          for (let i = 0; i < 4; i++) {
            const a = (i / 4) * Math.PI * 2 + 0.4;
            g.beginPath();
            g.moveTo(f.x + Math.cos(a) * 6, f.y + Math.sin(a) * 6);
            g.lineTo(f.x + Math.cos(a) * (10 + k * 6), f.y + Math.sin(a) * (10 + k * 6));
            g.stroke();
          }
          break;
        case 'text':
          g.font = 'bold 22px system-ui, sans-serif';
          g.textAlign = 'center';
          g.fillStyle = '#ffe066';
          g.strokeStyle = 'rgba(0,0,0,.5)';
          g.lineWidth = 4;
          g.strokeText(f.text!, f.x, f.y - k * 40);
          g.fillText(f.text!, f.x, f.y - k * 40);
          break;
      }
    }
    g.globalAlpha = 1;
  }

  private drawTower(t: Tower, selected: boolean): void {
    const g = this.ctx;
    const def = TOWER[t.kind];
    const r = def.r;
    const kick = t.stats && t.stats.rate ? Math.max(0, (t.cd / t.stats.rate - 0.85) / 0.15) : 0;
    g.fillStyle = 'rgba(0,0,0,.22)';
    g.beginPath();
    g.ellipse(t.x, t.y + r * 0.55, r * 1.05, r * 0.5, 0, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.arc(t.x, t.y, r, 0, Math.PI * 2);
    g.fillStyle = selected ? '#fff3b0' : '#f4efe2';
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = selected ? '#f7b52d' : 'rgba(80,60,40,.55)';
    g.stroke();
    // Which way it's aiming
    if (t.kind !== 'tree' && t.kind !== 'frost' && t.kind !== 'cactus') {
      g.fillStyle = 'rgba(80,60,40,.6)';
      g.beginPath();
      g.arc(t.x + Math.cos(t.angle) * (r + 1), t.y + Math.sin(t.angle) * (r + 1), 3.5, 0, Math.PI * 2);
      g.fill();
    }
    const size = r * 1.7 * (1 + kick * 0.12);
    const sp = this.emoji(def.icon, size);
    const s = sp.width / (this.scale * this.dpr);
    g.drawImage(sp, t.x - s / 2, t.y - s / 2 - kick * 2, s, s);
    // Upgrade pips
    const pips = (n: number, side: number, color: string) => {
      for (let i = 0; i < n; i++) {
        g.beginPath();
        g.arc(t.x + side * (r * 0.5 + i * 7) - (side < 0 ? 0 : 0), t.y + r + 4, 3, 0, Math.PI * 2);
        g.fillStyle = color;
        g.fill();
        g.lineWidth = 1;
        g.strokeStyle = 'rgba(0,0,0,.4)';
        g.stroke();
      }
    };
    pips(t.lv[0], -1, '#4fc3ff');
    pips(t.lv[1], 1, '#ffb13d');
  }
}

function pointOnPts(p: ReturnType<typeof makePath>, d: number): { x: number; y: number } {
  let i = 1;
  while (i < p.cum.length - 1 && p.cum[i] < d) i++;
  const [ax, ay] = p.pts[i - 1];
  const [bx, by] = p.pts[i];
  const f = Math.min(1, Math.max(0, (d - p.cum[i - 1]) / (p.cum[i] - p.cum[i - 1] || 1)));
  return { x: ax + (bx - ax) * f, y: ay + (by - ay) * f };
}

/** A jagged lightning line through the points. */
function jag(pts: [number, number][]): [number, number][] {
  const out: [number, number][] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    for (let k = 1; k <= 3; k++) {
      const f = k / 4;
      out.push([ax + (bx - ax) * f + (Math.random() - 0.5) * 14, ay + (by - ay) * f + (Math.random() - 0.5) * 14]);
    }
    out.push([bx, by]);
  }
  return out;
}

/** A small picture of a map, for the menu. */
export function drawMapPreview(c: HTMLCanvasElement, map: MapDef): void {
  const g = c.getContext('2d')!;
  const k = c.width / W;
  g.setTransform(k, 0, 0, k, 0, 0);
  g.fillStyle = map.ground[0];
  g.fillRect(0, 0, W, H);
  g.beginPath();
  map.pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.lineJoin = 'round';
  g.lineWidth = PATH_W + 10;
  g.strokeStyle = map.path[0];
  g.stroke();
  g.lineWidth = PATH_W - 4;
  g.strokeStyle = map.path[1];
  g.stroke();
}

export { DT };
