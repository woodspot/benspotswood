// The ground under the jellies: eight lands, each with its own path, plants, light and sky. Also the surfaces everything is made of.
import * as THREE from 'three';
import { Flock } from '../gfx/flock';
import { dice } from '../gfx/noise';
import { Maker } from '../gfx/maker';
import { KIT_COLOR, KIT_HEAD, KIT_VERT, patch, type Patch, type Shared, type Stage } from '../gfx/stage';
import { H, W, type MapDef, type ThemeId } from './data';
import { den, gate, PLANTS } from './models';
import { makePath, type Path } from './sim';

/** Map pixels to world units, with the middle of the map at 0. */
export const U = 1 / 20, X = (x: number) => (x - W / 2) * U, Z = (y: number) => (y - H / 2) * U;
/** The jellies wobble along slightly below the grass. */
export const LOW = -0.12;
const FW = 60, FH = 40, TW = 480, TH = 320;

// ── Surfaces ───────────────────────────────────────────────────

const WORLD = /* glsl */`uniform sampler2D uLamp; uniform float uNight, uCloud, uWet, uSnow;
vec3 lampAt(vec2 p) { return texture2D(uLamp, p / vec2(${FW}.0, ${FH}.0) + 0.5).r * uNight * vec3(0.52, 0.37, 0.21); }
float cloudAt(vec2 p) { float n = texture2D(uNoise, p * 0.009 + vec2(uTime * 0.004, uTime * 0.0015)).r * 0.7 + texture2D(uNoise, p * 0.027 + uTime * 0.005).r * 0.3; return mix(1.0, 0.74, smoothstep(0.5, 0.66, n) * uCloud); }`;

const LAND: Patch = { key: 'js-land', bump: true, fhead: WORLD + /* glsl */`uniform sampler2D uPath; uniform vec3 uG0, uG1, uP0, uP1; uniform float uGK, uPK; vec3 glow;
float h21(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
vec3 sweets(float r) { return r < 0.25 ? vec3(0.9, 0.09, 0.2) : r < 0.5 ? vec3(0.95, 0.62, 0.06) : r < 0.75 ? vec3(0.06, 0.5, 0.8) : vec3(0.25, 0.7, 0.12); }
float sprinkle(vec2 p, out float r) { vec2 c = floor(p); r = h21(c); float a = h21(c + 7.7) * 6.28; vec2 q = fract(p) - 0.5 - (vec2(h21(c + 3.1), h21(c + 5.3)) - 0.5) * 0.4; q = mat2(cos(a), -sin(a), sin(a), cos(a)) * q; q.x -= clamp(q.x, -0.16, 0.16); return smoothstep(0.09, 0.06, length(q)) * step(0.45, h21(c + 1.9)); }`, color: /* glsl */`
  vec2 p = vW.xz; vec2 uvp = p / vec2(${FW}.0, ${FH}.0) + 0.5; float d = texture2D(uPath, uvp).r; float t = uTime;
  vec4 big = texture2D(uNoise, p * 0.021), mid = texture2D(uNoise, p * 0.087 + 0.3), fin = texture2D(uNoise, p * 0.37 + 0.17); vec2 slm = texture2D(uSlope, p * 0.087 + 0.3).xy - 0.5, slf = texture2D(uSlope, p * 0.37 + 0.17).zw - 0.5;
  float far = clamp(fwidth(p.x) * 4.0 - 0.25, 0.0, 1.0); vec3 c; glow = vec3(0.0); gRough = 0.95; vec2 sl = slf * 0.5 + slm * 0.35;
  float mixG = smoothstep(0.35, 0.65, big.r * 0.6 + mid.r * 0.4);
  if (uGK < 0.5) { c = mix(uG1, uG0, mixG) * (0.62 + 0.72 * fin.g); c = mix(c, c * vec3(1.35, 1.15, 0.7), smoothstep(0.5, 0.75, mid.g) * 0.5); }
  else if (uGK < 1.5) { float w = sin(dot(p, vec2(0.7, 1.9)) * 2.2 + mid.r * 11.0 + big.r * 9.0); c = mix(uG1, uG0, mixG) * (0.86 + 0.09 * w + 0.22 * (fin.g - 0.5)); sl = slf * 0.35 + vec2(0.35, 0.95) * cos(dot(p, vec2(0.7, 1.9)) * 2.2 + mid.r * 11.0 + big.r * 9.0) * 0.12 * (1.0 - far); float gr = step(0.9, fin.b) * step(0.6, fin.g); c = mix(c, c * 0.6, gr * 0.6); }
  else if (uGK < 2.5) { c = mix(uG1, uG0, smoothstep(0.3, 0.7, mid.r)) * (0.9 + 0.16 * fin.g); sl = slm * 0.5 + slf * 0.16; gRough = 0.6; float gl = step(0.985, h21(floor(p * 26.0))) * step(0.6, sin(t * 1.7 + h21(floor(p * 26.0) + 2.0) * 40.0)); glow += vec3(0.7, 0.85, 1.0) * gl * (1.0 - far) * 0.9; }
  else if (uGK < 3.5) { vec4 ck = texture2D(uNoise, p * 0.047 + slm * 0.012); float crack = smoothstep(0.1, 0.0, ck.b) * smoothstep(0.52, 0.72, big.r); c = mix(uG1, uG0, mid.r) * (0.55 + 0.8 * fin.g) * (0.55 + 0.45 * smoothstep(0.0, 0.25, ck.b)); sl = slf * 0.7 + (texture2D(uSlope, p * 0.047 + slm * 0.012).xy - 0.5) * 0.8; glow += vec3(2.6, 0.5, 0.06) * crack * (0.55 + 0.45 * sin(t * 1.3 + big.r * 30.0)); }
  else { float sw = sin(big.r * 26.0 + mid.r * 5.0); c = mix(uG1, uG0, smoothstep(-0.4, 0.4, sw)); sl = slm * 0.55; gRough = 0.42; float r; float s = sprinkle(p * 1.7, r) * (1.0 - far); c = mix(c, sweets(r), s); }
  float e = d + (mid.r - 0.5) * 0.3 + (fin.g - 0.5) * (uPK > 0.5 && uPK < 3.5 ? 0.1 : 0.22), aa = fwidth(d) + 0.03, on = smoothstep(1.12 + aa, 1.12 - aa, e), rim = smoothstep(1.75, 1.1, e) * (1.0 - on), deep = clamp(1.0 - e / 1.12, 0.0, 1.0); vec3 pc = uP1; float pr = 0.9; vec2 ps = sl;
  if (uPK < 0.5) { c = mix(c, uP0 * (0.6 + 0.6 * fin.g), rim * 0.85); vec4 st = texture2D(uNoise, p * 0.11 + 0.41); pc = mix(uP0, uP1, smoothstep(0.0, 0.45, deep) * 0.75 + mid.r * 0.25) * (0.68 + 0.62 * fin.g); float peb = smoothstep(0.35, 0.6, st.b) * smoothstep(0.46, 0.62, mid.g); pc = mix(pc, uP1 * 1.25, peb * 0.35); ps = slf * 0.55 + (texture2D(uSlope, p * 0.11 + 0.41).xy - 0.5) * 0.3; float rut = smoothstep(0.16, 0.0, abs(e - 0.5)); pc *= 1.0 - rut * 0.14; }
  else if (uPK < 1.5) { vec4 ck = texture2D(uNoise, p * 0.052 + 0.2); float cr = smoothstep(0.06, 0.0, ck.b) + smoothstep(0.03, 0.0, texture2D(uNoise, p * 0.12).b) * 0.4; pc = mix(uP1, uP0 * 0.6, smoothstep(0.0, 0.7, deep) * 0.75) * (0.8 + 0.4 * mid.r); pc = mix(pc, vec3(0.75, 0.9, 1.0), cr * 0.55); pr = 0.07; ps = slm * 0.08 + slf * 0.05; c = mix(c, vec3(0.7, 0.82, 0.92), rim * 0.5); glow += on * uP1 * 0.06; }
  else if (uPK < 2.5) { vec2 fl = vec2(t * 0.02, t * 0.013); vec2 s1 = texture2D(uSlope, p * 0.07 + fl).xy - 0.5, s2 = texture2D(uSlope, p * 0.17 - fl * 1.6).xy - 0.5; float ca = pow(1.0 - abs(texture2D(uNoise, p * 0.09 + s1 * 0.06 + fl).b - 0.25) * 1.4, 6.0); pc = mix(uP1 * 1.1, uP0 * 0.45, smoothstep(0.05, 0.8, deep)); pc += vec3(0.1, 0.2, 0.2) * clamp(ca, 0.0, 1.0); float wv = sin(e * 11.0 + t * 1.6 + mid.r * 8.0), foam = smoothstep(0.86, 1.1, e + (fin.a - 0.5) * 0.25) + smoothstep(0.75, 1.0, wv) * smoothstep(0.45, 0.95, e) * smoothstep(0.35, 0.6, fin.a) * 0.6; pc = mix(pc, vec3(0.85, 0.93, 0.92), clamp(foam, 0.0, 1.0)); pr = mix(0.06, 0.8, clamp(foam, 0.0, 1.0)); ps = s1 * 0.34 + s2 * 0.26; c *= 1.0 - rim * 0.42; gRough = mix(gRough, 0.4, rim); }
  else if (uPK < 3.5) { vec2 fl = vec2(t * 0.011, t * 0.004); vec2 w = (texture2D(uNoise, p * 0.05 + fl).rg - 0.5) * 0.12; vec4 a = texture2D(uNoise, p * 0.075 + w + fl), b = texture2D(uNoise, p * 0.19 - w * 1.5 + fl * 2.0); float hot = clamp(a.r * 0.9 + b.a * 0.5 - 0.32 + deep * 0.25, 0.0, 1.0); float crust = smoothstep(0.5, 0.32, hot) * smoothstep(0.05, 0.2, a.b); pc = mix(vec3(0.3, 0.06, 0.01), vec3(0.045, 0.02, 0.018), crust); glow += on * (1.0 - crust * 0.94) * mix(vec3(1.5, 0.13, 0.01), vec3(3.4, 1.15, 0.14), smoothstep(0.35, 0.85, hot)); pr = 0.7; ps = slm * 0.4 * crust; glow += rim * vec3(1.0, 0.2, 0.03) * 0.42 * (0.8 + 0.2 * sin(t * 2.0 + big.r * 20.0)); }
  else if (uPK < 4.5) { vec4 st = texture2D(uNoise, p * 0.05); vec4 s2 = texture2D(uNoise, p * 0.05 + 0.5); float gap = smoothstep(0.02, 0.2, st.b); pc = mix(uP0 * 0.4, mix(uP0, uP1, s2.r) * (0.75 + 0.5 * fin.g), gap); ps = (texture2D(uSlope, p * 0.05).xy - 0.5) * 0.7 + slf * 0.25; pr = 0.55; c *= 1.0 - rim * 0.4; glow += on * (1.0 - gap) * vec3(0.05, 0.22, 0.4) * (0.6 + 0.4 * sin(t + big.r * 25.0)); }
  else { pc = mix(uP0, uP1, smoothstep(0.05, 0.6, deep) * 0.8 + 0.2 * sin(p.x * 0.8 + mid.r * 9.0)); pr = 0.16; ps = slm * 0.16; float r; float s = sprinkle(p * 1.35 + 3.0, r) * (1.0 - far); pc = mix(pc, sweets(r), s); float pipe = smoothstep(0.17, 0.05, abs(e - 1.2 - 0.07 * sin((p.x + p.y) * 7.0))); c = mix(c, vec3(0.95, 0.9, 0.86), pipe); pc = mix(pc, vec3(0.95, 0.9, 0.86), pipe); }
  c = mix(c, pc, on); gRough = mix(gRough, pr, on); sl = mix(sl, ps, on); float sh = on * smoothstep(0.72, 1.1, e) * (uPK > 0.5 && uPK < 3.5 ? 0.1 : 0.34); c *= 1.0 - sh;
  float sn = uSnow * (1.0 - on * 0.72) * smoothstep(0.34, 0.5, mid.r * 0.5 + fin.r * 0.5 + 0.08); if (uGK < 1.5 || uGK > 2.5) { c = mix(c, vec3(0.62, 0.7, 0.8), sn * 0.85); gRough = mix(gRough, 0.7, sn); }
  c *= 1.0 - uWet * 0.36; gRough = mix(gRough, 0.22, uWet * smoothstep(0.45, 0.62, 1.0 - mid.r * 0.6 - fin.g * 0.2) * 0.9); c *= cloudAt(p);
  vec2 edge = max(abs(p) - vec2(${W * U / 2}.0, ${H * U / 2}.0), 0.0); c *= mix(1.0, 0.8, smoothstep(0.0, 1.2, length(edge))); gBump = vec3(sl.x, 0.0, sl.y) * (1.0 - far * 0.7); diffuseColor.rgb = c;`,
  glow: 'gGlow = glow + diffuseColor.rgb * lampAt(vW.xz) * 1.5;' };

const MOVE = /* glsl */`float id = aMask.w;
  if (id > 0.05 && id < 0.15) transformed.y += abs(position.x) * sin(uTime * 7.0 + iS.x) * 0.22; else if (id > 0.15 && id < 0.25) transformed.x += sin(uTime * 2.6 + iS.x) * 0.22 * clamp(-position.z - 0.3, 0.0, 1.2);
  else if (id > 0.45 && id < 0.55) { vec3 at = instanceMatrix[3].xyz; transformed.xz += vec2(sin(uTime * 1.7 + at.x * 0.7 + at.z * 0.4), cos(uTime * 1.3 + at.z * 0.6)) * position.y * position.y * 0.022; }
  float shut = step(0.985, sin(uTime * 1.1 + iS.x * 2.3)); if (id > 0.35 && id < 0.45) transformed.z -= shut * 0.17;`;
/** Jellies lean, squash and ripple. iS.y says how much. */
const WOBBLE = /* glsl */`{ float y = position.y, a = iS.y, ph = iS.x, sq = sin(uTime * 8.0 + ph) * 0.075 * a; transformed.y *= 1.0 + sq; transformed.xz *= 1.0 - sq * 0.7 + 0.022 * a * sin(y * 7.0 - uTime * 11.0 + ph);
  transformed.x += sin(uTime * 6.1 + ph) * 0.055 * y * y * a; transformed.z += cos(uTime * 5.3 + ph) * 0.04 * y * y * a; }`;
const KIT_F = /* glsl */`{ ${KIT_COLOR} vec3 c = diffuseColor.rgb; vec3 N = normalize(vNormal), V = normalize(vViewPosition); float fr = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0); vec3 wn = (vec4(N, 0.0) * viewMatrix).xyz;
  if (vSurf.y > 0.6) { vec4 a = texture2D(uNoise, vW.xz * 0.31 + vW.y * 0.23); c *= 0.78 + 0.44 * a.g; }
  float glow = vMask.z; if (abs(vMask.w - 0.6) < 0.04) { vec2 q = vO.xy * 0.24 + vec2(vO.z * 0.13, uTime * 0.03); float n = texture2D(uNoise, q + (texture2D(uNoise, q * 1.7 - uTime * 0.04).rg - 0.5) * 0.25).a; c = mix(c * 0.25, c * 1.1 + vec3(0.12, 0.2, 0.32), smoothstep(0.25, 0.8, n)); glow *= 0.35 + 1.9 * smoothstep(0.35, 0.8, n); }
  float up = smoothstep(0.45, 0.85, wn.y); c = mix(c, vec3(0.62, 0.7, 0.8), uSnow * up * vS.w * 0.8 * step(vMask.z, 0.01));
  if (vS.z > 1.5) { float ic = texture2D(uNoise, vO.xy * 0.4 + vO.z * 0.3).r; c = mix(c, vec3(0.42, 0.75, 1.0), 0.72); gRough = 0.08; glow += 0.14 + 0.3 * fr; } else if (vS.z > 0.01) { c = mix(c, vec3(0.32, 0.15, 0.04), 0.62 * vS.z); gRough = mix(gRough, 0.12, vS.z); }
  if (vS.w < -0.5) { float ok = step(-1.5, vS.w); vec3 h = mix(vec3(1.0, 0.16, 0.12), vec3(0.45, 1.0, 0.4), ok); c = mix(c, h, ok > 0.5 ? 0.22 : 0.62); glow += 0.16 + fr * 0.8; if (fract((gl_FragCoord.x + gl_FragCoord.y) * 0.25) > 0.75) discard; }
  c *= cloudAt(vW.xz); diffuseColor.rgb = c; rimG = c * glow + (c * 0.5 + 0.06) * fr * max(0.0, wn.y * 0.5 + 0.5) * 0.45 + c * lampAt(vW.xz) * 1.5; }`;
const KIT: Patch = { key: 'js-kit', head: KIT_HEAD, vert: `${KIT_VERT} { ${MOVE} }`, fhead: WORLD + ' vec3 rimG;', color: KIT_F, glow: 'gGlow = rimG;' };
const TRIM: Patch = { ...KIT, key: 'js-trim', vert: `${KIT_VERT} { ${MOVE} } ${WOBBLE}` };
/** Jelly: light goes in, hits the layer inside, and comes out colored. iA is the outside, iB the jelly within. iS: its own number, wobble, chill, heat. */
const JELLY: Patch = { key: 'js-jelly', bump: false, head: KIT_HEAD + 'varying vec4 vCore;', vert: KIT_VERT + '\n#ifdef USE_INSTANCING\n { mat4 mv = modelViewMatrix * instanceMatrix; vCore = vec4((mv * vec4(sin(uTime * 3.1 + iS.x) * 0.05, 0.6 + sin(uTime * 8.0 + iS.x) * 0.03, 0.0, 1.0)).xyz, length(instanceMatrix[0].xyz)); }\n#endif\n' + WOBBLE, fhead: WORLD + ' vec3 rimG; float seen(vec3 d, vec3 at, float r, float soft) { float q = length(cross(d, at)); return smoothstep(r, r * soft, q); }', color: /* glsl */`{ vec3 body = diffuseColor.rgb * mix(vec3(1.0), vA, vMask.x), core = vB; vec3 N = normalize(vNormal), V = normalize(vViewPosition), dir = -V; float nv = clamp(dot(N, V), 0.0, 1.0), R = vCore.w; vec3 wn = (vec4(N, 0.0) * viewMatrix).xyz; vec3 rd = normalize(dir - N * 0.22);
  vec3 c = mix(body * body * 0.75, body, pow(nv, 0.7)); float n = texture2D(uNoise, vO.xy * 0.22 + vec2(vO.z * 0.2, -uTime * 0.02) + iPh()).r; c *= 0.86 + 0.3 * n;
  float k = seen(rd, vCore.xyz, R * 0.52, 0.55); c = mix(c, mix(core * 0.75, core, seen(rd, vCore.xyz + vec3(-0.1, 0.12, 0.0) * R, R * 0.4, 0.2)), k * 0.62 * vMask.x);
  for (int i = 0; i < 4; i++) { float f = float(i), u = fract(uTime * 0.16 + f * 0.27 + iPh() * 3.0); vec3 at = vCore.xyz + vec3(sin(f * 2.4 + iPh() * 9.0) * 0.5, u * 1.0 - 0.45, 0.25) * R; float r = R * (0.05 + 0.025 * sin(f * 5.0)), q = length(cross(rd, at)); float b = smoothstep(r, r * 0.8, q) * smoothstep(0.0, 0.2, u) * smoothstep(1.0, 0.75, u); c = mix(c, c * 1.5 + 0.1, b * (0.35 + 0.65 * smoothstep(r * 0.5, r * 0.95, q))); }
  c = mix(c, vec3(0.55, 0.82, 1.0) * (0.75 + 0.4 * n), vS.z * (0.45 + 0.4 * smoothstep(0.2, 0.8, wn.y))); gRough = mix(0.09, 0.45, vS.z * 0.6); gMetal = 0.0; float fr = pow(1.0 - nv, 2.4);
  float thru = pow(clamp(dot(dir, SUN) * 0.5 + 0.5, 0.0, 1.0), 2.0); vec3 g = c * (0.17 + 0.3 * smoothstep(0.35, 0.0, vO.y) + 0.35 * thru) * (1.0 - uNight * 0.55) + (body * 0.8 + 0.12) * fr * 0.55 * (1.0 - uNight * 0.4); g += vec3(2.2, 0.55, 0.08) * vS.w * (0.25 + 0.6 * smoothstep(0.35, 0.7, texture2D(uNoise, vec2(vO.x + vO.z, vO.y - uTime * 0.9) * 0.4).a)); c *= mix(1.0, cloudAt(vW.xz), 0.6); diffuseColor.rgb = c * 0.8; rimG = g + c * lampAt(vW.xz) * 1.2; }`, glow: 'gGlow = rimG;' };
JELLY.fhead += '\nuniform vec3 uSunV; \n#define SUN uSunV\nfloat iPh() { return fract(vS.x * 0.137); }';

/** Flat marks on the ground: rings, glows, puddles and soft shadows. iS: which one, strength, size, a number. */
export const marks = (shared: Shared) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation, uniforms: { ...shared },
  vertexShader: 'attribute vec3 iA; attribute vec4 iS; varying vec3 vA; varying vec4 vS; varying vec2 vP; varying vec2 vQ; void main() { vA = iA; vS = iS; vP = position.xz; vec4 w = instanceMatrix * vec4(position, 1.0); vQ = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: /* glsl */`varying vec3 vA; varying vec4 vS; varying vec2 vP, vQ; uniform sampler2D uNoise; uniform float uTime; void main() { float r = length(vP), R = vS.z, k = vS.x, s = vS.y, a = atan(vP.y, vP.x), aa = fwidth(r); vec3 c = vA; float al = 0.0, add = 0.0; if (r > 1.0) discard;
    if (k < 0.5) { float w = 0.14 / R, line = smoothstep(1.0, 1.0 - aa, r) * smoothstep(1.0 - w - aa, 1.0 - w, r), dash = smoothstep(0.42, 0.5, abs(fract(a * floor(R * 3.0) / 6.2832 + uTime * 0.25) - 0.5) + 0.2); al = line * dash * 0.95 * s; add = 0.3; al += (0.07 + 0.13 * smoothstep(0.55, 1.0, r)) * s * (1.0 - line); }
    else if (k < 1.5) { float w = 0.16 * s + 0.02, line = smoothstep(1.0, 1.0 - w * 0.4, r) * smoothstep(1.0 - w * 2.0, 1.0 - w * 0.4, r); al = line * s; add = 0.85; c *= 1.7; }
    else if (k < 2.5) { al = pow(1.0 - r, 1.6) * s; add = 1.0; }
    else if (k < 3.5) { float f = fract(uTime * 1.4 + vS.w), g = fract(f + 0.5); al = (smoothstep(0.05, 0.0, abs(r - f)) * (1.0 - f) + smoothstep(0.05, 0.0, abs(r - g)) * (1.0 - g)) * s; add = 0.4; }
    else if (k < 4.5) { c = vec3(0.0); al = smoothstep(1.0, 0.25, r) * s; }
    else if (k < 6.5) { float n = texture2D(uNoise, vQ * 0.11 + vS.w * 0.37).r, n2 = texture2D(uNoise, vec2(a * 0.32, vS.w * 0.1 + 0.2)).r; float e = r + (n2 - 0.5) * (k < 5.5 ? 0.24 : 0.75) - 0.02; float in1 = smoothstep(0.92, 0.86, e); al = in1 * s; float th = smoothstep(0.92, 0.55, e); c *= mix(k < 5.5 ? 0.72 : 0.5, 1.0, th) * (0.8 + 0.4 * n); if (k < 5.5) { float sw = sin(r * 26.0 + a * 2.0 + n * 9.0 - uTime * 0.8); c *= 0.8 + 0.2 * sw; } vec2 q = vP - vec2(-0.25, -0.35); float gl = smoothstep(0.93, 0.8, e) * smoothstep(0.62, 0.78, e) * smoothstep(0.2, 1.0, -vP.y - vP.x * 0.4); gl += smoothstep(0.3, 0.0, length(q * vec2(0.8, 2.2))) * 0.6 * smoothstep(0.45, 0.6, n); c += gl * (k < 5.5 ? 0.16 : 0.55); }
    else { float b = abs(fract(uTime * 0.6 + vS.w) - r), sw = 0.5 + 0.5 * sin(a * 6.0 + uTime * 3.0); al = (pow(1.0 - r, 1.2) * (0.5 + 0.5 * sw) + smoothstep(0.08, 0.0, b) * (1.0 - r)) * s; add = 1.0; }
    if (al < 0.003) discard; gl_FragColor = vec4(c * al, al * (1.0 - add)); }` });
/** A shiny bubble: the shield on a Mirror jelly. */
export const bubble = (shared: Shared) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...shared }, vertexShader: 'attribute vec3 iA; attribute vec4 iS; varying vec3 vA, vN, vV; varying vec4 vS; void main() { vA = iA; vS = iS; vec4 p = viewMatrix * instanceMatrix * vec4(position, 1.0); vN = normalize(mat3(viewMatrix) * mat3(instanceMatrix) * normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
  fragmentShader: 'varying vec3 vA, vN, vV; varying vec4 vS; uniform float uTime; void main() { float f = 1.0 - clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0); vec3 rain = 0.5 + 0.5 * cos(6.28 * (f * 1.6 + uTime * 0.2 + vS.x) + vec3(0.0, 2.1, 4.2)); float sp = pow(clamp(dot(normalize(vN), normalize(vec3(-0.5, 0.7, 0.6))), 0.0, 1.0), 40.0); gl_FragColor = vec4(mix(vA, rain, 0.45) * (pow(f, 2.2) * 0.9 + 0.05) * vS.y + sp * 1.5 * vS.y, 1.0); }' });

// ── The eight lands ────────────────────────────────────────────

export interface Mood { sun: number; power: number; dir: [number, number, number]; up: number; mid: number; low: number; env: number; fog: number; lowT: number; highT: number }
interface Kind { ground: number; path: number; g: [number, number]; p: [number, number]; mood: Mood; small: [string, number, number[]][]; large: [string, number, number[]][]; edge: [string, number[], number]; blades?: number[]; low?: [string, number[], number]; air?: 'fire' | 'petal' | 'spark' | 'leaf'; big?: [string, number, number, number, number][] }
const DAY: Mood = { sun: 0xfff0d2, power: 3.3, dir: [-0.55, 1, 0.42], up: 0x7fb8f0, mid: 0xd8e8e8, low: 0x6a7a4a, env: 0.62, fog: 0xa8cfe0, lowT: 0xf4f7ff, highT: 0xfffaf0 };
export const KINDS: Record<ThemeId, Kind> = {
  meadow: { ground: 0, path: 0, g: [0x86bf45, 0x5f9f3a], p: [0x8f6238, 0xd2a468], mood: DAY, blades: [0x9ccf4a, 0x79b83e, 0xb4d95a], small: [['daisy', 60, [0xffffff, 0xfff0f6]], ['tulip', 40, [0xff6f9a, 0xffb03a, 0xc77dff, 0xff5a4a]], ['shroom', 14, [0xe8402e, 0xff8f3a]], ['rock', 9, [0xa9a598]]], large: [['tree', 130, [0x5aa23a, 0x74b545, 0x8fbf4a, 0x4a9440]], ['bush', 70, [0x5fa83f, 0x7fbf4f]], ['rock', 24, [0xa9a598]]], edge: ['pebble', [0xb8b0a0, 0x9c9484, 0xcfc6b4], 0.42], low: ['bush', [0x5fa83f, 0x6fb347], 0.62], air: 'petal' },
  canyon: { ground: 1, path: 0, g: [0xe0a060, 0xc88448], p: [0x8a5230, 0xb87a48], mood: { ...DAY, sun: 0xffe2b0, power: 3.7, dir: [-0.8, 0.85, 0.3], up: 0x6fb0ee, mid: 0xf4dcb8, low: 0xa8693c, fog: 0xecc894, lowT: 0xf6f0ff, highT: 0xfff6e4 }, small: [['rock', 26, [0xb5673a, 0xc98150]], ['skull', 5, [0xffffff]], ['grass', 90, [0xd8b85a, 0xc9a04a]], ['pebble', 40, [0xb5673a, 0xd99a62]]], large: [['saguaro', 46, [0xffffff]], ['rock', 90, [0xb5673a, 0xc98150]], ['bush', 40, [0xa8a04a, 0xc0a850]]], big: [['mesa', -34, -24, 1, 0], ['mesa', 6, -33, 1.35, 1], ['mesa', 37, -20, 1.1, 2], ['mesa', -40, 4, 0.9, 1], ['mesa', 40, 8, 0.8, 0], ['mesa', -16, -40, 1.5, 2]], edge: ['pebble', [0xa85a34, 0xc98150], 0.5], low: ['rock', [0xb5673a, 0xc98150], 0.7] },
  glacier: { ground: 2, path: 1, g: [0xe9f2fa, 0xb8d2e6], p: [0x3f8fc0, 0xa0d8f0], mood: { ...DAY, sun: 0xfff0e0, power: 2.5, dir: [-0.8, 0.8, 0.25], up: 0x6fa8e8, mid: 0xd8e6f4, low: 0x9ab8d8, env: 0.5, fog: 0xbcd6ea, lowT: 0xe8f0ff, highT: 0xfffaf6 }, small: [['shard', 16, [0xa8e2ff, 0x86d0fa]], ['snowman', 5, [0xffffff]], ['pebble', 40, [0xd8e8f4, 0xa8c4d8]]], large: [['pine', 150, [0xffffff]], ['shard', 36, [0xa8e2ff, 0x86d0fa]], ['rock', 26, [0xc0d0de]]], big: [['spire', -33, -23, 2.6, 0], ['spire', 24, -30, 3.2, 1], ['spire', 38, -12, 2.4, 2], ['spire', -10, -36, 3.4, 1]], edge: ['pebble', [0xf0f8ff, 0xc8e0f0], 0.6], low: ['pebble', [0xf4faff], 1.9] },
  beach: { ground: 1, path: 2, g: [0xf0d79a, 0xdfbe78], p: [0x1c7fb8, 0x5fd0e0], mood: { ...DAY, sun: 0xfff2d8, power: 3.5, up: 0x5fb4f4, mid: 0xe4f0ec, low: 0xc0a468, fog: 0xb4e0e8 }, small: [['shell', 40, [0xffd0c0, 0xffffff, 0xffb0a0]], ['starfish', 16, [0xff8a4a, 0xff6f7a]], ['parasol', 3, [0xffffff]], ['pebble', 30, [0xd8c8a8, 0xb8a888]]], large: [['palm', 90, [0xffffff]], ['bush', 50, [0x6fae4a, 0x8fc05a]], ['rock', 34, [0xb8a88c]], ['parasol', 6, [0xffffff]]], edge: ['pebble', [0xe8d8b8, 0xc8b490], 0.34], low: ['grass', [0x9cba5a, 0xb4c86a], 2] },
  lava: { ground: 3, path: 3, g: [0x5a474c, 0x35292e], p: [0xc9431d, 0xff7a2a], mood: { sun: 0xffb27a, power: 2.0, dir: [-0.7, 0.9, -0.25], up: 0x5a3a4a, mid: 0xa85a3c, low: 0x7a2a14, env: 0.72, fog: 0x4a2620, lowT: 0xfff0f0, highT: 0xfff4e8 }, small: [['rock', 40, [0x4a3c42, 0x5f4c50]], ['dead', 9, [0xffffff]], ['skull', 5, [0xffffff]], ['pebble', 50, [0x54444a]]], large: [['spire', 60, [0x4a3a40, 0x5a464a]], ['rock', 80, [0x4a3c42, 0x5f4c50]], ['dead', 40, [0xffffff]]], big: [['volcano', -24, -29, 1.5, 0], ['volcano', 26, -34, 2, 1], ['volcano', 42, -8, 1.1, 2]], edge: ['pebble', [0x2c2226, 0x40343a], 0.75], low: ['rock', [0x4a3c42], 0.7], air: 'fire' },
  night: { ground: 0, path: 4, g: [0x3f6a72, 0x2c4c66], p: [0x4f6390, 0x98aad8], mood: { sun: 0xa9c4ff, power: 2.3, dir: [0.6, 0.9, -0.3], up: 0x2c4688, mid: 0x4f6fae, low: 0x24365c, env: 0.85, fog: 0x1c2b52, lowT: 0xeef2ff, highT: 0xf6faff }, blades: [0x4f8f8a, 0x3f7a8a, 0x5f9f8f], small: [['glowcap', 40, [0x4adfff, 0xb07dff, 0x5affc0]], ['shroom', 10, [0x7a5ae8]], ['rock', 10, [0x6a7aa0]]], large: [['tree', 120, [0x2f6a72, 0x3a5a8a, 0x2c5f66]], ['glowcap', 90, [0x4adfff, 0xb07dff, 0x5affc0]], ['bush', 60, [0x2f6a72, 0x34608a]]], edge: ['pebble', [0x7f8fb8, 0x5f709c], 0.5], low: ['bush', [0x2f6a72, 0x34608a], 0.6], air: 'spark' },
  candy: { ground: 4, path: 5, g: [0xffc4de, 0xf59cc4], p: [0x9a5cd0, 0xcf9cf6], mood: { ...DAY, sun: 0xfff0e8, power: 2.7, up: 0x9ac8ff, mid: 0xffe0f0, low: 0xf0a0c8, env: 0.55, fog: 0xffc8e4, lowT: 0xfff4fc, highT: 0xfffaf6 }, small: [['gumdrop', 46, [0xff5a7a, 0x5fd06a, 0xffb52e, 0x4ab8ff, 0xb06aff]], ['donut', 16, [0xff8fc0, 0x8a4a2c, 0x9fe0ff]], ['cupcake', 8, [0xffa0cc, 0xfff0d8, 0xa8e8d0]]], large: [['lolly', 80, [0xff4a7a, 0x3cb8f0, 0xffb52e, 0x6fd05a, 0xa86aff]], ['cane', 50, [0xffffff]], ['cone', 34, [0xffa0cc, 0x9fe8d0, 0x8a5a3c]], ['gumdrop', 70, [0xff5a7a, 0x5fd06a, 0xffb52e, 0x4ab8ff]], ['cupcake', 24, [0xffa0cc, 0xfff0d8]]], edge: ['gumdrop', [0xffffff, 0xfff0e0], 0.36], low: ['gumdrop', [0xff5a7a, 0x5fd06a, 0xffb52e, 0x4ab8ff, 0xb06aff], 1.05] },
  autumn: { ground: 0, path: 0, g: [0xc09a44, 0xa07a34], p: [0x5e3c22, 0x9a6638], mood: { ...DAY, sun: 0xffd8a0, power: 3.5, dir: [-0.9, 0.72, 0.3], up: 0x86b4e0, mid: 0xf2dcc0, low: 0x9a6a34, fog: 0xe4c49a, lowT: 0xf6f0ff, highT: 0xfff4e2 }, blades: [0xd0a84a, 0xb88f3c, 0xdcb85a], small: [['leaves', 90, [0xe8702a, 0xd8482a, 0xf0b03a]], ['pumpkin', 13, [0xffffff]], ['acorn', 26, [0xffffff]], ['shroom', 14, [0xb5562e, 0xe89a3a]]], large: [['tree', 140, [0xe07a28, 0xd0482a, 0xeaa832, 0xb8602a]], ['bush', 56, [0xc87a2e, 0xb89a3a]], ['pumpkin', 30, [0xffffff]], ['rock', 16, [0x9a8f80]]], edge: ['pebble', [0x9c8a74, 0x7f6f5c], 0.42], low: ['bush', [0xc87a2e, 0xb89a3a], 0.6], air: 'leaf' },
};

/** Models of the plants are shared by every map. */
const plantGeo = new Map<string, THREE.BufferGeometry>();
const plant = (id: string): THREE.BufferGeometry => { let g = plantGeo.get(id); if (!g) { const m = new Maker(); PLANTS[id](m); plantGeo.set(id, g = m.geo()); } return g; };
let denGeo: THREE.BufferGeometry | null = null, gateGeo: THREE.BufferGeometry | null = null;

export class Mats {
  shared: Shared; land: THREE.MeshStandardMaterial; kit: THREE.MeshStandardMaterial; trim: THREE.MeshStandardMaterial; jelly: THREE.MeshStandardMaterial; ghost: THREE.MeshStandardMaterial; marks: THREE.ShaderMaterial; bubble: THREE.ShaderMaterial; lamp: THREE.DataTexture; private lampData = new Uint8Array(120 * 80);
  constructor(stage: Stage) {
    this.lamp = new THREE.DataTexture(this.lampData, 120, 80, THREE.RedFormat); this.lamp.magFilter = this.lamp.minFilter = THREE.LinearFilter; this.lamp.unpackAlignment = 1; this.lamp.needsUpdate = true; const col = () => ({ value: new THREE.Color() });
    this.shared = Object.assign(stage.shared, { uLamp: { value: this.lamp }, uPath: { value: null }, uNight: { value: 0 }, uCloud: { value: 1 }, uWet: { value: 0 }, uSnow: { value: 0 }, uG0: col(), uG1: col(), uP0: col(), uP1: col(), uGK: { value: 0 }, uPK: { value: 0 }, uSunV: { value: new THREE.Vector3(0, 1, 0) } });
    const std = (p: Patch, o: THREE.MeshStandardMaterialParameters = {}) => patch(new THREE.MeshStandardMaterial({ vertexColors: true, ...o }), this.shared, p);
    this.land = patch(new THREE.MeshStandardMaterial(), this.shared, LAND); this.kit = std(KIT); this.trim = std(TRIM); this.jelly = std(JELLY, { roughness: 0.1 }); this.ghost = std({ ...JELLY, key: 'js-ghost' }, { transparent: true, opacity: 0.55, depthWrite: true }); this.marks = marks(this.shared); this.bubble = bubble(this.shared);
  }
  /** Where the towers light up the dark: x, y and how far, in map pixels. */
  lamps(list: [number, number, number][]): void {
    const d = this.lampData; for (let j = 0; j < 80; j++) for (let i = 0; i < 120; i++) { const x = (i + 0.5) / 120 * FW - FW / 2, z = (j + 0.5) / 80 * FH - FH / 2; let v = 0; for (const [lx, ly, r] of list) { const q = Math.hypot(X(lx) - x, Z(ly) - z) / (r * U); if (q < 1) v += (1 - q * q) ** 2 * 0.9; } d[j * 120 + i] = Math.min(255, v * 200); } this.lamp.needsUpdate = true;
  }
}

/** The terrain is a fine grid over the map that gets coarser toward the horizon. */
function grid(): { xs: number[]; zs: number[]; ix: number[] } {
  const line = (half: number, step: number, out: number) => { const a: number[] = []; for (let v = 0; v <= half; v += step) a.push(v); let v = half, s = step; while (v < out) { s *= 1.22; v += s; a.push(v); } return [...a.slice(1).reverse().map((q) => -q), ...a]; };
  const xs = line(28, 0.28, 100), zs = line(18, 0.28, 90), n = xs.length, ix: number[] = []; for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i; ix.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); } return { xs, zs, ix };
}
let GRID: ReturnType<typeof grid> | null = null;

export class Land {
  group = new THREE.Group(); kind: Kind; paths: Path[]; private field: Float32Array; private tex: THREE.DataTexture; private flocks: Flock[] = []; private spots: { f: Flock; x: number; z: number; m: THREE.Matrix4; c: THREE.Color; s: number }[] = []; private around = ''; private blades: Flock | null = null; private ground: THREE.Mesh;
  constructor(private mats: Mats, public map: MapDef, rich = 1) {
    const K = this.kind = KINDS[map.theme], rnd = dice(map.id.length * 7919 + map.paths.flat().length * 31 + map.name.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(); this.paths = map.paths.filter((p) => p.length >= 2).map(makePath);
    this.field = new Float32Array(TW * TH); const half = new Uint16Array(TW * TH); this.fill(half); this.tex = new THREE.DataTexture(half, TW, TH, THREE.RedFormat, THREE.HalfFloatType); this.tex.magFilter = this.tex.minFilter = THREE.LinearFilter; this.tex.needsUpdate = true;
    GRID ??= grid(); const { xs, zs, ix } = GRID, pos = new Float32Array(xs.length * zs.length * 3); let k = 0; for (const z of zs) for (const x of xs) { pos[k++] = x; pos[k++] = this.height(x, z); pos[k++] = z; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals(); this.ground = new THREE.Mesh(g, mats.land); this.ground.receiveShadow = true; this.ground.frustumCulled = false; this.group.add(this.ground);
    const flocks = new Map<string, Flock>(), flock = (id: string) => { let f = flocks.get(id); if (!f) { flocks.set(id, f = new Flock(plant(id), mats.kit, this.group, id !== 'grass', 64).begin()); this.flocks.push(f); } return f; };
    const cols = new Map<number, THREE.Color>(), col = (h: number) => { let c = cols.get(h); if (!c) cols.set(h, c = new THREE.Color(h)); return c; };
    const put = (id: string, x: number, z: number, s: number, c: number, small: boolean, turn = rnd() * 6.283) => { const y = this.height(x, z); m.compose(v.set(x, y - 0.02, z), q.setFromEuler(e.set(0, turn, 0)), sc.setScalar(s)); const f = flock(id), cc = col(c).clone().multiplyScalar(0.88 + rnd() * 0.24); if (small) this.spots.push({ f, x, z, m: m.clone(), c: cc, s }); else f.put(m, cc, undefined, rnd() * 6, 0, 0, 1); };
    const HW = W * U / 2, HH = H * U / 2, pickOf = (a: number[]) => a[Math.floor(rnd() * a.length)];
    // Little things on the map itself: gone where a tower stands.
    for (const [id, n, cs] of K.small) for (let i = 0, tries = 0; i < n && tries < n * 6; tries++) { const x = (rnd() - 0.5) * 2 * (HW - 0.4), z = (rnd() - 0.5) * 2 * (HH - 0.4); if (this.away(x, z) < 1.75) continue; const c = pickOf(cs), bunch = ['daisy', 'tulip', 'grass', 'glowcap', 'shell', 'acorn'].includes(id) ? 1 + Math.floor(rnd() * 3) : 1; for (let b = 0; b < bunch; b++) { const bx = x + (rnd() - 0.5) * 1.1, bz = z + (rnd() - 0.5) * 1.1; if (this.away(bx, bz) > 1.6) put(id, bx, bz, 0.85 + rnd() * 0.45, c, true, id === 'snowman' || id === 'parasol' || id === 'skull' ? (rnd() - 0.5) * 1.2 : undefined); i++; } }
    // Stones along the path.
    { const [id, cs, size] = K.edge; for (const p of this.paths) for (let i = 1; i < p.pts.length; i++) { const [ax, ay] = p.pts[i - 1], [bx, by] = p.pts[i], len = Math.hypot(bx - ax, by - ay) * U || 1, dx = (bx - ax) * U / len, dz = (by - ay) * U / len; for (let t = 0; t < len; t += 0.44 + rnd() * 0.34) for (const s of [-1, 1]) { const o = 1.32 + rnd() * 0.16, x = X(ax) + dx * t - dz * o * s, z = Z(ay) + dz * t + dx * o * s, a = this.away(x, z); if (a > 1.24 && a < 1.6) put(id, x, z, size * (0.7 + rnd() * 0.75) * 1.4, pickOf(cs), false); } } }
    // A low border shows where the map ends.
    if (K.low) { const [id, cs, s] = K.low, line = (x: number, z: number) => { if (this.away(x, z) > 2) put(id, x, z, s * (0.7 + rnd() * 0.6), pickOf(cs), false); }; for (let x = -HW; x <= HW; x += 1.15) { line(x + rnd() * 0.5, -HH - 0.55 - rnd() * 0.5); line(x + rnd() * 0.5, HH + 0.55 + rnd() * 0.4); } for (let z = -HH; z <= HH; z += 1.15) { line(-HW - 0.55 - rnd() * 0.5, z); line(HW + 0.55 + rnd() * 0.5, z); } }
    // The woods beyond.
    const far = (K.big ?? []).map(([, x, z, s]) => [x, z, s * 5]);
    for (const [id, n, cs] of K.large) for (let i = 0; i < n * 1.9 * rich; i++) { const a = rnd() * 6.283, q = 1 + rnd() ** 1.5 * 1.5, x = Math.sin(a) * HW * 1.38 * q, z = Math.cos(a) * HH * 1.6 * q - 1.5, out = Math.max(Math.abs(x) - HW, Math.abs(z) - HH), tall = ['tree', 'palm', 'pine', 'lolly', 'spire', 'saguaro', 'cone', 'cane', 'parasol'].includes(id); if (out < (tall ? 2.4 : 1.3) || (tall && z > 0 && out < 4) || this.away(x, z) < 3 || far.some(([fx, fz, r]) => Math.hypot(fx - x, fz - z) < r)) continue; put(id, x, z, (0.75 + rnd() * 0.65) * (tall ? 1.15 : 1.2), pickOf(cs), false); }
    for (const [id, x, z, s, t] of K.big ?? []) { put(id, x, z, s, KINDS[map.theme].large[0][2][0], false, t * 1.3); }
    // Grass.
    if (K.blades) { const f = this.blades = new Flock(plant('grass'), mats.kit, this.group, false, 2048).begin(), n = Math.floor(9000 * rich); for (let i = 0; i < n; i++) { const x = (rnd() - 0.5) * (HW * 2 + 14), z = (rnd() - 0.5) * (HH * 2 + 12); if (this.away(x, z) < 1.3) continue; m.compose(v.set(x, this.height(x, z) - 0.02, z), q.setFromEuler(e.set(0, rnd() * 6.283, 0)), sc.set(1, 0.7 + rnd() * 0.75, 1).multiplyScalar(0.95 + rnd() * 0.5)); f.put(m, col(pickOf(K.blades)).clone().multiplyScalar(0.62 + rnd() * 0.42), undefined, 0, 0, 0, 0.6); } f.end(); f.mesh.receiveShadow = true; }
    this.keep = new Map([...flocks.values()].map((f) => [f, f.n])); this.clear([]);
    // The way in and the way out.
    denGeo ??= den(); gateGeo ??= gate(); const din = new Flock(denGeo, mats.kit, this.group, true, 3).begin(), dout = new Flock(gateGeo, mats.kit, this.group, true, 3).begin();
    for (const p of this.paths) for (const end of [false, true]) { const a = p.pts[end ? p.pts.length - 1 : 0], b = p.pts[end ? p.pts.length - 2 : 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, x = X(a[0]), z = Z(a[1]); m.compose(v.set(x + dx * 0.4, 0, z + dz * 0.4), q.setFromEuler(e.set(0, Math.atan2(dx, dz), 0)), sc.setScalar(end ? 0.86 : 0.92)); (end ? dout : din).put(m, undefined, undefined, rnd() * 6, 0, 0, 1); }
    din.end(); dout.end(); this.flocks.push(din, dout);
  }
  private keep: Map<Flock, number>;
  private fill(half: Uint16Array): void {
    const segs: number[] = []; for (const p of this.paths) for (let i = 1; i < p.pts.length; i++) segs.push(X(p.pts[i - 1][0]), Z(p.pts[i - 1][1]), X(p.pts[i][0]), Z(p.pts[i][1]));
    for (let j = 0; j < TH; j++) for (let i = 0; i < TW; i++) { const x = (i + 0.5) / TW * FW - FW / 2, z = (j + 0.5) / TH * FH - FH / 2; let best = 400; for (let s = 0; s < segs.length; s += 4) { const ax = segs[s], az = segs[s + 1], dx = segs[s + 2] - ax, dz = segs[s + 3] - az, f = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), qx = x - ax - dx * f, qz = z - az - dz * f, d = qx * qx + qz * qz; if (d < best) best = d; } const d = Math.sqrt(best); this.field[j * TW + i] = d; half[j * TW + i] = THREE.DataUtils.toHalfFloat(d); }
  }
  /** How far a spot is from the middle of the nearest path. */
  away(x: number, z: number): number { const fx = Math.max(0, Math.min(TW - 1.001, (x / FW + 0.5) * TW - 0.5)), fz = Math.max(0, Math.min(TH - 1.001, (z / FH + 0.5) * TH - 0.5)), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, w = fz - j, f = this.field, o = j * TW + i; return (f[o] * (1 - u) + f[o + 1] * u) * (1 - w) + (f[o + TW] * (1 - u) + f[o + TW + 1] * u) * w; }
  height(x: number, z: number): number {
    const d = this.away(x, z), t = Math.max(0, Math.min(1, (1.3 - d) / 0.45)), dip = LOW * t * t * (3 - 2 * t), ox = Math.max(0, Math.abs(x) - W * U / 2 - 1.2), oz = Math.max(0, Math.abs(z) - H * U / 2 - 1.2), out = Math.hypot(ox, oz); if (!out) return dip;
    const s = Math.min(1, out / 16), hill = s * s * (3 - 2 * s) * (3.4 + 2.2 * Math.sin(x * 0.13 + 1) * Math.cos(z * 0.11) + 1.1 * Math.sin(x * 0.31 + z * 0.27)), n = Math.max(0, Math.min(1, (d - 1.5) / 5)); return dip + hill * n * (z > 6 ? 0.3 : 1);
  }
  /** Clear the flowers from under the towers. */
  clear(towers: { x: number; y: number }[]): void {
    const key = towers.map((t) => `${t.x | 0},${t.y | 0}`).join(' '); if (this.around === key && key) return; this.around = key;
    for (const [f, n] of this.keep) f.n = n; for (const s of this.spots) if (!towers.some((t) => Math.hypot(X(t.x) - s.x, Z(t.y) - s.z) < 1.15 + 0.3 * s.s)) s.f.put(s.m, s.c, undefined, s.x, 0, 0, 1); for (const f of this.keep.keys()) f.end();
  }
  /** Put this land's colors and light on everything. */
  use(stage: Stage, weather: string): void {
    const K = this.kind, s = this.mats.shared, set = (k: string, h: number, f: number) => (s[k].value as THREE.Color).setHex(h).multiplyScalar(f), n = K.ground === 2 ? 0.72 : K.ground === 1 ? 0.78 : 0.8; s.uPath.value = this.tex; set('uG0', K.g[0], n); set('uG1', K.g[1], n); set('uP0', K.p[0], 0.85); set('uP1', K.p[1], 0.85); s.uGK.value = K.ground; s.uPK.value = K.path;
    const M = K.mood, night = weather === 'night', dim = night ? 0.3 : weather === 'rain' ? 0.55 : weather === 'snow' ? 0.72 : weather === 'heat' ? 1.12 : 1, C = (h: number, f = 1) => new THREE.Color(h).multiplyScalar(f), dark = isDark(this.map.theme);
    s.uNight.value = night ? 1 : 0; s.uCloud.value = night || dark ? 0 : weather === 'rain' ? 0.4 : 1; s.uWet.value = weather === 'rain' ? 1 : 0; s.uSnow.value = weather === 'snow' ? 1 : 0;
    const sun = C(M.sun); if (night) sun.lerp(new THREE.Color(0x7fa4ff), 0.85); if (weather === 'rain') sun.lerp(new THREE.Color(0xc8d8f0), 0.6); if (weather === 'heat') sun.lerp(new THREE.Color(0xffc070), 0.5); stage.sun.color.copy(sun); stage.sun.intensity = M.power * dim * (night && dark ? 1.6 : 1); const dir = new THREE.Vector3(...M.dir).normalize(); stage.sun.position.copy(dir).multiplyScalar(60); stage.sun.target.position.set(0, 0, 0); (s.uSunV.value as THREE.Vector3).copy(dir);
    const amb = night ? 0.42 : weather === 'rain' ? 0.85 : 1; stage.hemi.color.copy(C(M.up)).lerp(new THREE.Color(0xffffff), 0.35); stage.hemi.groundColor.copy(C(M.low)); stage.hemi.intensity = 0.75 * amb; if (night) stage.hemi.color.lerp(new THREE.Color(0x5a78d8), 0.7);
    stage.light(C(M.up), C(M.mid, 0.9), C(M.low, 0.6), sun.clone().multiplyScalar(night ? 1.5 : 7), dir); stage.scene.environmentIntensity = M.env * amb;
    const fog = C(M.fog, night ? 0.16 : weather === 'rain' ? 0.6 : 0.85); if (night) fog.lerp(new THREE.Color(0x070d24), 0.6); stage.scene.fog = new THREE.Fog(fog, 85, 190); stage.scene.background = fog;
    (stage.lens.uniforms.uLow.value as THREE.Color).setHex(M.lowT); const hi = (stage.lens.uniforms.uHigh.value as THREE.Color).setHex(M.highT); if (weather === 'heat') hi.lerp(new THREE.Color(1.1, 0.86, 0.62), 0.6); stage.lens.uniforms.uSat.value = weather === 'rain' ? 0.98 : 1.14;
  }
  thin(on: boolean): void { if (this.blades) this.blades.mesh.visible = !on; }
  dispose(): void { this.group.parent?.remove(this.group); for (const f of this.flocks) f.drop(); this.blades?.drop(); this.ground.geometry.dispose(); this.tex.dispose(); }
}
const isDark = (t: ThemeId) => t === 'night' || t === 'lava';
