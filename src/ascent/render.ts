// Ascent: drawing. The base in side view, rockets from their parts, the flight, the Earth–Moon map and landings.
import { loc, scaleBar } from './units';
import { BKind, BUILDINGS, PARTS, PartId, SITES, SiteType, Spec } from './data';
import { Ascent, DesignPart, EARTH, MOON_DIST, MOON_PERIOD_H, PLANETS, Planet, altitude, orbitOf } from './physics';
import { AU, BODIES, BodyId, FS, Node, Prediction, SB, airDensity, altOf, children, relPos } from './space';
import { drawEarth } from './earth';
import { Site, State, Survivor, airless, blds, daylight, healthy, people, workers, Vessel, liveParts, partStages, earthAngle, planetAngle, planetAt, planetWindow, reachable } from './sim';

export type Mode = 'site' | 'flight' | 'space' | 'landing';
export interface View {
  mode: Mode; w: number; h: number; camX: number; sel: number | null; ghost: { kind: BKind; x: number; ok: boolean } | null;
  now: number; spaceSel: number | null; hidePeople?: boolean; padRight?: number;
  /** Space map: the Sun and the planets instead of Earth and the Moon. */
  solar?: boolean;
  /** Space map zoom (1 = the usual fit). Zooming out past the Moon switches to the planets, and back. */
  spaceZoom?: number;
}
export interface FlyMark { ref: BodyId; x: number; y: number; t: number; anchorT?: number; text: string; color: string }
export interface FlyDraw {
  fs: FS; view: BodyId; zoom: number; pred: Prediction | null; heading: number; thrust: number; target: BodyId | null;
  nodePos: { ref: BodyId; x: number; y: number } | null; marks?: FlyMark[]; chute: boolean; speedAir: number; now: number; node?: Node | null;
  /** The free space between the panels (px from the top). */ top?: number; bottom?: number;
}
export interface Hit { kind: 'vessel' | 'sat' | 'moon' | 'earth' | 'colony' | 'station'; id: number; x: number; y: number; r: number }

const TAU = Math.PI * 2;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
function mix(c1: string, c2: string, t: number): string {
  const a = parseInt(c1.slice(1), 16), b = parseInt(c2.slice(1), 16);
  const r = Math.round(lerp((a >> 16) & 255, (b >> 16) & 255, t));
  const g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, t));
  const bl = Math.round(lerp(a & 255, b & 255, t));
  return `rgb(${r},${g},${bl})`;
}
function hash(n: number) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

// ---------- rockets ----------
const TANK_DENS: Record<string, number> = { kero: 0.85, hydrolox: 0.32, methalox: 0.75, lh2: 0.12, solid: 0.6 };
export function partHeight(p: PartId): number {
  const d = PARTS[p];
  switch (d.kind) {
    case 'tank': return Math.max(0.5, d.wet! / (d.diam * d.diam * TANK_DENS[d.fuel!]));
    case 'srb': return Math.max(3, d.wet! / (d.diam * d.diam * TANK_DENS.solid));
    case 'engine': return d.diam * (d.ispVac! > 400 || p === 'swift' ? 1.25 : 0.95);
    case 'core': return p === 'sounding' ? 1.6 : 1.1;
    case 'capsule': return 2.6;
    case 'science': return 0.7;
    case 'sat': return 2.4;
    case 'cargo': return 3;
    case 'habitat': return 6;
    case 'decoupler': return 0.35;
    case 'fairing': return 0.3;
    case 'chute': return 0.45;
    case 'escape': return 3.2;
    case 'legs': return 0.6;
    case 'station': return 7;
    case 'stationmod': return p === 'hab_ring' ? 4 : 5;
    case 'heatshield': return 0.5;
    case 'power': return 0.9;
  }
  return 1;
}
export function rocketSize(parts: DesignPart[]): { h: number; w: number } {
  let h = 0, w = 1;
  for (const { p, n } of parts) {
    const d = PARTS[p];
    if (d.kind === 'srb') { w = Math.max(w, 3 + d.diam * 2 * Math.min(2, n)); continue; }
    h += partHeight(p) * (d.kind === 'tank' ? n : 1);
    w = Math.max(w, d.kind === 'engine' ? d.diam * 0.85 * n : d.diam);
  }
  return { h: Math.max(h, 1), w };
}

export interface RocketOpts {
  flame?: number; fairing?: boolean; vac?: number; time?: number; highlight?: number;
  /** Filled with where each part was drawn (pixels), for picking parts with the pointer. */
  layout?: { i: number; x0: number; x1: number; y0: number; y1: number; side?: boolean }[];
}
/** Draw a rocket standing on (cx, bottom), in pixels per metre k. Returns the plume points. */
export function drawRocket(c: CanvasRenderingContext2D, parts: DesignPart[], cx: number, bottom: number, k: number, o: RocketOpts = {}): { x: number; y: number; w: number; fuel: string }[] {
  const plumes: { x: number; y: number; w: number; fuel: string }[] = [];
  let y = bottom;
  let prevW = 1.2;
  const srbs: { y: number; p: PartId; n: number; w: number; i: number }[] = [];
  let fairing: { y: number; idx: number } | null = null;
  const placed: { i: number; y0: number; y1: number; w: number }[] = [];
  let stageBottom = bottom;
  let engineStage = true;
  for (let i = parts.length - 1; i >= 0; i--) {
    const { p, n } = parts[i];
    const d = PARTS[p];
    if (d.kind === 'srb') { srbs.push({ y: stageBottom, p, n, w: prevW, i }); continue; }
    const hgt = partHeight(p);
    const count = d.kind === 'tank' ? n : 1;
    for (let j = 0; j < count; j++) {
      const y1 = y - hgt * k;
      const W = d.kind === 'engine' ? Math.max(prevW, d.diam * 0.85 * n) : d.kind === 'decoupler' ? prevW : d.diam;
      placed.push({ i, y0: y, y1, w: W });
      o.layout?.push({ i, x0: cx - (W * k) / 2, x1: cx + (W * k) / 2, y0: y1, y1: y });
      if (d.kind === 'fairing' && !fairing) fairing = { y: y1, idx: i };
      if (o.highlight === i) { c.fillStyle = 'rgba(255,179,71,.25)'; c.fillRect(cx - (W * k) / 2 - 4, y1 - 2, W * k + 8, y - y1 + 4); }
      drawPart(c, p, n, cx, y, y1, d.kind === 'decoupler' ? prevW : d.diam, k, o.time ?? 0);
      if (d.kind === 'engine' && engineStage && o.flame) {
        const bw = d.diam * 0.85 * k;
        for (let e = 0; e < n; e++) plumes.push({ x: cx + (e - (n - 1) / 2) * bw, y, w: bw * 0.8, fuel: d.fuel! });
      }
      y = y1;
      if (d.kind !== 'decoupler' && d.kind !== 'fairing' && d.kind !== 'legs') prevW = d.kind === 'engine' ? Math.max(prevW, d.diam) : d.diam;
      if (d.kind === 'decoupler') { stageBottom = y; engineStage = false; }
    }
  }
  // Boosters strapped to the sides
  for (const b of srbs) {
    const d = PARTS[b.p];
    const hgt = partHeight(b.p) * k;
    const bw = d.diam * k;
    for (let pair = 0; pair < Math.min(2, b.n); pair++) {
      for (const side of [-1, 1]) {
        const x = cx + side * ((b.w * k) / 2 + bw * (0.5 + pair * 1.05));
        o.layout?.push({ i: b.i, x0: x - bw / 2, x1: x + bw / 2, y0: b.y - hgt, y1: b.y, side: true });
        c.fillStyle = '#d9d4c7';
        c.fillRect(x - bw / 2, b.y - hgt, bw, hgt * 0.92);
        c.fillStyle = '#b8b2a3';
        c.fillRect(x - bw / 2, b.y - hgt * 0.5, bw, hgt * 0.06);
        c.beginPath(); c.moveTo(x - bw / 2, b.y - hgt); c.quadraticCurveTo(x, b.y - hgt - bw * 1.3, x + bw / 2, b.y - hgt); c.fill();
        c.fillStyle = '#555c69';
        c.beginPath(); c.moveTo(x - bw * 0.3, b.y - hgt * 0.08); c.lineTo(x + bw * 0.3, b.y - hgt * 0.08); c.lineTo(x + bw * 0.45, b.y); c.lineTo(x - bw * 0.45, b.y); c.fill();
        if (o.flame && b.y === bottom) plumes.push({ x, y: b.y, w: bw * 0.9, fuel: 'solid' });
      }
    }
  }
  // Fairing over everything above it
  if (fairing && o.fairing !== false) {
    const above = placed.filter((q) => q.i < fairing!.idx);
    const top = above.length ? Math.min(...above.map((q) => q.y1)) : fairing.y;
    const W = Math.max(1.4, ...above.map((q) => q.w)) * 1.12 * k;
    const base = fairing.y;
    const g = c.createLinearGradient(cx - W / 2, 0, cx + W / 2, 0);
    g.addColorStop(0, '#c9ced8'); g.addColorStop(0.45, '#ffffff'); g.addColorStop(1, '#aab1be');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(cx - W / 2, base);
    c.lineTo(cx - W / 2, top + W * 0.3);
    c.quadraticCurveTo(cx - W / 2, top - W * 0.55, cx, top - W * 0.75);
    c.quadraticCurveTo(cx + W / 2, top - W * 0.55, cx + W / 2, top + W * 0.3);
    c.lineTo(cx + W / 2, base);
    c.fill();
    c.strokeStyle = 'rgba(0,0,0,.15)';
    c.beginPath(); c.moveTo(cx, base); c.lineTo(cx, top - W * 0.7); c.stroke();
  }
  return plumes;
}

function cyl(c: CanvasRenderingContext2D, x: number, y0: number, y1: number, w: number, col: string) {
  const g = c.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
  g.addColorStop(0, mix(col, '#000000', 0.35)); g.addColorStop(0.4, mix(col, '#ffffff', 0.25)); g.addColorStop(1, mix(col, '#000000', 0.45));
  c.fillStyle = g;
  c.fillRect(x - w / 2, y1, w, y0 - y1);
}
function drawPart(c: CanvasRenderingContext2D, p: PartId, n: number, cx: number, y0: number, y1: number, diam: number, k: number, time: number) {
  const d = PARTS[p];
  const w = diam * k;
  const h = y0 - y1;
  switch (d.kind) {
    case 'tank': {
      cyl(c, cx, y0, y1, w, d.color);
      c.fillStyle = d.fuel === 'hydrolox' ? 'rgba(120,60,10,.25)' : d.fuel === 'lh2' ? 'rgba(90,140,200,.35)' : 'rgba(0,0,0,.18)';
      c.fillRect(cx - w / 2, y1 + h * 0.08, w, Math.max(1, h * 0.04));
      c.fillRect(cx - w / 2, y0 - h * 0.12, w, Math.max(1, h * 0.04));
      if (d.fuel === 'kero' && h > 14) { c.fillStyle = 'rgba(30,40,70,.6)'; c.fillRect(cx - w * 0.08, y1 + h * 0.3, w * 0.16, h * 0.35); }
      break;
    }
    case 'engine': {
      const bw = d.diam * 0.85 * k;
      for (let e = 0; e < n; e++) {
        const x = cx + (e - (n - 1) / 2) * bw;
        c.fillStyle = '#4a5160';
        c.fillRect(x - bw * 0.22, y1, bw * 0.44, h * 0.3);
        const g = c.createLinearGradient(x - bw / 2, 0, x + bw / 2, 0);
        g.addColorStop(0, '#3a3f4a'); g.addColorStop(0.45, d.salvaged ? '#9a7b5a' : '#9aa3b2'); g.addColorStop(1, '#2c3039');
        c.fillStyle = g;
        c.beginPath();
        c.moveTo(x - bw * 0.18, y1 + h * 0.28);
        c.lineTo(x + bw * 0.18, y1 + h * 0.28);
        c.quadraticCurveTo(x + bw * 0.3, y1 + h * 0.7, x + bw * 0.48, y0);
        c.lineTo(x - bw * 0.48, y0);
        c.quadraticCurveTo(x - bw * 0.3, y1 + h * 0.7, x - bw * 0.18, y1 + h * 0.28);
        c.fill();
      }
      break;
    }
    case 'core': {
      c.fillStyle = d.color;
      if (p === 'sounding') {
        c.beginPath(); c.moveTo(cx - w / 2, y0); c.quadraticCurveTo(cx - w / 2, y1 + h * 0.2, cx, y1); c.quadraticCurveTo(cx + w / 2, y1 + h * 0.2, cx + w / 2, y0); c.fill();
        c.fillStyle = '#e04a3a'; c.fillRect(cx - w / 2, y0 - h * 0.12, w, h * 0.08);
      } else {
        cyl(c, cx, y0, y0 - h * 0.45, w, '#c9d2e0');
        c.fillStyle = '#d8dee8';
        c.beginPath(); c.moveTo(cx - w / 2, y0 - h * 0.45); c.lineTo(cx - w * 0.2, y1); c.lineTo(cx + w * 0.2, y1); c.lineTo(cx + w / 2, y0 - h * 0.45); c.fill();
        c.fillStyle = '#3fd0ff'; c.fillRect(cx - w * 0.08, y0 - h * 0.3, w * 0.16, h * 0.1);
      }
      break;
    }
    case 'capsule': {
      const g = c.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0);
      g.addColorStop(0, '#9aa2b0'); g.addColorStop(0.45, '#f4f6fa'); g.addColorStop(1, '#7d8594');
      c.fillStyle = g;
      c.beginPath(); c.moveTo(cx - w / 2, y0); c.lineTo(cx - w * 0.18, y1 + h * 0.08); c.lineTo(cx + w * 0.18, y1 + h * 0.08); c.lineTo(cx + w / 2, y0); c.fill();
      c.fillStyle = '#5a3a28'; c.fillRect(cx - w / 2, y0 - h * 0.06, w, h * 0.06);
      c.fillStyle = '#26324a'; c.beginPath(); c.arc(cx - w * 0.12, y0 - h * 0.45, w * 0.07, 0, TAU); c.arc(cx + w * 0.12, y0 - h * 0.45, w * 0.07, 0, TAU); c.fill();
      c.fillStyle = '#c33'; c.fillRect(cx - w * 0.16, y1, w * 0.32, h * 0.08);
      break;
    }
    case 'science': cyl(c, cx, y0, y1, w, d.color); c.fillStyle = '#333'; c.fillRect(cx - w / 2, y1 + h * 0.4, w, h * 0.15); break;
    case 'sat': {
      cyl(c, cx, y0, y1 + h * 0.2, w * 0.7, '#d8c98a');
      c.fillStyle = '#1e3a7a';
      c.fillRect(cx - w * 0.5, y1 + h * 0.25, w * 0.12, h * 0.6);
      c.fillRect(cx + w * 0.38, y1 + h * 0.25, w * 0.12, h * 0.6);
      c.fillStyle = d.color; c.beginPath(); c.arc(cx, y1 + h * 0.15, w * 0.18, 0, TAU); c.fill();
      break;
    }
    case 'cargo': cyl(c, cx, y0, y1, w, d.color); c.strokeStyle = 'rgba(0,0,0,.3)'; c.strokeRect(cx - w / 2 + 2, y1 + 2, w - 4, h - 4); break;
    case 'habitat': {
      cyl(c, cx, y0, y1 + h * 0.05, w, d.color);
      c.fillStyle = '#ffd36a';
      for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(cx - w * 0.25 + i * w * 0.25, y1 + h * 0.4, w * 0.06, 0, TAU); c.fill(); }
      break;
    }
    case 'decoupler': c.fillStyle = '#4d5566'; c.fillRect(cx - w / 2, y1, w, h); c.fillStyle = '#e8b13a'; c.fillRect(cx - w / 2, y1 + h * 0.35, w, h * 0.3); break;
    case 'fairing': c.fillStyle = '#a8afbb'; c.fillRect(cx - w / 2, y1, w, h); break;
    case 'chute': c.fillStyle = d.color; c.beginPath(); c.ellipse(cx, y0, w * 0.4, h, 0, Math.PI, TAU); c.fill(); break;
    case 'escape': {
      c.strokeStyle = '#c84a3a'; c.lineWidth = Math.max(1, k * 0.12);
      c.beginPath(); c.moveTo(cx - w * 0.45, y0); c.lineTo(cx, y1 + h * 0.35); c.lineTo(cx + w * 0.45, y0); c.stroke();
      c.fillStyle = '#e95e4a'; c.fillRect(cx - w * 0.15, y1 + h * 0.1, w * 0.3, h * 0.3);
      c.beginPath(); c.moveTo(cx - w * 0.15, y1 + h * 0.1); c.lineTo(cx, y1); c.lineTo(cx + w * 0.15, y1 + h * 0.1); c.fill();
      c.lineWidth = 1;
      break;
    }
    case 'station': {
      cyl(c, cx, y0, y1 + h * 0.12, w * 0.8, d.color);
      c.fillStyle = '#c9d2e0'; c.beginPath(); c.moveTo(cx - w * 0.4, y1 + h * 0.12); c.lineTo(cx - w * 0.15, y1); c.lineTo(cx + w * 0.15, y1); c.lineTo(cx + w * 0.4, y1 + h * 0.12); c.fill();
      c.fillStyle = '#1e3a7a';
      c.fillRect(cx - w * 0.5, y1 + h * 0.25, w * 0.1, h * 0.55);
      c.fillRect(cx + w * 0.4, y1 + h * 0.25, w * 0.1, h * 0.55);
      c.fillStyle = '#3fd0ff'; for (let i = 0; i < 3; i++) c.fillRect(cx - w * 0.25 + i * w * 0.2, y1 + h * 0.45, w * 0.1, h * 0.06);
      break;
    }
    case 'stationmod': {
      if (p === 'hab_ring') {
        cyl(c, cx, y0, y1, w * 0.5, '#cfd5de');
        c.fillStyle = d.color; c.beginPath(); c.ellipse(cx, (y0 + y1) / 2, w / 2, h * 0.32, 0, 0, TAU); c.fill();
        c.fillStyle = '#ffd36a'; for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(cx - w * 0.3 + i * w * 0.2, (y0 + y1) / 2, w * 0.04, 0, TAU); c.fill(); }
      } else {
        cyl(c, cx, y0, y1, w * 0.9, d.color);
        c.fillStyle = 'rgba(0,0,0,.2)'; c.fillRect(cx - w * 0.45, y1 + h * 0.48, w * 0.9, h * 0.04);
      }
      break;
    }
    case 'heatshield': {
      c.fillStyle = d.color; c.beginPath(); c.ellipse(cx, y1 + h * 0.3, w / 2, h * 0.7, 0, 0, Math.PI); c.fill();
      c.fillRect(cx - w / 2, y1, w, h * 0.3);
      break;
    }
    case 'power': {
      // An RTG: a finned drum with a warm glow.
      c.fillStyle = '#5a616b';
      c.fillRect(cx - w * 0.75, y1 + h * 0.2, w * 0.4, h * 0.6);
      c.fillRect(cx + w * 0.35, y1 + h * 0.2, w * 0.4, h * 0.6);
      cyl(c, cx, y0, y1, w * 0.7, d.color);
      c.fillStyle = 'rgba(255,120,60,.55)'; c.fillRect(cx - w * 0.12, y1 + h * 0.42, w * 0.24, h * 0.14);
      break;
    }
    case 'legs': {
      c.strokeStyle = '#9aa3b2'; c.lineWidth = Math.max(1.5, k * 0.15);
      for (const s of [-1, 1]) { c.beginPath(); c.moveTo(cx + s * w * 0.3, y1); c.lineTo(cx + s * w * 0.75, y0 + h * 1.6); c.stroke(); }
      c.lineWidth = 1;
      break;
    }
  }
  void time;
}

export function drawPlumes(c: CanvasRenderingContext2D, plumes: { x: number; y: number; w: number; fuel: string }[], power: number, vac: number, t: number) {
  if (power <= 0) return;
  c.save();
  c.globalCompositeOperation = 'lighter';
  for (const pl of plumes) {
    const len = pl.w * (2.2 + 3 * vac) * (0.6 + 0.4 * power) * (0.9 + 0.2 * Math.sin(t * 40 + pl.x));
    const spread = pl.w * (0.5 + vac * 1.6);
    const col = pl.fuel === 'lh2' ? ['rgba(235,225,255,0.7)', 'rgba(170,150,255,0)'] : pl.fuel === 'hydrolox' ? ['rgba(190,220,255,0.9)', 'rgba(120,160,255,0.0)'] : pl.fuel === 'methalox' ? ['rgba(215,205,255,0.95)', 'rgba(110,80,255,0)'] : pl.fuel === 'solid' ? ['rgba(255,250,220,1)', 'rgba(255,170,60,0)'] : ['rgba(255,240,200,1)', 'rgba(255,120,30,0)'];
    const g = c.createLinearGradient(0, pl.y, 0, pl.y + len);
    g.addColorStop(0, col[0]); g.addColorStop(1, col[1]);
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(pl.x - pl.w / 2, pl.y);
    c.quadraticCurveTo(pl.x - spread, pl.y + len * 0.4, pl.x, pl.y + len);
    c.quadraticCurveTo(pl.x + spread, pl.y + len * 0.4, pl.x + pl.w / 2, pl.y);
    c.fill();
  }
  c.restore();
}

// ---------- people ----------
interface Walker { x: number; tx: number; phase: number; wait: number }
const SHIRT: Record<Spec, string> = { none: '#c9a46b', engineer: '#f0a030', scientist: '#f2f2f2', scavenger: '#6b8f3a', pilot: '#4a7bd0' };
const SKIN = ['#f1c9a5', '#d9a273', '#a86b42', '#7a4a2a', '#e8b98d'];

// ---------- the renderer ----------
export class Renderer {
  c: CanvasRenderingContext2D;
  dpr = 1;
  w = 800;
  h = 600;
  walkers = new Map<number, Walker>();
  skylines = new Map<number, { x: number; w: number; h: number; cut: number }[]>();
  stars: { x: number; y: number; r: number }[] = [];
  // flight effects
  smoke: { x: number; y: number; r: number; a: number; vx: number; vy: number }[] = [];
  debris: { parts: DesignPart[]; x: number; y: number; vx: number; vy: number; rot: number; vr: number; age: number }[] = [];
  trail: { x: number; y: number }[] = [];
  lastStage = 0;
  lastSrb = 0;
  constructor(public canvas: HTMLCanvasElement) {
    this.c = canvas.getContext('2d')!;
    for (let i = 0; i < 260; i++) this.stars.push({ x: hash(i), y: hash(i + 500), r: hash(i + 900) < 0.08 ? 1.6 : 0.8 });
  }
  resize(w: number, h: number) {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = w; this.h = h;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
  }
  slot(): number { return clamp(Math.min(this.h / 8.2, this.w / 5), 40, 104); }
  groundY(): number { return this.h * 0.76; }

  // ===== the base =====
  drawSite(s: State, st: Site, v: View) {
    const c = this.c;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const S = this.slot();
    const gy = this.groundY();
    const W = SITES[st.type].width;
    const light = daylight(st, s.t);
    const moon = st.body !== 'earth';
    const mars = st.body === 'mars';
    const ceres = st.body === 'ceres';
    this.sky(s, st, light);
    // Distant skyline (parallax)
    if (!moon) this.skyline(st, v.camX * 0.25, gy, light, 0.55, 1);
    this.skyline(st, v.camX * 0.5, gy, light, 0.8, 2);
    // Ground
    const g = c.createLinearGradient(0, gy, 0, this.h);
    if (mars) { g.addColorStop(0, mix('#b8653a', '#3a1c12', 1 - Math.max(0.15, light) * 0.85)); g.addColorStop(1, '#1e0e08'); }
    else if (ceres) { g.addColorStop(0, mix('#5a5752', '#232220', 1 - light * 0.7)); g.addColorStop(1, '#121112'); }
    else if (moon) { g.addColorStop(0, mix('#8d8a86', '#3a3a3e', 1 - light * 0.8)); g.addColorStop(1, '#202024'); }
    else { g.addColorStop(0, mix('#6a5a3e', '#1e1a14', 1 - Math.max(0.15, light))); g.addColorStop(1, '#120e0a'); }
    c.fillStyle = g;
    c.fillRect(0, gy, this.w, this.h - gy);
    if (!moon) { c.fillStyle = mix('#59693a', '#1a2012', 1 - Math.max(0.15, light)); c.fillRect(0, gy - 2, this.w, 5); }
    // Site bounds: ruins on both edges
    const x0 = -v.camX, x1 = W * S - v.camX;
    this.edgeRuins(x0, gy, S, -1, light, moon);
    this.edgeRuins(x1, gy, S, 1, light, moon);
    // Craters / pebbles
    for (let i = 0; i < W * 2; i++) {
      const px = x0 + (i + hash(i + st.id * 10)) * S * 0.5;
      if (px < -20 || px > this.w + 20) continue;
      c.fillStyle = moon ? 'rgba(0,0,0,.25)' : 'rgba(0,0,0,.18)';
      c.beginPath(); c.ellipse(px, gy + 12 + hash(i * 3) * (this.h - gy - 30), 6 + hash(i) * 10, 2 + hash(i) * 3, 0, 0, TAU); c.fill();
    }
    // Ceres: the bright salt flats
    if (ceres) for (let i = 0; i < W / 3; i++) {
      const px = x0 + (i * 3 + hash(i * 5 + 2) * 2) * S;
      if (px < -60 || px > this.w + 60) continue;
      const py = gy + 18 + hash(i * 7) * (this.h - gy - 40);
      c.fillStyle = `rgba(235,240,245,${0.25 + 0.35 * light})`;
      c.beginPath(); c.ellipse(px, py, 14 + hash(i) * 26, 3 + hash(i + 1) * 4, 0, 0, TAU); c.fill();
    }
    // Slot grid hint while placing
    if (v.ghost) {
      c.strokeStyle = 'rgba(255,255,255,.08)';
      for (let i = 0; i <= W; i++) { c.beginPath(); c.moveTo(x0 + i * S, gy); c.lineTo(x0 + i * S, gy + 10); c.stroke(); }
    }
    // Night glow
    const night = 1 - light;
    // Buildings
    const sorted = [...st.bld].sort((a, b) => a.x - b.x);
    for (const b of sorted) {
      const bx = b.x * S - v.camX;
      const bw = BUILDINGS[b.kind].size * S;
      if (bx > this.w + 40 || bx + bw < -40) continue;
      this.building(s, st, b.kind, bx, gy, bw, S, b.done ? 1 : b.prog / BUILDINGS[b.kind].build, b.id === v.sel, night, v.now, workers(s, b).length, b.level, b.damagedUntil ? b.damagedUntil > s.t : false);
      if (b.kind === 'pad' && b.done) {
        const r = s.rockets.find((x) => x.site === st.id && x.done);
        if (r) {
          const sz = rocketSize(r.parts);
          const k = Math.min((S * 3.6) / sz.h, (bw * 0.5) / sz.w, S * 0.6);
          drawRocket(c, r.parts, bx + bw * 0.42, gy - S * 0.18, k);
        }
      }
      if (b.kind === 'assembly' && b.done) {
        const r = s.rockets.find((x) => x.site === st.id && !x.done);
        if (r) {
          c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(bx + bw * 0.1, gy - S * 2.3, bw * 0.8, 8);
          c.fillStyle = '#ffb347'; c.fillRect(bx + bw * 0.1, gy - S * 2.3, bw * 0.8 * Math.min(1, r.prog / r.need), 8);
        }
      }
    }
    // Campfire near the first shelter at night
    const home = st.bld.find((b) => b.kind === 'shelter' || b.kind === 'habitat');
    if (home && !moon) {
      const fx = (home.x + BUILDINGS[home.kind].size + 0.4) * S - v.camX;
      this.fire(fx, gy, S, v.now, night);
    }
    // People
    if (!v.hidePeople) this.people(s, st, v, S, gy);
    // Ghost
    if (v.ghost) {
      const gx = v.ghost.x * S - v.camX;
      const bw = BUILDINGS[v.ghost.kind].size * S;
      c.globalAlpha = 0.55;
      this.building(s, st, v.ghost.kind, gx, gy, bw, S, 1, false, 0, v.now, 0, 1, false);
      c.globalAlpha = 1;
      c.fillStyle = v.ghost.ok ? 'rgba(126,231,135,.25)' : 'rgba(255,123,114,.3)';
      c.fillRect(gx, gy - S * 2.6, bw, S * 2.6);
      c.strokeStyle = v.ghost.ok ? '#7ee787' : '#ff7b72';
      c.strokeRect(gx + 0.5, gy - S * 2.6, bw - 1, S * 2.6);
    }
    // Weather
    this.weather(st, v.now, gy);
  }

  sky(s: State, st: Site, light: number) {
    const c = this.c;
    const gy = this.groundY();
    const mars = st.body === 'mars';
    if (st.body === 'ceres') {
      c.fillStyle = '#010207';
      c.fillRect(0, 0, this.w, this.h);
      this.starfield(1);
      // A small, far Sun, racing across the sky: a day on Ceres is 9 hours.
      if (light > 0.02) {
        const ang = (TAU * s.t) / 9.07;
        const sx = this.w / 2 - Math.cos(ang) * this.w * 0.42, sy = gy - light * gy * 0.8;
        const gg = c.createRadialGradient(sx, sy, 1, sx, sy, 24);
        gg.addColorStop(0, 'rgba(255,250,230,.9)'); gg.addColorStop(1, 'rgba(255,230,180,0)');
        c.fillStyle = gg; c.beginPath(); c.arc(sx, sy, 24, 0, TAU); c.fill();
        c.fillStyle = '#fffbe8'; c.beginPath(); c.arc(sx, sy, 5, 0, TAU); c.fill();
      }
      // Jupiter, a bright point
      c.fillStyle = '#f3d9b0'; c.beginPath(); c.arc(this.w * 0.22, this.h * 0.16, 2.2, 0, TAU); c.fill();
      return;
    }
    if (st.body === 'moon') {
      c.fillStyle = '#020309';
      c.fillRect(0, 0, this.w, this.h);
      this.starfield(1);
      // Earth hanging in the sky
      const ex = this.w * 0.78, ey = this.h * 0.22, er = Math.min(this.w, this.h) * 0.06;
      drawEarth(c, ex, ey, er, s.t);
      // Sun
      if (light > 0.02) {
        const sx = this.w * (0.15 + 0.7 * ((s.t % 708) / 354 % 1)), sy = this.h * 0.12;
        c.fillStyle = '#fffbe8'; c.beginPath(); c.arc(sx, sy, 10, 0, TAU); c.fill();
      }
      return;
    }
    const sunAlt = Math.sin(TAU * (s.t / 24 - 0.25));
    let top: string, bot: string;
    // Mars: a butterscotch sky by day and blue sunsets.
    const day = mars ? ['#b98a5e', '#e2c39b'] : ['#4a86d0', '#c9d9d6'], dusk = mars ? ['#2c3550', '#7a9cc4'] : ['#2b2a58', '#f08a4b'], night = ['#04060f', '#141c34'];
    if (sunAlt > 0.3) { top = day[0]; bot = day[1]; }
    else if (sunAlt > -0.05) { const t = (sunAlt + 0.05) / 0.35; top = mix(dusk[0], day[0], t); bot = mix(dusk[1], day[1], t); }
    else if (sunAlt > -0.3) { const t = (sunAlt + 0.3) / 0.25; top = mix(night[0], dusk[0], t); bot = mix(night[1], dusk[1], t); }
    else { top = night[0]; bot = night[1]; }
    const tint: Record<string, string> = { cloudy: '#8a909a', storm: '#9a7348', acid: '#7d8a5a' };
    if (tint[st.weather]) { top = mix(top.startsWith('#') ? top : rgbToHex(top), tint[st.weather], 0.55 * Math.max(0.3, light)); bot = mix(bot.startsWith('#') ? bot : rgbToHex(bot), tint[st.weather], 0.6 * Math.max(0.3, light)); }
    const g = c.createLinearGradient(0, 0, 0, gy);
    g.addColorStop(0, top); g.addColorStop(1, bot);
    c.fillStyle = g;
    c.fillRect(0, 0, this.w, gy + 4);
    if (sunAlt < 0.1) this.starfield(clamp((0.1 - sunAlt) * 3, 0, 1) * (st.weather === 'clear' ? 1 : 0.3));
    // Sun or moon arc across the sky
    const ang = ((s.t % 24) / 24) * TAU - Math.PI / 2;
    const sx = this.w / 2 + Math.cos(ang - Math.PI / 2) * this.w * 0.42;
    const sy = gy - Math.sin(ang + Math.PI / 2) * -1 * gy * 0.8;
    void sy;
    if (sunAlt > -0.1) {
      const y = gy - sunAlt * gy * 0.85;
      const gg = c.createRadialGradient(sx, y, 2, sx, y, 60);
      gg.addColorStop(0, 'rgba(255,240,200,.9)'); gg.addColorStop(1, 'rgba(255,200,120,0)');
      c.fillStyle = gg; c.beginPath(); c.arc(sx, y, 60, 0, TAU); c.fill();
      c.fillStyle = '#fff6dc'; c.beginPath(); c.arc(sx, y, 14, 0, TAU); c.fill();
    } else if (!mars) {
      const mx = this.w / 2 + Math.cos(ang + Math.PI / 2) * this.w * 0.42;
      const y = gy + sunAlt * gy * 0.85;
      c.fillStyle = '#e8ecf5'; c.beginPath(); c.arc(mx, y, 11, 0, TAU); c.fill();
      c.fillStyle = 'rgba(4,6,15,.85)'; c.beginPath(); c.arc(mx + 5, y - 2, 10, 0, TAU); c.fill();
    }
    if (st.weather === 'cloudy' || st.weather === 'storm' || st.weather === 'acid') {
      c.fillStyle = st.weather === 'storm' ? 'rgba(120,90,50,.35)' : 'rgba(90,95,105,.35)';
      for (let i = 0; i < 9; i++) {
        const cx = ((i * 211 + this.walkClock * 6) % (this.w + 400)) - 200;
        c.beginPath(); c.ellipse(cx, 40 + (i % 3) * 30, 120 + (i % 4) * 30, 24, 0, 0, TAU); c.fill();
      }
    }
  }
  walkClock = 0;
  starfield(a: number) {
    if (a <= 0) return;
    const c = this.c;
    c.fillStyle = `rgba(255,255,255,${a})`;
    for (const st of this.stars) c.fillRect(st.x * this.w, st.y * this.h * 0.75, st.r, st.r);
  }
  skyline(st: Site, off: number, gy: number, light: number, depth: number, layer: number) {
    const c = this.c;
    const key = st.id * 10 + layer;
    let sk = this.skylines.get(key);
    if (!sk) {
      sk = [];
      let x = -400;
      let i = 0;
      while (x < 6000) {
        const w = 30 + hash(key * 100 + i) * 70;
        const S = this.slot();
        const h = st.body !== 'earth' ? S * (0.2 + hash(key + i * 7) * 0.8) : S * ((layer === 1 ? 1.0 : 0.45) + hash(key + i * 7) * (layer === 1 ? 1.7 : 1.15));
        sk.push({ x, w, h, cut: hash(i * 13 + key) });
        x += w + hash(i * 3 + key) * 30;
        i++;
      }
      this.skylines.set(key, sk);
    }
    const haze = st.body === 'ceres' ? '#2e2d2c' : st.body === 'moon' ? '#3a3a40' : st.body === 'mars' ? '#c08a62' : st.weather === 'storm' ? '#8a6a48' : '#8e9aa6';
    const base0 = st.body === 'ceres' ? (layer === 1 ? '#2e2d2b' : '#44423e') : st.body === 'moon' ? (layer === 1 ? '#3a3a40' : '#55555c') : st.body === 'mars' ? (layer === 1 ? '#7a3e24' : '#94502e') : layer === 1 ? '#4a4450' : '#3a322c';
    const base = airless(st.body) ? base0 : rgbToHex(mix(base0, haze, (layer === 1 ? 0.5 : 0.22) * light));
    c.fillStyle = mix(base, '#05060c', clamp(1 - light, 0, 0.85) * depth);
    const wrap = 6400;
    for (const b of sk) {
      let x = ((b.x - off) % wrap + wrap) % wrap - 400;
      if (x > this.w + 100) continue;
      if (st.body !== 'earth') {
        c.beginPath(); c.ellipse(x + b.w / 2, gy, b.w, b.h, 0, Math.PI, TAU); c.fill();
        continue;
      }
      c.beginPath();
      c.moveTo(x, gy);
      c.lineTo(x, gy - b.h);
      if (b.cut > 0.5) { c.lineTo(x + b.w * 0.3, gy - b.h); c.lineTo(x + b.w * 0.5, gy - b.h * (0.6 + b.cut * 0.2)); c.lineTo(x + b.w * 0.7, gy - b.h * 0.85); }
      c.lineTo(x + b.w, gy - b.h * (b.cut > 0.5 ? 0.7 : 1));
      c.lineTo(x + b.w, gy);
      c.fill();
      // A few windows lit at night
      if (layer === 2 && light < 0.3 && b.cut > 0.8) {
        c.fillStyle = 'rgba(255,200,120,.5)';
        c.fillRect(x + b.w * 0.3, gy - b.h * 0.5, 3, 4);
        c.fillStyle = mix(base, '#05060c', clamp(1 - light, 0, 0.85) * depth);
      }
      x += 0;
    }
  }
  edgeRuins(x: number, gy: number, S: number, dir: number, light: number, moon: boolean) {
    const c = this.c;
    if (moon) {
      c.fillStyle = mix('#5d5c5a', '#1a1a1c', 1 - light);
      c.beginPath(); c.moveTo(x, gy); c.quadraticCurveTo(x + dir * S * 1.5, gy - S * 1.4, x + dir * S * 4, gy - S * 0.8); c.lineTo(x + dir * S * 10, gy - S); c.lineTo(x + dir * S * 10, gy + 4); c.fill();
      return;
    }
    c.fillStyle = mix('#3c3430', '#0c0a0a', 1 - Math.max(0.1, light));
    for (let i = 0; i < 5; i++) {
      const bx = x + dir * (S * 0.4 + i * S * 1.2);
      const h = S * (1.2 + hash(i * 9 + dir) * 2.6);
      const w = S * (0.8 + hash(i * 5 + dir) * 0.5);
      c.beginPath();
      c.moveTo(bx, gy);
      c.lineTo(bx, gy - h);
      c.lineTo(bx + dir * w * 0.4, gy - h * 0.8);
      c.lineTo(bx + dir * w, gy - h * 0.95);
      c.lineTo(bx + dir * w, gy);
      c.fill();
    }
    c.fillStyle = 'rgba(255,255,255,.6)';
    c.font = `${Math.round(S * 0.22)}px system-ui`;
    c.textAlign = 'center';
    c.fillText(dir < 0 ? '◀ ruins' : 'ruins ▶', x + dir * S * 0.9, gy + S * 0.4);
  }
  fire(x: number, gy: number, S: number, t: number, night: number) {
    const c = this.c;
    c.fillStyle = '#3a2a1a';
    c.fillRect(x - S * 0.15, gy - 3, S * 0.3, 4);
    if (night > 0.3) {
      const g = c.createRadialGradient(x, gy - 6, 2, x, gy - 6, S * 1.4);
      g.addColorStop(0, `rgba(255,160,60,${0.35 * night})`); g.addColorStop(1, 'rgba(255,120,40,0)');
      c.fillStyle = g; c.beginPath(); c.arc(x, gy - 6, S * 1.4, 0, TAU); c.fill();
    }
    for (let i = 0; i < 3; i++) {
      const f = 0.7 + 0.3 * Math.sin(t * 9 + i * 2);
      c.fillStyle = i === 0 ? '#ffcc55' : i === 1 ? '#ff8833' : '#ff5522';
      c.beginPath(); c.moveTo(x - S * 0.1 + i * 3, gy - 2); c.quadraticCurveTo(x + (i - 1) * 3, gy - S * 0.35 * f, x + S * 0.1 - i * 2, gy - 2); c.fill();
    }
  }

  building(s: State, st: Site, kind: BKind, x: number, gy: number, w: number, S: number, prog: number, sel: boolean, night: number, t: number, nw: number, level: number, dmg: boolean) {
    const c = this.c;
    const done = prog >= 1;
    const lit = night > 0.4;
    const win = lit ? '#ffd27a' : '#2a3448';
    const hgt = (f: number) => S * f;
    c.save();
    if (!done) c.globalAlpha *= 0.35 + prog * 0.4;
    const box = (bx: number, by: number, bw: number, bh: number, col: string) => { c.fillStyle = col; c.fillRect(bx, by, bw, bh); };
    const pad = S * 0.06;
    const L = x + pad, R = x + w - pad, Wd = R - L;
    switch (kind) {
      case 'shelter': {
        c.fillStyle = '#8a6a4a'; c.beginPath(); c.moveTo(L, gy); c.lineTo(L + Wd / 2, gy - hgt(1.1)); c.lineTo(R, gy); c.fill();
        c.fillStyle = '#6a7a5a'; c.beginPath(); c.moveTo(L + Wd * 0.5, gy - hgt(1.1)); c.lineTo(R, gy); c.lineTo(L + Wd * 0.75, gy); c.fill();
        c.fillStyle = lit ? '#ffb85a' : '#2a1e14'; c.beginPath(); c.moveTo(L + Wd * 0.38, gy); c.lineTo(L + Wd / 2, gy - hgt(0.5)); c.lineTo(L + Wd * 0.62, gy); c.fill();
        break;
      }
      case 'bunkhouse': {
        c.fillStyle = '#7d848c'; c.beginPath(); c.moveTo(L, gy); c.lineTo(L, gy - hgt(0.6)); c.quadraticCurveTo(L + Wd / 2, gy - hgt(1.6), R, gy - hgt(0.6)); c.lineTo(R, gy); c.fill();
        c.strokeStyle = 'rgba(0,0,0,.2)';
        for (let i = 1; i < 8; i++) { c.beginPath(); c.moveTo(L + (Wd * i) / 8, gy); c.lineTo(L + (Wd * i) / 8, gy - hgt(0.8 + 0.4 * Math.sin((Math.PI * i) / 8))); c.stroke(); }
        for (let i = 0; i < 3; i++) box(L + Wd * (0.18 + i * 0.25), gy - hgt(0.55), S * 0.18, S * 0.16, win);
        break;
      }
      case 'greenhouse': {
        c.fillStyle = 'rgba(170,220,200,.35)'; c.beginPath(); c.moveTo(L, gy); c.quadraticCurveTo(L, gy - hgt(1.3), L + Wd / 2, gy - hgt(1.3)); c.quadraticCurveTo(R, gy - hgt(1.3), R, gy); c.fill();
        c.strokeStyle = '#9aa3a0'; c.lineWidth = 1.5; c.stroke(); c.lineWidth = 1;
        for (let i = 0; i < 7; i++) { c.fillStyle = st.weather === 'acid' ? '#8a9a3a' : '#4caf50'; c.beginPath(); c.arc(L + Wd * (0.12 + i * 0.13), gy - S * 0.18, S * 0.14, 0, TAU); c.fill(); }
        break;
      }
      case 'well': {
        box(L + Wd * 0.2, gy - hgt(1.6), Wd * 0.6, hgt(0.6), '#5a7a9a');
        c.strokeStyle = '#7a7a7a'; c.lineWidth = 2;
        c.beginPath(); c.moveTo(L + Wd * 0.25, gy); c.lineTo(L + Wd * 0.3, gy - hgt(1)); c.moveTo(R - Wd * 0.25, gy); c.lineTo(R - Wd * 0.3, gy - hgt(1)); c.stroke(); c.lineWidth = 1;
        box(L + Wd * 0.45, gy - hgt(1), Wd * 0.1, hgt(1), '#6a6a6a');
        break;
      }
      case 'salvage': {
        c.fillStyle = '#5a4a3a'; c.beginPath(); c.moveTo(L, gy); c.lineTo(L + Wd * 0.2, gy - hgt(0.7)); c.lineTo(L + Wd * 0.45, gy - hgt(0.5)); c.lineTo(L + Wd * 0.55, gy); c.fill();
        c.fillStyle = '#6a5c4c'; c.beginPath(); c.moveTo(L + Wd * 0.4, gy); c.lineTo(L + Wd * 0.6, gy - hgt(0.45)); c.lineTo(L + Wd * 0.8, gy); c.fill();
        c.strokeStyle = '#c8a040'; c.lineWidth = 3; c.beginPath(); c.moveTo(R - Wd * 0.1, gy); c.lineTo(R - Wd * 0.1, gy - hgt(1.6)); c.lineTo(L + Wd * 0.3, gy - hgt(1.4)); c.stroke(); c.lineWidth = 1;
        c.strokeStyle = '#999'; c.beginPath(); c.moveTo(L + Wd * 0.32, gy - hgt(1.4)); c.lineTo(L + Wd * 0.32, gy - hgt(0.8 + 0.1 * Math.sin(t))); c.stroke();
        c.strokeStyle = 'rgba(160,160,160,.6)'; for (let i = 0; i <= 10; i++) { c.beginPath(); c.moveTo(L + (Wd * i) / 10, gy); c.lineTo(L + (Wd * i) / 10, gy - hgt(0.3)); c.stroke(); }
        break;
      }
      case 'smelter': case 'lsmelter': {
        box(L, gy - hgt(1.1), Wd * 0.7, hgt(1.1), kind === 'smelter' ? '#8a4a3a' : '#7a7a80');
        box(L + Wd * 0.75, gy - hgt(2), Wd * 0.14, hgt(2), '#5a3a30');
        const glow = nw > 0 ? 0.6 + 0.4 * Math.sin(t * 5) : 0.15;
        box(L + Wd * 0.2, gy - hgt(0.55), Wd * 0.25, hgt(0.4), `rgba(255,${120 + glow * 80},40,${0.4 + glow * 0.5})`);
        if (nw > 0 && kind === 'smelter') this.puffs(L + Wd * 0.82, gy - hgt(2), t, S, '#6a6a6a');
        break;
      }
      case 'handgen': {
        c.strokeStyle = '#8a8a8a'; c.lineWidth = 2;
        const cx = L + Wd / 2, cy = gy - hgt(0.4), r = S * 0.3;
        c.beginPath(); c.arc(cx, cy, r, 0, TAU); c.stroke();
        const a = nw > 0 ? t * 6 : 0;
        for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.cos(a + (i * Math.PI) / 2) * r, cy + Math.sin(a + (i * Math.PI) / 2) * r); c.stroke(); }
        c.lineWidth = 1;
        box(L + Wd * 0.05, gy - hgt(0.35), Wd * 0.2, hgt(0.35), '#3a5a3a');
        box(L + Wd * 0.08, gy - hgt(0.3), Wd * 0.05, hgt(0.06), nw > 0 ? '#7ee787' : '#333');
        break;
      }
      case 'lab': {
        box(L, gy - hgt(1.2), Wd, hgt(1.2), '#c8ccd4');
        c.fillStyle = '#e8ecf2'; c.beginPath(); c.arc(L + Wd * 0.7, gy - hgt(1.2), Wd * 0.18, Math.PI, TAU); c.fill();
        for (let i = 0; i < 3; i++) box(L + Wd * (0.1 + i * 0.18), gy - hgt(0.85), S * 0.2, S * 0.2, win);
        c.strokeStyle = '#999'; c.beginPath(); c.moveTo(L + Wd * 0.2, gy - hgt(1.2)); c.lineTo(L + Wd * 0.2, gy - hgt(1.7)); c.stroke();
        break;
      }
      case 'beacon': {
        c.strokeStyle = '#b0b0b0'; c.lineWidth = 1.5;
        const cx = L + Wd / 2, top = gy - hgt(2.6 + (level > 1 ? 0.6 : 0));
        c.beginPath(); c.moveTo(cx - Wd * 0.3, gy); c.lineTo(cx, top); c.lineTo(cx + Wd * 0.3, gy); c.stroke();
        for (let i = 1; i < 6; i++) { const yy = gy - ((gy - top) * i) / 6; const ww = Wd * 0.3 * (1 - i / 6); c.beginPath(); c.moveTo(cx - ww, yy); c.lineTo(cx + ww, yy); c.stroke(); }
        c.lineWidth = 1;
        if (Math.sin(t * 3) > 0) { c.fillStyle = '#ff4a3a'; c.beginPath(); c.arc(cx, top, 3, 0, TAU); c.fill(); }
        box(cx - Wd * 0.25, gy - hgt(0.4), Wd * 0.5, hgt(0.4), '#4a5060');
        break;
      }
      case 'landfill': {
        c.fillStyle = '#5a5040'; c.beginPath(); c.moveTo(L, gy); c.quadraticCurveTo(L + Wd * 0.3, gy - hgt(1.3), L + Wd * 0.62, gy); c.fill();
        c.fillStyle = '#6a5a48'; for (let i = 0; i < 6; i++) c.fillRect(L + Wd * (0.08 + i * 0.08), gy - hgt(0.3 + 0.12 * Math.sin(i * 2.1)), 5, 4);
        box(L + Wd * 0.62, gy - hgt(0.45), Wd * 0.3, hgt(0.3), '#d8a030');
        c.fillStyle = '#333'; c.beginPath(); c.arc(L + Wd * 0.68, gy - hgt(0.1), S * 0.1, 0, TAU); c.arc(L + Wd * 0.86, gy - hgt(0.1), S * 0.1, 0, TAU); c.fill();
        const arm = nw > 0 ? Math.sin(t * 1.5) * 0.25 : 0;
        c.strokeStyle = '#c89028'; c.lineWidth = 3;
        c.beginPath(); c.moveTo(L + Wd * 0.66, gy - hgt(0.45)); c.lineTo(L + Wd * 0.5, gy - hgt(1 + arm)); c.lineTo(L + Wd * 0.38, gy - hgt(0.4 + arm)); c.stroke();
        c.lineWidth = 1;
        break;
      }
      case 'workshop': {
        box(L, gy - hgt(1), Wd, hgt(1), '#6a6458');
        c.fillStyle = '#4a463e';
        for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(L + (Wd * i) / 3, gy - hgt(1)); c.lineTo(L + (Wd * i) / 3, gy - hgt(1.4)); c.lineTo(L + (Wd * (i + 1)) / 3, gy - hgt(1)); c.fill(); }
        box(L + Wd * 0.35, gy - hgt(0.65), Wd * 0.3, hgt(0.65), nw > 0 && lit ? '#ffd27a' : '#2a2a2a');
        if (nw > 0 && Math.sin(t * 13) > 0.6) { c.fillStyle = '#9fe3ff'; c.beginPath(); c.arc(L + Wd * 0.5, gy - hgt(0.3), 3, 0, TAU); c.fill(); }
        break;
      }
      case 'derrick': {
        c.strokeStyle = '#6a5a4a'; c.lineWidth = 2;
        const cx = L + Wd / 2;
        c.beginPath(); c.moveTo(cx - Wd * 0.35, gy); c.lineTo(cx, gy - hgt(2.2)); c.lineTo(cx + Wd * 0.35, gy); c.stroke();
        for (let i = 1; i < 5; i++) { const yy = gy - (hgt(2.2) * i) / 5; const ww = Wd * 0.35 * (1 - i / 5); c.beginPath(); c.moveTo(cx - ww, yy); c.lineTo(cx + ww, yy); c.stroke(); }
        const nod = nw > 0 ? Math.sin(t * 2) * 0.3 : 0;
        c.strokeStyle = '#333'; c.lineWidth = 3;
        c.beginPath(); c.moveTo(cx - Wd * 0.45, gy - hgt(0.8) + nod * S); c.lineTo(cx + Wd * 0.45, gy - hgt(0.8) - nod * S); c.stroke();
        c.lineWidth = 1;
        break;
      }
      case 'refinery': {
        box(L, gy - hgt(0.8), Wd * 0.4, hgt(0.8), '#8a8a7a');
        cylV(c, L + Wd * 0.55, gy, hgt(2.1), Wd * 0.1, '#a0a090');
        cylV(c, L + Wd * 0.75, gy, hgt(1.6), Wd * 0.12, '#909080');
        c.fillStyle = '#b0a890'; c.beginPath(); c.arc(L + Wd * 0.2, gy - hgt(0.8), Wd * 0.15, Math.PI, TAU); c.fill();
        if (nw > 0) { c.fillStyle = '#ff9a3a'; c.beginPath(); c.arc(L + Wd * 0.6, gy - hgt(2.2), 3 + Math.sin(t * 7) * 1.5, 0, TAU); c.fill(); }
        break;
      }
      case 'wind': {
        const cx = L + Wd / 2, top = gy - hgt(2.8);
        c.fillStyle = '#d8dce2';
        c.beginPath(); c.moveTo(cx - 3, gy); c.lineTo(cx - 1.5, top); c.lineTo(cx + 1.5, top); c.lineTo(cx + 3, gy); c.fill();
        const spin = st.weather === 'storm' ? 0 : t * (st.weather === 'windy' ? 5 : 2.2);
        for (let i = 0; i < 3; i++) {
          const a = spin + (i * TAU) / 3;
          c.save(); c.translate(cx, top); c.rotate(a);
          c.fillStyle = '#eef0f4'; c.beginPath(); c.moveTo(0, -2); c.lineTo(S * 1.1, -1); c.lineTo(S * 1.1, 1); c.lineTo(0, 3); c.fill();
          c.restore();
        }
        c.fillStyle = '#999'; c.beginPath(); c.arc(cx, top, 3.5, 0, TAU); c.fill();
        break;
      }
      case 'assembly': {
        box(L, gy - hgt(2.6), Wd, hgt(2.6), '#7a8496');
        c.fillStyle = '#5d6678'; c.beginPath(); c.moveTo(L - 4, gy - hgt(2.6)); c.lineTo(L + Wd / 2, gy - hgt(3)); c.lineTo(R + 4, gy - hgt(2.6)); c.fill();
        box(L + Wd * 0.3, gy - hgt(2.2), Wd * 0.4, hgt(2.2), lit ? '#c8a050' : '#3a4050');
        c.strokeStyle = 'rgba(0,0,0,.25)'; for (let i = 1; i < 8; i++) { c.beginPath(); c.moveTo(L + Wd * 0.3, gy - (hgt(2.2) * i) / 8); c.lineTo(L + Wd * 0.7, gy - (hgt(2.2) * i) / 8); c.stroke(); }
        c.fillStyle = '#e95e4a'; c.fillRect(L, gy - hgt(2.6), Wd, 4);
        break;
      }
      case 'pad': {
        box(L, gy - hgt(0.18), Wd, hgt(0.18), '#8a8a88');
        box(L + Wd * 0.3, gy - hgt(0.18), Wd * 0.24, hgt(0.06), '#2a2a2a');
        // service tower
        const tx = L + Wd * 0.72, th = hgt(2.4 + level * 0.6);
        c.strokeStyle = '#c84a3a'; c.lineWidth = 2;
        c.strokeRect(tx, gy - th, Wd * 0.12, th);
        for (let i = 0; i < 8; i++) { c.beginPath(); c.moveTo(tx, gy - (th * i) / 8); c.lineTo(tx + Wd * 0.12, gy - (th * (i + 1)) / 8); c.stroke(); }
        c.lineWidth = 1;
        if (lit) { c.fillStyle = '#ff4a3a'; c.beginPath(); c.arc(tx + Wd * 0.06, gy - th, 2.5, 0, TAU); c.fill(); }
        break;
      }
      case 'airsep': case 'electrolysis': {
        const col = kind === 'airsep' ? '#c8e4f2' : '#e8eef6';
        cylV(c, L + Wd * 0.3, gy, hgt(1.6), Wd * 0.22, col);
        cylV(c, L + Wd * 0.7, gy, hgt(1.2), Wd * 0.22, kind === 'airsep' ? '#d8eef8' : '#f2c9a0');
        c.strokeStyle = '#8a9aaa'; c.beginPath(); c.moveTo(L + Wd * 0.3, gy - hgt(1)); c.lineTo(L + Wd * 0.7, gy - hgt(0.8)); c.stroke();
        if (nw > 0) this.puffs(L + Wd * 0.3, gy - hgt(1.6), t, S, 'rgba(230,240,255,.8)');
        break;
      }
      case 'tracking': {
        box(L + Wd * 0.35, gy - hgt(0.9), Wd * 0.3, hgt(0.9), '#9aa0aa');
        const a = Math.sin(t * 0.3) * 0.4 - 0.6;
        c.save(); c.translate(L + Wd / 2, gy - hgt(1)); c.rotate(a);
        c.fillStyle = '#e8eaee'; c.beginPath(); c.ellipse(0, 0, Wd * 0.4, Wd * 0.12, 0, 0, Math.PI); c.fill();
        c.strokeStyle = '#888'; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -Wd * 0.25); c.stroke();
        c.restore();
        break;
      }
      case 'solar': {
        for (let i = 0; i < 2; i++) {
          c.save(); c.translate(L + Wd * (0.28 + i * 0.44), gy - hgt(0.45)); c.rotate(-0.4);
          c.fillStyle = '#1e3a7a'; c.fillRect(-Wd * 0.2, -S * 0.05, Wd * 0.4, S * 0.1);
          c.fillStyle = 'rgba(160,200,255,.4)'; c.fillRect(-Wd * 0.2, -S * 0.05, Wd * 0.4, S * 0.02);
          c.restore();
          box(L + Wd * (0.27 + i * 0.44), gy - hgt(0.45), 2, hgt(0.45), '#777');
        }
        break;
      }
      case 'battery': {
        for (let i = 0; i < 3; i++) { box(L + Wd * (0.08 + i * 0.3), gy - hgt(0.55), Wd * 0.24, hgt(0.55), '#4a5a4a'); box(L + Wd * (0.14 + i * 0.3), gy - hgt(0.45), Wd * 0.04, hgt(0.06), '#7ee787'); }
        break;
      }
      case 'fuelgen': {
        box(L + Wd * 0.1, gy - hgt(0.7), Wd * 0.8, hgt(0.7), '#5a6a5a');
        box(L + Wd * 0.7, gy - hgt(1.2), Wd * 0.08, hgt(0.5), '#444');
        if (s.sites.length && st.res.kerosene > 0) this.puffs(L + Wd * 0.74, gy - hgt(1.2), t, S, '#555');
        break;
      }
      case 'chem': {
        box(L, gy - hgt(1), Wd, hgt(1), '#7a6a5a');
        c.fillStyle = '#e8b13a'; for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(L + (Wd * i) / 6, gy - hgt(0.2)); c.lineTo(L + (Wd * (i + 0.5)) / 6, gy - hgt(0.2)); c.lineTo(L + (Wd * i) / 6 + 6, gy); c.lineTo(L + (Wd * i) / 6, gy); c.fill(); }
        cylV(c, L + Wd * 0.8, gy - hgt(1), hgt(0.6), Wd * 0.1, '#999');
        break;
      }
      case 'habitat': {
        const g = c.createLinearGradient(0, gy - hgt(1.2), 0, gy);
        g.addColorStop(0, '#f0ece2'); g.addColorStop(1, '#a8a49a');
        c.fillStyle = g;
        roundRect(c, L, gy - hgt(1.2), Wd, hgt(1.1), hgt(0.5));
        c.fill();
        for (let i = 0; i < 4; i++) { c.fillStyle = win; c.beginPath(); c.arc(L + Wd * (0.2 + i * 0.2), gy - hgt(0.7), S * 0.08, 0, TAU); c.fill(); }
        box(L + Wd * 0.1, gy - hgt(0.1), 3, hgt(0.1), '#888'); box(R - Wd * 0.1, gy - hgt(0.1), 3, hgt(0.1), '#888');
        break;
      }
      case 'habdome': case 'hydroponics': {
        c.fillStyle = kind === 'habdome' ? 'rgba(220,225,235,.9)' : 'rgba(150,230,170,.45)';
        c.beginPath(); c.arc(L + Wd / 2, gy, Wd / 2, Math.PI, TAU); c.fill();
        c.strokeStyle = 'rgba(0,0,0,.15)';
        for (let i = 1; i < 4; i++) { c.beginPath(); c.arc(L + Wd / 2, gy, (Wd / 2) * (i / 4), Math.PI, TAU); c.stroke(); }
        if (kind === 'hydroponics') for (let i = 0; i < 5; i++) { c.fillStyle = '#5ac85a'; c.beginPath(); c.arc(L + Wd * (0.2 + i * 0.15), gy - S * 0.12, S * 0.1, 0, TAU); c.fill(); }
        else box(L + Wd * 0.45, gy - hgt(0.4), Wd * 0.1, hgt(0.4), win);
        break;
      }
      case 'miner': {
        box(L + Wd * 0.1, gy - hgt(0.5), Wd * 0.6, hgt(0.35), '#c8a040');
        c.fillStyle = '#333'; c.beginPath(); c.arc(L + Wd * 0.25, gy - hgt(0.12), S * 0.12, 0, TAU); c.arc(L + Wd * 0.6, gy - hgt(0.12), S * 0.12, 0, TAU); c.fill();
        c.strokeStyle = '#8a7a3a'; c.lineWidth = 3; c.beginPath(); c.moveTo(L + Wd * 0.7, gy - hgt(0.4)); c.lineTo(R, gy - hgt(0.1 + (nw ? 0.1 * Math.sin(t * 3) : 0))); c.stroke(); c.lineWidth = 1;
        break;
      }
      case 'icedrill': {
        c.strokeStyle = '#aab'; c.lineWidth = 2; c.beginPath(); c.moveTo(L + Wd * 0.2, gy); c.lineTo(L + Wd / 2, gy - hgt(1.8)); c.lineTo(R - Wd * 0.2, gy); c.stroke(); c.lineWidth = 1;
        box(L + Wd * 0.46, gy - hgt(1.6) + (nw ? Math.sin(t * 4) * 3 : 0), Wd * 0.08, hgt(1.6), '#6a8aaa');
        break;
      }
      case 'fab': {
        // A clean room: white walls, a blue window strip, a little dome.
        box(L, gy - hgt(1), Wd, hgt(1), '#d9dde4');
        box(L + Wd * 0.08, gy - hgt(0.7), Wd * 0.84, hgt(0.16), lit ? '#9fd0ff' : '#5a7fa8');
        c.fillStyle = '#c3c8d0'; c.beginPath(); c.arc(L + Wd * 0.75, gy - hgt(1), Wd * 0.14, Math.PI, TAU); c.fill();
        if (nw > 0) { c.fillStyle = `rgba(150,210,255,${0.4 + 0.3 * Math.sin(t * 6)})`; c.fillRect(L + Wd * 0.2, gy - hgt(0.35), Wd * 0.1, hgt(0.2)); }
        break;
      }
      case 'sabatier': {
        // Two tanks (methane and oxygen) and the reactor between them.
        cylV(c, L + Wd * 0.2, gy, hgt(1.7), Wd * 0.26, '#d8c8a0');
        cylV(c, L + Wd * 0.8, gy, hgt(1.4), Wd * 0.26, '#c9d6e4');
        box(L + Wd * 0.36, gy - hgt(0.9), Wd * 0.28, hgt(0.9), '#8a8f98');
        box(L + Wd * 0.2, gy - hgt(1.2), Wd * 0.6, hgt(0.08), '#6a6f78');
        const glow = nw > 0 ? 0.55 + 0.35 * Math.sin(t * 4) : 0.12;
        box(L + Wd * 0.42, gy - hgt(0.6), Wd * 0.16, hgt(0.22), `rgba(255,170,80,${glow})`);
        break;
      }
      case 'oremill': {
        // A hopper over a crusher, with a turning wheel.
        box(L, gy - hgt(0.7), Wd, hgt(0.7), '#6a645a');
        c.fillStyle = '#857d70'; c.beginPath(); c.moveTo(L + Wd * 0.05, gy - hgt(1.6)); c.lineTo(L + Wd * 0.5, gy - hgt(1.6)); c.lineTo(L + Wd * 0.36, gy - hgt(0.7)); c.lineTo(L + Wd * 0.19, gy - hgt(0.7)); c.fill();
        const wx = L + Wd * 0.74, wy = gy - hgt(1), wr = Wd * 0.17;
        c.strokeStyle = '#b9b2a4'; c.lineWidth = 2; c.beginPath(); c.arc(wx, wy, wr, 0, TAU); c.stroke();
        const spin = nw > 0 ? t * 2 : 0;
        for (let i = 0; i < 4; i++) { const a = spin + (i * Math.PI) / 2; c.beginPath(); c.moveTo(wx, wy); c.lineTo(wx + Math.cos(a) * wr, wy + Math.sin(a) * wr); c.stroke(); }
        c.lineWidth = 1;
        box(L + Wd * 0.05, gy - hgt(0.2), Wd * 0.9, hgt(0.06), '#3a3630');
        break;
      }
      case 'reactor': {
        c.fillStyle = '#c8ccd4'; c.beginPath(); c.arc(L + Wd * 0.3, gy, Wd * 0.28, Math.PI, TAU); c.fill();
        c.fillStyle = '#a8acb4'; c.beginPath(); c.moveTo(L + Wd * 0.55, gy); c.quadraticCurveTo(L + Wd * 0.7, gy - hgt(0.9), L + Wd * 0.6, gy - hgt(1.6)); c.lineTo(R - Wd * 0.05, gy - hgt(1.6)); c.quadraticCurveTo(R - Wd * 0.15, gy - hgt(0.9), R, gy); c.fill();
        if (st.body === 'earth') this.puffs(L + Wd * 0.78, gy - hgt(1.6), t, S, 'rgba(240,240,240,.7)');
        break;
      }
    }
    c.restore();
    // Scaffolding and a progress bar while building
    if (!done) {
      c.strokeStyle = '#c8a050';
      c.lineWidth = 1.5;
      const top = gy - S * 1.4;
      for (let i = 0; i <= 4; i++) { c.beginPath(); c.moveTo(L + (Wd * i) / 4, gy); c.lineTo(L + (Wd * i) / 4, top); c.stroke(); }
      for (let j = 0; j < 3; j++) { c.beginPath(); c.moveTo(L, gy - ((gy - top) * (j + 1)) / 3); c.lineTo(R, gy - ((gy - top) * (j + 1)) / 3); c.stroke(); }
      c.lineWidth = 1;
      c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(L, top - 10, Wd, 6);
      c.fillStyle = '#ffb347'; c.fillRect(L, top - 10, Wd * prog, 6);
    }
    if (dmg && Math.sin(t * 17 + x) > 0.7) { c.fillStyle = '#ffe08a'; c.beginPath(); c.arc(L + Wd * hash(Math.floor(t * 3)), gy - S * 0.5, 2.5, 0, TAU); c.fill(); }
    // Label
    const d = BUILDINGS[kind];
    if (done || sel) {
      const label = d.workers ? `${d.icon} ${nw}/${d.workers}` : d.icon;
      c.font = `${Math.round(S * 0.24)}px system-ui`;
      const tw = c.measureText(label).width + 10;
      const lx = x + w / 2 - tw / 2, ly = gy + S * 0.12;
      c.fillStyle = sel ? 'rgba(255,179,71,.95)' : 'rgba(10,14,28,.7)';
      roundRect(c, lx, ly, tw, S * 0.34, 6); c.fill();
      c.fillStyle = sel ? '#1a0e00' : d.workers && nw === 0 ? '#ff9a90' : '#eef2ff';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(label, x + w / 2, ly + S * 0.17);
      c.textBaseline = 'alphabetic';
    }
    if (sel) {
      c.strokeStyle = '#ffb347'; c.lineWidth = 2;
      c.setLineDash([6, 4]);
      c.strokeRect(x + 2, gy - S * 2.9, w - 4, S * 2.9);
      c.setLineDash([]); c.lineWidth = 1;
    }
  }
  puffs(x: number, y: number, t: number, S: number, col: string) {
    const c = this.c;
    c.fillStyle = col;
    for (let i = 0; i < 4; i++) {
      const f = (t * 0.6 + i / 4) % 1;
      c.globalAlpha = 0.5 * (1 - f);
      c.beginPath(); c.arc(x + f * S * 0.6, y - f * S * 1.2, 3 + f * S * 0.25, 0, TAU); c.fill();
    }
    c.globalAlpha = 1;
  }

  people(s: State, st: Site, v: View, S: number, gy: number) {
    const c = this.c;
    const ps = people(s, st.id).filter((p) => p.job.t === 'idle' || p.job.t === 'work');
    const pending = st.bld.find((b) => !b.done);
    const camp = st.bld.find((b) => b.kind === 'shelter' || b.kind === 'habitat' || b.kind === 'bunkhouse' || b.kind === 'habdome');
    const campX = camp ? (camp.x + BUILDINGS[camp.kind].size / 2) * S : (SITES[st.type].width / 2) * S;
    const dt = 1 / 60;
    ps.forEach((p, i) => {
      let w = this.walkers.get(p.id);
      if (!w) { w = { x: campX + (hash(p.id) - 0.5) * S * 2, tx: campX, phase: hash(p.id) * 10, wait: 0 }; this.walkers.set(p.id, w); }
      // Where do they want to be?
      if (p.job.t === 'work') {
        const b = st.bld.find((x) => x.id === (p.job as { b: number }).b);
        if (b) { const ws = workers(s, b); const k = ws.indexOf(p); w.tx = (b.x + (BUILDINGS[b.kind].size * (k + 1)) / (ws.length + 1)) * S; }
      } else if (pending && healthy(s, p)) {
        w.tx = (pending.x + BUILDINGS[pending.kind].size * (0.2 + 0.6 * hash(p.id * 3))) * S;
      } else {
        w.wait -= dt;
        if (w.wait <= 0) { w.tx = campX + (hash(p.id + Math.floor(v.now / 4)) - 0.5) * S * 3; w.wait = 2 + hash(p.id + i) * 4; }
      }
      const dx = w.tx - w.x;
      const moving = Math.abs(dx) > 2;
      const injured = !healthy(s, p);
      if (moving && !injured) { w.x += Math.sign(dx) * Math.min(Math.abs(dx), S * 1.6 * dt); w.phase += dt * 10; }
      const x = w.x - v.camX;
      if (x < -20 || x > this.w + 20) return;
      const sc = S / 64;
      const legA = moving ? Math.sin(w.phase) * 4 * sc : 0;
      const bob = moving ? Math.abs(Math.sin(w.phase)) * 1.2 * sc : 0;
      const y = gy + 2;
      c.strokeStyle = '#2a2a2a'; c.lineWidth = 2 * sc;
      c.beginPath(); c.moveTo(x, y - 8 * sc); c.lineTo(x - legA, y); c.moveTo(x, y - 8 * sc); c.lineTo(x + legA, y); c.stroke();
      c.fillStyle = SHIRT[p.spec];
      c.fillRect(x - 3.5 * sc, y - 17 * sc - bob, 7 * sc, 10 * sc);
      c.fillStyle = st.body !== 'earth' ? '#e8eaee' : SKIN[p.id % SKIN.length];
      c.beginPath(); c.arc(x, y - 20.5 * sc - bob, 3.6 * sc, 0, TAU); c.fill();
      if (st.body !== 'earth') { c.fillStyle = 'rgba(80,140,220,.8)'; c.fillRect(x - 1, y - 22 * sc - bob, 3.5 * sc, 2.5 * sc); }
      if (injured) { c.fillStyle = '#ff5a5a'; c.font = `${Math.round(10 * sc)}px system-ui`; c.textAlign = 'center'; c.fillText('✚', x, y - 27 * sc); }
      c.lineWidth = 1;
    });
    this.walkClock += dt;
  }

  weather(st: Site, t: number, gy: number) {
    if (airless(st.body)) return;
    const c = this.c;
    if (st.weather === 'acid' || st.weather === 'storm' || st.weather === 'windy') {
      const n = st.weather === 'windy' ? 30 : 140;
      for (let i = 0; i < n; i++) {
        const sp = st.weather === 'acid' ? 600 : 900;
        const x = ((hash(i) * this.w * 1.4 + t * (st.weather === 'acid' ? 120 : sp)) % (this.w * 1.4)) - this.w * 0.2;
        const y = (hash(i + 99) * gy + t * (st.weather === 'acid' ? 500 : 60)) % gy;
        if (st.weather === 'acid') { c.strokeStyle = 'rgba(190,230,140,.45)'; c.beginPath(); c.moveTo(x, y); c.lineTo(x - 3, y + 10); c.stroke(); }
        else if (st.weather === 'storm') { c.fillStyle = 'rgba(190,150,100,.5)'; c.fillRect(x, y, 2, 2); }
        else { c.strokeStyle = 'rgba(255,255,255,.25)'; c.beginPath(); c.moveTo(x, y); c.lineTo(x - 26, y); c.stroke(); }
      }
      if (st.weather === 'storm') { c.fillStyle = 'rgba(150,110,60,.32)'; c.fillRect(0, 0, this.w, this.h); }
    }
  }

  /** What is under a screen point in site view? */
  hitSite(st: Site, v: View, px: number, py: number): { bld: number | null; slot: number } {
    const S = this.slot();
    const gy = this.groundY();
    const wx = px + v.camX;
    const slot = Math.floor(wx / S);
    let bld: number | null = null;
    if (py > gy - S * 3.2 && py < gy + S * 0.6) {
      for (const b of st.bld) {
        const x0 = b.x * S, x1 = (b.x + BUILDINGS[b.kind].size) * S;
        if (wx >= x0 && wx < x1) bld = b.id;
      }
    }
    return { bld, slot };
  }

  // ===== flight =====
  resetFlight() { this.smoke = []; this.debris = []; this.trail = []; this.lastStage = 0; this.lastSrb = 0; }
  /** Launch view: zoom (1 = the rocket fills a third of the screen), and the full-screen map instead of the rocket. */
  flightZoom = 1;
  flightMap = false;
  drawFlight(a: Ascent, parts: DesignPart[], siteType: SiteType, launchT: number, now: number) {
    const c = this.c;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (this.flightMap) {
      c.fillStyle = '#02030a'; c.fillRect(0, 0, this.w, this.h);
      this.starfield(1);
      if (this.trail.length === 0 || a.t - (this.trailT ?? 0) > 2) { this.trail.push({ x: a.x, y: a.y }); this.trailT = a.t; }
      this.inset(a, true, launchT);
      return;
    }
    const alt = altitude(a);
    const R = EARTH.radius;
    const r = Math.hypot(a.x, a.y);
    const ang = Math.atan2(a.x, a.y);
    // Downrange distance over the ground (the ground turns with the Earth).
    const omega = (EARTH.rotV * Math.cos((a.cfg.lat * Math.PI) / 180)) / R;
    const down = (ang - omega * a.t) * R;
    // Live parts: drop jettisoned stages and spent boosters
    const ps = partStages(parts);
    const srbOn = a.sts.reduce((n, st) => n + st.srbOn.filter(Boolean).length, 0);
    let live = parts.filter((_, i) => ps[i] >= a.stage);
    if (srbOn < this.lastSrb || a.stage > this.lastStage) {
      const dropped = parts.filter((_, i) => ps[i] < a.stage && ps[i] >= this.lastStage);
      const srbDropped = this.lastSrb > srbOn ? parts.filter((x, i) => PARTS[x.p].kind === 'srb' && ps[i] === a.stage) : [];
      const vx = Math.cos(ang) * a.vx - Math.sin(ang) * a.vy - omega * r;
      const vy = Math.sin(ang) * a.vx + Math.cos(ang) * a.vy;
      if (dropped.length) this.debris.push({ parts: dropped, x: down, y: alt - 2, vx: vx * 0.98, vy: vy * 0.98 - 5, rot: a.pitch, vr: 0.15 + Math.random() * 0.2, age: 0 });
      for (const sb of srbDropped) this.debris.push({ parts: [{ p: sb.p, n: 1 }], x: down, y: alt, vx: vx * 0.97, vy: vy * 0.97, rot: a.pitch, vr: (Math.random() - 0.5) * 0.8, age: 0 });
      this.lastStage = a.stage;
      this.lastSrb = srbOn;
    }
    live = parts.filter((x, i) => ps[i] >= a.stage && (PARTS[x.p].kind !== 'srb' || a.sts[ps[i]].srbOn.some(Boolean)));
    const sz = rocketSize(parts);
    const k = clamp((this.h * 0.36) / sz.h, 1.2, 60) * this.flightZoom;
    // On phones the HUD fills the top half: keep the rocket below it.
    const cx = this.w / 2, cy = this.h * (this.w < 700 ? 0.64 : 0.52);
    // Zoomed out far enough, the real round Earth is in view instead of flat ground.
    const trueEarth = R * k < 4e6 && alt * k < this.h * 3;
    const sunLight = clamp(0.35 + Math.sin(TAU * ((launchT + a.t / 3600) / 24 - 0.25)), 0.3, 1);
    // Sky by altitude
    const sunAlt = Math.sin(TAU * (launchT / 24 - 0.25));
    const baseTop = sunAlt > 0.2 ? '#4a86d0' : sunAlt > -0.1 ? '#2b2a58' : '#04060f';
    const baseBot = sunAlt > 0.2 ? '#c9d9d6' : sunAlt > -0.1 ? '#f08a4b' : '#141c34';
    // Dark when high up, or when zoomed far enough out to see the planet from outside.
    const f = Math.max(clamp(alt / 55_000, 0, 1), clamp(Math.log10((this.h * 40) / (R * k)) / 1.5, 0, 1));
    const g = c.createLinearGradient(0, 0, 0, this.h);
    g.addColorStop(0, mix(baseTop, '#000005', f));
    g.addColorStop(1, mix(baseBot, '#05081a', Math.pow(f, 0.7)));
    c.fillStyle = g;
    c.fillRect(0, 0, this.w, this.h);
    this.starfield(Math.max(clamp((alt - 15_000) / 40_000, 0, 1), clamp(f * 1.5 - 0.5, 0, 1)));
    const downDeg = (ang * 180) / Math.PI;
    if (trueEarth) drawEarth(c, cx, cy + (alt + R) * k, R * k, launchT + a.t / 3600, { big: true, lat: a.cfg.lat, rotDeg: downDeg, light: sunLight });
    // Earth's limb when high up
    else if (alt > 20_000) {
      const t = clamp((alt - 20_000) / 300_000, 0, 1);
      const rr = this.w * lerp(14, 1.1, Math.pow(t, 0.35));
      const ey = this.h + rr - lerp(this.h * 0.04, this.h * 0.3, Math.pow(t, 0.5));
      // The real map, turning beneath as the rocket flies east.
      drawEarth(c, cx, ey, rr, launchT + a.t / 3600, { big: true, lat: a.cfg.lat, rotDeg: downDeg, light: sunLight });
      c.strokeStyle = 'rgba(140,200,255,.55)'; c.lineWidth = 5; c.beginPath(); c.arc(cx, ey, rr + 2, Math.PI * 1.05, Math.PI * 1.95); c.stroke(); c.lineWidth = 1;
    }
    // The ground and pad, while close
    const gyPix = cy + alt * k + (sz.h * k) / 2;
    if (gyPix < this.h + 200 && !trueEarth) {
      const padX = cx - down * k;
      c.fillStyle = siteType === 'desert' ? '#c8a878' : siteType === 'polar' ? '#dde6ee' : '#4a5a32';
      c.fillRect(0, gyPix, this.w, this.h - gyPix + 400);
      c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(0, gyPix, this.w, 4);
      // ruins on the horizon
      c.fillStyle = '#2a2420';
      for (let i = 0; i < 30; i++) { const bx = padX - 1500 + i * 120 + hash(i) * 60; const bh = 20 + hash(i * 7) * 70; c.fillRect(bx, gyPix - bh * 0.4, 40, bh * 0.4); }
      c.fillStyle = '#8a8a88'; c.fillRect(padX - 30 * k / 4, gyPix - 3, 60 * k / 4, 4);
      c.strokeStyle = '#c84a3a'; c.lineWidth = 2;
      const th = sz.h * k * 1.05;
      c.strokeRect(padX + sz.w * k, gyPix - th, 10, th);
      c.lineWidth = 1;
    }
    // Smoke (world metres, relative to rocket)
    if (a.thrusting && alt < 35_000) {
      const tail = sz.h * 0.5;
      const dirX = Math.sin(a.pitch), dirY = Math.cos(a.pitch);
      const air = Math.exp(-alt / 7000);
      if (Math.random() < 0.7) this.smoke.push({ x: down - dirX * tail * 1.4, y: Math.max(0, alt - dirY * tail * 1.4), r: sz.w * (0.3 + Math.random() * 0.3), a: 0.32 * air + 0.05, vx: (Math.random() - 0.5) * (alt < 30 ? 30 : 6), vy: (Math.random() - 0.5) * 3 });
    }
    c.fillStyle = '#e4e4e4';
    for (const p of this.smoke) {
      p.r = Math.min(p.r + 0.012 * sz.w + 0.01, sz.w * 4); p.a *= 0.975; p.x += p.vx * 0.016; p.y += p.vy * 0.016;
      if (p.y < 0) p.y = 0;
      const sx = cx + (p.x - down) * k, sy = cy - (p.y - alt) * k;
      if (sy < -200 || sy > this.h + 200 || p.a < 0.02) continue;
      c.globalAlpha = p.a * (1 - f * 0.8); c.beginPath(); c.arc(sx, sy, p.r * k, 0, TAU); c.fill();
    }
    c.globalAlpha = 1;
    if (this.smoke.length > 400) this.smoke.splice(0, this.smoke.length - 400);
    // Debris
    for (const d of this.debris) {
      d.age += 0.016; d.rot += d.vr * 0.016; d.vy -= 9.8 * 0.016;
      d.x += d.vx * 0.016; d.y += d.vy * 0.016;
      const sx = cx + (d.x - down) * k, sy = cy - (d.y - alt) * k;
      if (d.age > 30 || sy > this.h + 300) continue;
      c.save(); c.translate(sx, sy); c.rotate(d.rot); c.globalAlpha = clamp(1 - d.age / 30, 0, 1);
      const dz = rocketSize(d.parts);
      drawRocket(c, d.parts, 0, (dz.h * k) / 2, k, { fairing: true });
      c.restore();
    }
    // The rocket itself
    c.save();
    c.translate(cx, cy);
    c.rotate(a.pitch * (a.mode === 'done' ? 1 : 1));
    const fairingOn = alt < 90_000;
    const lsz = rocketSize(live);
    const plumes = drawRocket(c, live, 0, (lsz.h * k) / 2, k, { flame: a.thrusting ? 1 : 0, fairing: fairingOn, time: now });
    if (a.thrusting) drawPlumes(c, plumes, a.throttle, clamp(alt / 40_000, 0, 1), now);
    c.restore();
    if (lsz.h * k < 10) {
      c.strokeStyle = '#ffb347'; c.lineWidth = 2; c.beginPath(); c.arc(cx, cy, 9, 0, TAU); c.stroke(); c.lineWidth = 1;
      c.fillStyle = '#ffb347'; c.beginPath(); c.arc(cx, cy, 2.5, 0, TAU); c.fill();
      c.font = '12px system-ui'; c.textAlign = 'left'; c.fillText('🚀 your rocket', cx + 13, cy + 4);
    }
    if (!fairingOn && this.lastFairing) { this.lastFairing = false; }
    // Trajectory inset
    if (this.trail.length === 0 || a.t - (this.trailT ?? 0) > 2) { this.trail.push({ x: a.x, y: a.y }); this.trailT = a.t; }
    this.inset(a, false, launchT);
    void r;
  }
  lastFairing = true;
  trailT = 0;
  inset(a: Ascent, full = false, launchT = 0) {
    const c = this.c;
    const size = full ? Math.min(this.w - 20, this.h - (this.w < 700 ? 330 : 190)) : Math.min(170, this.w * 0.3);
    // On narrow screens the pilot controls take the bottom edge: sit above them.
    const x0 = full ? (this.w - size) / 2 : this.w - size - 10, y0 = full ? (this.w < 700 ? 150 : 90) : this.h - size - (this.w < 700 ? 230 : 10);
    if (!full) { c.fillStyle = 'rgba(4,8,18,.8)'; c.strokeStyle = '#2c3a5e'; roundRect(c, x0, y0, size, size, 12); c.fill(); c.stroke(); }
    const R = EARTH.radius;
    const sc = ((size * 0.28) / R) * (full ? this.flightZoom : 1);
    const ox = x0 + size / 2, oy = y0 + size / 2;
    // atmosphere and Earth
    c.fillStyle = 'rgba(80,140,220,.25)'; c.beginPath(); c.arc(ox, oy, (R + 70_000) * sc, 0, TAU); c.fill();
    drawEarth(c, ox, oy, R * sc, launchT + a.t / 3600);
    // predicted orbit
    const pts = conic(a.x, a.y, a.vx, a.vy, EARTH.mu, 180);
    c.strokeStyle = 'rgba(255,179,71,.6)'; c.setLineDash([3, 3]); c.beginPath();
    let first = true;
    for (const p of pts) {
      if (Math.hypot(p.x, p.y) < R) { first = true; continue; }
      const px = ox + p.x * sc, py = oy - p.y * sc;
      if (first) { c.moveTo(px, py); first = false; } else c.lineTo(px, py);
    }
    c.stroke(); c.setLineDash([]);
    // flown path
    c.strokeStyle = '#7ee787'; c.beginPath();
    this.trail.forEach((p, i) => { const px = ox + p.x * sc, py = oy - p.y * sc; if (i) c.lineTo(px, py); else c.moveTo(px, py); });
    c.lineTo(ox + a.x * sc, oy - a.y * sc);
    c.stroke();
    c.fillStyle = '#fff'; c.beginPath(); c.arc(ox + a.x * sc, oy - a.y * sc, full ? 5 : 3, 0, TAU); c.fill();
    c.fillStyle = 'rgba(255,255,255,.6)'; c.font = full ? '13px system-ui' : '10px system-ui'; c.textAlign = 'left';
    if (full) {
      c.fillText('🚀 your rocket', ox + a.x * sc + 9, oy - a.y * sc + 4);
      c.fillStyle = 'rgba(126,231,135,.9)'; c.fillText('— flown so far', x0 + 8, y0 + size - 26);
      c.fillStyle = 'rgba(255,179,71,.9)'; c.fillText('- - where it is heading now', x0 + 8, y0 + size - 8);
    } else c.fillText('Trajectory (tap 🌍 Map)', x0 + 8, y0 + 14);
  }

  // ===== Earth–Moon map =====
  drawSpace(s: State, v: View): Hit[] {
    if (v.solar) return this.drawSolar(s, v);
    const c = this.c;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.fillStyle = '#02030a'; c.fillRect(0, 0, this.w, this.h);
    this.starfield(0.8);
    const hits: Hit[] = [];
    const top = 90, bottom = 70;
    const avH = this.h - top - bottom;
    const avW = this.w - (v.padRight ?? 0);
    const RM = Math.min(avW * 0.42, avH * 0.46) * (v.spaceZoom ?? 1);
    const ex = avW / 2, ey = top + avH / 2;
    const rE = Math.max(18, RM * 0.12);
    const rLeo = rE * 1.45;
    const rMoon = rE * 0.42;
    const rLlo = rMoon * 1.9;
    const moonA = (TAU * s.t) / MOON_PERIOD_H;
    const mx = ex + Math.cos(moonA) * RM, my = ey - Math.sin(moonA) * RM;
    // Moon's orbit
    c.strokeStyle = 'rgba(255,255,255,.12)'; c.setLineDash([4, 6]);
    c.beginPath(); c.arc(ex, ey, RM, 0, TAU); c.stroke(); c.setLineDash([]);
    // Earth
    drawEarth(c, ex, ey, rE, s.t);
    c.strokeStyle = 'rgba(140,200,255,.25)'; c.beginPath(); c.arc(ex, ey, rLeo, 0, TAU); c.stroke();
    c.fillStyle = 'rgba(255,255,255,.55)'; c.font = '11px system-ui'; c.textAlign = 'center';
    c.fillText('Earth', ex, ey + rE + 26);
    c.fillText('low orbit', ex, ey - rLeo - 6);
    hits.push({ kind: 'earth', id: 0, x: ex, y: ey, r: rE });
    // Moon
    const mg = c.createRadialGradient(mx - rMoon * 0.3, my - rMoon * 0.3, 1, mx, my, rMoon);
    mg.addColorStop(0, '#f2f2ee'); mg.addColorStop(1, '#7a7a78');
    c.fillStyle = mg; c.beginPath(); c.arc(mx, my, rMoon, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.18)'; c.beginPath(); c.arc(mx, my, rLlo, 0, TAU); c.stroke();
    c.fillStyle = 'rgba(255,255,255,.55)'; c.fillText('Moon', mx, my + rLlo + 14);
    hits.push({ kind: 'moon', id: 0, x: mx, y: my, r: rLlo });
    // Moon colonies and landers
    const marks: { type: SiteType; label: string; col: string }[] = [];
    for (const st of s.sites) if (st.body === 'moon') marks.push({ type: st.type, label: '🏠', col: '#7ee787' });
    for (const l of s.landers) marks.push({ type: l.site, label: '•', col: '#ffb347' });
    for (const m of marks) {
      const a = m.type === 'pole' ? -Math.PI / 2 + 0.2 : 0.4;
      c.fillStyle = m.col; c.beginPath(); c.arc(mx + Math.cos(a) * rMoon, my - Math.sin(a) * rMoon, 3, 0, TAU); c.fill();
    }
    // Satellites
    for (const sat of s.sats) {
      const a = sat.phase + v.now * 0.35;
      const x = ex + Math.cos(a) * rLeo, y = ey - Math.sin(a) * rLeo;
      c.fillStyle = sat.kind === 'weather' ? '#7ec8ff' : sat.kind === 'comms' ? '#9fe3a6' : '#ffb36b';
      c.fillRect(x - 3, y - 3, 6, 6);
      c.fillStyle = '#1e3a7a'; c.fillRect(x - 8, y - 1, 4, 2); c.fillRect(x + 4, y - 1, 4, 2);
      hits.push({ kind: 'sat', id: sat.id, x, y, r: 10 });
    }
    // Stations
    for (const stn of s.stations) {
      if (planetAt(stn.loc)) continue;
      const a = stn.phase + v.now * (stn.loc === 'leo' ? 0.25 : 0.6);
      const cx = stn.loc === 'leo' ? ex : mx, cy = stn.loc === 'leo' ? ey : my;
      const rr = stn.loc === 'leo' ? rLeo : rLlo;
      const x = cx + Math.cos(a) * rr, y = cy - Math.sin(a) * rr;
      c.fillStyle = '#1e3a7a'; c.fillRect(x - 12, y - 2, 24, 4);
      c.fillStyle = '#dfe5ee'; c.fillRect(x - 3, y - 6, 6, 12);
      c.strokeStyle = '#e8e2d2'; c.beginPath(); c.arc(x, y, 5, 0, TAU); c.stroke();
      c.fillStyle = 'rgba(126,231,135,.9)'; c.font = '11px system-ui'; c.textAlign = 'center';
      c.fillText(stn.name, x, y + 18);
      hits.push({ kind: 'station', id: stn.id, x, y, r: 14 });
    }
    // Vessels
    for (const ves of s.vessels) {
      if (planetAt(ves.loc) || ves.dir === 'tomars' || ves.dir === 'frommars') continue;
      if (ves.loc === 'free' && (!ves.fs || (ves.fs.ref !== 'earth' && ves.fs.ref !== 'moon'))) continue;
      let x = 0, y = 0;
      if (ves.loc === 'free') {
        const f = ves.fs!;
        if (f.ref === 'moon') {
          const d = Math.hypot(f.x, f.y), a = Math.atan2(f.y, f.x);
          const r = rMoon + (rLlo * 2.4 - rMoon) * Math.min(1, Math.sqrt(Math.max(0, d - SB.moon.radius) / SB.moon.soi));
          x = mx + Math.cos(a) * r; y = my - Math.sin(a) * r;
        } else {
          const d = Math.hypot(f.x, f.y), a = Math.atan2(f.y, f.x);
          const r = d < SB.earth.radius * 1.6 ? rE + (rLeo - rE) * Math.min(1, (d - SB.earth.radius) / 600_000) : Math.max(rLeo, (d / MOON_DIST) * RM);
          x = ex + Math.cos(a) * r; y = ey - Math.sin(a) * r;
        }
      } else if (ves.loc === 'leo') {
        const a = ves.phase + v.now * 0.25;
        x = ex + Math.cos(a) * rLeo; y = ey - Math.sin(a) * rLeo;
      } else if (ves.loc === 'llo') {
        const a = ves.phase + v.now * 0.6;
        x = mx + Math.cos(a) * rLlo; y = my - Math.sin(a) * rLlo;
      } else {
        const f = clamp((s.t - ves.t0) / (ves.t1 - ves.t0), 0, 1);
        const a1 = (TAU * ves.t1) / MOON_PERIOD_H;
        const ax = ex + Math.cos(a1) * RM, ay = ey - Math.sin(a1) * RM;
        const ox = ex - Math.cos(a1) * rLeo, oy = ey + Math.sin(a1) * rLeo;
        const ccx = (ax + ox) / 2, ccy = (ay + oy) / 2;
        const semi = Math.hypot(ax - ox, ay - oy) / 2;
        const rot = Math.atan2(ay - oy, ax - ox);
        c.save(); c.translate(ccx, ccy); c.rotate(rot);
        c.strokeStyle = 'rgba(255,179,71,.45)'; c.setLineDash([4, 4]);
        c.beginPath(); c.ellipse(0, 0, semi, semi * 0.32, 0, Math.PI, TAU); c.stroke(); c.setLineDash([]);
        c.restore();
        const ff = ves.dir === 'in' ? 1 - f : f;
        const E = Math.PI + Math.PI * (1 - Math.cos(ff * Math.PI)) / 2;
        const lx = Math.cos(E) * semi, ly = Math.sin(E) * semi * 0.32;
        x = ccx + lx * Math.cos(rot) - ly * Math.sin(rot);
        y = ccy + lx * Math.sin(rot) + ly * Math.cos(rot);
      }
      const sel = v.spaceSel === ves.id;
      c.fillStyle = sel ? '#ffb347' : '#ffffff';
      c.beginPath(); c.moveTo(x, y - 7); c.lineTo(x + 5, y + 5); c.lineTo(x - 5, y + 5); c.fill();
      if (sel) { c.strokeStyle = '#ffb347'; c.beginPath(); c.arc(x, y, 12, 0, TAU); c.stroke(); }
      c.fillStyle = sel ? '#ffb347' : 'rgba(255,255,255,.8)';
      c.font = '11px system-ui';
      c.fillText(ves.name + (ves.crew.length ? ` 👩‍🚀${ves.crew.length}` : ''), x, y - 12);
      hits.push({ kind: 'vessel', id: ves.id, x, y, r: 16 });
    }
    this.farNote(s, v);
    return hits;
  }

  // ===== flying in space =====
  /**
   * The ship, the world it is near, and where it is going. The view is centred on viewRef (or on the ship when it is
   * low over the ground), and fitted to the path ahead; zoom multiplies that.
   */
  drawFly(o: FlyDraw): { scale: number } {
    const c = this.c;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.fillStyle = '#02030a'; c.fillRect(0, 0, this.w, this.h);
    this.starfield(0.7);
    const f = o.fs, view = o.view;
    // Where the ship is, relative to the view body.
    const sp = relPos(f.ref, view, f.t);
    const shipX = f.x + sp.x, shipY = f.y + sp.y;
    const alt = altOf(f);
    const low = f.ref === view && alt < Math.min(60_000, SB[view].radius * 0.08);
    // The path ahead, in this view. Inside a moon's sphere it is drawn around where that moon will be at the time.
    const pts = o.pred?.pts ?? [];
    const path: { x: number; y: number; ref: BodyId; seg: boolean; ghost?: { x: number; y: number } }[] = [];
    {
      let segRef: BodyId | null = null, anchor = { x: 0, y: 0 };
      for (const q of pts) {
        let seg = false, ghost: { x: number; y: number } | undefined;
        if (q.ref !== segRef) {
          seg = true; segRef = q.ref;
          if (q.ref === view) anchor = { x: 0, y: 0 };
          else if (SB[q.ref].parent === view) { const a = relPos(q.ref, view, q.t); anchor = { x: a.x, y: a.y }; ghost = anchor; }
        }
        if (q.ref === view || SB[q.ref].parent === view) path.push({ x: q.x + anchor.x, y: q.y + anchor.y, ref: q.ref, seg, ghost });
        else { const a = relPos(q.ref, view, q.t); path.push({ x: q.x + a.x, y: q.y + a.y, ref: q.ref, seg, ghost }); }
      }
    }
    // Fit everything worth seeing into the space between the panels.
    const top = o.top ?? 80, bot = o.bottom ?? this.h - 150;
    const availW = this.w - 24, availH = Math.max(120, bot - top - 16);
    let camX: number, camY: number, scale: number;
    if (low) {
      camX = shipX; camY = shipY;
      scale = (Math.min(availW, availH) * 0.45) / Math.max(4000, alt * 2.2 + 3000);
    } else {
      const R0 = SB[view].radius * 1.15;
      let x0 = -R0, x1 = R0, y0 = -R0, y1 = R0;
      const add = (x: number, y: number) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); };
      add(shipX, shipY);
      const lim = view === 'sun' ? Infinity : SB[view].soi * 1.05;
      let far = 0;
      for (const q of path) { const d = Math.hypot(q.x, q.y); if (d < lim) { add(q.x, q.y); far = Math.max(far, d); } }
      // Show the target too, once the path reaches out towards it.
      if (o.target && o.target !== view && (SB[o.target].parent === view || view === 'sun')) { const t = relPos(o.target, view, f.t); const d = Math.hypot(t.x, t.y); if (d < lim && far > d * 0.25) add(t.x, t.y); }
      camX = (x0 + x1) / 2; camY = (y0 + y1) / 2;
      scale = Math.min(availW / ((x1 - x0) * 1.12), availH / ((y1 - y0) * 1.12));
    }
    scale *= o.zoom;
    if (o.zoom > 1.01 && !low) {
      // Zooming in closes in on the ship.
      const k = 1 - 1 / o.zoom;
      camX += (shipX - camX) * k; camY += (shipY - camY) * k;
    }
    const cxs = this.w / 2, cys = top + 8 + availH / 2;
    const X = (x: number) => cxs + (x - camX) * scale, Y = (y: number) => cys - (y - camY) * scale;
    const inView = (x: number, y: number, r: number) => X(x) + r > -50 && X(x) - r < this.w + 50 && Y(y) + r > -50 && Y(y) - r < this.h + 50;
    // Orbits of the planets, in the Sun's view.
    if (view === 'sun') {
      c.strokeStyle = 'rgba(255,255,255,.1)';
      for (const b of children('sun')) { const p = relPos(b, 'sun', f.t); c.beginPath(); c.arc(X(0), Y(0), Math.hypot(p.x, p.y) * scale, 0, TAU); c.stroke(); }
    } else if (view === 'earth') {
      c.strokeStyle = 'rgba(255,255,255,.08)'; c.setLineDash([4, 6]);
      c.beginPath(); c.arc(X(0), Y(0), MOON_DIST * scale, 0, TAU); c.stroke(); c.setLineDash([]);
    }
    // Bodies.
    for (const b of BODIES) {
      const p = relPos(b, view, f.t);
      const R = SB[b].radius * scale;
      const vis = Math.max(b === 'sun' ? 7 : 3.5, R);
      if (!inView(p.x, p.y, vis + SB[b].soi * scale)) continue;
      const x = X(p.x), y = Y(p.y);
      if (b !== view && b !== 'sun' && SB[b].parent === view && SB[b].soi * scale > 14) {
        c.strokeStyle = 'rgba(255,255,255,.12)'; c.setLineDash([3, 5]);
        c.beginPath(); c.arc(x, y, SB[b].soi * scale, 0, TAU); c.stroke(); c.setLineDash([]);
      }
      if (SB[b].rho0 > 0 && R > 6) {
        c.fillStyle = b === 'mars' ? 'rgba(230,140,90,.12)' : 'rgba(120,180,255,.14)';
        c.beginPath(); c.arc(x, y, (SB[b].radius + SB[b].atmoTop) * scale, 0, TAU); c.fill();
      }
      this.globe(b, x, y, vis, o.fs.t);
      if (b !== view || R < 40) {
        c.fillStyle = 'rgba(255,255,255,.7)'; c.font = '11px system-ui'; c.textAlign = 'center';
        c.fillText(SB[b].name.replace(/^the /, '').replace(/^./, (m) => m.toUpperCase()), x, y + vis + 13);
      }
      if (b === o.target && b !== view) { c.strokeStyle = 'rgba(255,179,71,.8)'; c.beginPath(); c.arc(x, y, vis + 5, 0, TAU); c.stroke(); }
    }
    const pathCol = (r: BodyId) => (r === view ? 'rgba(120,200,255,.9)' : r === 'sun' ? 'rgba(255,210,120,.8)' : 'rgba(255,179,71,.95)');
    c.lineWidth = 2;
    c.beginPath();
    for (let i = 0; i < path.length; i++) {
      const q = path[i];
      if (q.seg) {
        if (i > 0) { c.stroke(); c.beginPath(); }
        if (q.ghost && i > 0) this.ghost(q.ref, X(q.ghost.x), Y(q.ghost.y), Math.max(3, SB[q.ref].radius * scale));
        c.strokeStyle = pathCol(q.ref);
        c.moveTo(X(q.x), Y(q.y));
      } else c.lineTo(X(q.x), Y(q.y));
    }
    c.stroke();
    c.lineWidth = 1;
    // Labels: the low and high points of the path around the view body.
    const marks = o.marks ?? [];
    c.font = '11px system-ui'; c.textAlign = 'left';
    for (const m of marks) {
      if (m.ref !== view && SB[m.ref].parent !== view) continue;
      const a = m.ref === view ? { x: 0, y: 0 } : relPos(m.ref, view, m.anchorT ?? m.t);
      const x = X(m.x + a.x), y = Y(m.y + a.y);
      c.fillStyle = m.color; c.beginPath(); c.arc(x, y, 3.5, 0, TAU); c.fill();
      c.fillStyle = 'rgba(0,0,0,.55)';
      const txt = loc(m.text);
      const tw = c.measureText(txt).width;
      c.fillRect(x + 6, y - 9, tw + 6, 15);
      c.fillStyle = m.color; c.fillText(txt, x + 9, y + 2);
    }
    // The planned burn.
    if (o.nodePos && (o.nodePos.ref === view)) {
      const x = X(o.nodePos.x), y = Y(o.nodePos.y);
      c.strokeStyle = '#7ee787'; c.lineWidth = 2;
      c.beginPath(); c.arc(x, y, 7, 0, TAU); c.stroke();
      c.beginPath(); c.moveTo(x - 10, y); c.lineTo(x + 10, y); c.moveTo(x, y - 10); c.lineTo(x, y + 10); c.stroke();
      c.lineWidth = 1;
    }
    // The ship.
    const sx = X(shipX), sy = Y(shipY);
    const hd = o.heading;
    c.save(); c.translate(sx, sy); c.rotate(-hd);
    if (o.thrust > 0) {
      const L = 10 + 16 * o.thrust * (0.8 + 0.2 * Math.sin(o.now * 40));
      const fg = c.createLinearGradient(-6, 0, -6 - L, 0);
      fg.addColorStop(0, '#fff3c4'); fg.addColorStop(0.4, '#ffb347'); fg.addColorStop(1, 'rgba(255,90,40,0)');
      c.fillStyle = fg; c.beginPath(); c.moveTo(-5, -3.5); c.lineTo(-6 - L, 0); c.lineTo(-5, 3.5); c.fill();
    }
    if (o.chute) { c.strokeStyle = 'rgba(255,255,255,.6)'; c.beginPath(); c.moveTo(4, 0); c.lineTo(16, -9); c.moveTo(4, 0); c.lineTo(16, 9); c.stroke(); c.fillStyle = '#ff8a65'; c.beginPath(); c.arc(18, 0, 10, -Math.PI / 2, Math.PI / 2); c.fill(); }
    c.fillStyle = '#e8edf5'; c.strokeStyle = '#0b0f1c';
    c.beginPath(); c.moveTo(10, 0); c.lineTo(-6, -6); c.lineTo(-3, 0); c.lineTo(-6, 6); c.closePath(); c.fill(); c.stroke();
    c.restore();
    if (airDensity(f) > 0 && o.speedAir > 1500 && o.thrust === 0) {
      c.strokeStyle = `rgba(255,${120 + Math.random() * 60},60,.6)`; c.lineWidth = 3;
      c.beginPath(); c.arc(sx, sy, 12, 0, TAU); c.stroke(); c.lineWidth = 1;
    }
    // A scale bar.
    const sb = 110 / scale >= 1e9 ? null : scaleBar(110 / scale);
    const bar = sb ? sb.m : this.niceLen(110 / scale);
    c.strokeStyle = 'rgba(255,255,255,.5)'; c.fillStyle = 'rgba(255,255,255,.6)'; c.font = '10px system-ui'; c.textAlign = 'left';
    const by = bot - 6, bx = 12;
    c.beginPath(); c.moveTo(bx, by); c.lineTo(bx + bar * scale, by); c.moveTo(bx, by - 4); c.lineTo(bx, by + 4); c.moveTo(bx + bar * scale, by - 4); c.lineTo(bx + bar * scale, by + 4); c.stroke();
    c.fillText(sb ? sb.label : `${(bar / AU).toFixed(2)} AU`, bx, by - 7);
    return { scale };
  }
  niceLen(m: number): number {
    const p = Math.pow(10, Math.floor(Math.log10(m)));
    for (const k of [1, 2, 5, 10]) if (k * p >= m) return k * p;
    return 10 * p;
  }
  globe(b: BodyId, x: number, y: number, r: number, hours = 0) {
    const c = this.c;
    if (b === 'earth') { drawEarth(c, x, y, r, hours); return; }
    if (b === 'sun') {
      const g = c.createRadialGradient(x, y, 0, x, y, r * 2.2);
      g.addColorStop(0, '#fffbe0'); g.addColorStop(0.45, '#ffd36a'); g.addColorStop(1, 'rgba(255,160,40,0)');
      c.fillStyle = g; c.beginPath(); c.arc(x, y, r * 2.2, 0, TAU); c.fill();
      return;
    }
    const col: Record<string, [string, string]> = { earth: ['#9fd3ff', '#0d2a5a'], moon: ['#f2f2ee', '#6a6a68'], mars: ['#f0a070', '#6a1e06'], ceres: ['#c9c4b8', '#4a463e'], jupiter: ['#f3dcb8', '#8a5a30'] };
    const [a, z] = col[b];
    if (r > 3000) { c.fillStyle = SB[b].color; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); return; }
    const g = c.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.05, x, y, r);
    g.addColorStop(0, a); g.addColorStop(1, z);
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
    if (b === 'jupiter' && r > 8) {
      c.save(); c.beginPath(); c.arc(x, y, r, 0, TAU); c.clip();
      c.fillStyle = 'rgba(160,100,60,.35)';
      for (const k of [-0.5, -0.15, 0.25, 0.55]) c.fillRect(x - r, y + k * r, r * 2, r * 0.12);
      c.restore();
    }
  }
  ghost(b: BodyId, x: number, y: number, r: number) {
    const c = this.c;
    c.strokeStyle = 'rgba(255,179,71,.55)'; c.setLineDash([2, 3]);
    c.beginPath(); c.arc(x, y, Math.max(4, r), 0, TAU); c.stroke(); c.setLineDash([]);
    void b;
  }

  // ===== the solar system =====
  /** On the Earth and Moon map: a note about ships out among the planets. */
  private farNote(s: State, v: View) {
    const far = s.vessels.filter((ves) => planetAt(ves.loc) || ves.dir === 'tomars' || ves.dir === 'frommars' || (ves.loc === 'free' && ves.fs && ves.fs.ref !== 'earth' && ves.fs.ref !== 'moon'));
    if (!far.length) return;
    const where = (ves: Vessel) => {
      const p = planetAt(ves.loc) ?? (ves.loc === 'free' && ves.fs && ves.fs.ref !== 'sun' ? ves.fs.ref : null);
      return p ? `at ${p[0].toUpperCase()}${p.slice(1)}` : 'between the planets';
    };
    const list = far.slice(0, 3).map((ves) => `${ves.name} ${where(ves)}`).join(', ') + (far.length > 3 ? ` and ${far.length - 3} more` : '');
    const c = this.c;
    c.font = '13px system-ui'; c.textAlign = 'center';
    const text = `🔭 ${list}. Scroll or pinch out to see the planets.`;
    const x = (this.w - (v.padRight ?? 0)) / 2, y = this.h - 84;
    const tw = Math.min(c.measureText(text).width + 24, this.w - (v.padRight ?? 0) - 16);
    c.fillStyle = 'rgba(4,8,18,.82)'; roundRect(c, x - tw / 2, y - 16, tw, 26, 10); c.fill();
    c.fillStyle = '#ffd27a'; c.fillText(text, x, y + 2, tw - 16);
  }
  drawSolar(s: State, v: View): Hit[] {
    const c = this.c;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.fillStyle = '#02030a'; c.fillRect(0, 0, this.w, this.h);
    this.starfield(0.6);
    const hits: Hit[] = [];
    const known = reachable(s);
    const shown: Planet[] = known.includes('mars') ? known : ['mars', ...known];
    const top = 90, bottom = 84 + 18 * known.length;
    const avH = this.h - top - bottom;
    const avW = this.w - (v.padRight ?? 0);
    const far = Math.max(...shown.map((p) => PLANETS[p].au));
    const Rmax = Math.min(avW * 0.42, avH * 0.47);
    // Squeeze the outer planets in: radius grows slower than distance.
    const z = v.spaceZoom ?? 1;
    // Zoom about the Earth, so zooming right in leads back to the Earth and Moon.
    const cx0 = avW / 2, cy0 = top + avH / 2;
    const e0 = earthAngle(s.t), r0 = Rmax * Math.pow(1 / far, far > 2 ? 0.62 : 1);
    const ex0 = cx0 + Math.cos(e0) * r0, ey0 = cy0 - Math.sin(e0) * r0;
    const cx = ex0 + (cx0 - ex0) * z, cy = ey0 + (cy0 - ey0) * z;
    const rOf = (au: number) => Rmax * z * Math.pow(au / far, far > 2 ? 0.62 : 1);
    const R1 = rOf(1);
    const pos = (a: number, r: number) => ({ x: cx + Math.cos(a) * r, y: cy - Math.sin(a) * r });
    // Sun and orbits
    const sr = far > 2 ? 18 : 26;
    const sg = c.createRadialGradient(cx, cy, 2, cx, cy, sr);
    sg.addColorStop(0, '#fffbe0'); sg.addColorStop(0.4, '#ffd36a'); sg.addColorStop(1, 'rgba(255,160,40,0)');
    c.fillStyle = sg; c.beginPath(); c.arc(cx, cy, sr, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(140,200,255,.25)'; c.beginPath(); c.arc(cx, cy, R1, 0, TAU); c.stroke();
    if (shown.includes('ceres')) {
      // The asteroid belt
      c.fillStyle = 'rgba(200,190,170,.35)';
      for (let i = 0; i < 260; i++) { const a = hash(i) * TAU + s.t * 0.00002 * (1 + hash(i + 5)); const r = rOf(2.2 + hash(i + 9) * 1.1); c.fillRect(cx + Math.cos(a) * r, cy - Math.sin(a) * r, 1.3, 1.3); }
    }
    const aE = earthAngle(s.t);
    const pE = pos(aE, R1);
    const pp = {} as Record<Planet, { x: number; y: number; r: number }>;
    for (const p of shown) {
      const P = PLANETS[p];
      const rP = rOf(P.au);
      c.strokeStyle = `${P.color}44`; c.beginPath(); c.arc(cx, cy, rP, 0, TAU); c.stroke();
      const aP = planetAngle(p, s.t);
      pp[p] = { ...pos(aP, rP), r: rP };
      if (known.includes(p)) {
        if (planetWindow(p, s.t).open) this.hohmann(cx, cy, R1, rP, aE, 1, 'rgba(126,231,135,.35)');
        if (P.canReturn && planetWindow(p, s.t, true).open) this.hohmann(cx, cy, R1, rP, aP, 1, 'rgba(126,180,255,.35)', true);
      }
    }
    drawEarth(c, pE.x, pE.y, 8, s.t);
    c.fillStyle = 'rgba(255,255,255,.6)'; c.font = '11px system-ui'; c.textAlign = 'center';
    c.fillText('Earth', pE.x, pE.y + 22);
    c.fillText('Sun', cx, cy + sr + 10);
    hits.push({ kind: 'earth', id: 0, x: pE.x, y: pE.y, r: 14 });
    for (const p of shown) {
      const P = PLANETS[p], q = pp[p];
      const size = p === 'jupiter' ? 11 : p === 'mars' ? 6 : 4;
      c.fillStyle = P.color; c.beginPath(); c.arc(q.x, q.y, size, 0, TAU); c.fill();
      if (p === 'jupiter') { c.fillStyle = 'rgba(120,70,40,.55)'; c.fillRect(q.x - size * 0.95, q.y - 3, size * 1.9, 2); c.fillRect(q.x - size * 0.9, q.y + 2, size * 1.8, 2); }
      c.fillStyle = 'rgba(255,255,255,.6)';
      c.fillText(P.name, q.x, q.y + size + 13);
      if (s.sites.some((x) => x.body === p)) { c.fillStyle = '#7ee787'; c.beginPath(); c.arc(q.x + size, q.y - size, 2.5, 0, TAU); c.fill(); }
    }
    const around = (loc: Vessel['loc']) => { const p = planetAt(loc); return p && pp[p] ? pp[p] : pE; };
    // Stations
    for (const stn of s.stations) {
      const p = around(stn.loc);
      const a = stn.phase + v.now * 0.5;
      const x = p.x + Math.cos(a) * 16, y = p.y - Math.sin(a) * 16;
      c.fillStyle = '#dfe5ee'; c.fillRect(x - 4, y - 1.5, 8, 3);
      hits.push({ kind: 'station', id: stn.id, x, y, r: 10 });
    }
    // Ships
    for (const ves of s.vessels) {
      let x: number, y: number;
      if (ves.loc === 'free' && ves.fs) {
        const f = ves.fs;
        if (f.ref === 'sun') {
          const a = Math.atan2(f.y, f.x), r = rOf(Math.hypot(f.x, f.y) / AU);
          x = cx + Math.cos(a) * r; y = cy - Math.sin(a) * r;
        } else {
          const at = f.ref === 'moon' ? 'earth' : f.ref;
          const p = at === 'earth' ? pE : pp[at as Planet] ?? pE;
          const a = Math.atan2(f.y, f.x);
          x = p.x + Math.cos(a) * 16; y = p.y - Math.sin(a) * 16;
        }
      } else if (ves.loc === 'transfer' && (ves.dir === 'tomars' || ves.dir === 'frommars')) {
        const dest = ves.dest ?? 'mars';
        const rP = rOf(PLANETS[dest].au);
        const f = Math.min(1, Math.max(0, (s.t - ves.t0) / (ves.t1 - ves.t0)));
        const out = ves.dir === 'tomars';
        const a0 = out ? earthAngle(ves.t0) : planetAngle(dest, ves.t0);
        this.hohmann(cx, cy, R1, rP, a0, 1, 'rgba(255,179,71,.4)', !out);
        const p = this.hohmannPoint(cx, cy, R1, rP, a0, f, !out);
        x = p.x; y = p.y;
      } else if (planetAt(ves.loc)) {
        const p = around(ves.loc);
        const a = ves.phase + v.now * 0.7;
        const r = ves.loc === 'ljo' ? 18 : 12;
        x = p.x + Math.cos(a) * r; y = p.y - Math.sin(a) * r;
      } else {
        const a = ves.phase + v.now * 0.5;
        const r = ves.loc === 'llo' || ves.dir === 'out' || ves.dir === 'in' ? 20 : 13;
        x = pE.x + Math.cos(a) * r; y = pE.y - Math.sin(a) * r;
      }
      const sel = v.spaceSel === ves.id;
      c.fillStyle = sel ? '#ffb347' : '#ffffff';
      c.beginPath(); c.moveTo(x, y - 6); c.lineTo(x + 4, y + 4); c.lineTo(x - 4, y + 4); c.fill();
      if (sel || ves.loc === 'transfer' || ves.loc === 'free') {
        c.fillStyle = sel ? '#ffb347' : 'rgba(255,255,255,.75)';
        c.font = '11px system-ui';
        c.fillText(ves.name, x, y - 10);
      }
      hits.push({ kind: 'vessel', id: ves.id, x, y, r: 14 });
    }
    // Window status
    const days = (h: number) => Math.max(1, Math.ceil(h / 24));
    c.textAlign = 'left'; c.font = '12px system-ui';
    let ly = this.h - 76 - 18 * (known.length - 1);
    for (const p of known) {
      const P = PLANETS[p];
      const wo = planetWindow(p, s.t), wb = planetWindow(p, s.t, true);
      const out = wo.open ? `To ${P.name}: open, ${days(wo.hours)} days left` : `To ${P.name} in ${days(wo.hours)} days`;
      const back = !P.canReturn ? '' : wb.open ? ` · home: open, ${days(wb.hours)} days left` : ` · home in ${days(wb.hours)} days`;
      c.fillStyle = wo.open ? '#7ee787' : wb.open && P.canReturn ? '#7ec8ff' : 'rgba(255,255,255,.6)';
      c.fillText(`${P.icon} ${out}${back}`, 14, ly);
      ly += 18;
    }
    return hits;
  }
  /** Half an ellipse from radius r1 to r2 (or back), starting at angle a0. */
  private hohmannPoint(cx: number, cy: number, r1: number, r2: number, a0: number, f: number, inbound = false) {
    const a = (r1 + r2) / 2, e = (r2 - r1) / (r2 + r1);
    // Ease the motion: fast near the Sun, slow far out (roughly Kepler).
    const nu = Math.PI * (inbound ? 1 + f : f);
    const ang = inbound ? a0 + Math.PI * f : a0 + nu;
    const r = (a * (1 - e * e)) / (1 + e * Math.cos(nu));
    return { x: cx + Math.cos(ang) * r, y: cy - Math.sin(ang) * r };
  }
  private hohmann(cx: number, cy: number, r1: number, r2: number, a0: number, upTo: number, col: string, inbound = false) {
    const c = this.c;
    c.strokeStyle = col; c.setLineDash([4, 5]);
    c.beginPath();
    for (let i = 0; i <= 40; i++) {
      const p = this.hohmannPoint(cx, cy, r1, r2, a0, (i / 40) * upTo, inbound);
      if (i) c.lineTo(p.x, p.y); else c.moveTo(p.x, p.y);
    }
    c.stroke(); c.setLineDash([]);
  }

  // ===== landing =====
  drawLanding(parts: DesignPart[], type: SiteType, f: number, ok: boolean, now: number, up = false) {
    const c = this.c;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const gy = this.h * 0.78;
    if (type === 'mars') {
      const sg = c.createLinearGradient(0, 0, 0, gy);
      sg.addColorStop(0, '#9c7350'); sg.addColorStop(1, '#e0bf95');
      c.fillStyle = sg; c.fillRect(0, 0, this.w, this.h);
    } else {
      c.fillStyle = '#020309'; c.fillRect(0, 0, this.w, this.h);
      this.starfield(1);
    }
    c.fillStyle = type === 'mars' ? '#b0603a' : type === 'ceres' ? '#4d4a46' : type === 'pole' ? '#6d6c70' : '#8d8a86';
    c.beginPath(); c.moveTo(0, gy);
    for (let i = 0; i <= 20; i++) c.lineTo((this.w * i) / 20, gy + Math.sin(i * 1.7) * (type === 'pole' ? 14 : 4));
    c.lineTo(this.w, this.h); c.lineTo(0, this.h); c.fill();
    for (let i = 0; i < 12; i++) { c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(hash(i) * this.w, gy + 20 + hash(i + 3) * (this.h - gy - 30), 20 + hash(i) * 30, 5, 0, 0, TAU); c.fill(); }
    const sz = rocketSize(parts);
    const k = clamp((this.h * 0.22) / sz.h, 2, 40);
    const descent = Math.min(1, f / 0.85);
    const ease = 1 - Math.pow(1 - descent, 2.2);
    const y = up ? lerp(gy, -sz.h * k * 1.2, Math.pow(Math.max(0, f - 0.12) / 0.88, 2.2)) : lerp(-sz.h * k, gy, ok ? ease : Math.min(1, descent * 1.15));
    const cx = this.w / 2;
    if (up) {
      c.save(); c.translate(cx, y);
      const plumes = drawRocket(c, parts, 0, 0, k, { flame: 1 });
      if (ok || f < 0.3) drawPlumes(c, plumes, f < 0.12 ? f / 0.12 : 1, 1, now);
      c.restore();
      if (f < 0.5) {
        c.fillStyle = `rgba(200,190,170,${0.4 * (1 - f * 2)})`;
        for (let i = 0; i < 24; i++) { const a = hash(i) * Math.PI; const rr = (f + 0.1) * this.w * 0.7 * hash(i + 4); c.beginPath(); c.arc(cx + Math.cos(a) * rr * (i % 2 ? 1 : -1), gy - Math.sin(a) * rr * 0.08, 3 + hash(i) * 6, 0, TAU); c.fill(); }
      }
    } else if (ok || f < 0.82) {
      c.save(); c.translate(cx, y);
      const plumes = drawRocket(c, parts, 0, 0, k, { flame: 1 });
      if (f < 0.86) drawPlumes(c, plumes, 0.6 + 0.4 * (1 - descent), 1, now);
      c.restore();
      if (descent > 0.7 && f < 0.95) {
        c.fillStyle = 'rgba(200,190,170,.35)';
        for (let i = 0; i < 20; i++) { const a = hash(i) * Math.PI; const rr = (f - 0.6) * this.w * 0.6 * hash(i + 4); c.beginPath(); c.arc(cx + Math.cos(a) * rr * (i % 2 ? 1 : -1), gy - Math.sin(a) * rr * 0.1, 3 + hash(i) * 6, 0, TAU); c.fill(); }
      }
    } else {
      const e = (f - 0.82) / 0.18;
      const g = c.createRadialGradient(cx, gy, 2, cx, gy, 140 * e + 10);
      g.addColorStop(0, `rgba(255,240,200,${1 - e})`); g.addColorStop(0.4, `rgba(255,140,40,${0.8 * (1 - e)})`); g.addColorStop(1, 'rgba(80,40,20,0)');
      c.fillStyle = g; c.beginPath(); c.arc(cx, gy, 140 * e + 10, 0, TAU); c.fill();
    }
    // Earth in the sky (from Mars, just a bright star)
    if (type === 'mars' || type === 'ceres') { c.fillStyle = '#eaf2ff'; c.beginPath(); c.arc(this.w * 0.8, this.h * 0.18, 2.5, 0, TAU); c.fill(); }
    if (type === 'ceres') for (let i = 0; i < 5; i++) { c.fillStyle = 'rgba(235,240,245,.55)'; c.beginPath(); c.ellipse(hash(i + 40) * this.w, gy + 16 + hash(i + 41) * (this.h - gy - 26), 18 + hash(i) * 30, 4, 0, 0, TAU); c.fill(); }
    else { c.fillStyle = '#2f6fc0'; c.beginPath(); c.arc(this.w * 0.8, this.h * 0.18, 26, 0, TAU); c.fill(); }
  }
}

function cylV(c: CanvasRenderingContext2D, x: number, gy: number, h: number, w: number, col: string) {
  const g = c.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
  g.addColorStop(0, mix(col, '#000000', 0.3)); g.addColorStop(0.45, mix(col, '#ffffff', 0.3)); g.addColorStop(1, mix(col, '#000000', 0.4));
  c.fillStyle = g;
  c.fillRect(x - w / 2, gy - h, w, h);
  c.beginPath(); c.ellipse(x, gy - h, w / 2, w * 0.18, 0, 0, TAU); c.fill();
}
function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
function rgbToHex(rgb: string): string {
  const m = rgb.match(/\d+/g);
  if (!m) return '#000000';
  return '#' + m.slice(0, 3).map((n) => Number(n).toString(16).padStart(2, '0')).join('');
}
/** Points along the conic through a state vector (for drawing). */
export function conic(x: number, y: number, vx: number, vy: number, mu: number, n: number): { x: number; y: number }[] {
  const r = Math.hypot(x, y);
  const v2 = vx * vx + vy * vy;
  const h = x * vy - y * vx;
  const ex = ((v2 - mu / r) * x - (x * vx + y * vy) * vx) / mu;
  const ey = ((v2 - mu / r) * y - (x * vx + y * vy) * vy) / mu;
  const e = Math.hypot(ex, ey);
  const p = (h * h) / mu;
  const w = Math.atan2(ey, ex);
  const out: { x: number; y: number }[] = [];
  const sgn = h >= 0 ? 1 : -1;
  const maxNu = e < 1 ? Math.PI : Math.acos(-1 / e) * 0.95;
  for (let i = 0; i <= n; i++) {
    const nu = -maxNu + (2 * maxNu * i) / n;
    const rr = p / (1 + e * Math.cos(nu));
    if (rr <= 0 || rr > 5e7) continue;
    const a = w + sgn * nu;
    out.push({ x: rr * Math.cos(a), y: rr * Math.sin(a) });
  }
  return out;
}
export { orbitOf, liveParts };
export type { Survivor, Vessel };
void blds;
