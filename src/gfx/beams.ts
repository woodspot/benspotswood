// Light drawn as thin sheets that always face the camera: beams, bolts and trails.
import * as THREE from 'three';

const LIGHT = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide } as const;
/** Beams, bolts and engine trails: thin sheets that always face the camera. */
export class Beams {
  mesh: THREE.Mesh; private n = 0; private pos: Float32Array; private col: Float32Array; private geo = new THREE.BufferGeometry(); private d = new THREE.Vector3(); private v = new THREE.Vector3();
  constructor(private cap: number, private cam: THREE.Camera) {
    this.pos = new Float32Array(cap * 12); this.col = new Float32Array(cap * 16); const uv = new Float32Array(cap * 8), ix = new Uint32Array(cap * 6); for (let i = 0; i < cap; i++) { uv.set([0, -1, 0, 1, 1, -1, 1, 1], i * 8); ix.set([0, 1, 2, 1, 3, 2].map((k) => k + i * 4), i * 6); }
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); this.geo.setAttribute('aC', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage)); this.geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); this.geo.setIndex(new THREE.BufferAttribute(ix, 1));
    this.mesh = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({ ...LIGHT, vertexShader: 'attribute vec4 aC; varying vec4 vC; varying vec2 vU; void main() { vC = aC; vU = uv; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec4 vC; varying vec2 vU; void main() { float y = clamp(1.0 - abs(vU.y), 0.0, 1.0), a = y * y * abs(vC.a); vec3 c = vC.a < 0.0 ? vC.rgb : mix(vC.rgb, vec3(1.0), smoothstep(0.55, 0.95, y) * 0.85); gl_FragColor = vec4(c * a, a); }' })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
  }
  begin(): void { this.n = 0; }
  /** One straight piece. A brightness below 0 leaves out the white-hot middle. */
  add(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, w0: number, w1: number, c: THREE.Color, a0: number, a1 = a0): void {
    if (this.n >= this.cap) return; const k = this.n++, d = this.d.set(x1 - x0, y1 - y0, z1 - z0), v = this.v.copy(this.cam.position); v.x -= x0; v.y -= y0; v.z -= z0; d.cross(v).normalize(); const p = this.pos, q = this.col; let i = k * 12;
    for (const [x, y, z, w] of [[x0, y0, z0, -w0], [x0, y0, z0, w0], [x1, y1, z1, -w1], [x1, y1, z1, w1]]) { p[i++] = x + d.x * w; p[i++] = y + d.y * w; p[i++] = z + d.z * w; } i = k * 16; for (const a of [a0, a0, a1, a1]) { q[i++] = c.r; q[i++] = c.g; q[i++] = c.b; q[i++] = a; }
  }
  end(): void { this.geo.setDrawRange(0, this.n * 6); for (const [k, s] of [['position', 12], ['aC', 16]] as const) { const t = this.geo.attributes[k] as THREE.BufferAttribute; t.clearUpdateRanges(); t.addUpdateRange(0, this.n * s); t.needsUpdate = true; } }
}
