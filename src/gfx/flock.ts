// Many copies of one model, drawn together. Fill it afresh with begin / put / end.
import * as THREE from 'three';
const WHITE = new THREE.Color(1, 1, 1);
export class Flock {
  n = 0; mesh!: THREE.InstancedMesh; private cap = 0; private a!: THREE.InstancedBufferAttribute; private b!: THREE.InstancedBufferAttribute; private s!: THREE.InstancedBufferAttribute;
  constructor(private geo: THREE.BufferGeometry, private mat: THREE.Material, private parent: THREE.Object3D, private shade = true, cap = 16, private depth?: THREE.Material) { this.grow(cap); }
  private grow(cap: number): void {
    const old = this.mesh, g = new THREE.BufferGeometry(); for (const k in this.geo.attributes) g.setAttribute(k, this.geo.attributes[k]); if (this.geo.index) g.setIndex(this.geo.index);
    const mk = (n: number, was?: THREE.InstancedBufferAttribute) => { const t = new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n); if (was) (t.array as Float32Array).set(was.array as Float32Array); t.setUsage(THREE.DynamicDrawUsage); return t; };
    this.a = mk(3, this.a); this.b = mk(3, this.b); this.s = mk(4, this.s); g.setAttribute('iA', this.a); g.setAttribute('iB', this.b); g.setAttribute('iS', this.s);
    const m = new THREE.InstancedMesh(g, this.mat, cap); if (old) { (m.instanceMatrix.array as Float32Array).set(old.instanceMatrix.array as Float32Array); m.renderOrder = old.renderOrder; m.visible = old.visible; this.parent.remove(old); old.dispose(); }
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = this.shade; m.receiveShadow = true; if (this.depth) m.customDepthMaterial = this.depth; this.mesh = m; this.cap = cap; this.parent.add(m);
  }
  begin(): this { this.n = 0; return this; }
  put(m: THREE.Matrix4, a: THREE.Color = WHITE, b: THREE.Color = WHITE, s0 = 0, s1 = 0, s2 = 0, s3 = 0): void {
    if (this.n >= this.cap) this.grow(this.cap * 2); const k = this.n++; m.toArray(this.mesh.instanceMatrix.array, k * 16);
    const A = this.a.array, B = this.b.array, S = this.s.array; A[k * 3] = a.r; A[k * 3 + 1] = a.g; A[k * 3 + 2] = a.b; B[k * 3] = b.r; B[k * 3 + 1] = b.g; B[k * 3 + 2] = b.b; S[k * 4] = s0; S[k * 4 + 1] = s1; S[k * 4 + 2] = s2; S[k * 4 + 3] = s3;
  }
  end(): void {
    this.mesh.count = this.n; this.mesh.visible = this.n > 0; if (!this.n) return;
    for (const [t, w] of [[this.mesh.instanceMatrix, 16], [this.a, 3], [this.b, 3], [this.s, 4]] as const) { t.clearUpdateRanges(); t.addUpdateRange(0, this.n * w); t.needsUpdate = true; }
  }
  drop(): void { this.parent.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.dispose(); }
}
