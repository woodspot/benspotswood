// Nova Frontier: drawing space, stations and ships on a canvas. Everything is drawn in code (no image files).
import { BKind, BUILDINGS, LOST, PLAYER, ROMAN, TILE, UNITS, UnitKind, WILD } from './data';
import { BUSH, BUSH_FOOD, GRASS, ROCK, TREE, WATER, mulberryHash } from './map';
import { Bld, Ent, State, Unit, bMaxHp, center, maxHp, rad, visibleTo0 } from './sim';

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

const PIRATE_HULL = '#8f6a4c';
/** Ship pictures are drawn at this many times their size, so they stay sharp when zoomed in. */
const RES = 3;
export type Quality = 'high' | 'low';
interface Part { x: number; y: number; vx: number; vy: number; t: number; life: number; size: number; kind: 'spark' | 'ember' | 'smoke' | 'debris'; color: string; rot: number; vr: number }
const MAX_PARTS = 900;
const SHIP_SCALE = 1.35;
const HULL = '#cdd5de';

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}
function poly(g: CanvasRenderingContext2D, pts: number[][], r: number) {
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x * r, y * r) : g.moveTo(x * r, y * r)));
  g.closePath();
}

/** Draws a ship facing right (+x), centred on 0,0. */
export function drawShip(g: CanvasRenderingContext2D, kind: UnitKind, color: string, r: number) {
  const pirate = kind === 'rat' || kind === 'boar';
  const hull = pirate ? PIRATE_HULL : HULL;
  g.lineJoin = 'round';
  g.lineWidth = Math.max(1, r * 0.1);
  g.strokeStyle = shade(hull, -0.55);
  const body = (pts: number[][]) => {
    poly(g, pts, r);
    const grad = g.createLinearGradient(0, -r, 0, r);
    grad.addColorStop(0, shade(hull, 0.25));
    grad.addColorStop(1, shade(hull, -0.3));
    g.fillStyle = grad;
    g.fill();
    g.stroke();
  };
  const accent = (pts: number[][]) => { poly(g, pts, r); g.fillStyle = color; g.fill(); };
  const light = (x: number, y: number, rr: number, col = '#9ff3ff') => {
    g.fillStyle = col;
    g.beginPath(); g.ellipse(x * r, y * r, rr * r * 1.3, rr * r, 0, 0, Math.PI * 2); g.fill();
  };
  switch (kind) {
    case 'worker':
      g.strokeStyle = shade(hull, -0.5);
      g.lineWidth = r * 0.18;
      g.beginPath(); g.moveTo(0.4 * r, 0.35 * r); g.lineTo(1.15 * r, 0.5 * r); g.moveTo(0.4 * r, -0.35 * r); g.lineTo(1.15 * r, -0.5 * r); g.stroke();
      g.lineWidth = Math.max(1, r * 0.1);
      body([[0.8, 0], [0.5, 0.65], [-0.5, 0.75], [-0.95, 0.35], [-0.95, -0.35], [-0.5, -0.75], [0.5, -0.65]]);
      accent([[-0.2, 0.75], [0.1, 0.72], [0.1, -0.72], [-0.2, -0.75]]);
      light(0.45, 0, 0.22);
      break;
    case 'spear':
      g.fillStyle = shade(hull, -0.4);
      g.fillRect(0.8 * r, -0.12 * r, 0.85 * r, 0.24 * r);
      g.fillStyle = color;
      g.fillRect(1.45 * r, -0.16 * r, 0.25 * r, 0.32 * r);
      body([[1.2, 0], [0.6, 0.6], [-0.9, 0.8], [-1.15, 0.45], [-1.15, -0.45], [-0.9, -0.8], [0.6, -0.6]]);
      accent([[0.6, 0.6], [0.2, 0.68], [0.2, -0.68], [0.6, -0.6], [0.9, 0]]);
      accent([[-0.9, 0.8], [-0.6, 0.76], [-0.6, -0.76], [-0.9, -0.8]]);
      light(0.55, 0, 0.18);
      break;
    case 'sling':
      for (const sy of [-1, 1]) {
        g.fillStyle = shade(hull, -0.25);
        g.fillRect(-0.7 * r, sy * 0.45 * r - (sy < 0 ? 0.35 * r : 0), 1.1 * r, 0.35 * r);
        g.fillStyle = color;
        g.fillRect(0.25 * r, sy * 0.45 * r - (sy < 0 ? 0.35 * r : 0), 0.18 * r, 0.35 * r);
      }
      body([[1.45, 0], [0.2, 0.3], [-1.1, 0.32], [-1.2, 0], [-1.1, -0.32], [0.2, -0.3]]);
      accent([[-0.4, 0.3], [-0.1, 0.3], [-0.1, -0.3], [-0.4, -0.3]]);
      light(0.7, 0, 0.14);
      break;
    case 'hare':
      body([[1.45, 0], [-0.1, 0.3], [-0.95, 1.05], [-0.65, 0.25], [-1.0, 0], [-0.65, -0.25], [-0.95, -1.05], [-0.1, -0.3]]);
      accent([[-0.55, 0.62], [-0.95, 1.05], [-0.75, 0.55]]);
      accent([[-0.55, -0.62], [-0.95, -1.05], [-0.75, -0.55]]);
      accent([[0.9, 0.08], [1.45, 0], [0.9, -0.08]]);
      light(0.3, 0, 0.16);
      break;
    case 'ram':
      g.fillStyle = shade(hull, -0.45);
      g.fillRect(0.7 * r, -0.2 * r, 0.85 * r, 0.4 * r);
      g.fillStyle = color;
      g.fillRect(1.4 * r, -0.26 * r, 0.2 * r, 0.52 * r);
      body([[0.9, 0.35], [0.6, 0.75], [-1.0, 0.75], [-1.15, 0.5], [-1.15, -0.5], [-1.0, -0.75], [0.6, -0.75], [0.9, -0.35]]);
      accent([[0.3, 0.75], [0.0, 0.75], [0.0, -0.75], [0.3, -0.75]]);
      accent([[-0.7, 0.75], [-0.85, 0.75], [-0.85, -0.75], [-0.7, -0.75]]);
      g.fillStyle = shade(hull, -0.35);
      g.fillRect(-0.55 * r, -0.4 * r, 0.4 * r, 0.8 * r);
      light(0.55, 0, 0.16);
      break;
    case 'fox': {
      const pts = [[1.55, 0], [0.5, 0.32], [0.05, 1.1], [-0.5, 1.05], [-0.3, 0.42], [-1.1, 0.45], [-1.2, 0], [-1.1, -0.45], [-0.3, -0.42], [-0.5, -1.05], [0.05, -1.1], [0.5, -0.32]];
      body(pts);
      poly(g, pts, r);
      g.strokeStyle = '#ffd54a';
      g.lineWidth = Math.max(1.2, r * 0.09);
      g.stroke();
      accent([[-0.1, 0.95], [0.05, 1.1], [-0.5, 1.05], [-0.42, 0.8]]);
      accent([[-0.1, -0.95], [0.05, -1.1], [-0.5, -1.05], [-0.42, -0.8]]);
      accent([[0.2, 0.2], [-0.6, 0.28], [-0.6, -0.28], [0.2, -0.2]]);
      light(0.75, 0, 0.2, '#fff3b0');
      break;
    }
    case 'scout':
      g.strokeStyle = '#9ff3ff';
      g.lineWidth = Math.max(1, r * 0.08);
      g.beginPath(); g.moveTo(0.1 * r, 0); g.lineTo(-0.5 * r, -0.9 * r); g.moveTo(0.1 * r, 0); g.lineTo(-0.5 * r, 0.9 * r); g.stroke();
      g.lineWidth = Math.max(1, r * 0.1);
      body([[1.35, 0], [0.2, 0.32], [-0.9, 0.24], [-1.05, 0], [-0.9, -0.24], [0.2, -0.32]]);
      accent([[-0.55, 0.26], [-0.95, 0.65], [-0.85, 0.22]]);
      accent([[-0.55, -0.26], [-0.95, -0.65], [-0.85, -0.22]]);
      light(0.25, 0, 0.26);
      break;
    case 'tender':
      body([[1.0, 0.3], [0.6, 0.75], [-0.6, 0.8], [-1.05, 0.4], [-1.05, -0.4], [-0.6, -0.8], [0.6, -0.75], [1.0, -0.3]]);
      accent([[-0.6, 0.8], [-0.35, 0.78], [-0.35, -0.78], [-0.6, -0.8]]);
      g.fillStyle = '#ffffff';
      g.fillRect(-0.05 * r, -0.45 * r, 0.3 * r, 0.9 * r);
      g.fillRect(-0.35 * r, -0.15 * r, 0.9 * r, 0.3 * r);
      g.fillStyle = '#5ee06a';
      g.fillRect(0.02 * r, -0.38 * r, 0.16 * r, 0.76 * r);
      g.fillRect(-0.28 * r, -0.08 * r, 0.76 * r, 0.16 * r);
      break;
    case 'bomber':
      body([[1.1, 0], [0.3, 0.35], [-0.55, 1.15], [-1.0, 1.05], [-0.8, 0.3], [-1.1, 0], [-0.8, -0.3], [-1.0, -1.05], [-0.55, -1.15], [0.3, -0.35]]);
      accent([[-0.55, 1.15], [-1.0, 1.05], [-0.85, 0.75], [-0.45, 0.85]]);
      accent([[-0.55, -1.15], [-1.0, -1.05], [-0.85, -0.75], [-0.45, -0.85]]);
      g.fillStyle = '#3a4350';
      for (const y of [-0.18, 0.18]) g.fillRect(-0.7 * r, (y - 0.07) * r, 0.9 * r, 0.14 * r);
      light(0.55, 0, 0.15, '#ffd890');
      break;
    case 'carrier':
      body([[1.25, 0.2], [1.25, -0.2], [0.9, -0.6], [-1.2, -0.6], [-1.3, -0.3], [-1.3, 0.3], [-1.2, 0.6], [0.9, 0.6]]);
      g.strokeStyle = 'rgba(255,240,180,0.8)';
      g.lineWidth = Math.max(1, r * 0.05);
      g.setLineDash([r * 0.15, r * 0.12]);
      g.beginPath(); g.moveTo(-1.0 * r, 0); g.lineTo(1.1 * r, 0); g.stroke();
      g.setLineDash([]);
      accent([[0.9, 0.6], [0.3, 0.6], [0.3, 0.4], [0.9, 0.4]]);
      accent([[0.9, -0.6], [0.3, -0.6], [0.3, -0.4], [0.9, -0.4]]);
      accent([[-0.8, 0.6], [-1.2, 0.6], [-1.2, 0.42], [-0.8, 0.42]]);
      accent([[-0.8, -0.6], [-1.2, -0.6], [-1.2, -0.42], [-0.8, -0.42]]);
      g.fillStyle = shade(hull, -0.2);
      g.fillRect(-0.4 * r, -0.85 * r, 0.5 * r, 0.32 * r);
      g.strokeStyle = shade(hull, -0.55);
      g.strokeRect(-0.4 * r, -0.85 * r, 0.5 * r, 0.32 * r);
      light(-0.15, -0.7, 0.08);
      break;
    case 'fighter':
      body([[1.2, 0], [-0.6, 0.75], [-0.3, 0], [-0.6, -0.75]]);
      accent([[0.5, 0.12], [1.2, 0], [0.5, -0.12]]);
      break;
    case 'rat':
      body([[1.2, 0.1], [0.35, 0.5], [-0.15, 0.95], [-0.4, 0.42], [-1.0, 0.6], [-0.8, 0], [-1.0, -0.5], [-0.3, -0.4], [0.1, -0.85], [0.4, -0.3]]);
      accent([[0.35, 0.5], [-0.15, 0.95], [-0.05, 0.45]]);
      light(0.5, 0, 0.16, '#ff6a4a');
      break;
    case 'boar':
      g.fillStyle = shade(PIRATE_HULL, -0.4);
      for (const sy of [-0.5, 0, 0.5]) { poly(g, [[0.8, sy - 0.12], [1.45, sy], [0.8, sy + 0.12]], r); g.fill(); }
      body([[0.9, 0.4], [0.4, 0.85], [-0.6, 0.9], [-1.1, 0.4], [-1.1, -0.4], [-0.6, -0.9], [0.4, -0.85], [0.9, -0.4]]);
      accent([[0.1, 0.85], [-0.2, 0.88], [-0.2, -0.88], [0.1, -0.85]]);
      light(0.45, 0.25, 0.13, '#ff6a4a');
      light(0.45, -0.25, 0.13, '#ff6a4a');
      break;
  }
}

/** Draws a station centred on 0,0 within a box `n` pixels across. */
function drawStation(g: CanvasRenderingContext2D, kind: BKind, color: string, n: number, time: number, done: boolean) {
  const h = n / 2;
  const metal = (x: number, y: number, w: number, hh: number, rr = 4) => {
    g.beginPath();
    g.roundRect(x, y, w, hh, rr);
    const grad = g.createLinearGradient(0, y, 0, y + hh);
    grad.addColorStop(0, '#d8dee6');
    grad.addColorStop(1, '#7a8796');
    g.fillStyle = grad;
    g.fill();
    g.strokeStyle = '#3a4350';
    g.lineWidth = 1.5;
    g.stroke();
  };
  const blink = (x: number, y: number, phase: number) => {
    const on = done && Math.sin(time * 3 + phase) > 0;
    g.fillStyle = on ? color : rgba(color, 0.35);
    g.beginPath(); g.arc(x, y, 3, 0, Math.PI * 2); g.fill();
    if (on) { g.fillStyle = rgba(color, 0.25); g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.fill(); }
  };
  switch (kind) {
    case 'hall': {
      // A ring station turning round a central hub.
      g.save();
      g.rotate(done ? time * 0.15 : 0);
      g.strokeStyle = '#8a97a6';
      g.lineWidth = 9;
      g.beginPath(); g.arc(0, 0, h * 0.8, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = '#c9d2dc';
      g.lineWidth = 5;
      g.beginPath(); g.arc(0, 0, h * 0.8, 0, Math.PI * 2); g.stroke();
      for (let i = 0; i < 4; i++) {
        g.rotate(Math.PI / 2);
        g.fillStyle = '#7a8796';
        g.fillRect(h * 0.25, -3, h * 0.5, 6);
        g.fillStyle = color;
        g.fillRect(h * 0.72, -6, 10, 12);
      }
      g.restore();
      g.beginPath(); g.arc(0, 0, h * 0.34, 0, Math.PI * 2);
      const grad = g.createRadialGradient(-6, -6, 2, 0, 0, h * 0.34);
      grad.addColorStop(0, '#f0f4f8'); grad.addColorStop(1, '#6d7a89');
      g.fillStyle = grad; g.fill();
      g.strokeStyle = '#3a4350'; g.lineWidth = 2; g.stroke();
      g.fillStyle = rgba(color, done ? 0.9 : 0.4);
      g.beginPath(); g.arc(0, 0, h * 0.15, 0, Math.PI * 2); g.fill();
      blink(-h * 0.56, -h * 0.56, 0); blink(h * 0.56, h * 0.56, 2);
      break;
    }
    case 'house':
      metal(-h * 0.85, -h * 0.45, n * 0.85, h * 0.9, h * 0.45);
      for (let i = 0; i < 4; i++) { g.fillStyle = done ? '#ffe9a6' : '#556'; g.fillRect(-h * 0.5 + i * h * 0.3, -h * 0.12, h * 0.16, h * 0.22); }
      g.fillStyle = color;
      g.fillRect(-h * 0.85, -h * 0.45, h * 0.18, h * 0.9);
      g.fillRect(h * 0.67, -h * 0.45, h * 0.18, h * 0.9);
      blink(0, -h * 0.62, 1);
      break;
    case 'store':
      g.fillStyle = '#5d6774';
      poly(g, [[1, 0], [0.5, 0.86], [-0.5, 0.86], [-1, 0], [-0.5, -0.86], [0.5, -0.86]], h * 0.92);
      g.fill(); g.strokeStyle = '#2f3640'; g.lineWidth = 2; g.stroke();
      for (const [x, y, c] of [[-0.45, -0.3, '#ffb870'], [0.05, -0.3, '#7ff3ff'], [-0.2, 0.2, '#ffb870']] as [number, number, string][]) {
        metal(x * h, y * h, h * 0.42, h * 0.38, 2);
        g.fillStyle = c; g.fillRect(x * h + 3, y * h + h * 0.16, h * 0.42 - 6, 3);
      }
      g.fillStyle = color; g.beginPath(); g.arc(h * 0.55, h * 0.2, 5, 0, Math.PI * 2); g.fill();
      break;
    case 'den':
      // A docking frame with a ship being built inside.
      metal(-h * 0.9, -h * 0.85, n * 0.9, h * 0.28, 3);
      metal(-h * 0.9, h * 0.57, n * 0.9, h * 0.28, 3);
      metal(-h * 0.9, -h * 0.85, h * 0.28, n * 0.85, 3);
      g.fillStyle = rgba(color, 0.18);
      g.fillRect(-h * 0.62, -h * 0.57, h * 1.5, h * 1.14);
      g.save();
      g.globalAlpha *= 0.55;
      drawShip(g, 'spear', color, h * 0.45);
      g.restore();
      g.strokeStyle = rgba(color, 0.6);
      g.setLineDash([4, 4]);
      g.strokeRect(-h * 0.62, -h * 0.57, h * 1.5, h * 1.14);
      g.setLineDash([]);
      blink(h * 0.8, -h * 0.72, 0); blink(h * 0.8, h * 0.72, 1.5);
      break;
    case 'tower':
      g.fillStyle = '#5d6774';
      poly(g, [[1, 0.42], [0.42, 1], [-0.42, 1], [-1, 0.42], [-1, -0.42], [-0.42, -1], [0.42, -1], [1, -0.42]], h * 0.8);
      g.fill(); g.strokeStyle = '#2f3640'; g.lineWidth = 2; g.stroke();
      g.fillStyle = color;
      g.beginPath(); g.arc(0, 0, h * 0.42, 0, Math.PI * 2); g.fill();
      break;
    case 'shop':
      metal(-h * 0.8, -h * 0.55, n * 0.8, n * 0.6, 8);
      g.fillStyle = rgba(color, 0.85);
      g.beginPath(); g.arc(-h * 0.1, -h * 0.05, h * 0.38, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.35)';
      g.beginPath(); g.arc(-h * 0.22, -h * 0.17, h * 0.13, 0, Math.PI * 2); g.fill();
      // A turning dish.
      g.save();
      g.translate(h * 0.55, -h * 0.55);
      g.rotate(done ? Math.sin(time * 0.6) * 0.8 : 0);
      g.strokeStyle = '#c9d2dc'; g.lineWidth = 5;
      g.beginPath(); g.arc(0, 0, h * 0.28, Math.PI * 0.15, Math.PI * 0.85); g.stroke();
      g.strokeStyle = '#8a97a6'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(0, h * 0.28); g.stroke();
      g.restore();
      blink(-h * 0.65, h * 0.4, 0.7);
      break;
    case 'dock':
      // A big open frame with a Carrier taking shape inside.
      metal(-h * 0.95, -h * 0.9, n * 0.95, h * 0.22, 3);
      metal(-h * 0.95, h * 0.68, n * 0.95, h * 0.22, 3);
      metal(h * 0.73, -h * 0.9, h * 0.22, n * 0.9, 3);
      for (const y of [-0.68, 0.68]) for (const x of [-0.6, -0.1, 0.4]) { g.fillStyle = '#8a97a6'; g.fillRect(x * h, y * h - 3, 4, 6); }
      g.fillStyle = rgba(color, 0.14);
      g.fillRect(-h * 0.95, -h * 0.68, h * 1.68, h * 1.36);
      g.save();
      g.globalAlpha *= 0.6;
      drawShip(g, 'carrier', color, h * 0.5);
      g.restore();
      blink(-h * 0.85, -h * 0.79, 0); blink(-h * 0.85, h * 0.79, 1.2); blink(h * 0.84, 0, 2.4);
      break;
    case 'camp':
      g.fillStyle = '#5a3f2c';
      poly(g, [[1, 0.2], [0.6, 0.9], [-0.3, 0.8], [-0.95, 0.4], [-0.8, -0.5], [-0.1, -0.95], [0.7, -0.6]], h * 0.85);
      g.fill(); g.strokeStyle = '#2a1a10'; g.lineWidth = 2; g.stroke();
      g.fillStyle = '#8f6a4c';
      g.fillRect(-h * 0.45, -h * 0.3, h * 0.5, h * 0.4);
      g.fillRect(h * 0.1, h * 0.05, h * 0.4, h * 0.35);
      g.strokeStyle = '#c2552a'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(-h * 0.6, h * 0.55); g.lineTo(h * 0.5, -h * 0.6); g.stroke();
      blink(0, 0, 0);
      break;
  }
}

const iconCache = new Map<string, string>();
/** A small picture of a ship or station, for buttons and the info panel. */
export function iconUrl(kind: UnitKind | BKind, color = '#4fc3ff'): string {
  const key = kind + color;
  const hit = iconCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.translate(32, 32);
  if (kind in UNITS) {
    g.rotate(-Math.PI / 4);
    drawShip(g, kind as UnitKind, color, 19);
  } else {
    drawStation(g, kind as BKind, color, 60, 0, true);
  }
  const url = c.toDataURL();
  iconCache.set(key, url);
  return url;
}
export const icon = (kind: UnitKind | BKind, color?: string, cls = 'ico') => `<img class="${cls}" src="${iconUrl(kind, color)}" alt="">`;

export class Renderer {
  private g: CanvasRenderingContext2D;
  private ground: HTMLCanvasElement | null = null;
  private groundFor: unknown = null;
  private fog: HTMLCanvasElement = document.createElement('canvas');
  private fogImg: ImageData | null = null;
  private ores: HTMLCanvasElement[] = [];
  private crystals: HTMLCanvasElement[] = [];
  private ships = new Map<string, HTMLCanvasElement>();
  private miniBase: HTMLCanvasElement = document.createElement('canvas');
  dpr = 1;
  /** High draws all the extra effects; Low keeps phones smooth. */
  quality: Quality = 'high';
  private far: HTMLCanvasElement = this.makeFar();
  private parts: Part[] = [];
  private seenFx = new WeakSet<object>();
  private trails = new Map<number, number[]>();
  private shadows = new Map<string, HTMLCanvasElement>();
  private twinkles: { x: number; y: number; ph: number; sz: number }[] = [];
  private storms: number[] = [];
  private bolts: { pts: number[]; t: number }[] = [];
  private vignette: CanvasGradient | null = null;
  private vigSize = '';
  private lastNow = 0;
  private shake = 0;

  constructor(private canvas: HTMLCanvasElement, private mini: HTMLCanvasElement) {
    this.g = canvas.getContext('2d')!;
    for (let i = 0; i < 3; i++) this.ores.push(this.makeOre(i));
    for (let i = 0; i < 4; i++) this.crystals.push(this.makeCrystal(i));
  }

  private makeOre(v: number): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = 48; c.height = 48;
    const g = c.getContext('2d')!;
    const rnd = mulberryHash(v * 31 + 7);
    const pts: number[][] = [];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const r = 14 + rnd(i, 1) * 6;
      pts.push([24 + Math.cos(a) * r, 24 + Math.sin(a) * r * 0.85]);
    }
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    const grad = g.createRadialGradient(18, 16, 2, 24, 24, 22);
    grad.addColorStop(0, '#a08672'); grad.addColorStop(1, '#4a3a30');
    g.fillStyle = grad; g.fill();
    g.strokeStyle = '#2a201a'; g.lineWidth = 1.5; g.stroke();
    // Shiny ore veins.
    g.strokeStyle = '#ffb870';
    g.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const x = 14 + rnd(i, 4) * 18, y = 14 + rnd(i, 5) * 18;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + 6 - rnd(i, 6) * 12, y + 5); g.lineTo(x + 2, y + 9); g.stroke();
    }
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.beginPath(); g.arc(30, 30, 4, 0, Math.PI * 2); g.fill();
    return c;
  }
  private makeCrystal(v: number): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = 48; c.height = 52;
    const g = c.getContext('2d')!;
    // v = how full the cluster is (3 = full).
    const glow = g.createRadialGradient(24, 30, 2, 24, 30, 24);
    glow.addColorStop(0, `rgba(80,230,255,${0.15 + v * 0.1})`); glow.addColorStop(1, 'rgba(80,230,255,0)');
    g.fillStyle = glow; g.fillRect(0, 0, 48, 52);
    g.fillStyle = '#3a3f52';
    g.beginPath(); g.ellipse(24, 40, 16, 6, 0, 0, Math.PI * 2); g.fill();
    const shards = [[24, 40, 6, 26, 0], [15, 40, 5, 18, -0.35], [33, 40, 5, 20, 0.35], [19, 42, 4, 12, -0.7], [30, 42, 4, 13, 0.7], [24, 43, 3, 9, 0.1]];
    const n = [1, 3, 4, 6][v];
    for (let i = 0; i < n; i++) {
      const [x, y, w, hgt, tilt] = shards[i];
      g.save();
      g.translate(x, y);
      g.rotate(tilt);
      g.beginPath();
      g.moveTo(-w, 0); g.lineTo(-w * 0.8, -hgt * 0.75); g.lineTo(0, -hgt); g.lineTo(w * 0.8, -hgt * 0.75); g.lineTo(w, 0); g.closePath();
      const grad = g.createLinearGradient(-w, 0, w, 0);
      grad.addColorStop(0, '#2ab8e6'); grad.addColorStop(0.5, '#b8f6ff'); grad.addColorStop(1, '#1d8fc4');
      g.fillStyle = grad; g.fill();
      g.strokeStyle = 'rgba(220,250,255,0.8)'; g.lineWidth = 1; g.stroke();
      g.restore();
    }
    return c;
  }

  private ship(kind: UnitKind, color: string): HTMLCanvasElement {
    const key = kind + color;
    let c = this.ships.get(key);
    if (c) return c;
    const r = UNITS[kind].r;
    const n = Math.ceil(r * 1.8);
    c = document.createElement('canvas');
    c.width = c.height = n * 2 * RES;
    const g = c.getContext('2d')!;
    g.translate(n * RES, n * RES);
    g.scale(RES, RES);
    drawShip(g, kind, color, r);
    // A soft sheen across the top of the hull.
    g.globalCompositeOperation = 'source-atop';
    const sheen = g.createLinearGradient(0, -r, 0, r);
    sheen.addColorStop(0, 'rgba(255,255,255,0.28)');
    sheen.addColorStop(0.45, 'rgba(255,255,255,0)');
    sheen.addColorStop(1, 'rgba(0,0,20,0.25)');
    g.fillStyle = sheen;
    g.fillRect(-n, -n, n * 2, n * 2);
    this.ships.set(key, c);
    return c;
  }

  /** The same ship, all black, for its shadow. */
  private shadow(kind: UnitKind, color: string): HTMLCanvasElement {
    const key = kind + color;
    let c = this.shadows.get(key);
    if (c) return c;
    const src = this.ship(kind, color);
    c = document.createElement('canvas');
    c.width = src.width; c.height = src.height;
    const g = c.getContext('2d')!;
    g.drawImage(src, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = '#000';
    g.fillRect(0, 0, c.width, c.height);
    this.shadows.set(key, c);
    return c;
  }

  /** A far-away starfield that drifts slower than the map, for depth. */
  private makeFar(): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d')!;
    g.fillStyle = '#03050c';
    g.fillRect(0, 0, 512, 512);
    const rnd = mulberryHash(4242);
    for (let i = 0; i < 6; i++) {
      const x = rnd(i, 1) * 512, y = rnd(i, 2) * 512, r = 90 + rnd(i, 3) * 140;
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, i % 2 ? 'rgba(70,40,140,0.12)' : 'rgba(20,90,140,0.1)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      for (const ox of [-512, 0, 512]) for (const oy of [-512, 0, 512]) g.fillRect(x - r + ox, y - r + oy, r * 2, r * 2);
    }
    for (let i = 0; i < 420; i++) {
      const b = rnd(i, 9);
      g.fillStyle = `rgba(190,205,255,${0.15 + b * 0.35})`;
      const sz = b > 0.95 ? 1.4 : 0.8;
      g.fillRect(rnd(i, 7) * 512, rnd(i, 8) * 512, sz, sz);
    }
    return c;
  }

  /** Space, asteroids and ion storms, drawn once per map. */
  private makeGround(s: State) {
    const { w, h, t } = s.map;
    const c = document.createElement('canvas');
    c.width = w * TILE;
    c.height = h * TILE;
    const g = c.getContext('2d')!;
    const rnd = mulberryHash(s.map.seed);
    // No solid backdrop here: the far starfield shows through underneath.
    this.twinkles = [];
    this.storms = [];
    for (let i = 0; i < w * h; i++) if (t[i] === WATER) this.storms.push(i);
    for (let i = 0; i < (w * h) / 5; i++) this.twinkles.push({ x: rnd(i, 31) * c.width, y: rnd(i, 32) * c.height, ph: rnd(i, 33) * 6.28, sz: 1 + rnd(i, 34) * 1.6 });
    // Nebula clouds.
    const hues = [[90, 60, 200], [40, 140, 190], [160, 50, 150], [30, 80, 160]];
    for (let i = 0; i < Math.round((w * h) / 140); i++) {
      const x = rnd(i, 1) * c.width, y = rnd(i, 2) * c.height;
      const r = 120 + rnd(i, 3) * 260;
      const [cr, cg, cb] = hues[Math.floor(rnd(i, 4) * hues.length)];
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, `rgba(${cr},${cg},${cb},${0.06 + rnd(i, 5) * 0.08})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // Stars.
    for (let i = 0; i < w * h * 1.1; i++) {
      const x = rnd(i, 11) * c.width, y = rnd(i, 12) * c.height;
      const b = rnd(i, 13);
      g.fillStyle = b > 0.97 ? '#fff6d8' : b > 0.9 ? '#cfe4ff' : `rgba(200,215,255,${0.25 + b * 0.4})`;
      const sz = b > 0.985 ? 2.2 : b > 0.9 ? 1.4 : 0.9;
      g.fillRect(x, y, sz, sz);
      if (b > 0.993) {
        g.strokeStyle = 'rgba(220,235,255,0.5)';
        g.lineWidth = 1;
        g.beginPath(); g.moveTo(x - 5, y + 1); g.lineTo(x + 7, y + 1); g.moveTo(x + 1, y - 5); g.lineTo(x + 1, y + 7); g.stroke();
      }
    }
    // Ion storms: glowing purple clouds you can't fly through.
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (t[y * w + x] !== WATER) continue;
      const cx = x * TILE + 16, cy = y * TILE + 16;
      const grad = g.createRadialGradient(cx, cy, 0, cx, cy, 30);
      grad.addColorStop(0, 'rgba(190,80,255,0.55)');
      grad.addColorStop(0.6, 'rgba(120,40,200,0.35)');
      grad.addColorStop(1, 'rgba(80,20,150,0)');
      g.fillStyle = grad;
      g.fillRect(cx - 30, cy - 30, 60, 60);
    }
    g.strokeStyle = 'rgba(235,190,255,0.55)';
    g.lineWidth = 1.2;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (t[y * w + x] !== WATER || rnd(x, y + 3) < 0.72) continue;
      const x0 = x * TILE + rnd(x, y) * 20, y0 = y * TILE + rnd(y, x) * 20;
      g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + 6, y0 + 7); g.lineTo(x0 + 2, y0 + 10); g.lineTo(x0 + 9, y0 + 18); g.stroke();
    }
    // Solid asteroids: lumpy grey rock with craters.
    const rockAt = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && t[y * w + x] === ROCK;
    g.fillStyle = '#2b2a2e';
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (rockAt(x, y)) { g.beginPath(); g.arc(x * TILE + 16, y * TILE + 16, 22, 0, Math.PI * 2); g.fill(); }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!rockAt(x, y)) continue;
      const grad = g.createRadialGradient(x * TILE + 10, y * TILE + 8, 2, x * TILE + 16, y * TILE + 16, 22);
      grad.addColorStop(0, '#8a8580'); grad.addColorStop(1, '#4a4644');
      g.fillStyle = grad;
      g.beginPath(); g.arc(x * TILE + 16, y * TILE + 16, 18 + rnd(x, y) * 3, 0, Math.PI * 2); g.fill();
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!rockAt(x, y) || rnd(x + 5, y) < 0.55) continue;
      const cx = x * TILE + 8 + rnd(x, y + 1) * 16, cy = y * TILE + 8 + rnd(x + 1, y) * 16, r = 3 + rnd(x, y + 9) * 4;
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.15)'; g.lineWidth = 1; g.beginPath(); g.arc(cx + 0.6, cy + 0.6, r, Math.PI * 0.1, Math.PI * 0.9); g.stroke();
    }
    this.ground = c;
    this.groundFor = s.map;
  }

  private makeMini(s: State) {
    const { w, h, t } = s.map;
    const c = this.miniBase;
    c.width = w; c.height = h;
    const g = c.getContext('2d')!;
    const img = g.createImageData(w, h);
    const col: Record<number, number[]> = { [GRASS]: [12, 18, 34], [WATER]: [110, 40, 160], [ROCK]: [90, 86, 82], [TREE]: [170, 110, 60], [BUSH]: [80, 220, 255] };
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
      d[i * 4] = 2; d[i * 4 + 1] = 3; d[i * 4 + 2] = 8;
      d[i * 4 + 3] = v === 2 ? 0 : v === 1 ? 135 : 252;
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
    const now = performance.now();
    const fdt = Math.min(0.05, (now - (this.lastNow || now)) / 1000);
    this.lastNow = now;
    const hi = this.quality === 'high';
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (hi) {
      // The far stars drift at a third of the speed of the map.
      const fx = -((cam.x * cam.z * 0.3) % 512) - 512, fy = -((cam.y * cam.z * 0.3) % 512) - 512;
      for (let x = fx; x < v.w; x += 512) for (let y = fy; y < v.h; y += 512) g.drawImage(this.far, x, y);
    } else {
      g.fillStyle = '#05080f';
      g.fillRect(0, 0, v.w, v.h);
    }
    // A shake when something big blows up.
    this.shake = Math.max(0, this.shake - fdt * 18);
    const shx = this.shake > 0.1 ? (Math.random() - 0.5) * this.shake : 0, shy = this.shake > 0.1 ? (Math.random() - 0.5) * this.shake : 0;
    g.setTransform(this.dpr * cam.z, 0, 0, this.dpr * cam.z, (-cam.x * cam.z + shx) * this.dpr, (-cam.y * cam.z + shy) * this.dpr);
    const vx0 = cam.x, vy0 = cam.y, vx1 = cam.x + v.w / cam.z, vy1 = cam.y + v.h / cam.z;
    g.imageSmoothingEnabled = true;
    const sx = Math.max(0, Math.floor(vx0)), sy = Math.max(0, Math.floor(vy0));
    const sw = Math.min(this.ground!.width, Math.ceil(vx1)) - sx, sh = Math.min(this.ground!.height, Math.ceil(vy1)) - sy;
    if (sw > 0 && sh > 0) g.drawImage(this.ground!, sx, sy, sw, sh, sx, sy, sw, sh);
    const time = s.time;
    const { w, t, amt } = s.map;
    const tx0 = Math.max(0, Math.floor(vx0 / TILE) - 1), tx1 = Math.min(s.map.w - 1, Math.ceil(vx1 / TILE) + 1);
    const ty0 = Math.max(0, Math.floor(vy0 / TILE) - 1), ty1 = Math.min(s.map.h - 1, Math.ceil(vy1 / TILE) + 1);
    const nowS = now / 1000;
    if (hi) {
      // Twinkling stars.
      g.globalCompositeOperation = 'lighter';
      for (const st of this.twinkles) {
        if (st.x < vx0 || st.x > vx1 || st.y < vy0 || st.y > vy1) continue;
        const a = 0.25 + 0.75 * Math.max(0, Math.sin(nowS * 1.3 + st.ph));
        g.fillStyle = `rgba(210,225,255,${a * 0.8})`;
        g.fillRect(st.x - st.sz / 2, st.y - st.sz / 2, st.sz, st.sz);
        if (a > 0.85 && st.sz > 2.2) {
          g.fillStyle = `rgba(210,225,255,${(a - 0.85) * 2})`;
          g.fillRect(st.x - 4, st.y - 0.5, 8, 1);
          g.fillRect(st.x - 0.5, st.y - 4, 1, 8);
        }
      }
      // Lightning inside the ion storms.
      if (this.storms.length && Math.random() < fdt * 6) {
        const i = this.storms[Math.floor(Math.random() * this.storms.length)];
        const bx = (i % w) * TILE + 16, by = Math.floor(i / w) * TILE + 16;
        if (bx > vx0 - 60 && bx < vx1 + 60 && by > vy0 - 60 && by < vy1 + 60) {
          const pts = [bx, by];
          let px = bx, py = by;
          for (let k = 0; k < 6; k++) { px += (Math.random() - 0.5) * 26; py += 6 + Math.random() * 10; pts.push(px, py); }
          this.bolts.push({ pts, t: 0 });
        }
      }
      for (const bo of this.bolts) {
        bo.t += fdt;
        const a = 1 - bo.t / 0.25;
        if (a <= 0) continue;
        for (const [wid, col] of [[6, `rgba(190,110,255,${a * 0.35})`], [1.6, `rgba(245,225,255,${a})`]] as [number, string][]) {
          g.strokeStyle = col; g.lineWidth = wid;
          g.beginPath();
          for (let k = 0; k < bo.pts.length; k += 2) (k ? g.lineTo(bo.pts[k], bo.pts[k + 1]) : g.moveTo(bo.pts[k], bo.pts[k + 1]));
          g.stroke();
        }
      }
      this.bolts = this.bolts.filter((bo) => bo.t < 0.25);
      g.globalCompositeOperation = 'source-over';
    }

    // Ore asteroids and crystal clusters.
    for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) {
      const k = t[y * w + x];
      if (k === TREE) {
        const img = this.ores[(x * 7 + y * 13) % 3];
        g.drawImage(img, x * TILE - 8, y * TILE - 8);
      } else if (k === BUSH) {
        const a = amt[y * w + x];
        const img = this.crystals[a > BUSH_FOOD * 0.66 ? 3 : a > BUSH_FOOD * 0.33 ? 2 : a > BUSH_FOOD * 0.1 ? 1 : 0];
        g.drawImage(img, x * TILE - 8, y * TILE - 16);
        if (hi) {
          const pulse = 0.5 + 0.5 * Math.sin(nowS * 2 + x * 1.7 + y * 2.3);
          g.globalCompositeOperation = 'lighter';
          g.fillStyle = `rgba(80,220,255,${0.05 + pulse * 0.07})`;
          g.beginPath(); g.arc(x * TILE + 16, y * TILE + 14, 20, 0, Math.PI * 2); g.fill();
          g.globalCompositeOperation = 'source-over';
          if (Math.random() < fdt * 0.6) this.addPart(x * TILE + 8 + Math.random() * 16, y * TILE + 4 + Math.random() * 16, 0, -8, 0.8, 1.6, 'ember', '#bff8ff');
        }
      }
    }

    // Selection rings and rally lines, under the ships.
    for (const id of v.sel) {
      const e = s.byId.get(id);
      if (!e || e.dead) continue;
      const col = e.team === PLAYER ? '#7dff8a' : e.team === WILD || e.team === LOST ? '#ffe27a' : '#ff6b6b';
      g.strokeStyle = col;
      g.lineWidth = 2;
      if (e.unit) {
        const x = e.px + (e.x - e.px) * v.alpha, y = e.py + (e.y - e.py) * v.alpha;
        g.beginPath(); g.arc(x, y, rad(e) * SHIP_SCALE + 5, 0, Math.PI * 2); g.stroke();
      } else {
        g.setLineDash([8, 5]);
        g.beginPath(); g.arc(e.x, e.y, e.size * 18, 0, Math.PI * 2); g.stroke();
        g.setLineDash([]);
        if (e.rally && e.team === PLAYER) {
          g.setLineDash([5, 5]);
          g.strokeStyle = 'rgba(125,255,138,0.7)';
          g.beginPath(); g.moveTo(e.x, e.y); g.lineTo(e.rally.x, e.rally.y); g.stroke();
          g.setLineDash([]);
          g.fillStyle = '#7dff8a';
          g.beginPath(); g.moveTo(e.rally.x, e.rally.y - 10); g.lineTo(e.rally.x + 7, e.rally.y); g.lineTo(e.rally.x, e.rally.y + 10); g.lineTo(e.rally.x - 7, e.rally.y); g.closePath(); g.fill();
        }
      }
    }

    // Stations, then ships.
    for (const b of s.blds) {
      if (b.x < vx0 - 120 || b.x > vx1 + 120 || b.y < vy0 - 120 || b.y > vy1 + 120) continue;
      if (b.team !== PLAYER && !b.seen && !s.revealAll) continue;
      this.drawBld(s, b, v, time);
    }
    // Mining beams first so they sit under the drones.
    for (const u of s.units) {
      if (u.kind !== 'worker' || u.order.t !== 'gather' || u.path.length || u.needPath) continue;
      if (u.team !== PLAYER && !visibleTo0(s, u.x, u.y)) continue;
      const o = u.order;
      const tx = center(o.tx), ty = center(o.ty);
      if (Math.hypot(tx - u.x, ty - u.y) > 40) continue;
      const col = t[o.ty * w + o.tx] === BUSH ? '#7ff3ff' : '#ffb870';
      if (hi) g.globalCompositeOperation = 'lighter';
      g.strokeStyle = rgba(col, 0.35 + 0.3 * Math.abs(Math.sin(time * 9 + u.id)));
      g.lineWidth = 3;
      g.beginPath(); g.moveTo(u.x + Math.cos(u.ang) * 10, u.y + Math.sin(u.ang) * 10); g.lineTo(tx, ty); g.stroke();
      g.globalCompositeOperation = 'source-over';
      if (hi && Math.random() < fdt * 5) this.addPart(tx + (Math.random() - 0.5) * 14, ty + (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 40, (Math.random() - 0.5) * 40, 0.35, 1.5, 'spark', col);
    }
    const ships = s.units.filter((u) => {
      const x = u.px + (u.x - u.px) * v.alpha, y = u.py + (u.y - u.py) * v.alpha;
      if (x < vx0 - 40 || x > vx1 + 40 || y < vy0 - 40 || y > vy1 + 40) return false;
      return u.team === PLAYER || visibleTo0(s, u.x, u.y);
    });
    ships.sort((a, b) => UNITS[a.kind].r - UNITS[b.kind].r);
    if (hi) this.drawTrails(s, ships, v);
    for (const u of ships) this.drawUnit(s, u, v);

    // Missiles and laser bolts.
    for (const sh of s.shots) {
      if (!visibleTo0(s, sh.x, sh.y)) continue;
      const tgt = s.byId.get(sh.target);
      const dx = (tgt ? tgt.x : sh.x + 1) - sh.x, dy = (tgt ? tgt.y : sh.y) - sh.y;
      const d = Math.hypot(dx, dy) || 1;
      const ux = dx / d, uy = dy / d;
      const col = s.players[sh.team].color;
      const fromTower = !s.byId.get(sh.from)?.unit;
      if (hi) {
        g.globalCompositeOperation = 'lighter';
        g.fillStyle = fromTower ? rgba(col, 0.35) : 'rgba(255,170,80,0.35)';
        g.beginPath(); g.arc(sh.x, sh.y, sh.splash ? 9 : 6, 0, Math.PI * 2); g.fill();
        if (!fromTower && Math.random() < 0.6) this.addPart(sh.x - ux * 8, sh.y - uy * 8, -ux * 20 + (Math.random() - 0.5) * 20, -uy * 20 + (Math.random() - 0.5) * 20, 0.4, 2.5, 'smoke', '#a8a8b8');
      }
      if (fromTower) {
        g.strokeStyle = rgba(col, 0.5); g.lineWidth = 5;
        g.beginPath(); g.moveTo(sh.x - ux * 14, sh.y - uy * 14); g.lineTo(sh.x, sh.y); g.stroke();
        g.strokeStyle = '#fff'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(sh.x - ux * 12, sh.y - uy * 12); g.lineTo(sh.x, sh.y); g.stroke();
      } else {
        g.strokeStyle = 'rgba(255,200,120,0.55)'; g.lineWidth = 3;
        g.beginPath(); g.moveTo(sh.x - ux * 12, sh.y - uy * 12); g.lineTo(sh.x, sh.y); g.stroke();
        g.fillStyle = '#fff2c0';
        g.beginPath(); g.arc(sh.x, sh.y, 2.6, 0, Math.PI * 2); g.fill();
      }
      g.globalCompositeOperation = 'source-over';
    }

    // New effects from the game turn into particles.
    if (hi) this.spawnFromFx(s, vx0, vy0, vx1, vy1);

    for (const f of s.fx) {
      const k = f.t / f.life;
      if (!visibleTo0(s, f.x, f.y)) continue;
      if (f.kind === 'puff') {
        // An explosion: a flash, a fireball and flying sparks.
        const r = (f.r ?? 16) * (0.5 + k * 1.2);
        g.globalAlpha = 1 - k;
        if (hi) g.globalCompositeOperation = 'lighter';
        const grad = g.createRadialGradient(f.x, f.y, 0, f.x, f.y, r);
        grad.addColorStop(0, '#fffbe0'); grad.addColorStop(0.35, '#ffb84a'); grad.addColorStop(0.8, 'rgba(220,70,30,0.6)'); grad.addColorStop(1, 'rgba(120,30,10,0)');
        g.fillStyle = grad;
        g.beginPath(); g.arc(f.x, f.y, r, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#ffd890';
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + (f.r ?? 0);
          const dd = (f.r ?? 16) * (0.4 + k * 2);
          g.fillRect(f.x + Math.cos(a) * dd - 1.5, f.y + Math.sin(a) * dd - 1.5, 3, 3);
        }
        g.globalAlpha = 1;
        g.globalCompositeOperation = 'source-over';
      } else if (f.kind === 'hit') {
        g.globalAlpha = 1 - k;
        g.fillStyle = '#fff6c8';
        g.beginPath(); g.arc(f.x, f.y, 5 * (1 - k) + 2, 0, Math.PI * 2); g.fill();
        g.globalAlpha = 1;
      } else if (f.kind === 'beam') {
        g.globalAlpha = 1 - k;
        if (hi) g.globalCompositeOperation = 'lighter';
        g.strokeStyle = rgba(f.color ?? '#ffffff', 0.5);
        g.lineWidth = (f.r ?? 2.5) * 2.6;
        g.beginPath(); g.moveTo(f.x, f.y); g.lineTo(f.x2 ?? f.x, f.y2 ?? f.y); g.stroke();
        g.strokeStyle = '#ffffff';
        g.lineWidth = f.r ?? 2.5;
        g.beginPath(); g.moveTo(f.x, f.y); g.lineTo(f.x2 ?? f.x, f.y2 ?? f.y); g.stroke();
        g.globalAlpha = 1;
        g.globalCompositeOperation = 'source-over';
      } else if (f.kind === 'ring') {
        g.globalAlpha = 1 - k;
        g.strokeStyle = f.color ?? '#fff';
        g.lineWidth = 4 * (1 - k) + 1;
        g.beginPath(); g.arc(f.x, f.y, (f.r ?? 40) * (0.3 + k * 0.7), 0, Math.PI * 2); g.stroke();
        g.globalAlpha = 1;
      } else if (f.kind === 'dust') {
        g.globalAlpha = 1 - k;
        g.fillStyle = '#c8c0b8';
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2;
          g.fillRect(f.x + Math.cos(a) * k * 20, f.y + Math.sin(a) * k * 20, 3, 3);
        }
        g.globalAlpha = 1;
      } else if (f.kind === 'text') {
        g.globalAlpha = 1 - k * 0.7;
        g.font = 'bold 13px system-ui, sans-serif';
        g.textAlign = 'center';
        g.fillStyle = '#000';
        g.fillText(f.text ?? '', f.x + 1, f.y - k * 22 + 1);
        g.fillStyle = f.color ?? '#fff';
        g.fillText(f.text ?? '', f.x, f.y - k * 22);
        g.globalAlpha = 1;
      }
    }

    if (this.parts.length) this.drawParts(fdt);

    // Fog of war.
    g.imageSmoothingEnabled = true;
    g.drawImage(this.fog, 0, 0, s.map.w, s.map.h, -TILE / 2, -TILE / 2, s.map.w * TILE + TILE, s.map.h * TILE + TILE);

    for (const p of v.pings) {
      const k = p.t / 0.6;
      g.strokeStyle = p.color;
      g.globalAlpha = 1 - k;
      g.lineWidth = 2;
      g.beginPath(); g.arc(p.x, p.y, 16 * (1 - k * 0.6), 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.moveTo(p.x - 5, p.y); g.lineTo(p.x + 5, p.y); g.moveTo(p.x, p.y - 5); g.lineTo(p.x, p.y + 5); g.stroke();
      g.globalAlpha = 1;
    }

    if (v.ghost) {
      const d = BUILDINGS[v.ghost.kind];
      const n = d.size * TILE;
      g.globalAlpha = 0.35;
      g.fillStyle = v.ghost.ok ? '#6dff7a' : '#ff5a5a';
      g.fillRect(v.ghost.tx * TILE, v.ghost.ty * TILE, n, n);
      g.globalAlpha = 0.75;
      g.save();
      g.translate(v.ghost.tx * TILE + n / 2, v.ghost.ty * TILE + n / 2);
      drawStation(g, v.ghost.kind, s.players[PLAYER].color, n, time, false);
      g.restore();
      g.globalAlpha = 1;
      if (d.range) {
        g.strokeStyle = 'rgba(255,255,255,0.4)';
        g.beginPath(); g.arc(v.ghost.tx * TILE + n / 2, v.ghost.ty * TILE + n / 2, d.range, 0, Math.PI * 2); g.stroke();
      }
    }

    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (hi) {
      const key = `${v.w}x${v.h}`;
      if (key !== this.vigSize || !this.vignette) {
        this.vigSize = key;
        this.vignette = g.createRadialGradient(v.w / 2, v.h / 2, Math.min(v.w, v.h) * 0.35, v.w / 2, v.h / 2, Math.hypot(v.w, v.h) * 0.6);
        this.vignette.addColorStop(0, 'rgba(0,0,0,0)');
        this.vignette.addColorStop(1, 'rgba(0,0,8,0.5)');
      }
      g.fillStyle = this.vignette;
      g.fillRect(0, 0, v.w, v.h);
    }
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
    g.fillStyle = 'rgba(0,0,0,0.7)';
    g.fillRect(x - w / 2 - 1, y - 1, w + 2, 5);
    g.fillStyle = col ?? (k > 0.6 ? '#5ee06a' : k > 0.3 ? '#f2c94c' : '#ef5350');
    g.fillRect(x - w / 2, y, w * Math.max(0, k), 3);
  }

  private drawUnit(s: State, u: Unit, v: View) {
    const g = this.g;
    const x = u.px + (u.x - u.px) * v.alpha, y = u.py + (u.y - u.py) * v.alpha;
    const d = UNITS[u.kind];
    // Ships are drawn a bit bigger than their hull in the rules, so they read well when zoomed out.
    const r = d.r * SHIP_SCALE;
    const moving = Math.hypot(u.x - u.px, u.y - u.py) > 0.15;
    const color = s.players[u.team].color;
    // A soft team glow underneath.
    g.fillStyle = rgba(color, 0.16);
    g.beginPath(); g.arc(x, y, r * 1.25, 0, Math.PI * 2); g.fill();
    if (u.buff > s.time) {
      g.strokeStyle = 'rgba(255,213,74,0.8)';
      g.lineWidth = 2;
      g.beginPath(); g.arc(x, y, r + 5 + Math.sin(s.time * 8) * 1.5, 0, Math.PI * 2); g.stroke();
    }
    const img = this.ship(u.kind, color);
    const sz = (img.width / RES) * SHIP_SCALE;
    if (this.quality === 'high') {
      // A soft shadow, as if lit from the top left.
      g.save();
      g.globalAlpha = 0.32;
      g.translate(x + r * 0.35, y + r * 0.55);
      g.rotate(u.ang);
      g.drawImage(this.shadow(u.kind, color), -sz / 2, -sz / 2, sz, sz);
      g.restore();
    }
    g.save();
    g.translate(x, y);
    g.rotate(u.ang);
    // Engine flame when flying.
    if (moving) {
      const fl = 0.7 + Math.random() * 0.5;
      const grad = g.createLinearGradient(-r * 1.1, 0, -r * (1.1 + 1.2 * fl), 0);
      grad.addColorStop(0, 'rgba(200,245,255,0.95)'); grad.addColorStop(0.4, rgba(color, 0.7)); grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.beginPath(); g.moveTo(-r * 1.0, -r * 0.28); g.lineTo(-r * (1.1 + 1.3 * fl), 0); g.lineTo(-r * 1.0, r * 0.28); g.closePath(); g.fill();
      if (this.quality === 'high') {
        g.globalCompositeOperation = 'lighter';
        g.fillStyle = rgba(color, 0.35);
        g.beginPath(); g.arc(-r * 1.1, 0, r * 0.55, 0, Math.PI * 2); g.fill();
        g.globalCompositeOperation = 'source-over';
      }
    }
    g.drawImage(img, -sz / 2, -sz / 2, sz, sz);
    // Recoil flash at the nose when firing.
    if (u.swing > 0 && u.kind !== 'worker') {
      g.fillStyle = `rgba(255,255,255,${u.swing * 4})`;
      g.beginPath(); g.arc(r * 1.4, 0, r * 0.35, 0, Math.PI * 2); g.fill();
    }
    g.restore();
    if (u.flash > 0) {
      // Shields shimmer where the hit lands.
      const a = u.flash / 0.15;
      g.globalCompositeOperation = 'lighter';
      g.fillStyle = `rgba(120,210,255,${a * 0.18})`;
      g.beginPath(); g.arc(x, y, r * 1.25, 0, Math.PI * 2); g.fill();
      g.strokeStyle = `rgba(170,235,255,${a * 0.85})`;
      g.lineWidth = 1.5;
      g.beginPath(); g.arc(x, y, r * 1.25, 0, Math.PI * 2); g.stroke();
      g.globalCompositeOperation = 'source-over';
    }
    if (u.carry > 0) {
      g.fillStyle = u.carryRes === 'food' ? '#7ff3ff' : '#ffb870';
      g.beginPath(); g.arc(x - Math.cos(u.ang) * r * 0.9, y - Math.sin(u.ang) * r * 0.9, 3.5, 0, Math.PI * 2); g.fill();
    }
    if (u.kind === 'fox') {
      g.font = 'bold 11px system-ui, sans-serif';
      g.textAlign = 'center';
      g.fillStyle = '#ffd54a';
      g.fillText(`★${u.level}`, x, y - r - 12);
    }
    const mh = maxHp(u);
    if (u.kind !== 'fighter' && (v.sel.has(u.id) || u.hp < mh || v.hover === u)) this.bar(x, y - r - 8, r * 2 + 4, u.hp / mh);
  }

  private drawBld(s: State, b: Bld, v: View, time: number) {
    const g = this.g;
    const d = BUILDINGS[b.kind];
    const n = b.size * TILE;
    const y0 = b.ty * TILE;
    const color = s.players[b.team].color;
    g.save();
    g.translate(b.x, b.y);
    if (!b.done) {
      // A wireframe that fills in as it is built.
      const k = b.progress / d.time;
      g.globalAlpha = 0.35 + 0.55 * k;
      drawStation(g, b.kind, color, n, time, false);
      g.globalAlpha = 1;
      g.strokeStyle = rgba(color, 0.9);
      g.setLineDash([4, 4]);
      g.lineWidth = 1.5;
      g.strokeRect(-n / 2 + 2, -n / 2 + 2, n - 4, n - 4);
      g.setLineDash([]);
    } else {
      drawStation(g, b.kind, color, n, time, true);
    }
    if (b.done && b.level >= 2) {
      // Upgraded stations wear extra armour rings.
      g.strokeStyle = rgba(color, 0.75);
      g.lineWidth = 3;
      for (let i = 0; i < 6; i++) {
        const a0 = (i / 6) * Math.PI * 2 + time * 0.2;
        g.beginPath(); g.arc(0, 0, n * 0.56, a0, a0 + 0.6); g.stroke();
      }
      if (b.level >= 3) {
        g.strokeStyle = rgba(color, 0.45);
        g.lineWidth = 2;
        for (let i = 0; i < 8; i++) {
          const a0 = (i / 8) * Math.PI * 2 - time * 0.3;
          g.beginPath(); g.arc(0, 0, n * 0.64, a0, a0 + 0.4); g.stroke();
        }
      }
    }
    if (b.kind === 'tower' || (b.kind === 'hall' && b.level >= 2)) {
      // The gun swings towards what it last shot at.
      g.rotate(b.ang);
      const long = b.kind === 'tower' ? n * (0.45 + 0.08 * (b.level - 1)) : n * 0.3;
      const thick = b.kind === 'tower' ? 7 + 2 * (b.level - 1) : 6;
      const barrels = b.kind === 'hall' ? (b.level >= 3 ? [-7, 7] : [0]) : b.level >= 3 ? [-5, 5] : [0];
      for (const off of barrels) {
        g.fillStyle = '#c9d2dc';
        g.fillRect(0, off - thick / 2, long, thick);
        g.fillStyle = '#3a4350';
        g.fillRect(long - 6, off - thick / 2 - 1, 6, thick + 2);
      }
    }
    g.restore();
    if (b.level >= 2) {
      const bx = b.x - n / 2 + 4, by = y0 + 4;
      g.fillStyle = 'rgba(4,10,24,0.85)';
      g.beginPath(); g.roundRect(bx, by, 22, 15, 4); g.fill();
      g.strokeStyle = color; g.lineWidth = 1; g.stroke();
      g.fillStyle = '#ffe9a6';
      g.font = 'bold 10px system-ui, sans-serif';
      g.textAlign = 'center';
      g.fillText(ROMAN[b.level], bx + 11, by + 11);
    }
    if (b.flash > 0) {
      g.globalAlpha = (b.flash / 0.15) * 0.3;
      g.fillStyle = '#fff';
      g.beginPath(); g.arc(b.x, b.y, n * 0.45, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 1;
    }
    // Damaged stations smoke and spark.
    const mh = bMaxHp(b);
    if (this.quality === 'high' && b.done && b.hp < mh * 0.6 && Math.random() < 0.12) {
      this.addPart(b.x + (Math.random() - 0.5) * n * 0.5, b.y + (Math.random() - 0.5) * n * 0.4, (Math.random() - 0.5) * 10, -18, 1.6, 7, 'smoke', '#5a5a66');
      if (b.hp < mh * 0.3 && Math.random() < 0.5) this.addPart(b.x + (Math.random() - 0.5) * n * 0.4, b.y, (Math.random() - 0.5) * 60, -30 - Math.random() * 40, 0.6, 2, 'ember', '#ffb050');
    }
    if (b.done && b.hp < mh * 0.5) {
      const k = (time * 2 + b.id) % 1;
      g.fillStyle = `rgba(255,150,60,${1 - k})`;
      g.beginPath(); g.arc(b.x + n * 0.2, b.y - n * 0.1 - k * 14, 3, 0, Math.PI * 2); g.fill();
    }
    if (!b.done) this.bar(b.x, y0 + n + 2, n * 0.8, b.progress / d.time, '#7ab8ff');
    if (v.sel.has(b.id) || b.hp < mh || v.hover === b) this.bar(b.x, y0 - 6, n * 0.8, b.hp / mh);
    if (b.queue.length && b.team === PLAYER) {
      const q = b.queue[0];
      this.bar(b.x, y0 + n + (b.done ? 2 : 8), n * 0.6, q.t / q.total, '#ffd54a');
    }
  }

  addPart(x: number, y: number, vx: number, vy: number, life: number, size: number, kind: Part['kind'], color: string) {
    if (this.parts.length >= MAX_PARTS) return;
    this.parts.push({ x, y, vx, vy, t: 0, life, size, kind, color, rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 8 });
  }

  /** Explosions, hits and rubble from what the game just did. */
  private spawnFromFx(s: State, vx0: number, vy0: number, vx1: number, vy1: number) {
    for (const f of s.fx) {
      if (this.seenFx.has(f)) continue;
      this.seenFx.add(f);
      if (f.x < vx0 - 80 || f.x > vx1 + 80 || f.y < vy0 - 80 || f.y > vy1 + 80 || !visibleTo0(s, f.x, f.y)) continue;
      const R = Math.random;
      if (f.kind === 'puff') {
        const size = f.r ?? 16;
        const big = size > 30;
        const n = big ? 46 : Math.round(10 + size * 0.6);
        for (let i = 0; i < n; i++) {
          const a = R() * 6.28, sp = (big ? 80 : 50) + R() * (big ? 260 : 160);
          this.addPart(f.x, f.y, Math.cos(a) * sp, Math.sin(a) * sp, 0.3 + R() * 0.6, 1.5 + R() * 2, R() < 0.7 ? 'spark' : 'ember', R() < 0.5 ? '#ffd27a' : '#ff8a3a');
        }
        for (let i = 0; i < (big ? 14 : 5); i++) {
          const a = R() * 6.28, sp = 30 + R() * (big ? 140 : 90);
          this.addPart(f.x, f.y, Math.cos(a) * sp, Math.sin(a) * sp, 0.9 + R() * 0.9, 2 + R() * (big ? 5 : 3), 'debris', R() < 0.5 ? '#8a94a3' : '#5d6672');
        }
        for (let i = 0; i < (big ? 12 : 3); i++) {
          const a = R() * 6.28, sp = 10 + R() * 40;
          this.addPart(f.x + Math.cos(a) * 6, f.y + Math.sin(a) * 6, Math.cos(a) * sp, Math.sin(a) * sp, 1 + R() * 1.2, (big ? 14 : 7) + R() * 8, 'smoke', '#4a4a58');
        }
        if (big) this.shake = Math.max(this.shake, 9);
        else if (size >= 14) this.shake = Math.max(this.shake, 2);
      } else if (f.kind === 'hit') {
        for (let i = 0; i < 5; i++) {
          const a = R() * 6.28, sp = 40 + R() * 120;
          this.addPart(f.x, f.y, Math.cos(a) * sp, Math.sin(a) * sp, 0.15 + R() * 0.25, 1.2, 'spark', '#fff2c0');
        }
      } else if (f.kind === 'dust') {
        for (let i = 0; i < 10; i++) {
          const a = R() * 6.28, sp = 20 + R() * 70;
          this.addPart(f.x, f.y, Math.cos(a) * sp, Math.sin(a) * sp, 0.8 + R() * 0.8, 2 + R() * 3, 'debris', '#8a6a52');
        }
      } else if (f.kind === 'beam' && f.color === '#7dff8a') {
        this.addPart(f.x2 ?? f.x, f.y2 ?? f.y, (R() - 0.5) * 30, -20, 0.6, 1.8, 'ember', '#9dffb0');
      }
    }
  }

  private drawParts(dt: number) {
    const g = this.g;
    for (const p of this.parts) {
      p.t += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const drag = p.kind === 'smoke' ? 0.9 : p.kind === 'debris' ? 0.97 : 0.93;
      p.vx *= Math.pow(drag, dt * 60);
      p.vy *= Math.pow(drag, dt * 60);
      p.rot += p.vr * dt;
    }
    this.parts = this.parts.filter((p) => p.t < p.life);
    // Smoke and wreckage first, then the glowing bits on top.
    for (const p of this.parts) {
      const k = p.t / p.life;
      if (p.kind === 'smoke') {
        g.globalAlpha = (1 - k) * 0.35;
        g.fillStyle = p.color;
        g.beginPath(); g.arc(p.x, p.y, p.size * (0.6 + k), 0, Math.PI * 2); g.fill();
      } else if (p.kind === 'debris') {
        g.globalAlpha = 1 - k * k;
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.rot);
        g.fillStyle = p.color;
        g.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
        g.restore();
      }
    }
    g.globalCompositeOperation = 'lighter';
    for (const p of this.parts) {
      const k = p.t / p.life;
      if (p.kind === 'spark') {
        g.globalAlpha = 1 - k;
        g.strokeStyle = p.color;
        g.lineWidth = p.size;
        g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * 0.04, p.y - p.vy * 0.04); g.stroke();
      } else if (p.kind === 'ember') {
        g.globalAlpha = (1 - k) * 0.9;
        g.fillStyle = p.color;
        g.beginPath(); g.arc(p.x, p.y, p.size * (1 - k * 0.5), 0, Math.PI * 2); g.fill();
      }
    }
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
  }

  /** Glowing engine trails that fade behind moving ships. */
  private drawTrails(s: State, ships: Unit[], v: View) {
    const g = this.g;
    const live = new Set<number>();
    g.globalCompositeOperation = 'lighter';
    g.lineCap = 'round';
    for (const u of ships) {
      live.add(u.id);
      const x = u.px + (u.x - u.px) * v.alpha, y = u.py + (u.y - u.py) * v.alpha;
      const r = UNITS[u.kind].r * SHIP_SCALE;
      const bx = x - Math.cos(u.ang) * r * 1.05, by = y - Math.sin(u.ang) * r * 1.05;
      let tr = this.trails.get(u.id);
      if (!tr) { tr = []; this.trails.set(u.id, tr); }
      const moving = Math.hypot(u.x - u.px, u.y - u.py) > 0.15;
      const max = u.kind === 'fighter' ? 8 : u.kind === 'carrier' || u.kind === 'ram' ? 16 : 12;
      if (moving) {
        const lx = tr[tr.length - 2], ly = tr[tr.length - 1];
        if (lx === undefined || Math.hypot(bx - lx, by - ly) > 3) tr.push(bx, by);
      } else if (tr.length) tr.splice(0, 2);
      while (tr.length > max * 2) tr.splice(0, 2);
      if (tr.length < 4) continue;
      const color = s.players[u.team].color;
      const n = tr.length / 2;
      for (let i = 1; i < n; i++) {
        const k = i / n;
        g.strokeStyle = rgba(color, 0.35 * k);
        g.lineWidth = r * 0.5 * k;
        g.beginPath(); g.moveTo(tr[(i - 1) * 2], tr[(i - 1) * 2 + 1]); g.lineTo(tr[i * 2], tr[i * 2 + 1]); g.stroke();
      }
    }
    g.globalCompositeOperation = 'source-over';
    g.lineCap = 'butt';
    for (const id of this.trails.keys()) if (!live.has(id)) this.trails.delete(id);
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
