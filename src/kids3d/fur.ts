// The surfaces of the toddler games' 3D world: soft fur made of thin layers, plus plain toy surfaces.
import * as THREE from 'three';
import { patch, type Shared, type Stage } from '../gfx/stage';
import type { Look, Maker } from '../gfx/maker';

/** How many layers of fur to draw, by quality. */
export const SHELLS = { low: 6, medium: 11, high: 16 } as const;

const HEAD = 'attribute vec4 aMask; attribute vec2 aSurf; attribute float iH; varying vec4 vMask; varying vec2 vSurf; varying float vH; uniform float uWet, uShells;';
/** Look.b is the length of the fur; `a` makes a part shine softly at the edges; id 0.5 sways in the wind; id 0.6 is water-clear. */
const VERT = /* glsl */`vMask = aMask; vSurf = aSurf; vH = iH / uShells;
  if (aMask.y > 0.0) { float h = vH; vec3 n = normalize(normal); transformed += (n * h + vec3(sin(uTime * 1.3 + position.x * 3.0) * 0.12, -0.42, 0.1) * h * h) * aMask.y * mix(1.0, 0.45, uWet); }
  if (aMask.w > 0.45 && aMask.w < 0.55) { vec3 at = (modelMatrix * vec4(position, 1.0)).xyz; transformed.xz += vec2(sin(uTime * 1.6 + at.x * 0.5), cos(uTime * 1.2 + at.z * 0.5)) * max(0.0, position.y) * 0.035; }`;
const COLOR = /* glsl */`gRough = vSurf.y; gMetal = vSurf.x; edgeG = vec3(0.0);
  vec3 N = normalize(vNormal), V = normalize(vViewPosition); float fr = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
  if (vMask.y > 0.001) {
    vec3 q = vO * 34.0, c = floor(q); float r = h31(c); vec3 j = vec3(h31(c + 3.1), h31(c + 7.7), h31(c + 1.3)) - 0.5; float d = length(q - c - 0.5 - j * 0.5);
    float tall = 0.4 + 0.6 * r; if (vH > 0.0 && (vH > tall || d > 0.95 * (1.0 - 0.72 * vH / tall))) discard;
    float cl = texture2D(uNoise, vO.xy * 0.33 + vO.z * 0.21).g; diffuseColor.rgb *= mix(0.6, 1.08, sqrt(vH)) * (0.72 + 0.12 * r + 0.16 * cl); gRough = mix(0.95, 0.4, uWet); diffuseColor.rgb *= 1.0 - 0.3 * uWet;
    edgeG = diffuseColor.rgb * fr * (0.3 + 0.7 * vH) * 0.35 + diffuseColor.rgb * vMask.z * (0.4 + 0.6 * vH);
  } else { if (vH > 0.0) discard; edgeG = diffuseColor.rgb * (vMask.z + fr * 0.22 * vMask.x); }`;
const FHEAD = 'vec3 edgeG; float h31(vec3 p) { p = fract(p * vec3(0.1031, 0.1137, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }';

export interface Skins { toy: THREE.MeshStandardMaterial; clear: THREE.MeshPhysicalMaterial }
/** One material draws everything solid: fur, skin, wood, metal. `clear` is for glassy things. */
export function skins(stage: Stage): Skins {
  const shared: Shared = stage.shared; shared.uWet ??= { value: 0 }; shared.uShells ??= { value: SHELLS.medium };
  const p = { key: 'kids-toy', head: HEAD, vert: VERT, fhead: FHEAD, color: COLOR, glow: 'gGlow = edgeG;' };
  const toy = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, envMapIntensity: 0.9 }), shared, p);
  const clear = patch(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.05, transparent: true, opacity: 0.45, envMapIntensity: 1.6 }), shared, { ...p, key: 'kids-clear' });
  return { toy, clear };
}

/** Pick out the furry triangles, so only those are drawn in layers. */
function furry(g: THREE.BufferGeometry): THREE.BufferGeometry | null {
  const mask = g.attributes.aMask.array as Float32Array, keep: number[] = [];
  for (let t = 0; t < mask.length / 12; t++) if (mask[t * 12 + 1] > 0) keep.push(t);
  if (!keep.length) return null;
  const out = new THREE.BufferGeometry();
  for (const [name, at] of Object.entries(g.attributes)) { const w = at.itemSize * 3, src = at.array as Float32Array, dst = new Float32Array(keep.length * w); keep.forEach((t, i) => dst.set(src.subarray(t * w, t * w + w), i * w)); out.setAttribute(name, new THREE.BufferAttribute(dst, at.itemSize)); }
  return out;
}

/** A model ready to show, with its layers of fur. */
export function toy(m: Maker | THREE.BufferGeometry, skin: Skins, shadow = true): THREE.Mesh {
  const g = m instanceof THREE.BufferGeometry ? m : m.geo(), mesh = new THREE.Mesh(g, skin.toy); mesh.castShadow = shadow; mesh.receiveShadow = true;
  const f = furry(g);
  if (f) {
    const n = SHELLS.high, h = new Float32Array(n).map((_, i) => i + 1); f.setAttribute('iH', new THREE.InstancedBufferAttribute(h, 1));
    const s = new THREE.InstancedMesh(f, skin.toy, n), I = new THREE.Matrix4(); for (let i = 0; i < n; i++) s.setMatrixAt(i, I); s.receiveShadow = true; s.frustumCulled = false; s.name = 'fur';
    s.onBeforeRender = () => { /* the number of layers follows the quality */ }; mesh.add(s);
  }
  return mesh;
}
/** Set how many fur layers are drawn everywhere under `root`. */
export function setShells(root: THREE.Object3D, stage: Stage): void {
  const n = SHELLS[stage.quality]; stage.shared.uShells.value = n; root.traverse((o) => { if (o.name === 'fur') (o as THREE.InstancedMesh).count = n; });
}
/** Recolor a model by place: patches, stripes and masks. */
export function paint(g: THREE.BufferGeometry, fn: (x: number, y: number, z: number, c: THREE.Color, fur: number) => void): THREE.BufferGeometry {
  const p = g.attributes.position, c = g.attributes.color, m = g.attributes.aMask, C = new THREE.Color();
  for (let i = 0; i < p.count; i++) { C.setRGB(c.getX(i), c.getY(i), c.getZ(i)); fn(p.getX(i), p.getY(i), p.getZ(i), C, m.getY(i)); c.setXYZ(i, C.r, C.g, C.b); }
  return g;
}
export const k = (c: number, rough = 0.6, more: Partial<Look> = {}): Look => ({ c, rough, a: 1, ...more });
export const fur = (c: number, len = 0.1): Look => ({ c, rough: 0.95, b: len });
