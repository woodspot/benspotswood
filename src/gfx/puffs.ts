// Loose bits in the air: smoke, fire, sparks, spray and cloud. Each is a soft round patch torn up by noise.
import * as THREE from 'three';
export interface Puff { x: number; y: number; z: number; vx?: number; vy?: number; vz?: number; life: number; size: number; grow?: number; c: THREE.Color; alpha?: number; heat?: number; drag?: number; drop?: number; spin?: number }
export class Puffs {
  points: THREE.Points; private geo = new THREE.BufferGeometry(); private at = 0; private live = 0; private pos: Float32Array; private vel: Float32Array; private t: Float32Array; private full: Float32Array; private look: Float32Array; private col: Float32Array; private more: Float32Array; mat: THREE.ShaderMaterial; private set: Float32Array;
  constructor(private n: number, private glow: boolean, noise: THREE.Texture) {
    this.pos = new Float32Array(n * 3).fill(-9999); this.vel = new Float32Array(n * 3); this.t = new Float32Array(n); this.full = new Float32Array(n).fill(1); this.look = new Float32Array(n * 4); this.col = new Float32Array(n * 3); this.more = new Float32Array(n * 2); this.set = new Float32Array(n * 5);
    const a = (k: string, d: Float32Array, s: number) => { const q = new THREE.BufferAttribute(d, s); q.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute(k, q); }; a('position', this.pos, 3); a('aLook', this.look, 4); a('aCol', this.col, 3);
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { uPx: { value: 1 }, uNoise: { value: noise }, uSun: { value: new THREE.Color(1, 1, 1) }, uShade: { value: new THREE.Color(0.45, 0.5, 0.6) } },
      vertexShader: `attribute vec4 aLook; attribute vec3 aCol; uniform float uPx; varying vec3 vC; varying vec4 vL; void main() { vC = aCol; vL = aLook; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_PointSize = aLook.y > 0.0 ? clamp(aLook.x * uPx / max(0.01, -p.z), 1.0, 900.0) : 0.0; }`,
      fragmentShader: glow ? `varying vec3 vC; varying vec4 vL; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = pow(max(0.0, 1.0 - d), 2.2) * vL.y; if (a < 0.004) discard; gl_FragColor = vec4(mix(vC, vec3(1.0), pow(max(0.0, 1.0 - d), 6.0) * 0.6) * 2.4, a); }`
        : `varying vec3 vC; varying vec4 vL; uniform sampler2D uNoise; uniform vec3 uSun, uShade; void main() { vec2 p = (gl_PointCoord - 0.5) * 2.0; float d = length(p); if (d > 1.0) discard; float s = sin(vL.z), c = cos(vL.z); vec2 q = mat2(c, -s, s, c) * p; float n = texture2D(uNoise, q * 0.17 + vL.z * 0.31).a, n2 = texture2D(uNoise, q * 0.45 + vL.z * 0.7).a;
          float den = (1.0 - d * d) * 1.5 - (1.0 - (n * 0.7 + n2 * 0.4)) * 1.25; float a = smoothstep(0.0, 0.55, den) * vL.y; if (a < 0.004) discard; float li = clamp(0.5 - p.y * 0.42 - p.x * 0.18 + (n - 0.5) * 0.8, 0.0, 1.0); vec3 col = vC * mix(uShade, uSun, li);
          vec3 fire = mix(vec3(1.6, 0.16, 0.02), vec3(3.6, 1.7, 0.4), smoothstep(0.2, 0.9, den * vL.w)); col = mix(col, fire, clamp(vL.w * smoothstep(0.0, 0.6, den + vL.w * 0.4), 0.0, 1.0)); gl_FragColor = vec4(col, a); }` });
    this.points = new THREE.Points(this.geo, this.mat); this.points.frustumCulled = false; this.points.renderOrder = glow ? 7 : 6;
  }
  add(p: Puff): void {
    const k = this.at; this.at = (k + 1) % this.n; this.live = Math.max(this.live, k + 1); this.pos[k * 3] = p.x; this.pos[k * 3 + 1] = p.y; this.pos[k * 3 + 2] = p.z; this.vel[k * 3] = p.vx ?? 0; this.vel[k * 3 + 1] = p.vy ?? 0; this.vel[k * 3 + 2] = p.vz ?? 0; this.t[k] = this.full[k] = p.life;
    this.look[k * 4 + 2] = Math.random() * 6.28; this.col[k * 3] = p.c.r; this.col[k * 3 + 1] = p.c.g; this.col[k * 3 + 2] = p.c.b; this.set.set([p.size, p.grow ?? 0, p.alpha ?? 1, p.heat ?? 0, p.spin ?? 0], k * 5); this.more[k * 2] = p.drag ?? 0; this.more[k * 2 + 1] = p.drop ?? 0;
  }
  step(dt: number, px: number): void {
    this.mat.uniforms.uPx.value = px;
    for (let k = 0; k < this.live; k++) {
      if (this.t[k] <= 0) { this.look[k * 4 + 1] = 0; continue; } this.t[k] -= dt; const u = Math.max(0, this.t[k] / this.full[k]), i = k * 3, s = k * 5, dr = Math.exp(-this.more[k * 2] * dt); this.vel[i + 1] -= this.more[k * 2 + 1] * dt;
      for (let a = 0; a < 3; a++) { this.vel[i + a] *= dr; this.pos[i + a] += this.vel[i + a] * dt; }
      this.look[k * 4] = this.set[s] * (1 + this.set[s + 1] * (1 - u)); this.look[k * 4 + 1] = this.set[s + 2] * Math.min(1, u * 1.6) * Math.min(1, (1 - u) * 12 + (this.glow ? 0.5 : 0)); this.look[k * 4 + 2] += this.set[s + 4] * dt; this.look[k * 4 + 3] = this.set[s + 3] * Math.max(0, u * 1.8 - 0.8);
    }
    for (const a of ['position', 'aLook', 'aCol']) (this.geo.attributes[a] as THREE.BufferAttribute).needsUpdate = true; this.geo.setDrawRange(0, this.live);
  }
  clear(): void { this.t.fill(0); }
}
