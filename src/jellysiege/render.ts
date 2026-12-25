// Drawing Jelly Siege in 3D. The rules stay flat: a map pixel is a twentieth of a unit, and everything stands on the ground.
import * as THREE from 'three';
import { Beams } from '../gfx/beams';
import { Flock } from '../gfx/flock';
import { Maker } from '../gfx/maker';
import { portraits } from '../gfx/portrait';
import { Puffs } from '../gfx/puffs';
import { Stage, type Quality } from '../gfx/stage';
import { H, JELLY, TOWER, W, type JellyId, type MapDef, type Pt, type TowerId } from './data';
import { COMBOS, OWL_WATCH, SPELLS } from './extras';
import { KINDS, LOW, Land, Mats, U, X, Z } from './land';
import { jellyBody, jellyTrim, plinth, TALL, THINGS, tower } from './models';
import { perkOffer, type Coin, type GameEvent, type State, type Tower } from './sim';

export type { Quality };
export interface Ghost { kind: TowerId; x: number; y: number; ok: boolean }
export interface Aim { x: number; y: number; r: number; icon: string }
export const JAM_ICON = '🍓';
const EMOJI = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif', FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif', FOV = 26, TAN = Math.tan(FOV * Math.PI / 360);
interface Fx { kind: 'ring' | 'glow' | 'zap' | 'snipe' | 'text' | 'spoon' | 'frost'; x: number; y: number; r: number; life: number; max: number; pts?: number[][]; x1?: number; y1?: number; text?: string; c: THREE.Color; css?: string; h?: number }
interface Drop { x: number; y: number; z: number; vx: number; vy: number; vz: number; r: number; life: number; c: THREE.Color }
interface Stand { yaw: number; kick: number; born: number; cd: number; was: number }
interface Rect { x: number; y: number; w: number; h: number }

const cols = new Map<string, THREE.Color>(), C = (h: string): THREE.Color => { let c = cols.get(h); if (!c) cols.set(h, c = new THREE.Color(h)); return c; };
const lin = (h: number, f = 1) => new THREE.Color(h).multiplyScalar(f), rnd = (a = 1, b = 0) => b + Math.random() * (a - b), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), V = new THREE.Vector3(), S3 = new THREE.Vector3();
const WHITE = lin(0xffffff), DARK = lin(0), FIRE = lin(0xff8a2a), SMOKE = lin(0x5a5258), PALE = lin(0xdaf0ff), GOLD = lin(0xffc63a), BLUE = lin(0x2f9dff), AMBER = lin(0xff9a1e), PINK = lin(0xff5fb8), VOLT = lin(0x9a7dff), RED = lin(0xff3a2a), TOFFEE = lin(0xa8683a);
/** The color of the jelly inside, seen through the outside. */
const CORE: Record<JellyId, string> = { lime: '#c8f58a', orange: '#8fd94f', aqua: '#ff9b3d', violet: '#3cc8e8', rose: '#9d6bff', twin: '#ff5fa8', iron: '#ff5fa8', mirror: '#9d6bff', ghost: '#ff8fc8', sticky: '#e8a04a', boss: '#7a8494', king: '#d05ae8' };
const SKIN: Record<JellyId, string> = { lime: '#6fd02e', orange: '#ff8418', aqua: '#18b4e4', violet: '#8248ff', rose: '#ff3d92', twin: '#ff5fa8', iron: '#5b4a8a', mirror: '#c9e6f2', ghost: '#d8d0ff', sticky: '#9a5418', boss: '#b030cc', king: '#e02a22' };
/** Towers that turn to face what they shoot. The rest always look at you. */
const TURNS = new Set<TowerId>(['frog', 'roo', 'crab', 'dragon', 'orb', 'owl']), POSE: Partial<Record<TowerId, number>> = { snail: 0.75, turtle: -0.3, piggy: 0.45, cactus: 0, bee: 0 };
/** Everyone leans back a little, so you can see their faces from above. */
const LEAN = 0.2;
const JOB = { attack: lin(0xd9b98a), support: lin(0x8fcf7a), money: lin(0xffd05a) };
const place = (x: number, y: number, z: number, yaw = 0, s = 1, sy = s, rx = 0, rz = 0) => M.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, yaw, rz)), S3.set(s, sy, s));

/** How far the camera looks down, and how close it can come. */
const PITCH = 0.86, MAX_ZOOM = 4;

export class View {
  stage: Stage; mats: Mats; land!: Land; private body = {} as Record<JellyId, Flock>; private trim = {} as Record<JellyId, Flock>; private critter = {} as Record<TowerId, Flock>; private bases: Flock[]; private things = {} as Record<string, Flock>; private marks: Flock; private glowMarks: Flock; private bubbles: Flock;
  private beams: Beams; private smoke: Puffs; private glow: Puffs; private fx: Fx[] = []; private drops: Drop[] = []; private stands = new Map<number, Stand>(); private hud: CanvasRenderingContext2D; private dpr = 1; private full: Rect = { x: 0, y: 0, w: 1, h: 1 }; private safe: Rect = { x: 0, y: 0, w: 1, h: 1 }; private shake = 0; private mood = ''; private lampKey = '?'; private s: State | null = null; private t = 0; private pics = new Map<string, string>(); private emojis = new Map<string, HTMLCanvasElement>(); private home = new THREE.Vector3(); private airT = 0; private thumbs = new Map<string, HTMLCanvasElement>(); private lite = false;
  constructor(readonly canvas: HTMLCanvasElement, readonly over: HTMLCanvasElement, quality: Quality) {
    const S = this.stage = new Stage(canvas, FOV, 4, 260, [0.3, 0.5, 1.6]); this.mats = new Mats(S); this.hud = over.getContext('2d')!; S.quality = quality;
    const sh = S.sun.shadow, c = sh.camera; c.left = -34; c.right = 34; c.top = 27; c.bottom = -27; c.near = 5; c.far = 130; sh.normalBias = 0.045; sh.bias = -0.0006; sh.radius = 2.2; S.lens.uniforms.uDark.value = 0.34;
    const scene = S.scene, kit = this.mats.kit; for (const k of Object.keys(JELLY) as JellyId[]) { this.body[k] = new Flock(jellyBody(k).geo(), k === 'ghost' ? this.mats.ghost : this.mats.jelly, scene, k !== 'ghost', 24); this.trim[k] = new Flock(jellyTrim(k).geo(), this.mats.trim, scene, k === 'iron' || k === 'king' || k === 'boss' || k === 'mirror', 24); if (k === 'ghost') this.body[k].mesh.renderOrder = 4; }
    for (const id of Object.keys(TOWER) as TowerId[]) this.critter[id] = new Flock(tower(id).geo(), kit, scene, true, 8); this.bases = [0, 1, 2].map((i) => new Flock(plinth(i), kit, scene, true, 12));
    for (const id in THINGS) if (id !== 'bubble') { const m = new Maker(); THINGS[id](m); this.things[id] = new Flock(m.geo(), kit, scene, true, 32); } const ball = new Maker(); THINGS.bubble(ball); this.bubbles = new Flock(ball.geo(), this.mats.bubble, scene, false, 8); this.bubbles.mesh.renderOrder = 5;
    const disc = new THREE.CircleGeometry(1.02, 40); disc.rotateX(-Math.PI / 2); this.marks = new Flock(disc, this.mats.marks, scene, false, 128); this.glowMarks = new Flock(disc, this.mats.marks, scene, false, 64); this.marks.mesh.renderOrder = 2; this.glowMarks.mesh.renderOrder = 3; this.marks.mesh.receiveShadow = this.glowMarks.mesh.receiveShadow = false;
    this.beams = new Beams(3000, S.cam); this.smoke = new Puffs(1100, false, S.noise); this.glow = new Puffs(1500, true, S.noise); scene.add(this.beams.mesh, this.smoke.points, this.glow.points);
  }

  // ── The camera ───────────────────────────────────────────────

  /** `full` is where the picture goes on the page; `safe` is the part of it the map has to fit inside. */
  resize(full: Rect, safe: Rect): void {
    this.full = full; this.safe = safe; this.canvas.style.cssText = this.over.style.cssText = `left:${full.x}px;top:${full.y}px;width:${full.w}px;height:${full.h}px`; this.dpr = Math.min(2, devicePixelRatio || 1); this.over.width = Math.round(full.w * this.dpr); this.over.height = Math.round(full.h * this.dpr); this.stage.resize(full.w, full.h); this.aim();
  }
  setQuality(q: Quality): void { this.stage.setQuality(q); this.aim(); }
  relens(): void { this.aim(); }
  private lens(safe = this.safe): void { const f = this.full, c = this.stage.cam; c.setViewOffset(safe.w, safe.h, f.x - safe.x, f.y - safe.y, f.w, f.h); }
  /** Find the closest spot from which the whole map fits. */
  private aim(safe = this.safe, side = 26, top = 34): void {
    const asp = safe.w / safe.h, pitch = PITCH, hx = W * U / 2 + side * U, up = new THREE.Vector3(0, Math.sin(pitch), Math.cos(pitch)); this.lens(safe);
    const pts = [[-hx, -H * U / 2 - top * U, 0.9], [hx, -H * U / 2 - top * U, 0.9], [-hx, H * U / 2 + 14 * U, 0], [hx, H * U / 2 + 14 * U, 0]]; let lo = 10, hi = 160, tz = 0;
    const span = (d: number) => { let x = 0, a = 9, b = -9; for (const [px, pz, py] of pts) { const ry = py, rz = pz - tz, depth = d - (ry * up.y + rz * up.z), v = (ry * up.z - rz * up.y) / depth / TAN; x = Math.max(x, Math.abs(px) / depth / TAN / asp); a = Math.min(a, v); b = Math.max(b, v); } return { x, a, b }; };
    for (let i = 0; i < 26; i++) { const d = (lo + hi) / 2; for (let j = 0; j < 4; j++) { const q = span(d); tz -= (q.a + q.b) / 2 * TAN * d / up.y; } const q = span(d); if (q.x > 1 || q.b > 1) lo = d; else hi = d; }
    this.far = hi; this.midZ = tz; this.stand(safe === this.safe);
  }
  private far = 60; private midZ = 0; private zoom = 1; private panX = 0; private panZ = 0;
  /** Put the camera where the zoom and the dragging have it. A picture for the menu always shows the whole map. */
  private stand(moved = true): void {
    const c = this.stage.cam, k = moved ? this.zoom : 1, room = 1 - 1 / k, mx = (W * U / 2 + 1) * room, mz = (H * U / 2 + 1) * room;
    if (moved) { this.panX = Math.max(-mx, Math.min(mx, this.panX)); this.panZ = Math.max(-mz, Math.min(mz, this.panZ)); }
    this.home.set(moved ? this.panX : 0, 0, (moved ? this.panZ : 0) + this.midZ / k); c.position.set(0, Math.sin(PITCH), Math.cos(PITCH)).multiplyScalar(this.far / k).add(this.home); c.lookAt(this.home); c.updateMatrixWorld(); this.haze();
  }
  get zoomed(): boolean { return this.zoom > 1.02; }
  /** Keep the bit of map that was under one spot on the page under another, while zooming. */
  grip(fromX: number, fromY: number, toX: number, toY: number, by = 1): void {
    const a = this.toWorld(fromX, fromY); this.zoom = Math.max(1, Math.min(MAX_ZOOM, this.zoom * by)); this.stand(); const b = this.toWorld(toX, toY); this.panX += (a.x - b.x) * U; this.panZ += (a.y - b.y) * U; this.stand();
  }
  /** Back to the whole map. */
  wholeMap(): void { this.zoom = 1; this.panX = this.panZ = 0; this.stand(); }
  /** Mist starts behind the map, however far away the camera has to stand. */
  private haze(near = this.far + 14, deep = this.far + 130): void { const f = this.stage.scene.fog as THREE.Fog | null; if (f) { f.near = near; f.far = deep; } }
  private get px(): number { return this.stage.renderer.domElement.height * (this.safe.h / this.full.h) / (2 * TAN); }
  /** From the page to the map. */
  toWorld(cx: number, cy: number, h = 0): { x: number; y: number } { const c = this.stage.cam; V.set((cx - this.full.x) / this.full.w * 2 - 1, 1 - (cy - this.full.y) / this.full.h * 2, 0.5).unproject(c).sub(c.position); const t = (h - c.position.y) / V.y; return { x: (c.position.x + V.x * t) / U + W / 2, y: (c.position.z + V.z * t) / U + H / 2 }; }
  /** From the map to the picture, in page pixels from its corner. */
  private at(x: number, y: number, h = 0): [number, number] { V.set(X(x), h, Z(y)).project(this.stage.cam); return [(V.x + 1) / 2 * this.full.w, (1 - V.y) / 2 * this.full.h]; }
  /** The tower under a tap, anywhere from its feet to its head. */
  pick(cx: number, cy: number, towers: Tower[]): Tower | null {
    let best: Tower | null = null, bd = 1; const px = cx - this.full.x, py = cy - this.full.y; for (const t of towers) { const [x0, y0] = this.at(t.x, t.y, 0), [, y1] = this.at(t.x, t.y, TALL[t.kind]), [x2] = this.at(t.x + TOWER[t.kind].r + 7, t.y), r = Math.max(14, x2 - x0), yy = Math.max(y1 + r * 0.6, Math.min(y0, py)), d = Math.hypot(px - x0, py - yy) / r; if (d < bd) { bd = d; best = t; } } return best;
  }
  /** The bag or jar under a tap. */
  pickCoin(cx: number, cy: number, coins: Coin[], reach = 26): Coin | null { let best: Coin | null = null, bd = reach; for (const c of coins) { const [x, y] = this.at(c.x, c.y, 0.5), d = Math.hypot(cx - this.full.x - x, cy - this.full.y - y); if (d < bd) { bd = d; best = c; } } return best; }

  // ── Pictures for the buttons ─────────────────────────────────

  /** Take every tower and jelly picture in one go. */
  private snaps(): void {
    if (this.pics.size) return; const ids = Object.keys(TOWER) as TowerId[], js = Object.keys(JELLY) as JellyId[];
    const list = portraits([...ids.map((id) => ({ geo: tower(id).geo(), glow: 0.7, from: (id === 'snail' ? [0.95, 0.45, 0.75] : id === 'piggy' ? [0.7, 0.4, 1] : [0.3, 0.36, 1]) as [number, number, number], fill: 1.12 })), ...js.map((k) => { const m = new Maker(); jellyBody(k, m, new THREE.Color(SKIN[k]).lerp(WHITE, 0.12).getHex()); jellyTrim(k, m); return { geo: m.geo(), glow: 0.5, from: [0.16, 0.3, 1] as [number, number, number], fill: 1.12 }; })], 128);
    ids.forEach((id, i) => this.pics.set(id, list[i])); js.forEach((k, i) => this.pics.set('j' + k, list[ids.length + i]));
  }
  towerPicture(id: TowerId): string { this.snaps(); return this.pics.get(id)!; }
  jellyPicture(id: JellyId): string { this.snaps(); return this.pics.get('j' + id)!; }

  // ── Lands ────────────────────────────────────────────────────

  private setLand(map: MapDef, weather: string): void {
    const key = map.id + map.theme + JSON.stringify(map.paths); if (this.mood.startsWith(key + '|')) { if (this.mood !== key + '|' + weather) { this.mood = key + '|' + weather; this.land.use(this.stage, weather); } return; }
    this.land?.dispose(); this.land = new Land(this.mats, map, this.stage.quality === 'low' ? 0.5 : 1); this.stage.scene.add(this.land.group); this.land.use(this.stage, weather); this.mood = key + '|' + weather; this.lampKey = '?';
  }
  /** A small picture of a map, for the menu. Draws over the main picture, so draw that again afterward. */
  thumb(map: MapDef, w = 400, h = 240): HTMLCanvasElement {
    const key = map.theme + JSON.stringify(map.paths); let c = this.thumbs.get(key); if (c) return c; c = document.createElement('canvas'); c.width = w; c.height = h;
    const hidden = this.stage.scene.children.filter((o) => o.visible && (o as THREE.Mesh).isObject3D && !(o as THREE.Light).isLight && o !== this.stage.sun.target), land = new Land(this.mats, map, 0.7); for (const o of hidden) o.visible = false; this.stage.scene.add(land.group); land.use(this.stage, 'clear');
    const f = this.full, k = Math.min(f.w / w, f.h / h), box = { x: f.x + (f.w - w * k) / 2, y: f.y + (f.h - h * k) / 2, w: w * k, h: h * k }, dark = this.stage.lens.uniforms.uDark.value; this.stage.lens.uniforms.uDark.value = 0; this.aim(box, -6, 0); this.stage.draw(0); this.stage.lens.uniforms.uDark.value = dark; const g = c.getContext('2d')!, r = this.canvas.width / f.w; g.imageSmoothingQuality = 'high'; g.drawImage(this.canvas, (box.x - f.x) * r, (box.y - f.y) * r, box.w * r, box.h * r, 0, 0, w, h);
    land.dispose(); for (const o of hidden) o.visible = true; this.land?.use(this.stage, this.mood.split('|').pop()!); this.aim(); this.thumbs.set(key, c); return c;
  }

  // ── Effects ──────────────────────────────────────────────────

  clearFx(): void { this.fx = []; this.drops = []; this.smoke.clear(); this.glow.clear(); this.stands.clear(); this.shake = 0; }
  floatText(x: number, y: number, text: string, css = '#ffe066', life = 1.2, h = 1): void { this.fx.push({ kind: 'text', x, y, r: 0, life, max: life, text, css, c: WHITE, h }); }
  private ring(x: number, y: number, r: number, life: number, c: THREE.Color, h = 0.05): void { if (this.fx.length < 260) this.fx.push({ kind: 'ring', x, y, r, life, max: life, c, h }); }
  private flash(x: number, y: number, r: number, life: number, c: THREE.Color): void { if (this.fx.length < 260) this.fx.push({ kind: 'glow', x, y, r, life, max: life, c }); }
  private splat(x: number, y: number, z: number, n: number, sp: number, r: number, c: THREE.Color): void { for (let i = 0; i < n && this.drops.length < 420; i++) { const a = rnd(6.283), v = sp * rnd(1, 0.35); this.drops.push({ x, y, z, vx: Math.sin(a) * v, vy: rnd(1.5, 0.6) * sp * 1.1, vz: Math.cos(a) * v, r: r * rnd(1.2, 0.5), life: rnd(0.9, 0.55), c }); } }
  take(ev: GameEvent): void {
    const G = this.glow, K = this.smoke;
    switch (ev.e) {
      case 'pop': {
        const x = X(ev.x), z = Z(ev.y), c = C(ev.color), n = this.lite ? 0.5 : 1; this.splat(x, 0.45, z, ev.big ? 46 : Math.ceil(7 * n), ev.big ? 7.5 : 3.4, ev.big ? 0.2 : 0.105, c); this.ring(ev.x, ev.y, ev.big ? 90 : 20, ev.big ? 0.6 : 0.24, c, 0.12);
        if (ev.big) { this.shake = Math.max(this.shake, 0.5); this.flash(ev.x, ev.y, 130, 0.5, c); for (let i = 0; i < 26; i++) { const a = rnd(6.28), v = rnd(6, 1); K.add({ x, y: 1, z, vx: Math.sin(a) * v, vy: rnd(4), vz: Math.cos(a) * v, life: rnd(1.1, 0.5), size: rnd(2.2, 1), grow: 1, c, alpha: 0.55, drag: 3 }); G.add({ x, y: 1.2, z, vx: Math.sin(a) * v * 1.6, vy: rnd(8, 2), vz: Math.cos(a) * v * 1.6, life: rnd(1, 0.4), size: 0.4, c, drag: 1.5, drop: 9 }); } }
        else if (this.fx.length < 160) G.add({ x, y: 0.5, z, life: 0.16, size: 1.5, c, alpha: 0.5 });
        break; }
      case 'boom': {
        const x = X(ev.x), z = Z(ev.y), r = ev.r * U, n = Math.min(20, 6 + r * 3) * (this.lite || this.fx.length > 90 ? 0.4 : 1); this.ring(ev.x, ev.y, ev.r * 1.12, 0.36, FIRE); this.flash(ev.x, ev.y, ev.r * 1.5, 0.28, FIRE); if (r > 3.5) this.shake = Math.max(this.shake, 0.22);
        for (let i = 0; i < n; i++) { const a = rnd(6.28), q = Math.sqrt(rnd()) * r * 0.6, v = rnd(2.5, 0.5); K.add({ x: x + Math.sin(a) * q, y: 0.4, z: z + Math.cos(a) * q, vx: Math.sin(a) * v, vy: rnd(3, 0.8), vz: Math.cos(a) * v, life: rnd(0.75, 0.4), size: r * rnd(0.75, 0.4), grow: 0.8, c: SMOKE, alpha: 0.8, heat: 1, drag: 3, spin: rnd(1.5, -1.5) }); }
        for (let i = 0; i < n * 0.6; i++) { const a = rnd(6.28), v = rnd(9, 3); G.add({ x, y: 0.5, z, vx: Math.sin(a) * v, vy: rnd(8, 2), vz: Math.cos(a) * v, life: rnd(0.6, 0.25), size: 0.26, c: FIRE, drag: 1, drop: 14 }); }
        break; }
      case 'frost': { this.fx.push({ kind: 'frost', x: ev.x, y: ev.y, r: ev.r, life: 0.55, max: 0.55, c: PALE }); const x = X(ev.x), z = Z(ev.y), r = ev.r * U; for (let i = 0; i < (this.lite ? 7 : 16); i++) { const a = rnd(6.28); K.add({ x: x + Math.sin(a) * 0.7, y: 0.35, z: z + Math.cos(a) * 0.7, vx: Math.sin(a) * r * 1.9, vy: rnd(0.5), vz: Math.cos(a) * r * 1.9, life: 0.62, size: rnd(1.5, 0.8), grow: 0.8, c: PALE, alpha: 0.34, drag: 1.6 }); G.add({ x, y: rnd(1.4, 0.4), z, vx: Math.sin(a * 3) * r * 2, vy: rnd(1), vz: Math.cos(a * 3) * r * 2, life: rnd(0.8, 0.4), size: 0.2, c: PALE, drag: 2, drop: 1 }); } break; }
      case 'flame': {
        const blue = (this.s?.towers.find((t) => t.x === ev.x && t.y === ev.y)?.lv[0] ?? 0) >= 3, c = blue ? lin(0x3f8fff) : FIRE, r = ev.r * U, x = X(ev.x) + Math.cos(ev.a) * 0.7, z = Z(ev.y) + Math.sin(ev.a) * 0.7; this.flash(ev.x + Math.cos(ev.a) * ev.r * 0.5, ev.y + Math.sin(ev.a) * ev.r * 0.5, ev.r * 0.8, 0.2, c);
        for (let i = 0; i < (this.lite ? 7 : 15); i++) { const a = ev.a + rnd(ev.cone, -ev.cone) * 0.9, v = r / 0.34 * rnd(1.05, 0.5), L = rnd(0.4, 0.24); if (blue || i % 3 === 0) G.add({ x, y: 1.15, z, vx: Math.cos(a) * v, vy: rnd(-0.8, -2.4), vz: Math.sin(a) * v, life: L, size: rnd(1.5, 0.7), grow: 1, c, alpha: blue ? 0.6 : 0.4, drag: 0.8 }); if (!blue) K.add({ x, y: 1.15, z, vx: Math.cos(a) * v, vy: rnd(-0.8, -2.2), vz: Math.sin(a) * v, life: L * 1.15, size: rnd(0.95, 0.5), grow: 1.7, c: SMOKE, alpha: 0.75, heat: 1.15, drag: 0.8, spin: rnd(3, -3) }); }
        break; }
      case 'zap': { this.fx.push({ kind: 'zap', x: 0, y: 0, r: 0, life: 0.2, max: 0.2, pts: jag(ev.pts), c: VOLT }); for (const [i, p] of ev.pts.entries()) if (i) { this.flash(p[0], p[1], 34, 0.18, VOLT); if (i < 8) for (let j = 0; j < 3; j++) G.add({ x: X(p[0]), y: 0.6, z: Z(p[1]), vx: rnd(4, -4), vy: rnd(5, 1), vz: rnd(4, -4), life: 0.3, size: 0.2, c: PALE, drop: 12 }); } break; }
      case 'snipe': this.fx.push({ kind: 'snipe', x: ev.x0, y: ev.y0, x1: ev.x1, y1: ev.y1, r: 0, life: 0.18, max: 0.18, c: GOLD }); G.add({ x: X(ev.x1), y: 0.6, z: Z(ev.y1), life: 0.14, size: 1.8, c: GOLD }); break;
      case 'coin': this.floatText(ev.x, ev.y, ev.jam ? `+${ev.value} ${JAM_ICON}` : `+${ev.value}`, ev.jam ? '#ff9fc2' : '#ffe066', 0.9); for (let i = 0; i < 9; i++) G.add({ x: X(ev.x), y: 0.5, z: Z(ev.y), vx: rnd(3, -3), vy: rnd(6, 2), vz: rnd(3, -3), life: rnd(0.6, 0.3), size: 0.24, c: ev.jam ? PINK : GOLD, drop: 10 }); break;
      case 'clang': if (this.fx.length < 120) for (let i = 0; i < 4; i++) G.add({ x: X(ev.x), y: 0.95, z: Z(ev.y), vx: rnd(5, -5), vy: rnd(5, 1), vz: rnd(5, -5), life: 0.22, size: 0.22, c: GOLD, drop: 14 }); break;
      case 'reflect': this.ring(ev.x, ev.y, 34, 0.3, PALE, 0.5); for (let i = 0; i < 8; i++) G.add({ x: X(ev.x), y: 0.8, z: Z(ev.y), vx: rnd(5, -5), vy: rnd(5, 1), vz: rnd(5, -5), life: 0.4, size: 0.26, c: PALE, drop: 8 }); break;
      case 'gum': this.floatText(ev.x, ev.y, 'Gummed!', '#f0c088', 0.9, 2); this.splat(X(ev.x), 1.2, Z(ev.y), 12, 2.6, 0.15, TOFFEE); break;
      case 'merge': this.ring(ev.x, ev.y, 36, 0.35, C(SKIN[ev.kind])); if (this.fx.filter((f) => f.text === 'Squish!').length < 3) this.floatText(ev.x, ev.y, 'Squish!', '#ffd6ec', 0.8); break;
      case 'dive': this.ring(ev.x, ev.y, 70, 0.6, C(SKIN.boss)); this.splat(X(ev.x), 0.2, Z(ev.y), 26, 5, 0.17, C(SKIN.boss)); this.floatText(ev.x, ev.y, 'Dive!', '#f0b8ff', 1, 2.6); break;
      case 'guards': this.ring(ev.x, ev.y, 110, 0.7, RED); this.floatText(ev.x, ev.y, 'Guards!', '#ffb0a8', 1.2, 4); break;
      case 'kingFreeze': this.ring(ev.x, ev.y, 80, 0.8, PALE); this.floatText(ev.x, ev.y, 'Frozen by the King!', '#cfefff', 2, 2); for (let i = 0; i < 20; i++) K.add({ x: X(ev.x), y: 0.7, z: Z(ev.y), vx: rnd(3, -3), vy: rnd(2), vz: rnd(3, -3), life: 0.9, size: 1.4, c: PALE, alpha: 0.4, drag: 2 }); break;
      case 'combo': { const c = COMBOS.find((x) => x.id === ev.id)!; this.floatText(ev.x, ev.y, `${c.icon} ${c.name}!`, '#ffe066', 1.8, 2); this.ring(ev.x, ev.y, 70, 0.7, GOLD); break; }
      case 'star': this.floatText(ev.tower.x, ev.tower.y, '⭐ Star!', '#ffe066', 1.4, 2.4); for (let i = 0; i < 22; i++) { const a = i / 22 * 6.283; G.add({ x: X(ev.tower.x), y: 1.4, z: Z(ev.tower.y), vx: Math.sin(a) * 3.4, vy: rnd(5, 2), vz: Math.cos(a) * 3.4, life: rnd(0.9, 0.5), size: 0.34, c: GOLD, drop: 6 }); } break;
      case 'spell': if (ev.spell === 'spoon') { this.fx.push({ kind: 'spoon', x: ev.x, y: ev.y, r: 90, life: 0.75, max: 0.75, c: PALE }); this.shake = 0.45; } else if (ev.spell === 'toffee') { this.ring(ev.x, ev.y, 80, 0.5, TOFFEE); this.splat(X(ev.x), 0.4, Z(ev.y), 34, 4.6, 0.2, TOFFEE); } else { this.floatText(W / 2, H / 2, `${SPELLS.rush.icon} Sugar Rush!`, '#ffb0dc', 1.4); for (const t of this.s?.towers ?? []) this.ring(t.x, t.y, 46, 0.6, PINK); } break;
      default:
    }
  }

  // ── Every frame ──────────────────────────────────────────────

  /** `dt` is game time (0 when paused); `real` is time on the clock. */
  draw(s: State, dt: number, real: number, sel: Tower | null, ghost: Ghost | null, aim: Aim | null = null, menu = 0): void {
    this.s = s; this.t += dt; this.lite = this.stage.quality === 'low' || s.jellies.length > 160; this.setLand(s.map, s.weather); this.land.clear(s.towers); if (s.weather === 'night') { const k = s.towers.map((t) => t.id).join(); if (k !== this.lampKey) { this.lampKey = k; this.mats.lamps(s.towers.map((t) => [t.x, t.y, t.kind === 'owl' ? OWL_WATCH * 1.1 : 95])); } }
    for (const k in this.body) { this.body[k as JellyId].begin(); this.trim[k as JellyId].begin(); } for (const k in this.critter) this.critter[k as TowerId].begin(); for (const f of this.bases) f.begin(); for (const k in this.things) this.things[k].begin(); this.marks.begin(); this.glowMarks.begin(); this.bubbles.begin(); this.beams.begin();
    const mark = (k: number, x: number, y: number, r: number, c: THREE.Color, a: number, h = 0.045, n = 0, glow = false) => (glow ? this.glowMarks : this.marks).put(place(X(x), h, Z(y), 0, r * U, 1), c, WHITE, k, a, r * U, n), T = this.things, time = this.stage.time;
    // Puddles and goo
    for (const p of s.puddles) mark(5, p.x, p.y, p.r, TOFFEE, 0.92 * Math.min(1, (p.until - s.t) / 1.5), 0.05, p.x);
    for (const o of s.goo) mark(6, o.x, o.y, 17, C(o.color), 0.62 * Math.min(1, (o.until - s.t) / 0.8), LOW + 0.04, o.x + o.y);
    this.reach(s, sel, ghost, mark); for (const t of s.towers) this.tower(s, t, dt, t === sel, mark); if (this.stands.size > s.towers.length + 4) { const on = new Set(s.towers.map((t) => t.id)); for (const id of this.stands.keys()) if (!on.has(id)) this.stands.delete(id); }
    if (ghost) { const f = ghost.ok ? -1 : -2, x = X(ghost.x), z = Z(ghost.y), bob = Math.sin(time * 4) * 0.05 + 0.12; this.bases[0].put(place(x, bob, z), JOB[TOWER[ghost.kind].role], WHITE, 0, 0, 0, f); this.critter[ghost.kind].put(place(x, bob + 0.17, z, POSE[ghost.kind] ?? 0, 1.26), WHITE, WHITE, 0, 0, 0, f); }
    this.jellies(s, dt, mark); this.links(s);
    // Coin bags and jam, bobbing
    for (const c of s.coins) { const x = X(c.x), z = Z(c.y), y = 0.12 + Math.abs(Math.sin(this.t * 3.4 + c.id)) * 0.3, fade = c.age > 5.5 && Math.sin(this.t * 20) < 0; mark(4, c.x, c.y, 13, DARK, 0.4, 0.03); mark(2, c.x, c.y, 30, c.jam ? PINK : GOLD, 0.3 + 0.1 * Math.sin(this.t * 5), 0.04, 0, true); if (!fade) T[c.jam ? 'jam' : 'bag'].put(place(x, y, z, Math.sin(this.t * 1.6 + c.id) * 0.5, 1.15), WHITE); }
    for (const p of s.piles) { const ty = p.from.eff.type; if (p.from.eff.hitSlow) mark(6, p.x, p.y, 17, lin(0x6fd04a), 0.55, LOW + 0.05, p.x); T.thorn.put(place(X(p.x), LOW + 0.02, Z(p.y), p.x, 1.05), ty === 'sharp' ? lin(0x8fae4a) : ty === 'blast' ? lin(0xe8552e) : lin(0xaeb8c8)); }
    for (const b of s.shells) { const f = Math.min(1, b.t / b.T), x = b.x0 + (b.tx - b.x0) * f, y = b.y0 + (b.ty - b.y0) * f, h = 1.2 * (1 - f) + 0.3 * f + Math.sin(f * Math.PI) * 3.6; mark(4, x, y, 9 + h * 2, DARK, 0.42, 0.04); mark(1, b.tx, b.ty, 24, RED, 0.35 * f, 0.06, 0, true); T.bomb.put(place(X(x), h, Z(y), 0, 1, 1, f * 9, f * 4), WHITE); if (dt > 0 && Math.random() < 0.7) this.glow.add({ x: X(x), y: h + 0.4, z: Z(y), vx: rnd(1, -1), vy: rnd(1.5), vz: rnd(1, -1), life: 0.3, size: 0.32, c: FIRE }); }
    for (const q of s.shots) { const x = X(q.x), z = Z(q.y), yaw = Math.atan2(q.vx, q.vy), heavy = q.type === 'heavy'; if (q.kind === 'bee') { T.bee.put(place(x, 0.95 + Math.sin(this.t * 9 + x) * 0.12, z, yaw, 1.15), WHITE, WHITE, x); continue; } if (q.kind === 'rang') { T.rang.put(M.compose(V.set(x, 0.75, z), Q.setFromEuler(E.set(-Math.PI / 2, 0, this.t * 20)), S3.setScalar(1.15)), heavy ? lin(0xc4d2e4) : lin(0xe09a4a)); continue; } const c = q.type === 'fire' ? lin(0xff6a1e) : heavy ? lin(0xaebccf) : q.kind === 'dart' ? lin(0x7fe03a) : lin(0xe8ffb0); T[q.kind].put(place(x, 0.68, z, yaw, q.kind === 'dart' ? 1 : 0.95), c); const l = Math.hypot(q.vx, q.vy) || 1, d = q.kind === 'dart' ? 1.3 : 0.9; this.beams.add(x - q.vx / l * d, 0.68, z - q.vy / l * d, x, 0.68, z, 0, 0.1, c, 0, -0.55); if (q.type === 'fire' && dt > 0 && Math.random() < 0.25) this.glow.add({ x, y: 0.68, z, life: 0.2, size: 0.5, c: FIRE }); }
    if (aim) { mark(0, aim.x, aim.y, aim.r, PINK, 1, 0.07); mark(7, aim.x, aim.y, aim.r, PINK, 0.35, 0.06, 0, true); }
    this.effects(dt); this.weather(s, dt, real);
    for (const k in this.body) { this.body[k as JellyId].end(); this.trim[k as JellyId].end(); } for (const k in this.critter) this.critter[k as TowerId].end(); for (const f of this.bases) f.end(); for (const k in this.things) this.things[k].end(); this.marks.end(); this.glowMarks.end(); this.bubbles.end(); this.beams.end(); this.smoke.step(dt, this.px); this.glow.step(dt, this.px);
    this.show(real, menu); if (menu) this.hud.clearRect(0, 0, this.over.width, this.over.height); else this.labels(s, dt, aim);
  }
  private show(real: number, menu = 0): void {
    const S = this.stage, c = S.cam, keep = c.position.clone(); if (menu) this.haze(42, 120); else this.haze(); if (menu) { const a = Math.sin(menu * 0.09) * 0.5; c.position.set(Math.sin(a) * 27, 15.5 + Math.sin(menu * 0.13) * 1.6, 27 * Math.cos(a)); c.lookAt(Math.sin(menu * 0.07) * 4, 0, -3); }
    else if (this.shake > 0.01) { this.shake *= Math.exp(-real * 7); c.position.x += Math.sin(S.time * 61) * this.shake * 0.35; c.position.y += Math.cos(S.time * 53) * this.shake * 0.35; }
    S.lens.uniforms.uBlur.value = S.quality === 'high' ? menu ? 0.9 : 0.35 : 0; S.lens.uniforms.uBand.value = menu ? 0.2 : 0.4; this.land.thin(S.quality === 'low'); c.updateMatrixWorld(); S.draw(real); c.position.copy(keep); c.lookAt(this.home); c.updateMatrixWorld();
  }
  private reach(s: State, sel: Tower | null, ghost: Ghost | null, mark: (k: number, x: number, y: number, r: number, c: THREE.Color, a: number, h?: number, n?: number, glow?: boolean) => void): void {
    const tone = (k: TowerId, ok = true) => !ok ? RED : TOWER[k].role === 'attack' ? WHITE : GOLD; if (sel && s.towers.includes(sel)) { mark(1, sel.x, sel.y, 29 + Math.sin(this.stage.time * 5) * 1.5, GOLD, 0.9, 0.06, 0, true); if (sel.eff.range > 0 && sel.eff.range < 2000) mark(0, sel.x, sel.y, sel.eff.range, tone(sel.kind), 1, 0.06); }
    if (ghost) { const r = TOWER[ghost.kind].base.range ?? 120; if (r > 0 && r < 2000) mark(0, ghost.x, ghost.y, r, tone(ghost.kind, ghost.ok), 1, 0.06); }
  }
  private tower(s: State, t: Tower, dt: number, picked: boolean, mark: (k: number, x: number, y: number, r: number, c: THREE.Color, a: number, h?: number, n?: number, glow?: boolean) => void): void {
    const def = TOWER[t.kind], x = X(t.x), z = Z(t.y), sum = t.lv[0] + t.lv[1], top = Math.max(...t.lv), grade = top >= 4 ? 2 : sum >= 3 ? 1 : 0; let d = this.stands.get(t.id); if (!d) this.stands.set(t.id, d = { yaw: POSE[t.kind] ?? 0, kick: 0, born: this.stage.time, cd: 0, was: sum }); if (d.was !== sum) { if (sum > d.was) { d.born = this.stage.time; this.ring(t.x, t.y, 44, 0.5, GOLD); for (let i = 0; i < 16; i++) this.glow.add({ x: x + rnd(0.9, -0.9), y: rnd(1, 0.2), z: z + rnd(0.9, -0.9), vy: rnd(4, 1.5), life: rnd(0.8, 0.4), size: 0.28, c: GOLD }); } d.was = sum; }
    if (t.cd > d.cd + 0.02) d.kick = 1; d.cd = t.cd; d.kick *= Math.exp(-dt * 11); const asleep = t.stunUntil > s.t, ice = asleep && t.stunUntil - s.t > 1.6 || asleep && this.frozen.has(t.id); if (ice) this.frozen.add(t.id); else if (!asleep) this.frozen.delete(t.id);
    if (TURNS.has(t.kind)) { const idle = t.angle === -Math.PI / 2 && !t.pops && !d.kick, want = idle ? 0 : Math.atan2(Math.cos(t.angle), Math.sin(t.angle)); let da = want - d.yaw; da = Math.atan2(Math.sin(da), Math.cos(da)); d.yaw += da * Math.min(1, dt * 14); }
    const age = Math.min(1, (this.stage.time - d.born) / 0.5), pop = 1 + Math.sin(age * Math.PI * 2.5) * (1 - age) * 0.3, br = asleep ? 0 : Math.sin(this.t * 2.4 + t.id) * 0.018, size = (1.26 + 0.035 * sum) * def.r / 18, fly = t.kind === 'frost' ? Math.sin(this.t * 1.8 + t.id) * 0.1 : 0, stun = ice ? 2 : asleep ? 1 : 0;
    mark(4, t.x, t.y, 27, DARK, 0.42, 0.03); if (picked) mark(2, t.x, t.y, 40, GOLD, 0.5, 0.05, 0, true); if (s.rushUntil > s.t && def.role === 'attack') mark(7, t.x, t.y, 38, PINK, 0.8, 0.06, t.id, true);
    this.bases[grade].put(place(x, 0, z, 0, def.r / 18), JOB[def.role], WHITE, t.id, 0, stun, 0.5); this.critter[t.kind].put(M.compose(V.set(x, 0.17 + fly, z), Q.setFromEuler(E.set(-d.kick * 0.2 - LEAN * Math.cos(d.yaw), d.yaw, -LEAN * Math.sin(d.yaw))), S3.set(size * pop * (1 - br + d.kick * 0.07), size * pop * (1 + br - d.kick * 0.1), size * pop * (1 - br + d.kick * 0.07))), WHITE, WHITE, t.id * 1.7, 0, stun, 0.8);
    for (const p of [0, 1] as const) for (let i = 0; i < t.lv[p]; i++) { const a = (p ? 1 : -1) * (0.26 + i * 0.27); this.things.gem.put(place(x + Math.sin(a) * 1.0, 0.09, z + Math.cos(a) * 1.0, 0, 0.1), p ? AMBER : BLUE); }
    if (grade === 2) { this.things.tiara.put(place(x, 0.17 + fly + TALL[t.kind] * size * 0.97, z, this.t * 0.8, 1.2), WHITE); mark(2, t.x, t.y, 44, t.lv[0] >= 4 ? BLUE : AMBER, 0.28 + 0.08 * Math.sin(this.t * 3), 0.04, 0, true); }
    if (dt > 0 && !asleep) this.puff(t, x, z, dt, grade); if (t.kind === 'bee') for (let i = 0; i < 3; i++) { const a = this.t * (2.2 + i * 0.5) + i * 2.1 + t.id; this.things.bee.put(place(x + Math.sin(a) * 1.05, 1.2 + Math.sin(a * 1.7 + i) * 0.4, z + Math.cos(a) * 1.05, a + Math.PI / 2, 0.62), WHITE, WHITE, i); }
  }
  private frozen = new Set<number>();
  /** Little signs of life around a tower. */
  private puff(t: Tower, x: number, z: number, dt: number, grade: number): void {
    const G = this.glow, hit = (n: number) => Math.random() < n * Math.min(dt, 0.05); if (t.kind === 'frost' && hit(9)) G.add({ x: x + rnd(0.7, -0.7), y: 0.8, z: z + rnd(0.5, -0.5), vy: -0.8, vx: rnd(0.3, -0.3), life: 0.9, size: 0.16, c: PALE }); if (t.kind === 'orb' && hit(5)) { const a = rnd(6.28), b = rnd(6.28); this.fx.push({ kind: 'zap', x: 0, y: 0, r: 0, life: 0.1, max: 0.1, c: VOLT, pts: [[x + Math.sin(a) * 0.55, 1.35, z + Math.cos(a) * 0.55], [x + Math.sin((a + b) / 2) * 0.72, rnd(1.7, 1), z + Math.cos((a + b) / 2) * 0.72], [x + Math.sin(b) * 0.55, rnd(1.6, 0.9), z + Math.cos(b) * 0.55]] }); }
    if (t.kind === 'dragon' && hit(5)) this.smoke.add({ x: x + Math.sin(this.stands.get(t.id)!.yaw) * 0.8, y: 1.45, z: z + Math.cos(this.stands.get(t.id)!.yaw) * 0.8, vy: 0.9, life: 0.8, size: 0.35, grow: 1.4, c: SMOKE, alpha: 0.35 }); if ((t.kind === 'tree' || t.kind === 'hamster' || t.kind === 'piggy') && hit(1.6)) G.add({ x: x + rnd(0.9, -0.9), y: rnd(1.8, 0.6), z: z + rnd(0.9, 0.2), vy: 0.5, life: 0.8, size: 0.36, c: GOLD }); if (t.kind === 'turtle' && hit(2.5)) G.add({ x: x + rnd(0.9, -0.9), y: 0.3, z: z + rnd(0.9, -0.9), vy: 1, life: 1, size: 0.26, c: lin(0x7dffb0) }); if (grade === 2 && hit(6)) G.add({ x: x + rnd(1, -1), y: 0.2, z: z + rnd(1, -1), vy: 1.6, life: 0.9, size: 0.24, c: t.lv[0] >= 4 ? BLUE : AMBER });
  }
  private jellies(s: State, dt: number, mark: (k: number, x: number, y: number, r: number, c: THREE.Color, a: number, h?: number, n?: number, glow?: boolean) => void): void {
    for (const j of s.jellies) {
      const def = JELLY[j.kind], r = def.r * U * (def.big ? 1.15 : 1.3), x = X(j.x), z = Z(j.y); if (j.underUntil > s.t) { mark(3, j.x, j.y, def.r * 1.8, PALE, 0.8, LOW + 0.06, j.id, true); mark(6, j.x, j.y, def.r * 1.1, lin(0x4a2458), 0.6, LOW + 0.05, j.id); if (dt > 0 && Math.random() < 0.4) this.smoke.add({ x: x + rnd(r, -r), y: 0, z: z + rnd(r, -r), vy: rnd(1.6, 0.4), life: 0.6, size: 0.7, grow: 1, c: lin(0x8a6a58), alpha: 0.5 }); continue; }
      const p = s.paths[j.p], a = ahead(p, j.d), yaw = Math.atan2(a[0] * 0.8, 0.8 + a[1] * 0.45), chill = j.slowUntil > s.t && j.slow > 0 ? Math.min(1, 0.4 + j.slow * 0.7) : 0, burn = j.burnUntil > s.t ? 1 : 0, live = def.big ? 0.55 : 1 - chill * 0.6, hop = def.big || def.ghost ? 0 : Math.abs(Math.sin(this.t * 7.5 * (def.speed / 110) ** 0.4 + j.id)) * 0.16 * live, y = LOW + 0.02 + hop + (def.ghost ? 0.25 + Math.sin(this.t * 3 + j.id) * 0.1 : 0), big = def.big && j.hp < def.hp * 0.5 ? 1.35 : 1;
      mark(4, j.x, j.y, def.r * 1.5, DARK, 0.42 - hop, LOW + 0.03); mark(2, j.x, j.y, def.r * 2.1, C(SKIN[j.kind]), 0.16, LOW + 0.035, 0, true); place(x, y, z, yaw, r, r * (1 + hop * 0.5), a[1] * 0.1 * (def.big ? 0.4 : 1) - LEAN * 1.3 * Math.cos(yaw), -a[0] * 0.13 * (def.big ? 0.4 : 1) - LEAN * 1.3 * Math.sin(yaw)); if (j.kind !== 'mirror') this.body[j.kind].put(M, C(SKIN[j.kind]), C(CORE[j.kind]), j.id * 1.37, live * big, chill, burn); this.trim[j.kind].put(M, WHITE, WHITE, j.id * 1.37, live * big, 0, 0);
      if (j.shield) this.bubbles.put(place(x, y + r * 0.7, z, 0, r * 1.38), PALE, WHITE, j.id * 0.37, 1); if (dt > 0) { if (burn && Math.random() < 0.35) this.smoke.add({ x: x + rnd(r, -r) * 0.6, y: r * 1.1, z: z + rnd(r, -r) * 0.6, vy: rnd(2.6, 1.2), life: 0.38, size: r * 0.9, grow: 0.3, c: SMOKE, alpha: 0.8, heat: 1.2 }); if (chill && Math.random() < 0.06) this.glow.add({ x: x + rnd(r, -r), y: r * 1.4, z: z + rnd(r, -r), vy: -0.6, life: 0.6, size: 0.17, c: PALE }); if (def.speed > 180 && !this.lite) this.beams.add(x - a[0] * r * 3.4, 0.4, z - a[1] * r * 3.4, x, 0.4, z, 0, r * 0.75, C(SKIN[j.kind]), 0, -0.3); }
    }
  }
  /** Combos: gold beads running between the pair. */
  private links(s: State): void { for (const l of s.links) { const x0 = X(l.a.x), z0 = Z(l.a.y), x1 = X(l.b.x), z1 = Z(l.b.y), h = (f: number) => 0.5 + Math.sin(f * Math.PI) * 0.7; for (let i = 0; i < 8; i++) { const f = i / 8, g = (i + 1) / 8; this.beams.add(x0 + (x1 - x0) * f, h(f), z0 + (z1 - z0) * f, x0 + (x1 - x0) * g, h(g), z0 + (z1 - z0) * g, 0.09, 0.09, GOLD, -0.7); } for (let i = 0; i < 4; i++) { const f = (this.t * 0.5 + i / 4) % 1; this.things.gem.put(place(x0 + (x1 - x0) * f, h(f), z0 + (z1 - z0) * f, 0, 0.085), GOLD); } } }
  private effects(dt: number): void {
    const B = this.beams; this.drops = this.drops.filter((d) => (d.life -= dt) > 0); for (const d of this.drops) { d.vy -= 17 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; if (d.y < 0.06 && d.vy < 0) { d.y = 0.06; d.vy *= -0.38; d.vx *= 0.55; d.vz *= 0.55; } const q = d.r * Math.min(1, d.life * 4), st = Math.min(1.7, 1 + Math.abs(d.vy) * 0.07); this.things.drop.put(place(d.x, d.y, d.z, 0, q, q * st), d.c); }
    this.fx = this.fx.filter((f) => (f.life -= dt) > 0 || dt === 0);
    for (const f of this.fx) { const k = 1 - f.life / f.max, a = f.life / f.max, ease = 1 - (1 - k) ** 3, put = (kind: number, r: number, c: THREE.Color, s: number, h: number) => this.glowMarks.put(place(X(f.x), h, Z(f.y), 0, r * U, 1), c, WHITE, kind, s, r * U, f.x);
      if (f.kind === 'ring') put(1, f.r * (0.25 + 0.75 * ease), f.c, a, f.h ?? 0.08); else if (f.kind === 'glow') put(2, f.r, f.c, a * 0.75, 0.09); else if (f.kind === 'frost') { put(1, f.r * (0.2 + 0.8 * ease), f.c, a, 0.12); put(2, f.r * (0.3 + 0.8 * ease), BLUE, a * 0.34, 0.1); }
      else if (f.kind === 'zap') { const p = f.pts!; for (let i = 1; i < p.length; i++) { const [x0, y0, z0] = p[i - 1], [x1, y1, z1] = p[i]; B.add(x0, y0, z0, x1, y1, z1, 0.34, 0.34, f.c, -a * 0.75); B.add(x0, y0, z0, x1, y1, z1, 0.11, 0.11, PALE, a * 1.9); } }
      else if (f.kind === 'snipe') { const x0 = X(f.x), z0 = Z(f.y), x1 = X(f.x1!), z1 = Z(f.y1!); B.add(x0, 1.0, z0, x1, 0.6, z1, 0.05, 0.16, f.c, a * 0.2, a * 1.6); }
      else if (f.kind === 'spoon') { const drop = Math.min(1, k * 4), lift = Math.max(0, k - 0.55) * 2.2, h = (1 - drop) * 9 + lift * lift * 9; this.things.spoon.put(place(X(f.x), h, Z(f.y), 0.5, 2.5), WHITE); if (k > 0.24 && f.r > 0) { f.r = -f.r; this.ring(f.x, f.y, 110, 0.5, PALE); this.flash(f.x, f.y, 120, 0.35, PALE); for (let i = 0; i < 24; i++) { const q = i / 24 * 6.283; this.smoke.add({ x: X(f.x) + Math.sin(q) * 2.4, y: 0.3, z: Z(f.y) + Math.cos(q) * 2.4, vx: Math.sin(q) * 7, vy: rnd(1.6), vz: Math.cos(q) * 7, life: 0.7, size: 1.4, grow: 1, c: lin(0xf0e4d8), alpha: 0.5, drag: 4 }); } } } }
  }
  private flakes: { x: number; y: number; z: number; v: number; s: number }[] = [];
  private weather(s: State, dt: number, real: number): void {
    const w = s.weather, B = this.beams, n = (w === 'rain' ? 420 : w === 'snow' ? 300 : 0) * (this.stage.quality === 'low' ? 0.4 : 1); while (this.flakes.length < n) this.flakes.push({ x: rnd(38, -38), y: rnd(20), z: rnd(26, -26), v: rnd(1.2, 0.6), s: rnd() }); if (this.flakes.length > n) this.flakes.length = n; const rt = Math.min(0.05, real);
    if (w === 'rain') { const c = lin(0x9fc4f0); for (const f of this.flakes) { f.y -= f.v * 30 * rt; f.x -= f.v * 4 * rt; if (f.y < 0) { if (f.s < 0.4 && Math.abs(f.x) < 27) this.glow.add({ x: f.x, y: 0.1, z: f.z, vy: 1.4, life: 0.16, size: 0.32, c: PALE, alpha: 0.35 }); f.y = 20; f.x = rnd(40, -36); f.z = rnd(26, -26); } B.add(f.x, f.y, f.z, f.x + 0.13, f.y + 1.1, f.z, 0.05, 0.05, c, -0.8); } }
    else if (w === 'snow') for (const f of this.flakes) { f.y -= f.v * 2.6 * rt; f.x += Math.sin(this.stage.time + f.s * 10) * rt; if (f.y < 0) { f.y = 20; f.x = rnd(38, -38); f.z = rnd(26, -26); } const q = 0.05 + f.s * 0.05; this.things.drop.put(place(f.x, f.y, f.z, 0, q), WHITE); }
    else if (w === 'heat' && Math.random() < real * 14) this.glow.add({ x: rnd(26, -26), y: 0.2, z: rnd(16, -16), vy: rnd(1.4, 0.6), life: 1.6, size: 0.24, c: FIRE, alpha: 0.6 });
    // Whatever drifts over this land: petals, leaves, embers, fireflies.
    const air = KINDS[s.map.theme].air; this.airT += real; if (!air || w === 'rain' || dt === 0 || this.airT < 0.12) return; this.airT = 0; const x = rnd(30, -30), z = rnd(18, -20); if (air === 'fire') this.glow.add({ x, y: 0.1, z, vx: rnd(0.8, -0.8), vy: rnd(2.4, 1), life: 2.4, size: rnd(0.3, 0.14), c: lin(0xff6a1e) }); else if (air === 'spark') this.glow.add({ x, y: rnd(2, 0.4), z, vx: rnd(0.6, -0.6), vy: rnd(0.3, -0.1), vz: rnd(0.6, -0.6), life: 2.6, size: 0.34, c: lin(Math.random() < 0.5 ? 0x7dffd0 : 0xffe27a) }); else this.smoke.add({ x, y: rnd(5, 2), z, vx: rnd(1.6, 0.5), vy: -0.7, vz: rnd(0.4, -0.4), life: 3.4, size: 0.3, c: air === 'leaf' ? lin([0xe8702a, 0xd8482a, 0xf0b03a][Math.floor(rnd(3))]) : lin(0xffd0e4), alpha: 1, spin: 2 });
  }

  // ── Words and badges over the picture ────────────────────────

  private emoji(ch: string, size: number, x: number, y: number): void {
    const px = Math.max(8, Math.round(size * this.dpr)), key = ch + px; let c = this.emojis.get(key); if (!c) { if (this.emojis.size > 120) this.emojis.clear(); c = document.createElement('canvas'); c.width = c.height = Math.ceil(px * 1.4); const g = c.getContext('2d')!; g.font = `${px}px ${EMOJI}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, c.width / 2, c.height / 2 + px * 0.06); this.emojis.set(key, c); } const s = c.width / this.dpr; this.hud.drawImage(c, x - s / 2, y - s / 2, s, s);
  }
  private labels(s: State, dt: number, aim: Aim | null): void {
    const g = this.hud, k = Math.max(0.62, Math.min(1.15, this.unit() / 22)); g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, this.full.w, this.full.h);
    for (const t of s.towers) { const h = TALL[t.kind] * (1.26 + 0.035 * (t.lv[0] + t.lv[1])) + 0.3, [x, y] = this.at(t.x, t.y, h + (Math.max(...t.lv) >= 4 ? 0.35 : 0)); for (let i = 0; i < t.stars; i++) this.emoji('⭐', 11 * k, x + (i - (t.stars - 1) / 2) * 12 * k, y); if (t.stunUntil > s.t) this.emoji('💤', 17 * k, x + 13 * k, y - Math.sin(this.t * 4) * 3); if (perkOffer(t).length) { const r = 10 * k * (1 + 0.14 * Math.sin(this.stage.time * 8)), px = x + 19 * k, py = y + 7 * k; g.beginPath(); g.arc(px, py, r, 0, 7); g.fillStyle = '#ffd23f'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = '#3a2a00'; g.font = `900 ${14 * k}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('!', px, py + 0.5); } }
    for (const l of s.links) { const [x, y] = this.at((l.a.x + l.b.x) / 2, (l.a.y + l.b.y) / 2, 1.35); this.emoji(COMBOS.find((c) => c.id === l.combo)!.icon, 15 * k, x, y); }
    for (const j of s.jellies) { const def = JELLY[j.kind]; if (!def.big || j.underUntil > s.t) continue; const [x, y] = this.at(j.x, j.y, def.r * U * (j.kind === 'king' ? 2.7 : 2.3)), w = def.r * 2.1 * k, f = Math.max(0, j.hp / def.hp); g.fillStyle = 'rgba(20,10,34,.8)'; g.beginPath(); g.roundRect(x - w / 2 - 2, y - 5, w + 4, 10, 5); g.fill(); g.fillStyle = f > 0.5 ? '#6fdc5a' : f > 0.25 ? '#ffc93c' : '#ff5a5a'; g.beginPath(); g.roundRect(x - w / 2, y - 3, Math.max(6, w * f), 6, 3); g.fill(); }
    if (aim) { const [x, y] = this.at(aim.x, aim.y, 0.6); this.emoji(aim.icon, 32 * k, x, y); }
    for (const f of this.fx) if (f.kind === 'text') { const u = 1 - f.life / f.max, news = this.zoomed && f.x === W / 2, [x0, y0] = news ? [this.full.w / 2, this.full.h * (f.y > H / 2 ? 0.8 : 0.5)] : this.at(f.x, f.y, f.h); /* Zoomed in, messages for you (always mid-map) stay in view, and the rest stay where they happened. */ if (this.zoomed && !news && (x0 < 0 || x0 > this.full.w)) continue; const sz = Math.round(23 * k), e = Math.min(1, u * 7); g.globalAlpha = Math.min(1, f.life / f.max * 2.2); g.font = `900 ${sz}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.lineJoin = 'round'; const w = g.measureText(f.text!).width / 2 + 8, x = Math.max(w, Math.min(this.full.w - w, x0)), y = y0 - u * 34 * k; g.save(); g.translate(x, y); g.scale(0.6 + 0.4 * e, 0.6 + 0.4 * e); g.strokeStyle = 'rgba(36,14,48,.85)'; g.lineWidth = 5 * k; g.strokeText(f.text!, 0, 0); g.fillStyle = f.css!; g.fillText(f.text!, 0, 0); g.restore(); } g.globalAlpha = 1; void dt;
  }
  /** How many page pixels one unit takes up in the middle of the map. */
  private unit(): number { const [a] = this.at(W / 2, H / 2), [b] = this.at(W / 2 + 1 / U, H / 2); return b - a; }

  /** The map editor: the map as it will look, plus the points you put down. */
  drawEditor(map: MapDef, raw: Pt[][], active: number, hover: Pt | null, real: number): void {
    this.setLand(map, 'clear'); this.land.clear([]); for (const f of [...Object.values(this.body), ...Object.values(this.trim), ...Object.values(this.critter), ...this.bases, ...Object.values(this.things), this.marks, this.glowMarks, this.bubbles]) f.begin().end(); this.beams.begin(); this.beams.end(); this.smoke.step(real, this.px); this.glow.step(real, this.px); this.show(real);
    const g = this.hud, line = (a: [number, number], b: [number, number]) => { g.moveTo(...a); g.lineTo(...b); }; g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, this.full.w, this.full.h); g.strokeStyle = 'rgba(255,255,255,.16)'; g.lineWidth = 1; g.beginPath(); for (let x = 0; x <= W; x += 40) line(this.at(x, 0), this.at(x, H)); for (let y = 0; y <= H; y += 40) line(this.at(0, y), this.at(W, y)); g.stroke();
    const colors = ['#ff5fa8', '#3cc8e8', '#ffd23f'], label = (p: Pt, text: string) => { let [x, y] = this.at(Math.max(10, Math.min(W - 10, p[0])), Math.max(10, Math.min(H - 10, p[1])), 0); x = Math.max(34, Math.min(this.full.w - 34, x)); y = Math.max(16, y - 26); g.fillStyle = 'rgba(20,14,36,.82)'; g.beginPath(); g.roundRect(x - 31, y - 12, 62, 24, 12); g.fill(); g.fillStyle = '#fff'; g.font = `800 13px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, x, y + 0.5); };
    raw.forEach((pts, pi) => { const c = colors[pi % 3]; if (pi === active && hover && pts.length) { g.setLineDash([8, 8]); g.strokeStyle = c; g.lineWidth = 3; g.beginPath(); line(this.at(...pts[pts.length - 1]), this.at(...hover)); g.stroke(); g.setLineDash([]); } const full = map.paths[pi]; if (full && full.length >= 2) { label(full[0], raw.length > 1 ? `Start ${pi + 1}` : 'Start'); label(full[full.length - 1], 'End'); } pts.forEach((p, i) => { const [x, y] = this.at(...p); g.beginPath(); g.arc(x, y, pi === active ? 11 : 8, 0, 7); g.fillStyle = c; g.fill(); g.lineWidth = 2.5; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = '#fff'; g.font = `800 11px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i + 1), x, y + 0.5); }); });
    if (hover) { const [x, y] = this.at(...hover); g.beginPath(); g.arc(x, y, 6, 0, 7); g.fillStyle = 'rgba(255,255,255,.85)'; g.fill(); }
  }
}

/** Which way the path runs here. */
function ahead(p: State['paths'][number], d: number): [number, number] { let i = 1; while (i < p.cum.length - 1 && p.cum[i] < d) i++; const get = (n: number) => { const a = p.pts[n - 1], b = p.pts[n], l = p.cum[n] - p.cum[n - 1] || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l] as [number, number]; }; const a = get(i), left = p.cum[i] - d; if (left < 26 && i < p.cum.length - 1) { const b = get(i + 1), f = 0.5 - left / 52; return [a[0] * (1 - f) + b[0] * f, a[1] * (1 - f) + b[1] * f]; } const back = d - p.cum[i - 1]; if (back < 26 && i > 1) { const b = get(i - 1), f = 0.5 - back / 52; return [a[0] * (1 - f) + b[0] * f, a[1] * (1 - f) + b[1] * f]; } return a; }
/** A jagged lightning line through the points, from the orb down to the jellies. */
function jag(pts: Pt[]): number[][] { const at = (p: Pt, i: number) => [X(p[0]), i ? 0.65 : 1.35, Z(p[1])], out = [at(pts[0], 0)]; for (let i = 1; i < pts.length; i++) { const a = at(pts[i - 1], i - 1), b = at(pts[i], i); for (let k = 1; k <= 4; k++) { const f = k / 5; out.push(a.map((v, n) => v + (b[n] - v) * f + rnd(0.42, -0.42) * (n === 1 ? 0.8 : 1))); } out.push(b); } return out; }
