// How Gridhaven's land, water and buildings are lit and colored.
import { H, W } from './data';
import { KIT_COLOR, KIT_HEAD, KIT_VERT, type Patch } from '../gfx/stage';

/** Values every surface shares: the map as pictures, the season, the hour and the weather. */
const WORLD = /* glsl */`
uniform sampler2D uMap, uSoft, uHgt, uLit, uTint; uniform vec4 uSeason; uniform float uSnow, uNight, uWet, uView; uniform vec3 uLampCol;
const vec2 SIZE = vec2(${W}.0, ${H}.0);
float hgt(vec2 p) { return texture2D(uHgt, p / SIZE).r; }
float cloudShade(vec2 p) { float n = texture2D(uNoise, p * 0.011 + vec2(uTime * 0.0035, uTime * 0.0012)).r * 0.65 + texture2D(uNoise, p * 0.031 + vec2(uTime * 0.005, 0.3)).r * 0.35; return mix(1.0, 0.68, smoothstep(0.5, 0.68, n) * (1.0 - uNight)); }
vec3 lampAt(vec2 p) { return texture2D(uLit, p / SIZE).rgb * uLampCol * uNight; }
vec3 viewed(vec3 c, vec2 p) { if (uView < 0.5) return c; vec4 t = texture2D(uTint, (floor(clamp(p, vec2(0.0), SIZE - 0.01)) + 0.5) / SIZE); vec3 g = vec3(dot(c, vec3(0.3, 0.55, 0.15))) * 0.8 + 0.06; return mix(g, t.rgb * (0.45 + 0.9 * g), t.a); }
`;
const SNOW = `float upW = (vec4(normalize(vNormal), 0.0) * viewMatrix).y;`;
const CHOP = `diffuseColor.rgb *= cloudShade(vW.xz);`;

export const LAND: Patch = { key: 'gh-land', bump: true, fhead: WORLD + /* glsl */`
float seg(vec2 p, vec2 b) { float t = clamp(dot(p, b) / max(dot(b, b), 1e-4), 0.0, 1.0); return length(p - b * t); }
`, color: /* glsl */`
  vec2 p = vW.xz; vec2 cell = floor(clamp(p, vec2(0.001), SIZE - 0.001)), f = p - cell; vec4 mp = texture2D(uMap, (cell + 0.5) / SIZE); vec4 so = texture2D(uSoft, p / SIZE);
  vec4 big = texture2D(uNoise, p * 0.043), mid = texture2D(uNoise, p * 0.21 + 0.3), fin = texture2D(uNoise, p * 0.9 + 0.17); float y = vW.y; ${SNOW}
  float dry = big.r * 0.7 + mid.r * 0.3; vec3 spring = mix(vec3(0.075, 0.15, 0.03), vec3(0.17, 0.25, 0.055), dry), summer = mix(vec3(0.085, 0.15, 0.032), vec3(0.26, 0.26, 0.075), dry), autumn = mix(vec3(0.13, 0.12, 0.035), vec3(0.32, 0.2, 0.06), dry), wint = mix(vec3(0.12, 0.11, 0.055), vec3(0.22, 0.18, 0.09), dry);
  vec3 grass = spring * uSeason.x + summer * uSeason.y + autumn * uSeason.z + wint * uSeason.w; grass *= 0.55 + 0.9 * fin.g; float bloom = smoothstep(0.66, 0.74, fin.g) * smoothstep(0.5, 0.65, mid.r) * uSeason.x; grass = mix(grass, vec3(0.5, 0.42, 0.18), bloom * 0.5);
  float ridge = so.g; vec3 heath = mix(vec3(0.14, 0.14, 0.05), vec3(0.27, 0.21, 0.1), mid.r) * (0.6 + 0.8 * fin.g); vec3 rock = mix(vec3(0.17, 0.16, 0.145), vec3(0.34, 0.31, 0.27), fin.g) * (0.7 + 0.5 * mid.b); vec3 c = mix(grass, heath, smoothstep(0.3, 0.9, ridge) * 0.75); float rk = max(smoothstep(0.9, 0.72, upW + (mid.g - 0.5) * 0.12) * smoothstep(0.1, 0.4, y), smoothstep(0.62, 0.7, mid.b * ridge)); c = mix(c, rock, rk);
  float mud = smoothstep(0.35, 0.65, so.r + (mid.r - 0.5) * 0.5) * (1.0 - ridge); vec3 mc = mix(vec3(0.13, 0.095, 0.06), vec3(0.27, 0.205, 0.13), mid.r * 0.6 + fin.g * 0.4); c = mix(c, mc, mud); gRough = mix(0.96, 0.5, mud * smoothstep(0.7, 0.35, mid.r));
  float shore = smoothstep(0.13, 0.03, y + (mid.r - 0.5) * 0.09); c = mix(c, mix(vec3(0.33, 0.265, 0.17), vec3(0.42, 0.35, 0.23), fin.g), shore * 0.85); float wetS = smoothstep(0.035, 0.0, y); c *= 1.0 - wetS * 0.5; gRough = mix(gRough, 0.35, wetS);
  float worn = smoothstep(0.25, 0.8, so.b + (mid.r - 0.5) * 0.4) * step(0.02, y); c = mix(c, mix(vec3(0.2, 0.165, 0.115), vec3(0.3, 0.255, 0.185), fin.g), worn * 0.55); c *= 1.0 - so.b * 0.22;
  vec2 sl = (texture2D(uSlope, p * 0.9 + 0.17).zw - 0.5) * 0.55 + (texture2D(uSlope, p * 0.21 + 0.3).xy - 0.5) * (0.5 + rk);
  float kind = floor(mp.r * 255.0 + 0.5), arms = floor(mp.g * 255.0 + 0.5), snowy = 1.0;
  if (kind > 0.5 && kind < 2.5 && mp.b < 0.5) {
    float wide = kind > 1.5 ? 0.385 : 0.235; vec2 q = f - 0.5; float d = length(q); if (mod(arms, 2.0) > 0.5) d = min(d, seg(q, vec2(0.5, 0.0))); if (mod(floor(arms / 2.0), 2.0) > 0.5) d = min(d, seg(q, vec2(-0.5, 0.0))); if (mod(floor(arms / 4.0), 2.0) > 0.5) d = min(d, seg(q, vec2(0.0, 0.5))); if (mod(floor(arms / 8.0), 2.0) > 0.5) d = min(d, seg(q, vec2(0.0, -0.5)));
    float aa = fwidth(d) + 0.004, on = smoothstep(wide + aa, wide - aa, d + (fin.r - 0.5) * 0.02); vec2 cb = p * 2.6; vec4 st = texture2D(uNoise, cb); float gap = smoothstep(0.02, 0.22, st.b), far = clamp(fwidth(cb.x) * 14.0 - 0.3, 0.0, 1.0); gap = mix(gap, 0.75, far);
    vec3 stone = mix(vec3(0.17, 0.155, 0.135), vec3(0.34, 0.31, 0.265), st.g * 0.6 + mid.r * 0.4) * mix(0.42, 1.0, gap); float walk = smoothstep(wide - 0.105 - aa, wide - 0.105 + aa, d); vec2 pv = fract(p * 7.0); float joint = mix(smoothstep(0.0, 0.1, min(pv.x, pv.y)), 0.92, clamp(fwidth(p.x) * 30.0 - 0.3, 0.0, 1.0)); vec3 pave = mix(vec3(0.38, 0.34, 0.275), vec3(0.5, 0.455, 0.37), fin.g) * mix(0.6, 1.0, joint);
    vec3 rc = mix(stone, pave, walk); float kerb = smoothstep(0.014 + aa, 0.0, abs(d - wide + 0.105)); rc = mix(rc, vec3(0.13, 0.12, 0.105), kerb * 0.6); if (kind > 1.5) { float green = smoothstep(0.045 + aa, 0.045 - aa, d) ; rc = mix(rc, grass * 1.15, green); } rc *= mix(1.0, 0.86, smoothstep(0.06, 0.0, abs(d - 0.07)) * (1.0 - walk));
    c = mix(c, rc, on); gRough = mix(gRough, 0.82, on); sl = mix(sl, (texture2D(uSlope, cb).xy - 0.5) * 0.35 * (1.0 - far), on); snowy = 1.0 - on * (1.0 - walk) * 0.75; }
  else if (kind > 2.5 && kind < 5.5 && mp.b < 0.02) {
    vec3 tc = kind < 3.5 ? vec3(0.62, 0.17, 0.09) : kind < 4.5 ? vec3(0.09, 0.27, 0.4) : vec3(0.5, 0.31, 0.06); vec2 e = min(f, 1.0 - f); float ed = min(e.x, e.y), aa = fwidth(p.x) + 0.004; float dash = step(0.5, fract((f.x + f.y) * 4.0)); float line = smoothstep(0.075 + aa, 0.075, ed) * smoothstep(0.03 - aa, 0.03, ed) * dash; vec2 q = f - vec2(0.5, 0.47);
    float mk = kind < 3.5 ? max(abs(abs(q.x) * 0.8 + q.y - 0.02) - 0.03, abs(q.x) - 0.17) : kind < 4.5 ? abs(length(q) - 0.13) - 0.03 : max(abs(abs(q.x) - abs(q.y)) - 0.035, max(abs(q.x), abs(q.y)) - 0.15); float mark = smoothstep(aa, -aa, mk);
    vec3 till = mix(vec3(0.21, 0.155, 0.1), vec3(0.29, 0.225, 0.15), fin.g) * (0.86 + 0.2 * smoothstep(-0.3, 0.3, sin(p.y * 44.0))); c = mix(c, till, 0.55 * smoothstep(0.02, 0.1, ed)); c = mix(c, tc, 0.28); c = mix(c, mix(tc, vec3(0.9, 0.82, 0.66), 0.55), max(line, mark) * 0.85); snowy = 0.45 - max(line, mark) * 0.4; }
  float sn = uSnow * smoothstep(0.55, 0.85, upW) * smoothstep(0.0, 0.12, y) * snowy; sn = min(1.0, sn * 1.4) * smoothstep(0.32, 0.52, uSnow * 0.62 + (mid.r - 0.5) * 0.9 + (big.r - 0.5) * 0.7); c = mix(c, vec3(0.36, 0.41, 0.49) * (0.8 + 0.34 * fin.g), sn); gRough = mix(gRough, 0.7, sn);
  c *= 1.0 - uWet * 0.42; gRough = mix(gRough, 0.3, uWet * 0.7); float under = smoothstep(0.0, -0.3, y); c = mix(c, c * vec3(0.35, 0.6, 0.6), under); gBump = vec3(sl.x, 0.0, sl.y) * (1.0 - far01(p)); diffuseColor.rgb = viewed(c, p); ${CHOP}`,
  glow: 'gGlow = diffuseColor.rgb * lampAt(vW.xz) * 1.6;' };
LAND.fhead += 'float far01(vec2 p) { return clamp(fwidth(p.x) * 7.0 - 0.15, 0.0, 0.85); }\n';

export const EARTH: Patch = { key: 'gh-earth', bump: true, fhead: WORLD, color: /* glsl */`
  vec2 uv = vec2(vW.x + vW.z, vW.y); vec4 a = texture2D(uNoise, uv * vec2(0.09, 0.22)), b = texture2D(uNoise, uv * 0.5); float d = -vW.y + (a.r - 0.5) * 0.7; vec3 c = mix(vec3(0.17, 0.11, 0.065), vec3(0.33, 0.2, 0.11), smoothstep(0.1, 0.7, d)); c = mix(c, vec3(0.25, 0.2, 0.15), smoothstep(1.0, 1.4, d)); c = mix(c, vec3(0.13, 0.12, 0.125), smoothstep(1.9, 2.4, d)); c *= 0.62 + 0.7 * b.g; float peb = smoothstep(0.62, 0.85, b.b) * step(0.55, a.g); c = mix(c, vec3(0.34, 0.3, 0.26), peb * 0.5); c = mix(c, c * 1.5, smoothstep(0.12, 0.0, abs(d - 0.75)) * 0.4); gBump = vec3((texture2D(uSlope, uv * 0.5).xy - 0.5) * 0.6, 0.0); diffuseColor.rgb = c;` };

export const WATER: Patch = { key: 'gh-water', bump: true, head: 'varying float vSide;', vert: 'vSide = normal.y;', fhead: WORLD + 'uniform float uFloodMode;', color: /* glsl */`
  vec2 p = vW.xz; float ground = hgt(p), deep = max(0.0, -ground); float side = step(vSide, 0.5); vec2 fl = vec2(uTime * 0.012, uTime * 0.02);
  vec2 s1 = texture2D(uSlope, p * 0.11 + fl).xy - 0.5, s2 = texture2D(uSlope, p * 0.31 - fl * 1.7 + 0.4).xy - 0.5, s3 = texture2D(uSlope, p * 0.83 + fl.yx * 2.4).zw - 0.5; float farW = clamp(1.0 - fwidth(p.x) * 5.0, 0.12, 1.0); vec2 sl = (s1 * 0.28 + s2 * 0.24) * mix(0.55, 1.0, farW) + s3 * 0.1 * farW; gBump = vec3(sl.x, 0.0, sl.y) * (1.0 - side) * (1.0 + uWet);
  vec3 shallow = vec3(0.13, 0.27, 0.22), deepC = vec3(0.014, 0.07, 0.085); vec3 c = mix(shallow, deepC, smoothstep(0.0, 0.42, deep)); float n = texture2D(uNoise, p * 0.34 + fl).r, fn = texture2D(uNoise, p * 1.3 - fl * 2.0).a; float wv = sin((deep * 46.0) - uTime * 1.1 + n * 9.0); float foam = smoothstep(0.075, 0.0, deep) * smoothstep(0.28, 0.72, fn + (0.045 - deep) * 5.0) + smoothstep(0.6, 1.0, wv) * smoothstep(0.17, 0.04, deep) * 0.45 * smoothstep(0.35, 0.6, fn); foam = clamp(foam, 0.0, 1.0) * (1.0 - side);
  float al = mix(0.5, 0.95, smoothstep(0.0, 0.3, deep));
  if (uFloodMode > 0.5) { float fd = texture2D(uLit, p / SIZE).a; if (fd < 0.35) discard; c = mix(vec3(0.16, 0.2, 0.15), vec3(0.09, 0.17, 0.17), fn); al = smoothstep(0.35, 0.6, fd) * 0.82; foam = smoothstep(0.7, 0.9, n) * 0.12; gBump *= 0.6; }
  else if (ground > 0.02) discard;
  c = mix(c, vec3(0.8, 0.88, 0.86), foam); diffuseColor.a = mix(mix(al, 0.95, foam), 0.8, side); gRough = mix(0.09 + 0.1 * (1.0 - farW), 0.75, foam); if (side > 0.5) { c = mix(vec3(0.05, 0.25, 0.27), vec3(0.01, 0.06, 0.09), smoothstep(0.0, -0.7, vW.y)); gRough = 0.25; } diffuseColor.rgb = uView > 0.5 ? mix(c, vec3(dot(c, vec3(0.4))), 0.5) : c; ${CHOP}`,
  glow: 'gGlow = lampAt(vW.xz) * vec3(0.05, 0.06, 0.06) * smoothstep(0.3, 0.7, texture2D(uNoise, vW.xz * vec2(0.9, 0.25) + uTime * 0.03).r) * 2.5;' };

/** Buildings and other things made by Maker. iS: x own number, y has power, z when it appeared, w burning. */
export const BUILT: Patch = { key: 'gh-built', bump: true, head: KIT_HEAD, vert: `${KIT_VERT} { float age = uTime - iS.z; if (age < 1.2) { float t = clamp(age / 0.9, 0.0, 1.0); float e = 1.0 - pow(1.0 - t, 3.0) * cos(t * 7.0); transformed.y *= mix(0.05, 1.0, e); } }`, fhead: WORLD + 'float h1(float n) { return fract(sin(n * 91.7) * 4375.85); }', color: /* glsl */`
  ${KIT_COLOR} ${SNOW} vec3 c = diffuseColor.rgb; vec2 wall = vec2(vO.x + vO.z, vO.y); vec4 nz = texture2D(uNoise, vW.xz * 0.7 + vO.y * 0.9); float near = clamp(1.4 - fwidth(vO.y) * 60.0, 0.0, 1.0);
  if (vMask.y > 0.5) { float r = vO.y * 34.0, rowF = fract(r), k = floor(r); float col = fract((abs(upW) > 0.95 ? vO.x : (vO.x * step(0.4, abs(vNormal.y)) + vO.x + vO.z)) * 22.0 + mod(k, 2.0) * 0.5); float t = mix(1.0, mix(0.62, 1.08, smoothstep(0.0, 0.35, rowF)) * mix(0.8, 1.0, smoothstep(0.0, 0.18, min(col, 1.0 - col))), near); c *= t * (0.78 + 0.44 * nz.r); }
  else if (vMask.x > 0.05) { c *= 0.86 + 0.26 * nz.r; c = mix(c, c * vec3(0.55, 0.52, 0.45), smoothstep(0.16, 0.0, vO.y) * 0.55); }
  c *= mix(0.55, 1.0, smoothstep(-0.02, 0.1, vO.y)); float sn = uSnow * smoothstep(0.35, 0.7, upW) * step(vMask.z, 0.01); c = mix(c, vec3(0.4, 0.45, 0.53), sn * 1.2 * smoothstep(0.3, 0.62, uSnow * 0.6 + (nz.r - 0.5) * 1.2)); c = mix(c, vec3(0.02, 0.016, 0.014), vS.w * 0.75); c *= 1.0 - uWet * 0.2; diffuseColor.rgb = viewed(c, vW.xz); ${CHOP}`, glow: /* glsl */`
  gGlow = diffuseColor.rgb * lampAt(vW.xz) * smoothstep(0.9, 0.0, vO.y) * 1.1; if (vMask.z > 0.01) { float on = vMask.w < 0.015 ? 1.0 : step(h1(vMask.w * 7.3 + floor(vS.x)), 0.62); float fl = 0.92 + 0.08 * sin(uTime * 3.0 + vMask.w * 60.0); gGlow += mix(vec3(1.0, 0.52, 0.16), vec3(1.0, 0.72, 0.38), h1(vMask.w * 3.1 + vS.x)) * vMask.z * on * uNight * vS.y * fl * 2.3; }` };
export const LEAF: Patch = { key: 'gh-leaf', bump: true, head: KIT_HEAD, vert: `${KIT_VERT} { float g = sin(uTime * 1.2 + iS.x * 0.4) + 0.5 * sin(uTime * 2.7 + iS.x); float hh = max(0.0, position.y); transformed.x += g * hh * hh * 0.045 * iS.y; }`, fhead: WORLD, color: /* glsl */`
  diffuseColor.rgb *= 1.0; ${SNOW} vec3 c = diffuseColor.rgb; vec4 nz = texture2D(uNoise, vO.xz * 1.7 + vO.y * 1.3 + vS.x); gRough = 0.95; if (vMask.y > 0.5) { float h = fract(vS.x * 0.618); vec3 su = mix(vec3(0.05, 0.13, 0.025), vec3(0.14, 0.21, 0.045), h), sp = mix(vec3(0.12, 0.23, 0.04), vec3(0.42, 0.27, 0.27), step(0.9, h) * vS.z), au = mix(mix(vec3(0.3, 0.065, 0.02), vec3(0.34, 0.17, 0.03), h), vec3(0.12, 0.15, 0.03), step(0.72, fract(h * 7.0))), wi = vec3(0.13, 0.095, 0.065); vec3 lf = sp * uSeason.x + su * uSeason.y + au * uSeason.z + wi * uSeason.w; c *= lf * (0.45 + 1.15 * nz.g) * mix(vS.z > 0.5 ? 0.55 : 0.9, 1.2, smoothstep(0.1, 0.5, vO.y)); }
  gBump = vec3(nz.g - 0.5, 0.0, nz.r - 0.5) * 0.7 * vMask.y; float sn = uSnow * smoothstep(0.2, 0.65, upW); c = mix(c, vec3(0.4, 0.45, 0.53), sn * 0.9); diffuseColor.rgb = viewed(c, vW.xz); ${CHOP}`, glow: 'gGlow = diffuseColor.rgb * lampAt(vW.xz);' };

export const SKY = { vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.9999, 1.0); }', fragmentShader: /* glsl */`
varying vec2 vUv; uniform vec3 uTop, uLow; uniform sampler2D uNoise; uniform float uTime, uAspect; void main() { vec2 p = vec2(vUv.x * uAspect, vUv.y); float n = texture2D(uNoise, p * vec2(0.22, 0.5) + vec2(uTime * 0.002, 0.0)).r * 0.6 + texture2D(uNoise, p * vec2(0.6, 1.3) - vec2(uTime * 0.003, 0.2)).r * 0.4; vec3 c = mix(uLow, uTop, smoothstep(0.1, 1.05, vUv.y)); c += (n - 0.45) * 0.16 * uLow; gl_FragColor = vec4(c, 1.0); }` };
