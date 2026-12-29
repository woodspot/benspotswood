// Drawing the western streets from the ground: a few squares at a time as they come near, with country and sea around them.
import * as THREE from 'three';
import { Flock } from '../gfx/flock';
import type { Quality } from '../gfx/stage';
import type { Square } from './far';
import { LOT, code } from './coast';
import { CoastView } from './coastview';

const SIDE = 4, WIDE = LOT * SIDE;
export type Fill = (l: Square[], roads: Flock, blocks: Flock, walls: Flock) => number;
interface Chunk { x: number; z: number; l: Flock[] }
export class FarView {
  group = new THREE.Group(); /** Streets and ground, which a wet street does not mirror. */ flat = new THREE.Group(); private chunks = new Map<string, Chunk>(); private at = { x: 1e9, z: 0 }; private slab = new THREE.BoxGeometry(1, 1, 1).translate(0, -0.5, 0); private box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0); coast: CoastView;
  constructor(parent: THREE.Object3D, private squares: Map<number, Square>, private road: THREE.Material, private block: THREE.Material, private wall: THREE.Material, private fill: Fill, mat: ConstructorParameters<typeof CoastView>[1], kit: THREE.Material, sea: THREE.Material, quality: Quality) {
    parent.add(this.group); this.group.add(this.flat); this.coast = new CoastView(this.flat, mat, kit, quality, true); const q = new THREE.Mesh(new THREE.PlaneGeometry(13300, 4600).rotateX(-Math.PI / 2).translate(-8350, -1.22, 2900), sea); this.flat.add(q);
  }
  /** Call every frame with where the eye is and how far it can see. */
  tick(cam: THREE.Vector3, far: number): void {
    const show = cam.x < -1000 + far; this.group.visible = show; if (!show) return; this.coast.tick(cam); const jump = Math.hypot(cam.x - this.at.x, cam.z - this.at.z) > 250; this.at = { x: cam.x, z: cam.z }; let left = jump ? 99 : 1; const gap = (i: number, j: number) => Math.hypot(Math.max(i * WIDE - cam.x, cam.x - (i + 1) * WIDE, 0), Math.max(j * WIDE - cam.z, cam.z - (j + 1) * WIDE, 0)), R = Math.ceil(far / WIDE) + 1, ci = Math.floor(cam.x / WIDE), cj = Math.floor(cam.z / WIDE);
    const want: [number, number, number][] = []; for (let i = ci - R; i <= ci + R; i++) for (let j = cj - R; j <= cj + R; j++) { const d = gap(i, j); if (d < far && !this.chunks.has(`${i},${j}`)) want.push([d, i, j]); } want.sort((a, b) => a[0] - b[0]); for (const [, i, j] of want) { if (left-- <= 0) break; this.chunks.set(`${i},${j}`, this.make(i, j)); }
    for (const [k, c] of this.chunks) if (gap(c.x, c.z) > far + 260) { for (const f of c.l) f.drop(); this.chunks.delete(k); }
  }
  private make(i: number, j: number): Chunk {
    const l: Square[] = []; for (let a = 0; a < SIDE; a++) for (let b = 0; b < SIDE; b++) { const s = this.squares.get(code(i * SIDE + a, j * SIDE + b)); if (s && s.i !== -10) l.push(s); } if (!l.length) return { x: i, z: j, l: [] };
    const roads = new Flock(this.slab, this.road, this.flat, false, 48), blocks = new Flock(this.slab, this.block, this.flat, false, 20), walls = new Flock(this.box, this.wall, this.group, true, 100), high = this.fill(l, roads, blocks, walls), out: Flock[] = [];
    for (const f of [roads, blocks, walls]) { f.end(); if (!f.n) { f.drop(); continue; } const h = f === walls ? high / 2 : 0; f.mesh.frustumCulled = true; f.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3((i + 0.5) * WIDE, h, (j + 0.5) * WIDE), Math.hypot(WIDE * 0.75, h)); out.push(f); } return { x: i, z: j, l: out };
  }
}
