// The three police dogs as they are drawn: real shapes, bent by a skeleton here rather than on the graphics card, with a coat of fur close up.
// All three were made from "Dog Dachshund -Tacskó" by PusztaiAndras (CC BY 4.0). See public/harbor/dogs/credits.txt.
import * as THREE from 'three';
import { Flock } from '../gfx/flock';
import { patch, type Quality, type Shared } from '../gfx/stage';
import { Hound, bend, type Doing, type Frame } from './hound';
import { HOUND } from './surfaces';

const DIR = '/harbor/dogs/', V1 = '?v=1', FILES = ['biscuit', 'duchess', 'pretzel'], WHITE = new THREE.Color(1, 1, 1);
interface Dog3 { flock: Flock; moves: Hound; rest: Float32Array; nor: Float32Array; J: Uint8Array; W: Uint8Array; pos: THREE.BufferAttribute; out: THREE.BufferAttribute }
export class Kennel {
  private dogs: (Dog3 | 'wait' | 'none' | undefined)[] = [];
  constructor(private parent: THREE.Object3D, private shared: Shared, private quality: () => Quality) {}
  /** Whether this dog can be drawn yet. Asking for it starts it loading. */
  has(kind: number): boolean { const d = this.dogs[kind]; if (d === undefined) { this.dogs[kind] = 'wait'; this.load(kind).catch((e) => { console.warn('The dog could not be loaded', e); this.dogs[kind] = 'none'; }); } return typeof d === 'object'; }
  get state(): string { return this.dogs.map((d) => (typeof d === 'object' ? 'here' : d ?? '')).join(); }
  private async load(kind: number): Promise<void> {
    const n = DIR + FILES[kind], get = async (u: string): Promise<Response> => { const r = await fetch(u + V1); if (!r.ok) throw new Error(`${u} ${r.status}`); return r; }, zip = await (await get(`${n}.bin`)).arrayBuffer(), h2 = new Uint8Array(zip, 0, 2), b = h2[0] === 0x1f && h2[1] === 0x8b ? await new Response(new Blob([zip]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : zip;
    const map = await new THREE.TextureLoader().loadAsync(`${n}${this.quality() === 'low' ? '-small' : ''}.webp${V1}`); map.flipY = false; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
    const L = new DataView(b).getUint32(0, true), hd = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, L))) as Frame & { v: number; i: number }, D = new DataView(b, 4 + L), N = hd.v, rest = new Float32Array(N * 3), nor = new Float32Array(N * 3), uv = new Float32Array(N * 2), coat = new Float32Array(N * 2), J = new Uint8Array(N * 4), W = new Uint8Array(N * 4);
    for (let i = 0; i < N; i++) { const o = i * 28; for (let c = 0; c < 3; c++) { rest[i * 3 + c] = D.getInt16(o + c * 2, true) / 25000; nor[i * 3 + c] = D.getInt8(o + 6 + c) / 127; } coat[i * 2] = D.getUint8(o + 14) / 5000; coat[i * 2 + 1] = D.getUint8(o + 9); uv[i * 2] = D.getUint16(o + 10, true) / 65535; uv[i * 2 + 1] = D.getUint16(o + 12, true) / 65535; for (let c = 0; c < 4; c++) { J[i * 4 + c] = D.getUint8(o + 16 + c); W[i * 4 + c] = D.getUint8(o + 20 + c); } }
    const g = new THREE.BufferGeometry(), pos = new THREE.BufferAttribute(rest.slice(), 3), out = new THREE.BufferAttribute(nor.slice(), 3); pos.setUsage(THREE.DynamicDrawUsage); out.setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', pos); g.setAttribute('normal', out); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aCoat', new THREE.BufferAttribute(coat, 2)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(b.slice(4 + L + N * 28, 4 + L + N * 28 + hd.i * 2)), 1));
    const mat = patch(new THREE.MeshStandardMaterial({ map, roughness: 0.85, envMapIntensity: 0.7, side: THREE.DoubleSide }), this.shared, HOUND), shade = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
    // Only the dog itself throws a shadow, not every layer of its fur.
    shade.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 iS;').replace('#include <begin_vertex>', '#include <begin_vertex>\nif (iS.x > 0.0) transformed = vec3(0.0, 0.3, 0.0);'); }; shade.customProgramCacheKey = () => 'nh-hound-shade';
    const flock = new Flock(g, mat, this.parent, true, 16, shade); flock.begin().end(); this.dogs[kind] = { flock, moves: new Hound(hd), rest, nor, J, W, pos, out };
  }
  begin(): void { for (const d of this.dogs) if (typeof d === 'object') d.flock.begin(); }
  end(): void { for (const d of this.dogs) if (typeof d === 'object') d.flock.end(); }
  /** Pose the dog and draw it. `far` is how far off the camera is. */
  put(kind: number, at: THREE.Matrix4, o: Doing, dt: number, far: number): void {
    const d = this.dogs[kind]; if (typeof d !== 'object') return; d.moves.step(Math.min(dt, 0.1), o); bend(d.moves.out, d.rest, d.nor, d.J, d.W, d.pos.array as Float32Array, d.out.array as Float32Array); d.pos.needsUpdate = d.out.needsUpdate = true;
    const q = this.quality(), most = q === 'high' ? 14 : q === 'medium' ? 8 : 0, n = far < 7 ? most : far < 15 ? Math.ceil(most / 2) : 0; for (let k = 0; k <= n; k++) d.flock.put(at, WHITE, WHITE, n ? k / n : 0);
  }
  /** Where the head is, in the dog's own space. */
  head(kind: number): readonly number[] { const d = this.dogs[kind]; return typeof d === 'object' ? d.moves.P[5] : [0, 0, 0]; }
}
