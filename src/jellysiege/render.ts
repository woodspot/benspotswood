// Drawing Jelly Siege on a canvas: the map (drawn once per size), towers, jellies and effects.
import { H, JELLY, PATH_W, THEMES, TOWER, W, type JellyId, type MapDef, type Pt, type TowerId } from './data';
import { COMBOS, OWL_WATCH, SPELLS } from './extras';
import { DT, makePath, perkOffer, type GameEvent, type Path, type State, type Tower } from './sim';

const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';

interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; r: number }
interface Fx {
  kind: 'ring' | 'boom' | 'zap' | 'snipe' | 'clang' | 'text' | 'flame' | 'shine' | 'spoon';
  x: number; y: number; r: number; life: number; max: number;
  pts?: Pt[]; x1?: number; y1?: number; text?: string; a?: number; cone?: number; color?: string;
}

export interface Ghost { kind: TowerId; x: number; y: number; ok: boolean }
export interface Aim { x: number; y: number; r: number; icon: string }
export const JAM_ICON = '🍓';

interface Flake { x: number; y: number; v: number; s: number }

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

function pointOnPts(p: Path, d: number): { x: number; y: number } {
  let i = 1;
  while (i < p.cum.length - 1 && p.cum[i] < d) i++;
  const [ax, ay] = p.pts[i - 1];
  const [bx, by] = p.pts[i];
  const f = Math.min(1, Math.max(0, (d - p.cum[i - 1]) / (p.cum[i] - p.cum[i - 1] || 1)));
  return { x: ax + (bx - ax) * f, y: ay + (by - ay) * f };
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
  private flakes: Flake[] = [];
  private dark: HTMLCanvasElement | null = null;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  resize(): void {
    const r = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.max(1, Math.round(r.width * this.dpr));
    this.canvas.height = Math.max(1, Math.round(r.height * this.dpr));
    this.scale = Math.max(0.01, Math.min(r.width / W, r.height / H));
    this.ox = (r.width - W * this.scale) / 2;
    this.oy = (r.height - H * this.scale) / 2;
    this.bg = null;
    this.sprites.clear();
  }

  toWorld(cx: number, cy: number): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect();
    return { x: (cx - r.left - this.ox) / this.scale, y: (cy - r.top - this.oy) / this.scale };
  }

  clearFx(): void {
    this.parts = [];
    this.fx = [];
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

  /** Draw an emoji centred on (x, y) in world units. */
  private icon(ch: string, size: number, x: number, y: number): void {
    const sp = this.emoji(ch, size);
    const s = sp.width / (this.scale * this.dpr);
    this.ctx.drawImage(sp, x - s / 2, y - s / 2, s, s);
  }

  /** A picture of a jelly for the guide, as an image URL. */
  jellyPicture(kind: JellyId, px = 56): string {
    const [scale, dpr] = [this.scale, this.dpr];
    this.dpr = 1;
    this.scale = px / (JELLY[kind].r * 2.6);
    const c = this.jellySprite(kind);
    this.sprites.delete(`j${kind}${Math.round(JELLY[kind].r * this.scale * 10)}`);
    [this.scale, this.dpr] = [scale, dpr];
    return c.toDataURL();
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
    } else if (kind === 'ghost') {
      // A sheet with a wavy hem.
      g.beginPath();
      g.moveTo(-r, r * 0.7);
      g.lineTo(-r, -r * 0.1);
      g.bezierCurveTo(-r, -r * 1.2, r, -r * 1.2, r, -r * 0.1);
      g.lineTo(r, r * 0.7);
      for (let i = 0; i < 4; i++) g.quadraticCurveTo(r - (i + 0.5) * r * 0.5, r * (i % 2 ? 0.95 : 0.45), r - (i + 1) * r * 0.5, r * 0.7);
      g.closePath();
      g.fillStyle = 'rgba(240,236,255,.95)';
      g.fill();
      g.lineWidth = Math.max(1, r * 0.08);
      g.strokeStyle = '#9a8fd0';
      g.stroke();
      for (const sx of [-1, 1]) {
        g.beginPath();
        g.ellipse(sx * r * 0.32, -r * 0.1, r * 0.13, r * 0.2, 0, 0, Math.PI * 2);
        g.fillStyle = '#2a2050';
        g.fill();
      }
      g.beginPath();
      g.ellipse(0, r * 0.3, r * 0.12, r * 0.16, 0, 0, Math.PI * 2);
      g.fill();
    } else {
      body(r, def.color);
      if (kind === 'mirror') {
        g.strokeStyle = 'rgba(255,255,255,.9)';
        g.lineWidth = r * 0.1;
        g.beginPath();
        g.moveTo(r * 0.15, -r * 0.75);
        g.lineTo(r * 0.55, -r * 0.2);
        g.moveTo(r * 0.35, -r * 0.8);
        g.lineTo(r * 0.7, -r * 0.4);
        g.stroke();
      }
      if (kind === 'sticky') {
        g.fillStyle = shade(def.color, -0.25);
        for (const dx of [-0.6, -0.1, 0.45]) {
          g.beginPath();
          g.ellipse(r * dx, r * 0.8, r * 0.1, r * 0.22, 0, 0, Math.PI * 2);
          g.fill();
        }
      }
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
    const key = `${map.id}${map.theme}${JSON.stringify(map.paths)}${this.canvas.width}x${this.canvas.height}`;
    if (this.bg && this.bgFor === key) return this.bg;
    const th = THEMES[map.theme];
    const c = document.createElement('canvas');
    c.width = this.canvas.width;
    c.height = this.canvas.height;
    const g = c.getContext('2d')!;
    g.fillStyle = shade(th.ground[1], -0.45);
    g.fillRect(0, 0, c.width, c.height);
    g.setTransform(this.scale * this.dpr, 0, 0, this.scale * this.dpr, this.ox * this.dpr, this.oy * this.dpr);
    g.save();
    g.beginPath();
    g.roundRect(0, 0, W, H, 14);
    g.clip();
    g.fillStyle = th.ground[0];
    g.fillRect(0, 0, W, H);
    const rng = mulberry(map.id.length * 7919 + map.paths.flat().length);
    g.fillStyle = th.ground[1];
    for (let i = 0; i < 70; i++) {
      g.beginPath();
      g.ellipse(rng() * W, rng() * H, 20 + rng() * 50, 10 + rng() * 25, rng() * 3, 0, Math.PI * 2);
      g.fill();
    }
    const paths = map.paths.filter((p) => p.length >= 2).map(makePath);
    const line = (w: number, color: string, dash?: number[]) => {
      g.beginPath();
      for (const pts of map.paths) pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.lineWidth = w;
      g.lineJoin = 'round';
      g.lineCap = 'round';
      g.strokeStyle = color;
      g.setLineDash(dash ?? []);
      g.stroke();
    };
    line(PATH_W + 14, 'rgba(0,0,0,.12)');
    line(PATH_W + 8, th.path[0]);
    line(PATH_W - 2, th.path[1]);
    line(3, 'rgba(255,255,255,.25)', [10, 16]);
    g.setLineDash([]);
    // Little decorations, away from the path.
    for (let i = 0; i < 26; i++) {
      const x = 20 + rng() * (W - 40);
      const y = 20 + rng() * (H - 40);
      let near = Infinity;
      for (const path of paths)
        for (let d = 0; d < path.len; d += 20) {
          const p = pointOnPts(path, d);
          near = Math.min(near, Math.hypot(p.x - x, p.y - y));
        }
      if (near < PATH_W) continue;
      const ch = th.deco[Math.floor(rng() * th.deco.length)];
      const size = 16 + rng() * 10;
      const sp = this.emoji(ch, size);
      const s = sp.width / (this.scale * this.dpr);
      g.globalAlpha = 0.85;
      g.drawImage(sp, x - s / 2, y - s / 2, s, s);
      g.globalAlpha = 1;
    }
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
      case 'flame':
        if (this.fx.length < 300) this.fx.push({ kind: 'flame', x: ev.x, y: ev.y, r: ev.r, a: ev.a, cone: ev.cone, life: 0.22, max: 0.22 });
        break;
      case 'zap':
        this.fx.push({ kind: 'zap', x: 0, y: 0, r: 0, life: 0.15, max: 0.15, pts: jag(ev.pts) });
        break;
      case 'snipe':
        this.fx.push({ kind: 'snipe', x: ev.x0, y: ev.y0, x1: ev.x1, y1: ev.y1, r: 0, life: 0.12, max: 0.12 });
        break;
      case 'coin':
        this.fx.push({ kind: 'text', x: ev.x, y: ev.y, r: 0, life: 0.9, max: 0.9, text: ev.jam ? `+${ev.value} ${JAM_ICON}` : `+${ev.value}`, color: ev.jam ? '#ff8fb8' : undefined });
        break;
      case 'clang':
        if (this.fx.filter((f) => f.kind === 'clang').length < 6) this.fx.push({ kind: 'clang', x: ev.x, y: ev.y, r: 8, life: 0.2, max: 0.2 });
        break;
      case 'reflect':
        this.fx.push({ kind: 'shine', x: ev.x, y: ev.y, r: 18, life: 0.3, max: 0.3 });
        break;
      case 'gum':
        this.fx.push({ kind: 'text', x: ev.x, y: ev.y - 10, r: 0, life: 0.9, max: 0.9, text: 'Gummed!', color: '#e7b77a' });
        break;
      case 'merge':
        this.fx.push({ kind: 'ring', x: ev.x, y: ev.y, r: 26, life: 0.35, max: 0.35, color: JELLY[ev.kind].color });
        if (this.fx.filter((f) => f.text === 'Squish!').length < 3) this.fx.push({ kind: 'text', x: ev.x, y: ev.y - 12, r: 0, life: 0.8, max: 0.8, text: 'Squish!', color: '#ffd6ec' });
        break;
      case 'dive':
        this.fx.push({ kind: 'ring', x: ev.x, y: ev.y, r: 50, life: 0.5, max: 0.5, color: '#c24bd6' });
        this.fx.push({ kind: 'text', x: ev.x, y: ev.y - 40, r: 0, life: 1, max: 1, text: 'Dive!', color: '#f0b8ff' });
        break;
      case 'guards':
        this.fx.push({ kind: 'text', x: ev.x, y: ev.y - 60, r: 0, life: 1.2, max: 1.2, text: 'Guards!', color: '#ff9b9b' });
        break;
      case 'kingFreeze':
        this.fx.push({ kind: 'ring', x: ev.x, y: ev.y, r: 60, life: 0.8, max: 0.8, color: '#bfe9ff' });
        this.fx.push({ kind: 'text', x: ev.x, y: ev.y - 26, r: 0, life: 2, max: 2, text: 'Frozen by the King!', color: '#bfe9ff' });
        break;
      case 'combo': {
        const c = COMBOS.find((x) => x.id === ev.id)!;
        this.fx.push({ kind: 'text', x: ev.x, y: ev.y - 20, r: 0, life: 1.8, max: 1.8, text: `${c.icon} ${c.name}!`, color: '#ffe066' });
        break;
      }
      case 'star':
        this.fx.push({ kind: 'text', x: ev.tower.x, y: ev.tower.y - 26, r: 0, life: 1.4, max: 1.4, text: '⭐ Star!', color: '#ffe066' });
        break;
      case 'spell':
        if (ev.spell === 'spoon') this.fx.push({ kind: 'spoon', x: ev.x, y: ev.y, r: 90, life: 0.5, max: 0.5 });
        else if (ev.spell === 'toffee') this.fx.push({ kind: 'ring', x: ev.x, y: ev.y, r: 70, life: 0.5, max: 0.5, color: '#c98a3c' });
        else this.fx.push({ kind: 'text', x: W / 2, y: H / 2, r: 0, life: 1.4, max: 1.4, text: `${SPELLS.rush.icon} Sugar Rush!`, color: '#ff9bd0' });
        break;
      default:
    }
  }

  floatText(x: number, y: number, text: string): void {
    this.fx.push({ kind: 'text', x, y, r: 0, life: 1.2, max: 1.2, text });
  }

  // ── Every frame ──────────────────────────────────────────────

  draw(s: State, dt: number, sel: Tower | null, ghost: Ghost | null, aim: Aim | null = null): void {
    this.time += dt;
    const g = this.ctx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.drawBackground(s.map), 0, 0);
    g.setTransform(this.scale * this.dpr, 0, 0, this.scale * this.dpr, this.ox * this.dpr, this.oy * this.dpr);

    const circle = (x: number, y: number, r: number, ok = true, color = '255,255,255') => {
      g.beginPath();
      g.arc(x, y, Math.min(r, 1400), 0, Math.PI * 2);
      g.fillStyle = ok ? `rgba(${color},.16)` : 'rgba(255,60,60,.18)';
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = ok ? `rgba(${color},.6)` : 'rgba(255,80,80,.7)';
      g.stroke();
    };
    const helps = (k: TowerId) => TOWER[k].role !== 'attack';
    if (sel && sel.eff.range > 0 && sel.eff.range < 2000) circle(sel.x, sel.y, sel.eff.range, true, helps(sel.kind) ? '255,220,120' : '255,255,255');
    if (ghost) {
      const st = TOWER[ghost.kind].base.range ?? 120;
      if (st > 0 && st < 2000) circle(ghost.x, ghost.y, st, ghost.ok, helps(ghost.kind) ? '255,220,120' : '255,255,255');
    }

    // Toffee puddles and splashes of goo
    for (const p of s.puddles) {
      const fade = Math.min(1, (p.until - s.t) / 1.5);
      g.globalAlpha = 0.7 * fade;
      const gr = g.createRadialGradient(p.x, p.y, 4, p.x, p.y, p.r);
      gr.addColorStop(0, '#e9b267');
      gr.addColorStop(0.8, '#b8742e');
      gr.addColorStop(1, 'rgba(140,80,30,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;
    }
    for (const o of s.goo) {
      g.globalAlpha = 0.45 * Math.min(1, (o.until - s.t) / 0.8);
      g.fillStyle = o.color;
      g.beginPath();
      g.ellipse(o.x, o.y + 4, 13, 7, 0, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;
    }

    // Combo links: a dashed gold line with the combo's badge in the middle.
    g.save();
    g.setLineDash([5, 6]);
    g.lineDashOffset = -this.time * 20;
    g.lineWidth = 2.5;
    g.strokeStyle = 'rgba(255,214,80,.8)';
    for (const l of s.links) {
      g.beginPath();
      g.moveTo(l.a.x, l.a.y);
      g.lineTo(l.b.x, l.b.y);
      g.stroke();
    }
    g.restore();
    for (const l of s.links) this.icon(COMBOS.find((c) => c.id === l.combo)!.icon, 15, (l.a.x + l.b.x) / 2, (l.a.y + l.b.y) / 2);

    // Thorn piles
    for (const p of s.piles) {
      const ty = p.from.eff.type;
      g.fillStyle = ty === 'sharp' ? '#4d6b2a' : ty === 'blast' ? '#a0442a' : '#59606b';
      if (p.from.eff.hitSlow) {
        g.save();
        g.fillStyle = 'rgba(150,230,120,.4)';
        g.beginPath();
        g.ellipse(p.x, p.y + 2, 12, 7, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
      for (let i = 0; i < 5; i++) {
        const a = i * 1.26 + p.x;
        const cx = p.x + Math.cos(a) * 5;
        const cy = p.y + Math.sin(a) * 4;
        g.beginPath();
        g.moveTo(cx, cy - 6);
        g.lineTo(cx - 3.5, cy + 3);
        g.lineTo(cx + 3.5, cy + 3);
        g.closePath();
        g.fill();
      }
    }

    // Towers
    const rush = s.rushUntil > s.t;
    for (const t of s.towers) {
      if (rush && TOWER[t.kind].role === 'attack') {
        g.fillStyle = `rgba(255,120,200,${0.25 + 0.15 * Math.sin(this.time * 12 + t.id)})`;
        g.beginPath();
        g.arc(t.x, t.y, TOWER[t.kind].r + 7, 0, Math.PI * 2);
        g.fill();
      }
      this.drawTower(t, t === sel);
      if (t.stunUntil > s.t) {
        g.fillStyle = 'rgba(190,200,215,.6)';
        g.beginPath();
        g.arc(t.x, t.y, TOWER[t.kind].r, 0, Math.PI * 2);
        g.fill();
        this.icon('💤', 14, t.x + 14, t.y - 16 - Math.sin(this.time * 4) * 2);
      }
      for (let i = 0; i < t.stars; i++) this.icon('⭐', 10, t.x + (i - (t.stars - 1) / 2) * 10, t.y - TOWER[t.kind].r - 7);
      if (perkOffer(t).length) {
        const k = 1 + 0.15 * Math.sin(this.time * 8);
        g.fillStyle = '#ffd23f';
        g.beginPath();
        g.arc(t.x + 15, t.y - 15, 8 * k, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#3a2a00';
        g.font = 'bold 12px system-ui, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('!', t.x + 15, t.y - 14.5);
      }
    }
    if (ghost) {
      g.globalAlpha = 0.75;
      this.drawTower({ kind: ghost.kind, x: ghost.x, y: ghost.y, lv: [0, 0], angle: -Math.PI / 2, cd: 0 } as Tower, false);
      g.globalAlpha = 1;
    }

    // Jellies
    for (const j of s.jellies) {
      const def = JELLY[j.kind];
      const sp = this.jellySprite(j.kind);
      const wob = Math.sin(this.time * (def.big ? 4 : 10) + j.id) * 0.07;
      const size = sp.width / (this.scale * this.dpr);
      if (j.underUntil > s.t) {
        // Under the path: just a lump and some ripples.
        g.fillStyle = 'rgba(80,30,90,.35)';
        g.beginPath();
        g.ellipse(j.x, j.y + 4, def.r * 1.1, def.r * 0.45, 0, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = 'rgba(255,255,255,.5)';
        g.lineWidth = 2;
        for (let k = 0; k < 2; k++) {
          const f = (this.time * 1.5 + k / 2) % 1;
          g.globalAlpha = 1 - f;
          g.beginPath();
          g.ellipse(j.x, j.y + 4, def.r * (0.6 + f), def.r * (0.25 + f * 0.4), 0, 0, Math.PI * 2);
          g.stroke();
        }
        g.globalAlpha = 1;
        continue;
      }
      g.save();
      if (def.ghost) g.globalAlpha = 0.5 + 0.15 * Math.sin(this.time * 3 + j.id);
      g.translate(j.x, j.y + def.r * 0.35);
      g.fillStyle = 'rgba(0,0,0,.18)';
      g.beginPath();
      g.ellipse(0, def.r * 0.45, def.r * 0.9, def.r * 0.3, 0, 0, Math.PI * 2);
      g.fill();
      g.scale(1 + wob, 1 - wob);
      g.drawImage(sp, -size / 2, -size / 2 - def.r * 0.35, size, size);
      if (j.shield) {
        g.strokeStyle = `rgba(255,255,255,${0.55 + 0.35 * Math.sin(this.time * 6 + j.id)})`;
        g.lineWidth = 2;
        g.beginPath();
        g.arc(0, -def.r * 0.35, def.r * 1.15, 0, Math.PI * 2);
        g.stroke();
      }
      if (j.slowUntil > s.t && j.slow > 0) {
        g.globalAlpha = 0.35;
        g.fillStyle = '#bfe9ff';
        g.beginPath();
        g.arc(0, -def.r * 0.35, def.r * 1.05, 0, Math.PI * 2);
        g.fill();
        g.globalAlpha = 1;
      }
      if (j.burnUntil > s.t) {
        g.globalAlpha = 0.5 + 0.3 * Math.sin(this.time * 25 + j.id);
        g.fillStyle = '#ff7a2a';
        g.beginPath();
        g.ellipse(0, -def.r * 1.1, def.r * 0.35, def.r * 0.55, 0, 0, Math.PI * 2);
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

    // Coin bags, bobbing
    for (const c of s.coins) {
      const bob = Math.sin(this.time * 5 + c.id) * 3;
      g.globalAlpha = c.age > 5.5 ? 0.6 + 0.4 * Math.sin(this.time * 20) : 1;
      this.icon(c.jam ? JAM_ICON : '💰', c.jam ? 24 : 26, c.x, c.y + bob);
      g.globalAlpha = 1;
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

    // Darts, spikes, bees and boomerangs
    for (const sh of s.shots) {
      if (sh.kind === 'bee') {
        this.icon('🐝', 15, sh.x, sh.y);
        continue;
      }
      g.save();
      g.translate(sh.x, sh.y);
      if (sh.kind === 'rang') {
        g.rotate(this.time * 18);
        g.strokeStyle = sh.type === 'heavy' ? '#8a929c' : '#b5651d';
        g.lineWidth = 4;
        g.lineCap = 'round';
        g.beginPath();
        g.arc(0, 0, 8, 0.3, Math.PI - 0.3);
        g.stroke();
      } else {
        g.rotate(Math.atan2(sh.vy, sh.vx));
        if (sh.kind === 'dart') {
          g.fillStyle = sh.type === 'heavy' ? '#59606b' : '#3f8f2a';
          g.beginPath();
          g.ellipse(0, 0, 8, 3, 0, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = '#c6f28a';
          g.beginPath();
          g.arc(4, 0, 2, 0, Math.PI * 2);
          g.fill();
        } else {
          g.fillStyle = sh.type === 'fire' ? '#ff7a2a' : sh.type === 'heavy' ? '#59606b' : '#2f6b2a';
          g.beginPath();
          g.moveTo(8, 0);
          g.lineTo(-5, -3);
          g.lineTo(-5, 3);
          g.closePath();
          g.fill();
        }
      }
      g.restore();
    }

    this.drawWeather(s, dt);
    if (aim) {
      g.save();
      g.setLineDash([8, 6]);
      g.lineWidth = 3;
      g.strokeStyle = 'rgba(255,255,255,.85)';
      g.fillStyle = 'rgba(255,160,210,.18)';
      g.beginPath();
      g.arc(aim.x, aim.y, aim.r, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.restore();
      this.icon(aim.icon, 30, aim.x, aim.y);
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
        case 'flame': {
          const gr = g.createRadialGradient(f.x, f.y, 4, f.x, f.y, f.r);
          gr.addColorStop(0, 'rgba(255,250,200,.95)');
          gr.addColorStop(0.45, 'rgba(255,170,40,.8)');
          gr.addColorStop(1, 'rgba(230,60,20,0)');
          g.fillStyle = gr;
          g.beginPath();
          g.moveTo(f.x, f.y);
          g.arc(f.x, f.y, f.r * (0.7 + k * 0.4), f.a! - f.cone!, f.a! + f.cone!);
          g.closePath();
          g.fill();
          break;
        }
        case 'shine':
          g.strokeStyle = '#fff';
          g.lineWidth = 3;
          g.beginPath();
          g.arc(f.x, f.y, f.r * (0.6 + k), 0, Math.PI * 2);
          g.stroke();
          break;
        case 'spoon': {
          g.fillStyle = 'rgba(255,230,240,.5)';
          g.beginPath();
          g.arc(f.x, f.y, f.r * (1 - k * 0.3), 0, Math.PI * 2);
          g.fill();
          g.save();
          g.globalAlpha = f.life / f.max;
          this.icon('🥄', 60, f.x, f.y - k * 30);
          g.restore();
          break;
        }
        case 'ring':
          if (f.color) {
            g.strokeStyle = f.color;
            g.lineWidth = 4 * (1 - k) + 1;
            g.beginPath();
            g.arc(f.x, f.y, f.r * (0.3 + k * 0.7), 0, Math.PI * 2);
            g.stroke();
            break;
          }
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
          g.textBaseline = 'alphabetic';
          g.fillStyle = f.color ?? '#ffe066';
          g.strokeStyle = 'rgba(0,0,0,.5)';
          g.lineWidth = 4;
          g.strokeText(f.text!, f.x, f.y - k * 40);
          g.fillText(f.text!, f.x, f.y - k * 40);
          break;
      }
    }
    g.globalAlpha = 1;
  }

  private drawWeather(s: State, dt: number): void {
    const g = this.ctx;
    const w = s.weather;
    if (w === 'rain' || w === 'snow') {
      const want = w === 'rain' ? 110 : 80;
      while (this.flakes.length < want) this.flakes.push({ x: Math.random() * W, y: Math.random() * H, v: 0.6 + Math.random() * 0.6, s: Math.random() });
      if (this.flakes.length > want) this.flakes.length = want;
      g.save();
      if (w === 'rain') {
        g.strokeStyle = 'rgba(215,230,255,.7)';
        g.lineWidth = 2.2;
        g.beginPath();
        for (const f of this.flakes) {
          f.y += f.v * 700 * dt;
          f.x -= f.v * 120 * dt;
          if (f.y > H) [f.y, f.x] = [-10, Math.random() * (W + 100)];
          g.moveTo(f.x, f.y);
          g.lineTo(f.x - 5, f.y + 22);
        }
        g.stroke();
        g.fillStyle = 'rgba(40,60,110,.2)';
        g.fillRect(0, 0, W, H);
      } else {
        g.fillStyle = 'rgba(255,255,255,.85)';
        for (const f of this.flakes) {
          f.y += f.v * 60 * dt;
          f.x += Math.sin(this.time + f.s * 10) * 20 * dt;
          if (f.y > H) [f.y, f.x] = [-5, Math.random() * W];
          g.beginPath();
          g.arc(f.x, f.y, 2.2 + f.s * 2.5, 0, Math.PI * 2);
          g.fill();
        }
      }
      g.restore();
    } else if (w === 'heat') {
      g.fillStyle = `rgba(255,130,30,${0.14 + 0.04 * Math.sin(this.time * 2)})`;
      g.fillRect(0, 0, W, H);
    } else if (w === 'night') {
      // Darkness, with light around every tower (and more around owls).
      const px = this.scale * this.dpr;
      const cw = Math.max(1, Math.round(W * px));
      const ch = Math.max(1, Math.round(H * px));
      if (!this.dark || this.dark.width !== cw || this.dark.height !== ch) {
        this.dark = document.createElement('canvas');
        this.dark.width = cw;
        this.dark.height = ch;
      }
      const d = this.dark.getContext('2d')!;
      d.setTransform(1, 0, 0, 1, 0, 0);
      d.globalCompositeOperation = 'source-over';
      d.clearRect(0, 0, cw, ch);
      d.fillStyle = 'rgba(8,10,40,.55)';
      d.fillRect(0, 0, cw, ch);
      d.setTransform(px, 0, 0, px, 0, 0);
      d.globalCompositeOperation = 'destination-out';
      for (const t of s.towers) {
        const r = t.kind === 'owl' ? OWL_WATCH : 70;
        const gr = d.createRadialGradient(t.x, t.y, r * 0.3, t.x, t.y, r);
        gr.addColorStop(0, 'rgba(0,0,0,.9)');
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        d.fillStyle = gr;
        d.beginPath();
        d.arc(t.x, t.y, r, 0, Math.PI * 2);
        d.fill();
      }
      g.drawImage(this.dark, 0, 0, W, H);
    }
  }

  /** The map editor: the map as it will look, plus the points you put down. */
  drawEditor(map: MapDef, raw: Pt[][], active: number, hover: Pt | null): void {
    const g = this.ctx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.drawBackground(map), 0, 0);
    g.setTransform(this.scale * this.dpr, 0, 0, this.scale * this.dpr, this.ox * this.dpr, this.oy * this.dpr);
    g.strokeStyle = 'rgba(0,0,0,.08)';
    g.lineWidth = 1;
    g.beginPath();
    for (let x = 0; x <= W; x += 40) {
      g.moveTo(x, 0);
      g.lineTo(x, H);
    }
    for (let y = 0; y <= H; y += 40) {
      g.moveTo(0, y);
      g.lineTo(W, y);
    }
    g.stroke();
    const colors = ['#ff5fa8', '#3cc8e8', '#ffd23f'];
    const label = (x: number, y: number, text: string) => {
      x = Math.max(32, Math.min(W - 32, x));
      y = Math.max(14, Math.min(H - 14, y));
      g.fillStyle = 'rgba(20,14,36,.8)';
      g.beginPath();
      g.roundRect(x - 30, y - 11, 60, 22, 11);
      g.fill();
      g.fillStyle = '#fff';
      g.font = 'bold 13px system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(text, x, y + 0.5);
    };
    raw.forEach((pts, pi) => {
      const c = colors[pi % colors.length];
      if (pi === active && hover && pts.length) {
        g.setLineDash([8, 8]);
        g.strokeStyle = c;
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
        g.lineTo(hover[0], hover[1]);
        g.stroke();
        g.setLineDash([]);
      }
      const full = map.paths[pi];
      if (full && full.length >= 2) {
        label(full[0][0], full[0][1], raw.length > 1 ? `Start ${pi + 1}` : 'Start');
        label(full[full.length - 1][0], full[full.length - 1][1], 'End');
      }
      pts.forEach(([x, y], i) => {
        g.beginPath();
        g.arc(x, y, pi === active ? 10 : 7, 0, Math.PI * 2);
        g.fillStyle = c;
        g.fill();
        g.lineWidth = 2;
        g.strokeStyle = '#fff';
        g.stroke();
        g.fillStyle = '#fff';
        g.font = 'bold 11px system-ui, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(String(i + 1), x, y + 0.5);
      });
    });
    if (hover) {
      g.beginPath();
      g.arc(hover[0], hover[1], 6, 0, Math.PI * 2);
      g.fillStyle = 'rgba(255,255,255,.8)';
      g.fill();
    }
  }

  private drawTower(t: Tower, selected: boolean): void {
    const g = this.ctx;
    const def = TOWER[t.kind];
    const r = def.r;
    const rate = t.eff?.rate ?? 0;
    const kick = rate ? Math.max(0, (t.cd / rate - 0.85) / 0.15) : 0;
    g.fillStyle = 'rgba(0,0,0,.22)';
    g.beginPath();
    g.ellipse(t.x, t.y + r * 0.55, r * 1.05, r * 0.5, 0, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.arc(t.x, t.y, r, 0, Math.PI * 2);
    g.fillStyle = selected ? '#fff3b0' : def.role === 'money' ? '#fff4c9' : def.role === 'support' ? '#e4f3df' : '#f4efe2';
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = selected ? '#f7b52d' : def.role === 'money' ? '#d9a521' : 'rgba(80,60,40,.55)';
    g.stroke();
    if (['frog', 'roo', 'crab', 'dragon', 'orb', 'owl'].includes(t.kind)) {
      g.fillStyle = 'rgba(80,60,40,.6)';
      g.beginPath();
      g.arc(t.x + Math.cos(t.angle) * (r + 1), t.y + Math.sin(t.angle) * (r + 1), 3.5, 0, Math.PI * 2);
      g.fill();
    }
    const sp = this.emoji(def.icon, r * 1.7 * (1 + kick * 0.12));
    const s = sp.width / (this.scale * this.dpr);
    g.drawImage(sp, t.x - s / 2, t.y - s / 2 - kick * 2, s, s);
    const pips = (n: number, side: number, color: string) => {
      for (let i = 0; i < n; i++) {
        g.beginPath();
        g.arc(t.x + side * (r * 0.45 + i * 6.5), t.y + r + 4, 3, 0, Math.PI * 2);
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

/** A jagged lightning line through the points. */
function jag(pts: Pt[]): Pt[] {
  const out: Pt[] = [pts[0]];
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
  const th = THEMES[map.theme];
  g.setTransform(k, 0, 0, k, 0, 0);
  g.fillStyle = th.ground[0];
  g.fillRect(0, 0, W, H);
  g.beginPath();
  for (const pts of map.paths) pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.lineWidth = PATH_W + 10;
  g.strokeStyle = th.path[0];
  g.stroke();
  g.lineWidth = PATH_W - 4;
  g.strokeStyle = th.path[1];
  g.stroke();
}

export { DT };
