// The looks of soil, meadow and shells: small patches on three.js standard materials, and one noise texture they all share.
import * as THREE from 'three';
import { MD, ND, W } from './data';
import { dice } from './land';

/** Tiling noise. R: soft clouds, G: fine grain, B: pebble height, A: pebble shade. */
export function noiseTexture(): THREE.DataTexture {
  const S = 256, rnd = dice(9), out = new Uint8Array(S * S * 4), grid = (n: number) => Float32Array.from({ length: n * n }, () => rnd());
  const layer = (n: number, g: Float32Array, x: number, y: number) => { const fx = x / S * n, fy = y / S * n, ix = Math.floor(fx), iy = Math.floor(fy), sm = (t: number) => t * t * (3 - 2 * t), u = sm(fx - ix), v = sm(fy - iy), at = (a: number, b: number) => g[((b + n) % n) * n + ((a + n) % n)]; return (at(ix, iy) * (1 - u) + at(ix + 1, iy) * u) * (1 - v) + (at(ix, iy + 1) * (1 - u) + at(ix + 1, iy + 1) * u) * v; };
  const a = [4, 8, 16, 32].map((n) => ({ n, g: grid(n) })), b = [32, 64, 128].map((n) => ({ n, g: grid(n) })), C = 20, px = grid(C), py = grid(C), ps = grid(C), pt = grid(C);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let r = 0, w = 0.5; for (const l of a) { r += layer(l.n, l.g, x, y) * w; w *= 0.5; } let g = 0; w = 0.5; for (const l of b) { g += layer(l.n, l.g, x, y) * w; w *= 0.6; }
    const fx = x / S * C, fy = y / S * C, ix = Math.floor(fx), iy = Math.floor(fy); let best = 0, tone = 0.5; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const k = ((iy + j + C) % C) * C + ((ix + i + C) % C); if (ps[k] < 0.66) continue; const d = Math.hypot((ix + i + px[k] - fx) * (0.8 + pt[k] * 0.5), iy + j + py[k] - fy), size = 0.14 + (ps[k] - 0.66) * 1.5, h = 1 - (d / size) ** 2; if (h > best) { best = h; tone = pt[k]; } }
    const o = (y * S + x) * 4; out[o] = r / 0.94 * 255; out[o + 1] = g / 0.98 * 255; out[o + 2] = Math.sqrt(Math.max(0, best)) * 255; out[o + 3] = tone * 255;
  }
  const t = new THREE.DataTexture(out, S, S, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

/** Slopes of the same noise, for lighting: RG pebbles, BA grain. */
export function slopeTexture(from: THREE.DataTexture): THREE.DataTexture {
  const S = 256, src = from.image.data as Uint8Array, out = new Uint8Array(S * S * 4), at = (x: number, y: number, c: number) => src[(((y + S) % S) * S + ((x + S) % S)) * 4 + c] / 255;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const o = (y * S + x) * 4, put = (k: number, c: number, g: number) => { out[o + k] = Math.max(0, Math.min(255, 127.5 + (at(x + 1, y, c) - at(x - 1, y, c)) * g)); out[o + k + 1] = Math.max(0, Math.min(255, 127.5 + (at(x, y + 1, c) - at(x, y - 1, c)) * g)); }; put(0, 2, 150); put(2, 1, 420); }
  const t = new THREE.DataTexture(out, S, S, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

export interface Shared { [k: string]: { value: unknown } }
export const GLSL = /* glsl */`
uniform sampler2D uNoise, uSlope, uSoil, uLamp, uSeen, uTrail; uniform float uTime, uNight, uRain, uWind; uniform vec3 uPal[8]; uniform vec2 uSeason;
varying vec3 vW;
const vec2 NEST = vec2(${W}.0, ${ND}.0); const vec2 FIELD = vec2(${W}.0, ${MD}.0);
vec4 cubic(sampler2D t, vec2 p, vec2 size) { p -= 0.5; vec2 i = floor(p), f = p - i, f2 = f * f, f3 = f2 * f; vec2 w0 = (1. - 3. * f + 3. * f2 - f3) / 6., w1 = (4. - 6. * f2 + 3. * f3) / 6., w3 = f3 / 6., w2 = 1. - w0 - w1 - w3, g0 = w0 + w1, g1 = w2 + w3, h0 = (i - 0.5 + w1 / g0) / size, h1 = (i + 1.5 + w3 / g1) / size; return (texture2D(t, vec2(h0.x, h0.y)) * g0.x + texture2D(t, vec2(h1.x, h0.y)) * g1.x) * g0.y + (texture2D(t, vec2(h0.x, h1.y)) * g0.x + texture2D(t, vec2(h1.x, h1.y)) * g1.x) * g1.y; }
vec4 soilAt(vec2 xy) { return cubic(uSoil, vec2(xy.x, clamp(-xy.y, 0.5, ${ND - 0.5})), NEST); }
vec3 lampAt(vec2 xy) { return texture2D(uLamp, vec2(xy.x, clamp(-xy.y, 0.5, ${ND - 0.5})) / NEST).rgb; }
float seenAt(vec2 xz) { return texture2D(uSeen, vec2(xz.x, -xz.y) / FIELD).r; }
vec2 slopes(vec2 uv, float peb, float grain) { vec4 s = (texture2D(uSlope, uv) - 0.5) * 2.0; return s.xy * peb + s.zw * grain; }
/** Autumn turns what is green to gold; snow settles on what faces up. */
vec3 turned(vec3 c) { float g = clamp((c.g - max(c.r * 0.92, c.b)) * 9.0, 0.0, 1.0); return mix(c, vec3(c.g * 1.75 + 0.02, c.g * 0.82, c.b * 0.5), g * uSeason.x * 0.85); }
vec3 gBump = vec3(0.0); float gRough = 0.9; vec3 gGlow = vec3(0.0);
`;

/** Earth: layers of soil with pebbles, stone and roots. Used on the cut face, the tunnel walls, the back wall and the ends of the slab. */
const EARTH = /* glsl */`
vec3 earthAt(vec2 uv, float down, vec4 m) {
  vec4 big = texture2D(uNoise, uv * 0.021), mid = texture2D(uNoise, uv * 0.083 + 0.31), fine = texture2D(uNoise, uv * 0.31 + 0.17);
  float d = down + (big.r - 0.5) * 9.0 + (mid.r - 0.5) * 2.5;
  vec3 c = mix(uPal[0], uPal[1], smoothstep(1.5, 5.0, d)); c = mix(c, uPal[2], smoothstep(13.0, 18.0, d)); c = mix(c, uPal[3], smoothstep(28.0, 36.0, d));
  float band = smoothstep(0.44, 0.5, mid.r) * smoothstep(0.6, 0.52, mid.r); c *= 1.0 + band * 0.16 * sin(d * 2.4);
  c *= 0.68 + 0.5 * fine.g + 0.32 * (mid.g - 0.5);
  float peb = smoothstep(0.05, 0.6, mid.b), small = smoothstep(0.1, 0.8, fine.b) * step(0.55, fine.a); vec3 pc = mix(uPal[3] * 0.9, uPal[1] * 1.25 + 0.02, mid.a);
  c = mix(c, pc * (0.7 + 0.5 * fine.g), peb * 0.6); c = mix(c, pc * 1.1, small * 0.2);
  vec2 sl = slopes(uv * 0.083 + 0.31, 1.0, 0.55) + slopes(uv * 0.31 + 0.17, 0.25, 0.4);
  float st = smoothstep(0.42, 0.56, m.g + (mid.g - 0.5) * 0.12); vec3 sc = mix(vec3(0.085, 0.085, 0.095), vec3(0.25, 0.24, 0.23), big.g * 0.4 + fine.g * 0.7) * mix(vec3(1.0), uPal[3] * 2.4 + 0.25, 0.4); sc *= 0.82 + 0.4 * smoothstep(0.47, 0.5, abs(mid.r - 0.5) + 0.45);
  c = mix(c, sc, st); sl = mix(sl, slopes(uv * 0.031, 0.0, 1.0) + slopes(uv * 0.2, 0.0, 0.5), st);
  float rt = smoothstep(0.3, 0.5, m.b + (fine.g - 0.5) * 0.2); float gr = texture2D(uNoise, vec2(uv.x * 0.5 + big.r * 0.6, uv.y * 0.05)).g; vec3 rc = mix(vec3(0.045, 0.022, 0.012), vec3(0.2, 0.105, 0.05), smoothstep(0.25, 0.75, gr) * smoothstep(0.35, 0.95, m.b)); c = mix(c, rc, rt); sl = mix(sl, vec2(dFdx(m.b), dFdy(m.b)) * 0.0 + slopes(vec2(uv.x * 0.5, uv.y * 0.05), 0.0, 1.2), rt); gBump = vec3(sl, 0.0);
  gRough = mix(0.95, 0.72, max(st, rt)); return c;
}
vec3 earth(vec2 uv, vec4 m) { return earthAt(uv, -uv.y, m); }`;

type Patch = { head?: string; vert?: string; color?: string; glow?: string; bump?: number; tweak?: (s: THREE.WebGLProgramParametersWithUniforms) => void };
export function patch<T extends THREE.Material>(mat: T, shared: Shared, key: string, p: Patch): T {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vW; uniform float uTime, uWind, uRain; uniform sampler2D uSeen;\n${p.head ?? ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${p.vert ?? ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n{ vec4 w4 = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n w4 = instanceMatrix * w4;\n#endif\n vW = (modelMatrix * w4).xyz; }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${GLSL}\n${EARTH}\n${(p.head ?? '').replace(/attribute[^;]*;/g, '')}`).replace('#include <color_fragment>', `#include <color_fragment>\n${p.color ?? ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${p.bump ? 'roughnessFactor = gRough;' : ''}`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${p.bump ? `normal = normalize(normal - (viewMatrix * vec4(gBump, 0.0)).xyz * ${p.bump.toFixed(3)});` : ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${p.glow ?? ''}\ntotalEmissiveRadiance += gGlow;`);
    p.tweak?.(s);
  };
  mat.customProgramCacheKey = () => 'uf-' + key; return mat;
}

export const FACE: Patch = { bump: 0.55, color: /* glsl */`
  vec4 m = soilAt(vW.xy); float cutA = clamp((0.42 - m.r) / max(fwidth(m.r), 0.001) + 0.5, 0.0, 1.0); if (cutA < 0.02) discard; diffuseColor.a = cutA;
  vec3 col = earth(vW.xy, m); float lip = smoothstep(0.02, 0.45, m.r); col *= 1.0 + lip * 0.35; col = mix(col, col * vec3(0.42, 0.44, 0.5), uRain * smoothstep(-4.0, 0.0, vW.y) * 0.6);
  diffuseColor.rgb = col;`, glow: /* glsl */`
  float pl = m.a; float ring = smoothstep(0.2, 0.42, pl) * smoothstep(0.75, 0.5, pl); float hatch = smoothstep(0.35, 0.6, sin((vW.x + vW.y) * 3.2 - uTime * 2.0)) * smoothstep(0.4, 0.6, pl);
  gGlow = vec3(1.0, 0.72, 0.3) * (ring * 0.42 + hatch * 0.16) + diffuseColor.rgb * lampAt(vW.xy) * smoothstep(0.0, 0.4, m.r) * 0.9;` };
export const WALL: Patch = { bump: 0.4, color: /* glsl */`
  vec4 m = soilAt(vW.xy); vec3 nW = abs((vec4(normalize(vNormal), 0.0) * viewMatrix).xyz); float fl = smoothstep(0.35, 0.75, nW.y / (nW.x + nW.y + 0.01)); vec4 mm = vec4(0.0, m.g, m.b, 0.0); vec3 c1 = earthAt(vec2(vW.z * 1.2 + 3.0, vW.y), -vW.y, mm), c2 = earthAt(vec2(vW.x, vW.z * 1.2 + 9.0), -vW.y, mm); vec3 col = mix(c1, c2, fl); diffuseColor.rgb = col * mix(0.95, 0.4, smoothstep(0.0, -2.2, vW.z));`,
  glow: `gGlow = diffuseColor.rgb * lampAt(vW.xy) * 2.6;` };
export const BACK: Patch = { bump: 0.5, color: /* glsl */`
  vec4 m = soilAt(vW.xy); if (m.r < 0.12) discard; vec3 col = earth(vW.xy * 1.15 + 7.0, vec4(0.0, m.g * 0.5, m.b, 0.0)); float ao = smoothstep(0.42, 0.98, m.r); diffuseColor.rgb = col * mix(0.16, 0.5, ao);`,
  glow: `gGlow = diffuseColor.rgb * lampAt(vW.xy) * 3.0;` };
export const SIDE: Patch = { bump: 0.5, color: `diffuseColor.rgb = earth(vec2(vW.z * 1.0 + vW.x, vW.y), vec4(0.0));` };

export const GROUND: Patch = { bump: 0.42, color: /* glsl */`
  if (vW.z > -2.2 && soilAt(vec2(vW.x, 0.0)).r > 0.42) discard;
  vec2 p = vW.xz; vec4 big = texture2D(uNoise, p * 0.017 + 0.4), mid = texture2D(uNoise, p * 0.071), fine = texture2D(uNoise, p * 0.27 + 0.13);
  float moss = smoothstep(0.42, 0.62, big.r + (mid.r - 0.5) * 0.5 + (fine.g - 0.5) * 0.16), bare = smoothstep(9.0, 4.0, length(vec2((p.x - 48.0) * 0.8, p.y + 3.0)) + (mid.r - 0.5) * 5.0);
  vec3 c = mix(uPal[4], uPal[5], smoothstep(0.35, 0.65, mid.r)) * (0.66 + 0.6 * fine.g); c = mix(c, mix(uPal[6], uPal[7], fine.g) * (0.55 + 0.75 * fine.g), moss * (1.0 - bare));
  float peb = smoothstep(0.08, 0.6, mid.b) * (1.0 - moss * 0.75); c = mix(c, mix(vec3(0.075, 0.066, 0.058), vec3(0.2, 0.175, 0.145), mid.a) * (0.55 + 0.7 * mid.b), peb * step(0.35, mid.a) * 0.9);
  vec2 sg = slopes(p * 0.071, 1.0 - moss * 0.75, 0.5) + slopes(p * 0.27 + 0.13, 0.2 * (1.0 - moss), 0.4 + moss * 0.4); gBump = vec3(sg.x, 0.0, sg.y); gRough = 0.95;
  c = turned(c); float drift = smoothstep(1.12 - uSeason.y * 1.25, 1.34 - uSeason.y * 1.25, big.g * 0.35 + mid.r * 0.75 + fine.g * 0.12) * (1.0 - bare * 0.35); c = mix(c, mix(vec3(0.5, 0.58, 0.72), vec3(0.82, 0.86, 0.92), 0.35 + 0.65 * fine.g), drift); gBump *= 1.0 - drift * 0.72; gRough = mix(gRough, 0.7, drift);
  float wet = uRain * (0.6 + 0.4 * mid.r) * (1.0 - uSeason.y); c *= 1.0 - wet * 0.45; gRough = mix(gRough, 0.38, wet * 0.85);
  float s = cubic(uSeen, vec2(p.x, -p.y), FIELD).r; s = smoothstep(0.25, 0.75, s + (mid.r - 0.5) * 0.25); c = mix(vec3(dot(c, vec3(0.3, 0.5, 0.2))) * vec3(0.32, 0.4, 0.42), c, s);
  float tr = texture2D(uTrail, vec2(p.x, -p.y) / FIELD).r; diffuseColor.rgb = c;`, glow: /* glsl */`
  float grain = smoothstep(0.42, 0.75, fine.g + 0.12 * sin(uTime * 1.6 + mid.r * 20.0)); gGlow = vec3(1.0, 0.66, 0.2) * smoothstep(0.03, 0.8, tr) * (0.05 + grain * 0.4) * (0.45 + uNight * 0.9);` };

/** Anything that stands on the meadow: dimmed where nobody has been, and bent by the wind when `sway` is set. */
export function plant(sway: number, thin = false, extra = ''): Patch {
  return { head: 'varying float vTip;', vert: `vTip = position.y; ${sway ? `{ vec4 o = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0); float hh = max(0.0, (instanceMatrix * vec4(0.0, position.y, 0.0, 0.0)).y); float g = sin(uTime * 1.3 + o.x * 0.16 + o.z * 0.11) + 0.5 * sin(uTime * 2.9 + o.x * 0.7 + o.z); vec3 push = vec3(g * ${sway.toFixed(3)} * uWind * hh * hh, 0.0, 0.0); transformed += push * mat3(instanceMatrix) / max(0.01, dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz)); }` : ''}`,
    color: `float sn = smoothstep(0.2, 0.7, seenAt(vW.xz)); ${extra} diffuseColor.rgb = turned(diffuseColor.rgb); { float upW = (vec4(normalize(vNormal), 0.0) * viewMatrix).y; float cap = ${thin ? 'smoothstep(0.1, 1.0, vTip) * 0.62' : 'smoothstep(0.35, 0.8, upW)'} * uSeason.y; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.76, 0.81, 0.88), cap * 0.9); } diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2))) * vec3(0.28, 0.36, 0.38), diffuseColor.rgb, sn); diffuseColor.rgb *= 1.0 - uRain * 0.15 * (1.0 - uSeason.y);`, glow: thin ? `gGlow = diffuseColor.rgb * (1.0 - uNight) * 0.22 * smoothstep(0.0, 1.0, vTip);` : '' };
}

export const BACKDROP = { vertex: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.9999, 1.0); }`, fragment: /* glsl */`
varying vec2 vUv; uniform vec3 uSkyA, uSkyB, uSkyC; uniform float uTime, uAspect, uShift, uNight, uFlash;
float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
void main() { float y = vUv.y + uShift * 0.35; vec3 c = mix(uSkyC, uSkyB, smoothstep(-0.25, 0.5, y)); c = mix(c, uSkyA, smoothstep(0.45, 1.15, y)); vec2 p = vec2(vUv.x * uAspect, y);
  for (int l = 0; l < 3; l++) { float s = 2.2 + float(l) * 1.5; vec2 q = p * s + vec2(float(l) * 3.7, uTime * 0.008 * float(l + 1)), i = floor(q); for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) { vec2 k = i + vec2(float(a), float(b)); float r = h(k + float(l) * 17.0), z = 0.2 + 0.34 * h(k + 5.1); vec2 o = vec2(h(k + 1.7), h(k + 9.2)); float d = length(q - k - o); float disc = smoothstep(z, z - 0.07, d) * (0.55 + 0.45 * smoothstep(z - 0.16, z, d)); c += mix(uSkyB, uSkyA, r) * disc * step(0.5, r) * 0.1 * (1.0 - uNight * 0.4) * smoothstep(0.1, 0.6, y); } }
  c += uFlash; gl_FragColor = vec4(c, 1.0); }` };

/** The last pass: a lens. Soft at the top and bottom like a close-up photograph, a little darker at the corners, a little warmer in the light. */
export const LENS = { name: 'Lens', uniforms: { tDiffuse: { value: null }, uBlur: { value: 1 }, uSize: { value: new THREE.Vector2(1, 1) }, uFocus: { value: 0.46 }, uHurt: { value: 0 }, uNight: { value: 0 }, uGold: { value: 0 } }, vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`, fragmentShader: /* glsl */`
varying vec2 vUv; uniform sampler2D tDiffuse; uniform float uBlur, uFocus, uHurt, uNight, uGold; uniform vec2 uSize;
void main() { float d = max(0.0, abs(vUv.y - uFocus) - 0.2) * 1.8, r = uBlur * d * d * 26.0; vec3 c = texture2D(tDiffuse, vUv).rgb; if (r > 0.4) { float w = 1.0; for (int k = 1; k < 20; k++) { float f = float(k), a = f * 2.39996, l = sqrt(f / 19.0) * r; vec3 s = texture2D(tDiffuse, vUv + vec2(cos(a), sin(a)) * l / uSize).rgb; float q = 1.0 + min(3.0, dot(s, vec3(0.6))); c += s * q; w += q; } c /= w; }
  vec2 v = (vUv - 0.5) * vec2(1.0, 0.85); float vg = smoothstep(0.86, 0.28, length(v)); c *= mix(0.5, 1.0, vg); c = mix(c, c * vec3(1.6, 0.35, 0.3), uHurt * (1.0 - vg) * 1.4); float g = dot(c, vec3(0.25, 0.65, 0.1)); c = mix(vec3(g), c, 1.1); c = mix(c, c * vec3(1.35, 1.08, 0.72) + vec3(0.06, 0.035, 0.0), uGold); gl_FragColor = vec4(c, 1.0); }` };
