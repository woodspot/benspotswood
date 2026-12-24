// Pictures drawn on a canvas and put on 3D things: letters on blocks, drawings on cards.
import * as THREE from 'three';
import { artUrl } from '../kids/art';
import type { World } from './world';

export function painted(w: World, size: number, draw: (g: CanvasRenderingContext2D, s: number, done: () => void) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = size; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, w.stage.renderer.capabilities.getMaxAnisotropy()); draw(c.getContext('2d')!, size, () => (t.needsUpdate = true)); return t;
}
const kept = new Map<string, THREE.CanvasTexture>();
/** The game's own drawing of something, on a clear background. */
export function drawn(w: World, e: string): THREE.CanvasTexture {
  let t = kept.get(e); if (t) return t;
  t = painted(w, 256, (g, s, done) => { const url = artUrl(e); if (!url) { g.font = `${s * 0.76}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(e, s / 2, s * 0.54); return; } const i = new Image(); i.onload = () => { const q = Math.min(s / (i.naturalWidth || s), s / (i.naturalHeight || s)), W = (i.naturalWidth || s) * q, H = (i.naturalHeight || s) * q; g.drawImage(i, (s - W) / 2, (s - H) / 2, W, H); done(); }; i.src = url; });
  kept.set(e, t); return t;
}
