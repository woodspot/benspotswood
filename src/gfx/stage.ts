// The camera, the light, the finishing passes and the quality setting: the same for every 3D game.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { noiseTexture, slopeTexture } from './noise';

export type Quality = 'low' | 'medium' | 'high';
export interface Shared { [k: string]: { value: unknown } }
const LENS = { name: 'Lens', uniforms: { tDiffuse: { value: null }, uBlur: { value: 0 }, uFocus: { value: 0.5 }, uBand: { value: 0.22 }, uSize: { value: new THREE.Vector2(1, 1) }, uDark: { value: 0.45 }, uSat: { value: 1.1 }, uLow: { value: new THREE.Color(1, 1, 1) }, uHigh: { value: new THREE.Color(1, 1, 1) }, uFlash: { value: new THREE.Color(0, 0, 0) }, uDrops: { value: 0 }, uTime: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: /* glsl */`
varying vec2 vUv; uniform sampler2D tDiffuse; uniform float uBlur, uFocus, uBand, uDark, uSat; uniform vec2 uSize; uniform vec3 uLow, uHigh, uFlash; uniform float uDrops, uTime; vec2 rnd(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5); }
void main() { vec2 at = vUv; float wetG = 0.0;
  // Raindrops on the lens, near the edges, each bending what is behind it.
  if (uDrops > 0.01) for (int k = 0; k < 2; k++) { float s = k == 0 ? 6.0 : 11.0; vec2 p = vUv * vec2(uSize.x / uSize.y, 1.0) * s, i = floor(p); vec2 h = rnd(i + float(k) * 7.0); float life = fract(uTime * 0.045 * (0.6 + h.y) + h.x * 9.0); vec2 o = fract(p) - 0.5 - (rnd(i + 5.0) - 0.5) * 0.5; o.y += smoothstep(0.55, 1.0, life) * 0.25; float r = (0.06 + 0.13 * h.y) * smoothstep(0.0, 0.03, life) * smoothstep(1.0, 0.75, life), e = smoothstep(0.22, 0.62, length(vUv - 0.5)), m = step(h.x, 0.42) * uDrops * e * smoothstep(r, r * 0.75, length(o * vec2(1.0, 0.86))); at -= o * m * 0.42 / s * 2.2; wetG += m * (0.05 * smoothstep(0.3 * r, r, length(o - vec2(0.0, r * 0.3)))); }
  float d = max(0.0, abs(vUv.y - uFocus) - uBand) * 1.8, r = uBlur * d * d * 26.0; vec3 c = texture2D(tDiffuse, at).rgb * (1.0 - wetG * 3.0);
  if (r > 0.4) { float w = 1.0; for (int k = 1; k < 20; k++) { float f = float(k), a = f * 2.39996, l = sqrt(f / 19.0) * r; vec3 s = texture2D(tDiffuse, vUv + vec2(cos(a), sin(a)) * l / uSize).rgb; float q = 1.0 + min(3.0, dot(s, vec3(0.6))); c += s * q; w += q; } c /= w; }
  float g = dot(c, vec3(0.25, 0.65, 0.1)); c = max(vec3(0.0), mix(vec3(g), c, uSat)); c *= mix(uLow, uHigh, smoothstep(0.0, 0.7, g)); vec2 v = (vUv - 0.5) * vec2(1.0, 0.9); c *= mix(1.0 - uDark, 1.0, smoothstep(0.86, 0.26, length(v))); gl_FragColor = vec4(c + uFlash, 1.0); }` };

export class Stage {
  renderer: THREE.WebGLRenderer; scene = new THREE.Scene(); cam: THREE.PerspectiveCamera; sun = new THREE.DirectionalLight(0xffffff, 3); hemi = new THREE.HemisphereLight(0xffffff, 0x665544, 1);
  shared: Shared; noise: THREE.DataTexture; lens: ShaderPass; bloom: UnrealBloomPass; quality: Quality = 'high'; auto = true; onQuality: (q: Quality) => void = () => {}; w = 1; h = 1; time = 0; private composer: EffectComposer; private samples: number[] = []; private slow = 0; private pm: THREE.PMREMGenerator; private envRt: THREE.WebGLRenderTarget | null = null;
  constructor(public canvas: HTMLCanvasElement, fov: number, near: number, far: number, bloom: [number, number, number] = [0.35, 0.5, 1.1]) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.cam = new THREE.PerspectiveCamera(fov, 1, near, far); this.noise = noiseTexture(); this.shared = { uNoise: { value: this.noise }, uSlope: { value: slopeTexture(this.noise) }, uTime: { value: 0 } }; this.pm = new THREE.PMREMGenerator(this.renderer);
    this.sun.castShadow = true; this.sun.shadow.bias = -0.0005; this.sun.shadow.normalBias = 0.03; this.scene.add(this.sun, this.sun.target, this.hemi);
    this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })); this.composer.addPass(new RenderPass(this.scene, this.cam)); this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), ...bloom); this.composer.addPass(this.bloom); this.lens = new ShaderPass(LENS); this.composer.addPass(this.lens); this.composer.addPass(new OutputPass());
  }
  /** The little sky that the light is taken from. It is kept, because building its shader again for every change made the game stutter. */
  private sky: { scene: THREE.Scene; mat: THREE.ShaderMaterial } | null = null;
  /** Soft light from all around, as colors for above, the horizon and below, with a bright patch for the sun. */
  light(up: THREE.Color, mid: THREE.Color, low: THREE.Color, sun: THREE.Color, dir: THREE.Vector3, size = 256): void {
    if (!this.sky) { const scene = new THREE.Scene(), mat = new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { a: { value: new THREE.Color() }, b: { value: new THREE.Color() }, c: { value: new THREE.Color() }, d: { value: new THREE.Color() }, e: { value: new THREE.Vector3() } }, vertexShader: 'varying vec3 p; void main() { p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec3 p; uniform vec3 a, b, c, d, e; void main() { vec3 q = normalize(p); vec3 k = mix(c, b, smoothstep(-0.25, 0.05, q.y)); k = mix(k, a, smoothstep(0.05, 0.75, q.y)); k += d * smoothstep(0.93, 0.985, dot(q, e)); gl_FragColor = vec4(k, 1.0); }' }); scene.add(new THREE.Mesh(new THREE.SphereGeometry(20, 24, 16), mat)); this.sky = { scene, mat }; }
    const u = this.sky.mat.uniforms; u.a.value.copy(up); u.b.value.copy(mid); u.c.value.copy(low); u.d.value.copy(sun); u.e.value.copy(dir).normalize(); const old = this.envRt; this.envRt = this.pm.fromScene(this.sky.scene, 0.02, 0.1, 100, { size }); this.scene.environment = this.envRt.texture; old?.dispose();
  }
  setQuality(q: Quality): void {
    this.quality = q; const n = q === 'high' ? 2048 : q === 'medium' ? 1536 : 1024; if (this.sun.shadow.mapSize.x !== n) { this.sun.shadow.mapSize.set(n, n); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    const s = q === 'high' ? 4 : q === 'medium' ? 2 : 0; for (const t of [this.composer.renderTarget1, this.composer.renderTarget2]) if (t.samples !== s) { t.samples = s; t.dispose(); } this.bloom.enabled = q !== 'low'; this.resize(this.w, this.h);
  }
  resize(w: number, h: number): void {
    this.w = Math.max(1, w); this.h = Math.max(1, h); const dpr = window.devicePixelRatio || 1, top = this.quality === 'high' ? 2 : this.quality === 'medium' ? 1.5 : 1, px = this.quality === 'high' ? 3.7e6 : this.quality === 'medium' ? 2.1e6 : 1.1e6, r = Math.min(dpr, top, Math.sqrt(px / (this.w * this.h)));
    this.renderer.setPixelRatio(r); this.renderer.setSize(this.w, this.h, false); this.composer.setPixelRatio(r); this.composer.setSize(this.w, this.h); this.lens.uniforms.uSize.value.set(this.w, this.h); this.cam.aspect = this.w / this.h; this.cam.updateProjectionMatrix();
  }
  /** How many pixels tall one unit is, one unit from the camera. */
  get px(): number { return this.renderer.domElement.height / (2 * Math.tan(this.cam.fov * Math.PI / 360)); }
  draw(dt: number): void { this.time += dt; this.shared.uTime.value = this.lens.uniforms.uTime.value = this.time; this.composer.render(dt); this.pace(dt); }
  private pace(dt: number): void { if (!this.auto || document.hidden || dt > 0.4 || dt <= 0) return; this.samples.push(dt); if (this.samples.length < 90) return; const m = [...this.samples].sort((a, b) => a - b)[45]; this.samples.length = 0; if (m > 0.031 && this.time > 4) { if (++this.slow >= 2 && this.quality !== 'low') { this.slow = 0; this.setQuality(this.quality === 'high' ? 'medium' : 'low'); this.onQuality(this.quality); } } else this.slow = 0; }
}

export interface Patch { head?: string; vert?: string; fhead?: string; color?: string; glow?: string; bump?: boolean; key: string; /** Runs in the vertex shader once everything is placed. */ last?: string; }
/** Adds our own touches to a three.js material: the owner's colors, lit windows, wear, and whatever a game passes in. `gBump` tilts the surface, `gGlow` lights it. */
export function patch<T extends THREE.MeshStandardMaterial>(mat: T, shared: Shared, p: Patch): T {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vW; varying vec3 vO; uniform float uTime;\n${p.head ?? ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvO = position;\n${p.vert ?? ''}`)
      .replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 w4 = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n w4 = instanceMatrix * w4;\n#endif\n vW = (modelMatrix * w4).xyz; }\n' + (p.last ?? ''));
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D uNoise, uSlope; uniform float uTime; varying vec3 vW; varying vec3 vO; vec3 gBump = vec3(0.0), gGlow = vec3(0.0); float gRough = -1.0, gMetal = -1.0;\n${(p.head ?? '').replace(/attribute[^;]*;/g, '')}\n${p.fhead ?? ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${p.color ?? ''}`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif (gRough >= 0.0) roughnessFactor = gRough;').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nif (gMetal >= 0.0) metalnessFactor = gMetal;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${p.bump ? 'normal = normalize(normal - (viewMatrix * vec4(gBump, 0.0)).xyz);' : ''}`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${p.glow ?? ''}\ntotalEmissiveRadiance += gGlow;`);
  };
  mat.customProgramCacheKey = () => 'gfx-' + p.key; return mat;
}
/** What the models made by Maker carry, for use in a patch's head and vert. */
export const KIT_HEAD = 'attribute vec4 aMask; attribute vec2 aSurf; attribute vec3 iA, iB; attribute vec4 iS; varying vec4 vMask; varying vec2 vSurf; varying vec3 vA, vB; varying vec4 vS;';
export const KIT_VERT = 'vMask = aMask; vSurf = aSurf; vA = iA; vB = iB; vS = iS;';
export const KIT_COLOR = 'diffuseColor.rgb *= mix(vec3(1.0), vA, vMask.x) * mix(vec3(1.0), vB, vMask.y); gRough = vSurf.y; gMetal = vSurf.x;';
