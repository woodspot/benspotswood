// Draws the prison in 3D as a tabletop model seen from one corner: cut-away rooms, small people, and real light, weather and seasons.
// One tile is one unit. x runs along the map's x, z along its y, and the floor is at 0.
import * as THREE from 'three';
import { LEVELS, MID, N, ROOMS, S, STAFF, TICKS, type RoomId } from './data';
import { weather, type Inmate, type Person, type Prison, type Room, type Worker } from './sim';
import { Flock } from '../gfx/flock';
import { Puffs } from '../gfx/puffs';
import { Stage, patch, type Quality } from '../gfx/stage';
import { burning, draw, shut, wingOf } from './works';
import { MODELS, PEOPLE, PLANTS, model } from './models';
import { EARTH, FLOOR, FOLK, KIT, LAKE, LAND, LEAF, MESH, PAD, SKY, SPAN, SPOTS, WALL, WATER } from './surfaces';

export type View = '' | 'anger' | 'goods' | 'cover' | 'power' | 'wings';
/** Drawn afresh every frame, so building leaves them alone. */
const LIVE = new Set(['beacon', 'bus', 'boat', 'gull', 'ring', 'truck', 'engine']);
export interface Ghost { x: number; y: number; w: number; h: number; ok: boolean }
/** Pixels in one tile when the zoom is 1. */
const UNIT = 34, TALL = 0.95, SHORT = 0.26, FL = 0.03, DEEP = 4.4, RES = 2, G1 = SPAN * RES + 1, MAP = S * 4, YAW = Math.PI / 4;
const V = THREE.Vector3, UPV = new V(0, 1, 0);
const rnd = (a: number, b: number) => ((Math.imul(a * 73 + b * 1931 + 5, 2654435761) >>> 0) % 1000) / 1000;
const hex = (h: number | string) => new THREE.Color(h), clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)), smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => hex(a).lerp(hex(b), t);
const SKIN = ['#f0cfae', '#d9a97e', '#b47f56', '#8a5a3b', '#5f3e2b'].map(hex), BLANKETS = ['#5f7f93', '#8a6f8c', '#7f8a5c', '#a0705a'].map(hex), SEATS = ['#8c6690', '#5f8a86', '#a5703f'].map(hex), MATS = ['#a5543c', '#4f7a72'].map(hex), PLASTER = hex('#ded3ba');
const OPEN: Partial<Record<RoomId, 1>> = { yard: 1, farm: 1, tower: 1 };
/** 0 concrete, 1 boards, 2 tiles, 3 yard, 4 earth, 5 pad. */
const UNDER: Partial<Record<RoomId, number>> = { canteen: 1, classroom: 1, library: 1, workshop: 1, visiting: 1, counsel: 1, chapel: 1, gym: 1, showers: 2, kitchen: 2, clinic: 2, laundry: 2, plant: 0, pump: 2, store: 0, yard: 3, farm: 4, tower: 5 };
const DRESS: Record<string, string> = { officer: 'officer', cook: 'cook', nurse: 'nurse', teacher: 'plain', counselor: 'plain', mechanic: 'plain' };
const NOSHADE = new Set(['wire', 'pad', 'tray', 'mat', 'sprout', 'beacon', 'camera', 'ring', 'gull', 'plates', 'extinguisher', 'hole']);
interface Body { x: number; z: number; y: number; a: number; step: number; go: number; ox: number; oz: number; sit: number; seen: number }

export class Model {
  cam = { x: MID, y: MID + 3, z: 1.1 }; stage: Stage;
  private world = new THREE.Group(); private kit: Record<string, Flock> = {}; private plants: Record<string, Flock> = {}; private folk: Record<string, Flock> = {}; private floors: Flock; private walls: Flock; private wires: Flock;
  private land: THREE.Mesh; private skirt: THREE.Mesh; private lake: THREE.Group; private sky: THREE.Mesh; private rain: THREE.LineSegments; private snow: THREE.Points; private beams: THREE.InstancedMesh;
  private hgt = new Float32Array(G1 * G1); private hgtTex: THREE.DataTexture; private mapTex: THREE.DataTexture; private litTex: THREE.DataTexture; private tintTex: THREE.DataTexture;
  private puffs: Puffs; private over: HTMLCanvasElement; private g: CanvasRenderingContext2D; private bodies = new Map<number, Body>(); private shown: Prison | null = null; private landFor = ''; private plantsFor = ''; private litFor = ''; private kitFor = ''; private known = new Set<number>(); private lamps: [number, number][] = [];
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private pos = new V(); private scl = new V(); private was = 0; private emit = 0; private tintAt = -9; private tintView: View = ''; private envAt = -9; private night = 0; private wet = 0; private white = 0; private power = 1; private season = new THREE.Vector4(1, 0, 0, 0); private stale = false; private still = false;

  constructor(public canvas: HTMLCanvasElement) {
    const st = this.stage = new Stage(canvas, 26, 1, 900, [0.26, 0.5, 1.15]), sc = st.scene;
    const tex = (type: THREE.TextureDataType, f: THREE.PixelFormat, n: number, d: Uint8Array | Uint16Array, near = false) => { const t = new THREE.DataTexture(d as unknown as Uint8Array<ArrayBuffer>, n, n, f, type); t.magFilter = t.minFilter = near ? THREE.NearestFilter : THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t; };
    const four = (n: number, near = false) => tex(THREE.UnsignedByteType, THREE.RGBAFormat, n, new Uint8Array(n * n * 4), near); this.mapTex = four(MAP); this.litTex = four(MAP); this.tintTex = four(S, true); this.hgtTex = tex(THREE.HalfFloatType, THREE.RedFormat, G1, new Uint16Array(G1 * G1));
    Object.assign(st.shared, { uMap: { value: this.mapTex }, uLit: { value: this.litTex }, uTint: { value: this.tintTex }, uHgt: { value: this.hgtTex }, uSeason: { value: this.season }, uSnow: { value: 0 }, uNight: { value: 0 }, uWet: { value: 0 }, uView: { value: 0 }, uPlace: { value: 0 }, uGate: { value: MID + 12 }, uPower: { value: 1 }, uLampCol: { value: new THREE.Color(1, 0.66, 0.32) }, uSpot: { value: Array.from({ length: SPOTS }, () => new THREE.Vector4()) } });
    const std = (o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ roughness: 0.9, envMapIntensity: 0.55, ...o }), sh = st.shared, w = this.world;
    const kitM = patch(std({ vertexColors: true }), sh, KIT), leafM = patch(std({ vertexColors: true, envMapIntensity: 0.4, side: THREE.DoubleSide }), sh, LEAF), folkM = patch(std({ vertexColors: true }), sh, FOLK), landM = patch(std(), sh, LAND), waterM = patch(std({ transparent: true, envMapIntensity: 1.25 }), sh, WATER);
    sc.add(w); sc.fog = new THREE.Fog(0xffffff, 100, 300);
    for (const n in MODELS) this.kit[n] = new Flock(model(MODELS, n), kitM, w, !NOSHADE.has(n), 4);
    for (const n in PLANTS) this.plants[n] = new Flock(model(PLANTS, n), leafM, w, n !== 'tuft', 16);
    for (const n in PEOPLE) this.folk[n] = new Flock(model(PEOPLE, n), folkM, w, true, 16);
    this.floors = new Flock(new THREE.BoxGeometry(1, 1, 1).translate(0, -0.5, 0), patch(std({ envMapIntensity: 0.5 }), sh, FLOOR), w, false); this.walls = new Flock(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), patch(std(), sh, WALL), w);
    this.wires = new Flock(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), patch(std({ transparent: true, side: THREE.DoubleSide, depthWrite: false }), sh, MESH), w, false);
    // The land, the cut sides of the slab, and the lake.
    const g = new THREE.BufferGeometry(), pos = new Float32Array(G1 * G1 * 3), ix: number[] = []; for (let y = 0; y < G1; y++) for (let x = 0; x < G1; x++) { const o = (y * G1 + x) * 3; pos[o] = x / RES - PAD; pos[o + 2] = y / RES - PAD; if (x < G1 - 1 && y < G1 - 1) { const a = y * G1 + x; ix.push(a, a + G1, a + 1, a + 1, a + G1, a + G1 + 1); } }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(G1 * G1 * 3), 3)); g.setIndex(ix); this.land = new THREE.Mesh(g, landM); this.land.receiveShadow = this.land.castShadow = true; this.land.frustumCulled = false; w.add(this.land);
    this.skirt = new THREE.Mesh(new THREE.BufferGeometry(), patch(std({ roughness: 0.95, side: THREE.DoubleSide }), sh, EARTH)); this.skirt.frustumCulled = false; w.add(this.skirt);
    this.lake = new THREE.Group(); const long = 26, top = new THREE.Mesh(new THREE.PlaneGeometry(SPAN, long).rotateX(-Math.PI / 2).translate(S / 2, 0, long / 2 - PAD), waterM), side = new THREE.Mesh(new THREE.PlaneGeometry(long, 1.6).rotateY(Math.PI / 2).translate(S + PAD + 0.004, -0.8, long / 2 - PAD), waterM); top.receiveShadow = true; top.renderOrder = side.renderOrder = 1; this.lake.add(top, side); this.lake.position.y = -LAKE; w.add(this.lake);
    this.sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ ...SKY, depthTest: false, depthWrite: false, uniforms: { uTop: { value: hex(0xbfd8e6) }, uLow: { value: hex(0xe9dfc8) }, uNoise: { value: st.noise }, uTime: sh.uTime as { value: number }, uAspect: { value: 1 } } })); this.sky.frustumCulled = false; this.sky.renderOrder = -10; sc.add(this.sky);
    // Rain, snow and searchlight beams.
    const time = sh.uTime as { value: number }, r: number[] = [], f: number[] = []; for (let i = 0; i < 1500; i++) { const x = Math.random() * 2 - 1, y = Math.random(), z = Math.random() * 2 - 1; r.push(x, y, z, x, y - 0.024, z + 0.002); f.push(x, y, z); }
    const rg = new THREE.BufferGeometry(), fg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(r, 3)); fg.setAttribute('position', new THREE.Float32BufferAttribute(f, 3));
    this.rain = new THREE.LineSegments(rg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: time, uA: { value: 0 } }, vertexShader: 'uniform float uTime; void main() { vec3 p = position; p.y = fract(position.y - uTime * 1.7); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }', fragmentShader: 'uniform float uA; void main() { gl_FragColor = vec4(0.8, 0.88, 0.95, uA * 0.24); }' }));
    this.snow = new THREE.Points(fg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: time, uA: { value: 0 }, uSize: { value: 4 } }, vertexShader: 'uniform float uTime, uSize; void main() { vec3 p = position; float k = fract(position.x * 37.7); p.y = fract(position.y - uTime * (0.09 + 0.05 * k)); p.x += sin(uTime * 0.7 + k * 40.0) * 0.03; p.z += cos(uTime * 0.6 + k * 60.0) * 0.03; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); gl_PointSize = uSize * (0.55 + 0.7 * k); }', fragmentShader: 'uniform float uA; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(0.95, 0.97, 1.0), smoothstep(1.0, 0.3, d) * uA * 0.85); }' }));
    for (const o of [this.rain, this.snow]) { o.frustumCulled = false; o.visible = false; o.renderOrder = 6; sc.add(o); }
    this.beams = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 0.03, 1, 28, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uA: { value: 0 } }, vertexShader: 'varying float vL; void main() { vL = position.z; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }', fragmentShader: 'varying float vL; uniform float uA; void main() { gl_FragColor = vec4(vec3(1.0, 0.94, 0.76) * uA * 0.17 * pow(max(0.0, 1.0 - vL), 1.4), 1.0); }' }), SPOTS); this.beams.count = 0; this.beams.frustumCulled = false; this.beams.renderOrder = 5; sc.add(this.beams);
    this.puffs = new Puffs(900, false, st.noise); sc.add(this.puffs.points);
    // Names and marks go on a flat layer over the picture, where they stay sharp.
    this.over = document.createElement('canvas'); this.over.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none'; canvas.after(this.over); this.g = this.over.getContext('2d')!;
    st.setQuality(this.saved()); st.onQuality = () => { this.stale = true; }; const size = () => st.resize(canvas.clientWidth, canvas.clientHeight); new ResizeObserver(size).observe(canvas); size();
  }
  private saved(): Quality { try { const q = localStorage.getItem('lockmere.look'); if (q === 'low' || q === 'medium' || q === 'high') { this.stage.auto = false; return q; } } catch { /* private mode */ } return matchMedia('(pointer: coarse)').matches ? 'medium' : 'high'; }
  setQuality(q: Quality): void { this.stage.auto = false; try { localStorage.setItem('lockmere.look', q); } catch { /* private mode */ } this.stage.setQuality(q); this.stale = true; }

  // ── Where things are on the screen ─────────────────────────────
  private ray = new THREE.Raycaster();
  private aim(): void {
    const c = this.stage.cam, { x, y, z } = this.cam, d = this.stage.h / (2 * Math.tan(c.fov * Math.PI / 360) * z * UNIT), pitch = 0.66 + 0.2 * smooth(1.6, 0.4, z) - 0.06 * smooth(1.8, 4, z), cp = Math.cos(pitch) * d;
    c.position.set(x + Math.sin(YAW) * cp, 0.2 + Math.sin(pitch) * d, y + Math.cos(YAW) * cp); c.near = Math.max(0.5, d * 0.1); c.far = d * 4 + 160; c.lookAt(x, 0.2, y); c.updateProjectionMatrix(); c.updateMatrixWorld();
  }
  /** The spot on the ground under a point of the page. */
  private ground(px: number, py: number): THREE.Vector3 { this.aim(); const r = this.canvas.getBoundingClientRect(); this.ray.setFromCamera(new THREE.Vector2((px - r.left) / r.width * 2 - 1, 1 - (py - r.top) / r.height * 2), this.stage.cam); const { origin: o, direction: d } = this.ray.ray; return new V().copy(d).multiplyScalar(-o.y / Math.min(-0.05, d.y)).add(o); }
  toTile(cx: number, cy: number): [number, number] { const p = this.ground(cx, cy); return [Math.floor(p.x), Math.floor(p.z)]; }
  private project(x: number, y: number, z: number): [number, number] { const p = this.pos.set(x, y, z).project(this.stage.cam); return [(p.x + 1) / 2 * this.stage.w, (1 - p.y) / 2 * this.stage.h]; }
  /** Where a person's chest is on the page. */
  whereIs(p: Person): [number, number] { this.aim(); const b = this.bodies.get(p.id), r = this.canvas.getBoundingClientRect(), [x, y] = b ? this.project(b.x, b.y + 0.35, b.z) : this.project(p.x + 0.5, 0.35, p.y + 0.5); return [x + r.left, y + r.top]; }
  spot(x: number, y: number): [number, number] { return [x + 0.5, y + 0.5]; }
  look(x: number, y: number): void { this.cam.x = x + 0.5; this.cam.y = y + 0.5; this.limit(); }
  limit(): void { const c = this.cam; c.z = clamp(c.z, 0.35, 4); c.x = clamp(c.x, -2, S + 2); c.y = clamp(c.y, -2, S + 2); }
  /** Move the ground with the finger: what was under the first point is now under the second. */
  drag(x0: number, y0: number, x1: number, y1: number): void { const a = this.ground(x0, y0), b = this.ground(x1, y1); this.cam.x += clamp(a.x - b.x, -40, 40); this.cam.y += clamp(a.z - b.z, -40, 40); this.limit(); }
  zoom(f: number, x: number, y: number): void { const a = this.ground(x, y); this.cam.z *= f; this.limit(); const b = this.ground(x, y); this.cam.x += clamp(a.x - b.x, -20, 20); this.cam.y += clamp(a.z - b.z, -20, 20); this.limit(); }
  /** Move by screen directions, in tiles: right and down. */
  push(dx: number, dy: number): void { const s = Math.SQRT1_2; this.cam.x += (dx + dy * 1.4) * s; this.cam.y += (dy * 1.4 - dx) * s; this.limit(); }

  private at(x: number, y: number, z: number, ry = 0, sx = 1, sy = sx, sz = sx): THREE.Matrix4 { return this.m.compose(this.pos.set(x, y, z), this.q.setFromAxisAngle(UPV, ry), this.scl.set(sx, sy, sz)); }

  // ── The land ───────────────────────────────────────────────────
  private shore(x: number, half: number): number { return Math.min(4, MID - half - 1.6) + Math.sin(x * 0.55) * 0.5 + Math.sin(x * 0.21) * 0.5; }
  private rise(x: number, z: number, half: number, place: number): number {
    const n = 0.5 + 0.25 * (Math.sin(x * 0.31 + z * 0.17) + Math.sin(z * 0.43 - x * 0.21 + 1.3)) + 0.12 * Math.sin(x * 0.9 + z * 0.7), out = Math.max(-x, x - S, -z, z - S, 0), back = Math.max(-x, -z, 0), road = z > MID ? smooth(1.4, 4, Math.abs(x - MID - 0.5)) : 1, front = smooth(0, 6, out) * road * (n - 0.35) * 0.9;
    if (place === 2) { const v = smooth(1, 11, back) * (2.2 + n * 4.6), k = Math.floor(v / 1.4), t = v / 1.4 - k; return back > 0 ? (k + smooth(0.62, 0.95, t)) * 1.4 + n * 0.15 * smooth(0, 3, back) : front; }
    if (place === 1) return back > 0 ? smooth(0, 14, back) * (1.6 + n * 3.4) : front;
    const d = z - this.shore(x, half), hill = back > 0 ? smooth(0, 14, -x) * (0.9 + n * 2.6) : front; return hill * smooth(0.5, 7, d) - 2.4 * smooth(1.1, -4, d) + smooth(-7, -14, z) * (3.6 + n * 2.8);
  }
  private lift(p: Prison): void {
    const h = this.hgt, g = this.land.geometry, P = g.attributes.position.array as Float32Array, M = g.attributes.normal.array as Float32Array, tex = this.hgtTex.image.data as unknown as Uint16Array, at = (x: number, y: number) => h[clamp(y, 0, G1 - 1) * G1 + clamp(x, 0, G1 - 1)];
    for (let y = 0; y < G1; y++) for (let x = 0; x < G1; x++) { const o = y * G1 + x; h[o] = this.rise(x / RES - PAD, y / RES - PAD, p.half, p.place); tex[o] = THREE.DataUtils.toHalfFloat(h[o] + LAKE); }
    for (let y = 0; y < G1; y++) for (let x = 0; x < G1; x++) { const o = (y * G1 + x) * 3, a = (at(x - 1, y) - at(x + 1, y)) * RES / 2, b = (at(x, y - 1) - at(x, y + 1)) * RES / 2, l = Math.hypot(a, 1, b); P[o + 1] = h[o / 3]; M[o] = a / l; M[o + 1] = 1 / l; M[o + 2] = b / l; }
    g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = this.hgtTex.needsUpdate = true;
    const sk: number[] = [], wall = (ax: number, ay: number, bx: number, by: number) => { const A = [ax / RES - PAD, at(ax, ay), ay / RES - PAD], B = [bx / RES - PAD, at(bx, by), by / RES - PAD]; sk.push(...A, A[0], -DEEP, A[2], ...B, ...B, A[0], -DEEP, A[2], B[0], -DEEP, B[2]); }; for (let k = 0; k < G1 - 1; k++) { wall(k, G1 - 1, k + 1, G1 - 1); wall(G1 - 1, k + 1, G1 - 1, k); wall(k + 1, 0, k, 0); wall(0, k, 0, k + 1); }
    const s = new THREE.BufferGeometry(); s.setAttribute('position', new THREE.Float32BufferAttribute(sk, 3)); s.computeVertexNormals(); this.skirt.geometry.dispose(); this.skirt.geometry = s; this.lake.visible = !p.place;
  }
  private grow(p: Prison): void {
    const F = this.plants, h = p.half, q = this.stage.quality, winter = p.season === 3; for (const n in F) F[n].begin();
    const put = (n: string, x: number, z: number, s: number, kind: number, sway = 1) => F[n].put(this.at(x, this.rise(x, z, h, p.place) - 0.03, z, rnd(x * 91 | 0, z * 57 | 0) * 6.28, s), undefined, undefined, ((x * 37 + z * 11) | 0) % 313, sway, kind);
    for (let y = -PAD + 1; y < S + PAD - 1; y++) for (let x = -PAD + 1; x < S + PAD - 1; x++) {
      const v = rnd(y + 60, x + 60), near = x > MID - h - 2 && y > MID - h - 2 && x < MID + h + 3 && y < MID + h + 3, X = x + 0.2 + rnd(x + 70, y) * 0.6, Z = y + 0.2 + rnd(y + 70, x) * 0.6; if (near || (y > MID && x > MID - 3 && x < MID + 5) || (x >= MID + h && x < MID + h + 5 && y > MID - 6 && y < MID + 4)) continue;
      if (!p.place && this.rise(X, Z, h, 0) < -0.08) continue; const out = x < 0 || y < 0 || x >= S || y >= S, wood = Math.sin(x * 0.33 + 2) + Math.sin(y * 0.29 + x * 0.1) > 0.35, sand = !p.place && y > -8 && y - this.shore(x, h) < 2.2, big = 0.8 + rnd(x + 63, y + 61) * 0.6;
      if (rnd(x + 60, y + 60) < (p.place ? 0.2 : (out ? 0.24 : 0.14) + (wood ? 0.2 : 0)) && !sand) {
        if (p.place === 2) { if (v < 0.62) put('mesa', X, Z, 0.6 + v * 1.4, 0, 0); else put('cactus', X, Z, big, 4, 0.1); }
        else if (p.place === 1) { if (v < 0.16) put('rock', X, Z, 0.7 + v * 5, 0, 0); else if (v < 0.24) put('spruce', X, Z, big * 0.9, 0); else for (let k = 0; k < 3; k++) put('heather', X + rnd(x + k, y) - 0.5, Z + rnd(y + k, x) - 0.5, 0.9 + rnd(k, x + y) * 0.9, 3, 0.4); }
        else if (v < 0.26) put(winter ? 'bare' : 'oak', X, Z, big, 1); else if (v < 0.34) put('bush', X, Z, big, winter ? 0 : 1); else if (v < 0.4) put('rock', X, Z, 0.5 + big * 0.4, 0, 0); else put(v < 0.75 ? 'pine' : 'spruce', X, Z, big, 0);
      } else if (q !== 'low' && p.place < 2 && !sand) for (let k = 0; k < (q === 'high' ? 3 : 1); k++) if (rnd(x + k * 7, y + 90) < 0.6) put(p.place && k === 1 ? 'heather' : 'tuft', x + rnd(x + k, y + 31), y + rnd(y + k, x + 47), 0.8 + rnd(k, x * 3 + y) * 0.7, p.place && k === 1 ? 3 : 2, 6);
      else if (sand && rnd(x + 5, y + 8) < 0.12) put('rock', X, Z, 0.25 + v * 0.4, 0, 0);
    }
    for (const n in F) F[n].end();
  }

  // ── Rooms, paths and the fence ─────────────────────────────────
  private furnish(r: Room, x: number, y: number, p: Prison): void {
    const a = x - r.x, b = y - r.y, t = r.type, v = rnd(x, y), cx = x + 0.5, cz = y + 0.5, out = OPEN[t] ? 1 : 0, id = (x * 7 + y * 13) % 97;
    const F = (n: string, dx = 0, dz = 0, ry = 0, up = FL, c?: THREE.Color, s = 1) => this.kit[n].put(this.at(cx + dx, up, cz + dz, ry, s), c, undefined, id, out, 1);
    if ((r.burnt ?? 0) > 0.05 && rnd(x * 5 + 1, y * 3 + 2) < (r.burnt ?? 0) * 1.3) { if (v < 0.75) F('ash', 0, 0, v * 6); return; }
    switch (t) {
      case 'plant': if (b % 2 === 0) F(a === r.w - 1 && r.w > 2 ? 'tank' : 'generator', 0, 0, a === r.w - 1 ? Math.PI / 2 : 0); else if (a === 0 && b === r.h - 1) F('drums'); break;
      case 'pump': F(a % 2 ? 'motor' : 'well', 0, 0, b % 2 ? Math.PI : 0); break;
      case 'store': if (b % 2 === 0) F('sacks', 0, -0.15); else if (v < 0.22) F('crates', 0, 0.1, v * 4); else if (v > 0.86) F('drums', 0, 0.1); break;
      case 'cells': if (b % 2 === 0) F('bed', 0, 0, 0, FL, BLANKETS[Math.floor(v * 4)]); else if (a % 3 === 0) F('basin', 0, -0.36); break;
      case 'quiet': if (a % 2 === 0 && b % 2 === 0) F('pad'); break;
      case 'reception': if (b === 1) F(a === r.w - 1 ? 'scan' : 'desk'); else if (b === 0) { if (a % 2) F('shelf', 0, -0.2); } else if (b === r.h - 1 && a === 0) F('plant'); break;
      case 'kitchen': if (b === 0) F(a % 2 ? 'stove' : 'counter', 0, -0.08); else if (b % 2 === 0) F('prep'); break;
      case 'canteen': if (b % 2 === 1 && a % 3 !== 2) { F('mess'); if (v < 0.75) F('tray', -0.25, 0.06, v, 0.345 + FL); if (v > 0.3) F('tray', 0.22, -0.06, v * 3, 0.345 + FL); } break;
      case 'showers': if (b === 0) F('shower'); break;
      case 'yard': { const court = r.w > 5 && r.h > 5; if (court && !a && !b) { const L = r.w / 2 - 1.17; for (const s of [-1, 1]) this.kit.hoop.put(this.at(r.x + r.w / 2 + s * L, FL, r.y + r.h / 2, s > 0 ? Math.PI : 0), undefined, undefined, 0, 1, 1); } if (b === 0 && a % 3 === 1) F('bench', 0, -0.12); else if (a === 0 && b % 3 === 2) F('bench', -0.12, 0, Math.PI / 2); else if (!court && a === r.w - 1 && b === 1) F('bars', -0.1, 0, Math.PI / 2); break; }
      case 'workshop': if (b % 2 === 0) { if (a % 3 === 2) F('saw'); else { F('work'); F(r.makes ?? 'plates', 0.02, 0.02, 0, FL + 0.365, undefined, 0.9); } } else if (a === r.w - 1) F('crates', 0.05, 0); break;
      case 'classroom': if (b === 0) { if (a > 0 && a < r.w - 1) F('board', 0, 0.02); if (a === (r.w >> 1)) F('teach', 0, 0.28); } else F('pupil'); break;
      case 'counsel': if ((a + b) % 2 === 0) F('armchair', 0, 0, [0.5, -0.6, 2.6, -2.4][(a + b * 2) % 4], FL, SEATS[(a + b) % 3]); else if (b === 0) F('plant', 0.1, -0.15); else if (v < 0.4) F('floorlamp', 0.1, 0); break;
      case 'library': if (b % 3 === 0) F('books'); else if (a % 2) F('read'); else if (v < 0.3) F('armchair', 0, 0, v * 20, FL, SEATS[a % 3]); break;
      case 'clinic': if (b % 2 === 0) F(b === 0 && a === r.w - 1 && r.w > 2 ? 'cabinet' : 'ward'); break;
      case 'visiting': if (a % 2 === 0 && b % 2 === 0) F('visit'); else if (a === 1 && b === 1) F('toybox'); break;
      case 'staff': if (a === 0) F('sofa', -0.08, 0); else if (b === 0) F(a === 1 ? 'kettle' : 'lockers', 0, -0.06); else if (a === r.w - 1 && b === r.h - 1) F('plant', 0.15, 0.15); break;
      case 'chapel': if (b === 0) { if (a === r.w >> 1) { F('altar', 0, 0.12); F('glass', 0, 0.02, 0, FL - 0.12); } else if (a === 0 || a === r.w - 1) F('plant', 0, -0.1); } else if (a !== r.w >> 1 || r.w < 4) F('pew'); break;
      case 'gym': if ((a + b) % 3 === 0) F('press'); else if ((a + b) % 3 === 1 && b > 0) F('mat', 0, 0, 0, FL, MATS[a % 2]); else if (b === 0) F('rack'); else if (v < 0.6) F('bag'); break;
      case 'laundry': if (b === 0) F('washer'); else if ((a + b) % 2) F('basket', 0, 0, v * 6); break;
      case 'farm': if (a === r.w >> 1 && b === r.h >> 1) F('scarecrow', 0, 0, 0.6); if (p.season < 3) for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { const e = rnd(x * 3 + i, y * 3 + j); F(p.season === 0 ? 'sprout' : p.season === 1 ? 'crop' : e < 0.5 ? 'pumpkin' : 'crop', i * 0.32 - 0.32, j * 0.33 - 0.33, e * 6, FL, undefined, 0.75 + e * 0.4); } break;
      case 'kennel': if (b % 2 === 0) F('kennel'); break;
      case 'armory': if (b === 0) F('shields'); else if (a % 2 === 0) F('crates', 0, 0, v); break;
      case 'tower': if (!a && !b) F('tower', 0.5, 0.5); break;
    }
  }
  private build(p: Prison): void {
    const K = this.kit; for (const n in K) if (!LIVE.has(n)) K[n].begin(); this.floors.begin(); this.walls.begin(); this.wires.begin(); this.lamps = [];
    const put = (n: string, x: number, y: number, z: number, ry = 0, out = 1, s = 1) => K[n].put(this.at(x, y, z, ry, s), undefined, undefined, (x * 7 + z * 3) | 0, out, 1), low = this.stage.quality === 'low';
    for (const r of p.rooms) {
      const open = !!OPEN[r.type], q = ROOMS[r.type], cx = r.x + r.w / 2, cz = r.y + r.h / 2, char = Math.min(0.88, (r.burnt ?? 0) * 1.25), soot = hex(0x26211e), tint = hex(q.floor).lerp(soot, char), wing = wingOf(p, r), upper = PLASTER.clone().lerp(hex(q.floor), 0.14).lerp(soot, char * 0.75), lower = (wing ? hex(wing.color) : hex(q.floor)).multiplyScalar(wing ? 0.8 : 0.62).lerp(soot, char * 0.8), T = 0.14, door = (x: number, y: number, k: number) => r.doors.includes((y * S + x) * 4 + k);
      this.floors.put(this.at(cx, FL, cz, 0, r.w, 0.3, r.h), tint, undefined, UNDER[r.type] ?? 0, r.w, r.h, open ? 1 : 0);
      for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) this.furnish(r, x, y, p);
      if (r.type === 'tower') continue; const bars = r.type === 'cells' || r.type === 'quiet' || r.type === 'reception' || r.type === 'armory';
      // Each side in turn: north, south, west, east. Back walls stand tall; front walls are cut low so you can see in.
      for (let k = 0; k < 4; k++) {
        const flat = k < 2, n = flat ? r.w : r.h, tall = k === 0 || k === 2, ry = flat ? 0 : Math.PI / 2, line = k === 0 ? r.y + T / 2 : k === 1 ? r.y + r.h - T / 2 : k === 2 ? r.x + T / 2 : r.x + r.w - T / 2, at = (i: number): [number, number] => (flat ? [r.x + i, line] : [line, r.y + i]); let from = 0;
        const run = (to: number) => { if (to <= from) return; const [X, Z] = at((from + to) / 2); this.walls.put(this.at(X, 0, Z, 0, flat ? to - from : T, tall ? TALL : SHORT, flat ? T : to - from), upper, lower, k === 2 ? -1 : k === 3 ? 1 : 0, k === 0 ? -1 : k === 1 ? 1 : 0, 1, 0); };
        for (let i = 0; i < n; i++) {
          const gap = door(flat ? r.x + i : k === 2 ? r.x : r.x + r.w - 1, flat ? (k === 0 ? r.y : r.y + r.h - 1) : r.y + i, k), [X, Z] = at(i + 0.5);
          if (open) { if (!gap) put('rail', X, 0, Z, ry); continue; } if (gap) { run(i); from = i + 1; put(tall ? 'door' : 'gap', X, 0, Z, ry, 0); } else if (tall && i % 2 === 1) K[bars ? 'barred' : 'window'].put(this.at(X, 0, Z, k === 2 ? Math.PI / 2 : 0, 1, 1, 2.95), undefined, undefined, i, 0, 1);
        }
        if (!open) run(n);
      }
      if (!open && p.has('extinguishers')) put('extinguisher', r.x + 0.2, 0, r.y + 0.2, 0, 0);
      if (!open && p.has('cameras')) put('camera', r.x + 0.16, 0.78, r.y + 0.16, 0, 0);
      if (!this.known.has(r.id) && !this.still) for (let i = 0; i < 26; i++) { const e = Math.random(); this.puffs.add({ x: r.x + (i % 2 ? e * r.w : i % 4 ? 0 : r.w), y: 0.1, z: r.y + (i % 2 ? (i % 4 > 1 ? 0 : r.h) : e * r.h), vx: (Math.random() - 0.5) * 0.8, vy: 0.3 + Math.random() * 0.3, vz: (Math.random() - 0.5) * 0.8, life: 1.1 + Math.random() * 0.6, size: 0.4, grow: 1.8, c: hex(0xc9b79a), alpha: 0.55, drag: 1.5 }); }
    }
    this.known = new Set(p.rooms.map((r) => r.id));
    // Tunnels somebody has told you about, and the holes left by the ones nobody did.
    for (const d of p.digs) if (d.known) d.tiles.slice(0, Math.ceil(d.done) + 1).forEach((i, k) => put(k ? 'mound' : 'hole', i % S + 0.5, k ? 0.01 : FL, ((i / S) | 0) + 0.5, k ? i * 1.7 : 0.4, 1, k ? 0.72 : 1));
    for (const i of p.holes) put('hole', i % S + 0.5, 0.02, ((i / S) | 0) + 0.5, i);
    // Lamp posts on open ground beside the paths.
    for (let i = 0; i < N; i++) if (p.path[i]) { const x = i % S, y = (i / S) | 0; if ((x + y * 2) % 7) continue; for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { const a = x + dx, b = y + dy; if (!p.inside(a, b) || p.path[b * S + a] || p.roomAt(a, b)) continue; const X = a + 0.5 - dx * 0.34, Z = b + 0.5 - dy * 0.34; put('lamp', X, 0, Z); this.lamps.push([X, Z]); break; } }
    // The fence, the gate and what stands outside.
    const h = p.half, a = MID - h, z = MID + h;
    for (let n = 0; n <= (p.fence === 1 ? 1 : 0); n++) { const o = n * 0.5, L = h * 2; for (const [x0, z0, dx, dz, turn, s] of [[a, a - o, 1, 0, Math.PI, 0], [a, z + o, 1, 0, 0, 1], [a - o, a, 0, 1, -Math.PI / 2, 0], [z + o, a, 0, 1, Math.PI / 2, 0]]) for (let i = 0; i < L; i++) { const X = x0 + dx * (i + 0.5), Z = z0 + dz * (i + 0.5); if (s && x0 + i === MID) continue; if (p.fence === 2) { put('stone', X, 0, Z, turn); continue; } this.wires.put(this.at(X, 0.04, Z, turn, 1, 1.02, 1)); if (!low) put('wire', X, 0, Z, turn); if (i % 2 === 0) put('post', x0 + dx * i, 0, z0 + dz * i, turn); } }
    put('gate', MID + 0.5, 0, z + 0.05); put('hut', MID + 2.4, 0, z + 1.4); this.lamps.push([MID - 0.3, z + 0.2], [MID + 1.3, z + 0.2], [MID + 2.4, z + 1.4]);
    if (p.has('solar')) for (let i = 0; i < 6; i++) put('solar', z + 1.6 + (i % 2) * 1.15, 0, MID - 4 + (i >> 1) * 1.3);
    if (!p.place) { const x = 10; put('jetty', x, -LAKE - 0.02, this.shore(x, h) + 0.5); }
    for (const n in K) if (!LIVE.has(n)) K[n].end(); this.floors.end(); this.walls.end(); this.wires.end(); this.chart(p);
  }
  /** The ground's map: paving, mown grass, and what stands on it. */
  private chart(p: Prison): void {
    const d = this.mapTex.image.data as Uint8Array, on = new Float32Array(MAP * MAP), stood = new Float32Array(MAP * MAP), at = (x: number, y: number) => y * S + x;
    for (let y = 0; y < MAP; y++) for (let x = 0; x < MAP; x++) { const X = x >> 2, Y = y >> 2, r = p.grid[at(X, Y)]; on[y * MAP + x] = p.path[at(X, Y)] ? 1 : 0; stood[y * MAP + x] = r >= 0 ? 1 : 0; }
    const soft = (s: Float32Array, n: number) => { const o = new Float32Array(s.length), t = new Float32Array(s.length); for (let y = 0; y < MAP; y++) for (let x = 0; x < MAP; x++) { let v = 0; for (let k = -n; k <= n; k++) v += s[y * MAP + clamp(x + k, 0, MAP - 1)]; t[y * MAP + x] = v / (n * 2 + 1); } for (let y = 0; y < MAP; y++) for (let x = 0; x < MAP; x++) { let v = 0; for (let k = -n; k <= n; k++) v += t[clamp(y + k, 0, MAP - 1) * MAP + x]; o[y * MAP + x] = v / (n * 2 + 1); } return o; };
    const a = soft(on, 1), b = soft(stood, 2); for (let i = 0; i < MAP * MAP; i++) { const x = (i % MAP) >> 2, y = Math.floor(i / MAP) >> 2; d.set([a[i] * 255, p.inside(x, y) ? 255 : 0, b[i] * 255, 255], i * 4); } this.mapTex.needsUpdate = true;
  }
  /** Where lamplight falls. Walls keep it in, or out. */
  private lamplight(p: Prison): void {
    const d = this.litTex.image.data as Uint8Array, v = new Float32Array(MAP * MAP);
    for (const r of p.rooms) if (!OPEN[r.type]) { const on = r.dark ? (p.has('backup') ? 0.1 : 0) : shut(r) ? 0 : r.type === 'cells' && p.planFor({ cell: r.id, level: 0 } as Inmate)[p.hour] === 'sleep' ? 0.12 : 0.62, cx = (r.x + r.w / 2) * 4, cy = (r.y + r.h / 2) * 4, far = Math.max(r.w, r.h) * 2.6; for (let y = r.y * 4; y < (r.y + r.h) * 4; y++) for (let x = r.x * 4; x < (r.x + r.w) * 4; x++) v[y * MAP + x] = on * (1 - 0.5 * Math.min(1, Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / far)); if (on > 0.2) for (const c of r.doors) { const k = c % 4, i = c >> 2, x = (i % S + 0.5 + [0, 0, -0.9, 0.9][k]) * 4, y = (((i / S) | 0) + 0.5 + [-0.9, 0.9, 0, 0][k]) * 4; for (let b = -5; b <= 5; b++) for (let a = -5; a <= 5; a++) { const X = Math.floor(x + a), Y = Math.floor(y + b); if (X >= 0 && Y >= 0 && X < MAP && Y < MAP && p.grid[(Y >> 2) * S + (X >> 2)] < 0) v[Y * MAP + X] += 0.4 * Math.max(0, 1 - Math.hypot(a, b) / 5); } } }
    if (!p.black) for (const [lx, lz] of this.lamps) { const R = 14, x = Math.floor(lx * 4), y = Math.floor(lz * 4); for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) { const X = x + a, Y = y + b, e = 1 - Math.hypot(a, b) / R; if (e <= 0 || X < 0 || Y < 0 || X >= MAP || Y >= MAP) continue; const r = p.grid[(Y >> 2) * S + (X >> 2)], q = r >= 0 ? p.room(r) : undefined; if (q && !OPEN[q.type]) continue; v[Y * MAP + X] += e * e * 0.95; } }
    for (let i = 0; i < MAP * MAP; i++) { const q = Math.min(255, v[i] * 235); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = q; d[i * 4 + 3] = 255; }
    for (const f of p.fires) { const R = 20, x = f.x * 4 + 2, y = f.y * 4 + 2, k = 0.35 + f.size / 110 + Math.random() * 0.12; for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) { const X = x + a, Y = y + b, e = 1 - Math.hypot(a, b) / R; if (e <= 0 || X < 0 || Y < 0 || X >= MAP || Y >= MAP) continue; const i = (Y * MAP + X) * 4, w = e * e * k * 255; d[i] = Math.min(255, d[i] + w); d[i + 1] = Math.min(255, d[i + 1] + w * 0.62); d[i + 2] = Math.min(255, d[i + 2] + w * 0.25); } } this.litTex.needsUpdate = true;
  }
  /** Tint rooms or ground by what the chosen view is about. */
  private overlay(p: Prison, map: View): void {
    this.stage.shared.uView.value = map ? 1 : 0; if (!map) return; const d = this.tintTex.image.data as Uint8Array, c = new THREE.Color(), set = (x: number, y: number, v: number, a = 235) => { c.setHSL((130 - 130 * clamp(v, 0, 1)) / 360, 0.75, 0.42, THREE.LinearSRGBColorSpace); d.set([c.r * 255, c.g * 255, c.b * 255, a], (y * S + x) * 4); }; d.fill(0);
    if (map === 'wings') { for (const r of p.rooms) { const w = wingOf(p, r); if (w) c.copy(hex(w.color)); for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) d.set(w ? [c.r * 255, c.g * 255, c.b * 255, 235] : r.type === 'cells' ? [120, 118, 112, 200] : [70, 80, 90, 130], (y * S + x) * 4); } this.tintTex.needsUpdate = true; return; }
    if (map === 'power') { const all = draw(p, p.hour)[2]; for (const r of p.rooms) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (r.dark) d.set([12, 14, 22, 250], (y * S + x) * 4); else set(x, y, (all.get(r.id) ?? 0) / (r.w * r.h) * 1.3); this.tintTex.needsUpdate = true; return; }
    if (map === 'cover') { const T = p.rooms.filter((r) => r.type === 'tower'); for (let i = 0; i < N; i++) { const x = i % S, y = (i / S) | 0; if (p.inside(x, y)) set(x, y, 1 - Math.max(p.seen[i] * 1.4, T.some((r) => Math.hypot(r.x + 1 - x, r.y + 1 - y) < 11) ? 0.75 : 0), 200); } }
    else for (const r of p.rooms) { const l = map === 'anger' ? p.inmates.filter((i) => i.room === r.id) : [], v = map === 'goods' ? (p.heat[r.id]?.goods ?? 0) / 4 : l.length ? (l.reduce((q, i) => q + i.anger, 0) / l.length - 20) / 45 + (p.heat[r.id]?.fights ?? 0) * 0.05 : -1; for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (v >= 0) set(x, y, v); else d.set([70, 80, 90, 160], (y * S + x) * 4); }
    this.tintTex.needsUpdate = true;
  }

  // ── People ─────────────────────────────────────────────────────
  /** Where somebody settles on their tile so they use the furniture rather than stand in it: offset, facing and whether they sit. */
  private settle(p: Person, r: Room, staff: boolean): [number, number, number, number] | null {
    const a = p.x - r.x, b = p.y - r.y, odd = p.id % 2, back = Math.PI;
    switch (r.type) {
      case 'cells': return b % 2 === 0 ? [((p.id * 3) % 5 - 2) * 0.1, 0.36, 0, 0] : null;
      case 'canteen': return b % 2 === 1 && a % 3 !== 2 ? [((p.id * 3) % 5 - 2) * 0.13, odd ? 0.36 : -0.36, odd ? back : 0, 1] : null;
      case 'classroom': return b === 0 ? [0.1, 0.02, 0, 0] : staff ? null : [0, 0.24, back, 1];
      case 'workshop': return b % 2 === 0 ? [0, 0.4, back, 0] : null;
      case 'kitchen': return b === 0 ? [0, 0.4, back, 0] : b % 2 === 0 ? [0, 0.42, back, 0] : null;
      case 'laundry': return b === 0 ? [0, 0.4, back, 0] : null;
      case 'library': return b % 3 === 0 ? [0, 0.22, back, 0] : a % 2 ? [odd ? 0.4 : -0.4, 0, odd ? -back / 2 : back / 2, 0] : null;
      case 'visiting': return a % 2 === 0 && b % 2 === 0 ? [0, odd ? 0.36 : -0.36, odd ? back : 0, 1] : null;
      case 'chapel': return b > 0 && (a !== r.w >> 1 || r.w < 4) ? [((p.id * 3) % 5 - 2) * 0.12, 0, back, 1] : null;
      case 'counsel': return (a + b) % 2 === 0 ? [0, 0.04, [0.5, -0.6, 2.6, -2.4][(a + b * 2) % 4], 1] : null;
      case 'staff': return a === 0 ? [0, odd ? 0.18 : -0.18, back / 2, 1] : null;
      case 'reception': return b === 1 && a < r.w - 1 ? [0, staff ? -0.36 : 0.4, staff ? 0 : back, 0] : null;
      case 'clinic': return b % 2 === 0 ? [staff ? 0 : 0.1, 0.32, staff ? back : 0, 0] : null;
      case 'gym': return (a + b) % 3 === 0 ? [0, 0.38, back, 0] : null;
      default: return null;
    }
  }
  private crowd(p: Prison, now: number, dt: number, f: number, close: boolean, pick?: Person): void {
    const F = this.folk; for (const n in F) F[n].begin(); this.kit.ring.begin(); const mark = Math.floor(now);
    const one = (who: Person, coat: string, dress: string) => {
      const i = who as Inmate, inmate = dress === 'inmate', asleep = inmate && i.state === 'ok' && i.goal === i.cell && i.room === i.cell && i.spot >= 0 && i.x === i.spot % S && i.y === ((i.spot / S) | 0) && p.hourFor(i) === 'sleep';
      const x = who.px + (who.x - who.px) * f, z = who.py + (who.y - who.py) * f, wild = inmate && i.state !== 'ok'; let b = this.bodies.get(who.id); if (!b) { b = { x: x + 0.5, z: z + 0.5, y: 0, a: YAW + (rnd(who.id, 3) - 0.5) * 2, step: who.id, go: 0, ox: 0, oz: 0, sit: 0, seen: 0 }; this.bodies.set(who.id, b); }
      const r = p.room(who.room), moving = Math.hypot(who.x - who.px, who.y - who.py) > 0.03, e = 1 - Math.exp(-dt * 9), at = !moving && !wild && r && !asleep ? this.settle(who, r, !inmate) : null, j = asleep ? 0 : at ? 0.012 : 0.045;
      const ox = (at?.[0] ?? 0) + ((who.id * 37) % 11 - 5) * j, oz = (at?.[1] ?? 0) + ((who.id * 53) % 11 - 5) * j; b.ox += (ox - b.ox) * e; b.oz += (oz - b.oz) * e; b.sit += ((at?.[3] ?? 0) - b.sit) * e;
      const nx = x + 0.5 + b.ox, nz = z + 0.5 + b.oz, dx = nx - b.x, dz = nz - b.z, far = Math.hypot(dx, dz), going = far > dt * 0.25 && far < 3; b.x = nx; b.z = nz; b.seen = mark; if (going) b.step += Math.min(0.55, far * 9); b.go += ((going ? 1 : 0) - b.go) * e;
      const want = going ? Math.atan2(dx, dz) : at ? at[2] : null; if (want !== null) { let t = want - b.a; t = Math.atan2(Math.sin(t), Math.cos(t)); b.a += t * (1 - Math.exp(-dt * 12)); } if (wild && i.state === 'fight') { const q = p.inmates.find((w) => w.id === i.foe), c = q && this.bodies.get(q.id); if (c) b.a = Math.atan2(c.x - b.x, c.z - b.z) + Math.sin(now / 120 + who.id) * 0.3; }
      const inside = r && (r.type !== 'yard' && r.type !== 'farm'); b.y = (inside ? FL : r ? FL : 0) - b.sit * 0.1; const skin = SKIN[(who.id * 7) % 5], hair = (who.id * 13) % 5, up = wild && i.state !== 'run' ? 1 : 0, s = 1.12;
      if (asleep) F.sleeper.put(this.at(x + 0.5, FL, z + 0.5), hex(coat), skin, 0, 0, 0, hair);
      else F[dress].put(this.at(b.x, b.y + Math.abs(Math.cos(b.step)) * 0.018 * b.go + (up ? Math.abs(Math.sin(now / 130 + who.id)) * 0.06 : 0), b.z, b.a, s), hex(coat), skin, up ? now / 90 + who.id : b.step, Math.max(b.go * (1 - b.sit), 0), up, hair);
      if ((who as Worker).dog && !inmate && dress === 'officer') F.dog.put(this.at(b.x + Math.cos(b.a) * 0.3, b.y, b.z - Math.sin(b.a) * 0.3, b.a, 1.05), undefined, undefined, b.step * 1.3, b.go, 0, 0);
      if (pick === who) this.kit.ring.put(this.at(b.x, b.y + 0.02, b.z, 0, 1 + Math.sin(now / 250) * 0.06), undefined, undefined, 0, 0, 1);
      if (wild && close && Math.random() < dt * 5) this.puffs.add({ x: b.x, y: 0.1, z: b.z, vx: (Math.random() - 0.5) * 0.4, vy: 0.2, vz: (Math.random() - 0.5) * 0.4, life: 0.8, size: 0.25, grow: 1.5, c: hex(0xbfae92), alpha: 0.5 });
    };
    for (const i of p.inmates) one(i, LEVELS[i.level].coat, 'inmate'); for (const w of p.workers) if (!w.away) one(w, STAFF[w.type].coat, DRESS[w.type]); for (const q of p.guests) one(q, q.kind === 'fire' ? '#e0a42a' : q.coat, q.kind === 'fire' ? 'officer' : 'guest');
    for (const n in F) F[n].end(); this.kit.ring.end(); for (const [id, b] of this.bodies) if (b.seen !== mark) this.bodies.delete(id);
  }

  // ── Hour, season and weather ───────────────────────────────────
  private light(p: Prison, dt: number, map: View): void {
    const St = this.stage, sh = St.shared, h = (p.t / TICKS) % 24, k = 1 - Math.exp(-dt * 2.2), jump = this.stale ? 1 : k, w = weather(p.t), sky = map ? 0 : w.wet; for (let n = 0; n < 4; n++) { const a = 'xyzw'[n] as 'x', v = p.season === n ? 1 : 0; this.season[a] += (v - this.season[a]) * jump; }
    const day = smooth(4.8, 7.2, h) * smooth(21, 18.4, h), gold = map ? 0 : Math.max(0, 1 - Math.abs(h - 6.9) / 1.6, 1 - Math.abs(h - 18.4) / 1.9) * day; this.night += ((map ? 0 : 1 - day) - this.night) * jump; this.white += ((p.season === 3 ? 0.62 : 0) - this.white) * jump; this.wet += ((w.snow ? 0 : sky) - this.wet) * jump; this.power += ((p.black ? 0 : 1) - this.power) * jump;
    const night = this.night, lit = 1 - night, dull = sky * 0.55, az = 1.35 - (h - 6) / 13 * 2.9, el = 0.44 + 0.55 * Math.sin(clamp((h - 5.5) / 14, 0, 1) * Math.PI), dir = new V(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)); if (map) dir.set(-0.25, 0.85, 0.45).normalize(); if (night > 0.5) dir.set(-0.5, 0.74, 0.35).normalize();
    sh.uNight.value = smooth(0.3, 0.9, night) + dull * 0.3 * lit; sh.uSnow.value = this.white; sh.uWet.value = this.wet; sh.uPower.value = this.power; sh.uPlace.value = p.place; sh.uGate.value = MID + p.half; (sh.uLampCol.value as THREE.Color).setRGB(1, 0.66, 0.32).multiplyScalar(1.15);
    const S1 = St.sun; S1.color.copy(mix(0xfff1da, 0xff9850, gold)); if (night > 0.5) S1.color.set(0xa9c0f2); S1.intensity = (night > 0.5 ? 1.15 * smooth(0.5, 0.95, night) : 2.65 * smooth(0.5, 0.95, lit)) * (1 - dull); St.hemi.color.copy(mix(0x4a6092, 0xd2e6ff, lit)); St.hemi.groundColor.copy(mix(0x242c3c, 0x8f8062, lit)); St.hemi.intensity = 0.95 - 0.1 * lit;
    const warm = p.place === 2, top = mix(0x0c1530, warm ? 0x86b4d4 : 0x8fb6cc, lit).lerp(hex(0x9a86a8), gold * 0.5), hz = mix(0x24304f, warm ? 0xf0dcc0 : 0xdfe4dc, lit).lerp(hex(0xffb27a), gold * 0.75).lerp(hex(lit > 0.5 ? 0x8b969b : 0x222a38), dull), u = (this.sky.material as THREE.ShaderMaterial).uniforms; u.uTop.value.copy(top.lerp(hz, dull * 0.8)); u.uLow.value.copy(hz); u.uAspect.value = St.w / St.h;
    const d = St.cam.position.distanceTo(new V(this.cam.x, 0.2, this.cam.y)), fog = St.scene.fog as THREE.Fog; fog.color.copy(hz); fog.near = d * (1.15 - sky * 0.3); fog.far = d * (4 - sky * 1.6) + 30; St.renderer.toneMappingExposure = 0.98 + night * 0.25; const env = lit * 3 + gold + dull * 2; if (Math.abs(this.envAt - env) > 0.14 || this.envAt < 0) { this.envAt = env; St.light(top.clone().multiplyScalar(0.95), hz.clone().multiplyScalar(0.9), mix(0x0a0d14, 0x4c4632, lit), S1.color.clone().multiplyScalar(night > 0.5 ? 1.5 : 4 * (1 - dull)), dir); }
    const span = clamp(St.h / (this.cam.z * UNIT) * 0.8 + 3, 6, 42), sc = S1.shadow.camera, step = span / 20, tx = Math.round((this.cam.x - span * 0.1) / step) * step, tz = Math.round((this.cam.y - span * 0.1) / step) * step; S1.position.set(tx, 0, tz).addScaledVector(dir, 80); S1.target.position.set(tx, 0, tz); const wide = span * Math.max(1, St.w / St.h * 0.75); if (sc.right !== wide || sc.top !== span) { sc.left = -wide; sc.right = wide; sc.top = span; sc.bottom = -span; sc.near = 5; sc.far = 170; sc.updateProjectionMatrix(); } S1.shadow.normalBias = span * 0.0014;
    const L = St.lens.uniforms; L.uBlur.value = St.quality === 'high' && !map ? 0.6 * smooth(0.8, 2.2, this.cam.z) : 0; L.uDark.value = 0.32; L.uSat.value = 1.12; L.uLow.value.set(night > 0.5 ? 0x9fb4ff : 0xf0f2ff); L.uHigh.value.set(0xfffaf0);
    for (const [o, a] of [[this.rain, w.snow ? 0 : sky], [this.snow, w.snow ? sky : 0]] as const) { o.visible = a > 0.03; if (o.visible) { const U = (o.material as THREE.ShaderMaterial).uniforms; U.uA.value = a * (0.45 + 0.55 * lit); if (U.uSize) U.uSize.value = 5 * St.renderer.getPixelRatio(); const r = d * 0.42; o.scale.set(r, r * 1.2, r); o.position.set(this.cam.x, 0, this.cam.y); } }
    this.puffs.mat.uniforms.uSun.value.copy(mix(0x2a3350, 0xffffff, lit)).lerp(hex(0xffb27a), gold * 0.4); this.puffs.mat.uniforms.uShade.value.copy(mix(0x0f1424, 0x7d8796, lit));
    // Searchlights sweep the ground around each lookout.
    const spots = sh.uSpot.value as THREE.Vector4[], K = this.kit.beacon.begin(), T = p.rooms.filter((r) => r.type === 'tower'), glare = smooth(0.35, 0.8, night); let n = 0; for (const s of spots) s.w = 0;
    for (const r of T) { const on = r.dark ? 0 : glare, a = St.time * 0.42 + r.id * 1.7, X = r.x + 1, Z = r.y + 1, Y = 2.86, reach = 5.4 + Math.sin(St.time * 0.23 + r.id) * 1.6, ex = X + Math.cos(a) * reach, ez = Z + Math.sin(a) * reach; K.put(this.at(X, Y, Z, -a), undefined, undefined, 0, 1, on > 0.02 ? 1 : 0); if (on > 0.02 && n < SPOTS) { spots[n].set(ex, ez, 1.7, on); const v = new V(ex - X, -Y, ez - Z), len = v.length(); this.beams.setMatrixAt(n++, this.m.compose(this.pos.set(X, Y + 0.05, Z), this.q.setFromUnitVectors(new V(0, 0, 1), v.normalize()), this.scl.set(1.3, 1.3, len))); } } K.end(); this.beams.count = n; this.beams.visible = n > 0; if (n) this.beams.instanceMatrix.needsUpdate = true; (this.beams.material as THREE.ShaderMaterial).uniforms.uA.value = glare;
  }
  /** The bus comes up the road before eight, waits, turns and leaves by nine. Boats, gulls, steam and riot smoke are here too. */
  private life(p: Prison, dt: number, still: boolean): void {
    const t = this.stage.time, h = (p.t / TICKS) % 24, since = (p.t - p.bus) / TICKS, near = MID + p.half + 2.3, B = this.kit.bus.begin(); let k = 0, away = 0; if (p.coming.length && h >= 7 && h < 8) k = Math.min(1, (h - 7) / 0.8); else if (since >= 0 && since < 0.6) k = 1; else if (since >= 0.6 && since < 1.4) { away = smooth(0.6, 0.72, since); k = 1 - Math.max(0, since - 0.68) / 0.72; }
    if (k > 0) B.put(this.at(MID + 0.5, 0.01, near + (1 - k * k * (3 - 2 * k)) * (S + PAD - 1.6 - near), away * Math.PI), undefined, undefined, 0, 1, 1); B.end();
    // The delivery truck comes at ten and the fire engine when it is called: up the road, a wait, and away again.
    const visit = (n: string, since: number, early: number, wait: number, side: number) => { const F = this.kit[n].begin(); if (since > -early && since < wait + 0.75) { const j = since < 0 ? 1 + since / early : since < wait ? 1 : 1 - (since - wait) / 0.75, back = since < wait ? 0 : smooth(wait, wait + 0.12, since); F.put(this.at(MID + 0.5 + side, 0.01, near + (1 - j * j * (3 - 2 * j)) * (S + PAD - 1.6 - near), back * Math.PI), undefined, undefined, 0, 1, 1); } F.end(); };
    const next = p.hour === 9 && p.t - p.truck > 12 * TICKS && p.order > 0 && !p.spell('closed') && p.truck > 0 ? h - 10 : 99; visit('truck', p.truck > 0 && p.t - p.truck < 5 * TICKS ? (p.t - p.truck) / TICKS : next, 0.6, [0.5, 1, 3][p.check], -1.25); visit('engine', p.fires.length && p.engine > 0 ? Math.min(0.4, (p.t - p.engine) / TICKS) : (p.t - p.engine) / TICKS, 0.42, 0.5, 1.3);
    const lake = !p.place, O = this.kit.boat.begin(), Q = this.kit.gull.begin(); if (lake) { const z = this.shore(10, p.half) - 1.4; for (const [x, zz, a] of [[10.75, z, 1.5], [26 + Math.sin(t * 0.05) * 9, z - 4.5, Math.cos(t * 0.05) > 0 ? Math.PI : 0]]) { this.at(x, -LAKE - 0.05 + Math.sin(t * 1.2 + x) * 0.012, zz, a, 1.3); O.put(this.m, undefined, undefined, 0, 1, 0); } for (let g = 0; g < 9; g++) { const a = t * (0.2 + (g % 4) * 0.03) + g * 2.3, r = 2.4 + (g % 3), x = 6 + g * 4.6 + Math.sin(t * 0.06 + g) * 3; this.at(x + Math.cos(a) * r, 3 + (g % 3) * 0.6 + Math.sin(a * 2) * 0.3, 1.5 + Math.sin(a) * r, -a - Math.PI / 2, 1.1); this.m.multiply(new THREE.Matrix4().makeRotationX(0.3)).multiply(new THREE.Matrix4().makeScale(1, 1, 0.75 + 0.3 * Math.abs(Math.sin(t * 5 + g)))); Q.put(this.m, undefined, undefined, 0, 1, 0); } } O.end(); Q.end();
    this.emit += dt; if (this.emit < 0.12 || still) return; const el = this.emit; this.emit = 0; const see = (x: number, z: number) => { const v = this.stage.h / (this.cam.z * UNIT); return Math.hypot(x - this.cam.x, z - this.cam.y) < v * Math.max(1, this.stage.w / this.stage.h); }; const busy = new Map<number, number>(), mad = new Map<number, number>(); for (const i of p.inmates) { if (i.room >= 0) busy.set(i.room, (busy.get(i.room) ?? 0) + 1); if (i.state === 'riot' && i.room >= 0) mad.set(i.room, (mad.get(i.room) ?? 0) + 1); }
    for (const f of p.fires) { if (!see(f.x, f.y)) continue; const s = 0.35 + f.size / 80; for (let n = 0; n < 2 + f.size / 30; n++) this.puffs.add({ x: f.x + 0.5 + (Math.random() - 0.5) * 0.8, y: 0.08 + Math.random() * 0.15, z: f.y + 0.5 + (Math.random() - 0.5) * 0.8, vx: 0.06, vy: 0.45 + s * 0.35, life: 0.65 + s * 0.2, size: 0.26 * s + 0.1, grow: 0.5, c: hex(0x2b2624), alpha: 0.92, heat: 1.35 }); if (Math.random() < 0.8) this.puffs.add({ x: f.x + 0.5, y: 0.7 + s * 0.3, z: f.y + 0.5, vx: 0.22, vy: 0.75, vz: -0.08, life: 4, size: 0.4 * s + 0.15, grow: 2.8, c: hex(0x35302d), alpha: 0.6 }); }
    for (const g of p.guests) if (g.kind === 'fire' && p.fires.length) { const f = p.fires.reduce((a, b) => (Math.hypot(a.x - g.x, a.y - g.y) <= Math.hypot(b.x - g.x, b.y - g.y) ? a : b)), dx = f.x - g.x, dz = f.y - g.y; if (Math.hypot(dx, dz) < 3.4) for (let n = 0; n < 4; n++) this.puffs.add({ x: g.x + 0.5, y: 0.42, z: g.y + 0.5, vx: dx * 1.7 + (Math.random() - 0.5) * 0.3, vy: 0.5 + Math.random() * 0.3, vz: dz * 1.7 + (Math.random() - 0.5) * 0.3, life: 0.6, size: 0.12, grow: 0.7, c: hex(0xd5ecf6), alpha: 0.65 }); }
    for (const r of p.rooms) {
      if (r.type === 'plant' && p.load.own > 0 && !r.fuse && !shut(r) && see(r.x, r.y) && Math.random() < 0.5) this.puffs.add({ x: r.x + 0.36 + Math.floor(Math.random() * Math.max(1, r.w - 1)), y: 0.9, z: r.y + 0.74, vx: 0.18, vy: 0.5, life: 2.4, size: 0.16, grow: 1.9, c: hex(0x6d6a68), alpha: 0.4 });
      if (!see(r.x + r.w / 2, r.y + r.h / 2)) continue; const cook = r.type === 'kitchen' && p.workers.some((w) => w.room === r.id), wash = r.type === 'showers' && (busy.get(r.id) ?? 0) > 0;
      if (cook || wash) for (let a = 0; a < r.w; a++) if ((wash || a % 2) && Math.random() < el * 2.4) this.puffs.add({ x: r.x + a + 0.3 + Math.random() * 0.4, y: wash ? 0.4 : 0.55, z: r.y + 0.35 + Math.random() * 0.3, vx: 0.03, vy: 0.22, life: 1.9, size: 0.26, grow: 1.7, c: hex(0xe8edf0), alpha: 0.26, spin: 0.3 });
      if (mad.has(r.id)) { const x = r.x + 0.5 + (r.id * 7 % Math.max(1, r.w - 1)), z = r.y + 0.5 + (r.id * 3 % Math.max(1, r.h - 1)); for (let n = 0; n < 3; n++) this.puffs.add({ x: x + Math.random() * 0.4 - 0.2, y: 0.12 + Math.random() * 0.2, z: z + Math.random() * 0.4 - 0.2, vx: 0.05, vy: 0.5, life: 0.8, size: 0.34, grow: 0.5, c: hex(0x2b2624), alpha: 0.9, heat: 1.3 }); this.puffs.add({ x, y: 0.7, z, vx: 0.2, vy: 0.6, vz: -0.05, life: 3.4, size: 0.42, grow: 2.6, c: hex(0x3a3532), alpha: 0.6 }); }
    }
  }

  // ── Names and marks over the picture ───────────────────────────
  private marks(p: Prison, now: number, ghost: Ghost | null, pick: { person?: Person; room?: Room }, plans: boolean, route: number[]): void {
    const g = this.g, c = this.over, St = this.stage, d = Math.min(2, devicePixelRatio || 1), W = Math.round(St.w * d), H = Math.round(St.h * d), z = this.cam.z; if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, St.w, St.h);
    const rect = (x: number, y: number, w: number, h: number) => { g.beginPath(); for (const [a, b] of [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]) g.lineTo(...this.project(a, 0.06, b)); g.closePath(); };
    if (pick.room) { const r = pick.room; rect(r.x, r.y, r.w, r.h); g.strokeStyle = 'rgba(255,205,90,.3)'; g.lineWidth = 7; g.lineJoin = 'round'; g.stroke(); g.strokeStyle = '#ffd060'; g.lineWidth = 2.4; g.stroke(); }
    if (ghost) { rect(ghost.x, ghost.y, ghost.w, ghost.h); g.fillStyle = ghost.ok ? 'rgba(110,225,190,.42)' : 'rgba(235,85,65,.45)'; g.fill(); g.strokeStyle = ghost.ok ? '#8ff0cf' : '#ff9a84'; g.lineWidth = 2; g.stroke(); }
    const s = clamp(z, 0.75, 1.9);
    for (const i of p.inmates) { const b = this.bodies.get(i.id); if (!b || (i.state === 'ok' && !i.star && !(i.sick > 0 && z > 0.8))) continue; const [X, Y] = this.project(b.x, b.y + 0.92, b.z);
      if (i.state !== 'ok') { const y = Y - 5 * s + Math.sin(now / 110 + i.id) * 2 * s; g.fillStyle = i.state === 'run' ? '#f2b83e' : '#dd3f2c'; g.beginPath(); g.arc(X, y, 6 * s, 0, 7); g.fill(); g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 1.2; g.stroke(); g.fillStyle = '#fff'; g.fillRect(X - 1.1 * s, y - 3.8 * s, 2.2 * s, 4.6 * s); g.fillRect(X - 1.1 * s, y + 1.7 * s, 2.2 * s, 2 * s); }
      else if (i.star) { g.fillStyle = '#ffcf4a'; g.strokeStyle = 'rgba(60,40,0,.55)'; g.lineWidth = 1; g.beginPath(); for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5 - Math.PI / 2, q = (k % 2 ? 2.4 : 5.6) * s; g.lineTo(X + Math.cos(a) * q, Y - 3 * s + Math.sin(a) * q); } g.closePath(); g.fill(); g.stroke(); }
      if (i.sick > 0 && z > 0.8) { g.fillStyle = '#8fce4e'; g.strokeStyle = '#fff'; g.lineWidth = 1; g.beginPath(); g.arc(X + 7 * s, Y + 3 * s, 2.8 * s, 0, 7); g.fill(); g.stroke(); } }
    for (const r of p.rooms) if (r.dark && !shut(r)) { const [X, Y0] = this.project(r.x + r.w / 2, 0.9, r.y + r.h / 2), Y = Y0 - 16, q = 9 * clamp(z, 0.8, 1.4); g.fillStyle = '#1c2530'; g.strokeStyle = '#f0b93c'; g.lineWidth = 2; g.beginPath(); g.arc(X, Y, q, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#f0b93c'; g.beginPath(); for (const [a, b] of [[0.18, -0.68], [-0.42, 0.12], [-0.04, 0.12], [-0.18, 0.68], [0.42, -0.14], [0.04, -0.14]]) g.lineTo(X + a * q, Y + b * q); g.closePath(); g.fill(); g.strokeStyle = '#e2523c'; g.beginPath(); g.moveTo(X - q * 0.68, Y - q * 0.68); g.lineTo(X + q * 0.68, Y + q * 0.68); g.stroke(); }
    if (route.length) { const at = (i: number) => this.project(i % S + 0.5, 0.08, ((i / S) | 0) + 0.5); g.strokeStyle = '#5cb0f2'; g.lineWidth = 3; g.setLineDash([8, 6]); g.lineDashOffset = -now / 40; g.beginPath(); for (const i of [...route, route[0]]) g.lineTo(...at(i)); g.stroke(); g.setLineDash([]); g.textAlign = 'center'; g.textBaseline = 'middle'; route.forEach((i, n) => { const [X, Y] = at(i); g.fillStyle = '#2f6fa8'; g.beginPath(); g.arc(X, Y - 5, 10, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke(); g.fillStyle = '#fff'; g.font = '700 12px system-ui, sans-serif'; g.fillText(String(n + 1), X, Y - 4.5); }); }
    if (plans || z > 0.75) { g.textAlign = 'center'; g.textBaseline = 'middle'; const u = 11 * z / clamp(z, 0.8, 1.5); g.font = `600 ${u}px system-ui, sans-serif`; for (const r of p.rooms) { if (r.w * r.h < 9 && z < 1.3 && !plans) continue; const [X, Y] = this.project(r.x + r.w / 2, 0.1, r.y + r.h / 2); if (X < -80 || Y < -20 || X > St.w + 80 || Y > St.h + 20) continue; const path = r.doors.length || r.type === 'tower', ok = path && !shut(r) && !burning(p, r.id), t = (wingOf(p, r) ? `${wingOf(p, r)!.name} wing` : ROOMS[r.type].name) + (burning(p, r.id) ? ' (fire)' : shut(r) ? ' (closed)' : path ? '' : ' (no path)'), w = g.measureText(t).width; g.globalAlpha = plans ? 0.95 : 0.72; g.fillStyle = ok ? '#1f2a33' : '#a83a2a'; g.beginPath(); g.roundRect(X - w / 2 - 7, Y - u * 0.8, w + 14, u * 1.6, 5); g.fill(); g.fillStyle = '#fff'; g.fillText(t, X, Y + 0.5); g.globalAlpha = 1; } }
  }

  draw(p: Prison, now: number, f: number, ghost: Ghost | null, pick: { person?: Person; room?: Room }, plans: boolean, map: View = '', route: number[] = []): void {
    const dt = clamp((now - this.was) / 1000, 0, 0.1); this.was = now; const fresh = p !== this.shown, ups = `${p.upgrades.length}`;
    if (fresh || p.changed || this.stale || ups !== this.kitFor) {
      if (fresh) { this.bodies.clear(); this.puffs.clear(); this.stale = true; } this.still = this.stale; this.shown = p; p.changed = false; this.kitFor = ups; const land = `${p.half}:${p.place}`, green = `${land}:${p.season}:${this.stage.quality}`;
      if (land !== this.landFor) { this.landFor = land; this.lift(p); } if (green !== this.plantsFor) { this.plantsFor = green; this.grow(p); } this.build(p); this.litFor = '';
    }
    const lit = `${p.hour}:${p.lit}:${p.black}:${p.fires.length ? Math.floor(now / 160) : ''}`; if (lit !== this.litFor) { this.litFor = lit; this.lamplight(p); }
    if (map !== this.tintView || now - this.tintAt > 400) { this.tintView = map; this.tintAt = now; this.overlay(p, map); }
    this.aim(); this.light(p, dt, map); this.stale = false; this.crowd(p, now, dt, f, this.cam.z > 0.9, pick.person); this.life(p, dt, f === 1); this.puffs.step(dt, this.stage.px); this.stage.draw(dt); this.marks(p, now, ghost, pick, plans, route);
  }
}
