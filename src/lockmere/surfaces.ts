// How Lockmere's ground, water, walls, floors and people are lit and colored.
import { S } from './data';
import { KIT_COLOR, KIT_HEAD, KIT_VERT, type Patch } from '../gfx/stage';

/** Land beyond the prison's own map, on every side. */
export const PAD = 16, SPOTS = 6, SPAN = S + PAD * 2;
/** How far the lake lies below the ground the prison stands on. */
export const LAKE = 0.3;

/** What every surface shares: the map as pictures, the season, the hour, the weather and the searchlights. */
const WORLD = /* glsl */`
uniform sampler2D uMap, uHgt, uLit, uTint; uniform vec4 uSeason; uniform float uSnow, uNight, uWet, uView, uPlace, uGate, uPower; uniform vec3 uLampCol; uniform vec4 uSpot[${SPOTS}];
const float SZ = ${S}.0;
float hgt(vec2 p) { return texture2D(uHgt, (p + ${PAD}.0) / ${SPAN}.0).r; }
float cloudShade(vec2 p) { float n = texture2D(uNoise, p * 0.011 + vec2(uTime * 0.0035, uTime * 0.0012)).r * 0.65 + texture2D(uNoise, p * 0.031 + vec2(uTime * 0.005, 0.3)).r * 0.35; return mix(1.0, 0.7, smoothstep(0.5, 0.68, n) * (1.0 - uNight)); }
vec3 lampAt(vec2 p) { vec3 l = vec3(0.0); if (p.x > 0.0 && p.y > 0.0 && p.x < SZ && p.y < SZ) { vec2 e = min(p, SZ - p); l = texture2D(uLit, p / SZ).rgb * uLampCol * smoothstep(0.0, 1.8, min(e.x, e.y)); } for (int i = 0; i < ${SPOTS}; i++) { vec4 s = uSpot[i]; if (s.w > 0.0) l += vec3(1.5, 1.42, 1.15) * s.w * smoothstep(s.z, s.z * 0.45, distance(p, s.xy)); } return l * uNight; }
vec3 viewed(vec3 c, vec2 p) { if (uView < 0.5) return c; vec4 t = vec4(0.0); if (p.x > 0.0 && p.y > 0.0 && p.x < SZ && p.y < SZ) t = texture2D(uTint, (floor(p) + 0.5) / SZ); vec3 g = vec3(dot(c, vec3(0.3, 0.55, 0.15))) * 0.85 + 0.03; return mix(g, t.rgb * (0.35 + 1.3 * g), t.a); }
`;
const UP = `float upW = (vec4(normalize(vNormal), 0.0) * viewMatrix).y;`;
const DONE = `diffuseColor.rgb = viewed(c, vW.xz) * cloudShade(vW.xz);`;
const LAMPS = 'gGlow = diffuseColor.rgb * lampAt(vW.xz) * 1.5;';
const SNOWY = 'vec3(0.56, 0.61, 0.68)';

export const LAND: Patch = { key: 'lm-land', bump: true, fhead: WORLD, color: /* glsl */`
  vec2 p = vW.xz; float y = vW.y + ${LAKE}; ${UP} vec4 big = texture2D(uNoise, p * 0.037), mid = texture2D(uNoise, p * 0.17 + 0.3), fin = texture2D(uNoise, p * 0.75 + 0.17); vec4 mp = vec4(0.0); if (p.x > 0.0 && p.y > 0.0 && p.x < SZ && p.y < SZ) mp = texture2D(uMap, p / SZ);
  float dry = big.r * 0.6 + mid.r * 0.4;
  vec3 g0 = mix(vec3(0.07, 0.14, 0.03), vec3(0.17, 0.235, 0.05), dry) * uSeason.x + mix(vec3(0.075, 0.135, 0.03), vec3(0.23, 0.235, 0.07), dry) * uSeason.y + mix(vec3(0.13, 0.12, 0.035), vec3(0.3, 0.2, 0.06), dry) * uSeason.z + mix(vec3(0.13, 0.12, 0.06), vec3(0.22, 0.19, 0.1), dry) * uSeason.w;
  vec3 heather = mix(vec3(0.12, 0.125, 0.045), mix(vec3(0.2, 0.17, 0.09), vec3(0.27, 0.12, 0.22), uSeason.y * 0.9 + uSeason.z * 0.35), smoothstep(0.4, 0.62, mid.r + (fin.g - 0.5) * 0.3));
  vec3 sand = mix(vec3(0.36, 0.175, 0.085), vec3(0.52, 0.3, 0.16), dry) * mix(0.9, 1.1, mid.g);
  float moor = 1.0 - min(1.0, abs(uPlace - 1.0)), red = step(1.5, uPlace); vec3 c = mix(mix(g0, mix(g0 * 0.8, heather, 0.35 + 0.65 * (1.0 - mp.g)), moor), sand, red); c *= 0.6 + 0.8 * fin.g;
  c = mix(c, c * vec3(1.12, 1.1, 1.0) * mix(0.93, 1.07, step(0.0, sin((p.x + p.y) * 2.2))), mp.g * (1.0 - red) * 0.7 * smoothstep(0.35, 0.1, uSnow));
  float bloom = smoothstep(0.7, 0.76, fin.g) * smoothstep(0.52, 0.66, mid.r) * (1.0 - red) * (1.0 - mp.g); c = mix(c, vec3(0.62, 0.55, 0.3), bloom * uSeason.x * 0.7);
  vec3 rock = mix(mix(vec3(0.16, 0.155, 0.15), vec3(0.35, 0.33, 0.3), fin.g), mix(vec3(0.36, 0.155, 0.08), vec3(0.54, 0.28, 0.15), 0.5 + 0.5 * sin(y * 4.6 + mid.r * 3.0)) * (0.8 + 0.4 * fin.g), red) * (0.75 + 0.4 * mid.b); float rk = smoothstep(0.86, 0.68, upW + (mid.g - 0.5) * 0.12); c = mix(c, rock, rk);
  if (uPlace < 0.5) { float shore = smoothstep(0.2, 0.06, y + (mid.r - 0.5) * 0.1) * smoothstep(9.0, 6.0, p.y); c = mix(c, mix(vec3(0.34, 0.28, 0.19), vec3(0.45, 0.385, 0.27), fin.g), shore * 0.9); float ws = smoothstep(0.03, -0.02, y); c *= 1.0 - ws * 0.5; gRough = mix(0.95, 0.35, ws); c = mix(c, c * vec3(0.35, 0.6, 0.6), smoothstep(0.0, -0.4, y)); }
  // Bare earth where feet and walls are.
  float worn = smoothstep(0.12, 0.5, max(mp.r, mp.b) + (mid.r - 0.5) * 0.35); c = mix(c, mix(vec3(0.2, 0.165, 0.12), vec3(0.31, 0.26, 0.19), fin.g) * mix(vec3(1.0), vec3(1.5, 1.05, 0.8), red), worn * 0.6); c *= 1.0 - mp.b * 0.35;
  vec2 sl = (texture2D(uSlope, p * 0.75 + 0.17).zw - 0.5) * 0.5 + (texture2D(uSlope, p * 0.17 + 0.3).xy - 0.5) * (0.4 + rk * (1.0 - 0.7 * red)); float bare = 1.0;
  // Paving: half-tile slabs, no two quite alike.
  float aa = fwidth(p.x) + 0.004, on = smoothstep(0.5 - aa, 0.5 + aa, mp.r); if (on > 0.0) { vec2 q = p * 2.0; q.x += step(1.0, mod(floor(q.y), 2.0)) * 0.5; vec2 id = floor(q), f = fract(q); float e = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)), far = clamp(fwidth(p.x) * 16.0 - 0.3, 0.0, 1.0), j = mix(smoothstep(0.015, 0.07, e), 0.9, far); float r = fract(sin(dot(id, vec2(12.98, 78.2))) * 4375.5);
    vec3 pv = mix(vec3(0.36, 0.33, 0.28), vec3(0.5, 0.465, 0.4), r * 0.6 + fin.g * 0.4) * mix(0.45, 1.0, j); float kerb = smoothstep(0.62, 0.52, mp.r); pv = mix(pv, vec3(0.4, 0.385, 0.35) * (0.8 + 0.3 * fin.g), kerb * 0.8); c = mix(c, pv, on); gRough = mix(gRough < 0.0 ? 0.95 : gRough, 0.8, on); sl = mix(sl, vec2(r - 0.5, fract(r * 7.0) - 0.5) * 0.07 + (texture2D(uSlope, p * 1.3).zw - 0.5) * 0.25, on); bare = 1.0 - on * 0.78; }
  // The road in.
  float rx = abs(p.x - ${S / 2}.5), rd = smoothstep(0.98 + aa, 0.98, rx + (mid.r - 0.5) * 0.12) * step(uGate, p.y); if (rd > 0.0) { vec3 tar = mix(vec3(0.075, 0.077, 0.083), vec3(0.14, 0.14, 0.145), fin.g) * (1.0 - 0.18 * smoothstep(0.16, 0.0, abs(rx - 0.45))); float dash = smoothstep(0.045 + aa, 0.045, rx) * step(0.45, fract(p.y * 0.5)); float side = smoothstep(0.03 + aa, 0.03, abs(rx - 0.84)); tar = mix(tar, vec3(0.62, 0.58, 0.48), max(dash, side * 0.7) * (0.6 + 0.4 * step(0.4, fin.g))); c = mix(c, tar, rd); gRough = mix(gRough, 0.75, rd); bare = min(bare, 1.0 - rd * 0.8); }
  float sn = uSnow * smoothstep(0.5, 0.8, upW) * (uPlace < 0.5 ? smoothstep(-0.02, 0.1, y) : 1.0) * mix(1.0, 0.75, red); sn *= smoothstep(0.1, 0.45, uSnow + (mid.r - 0.5) * 0.8) * bare; c = mix(c, ${SNOWY} * (0.84 + 0.3 * fin.g), min(1.0, sn)); gRough = mix(gRough < 0.0 ? 0.95 : gRough, 0.75, sn); sl *= 1.0 - sn * 0.5;
  c *= 1.0 - uWet * 0.36; float pud = uWet * smoothstep(0.56, 0.66, mid.r) * (1.0 - rk); gRough = mix(gRough, 0.5, uWet * 0.6); gRough = mix(gRough, 0.07, pud * 0.85); sl *= 1.0 - pud * 0.85; gBump = vec3(sl.x, 0.0, sl.y) * (1.0 - clamp(fwidth(p.x) * 6.0 - 0.15, 0.0, 0.85)); ${DONE}`, glow: LAMPS };

export const EARTH: Patch = { key: 'lm-earth', bump: true, fhead: WORLD, color: /* glsl */`
  vec2 uv = vec2(vW.x + vW.z, vW.y); vec4 a = texture2D(uNoise, uv * vec2(0.07, 0.18)), b = texture2D(uNoise, uv * 0.42); float d = -vW.y + (a.r - 0.5) * 0.9; vec3 c = mix(vec3(0.17, 0.11, 0.065), vec3(0.33, 0.2, 0.11), smoothstep(0.1, 0.9, d)); c = mix(c, vec3(0.25, 0.2, 0.15), smoothstep(1.3, 1.9, d)); c = mix(c, vec3(0.13, 0.12, 0.125), smoothstep(2.5, 3.2, d)); if (uPlace > 1.5) c = mix(vec3(0.3, 0.12, 0.06), vec3(0.56, 0.28, 0.15), 0.5 + 0.5 * sin(vW.y * 6.0 + a.r * 6.0)); c *= 0.6 + 0.75 * b.g; c = mix(c, vec3(0.34, 0.3, 0.26), smoothstep(0.62, 0.85, b.b) * step(0.55, a.g) * 0.5); gBump = vec3((texture2D(uSlope, uv * 0.42).xy - 0.5) * 0.6, 0.0); diffuseColor.rgb = c;` };

export const WATER: Patch = { key: 'lm-water', bump: true, head: 'varying float vSide;', vert: 'vSide = normal.y;', fhead: WORLD, color: /* glsl */`
  vec2 p = vW.xz; float ground = hgt(p), deep = max(0.0, -ground), side = step(vSide, 0.5); vec2 fl = vec2(uTime * 0.01, uTime * 0.016);
  vec2 s1 = texture2D(uSlope, p * 0.09 + fl).xy - 0.5, s2 = texture2D(uSlope, p * 0.27 - fl * 1.7 + 0.4).xy - 0.5, s3 = texture2D(uSlope, p * 0.7 + fl.yx * 2.4).zw - 0.5; float farW = clamp(1.0 - fwidth(p.x) * 5.0, 0.12, 1.0); vec2 sl = (s1 * 0.22 + s2 * 0.2) * mix(0.55, 1.0, farW) + s3 * 0.09 * farW; gBump = vec3(sl.x, 0.0, sl.y) * (1.0 - side) * (1.0 + uWet);
  vec3 c = mix(vec3(0.12, 0.25, 0.22), vec3(0.012, 0.06, 0.085), smoothstep(0.0, 0.7, deep)); float n = texture2D(uNoise, p * 0.3 + fl).r, fn = texture2D(uNoise, p * 1.1 - fl * 2.0).a; float foam = smoothstep(0.09, 0.0, deep) * smoothstep(0.3, 0.75, fn + (0.05 - deep) * 4.0) + smoothstep(0.65, 1.0, sin(deep * 34.0 - uTime * 0.9 + n * 9.0)) * smoothstep(0.24, 0.05, deep) * 0.4 * smoothstep(0.35, 0.6, fn); foam = clamp(foam, 0.0, 1.0) * (1.0 - side); if (ground > 0.03 && side < 0.5) discard; float ice = uSnow * smoothstep(1.1, 0.1, deep + (n - 0.5) * 0.7);
  c = mix(c, vec3(0.8, 0.88, 0.86), foam); c = mix(c, vec3(0.42, 0.52, 0.58) * (0.8 + 0.4 * fn), ice * 0.85 * (1.0 - side)); gBump *= 1.0 - ice * 0.8; diffuseColor.a = mix(mix(mix(0.55, 0.96, smoothstep(0.0, 0.45, deep)), 0.95, max(foam, ice)), 0.85, side); gRough = mix(0.08 + 0.1 * (1.0 - farW), 0.6, max(foam, ice * 0.6)); diffuseColor.rgb = uView > 0.5 ? mix(c, vec3(dot(c, vec3(0.4))), 0.6) : c * cloudShade(p);`,
  glow: 'gGlow = lampAt(vW.xz) * vec3(0.05, 0.06, 0.06);' };

/** Floors, one slab for each room. iS: x kind, y and z the room's size, w is it outdoors. */
export const FLOOR: Patch = { key: 'lm-floor', bump: true, head: KIT_HEAD, vert: KIT_VERT, fhead: WORLD, color: /* glsl */`
  vec2 p = vW.xz, L = vO.xz * vS.yz; vec4 mid = texture2D(uNoise, p * 0.21 + 0.3), fin = texture2D(uNoise, p * 0.9); vec3 c = vA * (0.86 + 0.28 * fin.g); float k = floor(vS.x + 0.5), aa = fwidth(p.x) + 0.003, far = clamp(fwidth(p.x) * 14.0 - 0.25, 0.0, 1.0); gRough = 0.8; vec2 sl = (texture2D(uSlope, p * 0.9).zw - 0.5) * 0.12;
  if (k == 1.0) { float r = p.y * 5.0, id = floor(r), off = fract(sin(id * 12.9) * 437.5), x = p.x * 0.7 + off * 7.0, pl = floor(x), h = fract(sin(id * 7.3 + pl * 3.1) * 917.3); float gap = min(smoothstep(0.0, 0.07 + aa * 3.0, min(fract(r), 1.0 - fract(r))), smoothstep(0.0, 0.012 + aa, min(fract(x), 1.0 - fract(x)))); c *= mix(mix(0.72, 1.16, h), 1.0, far * 0.6) * mix(0.5, 1.0, mix(gap, 0.9, far)); c *= 0.82 + 0.2 * texture2D(uNoise, vec2(p.x * 0.35 + h, p.y * 4.0)).g; gRough = 0.42; }
  else if (k == 2.0) { vec2 q = p * 3.0, f = fract(q); float e = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)), ch = mod(floor(q.x) + floor(q.y), 2.0); c *= mix(mix(0.78, 1.08, ch), 0.93, far) * mix(0.62, 1.0, mix(smoothstep(0.0, 0.06 + aa, e), 0.94, far)); gRough = 0.36; sl *= 0.4; }
  else if (k == 3.0) { vec3 g = mix(vec3(0.085, 0.165, 0.035), vec3(0.16, 0.24, 0.055), mid.r) * uSeason.x + mix(vec3(0.09, 0.155, 0.035), vec3(0.2, 0.225, 0.065), mid.r) * uSeason.y + mix(vec3(0.15, 0.14, 0.04), vec3(0.28, 0.2, 0.065), mid.r) * uSeason.z + vec3(0.17, 0.155, 0.08) * uSeason.w; if (uPlace > 1.5) g = vec3(0.42, 0.24, 0.13); c = g * (0.65 + 0.7 * fin.g) * mix(0.9, 1.1, step(0.0, sin(p.x * 3.14159)));
    vec2 hs = vS.yz * 0.5 - 0.62; float tr = abs(max(abs(L.x) - hs.x, abs(L.y) - hs.y)); c = mix(c, vec3(0.36, 0.27, 0.18) * (0.8 + 0.4 * fin.g), smoothstep(0.3, 0.16, tr + (mid.r - 0.5) * 0.2)); if (min(vS.y, vS.z) > 5.5) { vec2 cs = hs - 0.55; float d = max(abs(L.x) - cs.x, abs(L.y) - cs.y); vec3 crt = mix(vec3(0.33, 0.155, 0.1), vec3(0.4, 0.2, 0.13), fin.g); c = mix(c, crt, smoothstep(aa, -aa, d)); float ln = min(abs(d + 0.12), min(max(abs(L.x), d + 0.12), abs(length(L) - 0.62))); c = mix(c, vec3(0.72, 0.69, 0.6), smoothstep(0.028 + aa, 0.028, ln) * step(d, 0.0) * (0.55 + 0.45 * step(0.42, fin.g))); } gRough = 0.92; }
  else if (k == 4.0) { float r = sin(p.y * 19.0); c = mix(vec3(0.12, 0.075, 0.04), vec3(0.23, 0.15, 0.085), r * 0.35 + 0.35 + fin.g * 0.3); gRough = 0.97; sl.y += cos(p.y * 19.0) * 0.45 * (1.0 - far); }
  else if (k == 5.0) { c *= 0.85 + 0.3 * fin.g; float b = max(abs(L.x) - vS.y * 0.5 + 0.5, abs(L.y) - vS.z * 0.5 + 0.5); c = mix(c, c * 0.62, smoothstep(0.05 + aa, 0.05, abs(b)) ); gRough = 0.95; }
  else { vec2 f = fract(p * 0.5); float e = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)); c *= mix(0.72, 1.0, smoothstep(0.0, 0.012 + aa, e)) * (0.85 + 0.3 * mid.r); gRough = 0.6; }
  if (vS.w < 0.5) { vec2 e2 = vS.yz * 0.5 - abs(L); float e = min(e2.x, e2.y); c *= mix(0.45, 1.0, smoothstep(0.08, 0.6, e)); }
  else { float sn = uSnow * smoothstep(0.2, 0.6, uSnow * 0.8 + (mid.r - 0.5)); c = mix(c, ${SNOWY} * (0.84 + 0.3 * fin.g), sn * 0.88); c *= 1.0 - uWet * 0.35; gRough = mix(gRough, 0.35, uWet * 0.7); }
  gBump = vec3(sl.x, 0.0, sl.y); ${DONE}`, glow: LAMPS };

/** Walls: brick outside, painted plaster inside. iS: xy which way is out, z how tall. */
export const WALL: Patch = { key: 'lm-wall', bump: true, head: KIT_HEAD, vert: KIT_VERT, fhead: WORLD, color: /* glsl */`
  vec3 nW = normalize((vec4(normalize(vNormal), 0.0) * viewMatrix).xyz); float along = abs(nW.z) > 0.5 ? vW.x : vW.z, y = vW.y; vec4 nz = texture2D(uNoise, vec2(along, y) * 0.6 + 0.1), fin = texture2D(uNoise, vec2(along, y) * 1.7); vec3 c; float aa = fwidth(y) + 0.002;
  if (nW.y > 0.5) { c = vec3(0.5, 0.475, 0.42) * (0.85 + 0.25 * fin.g); c = mix(c, ${SNOWY}, uSnow * 0.85); c *= 1.0 - uWet * 0.3; gRough = 0.85; }
  else if (dot(nW.xz, vS.xy) > 0.5) { float r = y * 12.5, id = floor(r), x = along * 4.4 + mod(id, 2.0) * 0.5, h = fract(sin(id * 12.9 + floor(x) * 78.2) * 4375.5), far = clamp(aa * 40.0 - 0.3, 0.0, 1.0), j = min(smoothstep(0.02, 0.14 + aa * 6.0, min(fract(r), 1.0 - fract(r))), smoothstep(0.01, 0.05 + aa * 4.0, min(fract(x), 1.0 - fract(x)))); c = mix(mix(vec3(0.36, 0.165, 0.105), vec3(0.52, 0.28, 0.18), h), vec3(0.43, 0.22, 0.145), far); c = mix(vec3(0.46, 0.43, 0.38), c, mix(j, 0.86, far)) * (0.82 + 0.36 * nz.r); c *= mix(0.5, 1.0, smoothstep(0.0, 0.2, y)); gBump = vec3(0.0, (h - 0.5) * 0.12 * (1.0 - far), 0.0); gRough = 0.9; c *= 1.0 - uWet * 0.22; }
  else { float rail = 0.36; c = mix(vB, vA, smoothstep(rail - aa, rail + aa, y)) * (0.93 + 0.12 * nz.r); c = mix(c, vA * 0.45, smoothstep(0.014 + aa, 0.014, abs(y - rail)) * 0.8); c *= mix(0.55, 1.0, smoothstep(0.03, 0.3, y)); c = mix(c, vec3(0.16, 0.15, 0.15), smoothstep(0.1 + aa, 0.1, y) * 0.75); gRough = 0.75; }
  ${DONE}`, glow: 'gGlow = diffuseColor.rgb * lampAt(vW.xz - (vec4(normalize(vNormal), 0.0) * viewMatrix).xz * -0.35) * 1.25;' };

/** Furniture and everything else made by Maker. iS: x own number, y is it outdoors, z is its light on. */
export const KIT: Patch = { key: 'lm-kit', bump: true, head: KIT_HEAD, vert: KIT_VERT, fhead: WORLD, color: /* glsl */`
  ${KIT_COLOR} ${UP} vec3 c = diffuseColor.rgb; vec4 nz = texture2D(uNoise, vW.xz * 0.8 + vO.y * 0.9); c *= 0.86 + 0.28 * nz.g; c *= mix(0.62, 1.0, smoothstep(-0.02, 0.14, vO.y)); if (vS.y > 0.5) { float sn = uSnow * smoothstep(0.4, 0.75, upW) * step(vMask.z, 0.01); c = mix(c, ${SNOWY}, sn * 0.92); c *= 1.0 - uWet * 0.22; } diffuseColor.rgb = viewed(c, vW.xz) * cloudShade(vW.xz);`,
  glow: 'gGlow = diffuseColor.rgb * lampAt(vW.xz) * 1.15; if (vMask.z > 0.01) gGlow += mix(vec3(1.0, 0.62, 0.25), diffuseColor.rgb, 0.4) * vMask.z * vS.z * uNight * uPower * 2.4;' };

/** Trees, bushes and grass. iS: x own number, y how much it sways, z kind (0 evergreen, 1 leafy, 2 grass, 3 heather, 4 cactus). */
export const LEAF: Patch = { key: 'lm-leaf', bump: true, head: KIT_HEAD, vert: `${KIT_VERT} { float g = sin(uTime * 1.2 + iS.x * 0.4) + 0.5 * sin(uTime * 2.7 + iS.x), hh = max(0.0, position.y); transformed.x += g * hh * hh * 0.012 * iS.y; }`, fhead: WORLD, color: /* glsl */`
  ${UP} vec3 c = diffuseColor.rgb; vec4 nz = texture2D(uNoise, vO.xz * 0.9 + vO.y * 0.7 + vS.x); gRough = 0.95; float h = fract(vS.x * 0.618), k = floor(vS.z + 0.5);
  if (vMask.y > 0.5) { vec3 lf; if (k == 1.0) lf = mix(vec3(0.13, 0.23, 0.045), vec3(0.4, 0.26, 0.27), step(0.86, h)) * uSeason.x + mix(vec3(0.06, 0.14, 0.03), vec3(0.14, 0.2, 0.045), h) * uSeason.y + mix(vec3(0.42, 0.09, 0.025), vec3(0.46, 0.25, 0.04), h) * uSeason.z + vec3(0.17, 0.13, 0.1) * uSeason.w; else if (k == 2.0) lf = vec3(0.17, 0.26, 0.06) * uSeason.x + vec3(0.21, 0.24, 0.075) * uSeason.y + vec3(0.32, 0.22, 0.08) * uSeason.z + vec3(0.3, 0.27, 0.17) * uSeason.w; else if (k == 3.0) lf = mix(vec3(0.13, 0.15, 0.05), mix(vec3(0.34, 0.13, 0.3), vec3(0.23, 0.13, 0.12), uSeason.z), (uSeason.y + uSeason.z) * step(0.3, h)) * (1.0 - uSeason.w) + vec3(0.17, 0.13, 0.1) * uSeason.w; else if (k == 4.0) lf = vec3(0.13, 0.22, 0.09); else lf = mix(vec3(0.03, 0.085, 0.045), vec3(0.065, 0.13, 0.05), h); c *= lf * (0.5 + 1.1 * nz.g) * mix(0.55, 1.2, smoothstep(0.1, 1.5, vO.y + (k > 1.5 ? 1.0 : 0.0))); }
  gBump = vec3(nz.g - 0.5, 0.0, nz.r - 0.5) * 0.7 * vMask.y; float sn = uSnow * smoothstep(0.1, 0.6, upW + (nz.g - 0.5) * 0.4); c = mix(c, ${SNOWY}, sn * 0.92); c *= 1.0 - uWet * 0.2; diffuseColor.rgb = viewed(c, vW.xz) * cloudShade(vW.xz);`, glow: LAMPS };

/** People and dogs. `a` is the coat, `b` the skin, `glow` the hair; `id` 0.1 to 0.4 are left leg, right leg, left arm, right arm. iS: x step, y stride, z arms up, w hair color. */
export const FOLK: Patch = { key: 'lm-folk', head: KIT_HEAD, vert: `${KIT_VERT} { float id = aMask.w; if (id > 0.05 && id < 0.45) { bool leg = id < 0.25; float s = (id < 0.15 || id > 0.35) ? 1.0 : -1.0, a = sin(iS.x) * s * iS.y * (leg ? 0.75 : 0.65), py = leg ? 0.27 : 0.475; if (!leg) a -= iS.z * (2.3 + 0.5 * sin(iS.x * 1.7 + s)); vec2 q = vec2(transformed.y - py, transformed.z); float c = cos(a), n = sin(a); transformed.y = py + q.x * c + q.y * n; transformed.z = q.y * c - q.x * n; } }`, fhead: WORLD, color: /* glsl */`
  ${KIT_COLOR} if (vMask.z > 0.5) { float h = floor(vS.w + 0.5); diffuseColor.rgb = h < 0.5 ? vec3(0.03, 0.022, 0.02) : h < 1.5 ? vec3(0.095, 0.05, 0.027) : h < 2.5 ? vec3(0.38, 0.36, 0.33) : h < 3.5 ? vec3(0.24, 0.115, 0.04) : vec3(0.015, 0.014, 0.017); } diffuseColor.rgb *= mix(0.6, 1.0, smoothstep(0.0, 0.3, vO.y)) * cloudShade(vW.xz);`, glow: 'gGlow = diffuseColor.rgb * (lampAt(vW.xz) * 1.5 + vec3(0.02, 0.03, 0.07) * uNight);' };

/** Wire fence: diamonds up close, a haze from afar. */
export const MESH: Patch = { key: 'lm-mesh', head: KIT_HEAD, vert: KIT_VERT, fhead: WORLD, color: /* glsl */`
  vec2 q = vec2(abs(vNormal.x) + vW.x + vW.z, vW.y); q = vec2(vW.x + vW.z, vW.y) * 8.0; float a = abs(fract(q.x + q.y) - 0.5), b = abs(fract(q.x - q.y) - 0.5), w = fwidth(q.x) + fwidth(q.y), d = max(a, b), on = smoothstep(0.42 - w, 0.46, d); on = mix(on, 0.3, clamp(w * 1.4 - 0.25, 0.0, 1.0)); diffuseColor.rgb = mix(vec3(0.34, 0.37, 0.4), vec3(0.6, 0.63, 0.66), uSnow * 0.5); diffuseColor.a = on * 0.95; gRough = 0.4; gMetal = 0.6;`, glow: LAMPS };

export const SKY = { vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.9999, 1.0); }', fragmentShader: /* glsl */`
varying vec2 vUv; uniform vec3 uTop, uLow; uniform sampler2D uNoise; uniform float uTime, uAspect; void main() { vec2 p = vec2(vUv.x * uAspect, vUv.y); float n = texture2D(uNoise, p * vec2(0.22, 0.5) + vec2(uTime * 0.002, 0.0)).r * 0.6 + texture2D(uNoise, p * vec2(0.6, 1.3) - vec2(uTime * 0.003, 0.2)).r * 0.4; vec3 c = mix(uLow, uTop, smoothstep(0.1, 1.05, vUv.y)); c += (n - 0.45) * 0.16 * uLow; gl_FragColor = vec4(c, 1.0); }` };
