// The places the toddler games happen in: a sunny meadow, a beach, a deep forest and outer space.
import * as THREE from 'three';
import { dice } from '../gfx/noise';
import { Maker } from '../gfx/maker';
import { patch } from '../gfx/stage';
import { fur, k, toy } from './fur';
import type { World } from './world';

export type Theme = 'meadow' | 'beach' | 'forest' | 'space';
interface Mood { top: number; low: number; g0: number; g1: number; far: number; sun: number; power: number; env: [number, number, number]; fog: [number, number] }
const MOODS: Record<Theme, Mood> = {
  meadow: { top: 0x0f5fd0, low: 0x9ad8fa, g0: 0x4f9f2c, g1: 0x8ccb45, far: 0x9ed06a, sun: 0xfff0d2, power: 2.5, env: [0.6, 0.8, 0.35], fog: [80, 330] },
  beach: { top: 0x0c6cd8, low: 0xa2e2fb, g0: 0xeccb8a, g1: 0xfbe6b4, far: 0x3cc4d8, sun: 0xfff2da, power: 2.5, env: [0.65, 0.85, 0.6], fog: [110, 420] },
  forest: { top: 0x57a0c8, low: 0xd6eec0, g0: 0x2f6f30, g1: 0x5f9a3a, far: 0x7fb86a, sun: 0xffe9b8, power: 2.3, env: [0.55, 0.75, 0.35], fog: [40, 170] },
  space: { top: 0x0a0826, low: 0x4a2f8a, g0: 0x6f62a8, g1: 0xa596d8, far: 0x7a5ac0, sun: 0xf2e6ff, power: 2.6, env: [0.5, 0.5, 0.5], fog: [90, 320] },
};
export interface LandOpts { theme?: Theme; /** Places to keep free of plants. */ clear?: (x: number, z: number) => boolean; /** Keep these places free of flowers and bushes only. */ noBits?: (x: number, z: number) => boolean; tufts?: number; trees?: boolean; hills?: number }

/** A leafy tree, 1 unit across the crown. */
export function tree(m: Maker, x: number, z: number, s: number, c: number, seed = 1, y = 0): void {
  m.at(x, y, z, seed, s); m.turn(0, 0, 0, [[0.16, -0.1], [0.1, 0.12], [0.08, 0.6], [0, 0.62]], k(0x7a4d2c, 0.9), 10);
  const C = new THREE.Color(c), l = (d: number) => fur(C.clone().offsetHSL(d * 0.02, 0, d * 0.035).getHex(), 0.11);
  for (const [a, b, d, r, q] of [[0, 1.02, 0, 0.42, 1], [-0.3, 0.8, 0.06, 0.3, 0], [0.31, 0.82, 0.03, 0.31, -1], [0.02, 0.78, 0.28, 0.29, 0.5], [0, 0.8, -0.26, 0.29, -1], [0.08, 1.32, -0.03, 0.26, 1.4]]) m.lump(a, b, d, r, l(q), seed + a * 5, 0.12, 2);
  m.at();
}
export function pine(m: Maker, x: number, z: number, s: number, c: number, seed = 1, y = 0): void {
  m.at(x, y, z, seed, s); m.cyl(0, -0.1, 0, 0.1, 0.07, 0.4, k(0x6a4228, 0.9), 9); for (let i = 0; i < 4; i++) m.add(new THREE.ConeGeometry(0.46 - i * 0.095, 0.52, 18, 3), fur(new THREE.Color(c).offsetHSL(0, 0, i * 0.02).getHex(), 0.1), 0, 0.48 + i * 0.3, 0, 0, i, 0); m.at();
}
export function bush(m: Maker, x: number, z: number, s: number, c: number, seed = 1, y = 0): void { m.at(x, y, z, seed, s); for (const [a, b, d, r] of [[0, 0.24, 0, 0.32], [-0.28, 0.16, 0.06, 0.22], [0.28, 0.17, 0.04, 0.24]]) m.lump(a, b, d, r, fur(c, 0.09), seed + a * 5, 0.12, 2); m.at(); }
export function flower(m: Maker, x: number, y: number, z: number, s: number, c: number, seed = 0, mid = 0xffc42e): void {
  m.at(x, y, z, seed, s); const L = k(0x4f9a35, 0.7, { id: 0.5 }); m.cyl(0, 0, 0, 0.045, 0.035, 0.72, L, 7); m.ball(0.14, 0.25, 0, 0.13, L, 1.3, 0.35, 0.6, 10); m.ball(-0.13, 0.4, 0.02, 0.11, L, 1.3, 0.35, 0.6, 10);
  for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283; m.add(new THREE.SphereGeometry(1, 12, 8), k(c, 0.55, { id: 0.5 }), Math.sin(a) * 0.21, 0.82 + Math.cos(a) * 0.21, 0.05, 0.15, 0, -a, 0.085, 0.16, 0.045); } m.ball(0, 0.82, 0.08, 0.13, fur(mid, 0.03), 1, 1, 0.6, 14); m.at();
}
export function cloud(m: Maker, seed: number): void { const r = dice(seed), F = { ...fur(0xffffff, 0.12), glow: 0.5 }; m.ball(0, 0, 0, 0.55, F, 1.3, 0.85, 1, 20); for (let i = 0; i < 7; i++) { const a = (i / 6 - 0.5) * 2.2; m.ball(a, -0.12 + (1 - Math.abs(a) / 1.3) * 0.22 * r(), (r() - 0.5) * 0.4, 0.3 + r() * 0.18, F, 1, 0.9, 1, 16); } }
export function palm(m: Maker, x: number, z: number, s: number, seed = 1): void {
  m.at(x, 0, z, seed, s); for (let i = 0; i < 9; i++) m.add(new THREE.CylinderGeometry(0.075 - i * 0.003, 0.092 - i * 0.003, 0.17, 10), k(i % 2 ? 0xb0824e : 0x9a6e40, 0.85), i * i * 0.0055, 0.06 + i * 0.14, 0, 0, 0, -i * 0.03);
  for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; for (let j = 0; j < 7; j++) { const q = 0.08 + j * 0.105; m.add(new THREE.SphereGeometry(1, 10, 6), fur(j % 2 ? 0x4fb045 : 0x3f9a3a, 0.05), 0.36 + Math.cos(a) * q, 1.36 + Math.sin(j / 6 * 2.7) * 0.13 - j * 0.03, Math.sin(a) * q, 0, -a, -0.25 - j * 0.13, 0.095, 0.022, 0.12 - Math.abs(j - 2.5) * 0.016); } }
  for (const [a, b] of [[0.08, 0], [-0.05, 0.08], [-0.03, -0.08]]) m.ball(0.36 + a, 1.26, b, 0.065, k(0x6a4426, 0.6)); m.at();
}
const blades = (): THREE.BufferGeometry => { const v: number[] = [], n: number[] = [], c: number[] = []; for (let i = 0; i < 6; i++) { const a = i * 2.4, q = 0.05 + (i % 3) * 0.05, h = 0.28 + (i * 7 % 4) * 0.07, x = Math.sin(a) * q, z = Math.cos(a) * q, w = 0.03, dx = Math.cos(a * 1.7) * w, dz = Math.sin(a * 1.7) * w; v.push(x - dx, 0, z - dz, x + dx, 0, z + dz, x + Math.sin(a) * 0.1, h, z + Math.cos(a) * 0.1); n.push(0, 1, 0, 0, 1, 0, 0, 1, 0); c.push(0.8, 0.85, 0.7, 0.8, 0.85, 0.7, 1.35, 1.35, 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g; };

export class Land {
  root = new THREE.Group(); private clouds: THREE.Group[] = []; private spin: THREE.Object3D[] = []; mood: Mood; private tufts: THREE.InstancedMesh | null = null; private whole = new Float32Array(); private mown = '';
  constructor(private w: World, private o: LandOpts = {}) {
    const theme = o.theme ?? 'meadow', d = this.mood = MOODS[theme], rnd = dice(theme.length * 13 + 5), clear = o.clear ?? (() => false);
    this.light();
    this.sky(d, theme); this.ground(d, theme, o.hills ?? 1); const at = (x: number, z: number) => this.height(x, z);
    const far = new Maker(); const T = 5;
    if (o.trees !== false && (theme === 'meadow' || theme === 'forest')) {
      const n = theme === 'forest' ? 34 : 17; for (let i = 0; i < n; i++) { const side = i % 2 ? 1 : -1, z = -48 - rnd() * (theme === 'forest' ? 40 : 62), x = side * (theme === 'forest' ? 3 + rnd() * 46 : 9 + rnd() * 52), s = 1 + rnd() * 0.7, c = [0x4f9a34, 0x6ab03c, 0x3f8a3a, 0x7fbf48][i % 4]; if (theme === 'forest' && i % 3) pine(far, x / T, z / T, s * 1.5, [0x2f7a44, 0x3f8f4a, 0x276a48][i % 3], i + 1, at(x, z) / T); else tree(far, x / T, z / T, s * (theme === 'forest' ? 1.7 : 1.25), c, i + 1, at(x, z) / T); }
      const t = toy(far, w.skin, false); t.scale.setScalar(T); this.root.add(t);
    }
    if (theme === 'beach') { const m = new Maker(); for (const [x, z, s] of [[-19, -42, 6], [21, -46, 7], [-27, -52, 7.5]]) palm(m, x / 4, z / 4, s / 4 * 1.5, x); const t = toy(m, w.skin); t.scale.setScalar(4); this.root.add(t); }
    const bits = new Maker(), B = 2; for (let i = 0; i < 90; i++) { const z = -9 - rnd() * 44, x = (rnd() - 0.5) * (18 - z * 1.0); if (clear(x, z) || o.noBits?.(x, z)) continue; const s = (0.45 + rnd() * 0.35) * 0.9;
      if (theme === 'meadow') { if (i % 9 === 0) bush(bits, x / B, z / B, s * 1.6, 0x559a36, i, at(x, z) / B); else flower(bits, x / B, at(x, z) / B, z / B, s * 0.8, [0xffffff, 0xff7fb0, 0xffd23f, 0xff6a5a, 0xb58af5][i % 5], i, i % 5 === 2 ? 0xe0862a : 0xffc42e); }
      else if (theme === 'forest') { if (i % 3 === 0) bush(bits, x / B, z / B, s * 1.7, [0x3f8a3a, 0x5a9a3a][i % 2], i); else if (i % 3 === 1) { bits.at(x / B, 0, z / B, i, s); bits.turn(0, 0, 0, [[0.16, 0], [0.12, 0.2], [0.14, 0.36], [0, 0.38]], k(0xfff0dc, 0.7), 14); bits.add(new THREE.SphereGeometry(0.36, 22, 10, 0, 6.284, 0, 1.6), k([0xe8413a, 0xf08a3a][i % 2], 0.35), 0, 0.3, 0); for (let j = 0; j < 7; j++) bits.ball(Math.sin(j * 0.9) * 0.26, 0.5 - (j % 2) * 0.08 + 0.02, Math.cos(j * 0.9) * 0.26, 0.055, k(0xffffff, 0.6), 1, 0.6, 1, 8); bits.at(); } }
      else if (theme === 'beach') { if (z < -30) continue; bits.at(x / B, 0, z / B, i, s * 0.8); if (i % 2) for (let a = 0; a < 5; a++) for (let j = 0; j < 4; j++) bits.ball(Math.sin(a * 1.2566) * j * 0.13, 0.06, Math.cos(a * 1.2566) * j * 0.13, 0.15 - j * 0.025, k([0xff8a5a, 0xff6f91][i % 4 >> 1], 0.7), 1, 0.6, 1, 10); else for (let j = 0; j < 7; j++) bits.add(new THREE.SphereGeometry(0.1, 10, 8), k([0xffd6c8, 0xfff0e0, 0xf5b8d0][i % 3], 0.4), Math.sin((j - 3) * 0.36) * 0.18, 0.08, -Math.cos((j - 3) * 0.36) * 0.16 + 0.08, 0.2, -(j - 3) * 0.36, 0, 0.8, 0.7, 2.4); bits.at(); }
      else if (i % 2) bits.lump(x / B, 0.05, z / B, 0.12 + s * 0.25, k([0x8a7cc0, 0xb8a8e8][i % 4 >> 1], 0.85), i, 0.2, 2, 0.7); }
    if (bits.size) { const b = toy(bits, w.skin); b.scale.setScalar(B); this.root.add(b); }
    if (theme === 'meadow' || theme === 'forest') this.grass(o.tufts ?? 5200, d, rnd, clear);
    if (theme !== 'space') for (let i = 0; i < 5; i++) { const m = new Maker(); cloud(m, i + 3); const c = new THREE.Group(), t = toy(m, w.skin, false); (t.children[0] as THREE.Mesh | undefined)?.scale.setScalar(1); c.add(t); c.scale.setScalar(6 + (i % 3) * 1.8); c.position.set(-80 + i * 40, 30 + (i * 7 % 17), -125 - (i % 2) * 25); this.clouds.push(c); this.root.add(c); }
    else this.planets();
    w.add(this.root); w.tick.push(this.step);
  }
  /** Set the light, haze and sky colors for this place. */
  light(): void {
    const w = this.w, d = this.mood, st = w.stage, C = (x: number) => new THREE.Color(x);
    w.scene.fog = new THREE.Fog(d.low, ...d.fog); st.sun.color.set(d.sun); st.sun.intensity = d.power; st.hemi.color.set(0xffffff); st.hemi.groundColor.set(d.g1); st.hemi.intensity = 0.45; w.scene.environmentIntensity = 0.55;
    const dir = new THREE.Vector3(-0.55, 0.85, 0.6).normalize(); st.sun.target.position.set(0, 0, -22); st.sun.position.copy(dir).multiplyScalar(60).add(st.sun.target.position); const sc = st.sun.shadow.camera; Object.assign(sc, { left: -30, right: 30, top: 30, bottom: -26, near: 5, far: 130 }); sc.updateProjectionMatrix();
    st.light(new THREE.Color(d.env[0] * 0.8, d.env[1] * 0.95, 1.25), new THREE.Color(0.95, 1, 1.05), C(d.g0).multiplyScalar(0.9), new THREE.Color(3, 2.6, 2), dir);
  }
  /** Go to this place, or leave it. */
  show(on: boolean): void { if (on && !this.root.visible) this.light(); this.root.visible = on; }
  /** Cut the grass around things standing on it: x, z and how far around. */
  mow(at: [number, number, number][]): void {
    const key = at.map((q) => q.map((v) => v.toFixed(1)).join()).join(';'), t = this.tufts; if (!t || key === this.mown) return; this.mown = key; const a = t.instanceMatrix.array as Float32Array; a.set(this.whole);
    for (let i = 0; i < t.count; i++) { const x = a[i * 16 + 12], z = a[i * 16 + 14]; for (const [u, v, r] of at) if ((x - u) ** 2 + ((z - v) * 0.8) ** 2 < r * r) { for (let j = 0; j < 12; j++) a[i * 16 + j] *= 0.0; break; } } t.instanceMatrix.needsUpdate = true;
  }
  height = (x: number, z: number): number => { if (this.o.theme === 'beach') return z < -34 ? -Math.min(3, (-34 - z) * 0.12) : 0; const q = this.o.hills ?? 1, e = Math.max(0, Math.min(1, (-z - 40) / 40)), u = e * e * (3 - 2 * e); return q * u * (4.5 + 4 * Math.sin(x * 0.055 + 1.1) + 2.6 * Math.sin(x * 0.11 + z * 0.05) + (-z - 60) * 0.03); };
  private ground(d: Mood, theme: Theme, _h: number): void {
    const W = 130, H = 90, v: number[] = [], ix: number[] = []; for (let j = 0; j <= H; j++) for (let i = 0; i <= W; i++) { const z = 14 - (j / H) ** 1.5 * 200, x = (i / W - 0.5) * (70 + (j / H) * 300); v.push(x, this.height(x, z), z); }
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const a = j * (W + 1) + i, b = a + 1, c = a + W + 1, e = c + 1; ix.push(a, b, c, b, e, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix); g.computeVertexNormals();
    const f = (c: number) => { const q = new THREE.Color(c); return `vec3(${q.r.toFixed(4)}, ${q.g.toFixed(4)}, ${q.b.toFixed(4)})`; };
    const look = theme === 'space' ? 'vec4 cr = texture2D(uNoise, p * 0.016 + 0.2); c *= 0.75 + 0.45 * smoothstep(0.05, 0.4, cr.b); sl += (texture2D(uSlope, p * 0.016 + 0.2).xy - 0.5) * 0.9;' : theme === 'beach' ? 'c *= 0.94 + 0.07 * sin(dot(p, vec2(0.3, 1.7)) * 2.0 + mid.r * 9.0); sl *= 0.6; float wet = smoothstep(-30.0, -35.0, p.y); c = mix(c, c * vec3(0.72, 0.62, 0.5), wet); gRough = mix(0.95, 0.25, wet);' : 'c = mix(c, c * vec3(1.3, 1.12, 0.62), smoothstep(0.52, 0.75, big.g) * 0.4);';
    const m = patch(new THREE.MeshStandardMaterial({ roughness: 0.95, envMapIntensity: 0.7 }), this.w.stage.shared, { key: 'kids-land-' + theme, bump: true, color: `vec2 p = vW.xz; vec4 big = texture2D(uNoise, p * 0.011), mid = texture2D(uNoise, p * 0.06 + 0.3), fin = texture2D(uNoise, p * 0.23); vec2 sl = (texture2D(uSlope, p * 0.23).zw - 0.5) * 0.6 + (texture2D(uSlope, p * 0.06 + 0.3).xy - 0.5) * 0.5; float dst = smoothstep(20.0, 110.0, -p.y); gRough = 0.95; vec3 c = mix(${f(d.g0)}, ${f(d.g1)}, smoothstep(0.3, 0.7, big.r * 0.5 + mid.r * 0.5)) * (0.78 + 0.4 * fin.g); ${look} c = mix(c, ${f(d.far)} * (0.8 + 0.3 * mid.r), dst * 0.6); gBump = vec3(sl.x, 0.0, sl.y) * (1.0 - dst); diffuseColor.rgb = c;` });
    const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; this.root.add(mesh);
    if (theme === 'beach') { const s = patch(new THREE.MeshStandardMaterial({ roughness: 0.08, transparent: true, envMapIntensity: 1.2 }), this.w.stage.shared, { key: 'kids-sea', bump: true, color: 'vec2 p = vW.xz; float t = uTime; vec2 a = texture2D(uSlope, p * 0.045 + t * 0.012).xy - 0.5, b = texture2D(uSlope, p * 0.11 - t * 0.017).xy - 0.5; float edge = -38.0 + sin(t * 0.7 + p.x * 0.06) * 1.3 + (texture2D(uNoise, p * 0.02 + 0.5).r - 0.5) * 3.0, deep = smoothstep(0.0, 34.0, edge - p.y); vec3 c = mix(vec3(0.16, 0.7, 0.68), vec3(0.01, 0.2, 0.5), deep); float fo = smoothstep(1.4, 0.0, abs(edge - p.y - 0.7)) + smoothstep(0.86, 1.0, sin((edge - p.y) * 0.55 - t * 0.9 + a.x * 5.0)) * smoothstep(22.0, 2.0, edge - p.y) * 0.75; c = mix(c, vec3(0.95), clamp(fo * smoothstep(0.25, 0.6, texture2D(uNoise, p * 0.13 + t * 0.01).a + 0.15), 0.0, 1.0)); gBump = vec3(a.x + b.x, 0.0, a.y + b.y) * 0.28; diffuseColor.rgb = c; diffuseColor.a = smoothstep(-0.4, 1.0, edge - p.y) * mix(0.75, 1.0, deep);' }); const q = new THREE.Mesh(new THREE.PlaneGeometry(420, 200).rotateX(-Math.PI / 2), s); q.position.set(0, 0.05, -134); q.receiveShadow = true; this.root.add(q); }
  }
  private sky(d: Mood, theme: Theme): void {
    const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { ...this.w.stage.shared, a: { value: new THREE.Color(d.top) }, b: { value: new THREE.Color(d.low) } }, vertexShader: 'varying vec3 p; void main() { p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: `varying vec3 p; uniform vec3 a, b; uniform sampler2D uNoise; uniform float uTime; void main() { vec3 q = normalize(p); float h = clamp(q.y, 0.0, 1.0); vec3 c = mix(b, a, pow(h, 0.5)); ${theme === 'space' ? 'vec2 s = q.xy / max(0.2, -q.z); vec4 n = texture2D(uNoise, s * 0.35), f = texture2D(uNoise, s * 3.1); c += vec3(0.35, 0.1, 0.45) * smoothstep(0.5, 0.8, n.r) * 0.5 + vec3(0.05, 0.2, 0.45) * smoothstep(0.5, 0.8, n.a) * 0.4; vec2 g = floor(s * 46.0), o = fract(s * 46.0) - 0.5; float r = fract(sin(dot(g, vec2(12.9, 78.2))) * 43758.5); c += vec3(1.3, 1.25, 1.5) * step(0.93, r) * smoothstep(0.3, 0.0, length(o)) * (0.5 + 0.5 * sin(uTime * 2.0 + r * 900.0));' : 'float n = texture2D(uNoise, q.xz / (q.y + 0.25) * 0.12 + uTime * 0.0008).r; c = mix(c, vec3(1.0), smoothstep(0.55, 0.9, n) * 0.25 * smoothstep(0.02, 0.3, h)); c += vec3(1.0, 0.85, 0.55) * pow(max(0.0, dot(q, normalize(vec3(-0.5, 0.42, -1.0)))), 60.0) * 0.5;'} gl_FragColor = vec4(c, 1.0); }` });
    const s = new THREE.Mesh(new THREE.SphereGeometry(330, 40, 24), m); s.renderOrder = -10; s.frustumCulled = false; this.root.add(s);
  }
  private grass(n: number, d: Mood, rnd: () => number, clear: (x: number, z: number) => boolean): void {
    const m = patch(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9, envMapIntensity: 0.5 }), this.w.stage.shared, { key: 'kids-blades', vert: '\n#ifdef USE_INSTANCING\n vec3 at = instanceMatrix[3].xyz; transformed.xz += vec2(sin(uTime * 1.7 + at.x * 0.5 + at.z * 0.3), cos(uTime * 1.3 + at.z * 0.5)) * position.y * position.y * 0.5;\n#endif\n' });
    const mesh = new THREE.InstancedMesh(blades(), m, n), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), U = new THREE.Vector3(0, 1, 0), c0 = new THREE.Color(d.g0), c1 = new THREE.Color(d.g1), c = new THREE.Color(); let i = 0;
    for (let tries = 0; i < n && tries < n * 2; tries++) { const z = -5 - rnd() ** 1.6 * 60, x = (rnd() - 0.5) * (12 - z * 1.35); if (clear(x, z)) continue; const s = 0.6 + rnd() * 0.9; mesh.setMatrixAt(i, M.compose(new THREE.Vector3(x, this.height(x, z), z), Q.setFromAxisAngle(U, rnd() * 6.28), new THREE.Vector3(s, s * (0.8 + rnd() * 0.5), s))); mesh.setColorAt(i, c.copy(c0).lerp(c1, rnd()).multiplyScalar(1.15)); i++; }
    this.tufts = mesh; this.whole = (mesh.instanceMatrix.array as Float32Array).slice(); mesh.count = i; mesh.receiveShadow = true; mesh.frustumCulled = false; this.root.add(mesh);
  }
  private planets(): void { for (const [x, y, z, r, a, b, ring] of [[-46, 34, -130, 11, 0xff9a5a, 0xffd08a, 1], [38, 46, -150, 7, 0x5ad0e8, 0x2f7ad0, 0], [66, 20, -160, 15, 0xe87ac0, 0x9a4ad0, 0]] as const) { const m = new Maker(); m.ball(0, 0, 0, 1, k(a, 0.7), 1, 1, 1, 48); if (ring) { m.add(new THREE.RingGeometry(1.35, 2.0, 60), k(0xffe6c0, 0.6, { glow: 0.2 }), 0, 0, 0, -1.2, 0.25, 0); m.add(new THREE.RingGeometry(1.35, 2.0, 60).scale(1, 1, 1).rotateY(Math.PI), k(0xffe6c0, 0.6, { glow: 0.2 }), 0, 0, 0, -1.2, 0.25, 0); } const g = m.geo(), p = g.attributes.position, c = g.attributes.color, B = new THREE.Color(b), A = new THREE.Color(); for (let i = 0; i < p.count; i++) if (Math.hypot(p.getX(i), p.getY(i), p.getZ(i)) < 1.1) { A.setRGB(c.getX(i), c.getY(i), c.getZ(i)).lerp(B, 0.5 + 0.5 * Math.sin(p.getY(i) * 9 + Math.sin(p.getX(i) * 3))); c.setXYZ(i, A.r, A.g, A.b); } const t = toy(g, this.w.skin, false); t.scale.setScalar(r); t.position.set(x, y, z); t.material = (t.material as THREE.Material); this.spin.push(t); this.root.add(t); } }
  private step = (dt: number): void => { for (const c of this.clouds) { c.position.x += dt * 0.7; if (c.position.x > 110) c.position.x = -110; } for (const s of this.spin) s.rotation.y += dt * 0.04; };
  drop(): void { this.root.removeFromParent(); this.w.tick = this.w.tick.filter((f) => f !== this.step); this.root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); if (m.material !== this.w.skin.toy) (m.material as THREE.Material).dispose(); } }); }
}
