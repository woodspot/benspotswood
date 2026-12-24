// The 3D world behind the toddler games. The games' own buttons stay where they are and stay the things you touch;
// this draws the picture, with each 3D thing standing exactly where its button is.
import * as THREE from 'three';
import { Puffs } from '../gfx/puffs';
import { Stage, type Quality } from '../gfx/stage';
import { setShells, skins, type Skins } from './fur';

const KEY = 'kids3d.look';
const V = new THREE.Vector3(), V2 = new THREE.Vector3();
export interface Spot3 { p: THREE.Vector3; s: number }
export interface WorldOpts { fov?: number; near?: number; far?: number; bloom?: [number, number, number]; host?: HTMLElement }

export class World {
  stage: Stage; skin: Skins; scene: THREE.Scene; cam: THREE.PerspectiveCamera; air: Puffs; shine: Puffs; t = 0;
  /** Called every frame, before drawing. */
  tick: ((dt: number) => void)[] = [];
  onSize: (() => void)[] = [];
  private last = 0; private box = new Map<Element, DOMRect>(); on = true;
  private constructor(public canvas: HTMLCanvasElement, o: WorldOpts) {
    this.stage = new Stage(canvas, o.fov ?? 32, o.near ?? 0.5, o.far ?? 400, o.bloom ?? [0.16, 0.6, 1.25]); this.scene = this.stage.scene; this.cam = this.stage.cam; this.skin = skins(this.stage);
    this.stage.lens.uniforms.uDark.value = 0.16; this.stage.lens.uniforms.uSat.value = 1.12; this.air = new Puffs(260, false, this.stage.noise); this.shine = new Puffs(260, true, this.stage.noise); this.scene.add(this.air.points, this.shine.points);
    let q: string | null = null; try { q = localStorage.getItem(KEY); } catch { /* private mode */ }
    const touch = matchMedia('(pointer: coarse)').matches; this.stage.setQuality(q === 'low' || q === 'medium' || q === 'high' ? q : touch ? 'medium' : 'high');
    this.stage.onQuality = (x: Quality) => { try { localStorage.setItem(KEY, x); } catch { /* private mode */ } setShells(this.scene, this.stage); };
    this.size(); addEventListener('resize', () => this.size());
  }
  /** Start the 3D picture, or give back null when this device can't (the game's flat look stays). */
  static make(o: WorldOpts = {}): World | null {
    if (new URLSearchParams(location.search).has('flat')) return null;
    const c = document.createElement('canvas'); c.className = 'world3d'; c.setAttribute('aria-hidden', 'true');
    try {
      const w = new World(c, o); (o.host ?? document.body).prepend(c);
      c.addEventListener('webglcontextlost', (e) => { e.preventDefault(); w.on = false; document.body.classList.remove('is3d'); }); c.addEventListener('webglcontextrestored', () => location.reload());
      if (import.meta.env.DEV) (window as unknown as { __w: World }).__w = w;
      return w;
    } catch { return null; }
  }
  /** Everything is in place: show it and keep drawing. */
  go(): void { document.body.classList.add('is3d'); setShells(this.scene, this.stage); requestAnimationFrame(this.loop); }
  private loop = (now: number): void => { if (this.on) requestAnimationFrame(this.loop); const dt = Math.min(0.1, (now - (this.last || now)) / 1000); this.last = now; if (!document.hidden) this.draw(dt); };
  draw(dt: number): void { this.t += dt; this.box.clear(); for (const f of this.tick) f(dt); this.air.step(dt, this.stage.px); this.shine.step(dt, this.stage.px); this.stage.draw(dt); }
  size(): void { this.stage.resize(this.canvas.clientWidth || innerWidth, this.canvas.clientHeight || innerHeight); for (const f of this.onSize) f(); }
  add<T extends THREE.Object3D>(o: T): T { this.scene.add(o); setShells(o, this.stage); return o; }
  /** Look from (0, h, 0) toward -z so the horizon sits `horizon` of the way down the screen. */
  view(h: number, horizon: number): void { const half = Math.tan(this.cam.fov * Math.PI / 360); this.cam.position.set(0, h, 0); this.cam.rotation.set(-Math.atan((1 - 2 * horizon) * half), 0, 0, 'YXZ'); this.cam.updateMatrixWorld(); }
  private ray(px: number, py: number): THREE.Vector3 { return V.set(px / this.stage.w * 2 - 1, 1 - py / this.stage.h * 2, 0.5).unproject(this.cam).sub(this.cam.position).normalize(); }
  /** How many pixels one unit covers at a place. */
  px(p: THREE.Vector3): number { return this.stage.h / (2 * Math.tan(this.cam.fov * Math.PI / 360) * Math.max(0.01, V2.copy(p).applyMatrix4(this.cam.matrixWorldInverse).z * -1)); }
  /** Where a screen point meets the ground (at height y), and how many units one pixel is there. */
  ground(px: number, py: number, y = 0): Spot3 { const d = this.ray(px, py), t = d.y < -0.004 ? (y - this.cam.position.y) / d.y : 300, p = d.clone().multiplyScalar(Math.min(t, 300)).add(this.cam.position); this.cam.updateMatrixWorld(); return { p, s: 1 / this.px(p) }; }
  /** Where a screen point is, `dist` in front of the camera. */
  front(px: number, py: number, dist: number): Spot3 { const f = this.cam.getWorldDirection(new THREE.Vector3()), d = this.ray(px, py), p = d.clone().multiplyScalar(dist / d.dot(f)).add(this.cam.position); return { p, s: 1 / this.px(p) }; }
  screen(p: THREE.Vector3): [number, number] { const q = V2.copy(p).project(this.cam); return [(q.x + 1) / 2 * this.stage.w, (1 - q.y) / 2 * this.stage.h]; }
  /** An element's place on screen, read once a frame. */
  rect(el: Element): DOMRect { let r = this.box.get(el); if (!r) { r = el.getBoundingClientRect(); const c = this.canvas.getBoundingClientRect(); if (c.left || c.top) r = new DOMRect(r.left - c.left, r.top - c.top, r.width, r.height); this.box.set(el, r); } return r; }
  /** Keep a 3D thing for every element that matches, made and removed as the page changes. */
  follow<T>(sel: string, key: (el: HTMLElement) => string, make: (el: HTMLElement) => T, update: (t: T, el: HTMLElement, r: DOMRect, dt: number) => void, gone: (t: T, el: HTMLElement) => void): Map<HTMLElement, { k: string; t: T }> {
    const have = new Map<HTMLElement, { k: string; t: T }>(), seen = new Set<HTMLElement>();
    this.tick.push((dt) => {
      seen.clear();
      for (const el of document.querySelectorAll<HTMLElement>(sel)) { const r = this.rect(el); if (!r.width) continue; seen.add(el); const k = key(el); let h = have.get(el); if (h && h.k !== k) { gone(h.t, el); h = undefined; } if (!h) have.set(el, h = { k, t: make(el) }); update(h.t, el, r, dt); }
      for (const [el, h] of have) if (!seen.has(el)) { gone(h.t, el); have.delete(el); }
    });
    return have;
  }
  /** Little bits flying out of a place. */
  sparkle(p: THREE.Vector3, size: number, colors: number[], n = 18, glow = true): void { const c = new THREE.Color(); for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, b = Math.random() * 2 - 0.6, v = size * (1.4 + Math.random() * 2); (glow ? this.shine : this.air).add({ x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * v, vy: b * v, vz: Math.sin(a) * v * 0.6, life: 0.5 + Math.random() * 0.5, size: size * (0.18 + Math.random() * 0.25), c: c.setHex(colors[i % colors.length]).clone(), alpha: 0.9, drag: 2.5, drop: size * 3 }); } }
}
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
/** Free everything under an object that isn't shared. */
export function drop(o: THREE.Object3D): void { o.removeFromParent(); o.traverse((x) => { const m = x as THREE.InstancedMesh; if (m.isInstancedMesh) m.dispose(); }); }
