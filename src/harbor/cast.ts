// The people themselves: real human models with skeletons, moved by recorded human movement.
// Everybody's bones are worked out here each frame and handed to the graphics card in one small picture.
// The models are from the Microsoft Rocketbox library (MIT license, in public/harbor/people/license.txt).
import * as THREE from 'three';
import { Flock } from '../gfx/flock';
import { patch, type Quality, type Shared } from '../gfx/stage';
import { HUMAN, HUMAN_SHADE } from './surfaces';
import { FIREMAN, MODELS, OFFICER, WORKER } from './roles';

const DIR = '/harbor/people/', V1 = '?v=1', ROWS = 96, BONES = 30, BODY = 23;
/** Bones by number. */
export const BONE = { root: 0, spine: 2, chest: 4, neck: 5, head: 6, armL: 8, foreL: 9, handL: 10, armR: 12, foreR: 13, handR: 14, footL: 17, footR: 21, jaw: 23, lidL: 24, lidR: 25, browL: 26, browR: 27, lipL: 28, lipR: 29 };
interface Clip { at: number; n: number; fps: number; go: number; lead: number }
interface Moves { clips: Record<string, Clip>; data: Int16Array; tall: number }
interface Body { name: string; rest: Float32Array; par: number[]; inv: Float32Array; bind: Float32Array; near: Flock; mid: Flock; far: Flock; mat: THREE.MeshStandardMaterial; geo: THREE.BufferGeometry; size: number; lady: boolean }
/** What somebody is up to: a movement for the whole body, and maybe another for the arms and head. */
export interface Act { base: string; arms?: string; speed?: number; dist?: number; talk?: number; mood?: string; /** Which way to look, from straight ahead, in radians. */ look?: number; lookUp?: number; still?: boolean; seed?: number }
interface Actor { row: number; seen: number; phase: number; dist: number; clip: string; was: string; mix: number; arms: string; wasArms: string; armMix: number; armOn: number; go: number; look: number; up: number; t: number; talk: number; mats: Float32Array; skip: number; body: string }

// ── Small sums on 3x4 matrices, kept in one long list ──
function compose(o: Float32Array, k: number, x: number, y: number, z: number, a: number, b: number, c: number, w: number): void {
  const xx = a * a * 2, yy = b * b * 2, zz = c * c * 2, xy = a * b * 2, xz = a * c * 2, yz = b * c * 2, wx = w * a * 2, wy = w * b * 2, wz = w * c * 2;
  o[k] = 1 - yy - zz; o[k + 1] = xy - wz; o[k + 2] = xz + wy; o[k + 3] = x; o[k + 4] = xy + wz; o[k + 5] = 1 - xx - zz; o[k + 6] = yz - wx; o[k + 7] = y; o[k + 8] = xz - wy; o[k + 9] = yz + wx; o[k + 10] = 1 - xx - yy; o[k + 11] = z;
}
function times(o: Float32Array, k: number, a: Float32Array, i: number, b: Float32Array, j: number): void {
  for (let r = 0; r < 12; r += 4) { const x = a[i + r], y = a[i + r + 1], z = a[i + r + 2], b0 = b[j], b1 = b[j + 1], b2 = b[j + 2], b3 = b[j + 3]; o[k + r] = x * b0 + y * b[j + 4] + z * b[j + 8]; o[k + r + 1] = x * b1 + y * b[j + 5] + z * b[j + 9]; o[k + r + 2] = x * b2 + y * b[j + 6] + z * b[j + 10]; o[k + r + 3] = x * b3 + y * b[j + 7] + z * b[j + 11] + a[i + r + 3]; }
}
function undo(o: Float32Array, k: number, a: Float32Array, i: number): void { const x = a[i + 3], y = a[i + 7], z = a[i + 11]; for (let r = 0; r < 3; r++) { for (let c = 0; c < 3; c++) o[k + r * 4 + c] = a[i + c * 4 + r]; o[k + r * 4 + 3] = -(a[i + r] * x + a[i + 4 + r] * y + a[i + 8 + r] * z); } }

const POSE_A = new Float32Array(BODY * 4 + 3), POSE_B = new Float32Array(BODY * 4 + 3), TMP = new Float32Array(BODY * 4 + 3), LOCAL = new Float32Array(12), TURN = new Float32Array(12), W = new Float32Array(BODY * 12);
/** Read one moment of a movement. */
function read(m: Moves, c: Clip, t: number, o: Float32Array): void {
  const f = (((t % 1) + 1) % 1) * c.n, a = Math.floor(f) % c.n, b = (a + 1) % c.n, w = f - Math.floor(f), S = BODY * 4 + 3, D = m.data, A = c.at / 2 + a * S, B = c.at / 2 + b * S;
  for (let k = 0; k < 3; k++) o[k] = (D[A + k] + (D[B + k] - D[A + k]) * w) / 100;
  for (let k = 3; k < S; k += 4) { const d = D[A + k] * D[B + k] + D[A + k + 1] * D[B + k + 1] + D[A + k + 2] * D[B + k + 2] + D[A + k + 3] * D[B + k + 3], s = (d < 0 ? -w : w) / 32767, u = (1 - w) / 32767, x = D[A + k] * u + D[B + k] * s, y = D[A + k + 1] * u + D[B + k + 1] * s, z = D[A + k + 2] * u + D[B + k + 2] * s, q = D[A + k + 3] * u + D[B + k + 3] * s, l = 1 / Math.sqrt(x * x + y * y + z * z + q * q); o[k] = x * l; o[k + 1] = y * l; o[k + 2] = z * l; o[k + 3] = q * l; }
}
/** Move pose a toward pose b, for all of the body or only the bones from the ribs up. */
function blend(a: Float32Array, b: Float32Array, w: number, top = false): void {
  if (w <= 0) return; if (!top) for (let k = 0; k < 3; k++) a[k] += (b[k] - a[k]) * w;
  for (let n = 0; n < BODY; n++) { if (top && (n < 3 || n > 14)) continue; const k = 3 + n * 4, d = a[k] * b[k] + a[k + 1] * b[k + 1] + a[k + 2] * b[k + 2] + a[k + 3] * b[k + 3], v = top && n < 5 ? w * 0.6 : w, s = d < 0 ? -v : v, u = 1 - v, x = a[k] * u + b[k] * s, y = a[k + 1] * u + b[k + 1] * s, z = a[k + 2] * u + b[k + 2] * s, q = a[k + 3] * u + b[k + 3] * s, l = 1 / Math.sqrt(x * x + y * y + z * z + q * q); a[k] = x * l; a[k + 1] = y * l; a[k + 2] = z * l; a[k + 3] = q * l; }
}
const unzip = async (url: string): Promise<ArrayBuffer> => { const r = await fetch(url); if (!r.ok) throw new Error(`${url} ${r.status}`); const b = await r.arrayBuffer(), h = new Uint8Array(b, 0, 2); if (h[0] !== 0x1f || h[1] !== 0x8b) return b; return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); };
/** Unpack a picture. Apple's browsers are given an ordinary image, which they handle more reliably. */
const APPLE = typeof navigator !== 'undefined' && /^((?!chrome|android|crios|fxios).)*safari|iphone|ipad/i.test(navigator.userAgent);
const photo = async (b: Blob): Promise<ImageBitmap | HTMLImageElement> => { if (!APPLE) return createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); const u = URL.createObjectURL(b), i = new Image(); i.src = u; try { await i.decode(); } finally { setTimeout(() => URL.revokeObjectURL(u), 5000); } return i; };
const ease = (a: number, b: number, dt: number, k: number): number => a + (b - a) * (1 - Math.exp(-dt * k)), step = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class Cast {
  private bodies: Record<string, Body> = {}; private moves: Record<string, Moves> = {}; private actors = new Map<number, Actor>(); private free: number[] = Array.from({ length: ROWS - 1 }, (_, k) => k + 1); private tex: THREE.DataTexture; private data: Float32Array; private frame = 0; private now = 0; private dt = 0; private uBones: { value: THREE.Texture };
  /** The car whose driver is being drawn at its window, and that window's opening. */
  readonly seat = { uSeat: { value: new THREE.Matrix4() }, uPane: { value: new THREE.Vector4() }, uPaneX: { value: new THREE.Vector3() } };
  constructor(private parent: THREE.Object3D, private shared: Shared, private gl: THREE.WebGLRenderer, private quality: Quality) {
    this.data = new Float32Array(BONES * 3 * ROWS * 4); this.tex = new THREE.DataTexture(this.data, BONES * 3, ROWS, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true; this.uBones = { value: this.tex }; void this.load();
  }
  /** Fetch the movements and the officer first, then everybody else a few at a time. Until somebody arrives, the simple figures stand in. */
  private async load(): Promise<void> {
    try { await Promise.all([this.learn('m'), this.learn('f'), this.meet(OFFICER)]); } catch (e) { console.warn('People could not be loaded', e); return; }
    const rest = [WORKER, ...MODELS.filter((n) => n !== OFFICER && n !== WORKER)]; await Promise.all([0, 1, 2].map(async () => { for (let n = rest.shift(); n; n = rest.shift()) try { await this.meet(n); } catch (e) { console.warn('Could not load', n, e); } }));
  }
  private async learn(g: string): Promise<void> {
    const b = await unzip(`${DIR}move-${g}.bin${V1}`), n = new DataView(b).getUint32(0, true), clips = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))) as Record<string, Clip>, data = new Int16Array(b.slice(4 + n)); this.moves[g] = { clips, data, tall: data[clips.calm.at / 2 + 1] / 100 };
  }
  private async meet(name: string): Promise<void> {
    const low = this.quality !== 'high', pic = async (k: string, color: boolean): Promise<THREE.Texture> => { const r = await fetch(`${DIR}${name}-${k}.webp${V1}`); if (!r.ok) throw new Error(k); const t = new THREE.Texture(await photo(await r.blob())); t.flipY = false; t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = low ? 2 : 6; t.needsUpdate = true; return t; };
    const [b, map, bumps, mask] = await Promise.all([unzip(`${DIR}${name}.bin${V1}`), pic(low ? 'small' : 'big', true), this.quality === 'low' ? null : pic('n', false), pic('m', false)]);
    const n = new DataView(b).getUint32(0, true), hd = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))) as { v: number; l: number[]; rest: number[][]; par: number[]; hair: number; size: number }, at = 4 + n, D = new DataView(b, at), N = hd.v, pos = new Float32Array(N * 3), nor = new Float32Array(N * 3), uv = new Float32Array(N * 2), J = new Uint8Array(N * 4), Wt = new Uint8Array(N * 4);
    for (let i = 0; i < N; i++) { const o = i * 20; for (let k = 0; k < 3; k++) pos[i * 3 + k] = D.getInt16(o + k * 2, true) / 15000; let x = D.getInt8(o + 6) / 127, y = D.getInt8(o + 7) / 127; const z = 1 - Math.abs(x) - Math.abs(y); if (z < 0) { const s = x; x = (1 - Math.abs(y)) * (x >= 0 ? 1 : -1); y = (1 - Math.abs(s)) * (y >= 0 ? 1 : -1); } const l = 1 / Math.hypot(x, y, z); nor[i * 3] = x * l; nor[i * 3 + 1] = y * l; nor[i * 3 + 2] = z * l; uv[i * 2] = D.getUint16(o + 8, true) / 65535; uv[i * 2 + 1] = D.getUint16(o + 10, true) / 65535; for (let k = 0; k < 4; k++) { J[i * 4 + k] = D.getUint8(o + 12 + k); Wt[i * 4 + k] = D.getUint8(o + 16 + k); } }
    let from = at + N * 20; const index = hd.l.map((c) => { const a = new Uint16Array(b.slice(from, from + c * 2)); from += c * 2; return new THREE.BufferAttribute(a, 1); }), attrs = { position: new THREE.BufferAttribute(pos, 3), normal: new THREE.BufferAttribute(nor, 3), uv: new THREE.BufferAttribute(uv, 2), aJ: new THREE.BufferAttribute(J, 4, true), aW: new THREE.BufferAttribute(Wt, 4, true) }, geo = (k: number) => { const g = new THREE.BufferGeometry(); for (const [m, a] of Object.entries(attrs)) g.setAttribute(m, a); g.setIndex(index[k]); return g; };
    const rest = new Float32Array(BONES * 7), bind = new Float32Array(BONES * 12), inv = new Float32Array(BONES * 12); hd.rest.forEach((r, k) => { rest.set(r, k * 7); compose(LOCAL, 0, r[0], r[1], r[2], r[3], r[4], r[5], r[6]); if (hd.par[k] < 0) bind.set(LOCAL, k * 12); else times(bind, k * 12, bind, hd.par[k] * 12, LOCAL, 0); undo(inv, k * 12, bind, k * 12); });
    const dress = (suit: number) => patch(new THREE.MeshStandardMaterial({ map, normalMap: this.tries > 2 ? null : bumps, normalScale: new THREE.Vector2(0.8, -0.8), roughness: 0.85, envMapIntensity: 0.7, side: THREE.DoubleSide, alphaTest: this.solid ? 0 : 0.42 }), { ...this.shared, ...this.seat, uBones: this.uBones, uMask: { value: mask }, uHairAt: { value: hd.hair }, uSuit: { value: suit } }, HUMAN);
    const shade = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); shade.onBeforeCompile = (s) => { s.uniforms.uBones = this.uBones; s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${HUMAN_SHADE.head}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${HUMAN_SHADE.vert}`); }; shade.customProgramCacheKey = () => 'nh-human-shade';
    for (const t of [map, bumps, mask]) if (t) { this.gl.initTexture(t); await new Promise((r) => setTimeout(r, 12)); }
    for (const [who, suit] of (name === WORKER ? [[name, 0], [FIREMAN, 1]] : [[name, 0]]) as [string, number][]) { const mat = dress(suit), g = [geo(0), geo(1), geo(2)]; this.bodies[who] = { name: who, rest, par: hd.par, inv, bind, mat, geo: g[0], size: hd.size / 100, lady: name.includes('female'), near: new Flock(g[0], mat, this.parent, true, 2, shade), mid: new Flock(g[1], mat, this.parent, true, 4, shade), far: new Flock(g[2], mat, this.parent, false, 4, shade) }; for (const f of [this.bodies[who].near, this.bodies[who].mid, this.bodies[who].far]) f.begin().end(); }
    for (const k of ['m', 'f']) if (this.moves[k] && !this.moves[k].clips.walk.lead) this.lead(this.moves[k], this.bodies[name]);
  }
  /** Find where in each stride the left foot is furthest forward, so walking can turn into running without a stumble. */
  private lead(m: Moves, b: Body): void { for (const c of Object.values(m.clips)) { if (!c.go) continue; let best = -1e9; for (let k = 0; k < c.n; k++) { read(m, c, k / c.n, POSE_A); this.chain(m, b, POSE_A, 0, 0); const d = W[BONE.footL * 12 + 11] - W[BONE.footR * 12 + 11]; if (d > best) { best = d; c.lead = k / c.n + 1e-6; } } } }
  /** Whether the people really show up on this device. Checked once by drawing the officer out of sight and looking for them. Each time they are not there, a simpler way of drawing is tried, and in the end the simple figures stay. */
  state: 'wait' | 'good' | 'bad' = 'wait'; tries = 0; private solid = false; private half: Uint16Array | null = null; private look = 0;
  check(scene: THREE.Scene, samples: number): void {
    const b = this.bodies[OFFICER]; if (this.state !== 'wait' || !b || !this.moves.m || !this.moves.f || ++this.look < 3) return; this.look = 0; const r = this.gl, N = 64, rt = new THREE.WebGLRenderTarget(N, N, { samples, type: THREE.HalfFloatType }), lights: THREE.Object3D[] = []; scene.traverse((o) => { if ((o as THREE.Light).isLight) lights.push(o); });
    this.pose0(b, ''); this.send(); const solo = new Flock(b.geo, b.mat, scene, false, 1); solo.begin().put(new THREE.Matrix4(), new THREE.Color(1, 1, 1), new THREE.Color(1, 1, 1), 0, 0, 0, -9); solo.end(); solo.mesh.layers.set(5); for (const l of lights) l.layers.enable(5); const cam = new THREE.PerspectiveCamera(40, 1, 0.1, 20); cam.layers.set(5); cam.position.set(0, 1.1, 2.9); cam.lookAt(0, 1, 0); cam.updateMatrixWorld();
    const was = r.getRenderTarget(), auto = r.shadowMap.autoUpdate, col = r.getClearColor(new THREE.Color()), a = r.getClearAlpha(); r.shadowMap.autoUpdate = false; r.setClearColor(0, 0); r.setRenderTarget(rt); r.clear(); r.render(scene, cam); const px = new Uint16Array(N * N * 4); r.readRenderTargetPixels(rt, 0, 0, N, N, px); r.setRenderTarget(was); r.setClearColor(col, a); r.shadowMap.autoUpdate = auto; for (const l of lights) l.layers.disable(5); solo.drop(); rt.dispose();
    let n = 0; for (let k = 3; k < px.length; k += 4) if (px[k] > 0x3800) n++; this.seen = n; if (n > 150 && n < 2600) { this.state = 'good'; return; } console.warn('The people do not show up on this device', this.tries, n);
    if (++this.tries === 1) { this.half = new Uint16Array(this.data.length); this.tex.dispose(); this.tex = new THREE.DataTexture(this.half, BONES * 3, ROWS, THREE.RGBAFormat, THREE.HalfFloatType); this.uBones.value = this.tex; } else if (this.tries === 2) { this.solid = true; for (const k in this.bodies) { this.bodies[k].mat.alphaTest = 0; this.bodies[k].mat.needsUpdate = true; } } else if (this.tries === 3) { for (const k in this.bodies) { const m = this.bodies[k].mat; m.normalMap = null; m.needsUpdate = true; } } else this.state = 'bad';
  }
  /** How many dots of the officer were found. */ seen = 0;
  /** Hand the bones to the graphics card. */
  private send(): void { if (this.half) for (let k = 0; k < this.half.length; k++) this.half[k] = THREE.DataUtils.toHalfFloat(this.data[k]); this.tex.needsUpdate = true; }
  /** Stand somebody still in the first row, to have their picture taken. */
  private pose0(b: Body, mood: string): Actor { const dt = this.dt; this.dt = 0; this.actors.delete(0); const a: Actor = { row: 0, seen: 0, phase: 0, dist: 0, clip: 'calm', was: 'calm', mix: 1, arms: '', wasArms: '', armMix: 1, armOn: 0, go: 0, look: 0, up: 0, t: 2, talk: 0, mats: new Float32Array(BONES * 12), skip: 0, body: b.name }; this.move(a, b, { base: 'calm', mood }, 0); this.dt = dt; return a; }
  has(name: string): boolean { return this.state === 'good' && !!this.bodies[name] && !!this.moves.m && !!this.moves.f; }
  get ready(): number { return Object.keys(this.bodies).length; }
  height(name: string): number { return this.bodies[name]?.size ?? 1.8; }
  begin(dt: number): void { this.dt = dt; this.now += dt; this.frame++; for (const n in this.bodies) { const b = this.bodies[n]; b.near.begin(); b.mid.begin(); b.far.begin(); } }
  /** From a pose to where every bone is, in centimeters from the feet. */
  private chain(m: Moves, b: Body, p: Float32Array, look: number, up: number): void {
    const s = b.rest[1] / m.tall; for (let n = 0; n < BODY; n++) { const r = n * 7, k = 3 + n * 4; if (n) compose(LOCAL, 0, b.rest[r], b.rest[r + 1], b.rest[r + 2], p[k], p[k + 1], p[k + 2], p[k + 3]); else compose(LOCAL, 0, p[0] * s, p[1] * s, p[2] * s, p[k], p[k + 1], p[k + 2], p[k + 3]); if (!n) W.set(LOCAL, 0); else times(W, n * 12, W, b.par[n] * 12, LOCAL, 0);
      if ((n === BONE.neck || n === BONE.head || n === BONE.chest) && (look || up)) { const share = n === BONE.chest ? 0.22 : n === BONE.neck ? 0.3 : 0.48, a = look * share, e = -up * share, c = Math.cos(a), q = Math.sin(a), ce = Math.cos(e), se = Math.sin(e), o = n * 12, x = W[o + 3], y = W[o + 7], z = W[o + 11]; TURN.set([c, q * se, q * ce, 0, 0, ce, -se, 0, -q, c * se, c * ce, 0]); LOCAL.set(W.subarray(o, o + 12)); LOCAL[3] = LOCAL[7] = LOCAL[11] = 0; times(W, o, TURN, 0, LOCAL, 0); W[o + 3] = x; W[o + 7] = y; W[o + 11] = z; } }
  }
  /** Work out somebody's bones and draw them. `far` is how far off the camera is. */
  put(id: number, name: string, at: THREE.Matrix4, coat: THREE.Color, hair: THREE.Color, dyed: boolean, act: Act, far: number, cut = -9): boolean {
    const b = this.bodies[name]; if (!b) return false; let a = this.actors.get(id); if (!a) { const row = id === 0 ? 0 : this.free.pop(); if (row === undefined) return false; a = { row, seen: 0, phase: ((act.seed ?? id) * 0.377) % 1, dist: act.dist ?? 0, clip: act.base, was: act.base, mix: 1, arms: act.arms ?? '', wasArms: act.arms ?? '', armMix: 1, armOn: act.arms ? 1 : 0, go: act.speed ?? 0, look: act.look ?? 0, up: act.lookUp ?? 0, t: ((act.seed ?? id) * 7.13) % 40, talk: 0, mats: new Float32Array(BONES * 12), skip: 0, body: name }; this.actors.set(id, a); }
    const fresh = a.seen !== this.frame - 1; a.seen = this.frame; a.skip += this.dt; if (fresh || far < 38 || (this.frame + a.row) % (far > 85 ? 4 : 2) === 0) { this.move(a, b, act, fresh ? 1 : a.skip); a.skip = 0; }
    const f = far < 11 ? b.near : far < 34 ? b.mid : b.far; f.put(at, coat, hair, a.row, dyed ? 1 : 0, act.seed ?? id, cut); return true;
  }
  private move(a: Actor, b: Body, act: Act, dt: number): void {
    const own = b.lady ? this.moves.f : this.moves.m, other = b.lady ? this.moves.m : this.moves.f, find = (n: string): [Moves, Clip] => own.clips[n] ? [own, own.clips[n]] : other.clips[n] ? [other, other.clips[n]] : [own, own.clips.calm]; a.t += dt;
    if (act.base !== a.clip) { a.was = a.mix > 0.5 ? a.clip : a.was; a.clip = act.base; a.mix = 0; } a.mix = Math.min(1, a.mix + dt * 3.2); const time = (c: Clip) => a.t * c.fps / c.n; let [m, c] = find(a.clip); read(m, c, time(c), POSE_A); if (a.mix < 1) { const [m2, c2] = find(a.was); read(m2, c2, time(c2), POSE_B); blend(POSE_B, POSE_A, step(0, 1, a.mix)); POSE_A.set(POSE_B); }
    // Walking, jogging and sprinting run off the same stride, and how far they really moved, so feet do not slide.
    a.go = ease(a.go, act.speed ?? 0, dt, 9); const v = a.go; if (v > 0.06) {
      const seed = act.seed ?? 0, w1 = find(['walk', 'stroll', 'walk', 'swagger', 'brisk'][seed % 5])[1], w2 = find('jog')[1], w3 = find('sprint')[1], r = step(1.95, 2.9, v), z = step(3.8, 5.6, v), size = b.rest[1] / own.tall, len = (w1.go + (w2.go - w1.go) * r + (w3.go - w2.go) * r * z) / 100 * size; const d = act.dist === undefined ? v * dt : Math.max(0, Math.min(v * dt * 2 + 0.05, act.dist - a.dist)); a.phase = (a.phase + d / len) % 1;
      read(own, r < 1 ? w1 : w2, a.phase + (r < 1 ? w1 : w2).lead, POSE_B); if (r > 0 && r < 1) { read(own, w2, a.phase + w2.lead, TMP); blend(POSE_B, TMP, r); } if (r * z > 0) { read(own, w3, a.phase + w3.lead, TMP); blend(POSE_B, TMP, r * z); } blend(POSE_A, POSE_B, step(0.06, 0.7, v)); }
    a.dist = act.dist ?? a.dist;
    // Arms that do something else: hold a phone, an umbrella or a notebook.
    const arms = act.arms ?? ''; if (arms !== a.arms) { if (arms && a.arms) { a.wasArms = a.arms; a.armMix = 0; } if (arms) a.arms = arms; } a.armMix = Math.min(1, a.armMix + dt * 3); a.armOn = Math.max(0, Math.min(1, a.armOn + (arms ? dt : -dt) * 3)); if (!arms && a.armOn === 0) a.arms = ''; if (a.arms && a.armOn > 0) { [m, c] = find(a.arms); read(m, c, time(c), POSE_B); if (a.armMix < 1 && a.wasArms) { const [m2, c2] = find(a.wasArms); read(m2, c2, time(c2), TMP); blend(TMP, POSE_B, step(0, 1, a.armMix)); POSE_B.set(TMP); } blend(POSE_A, POSE_B, step(0, 1, a.armOn), true); }
    a.look = ease(a.look, act.look ?? 0, dt, 5); a.up = ease(a.up, act.lookUp ?? 0, dt, 5); this.chain(b.lady ? this.moves.f : this.moves.m, b, POSE_A, a.look, a.up);
    const M = a.mats; for (let n = 0; n < BODY; n++) times(M, n * 12, W, n * 12, b.inv, n * 12);
    // The face: blinking, brows by mood, and a jaw that works while they talk. Each is a small push, in the head's own space.
    a.talk = ease(a.talk, act.talk ?? 0, dt, 12); const T = a.t, talk = a.talk * Math.max(0, 0.42 + 0.58 * Math.sin(T * 17.3) * Math.sin(T * 6.1 + 1) + 0.25 * Math.sin(T * 29)), bl = (T * 0.27 + (act.seed ?? 0) * 0.31) % 1, shut = bl > 0.955 ? Math.sin((bl - 0.955) / 0.045 * Math.PI) : 0.14, md = act.mood, brow = md === 'grumpy' ? -0.42 : md === 'nervous' ? 0.45 : 0, smile = md === 'grumpy' ? -0.28 : md === 'nervous' ? -0.12 : md === 'chatty' || md === 'smooth' ? 0.3 : 0.12, H = BONE.head * 12, push = (n: number, x: number, y: number, z: number, tilt = 0): void => { if (tilt) { const q = Math.sin(tilt / 2), py = b.bind[n * 12 + 7], pz = b.bind[n * 12 + 11]; compose(LOCAL, 0, 0, 0, 0, q, 0, 0, Math.cos(tilt / 2)); LOCAL[7] = py - (LOCAL[5] * py + LOCAL[6] * pz) + y; LOCAL[11] = pz - (LOCAL[9] * py + LOCAL[10] * pz) + z; LOCAL[3] = x; } else { LOCAL.fill(0); LOCAL[0] = LOCAL[5] = LOCAL[10] = 1; LOCAL[3] = x; LOCAL[7] = y; LOCAL[11] = z; } times(M, n * 12, M, H, LOCAL, 0); };
    push(BONE.jaw, 0, 0, 0, talk * 0.17); push(BONE.lidL, 0, -shut * 1.05, shut * 0.1); push(BONE.lidR, 0, -shut * 1.05, shut * 0.1); const lift = brow + a.talk * 0.25 * Math.sin(T * 2.3); push(BONE.browL, md === 'grumpy' ? -0.15 : 0, lift, 0); push(BONE.browR, md === 'grumpy' ? 0.15 : 0, lift, 0); push(BONE.lipL, smile * 0.4 - talk * 0.2, smile - talk * 0.18, -Math.abs(smile) * 0.3); push(BONE.lipR, -smile * 0.4 + talk * 0.2, smile - talk * 0.18, -Math.abs(smile) * 0.3);
    const o = a.row * BONES * 12; this.data.set(M, o); for (let k = 3; k < BONES * 12; k += 4) this.data[o + k] *= 0.01;
  }
  /** Where one of somebody's bones is now, for something to be held in. `at` is where they stand. */
  hand(id: number, bone: number, at: THREE.Matrix4, out: THREE.Matrix4): THREE.Matrix4 | null { const a = this.actors.get(id), b = a && this.bodies[a.body]; if (!a || !b) return null; times(LOCAL, 0, a.mats, bone * 12, b.bind, bone * 12); const L = LOCAL; return out.set(L[0], L[1], L[2], L[3] * 0.01, L[4], L[5], L[6], L[7] * 0.01, L[8], L[9], L[10], L[11] * 0.01, 0, 0, 0, 1).premultiply(at); }
  end(): void { for (const n in this.bodies) { const b = this.bodies[n]; b.near.end(); b.mid.end(); b.far.end(); } for (const [id, a] of this.actors) if (id !== 0 && this.frame - a.seen > 90) { this.actors.delete(id); this.free.push(a.row); } this.send(); }

  // ── Portraits ──────────────────────────────────────────────────
  private shots = new Map<string, string>(); private booth?: { rt: THREE.WebGLRenderTarget; scene: THREE.Scene; cam: THREE.PerspectiveCamera; hold: THREE.Group };
  /** A photograph of somebody's face, for the talk box and their license. */
  portrait(key: string, name: string, coat: THREE.Color, hair: THREE.Color, dyed: boolean, mood: string): string | null {
    const id = `${key} ${mood}`, old = this.shots.get(id); if (old) return old; const b = this.bodies[name]; if (!b || !this.has(name)) return null; const PW = 224, PH = 260;
    if (!this.booth) { const scene = new THREE.Scene(), hold = new THREE.Group(), key = new THREE.DirectionalLight(0xfff0e0, 3), rim = new THREE.DirectionalLight(0xa8c8ff, 1.5); key.position.set(-1.2, 1.4, 2.2); rim.position.set(1.6, 0.8, -1); scene.add(new THREE.HemisphereLight(0xe4eeff, 0x8a7a6c, 2.3), key, key.target, rim, rim.target, hold); scene.background = new THREE.Color(0x4a6a86); this.booth = { rt: new THREE.WebGLRenderTarget(PW, PH, { samples: 4, type: THREE.HalfFloatType }), scene, cam: new THREE.PerspectiveCamera(20, PW / PH, 0.1, 10), hold }; }
    const { rt, scene, cam, hold } = this.booth, S = this.shared, was = [S.uNight.value, S.uWet.value]; S.uNight.value = 0; S.uWet.value = 0;
    const a = this.pose0(b, mood); this.send();
    const solo = new Flock(b.geo, b.mat, hold, false, 1), H = BONE.head * 12, L = new Float32Array(12); times(L, 0, a.mats, H, b.bind, H); const hy = L[7] / 100 + 0.075, hx = L[3] / 100, hz = L[11] / 100; solo.begin().put(new THREE.Matrix4(), coat, hair, 0, dyed ? 1 : 0, 0, -9); solo.end(); solo.mesh.receiveShadow = false; cam.position.set(hx - 0.22, hy + 0.02, hz + 1.12); cam.lookAt(hx, hy - 0.035, hz); cam.updateMatrixWorld();
    const r = this.gl, tone = r.toneMapping, tgt = r.getRenderTarget(), auto = r.shadowMap.autoUpdate; r.toneMapping = THREE.NoToneMapping; r.shadowMap.autoUpdate = false; r.setRenderTarget(rt); r.clear(); r.render(scene, cam); const px = new Uint16Array(PW * PH * 4); r.readRenderTargetPixels(rt, 0, 0, PW, PH, px); r.setRenderTarget(tgt); r.toneMapping = tone; r.shadowMap.autoUpdate = auto; solo.drop(); S.uNight.value = was[0]; S.uWet.value = was[1];
    const c = document.createElement('canvas'); c.width = PW; c.height = PH; const x = c.getContext('2d')!, im = x.createImageData(PW, PH); for (let y = 0; y < PH; y++) for (let k = 0; k < PW * 4; k++) { const v = k % 4 === 3 ? 1 : THREE.DataUtils.fromHalfFloat(px[(PH - 1 - y) * PW * 4 + k]), s = v / (1 + v * 0.18); im.data[y * PW * 4 + k] = 255 * Math.min(1, s <= 0.0031 ? s * 12.92 : 1.055 * Math.pow(s, 1 / 2.4) - 0.055); } x.putImageData(im, 0, 0); const url = c.toDataURL('image/jpeg', 0.9); if (this.shots.size > 60) this.shots.clear(); this.shots.set(id, url); return url;
  }
}
