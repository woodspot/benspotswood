// Black lines on the road, where tires have been sliding. The oldest are used again when there are too many.
import * as THREE from 'three';

interface Track { x: number; z: number; ax: number; az: number; a: number; on: boolean }
export class Skids {
  mesh: THREE.Mesh; private at = 0; private pos: THREE.BufferAttribute; private dark: THREE.BufferAttribute; private last = new Map<number, Track>();
  constructor(private max = 900) {
    const g = new THREE.BufferGeometry(), idx = new Uint32Array(max * 6); for (let n = 0; n < max; n++) idx.set([0, 1, 2, 2, 1, 3].map((k) => n * 4 + k), n * 6); this.pos = new THREE.BufferAttribute(new Float32Array(max * 12), 3).setUsage(THREE.DynamicDrawUsage); this.dark = new THREE.BufferAttribute(new Float32Array(max * 4), 1).setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', this.pos); g.setAttribute('dark', this.dark); g.setIndex(new THREE.BufferAttribute(idx, 1));
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: THREE.DoubleSide, vertexShader: 'attribute float dark; varying float vA; varying float vD; void main() { vA = dark; vec4 p = modelViewMatrix * vec4(position, 1.0); vD = -p.z; gl_Position = projectionMatrix * p; }', fragmentShader: 'varying float vA; varying float vD; void main() { gl_FragColor = vec4(0.012, 0.012, 0.014, vA * (1.0 - smoothstep(60.0, 130.0, vD))); }' }); this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.mesh.visible = false;
  }
  clear(): void { (this.dark.array as Float32Array).fill(0); this.dark.clearUpdateRanges(); this.dark.needsUpdate = true; this.last.clear(); this.mesh.visible = false; }
  /** One wheel, once a frame. a is how dark, or 0 for rolling. */
  wheel(id: number, x: number, z: number, y: number, a: number, wide = 0.1): void {
    const o = this.last.get(id); if (a <= 0.02) { if (o) o.on = false; return; } if (!o || !o.on || Math.hypot(x - o.x, z - o.z) > 4) { this.last.set(id, { x, z, ax: 0, az: 0, a: 0, on: true }); return; } const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz); if (d < 0.22) return; const nx = -dz / d * wide, nz = dx / d * wide, P = this.pos.array as Float32Array, k = this.at++ % this.max, px = o.a ? o.ax : nx, pz = o.a ? o.az : nz;
    P.set([o.x - px, y, o.z - pz, o.x + px, y, o.z + pz, x - nx, y, z - nz, x + nx, y, z + nz], k * 12); (this.dark.array as Float32Array).set([o.a, o.a, a, a], k * 4); this.pos.addUpdateRange(k * 12, 12); this.dark.addUpdateRange(k * 4, 4); this.pos.needsUpdate = this.dark.needsUpdate = true; this.mesh.visible = true; Object.assign(o, { x, z, ax: nx, az: nz, a });
  }
}
