// Shaders for Nova Frontier: the sky far below, the ion storms, metal and rock, and everything made of light.
import * as THREE from 'three';
import { KIT_COLOR, KIT_HEAD, KIT_VERT, Patch, Shared } from '../gfx/stage';

/** What the player can see: 0 uncharted, 0.5 charted, 1 in sight. Things far below the ships are looked up where they appear, not where they are. */
const SEEN = /* glsl */`uniform sampler2D uVis; uniform vec2 uMap; float seenAt(vec2 p) { return texture2D(uVis, p / uMap).r; }
vec2 onPlane(vec3 w) { return w.y < -1.5 ? cameraPosition.xz + (w.xz - cameraPosition.xz) * cameraPosition.y / (cameraPosition.y - w.y) : w.xz; } float dimmed(float v) { return smoothstep(0.1, 0.45, v) * mix(0.34, 1.0, smoothstep(0.55, 0.95, v)); }`;

/** Ships, stations and rock. iS: shield flash, engine power, how built (1 is finished, below 0 is only a plan), a number of its own. */
export const KIT: Patch = { key: 'nova-kit', bump: true, head: KIT_HEAD, vert: KIT_VERT, fhead: SEEN + /* glsl */`uniform vec3 uRock; float h21(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }`, color: /* glsl */`
{ ${KIT_COLOR} vec3 c = diffuseColor.rgb; float fogK = dimmed(seenAt(onPlane(vW))); if (fogK < 0.02) discard;
  vec3 q = vO; float w = length(fwidth(vO)), near = 1.0 - smoothstep(0.02, 0.12, w);
  if (vSurf.y > 0.92) { vec3 k = q * 0.36 + vS.w * 0.37, bl = pow(abs(normalize(cross(dFdx(vO), dFdy(vO)))), vec3(5.0)); bl /= bl.x + bl.y + bl.z; vec4 a = texture2D(uNoise, k.zy) * bl.x + texture2D(uNoise, k.xz) * bl.y + texture2D(uNoise, k.xy) * bl.z, d = texture2D(uNoise, k.zy * 3.7) * bl.x + texture2D(uNoise, k.xz * 3.7) * bl.y + texture2D(uNoise, k.xy * 3.7) * bl.z;
    vec2 sx = texture2D(uSlope, k.zy).xy - 0.5, sy = texture2D(uSlope, k.xz).xy - 0.5, sz = texture2D(uSlope, k.xy).xy - 0.5, tx = texture2D(uSlope, k.zy * 3.7).zw - 0.5, ty = texture2D(uSlope, k.xz * 3.7).zw - 0.5, tz = texture2D(uSlope, k.xy * 3.7).zw - 0.5;
    c *= uRock * mix(0.3, 1.25, smoothstep(0.25, 0.75, a.r)) * (0.65 + 0.7 * d.g); c = mix(c, c * vec3(1.3, 1.05, 0.8), smoothstep(0.5, 0.75, a.a)); c *= mix(0.55, 1.0, smoothstep(0.1, 0.45, d.a));
    gBump = (vec3(0.0, sx.y, sx.x) * bl.x + vec3(sy.x, 0.0, sy.y) * bl.y + vec3(sz.xy, 0.0) * bl.z) * 0.8 + (vec3(0.0, tx.y, tx.x) * bl.x + vec3(ty.x, 0.0, ty.y) * bl.y + vec3(tz.xy, 0.0) * bl.z) * 0.7 * near; gRough = 0.96; }
  else if (vSurf.x > 0.2 && vMask.z < 0.05) { vec2 g = vec2(q.x * 3.2, (abs(q.z) + q.y * 0.6) * 4.1); vec2 id = floor(g), f = abs(fract(g) - 0.5); float r = h21(id + floor(vS.w * 7.0)); f.x = r > 0.6 ? f.x : 0.0; float ln = smoothstep(0.455, 0.49, max(f.x, f.y)) * near; c *= 1.0 - ln * 0.55; c *= mix(1.0, 0.8 + 0.4 * r, near * 0.8);
    float wear = texture2D(uNoise, q.xz * vec2(0.35, 1.1) + vS.w).r; c *= 0.8 + 0.4 * wear; gRough = clamp(vSurf.y + (wear - 0.5) * 0.35 + (r - 0.5) * 0.15, 0.08, 1.0); }
  float glow = vMask.z; if (vMask.w > 0.9) glow *= 0.12 + vS.y * 1.1; else if (vMask.w > 0.55) glow *= 0.75 + 0.35 * sin(uTime * 1.7 + vS.w * 20.0 + vO.y * 4.0); else if (vMask.w > 0.45) glow *= 0.85 + 0.25 * sin(uTime * 2.6 + vS.w * 9.0); else if (vMask.w > 0.01) glow *= 0.55 + 0.6 * step(0.25, fract(vMask.w * 17.3 + vS.w * 3.1));
  gGlow = c * glow;
  if (vS.z < 0.999) { float lvl = mix(-0.6, 1.15, max(vS.z, 0.0)), edge = vO.y - lvl + (texture2D(uNoise, vO.xz * 0.6).r - 0.5) * 0.25; vec3 tint = vS.z < 0.0 ? vA : vA * 0.8 + 0.12; if (vS.z < 0.0 || edge > 0.0) { float bars = step(0.5, fract(vW.y * 9.0 - uTime * 0.7)), grid = max(step(0.9, fract(vO.x * 6.0)), step(0.9, fract(vO.z * 6.0))); if (bars + grid < 0.5 || h21(floor(gl_FragCoord.xy)) > 0.72) discard; c = vec3(0.0); gGlow = tint * (0.35 + grid * 0.8); } else { gGlow += vec3(3.0, 1.6, 0.6) * smoothstep(-0.07, 0.0, edge); gGlow *= smoothstep(0.4, 1.0, vS.z) * 0.8 + 0.2; } }
  gGlow += vec3(0.35, 0.75, 1.3) * vS.x * 0.55; c *= fogK; gGlow *= fogK; diffuseColor.rgb = c; }` };

const VERT = 'varying vec2 vUv; void main() { vUv = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }';
/** Deep space under the battle: nebula, stars and a planet, with uncharted space hidden in dark mist. */
export function backdrop(shared: Shared): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { ...shared, uR: { value: new THREE.Vector3() }, uU: { value: new THREE.Vector3() }, uF: { value: new THREE.Vector3() }, uTan: { value: new THREE.Vector2() }, uMid: { value: new THREE.Vector2() }, uNebA: { value: new THREE.Color() }, uNebB: { value: new THREE.Color() }, uDeep: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uP: { value: new THREE.Vector4() }, uKind: { value: 0 }, uPa: { value: new THREE.Color() }, uPb: { value: new THREE.Color() }, uPc: { value: new THREE.Color() }, uAir: { value: new THREE.Color() } },
    vertexShader: VERT, fragmentShader: SEEN + /* glsl */`
varying vec2 vUv; uniform sampler2D uNoise; uniform float uTime, uKind; uniform vec3 uR, uU, uF, uNebA, uNebB, uDeep, uSunDir, uPa, uPb, uPc, uAir; uniform vec2 uTan, uMid; uniform vec4 uP;
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } vec4 nz(vec2 p) { return textureLod(uNoise, p, 0.0); }
vec3 stars(vec2 p, float s, float rare, float sz) { vec2 g = p * s, i = floor(g), f = fract(g) - 0.5; float r = h(i); if (r < rare) return vec3(0.0); vec2 o = (vec2(h(i + 3.1), h(i + 7.7)) - 0.5) * 0.7; float d = length(f - o), k = (r - rare) / (1.0 - rare), tw = 0.7 + 0.3 * sin(uTime * (1.0 + k * 3.0) + r * 90.0); return mix(vec3(1.0, 0.75, 0.55), vec3(0.65, 0.8, 1.2), h(i + 1.3)) * (smoothstep(0.09 * sz, 0.0, d) * (0.5 + k * 1.8) + 0.0035 * sz * k / (d * d + 0.004 * sz) * smoothstep(0.5, 0.1, d)) * tw; }
void main() {
  vec3 rd = normalize(uF + vUv.x * uTan.x * uR + vUv.y * uTan.y * uU); vec2 pr = rd.xz / -rd.y, p = cameraPosition.xz + pr * cameraPosition.y, cen = cameraPosition.xz - uMid;
  vec2 a = (cen * 0.35 + pr * 34.0) * 0.011; vec4 w = nz(a * 0.5 + uTime * 0.0004); float n1 = nz(a + (w.rg - 0.5) * 0.35).r, n2 = nz(a * 2.3 - (w.gr - 0.5) * 0.5 + 0.3).r, n3 = nz(a * 5.1 + n1 * 0.3).r; float d1 = smoothstep(0.42, 0.85, n1 * 0.62 + n2 * 0.28 + n3 * 0.14), d2 = smoothstep(0.45, 0.85, nz(a * 0.7 + 0.51).r * 0.65 + n2 * 0.35), dust = smoothstep(0.5, 0.75, nz(a * 1.6 + 0.2 + n1 * 0.2).a * 0.7 + n3 * 0.3);
  vec3 c = uDeep + uNebA * d1 * (0.6 + n3) + uNebB * d2 * d2 * (0.5 + n3 * 1.1); c += mix(uNebA, uNebB, 0.5) * pow(d1 * d2, 1.5) * 1.8; c *= 1.0 - dust * 0.6;
  float veil = 1.0 - clamp((d1 + d2) * 0.4 + dust * 0.6, 0.0, 0.85); c += (stars(a, 95.0, 0.86, 1.0) * 0.5 + stars(a * 1.03 + 0.7, 46.0, 0.9, 0.7) * 0.9) * veil; c += stars(a * 1.1 + cen * 0.0012, 17.0, 0.955, 0.35) * 1.2;
  vec3 ro = vec3(cen.x * 0.12, 0.0, cen.y * 0.12), oc = ro - uP.xyz; float R = uP.w, b = dot(oc, rd), q = dot(oc, oc) - b * b, hh = R * R - q, dist = sqrt(max(q, 0.0));
  if (R > 0.0) {
    vec3 mid = normalize(oc - rd * b); float side = dot(mid, uSunDir); if (hh < 0.0) c += uAir * exp(-(dist - R) / (R * 0.045)) * smoothstep(-0.35, 0.7, side) * 0.75;
    else { vec3 n = (oc + rd * (-b - sqrt(hh))) / R; float ds = dot(n, uSunDir), day = smoothstep(-0.12, 0.45, ds), rim = pow(1.0 - max(0.0, -dot(n, rd)), 3.0); vec3 t = vec3(n.x * 0.94 - n.z * 0.34, n.z * 0.94 + n.x * 0.34, -n.y); t = vec3(t.x, t.y * 0.97 - t.z * 0.24, t.z * 0.97 + t.y * 0.24); float lon = atan(t.z, t.x) / 6.28318 + uTime * 0.0006, lat = t.y; vec3 s; float night = 0.0;
      if (uKind < 0.5) { float wob = (nz(vec2(lon * 3.0, lat * 1.2)).r - 0.5) * 0.09 + (nz(vec2(lon * 8.0 + uTime * 0.0004, lat * 4.0)).a - 0.5) * 0.035; float bd = nz(vec2(0.37, (lat + wob) * 1.1)).r, fb = nz(vec2(lon * 2.0, (lat + wob) * 5.0)).r; s = mix(uPa, uPb, smoothstep(0.35, 0.62, bd)); s = mix(s, uPc, smoothstep(0.5, 0.75, fb) * 0.7); vec2 e = vec2((fract(lon + 0.3) - 0.5) * 5.0, (lat + 0.22) * 9.0); s = mix(s, uPc * 1.3, smoothstep(1.0, 0.6, length(e)) * 0.8); }
      else if (uKind < 1.5) { float ld = nz(vec2(lon * 2.0, lat * 0.62)).r * 0.65 + nz(vec2(lon * 6.0, lat * 1.9 + 0.3)).r * 0.35, land = smoothstep(0.5, 0.54, ld); s = mix(uPa * (0.8 + 0.4 * smoothstep(0.4, 0.5, ld)), mix(uPb, uPc, smoothstep(0.56, 0.72, ld)), land); s = mix(s, vec3(0.85), smoothstep(0.78, 0.9, abs(lat) + (ld - 0.5) * 0.4)); float cl = smoothstep(0.48, 0.78, nz(vec2(lon * 3.0 + uTime * 0.0008 + ld * 0.12, lat * 1.3 + 0.7)).a); s = mix(s, vec3(0.95), cl * 0.85); s += (1.0 - land) * (1.0 - cl) * pow(max(0.0, dot(reflect(rd, n), uSunDir)), 22.0) * 0.8; night = land * (1.0 - cl) * step(0.62, nz(vec2(lon * 36.0, lat * 13.0)).g) * smoothstep(0.5, 0.6, nz(vec2(lon * 9.0, lat * 4.0)).r) * (1.0 - day); }
      else { float cr = nz(vec2(lon * 5.0, lat * 1.9)).b, gr = nz(vec2(lon * 3.0, lat * 1.1)).r; s = mix(uPa, uPb, smoothstep(0.35, 0.65, gr)) * (0.7 + 0.5 * nz(vec2(lon * 14.0, lat * 6.0)).g); float crack = smoothstep(0.2, 0.02, cr) * smoothstep(0.4, 0.62, gr); if (uKind < 2.5) { s *= 1.0 - crack * 0.6; c = vec3(0.0); night = 0.0; s += 0.0; } c = uPc * crack * (uKind < 2.5 ? 1.3 : 0.25); s = mix(s, uPc, uKind < 2.5 ? 0.0 : crack * 0.7); vec3 hot = c; c = s * day + hot * (uKind < 2.5 ? 1.0 : 0.0); c += uAir * rim * (0.15 + day) * 0.9; c *= 0.34; }
      if (uKind < 1.5) { c = s * (day * 1.05 + 0.012) + vec3(1.6, 0.95, 0.4) * night * 0.9; c += uAir * rim * (0.1 + day * 1.1); c *= 0.34; } }
    if (uKind < 0.5) { vec3 ax = normalize(vec3(0.35, 0.9, -0.28)); float tt = -dot(oc, ax) / dot(rd, ax); vec3 x = oc + rd * tt; float rr = length(x) / R; bool front = hh < 0.0 || tt < -b - sqrt(max(hh, 0.0)); if (front && rr > 1.28 && rr < 2.2) { float g = nz(vec2(rr * 2.1, 0.3)).g * 0.7 + nz(vec2(rr * 0.7, 0.8)).r * 0.6, al = smoothstep(1.28, 1.36, rr) * smoothstep(2.2, 2.05, rr) * smoothstep(0.35, 0.75, g); vec3 back = x - uSunDir * dot(x, uSunDir); float sh = dot(x, uSunDir) < 0.0 && length(back) < R ? 0.08 : 1.0; c = mix(c, mix(uPb, uPc, g) * 0.36 * sh, al * 0.28); } } }
  float v = seenAt(p), un = smoothstep(0.42, 0.06, v + (nz(p * 0.05).r - 0.5) * 0.18); c *= mix(0.36, 1.0, smoothstep(0.55, 0.95, v)); float m1 = nz(p * 0.018 + uTime * 0.0022 + pr * 0.02).a, m2 = nz(p * 0.05 - uTime * 0.003).r; vec3 mist = mix(vec3(0.004, 0.006, 0.013), vec3(0.02, 0.028, 0.052), smoothstep(0.3, 0.8, m1 * 0.6 + m2 * 0.4)); mist += vec3(0.05, 0.12, 0.2) * smoothstep(0.0, 0.5, un) * smoothstep(1.0, 0.5, un) * 0.35;
  vec2 inside = step(vec2(0.0), p) * step(p, uMap); float out1 = 1.0 - inside.x * inside.y; vec2 ed = max(max(-p, p - uMap), 0.0); float line = smoothstep(0.1, 0.0, abs(max(ed.x, ed.y) - 0.05)) * out1; c = mix(c, mist, un * (1.0 - out1)); c *= 1.0 - out1 * 0.7; c += vec3(0.1, 0.35, 0.5) * line * 0.5;
  gl_FragColor = vec4(max(c, 0.0), 1.0); }` });
}

/** Ion storms: sheets of glowing cloud stacked over the storm tiles, lit from inside by lightning. */
export function storm(shared: Shared): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...shared, uStorm: { value: null }, uBolt: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) }, uTint: { value: new THREE.Color(0.42, 0.13, 0.95) } },
    vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: SEEN + /* glsl */`
varying vec3 vW; uniform sampler2D uNoise, uStorm; uniform float uTime; uniform vec4 uBolt[4]; uniform vec3 uTint;
void main() { vec2 p = vW.xz; float m = texture2D(uStorm, p / uMap).r; if (m < 0.04) discard; float hy = vW.y; vec2 k = p * 0.052 + hy * 0.03; vec4 w = texture2D(uNoise, k * 0.6 + uTime * 0.004); float n = texture2D(uNoise, k + (w.rg - 0.5) * 0.4 - uTime * 0.007).a * 0.6 + texture2D(uNoise, k * 2.7 + w.r * 0.5 + uTime * 0.013).a * 0.4;
  float den = smoothstep(0.62, 1.15, m * 0.95 + n * 0.75 - abs(hy + 0.25) * 0.28); if (den < 0.01) discard; float edge = smoothstep(0.85, 0.3, m), li = smoothstep(0.3, 0.9, n + hy * 0.25);
  vec3 c = mix(uTint * 0.04, uTint * 0.6, li * li) + vec3(0.9, 0.3, 1.0) * pow(li, 5.0) * 0.3 + uTint * edge * 0.45; for (int i = 0; i < 4; i++) { vec2 d = p - uBolt[i].xy; c += vec3(1.5, 1.0, 2.6) * uBolt[i].w * exp(-dot(d, d) * 0.16) * (0.4 + n); }
  float f = dimmed(seenAt(p)); gl_FragColor = vec4(c * f, den * 0.5 * smoothstep(0.02, 0.2, f)); }` });
}

const LIGHT = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide } as const;
const INST = 'attribute vec3 iA, iB; attribute vec4 iS; varying vec3 vA; varying vec4 vS;';
/** Rings and soft discs lying flat. iS: dashes (0 is solid, below 0 is a soft disc), thickness, brightness, spin. */
export const rings = () => new THREE.ShaderMaterial({ ...LIGHT, uniforms: {}, vertexShader: INST + 'varying vec2 vP; void main() { vA = iA; vS = iS; vP = position.xz; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0); }',
  fragmentShader: 'varying vec3 vA; varying vec4 vS; varying vec2 vP; void main() { float r = length(vP), a; if (r > 1.0) discard; if (vS.x < 0.0) a = pow(1.0 - r, 1.7); else { float w = max(vS.y, fwidth(r) * 1.4); a = smoothstep(1.0, 1.0 - w * 0.35, r) * smoothstep(1.0 - w, 1.0 - w * 0.6, r); a += smoothstep(1.0 - w * 5.0, 1.0, r) * 0.12; if (vS.x > 0.5) a *= smoothstep(0.3, 0.36, abs(fract(atan(vP.y, vP.x) / 6.28318 * vS.x + vS.w) - 0.5)); } gl_FragColor = vec4(vA * vS.z * a, a); }' });
/** A shield bubble that shimmers when it is hit. */
export const bubble = (shared: Shared) => new THREE.ShaderMaterial({ ...LIGHT, side: THREE.FrontSide, uniforms: { ...shared }, vertexShader: INST + 'varying vec3 vN, vV, vO; void main() { vA = iA; vS = iS; vO = position; vec4 w = instanceMatrix * vec4(position, 1.0); vN = normalize(mat3(instanceMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: 'varying vec3 vA, vN, vV, vO; varying vec4 vS; uniform float uTime; void main() { float f = pow(clamp(1.0 - abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 2.2); vec2 g = vec2(atan(vO.z, vO.x) * 3.2, vO.y * 5.0); g.x += step(0.5, fract(g.y * 0.5)) * 0.5; vec2 q = abs(fract(g) - 0.5); float hex = smoothstep(0.38, 0.49, max(q.x, q.y)); float a = (f * 1.1 + hex * 0.35 + 0.06) * vS.x; gl_FragColor = vec4(vA * a, a); }' });
/** Engine fire: two crossed sheets, brightest at the nozzle. */
export const flames = (shared: Shared) => new THREE.ShaderMaterial({ ...LIGHT, uniforms: { ...shared }, vertexShader: INST + 'varying vec2 vP; void main() { vA = iA; vS = iS; vP = uv; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0); }',
  fragmentShader: 'varying vec3 vA; varying vec4 vS; varying vec2 vP; uniform float uTime; uniform sampler2D uNoise; void main() { float x = clamp(vP.x, 0.001, 0.999), y = clamp(abs(vP.y - 0.5) * 2.0, 0.0, 1.0), n = texture2D(uNoise, vec2(x * 0.5 + uTime * 2.2, vS.w + vP.y * 0.2)).g; float w = mix(0.75, 0.1, pow(x, 0.7)); float a = smoothstep(w, w * 0.15, y) * pow(1.0 - x, 1.5) * (0.65 + n * 0.7) * vS.x; float d = 0.75 + 0.35 * sin(x * 26.0); gl_FragColor = vec4((mix(vA, vec3(1.0), smoothstep(0.5, 0.0, y + x * 1.3)) * 2.6 * d) * a, a); }' });

/** Beams, bolts and engine trails: thin sheets that always face the camera. */
export class Beams {
  mesh: THREE.Mesh; private n = 0; private pos: Float32Array; private col: Float32Array; private geo = new THREE.BufferGeometry(); private d = new THREE.Vector3(); private v = new THREE.Vector3();
  constructor(private cap: number, private cam: THREE.Camera) {
    this.pos = new Float32Array(cap * 12); this.col = new Float32Array(cap * 16); const uv = new Float32Array(cap * 8), ix = new Uint32Array(cap * 6); for (let i = 0; i < cap; i++) { uv.set([0, -1, 0, 1, 1, -1, 1, 1], i * 8); ix.set([0, 1, 2, 1, 3, 2].map((k) => k + i * 4), i * 6); }
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); this.geo.setAttribute('aC', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage)); this.geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); this.geo.setIndex(new THREE.BufferAttribute(ix, 1));
    this.mesh = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({ ...LIGHT, vertexShader: 'attribute vec4 aC; varying vec4 vC; varying vec2 vU; void main() { vC = aC; vU = uv; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec4 vC; varying vec2 vU; void main() { float y = clamp(1.0 - abs(vU.y), 0.0, 1.0), a = y * y * abs(vC.a); vec3 c = vC.a < 0.0 ? vC.rgb : mix(vC.rgb, vec3(1.0), smoothstep(0.55, 0.95, y) * 0.85); gl_FragColor = vec4(c * a, a); }' })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
  }
  begin(): void { this.n = 0; }
  /** One straight piece. A brightness below 0 leaves out the white-hot middle. */
  add(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, w0: number, w1: number, c: THREE.Color, a0: number, a1 = a0): void {
    if (this.n >= this.cap) return; const k = this.n++, d = this.d.set(x1 - x0, y1 - y0, z1 - z0), v = this.v.copy(this.cam.position); v.x -= x0; v.y -= y0; v.z -= z0; d.cross(v).normalize(); const p = this.pos, q = this.col; let i = k * 12;
    for (const [x, y, z, w] of [[x0, y0, z0, -w0], [x0, y0, z0, w0], [x1, y1, z1, -w1], [x1, y1, z1, w1]]) { p[i++] = x + d.x * w; p[i++] = y + d.y * w; p[i++] = z + d.z * w; } i = k * 16; for (const a of [a0, a0, a1, a1]) { q[i++] = c.r; q[i++] = c.g; q[i++] = c.b; q[i++] = a; }
  }
  end(): void { this.geo.setDrawRange(0, this.n * 6); for (const [k, s] of [['position', 12], ['aC', 16]] as const) { const t = this.geo.attributes[k] as THREE.BufferAttribute; t.clearUpdateRanges(); t.addUpdateRange(0, this.n * s); t.needsUpdate = true; } }
}

export interface Look { a: number; b: number; deep: number; sun: number; rock: number; kind: number; p: [number, number, number]; air: number; at: [number, number, number, number]; storm: number }
/** Where a battle is fought: the colors of the sky, the light, and the world below. */
export const PLACES: Look[] = [
  { a: 0x1d3f78, b: 0x5a2a78, deep: 0x04060d, sun: 0xfff0dc, rock: 0x7d776f, kind: 1, p: [0x0b3a6b, 0x4a6b34, 0x9a7f52], air: 0x5aa8ff, at: [13, -33, -13, 17], storm: 0x6a22f0 },
  { a: 0x6b2f1c, b: 0x6b1d52, deep: 0x0a0508, sun: 0xffd9ae, rock: 0x86695a, kind: 0, p: [0xb87f52, 0xe0c090, 0x8a3f2a], air: 0xffb070, at: [-13, -34, -14, 13], storm: 0x9a20d8 },
  { a: 0x0f5560, b: 0x1c2f86, deep: 0x03080c, sun: 0xe8f4ff, rock: 0x6c7682, kind: 3, p: [0x9fc4d8, 0xe8f4fa, 0x3a86b8], air: 0x8fe0ff, at: [12, -32, -27, 15], storm: 0x4a30ff },
  { a: 0x5a1a4a, b: 0x22307c, deep: 0x080510, sun: 0xffe4d0, rock: 0x74646c, kind: 2, p: [0x2a2224, 0x4d3a36, 0xff5a1c], air: 0xff7a40, at: [-14, -33, -24, 16], storm: 0xb01ce0 },
  { a: 0x1f6a52, b: 0x2a2a74, deep: 0x03080a, sun: 0xfdf6e0, rock: 0x74776a, kind: 0, p: [0x3f8f9a, 0xb8e0d0, 0x2a5a86], air: 0x7affe0, at: [14, -36, -16, 13], storm: 0x7a28ff },
];
