// Draws what Fire & Rescue adds: flames, smoke, scorched walls, water, hoses and the ladder. It only looks at the game, and never changes it, except to use up the list of bursts.
import * as THREE from 'three';
import type { Beams } from '../gfx/beams';
import { Flock } from '../gfx/flock';
import type { Puffs } from '../gfx/puffs';
import type { Cell } from './blaze';
import { CARS } from './data';
import type { Game } from './game';
import { GEAR, model } from './models';
import type { Rescue } from './rescue';

/** Something burning, whichever job it belongs to. */
type Lit = Game['fires'][number];

const V = THREE.Vector3, hex = (h: number) => new THREE.Color(h), R = Math.random, WHITE = hex(0xffffff), CABLE = hex(0x3a3c3e), WATER = hex(0xdcecf4), FOAM = hex(0xffffff), JET = hex(0xa9cbdc), FLAME = hex(0xff7a22), EMBER = hex(0xffa04a), BLACK = hex(0x1d1b19), GRAY = hex(0x57534e), PALE = hex(0xd6dadc), DIRTY = hex(0xa58a3e), HOSE = hex(0xd9c67c), SUPPLY = hex(0xc8a020), BARK = hex(0x4a3626), TAU = Math.PI * 2;
type P3 = { x: number; y: number; z: number };
/** How fast water leaves the nozzle, and how it drops on the way to where it lands. */
const throwTo = (a: P3, b: P3) => { const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, T = Math.max(0.12, Math.hypot(dx, dy, dz) / 21); return { T, vx: dx / T, vy: dy / T + 4.9 * T, vz: dz / T }; };

export class RescueView {
  private gear: Record<string, Flock> = {}; private marks: THREE.InstancedMesh; private info: THREE.InstancedBufferAttribute; private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(); private p = new V(); private s = new V(); private wet = 0; private lad = { h: 0, pitch: 0.02, len: 5.2 }; private turn = 0;
  /** The top of the ladder, for whoever is on it. */ tip = new V(); foot = new V();
  constructor(world: THREE.Object3D, kit: THREE.Material, noise: THREE.Texture, time: { value: number }, private smoke: Puffs, private glow: Puffs, private still: (x: number, z: number) => number) {
    for (const n of ['ladder', 'basket', 'turret', 'hose', 'cat', 'ledge', 'statue']) this.gear[n] = new Flock(model(GEAR, n), kit, world, n !== 'hose', 4);
    // Soot and firelight, laid flat over windows and ground.
    const N = 90, g = new THREE.PlaneGeometry(1, 1); this.info = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); this.info.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iS', this.info); this.marks = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uNoise: { value: noise }, uTime: time },
      vertexShader: 'attribute vec4 iS; varying vec2 vP; varying vec4 vS; void main() { vP = uv - 0.5; vS = iS; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */`uniform sampler2D uNoise; uniform float uTime; varying vec2 vP; varying vec4 vS; void main() { float soot = 0.0, lit = 0.0, dirt = 0.0; vec2 k = vP * 0.7 + vS.w * 3.1; float n = texture2D(uNoise, k).r * 0.6 + texture2D(uNoise, k * 2.7).g * 0.4, f = texture2D(uNoise, vec2(vP.x * 0.9 + vS.w, vP.y * 0.6 - uTime * 0.42)).r * 0.6 + texture2D(uNoise, vec2(vP.x * 1.9 - vS.w, vP.y * 1.3 - uTime * 0.8)).g * 0.4;
        if (vS.z < 0.5 || vS.z > 1.5) { vec2 p = vP * vec2(3.2, 4.6) + vec2(0.0, 0.75); float box = smoothstep(0.72, 0.6, abs(p.x)) * smoothstep(1.02, 0.9, abs(p.y)), up = smoothstep(-0.6, 0.7, p.y) * smoothstep(3.05, 0.6, p.y + n * 0.9), side = smoothstep(1.5, 0.25, abs(p.x) + (n - 0.5) * 1.3 - max(0.0, p.y) * 0.12); soot = max(up * side, box * 0.9) * vS.x; lit = box * vS.y * (0.45 + 0.9 * f); if (vS.z > 1.5) { float t = 0.5 + 0.5 * sin(uTime * 3.4); dirt = box * (0.55 + 0.45 * t) * smoothstep(0.2, 0.6, f + t * 0.25); } }
        else { float d = length(vP) * 2.0 + (n - 0.5) * 0.55; soot = smoothstep(0.95, 0.35, d) * vS.x * 0.92; lit = smoothstep(0.75, 0.1, d) * vS.y * smoothstep(0.42, 0.75, f) * 1.2; }
        vec3 c = mix(vec3(0.012, 0.011, 0.01), mix(vec3(1.5, 0.2, 0.02), vec3(3.6, 1.9, 0.5), smoothstep(0.35, 0.8, f)), clamp(lit * 1.5, 0.0, 1.0)); c = mix(c, vec3(0.3, 0.23, 0.07) * (0.6 + f), dirt); float a = clamp(max(max(soot * 0.93, lit * 1.4), dirt * 0.95), 0.0, 0.97); if (a < 0.01) discard; gl_FragColor = vec4(c, a); }` }), N);
    this.marks.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.marks.frustumCulled = false; this.marks.renderOrder = 3; this.marks.count = 0; world.add(this.marks);
  }
  private at(x: number, y: number, z: number, h = 0, pitch = 0, sx = 1, sy = sx, sz = sx): THREE.Matrix4 { return this.m.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(pitch, h, 0, 'YXZ')), this.s.set(sx, sy, sz)); }
  private between(n: string, a: P3, b: P3, long: number, c = WHITE, wide = 1): void { const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, f = Math.hypot(dx, dz); this.gear[n].put(this.at(a.x, a.y, a.z, Math.atan2(dx, dz), -Math.atan2(dy, f), wide, wide, Math.hypot(f, dy) / long), c, WHITE, 0, 1, 0, 0); }
  /** A hose lying along the ground in lazy curves, and coming up to where it is held. */
  private lay(a: P3, b: P3, c: THREE.Color, slack: number): void {
    const N = 26, dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1, nx = -dz / L, nz = dx / L, sway = Math.min(2.6, slack * 0.12 + 0.5) * Math.min(1, L / 7), pt = (k: number): P3 => { const u = k / N, w = Math.sin(u * TAU * 1.25) * sway * Math.sin(u * Math.PI), x = a.x + dx * u + nx * w, z = a.z + dz * u + nz * w, g = this.still(x, z), p0 = Math.max(0, 1 - u * 5.5), p1 = Math.max(0, u * 5 - 4), up = Math.max(p0 * p0 * (a.y - g), p1 ** 1.7 * (b.y - g)); return { x, y: g + up, z }; }; let was = pt(0); for (let k = 1; k <= N; k++) { const p = pt(k); this.between('hose', was, p, 1, c, 0.8); was = p; }
  }
  /** Everything solid, once a frame. */
  draw(g: Game, dt: number): void {
    const r = g.rescue; for (const n in this.gear) this.gear[n].begin(); if (r) this.solid(g, r, dt); const T = g.tr.tow; if (T && T.rope > 0.05 && g.tow) { const h = g.tow.hook(), e = CARS[T.c.ride.type].len / 2 * (T.rev ? -1 : 1); this.between('hose', { x: h.x, y: 0.9, z: h.z }, { x: T.c.x + Math.sin(T.c.h) * e, y: 0.5, z: T.c.z + Math.cos(T.c.h) * e }, 1, CABLE, 0.5); } if (g.owns('goat')) { const p = g.city.places[0], b = g.city.buildings[p.b], o = [[0, -1], [1, 0], [0, 1], [-1, 0]][b.front], u = (b.front % 2 ? b.d : b.w) / 2 - 3; this.gear.statue.put(this.at(p.x + Math.abs(o[1]) * u - o[0] * 0.4, 0.14, p.z + Math.abs(o[0]) * u - o[1] * 0.4, Math.atan2(o[0], o[1]) + 0.5, 0, 1, 1, 1), WHITE, WHITE, 0, 1, 0, 0); } for (const n in this.gear) this.gear[n].end(); this.stains(g.fires);
  }
  private solid(g: Game, r: Rescue, dt: number): void {
    const m = g.tr.me, s = Math.sin(m.h), c = Math.cos(m.h), spot = (x: number, y: number, z: number): P3 => ({ x: m.x + c * x + s * z, y, z: m.z - s * x + c * z });
    if (r.rig === 'engine') {
      const b = r.base(), l = r.ladder, L = this.lad, rest = { h: m.h, pitch: 0.015, len: 5.2 }; let to = rest; if (l) { const dx = l.x - b.x, dz = l.z - b.z, f = Math.max(0.5, Math.hypot(dx, dz) - 0.7), dy = l.y - 0.05 - 3.05; to = { h: Math.atan2(dx, dz), pitch: Math.atan2(dy, f), len: Math.hypot(f, dy) }; }
      // It lifts first, then turns, then reaches out.
      const u = l ? l.up : 0, seg = (a: number, z: number) => { const t = Math.max(0, Math.min(1, (u - a) / (z - a))); return t * t * (3 - 2 * t); }, d = Math.atan2(Math.sin(to.h - m.h), Math.cos(to.h - m.h)); L.h = m.h + d * seg(0.2, 0.7); L.pitch = Math.max(rest.pitch + (to.pitch - rest.pitch) * seg(0.45, 0.95), rest.pitch + 0.3 * seg(0, 0.25) * (1 - seg(0.5, 0.95))); L.len = rest.len + (Math.max(5.2, to.len) - rest.len) * seg(0.55, 1); void dt;
      const y = 3.0 + (g.city.onRoad(m.x, m.z) ? 0 : 0.14), X = Math.sin(L.h) * Math.cos(L.pitch), Y = Math.sin(L.pitch), Z = Math.cos(L.h) * Math.cos(L.pitch); this.gear.turret.put(this.at(b.x, y - 0.12, b.z, L.h), WHITE, WHITE, 0, 1, 0, 0); for (let k = 0; k < 4; k++) { const o = (L.len - 5) * k / 3 - 0.2; this.gear.ladder.put(this.at(b.x + X * o, y + 0.1 + Y * o + k * 0.012, b.z + Z * o, L.h, -L.pitch, 1 - k * 0.1, 1 - k * 0.12, 1), WHITE, WHITE, 0, 1, 0, 0); if (L.len < 5.6 && k > 0) break; }
      this.foot.set(b.x, y + 0.2, b.z); this.tip.set(b.x + X * L.len, y + 0.1 + Y * L.len, b.z + Z * L.len); if (l) this.gear.basket.put(this.at(this.tip.x - Math.sin(L.h) * 0.2, this.tip.y, this.tip.z - Math.cos(L.h) * 0.2, L.h), WHITE, WHITE, 0, 1, 0, 0);
      // The hose from the pump panel to the nozzle, and the big one from the hydrant.
      if (r.hose && m.foot) { const side = (m.fx - m.x) * c - (m.fz - m.z) * s > 0 ? 1 : -1, hand = this.hand(g); this.lay(spot(side * 1.36, 1.1, 1.05), { x: hand.x - Math.sin(m.fh) * 0.35, y: hand.y - 0.1, z: hand.z - Math.cos(m.fh) * 0.35 }, HOSE, Math.max(0, 30 - Math.hypot(m.fx - m.x, m.fz - m.z))); } if (r.hydrant) { const h = r.hydrant, side = (h.x - m.x) * c - (h.z - m.z) * s > 0 ? 1 : -1; this.lay({ x: h.x, y: 0.65, z: h.z }, spot(side * 1.36, 1.1, 1.3), SUPPLY, 5); }
    }
    for (const j of r.jobs) { if (j.cat) { const t = j.cat, a = { x: t.px, y: t.y - 0.55, z: t.pz }, b = { x: t.x + (t.x - t.px) * 0.12, y: t.y + 0.02, z: t.z + (t.z - t.pz) * 0.12 }; this.between('hose', a, b, 1, BARK, 1.5); } for (const v of j.folk) if (v.at === 'ledge' || (v.at === 'ladder' && v.cell)) { const q = v.cell!; this.gear.ledge.put(this.at(q.x + q.nx * 0.28, v.y + (v.at === 'ledge' ? 0 : 0) - 0.12, q.z + q.nz * 0.28, Math.atan2(q.nx, q.nz)), WHITE, WHITE, 0, 1, 0, 0); } if (j.cat && (!j.cat.safe || r.ladder?.cat)) { const t = j.cat.safe ? this.tip : j.cat; this.gear.cat.put(this.at(t.x, t.y, t.z, Math.atan2(m.fx - t.x, m.fz - t.z) + Math.sin(g.now * 0.6) * 0.4, 0, 1.15), WHITE, WHITE, 0, 1, 0, 0); } }
  }
  /** The hand that holds the nozzle. */
  hand(g: Game): P3 { const m = g.tr.me, h = g.rescue!.aim.h; return { x: m.fx + Math.sin(h) * 0.33 - Math.cos(h) * 0.02, y: 1.21 + this.still(m.fx, m.fz), z: m.fz + Math.cos(h) * 0.33 + Math.sin(h) * 0.02 }; }
  /** Soot on the walls and the ground, and the glow in the windows. */
  private stains(l: Lit[]): void {
    let n = 0; for (const j of l) if (j.blaze) for (const [k, c] of j.blaze.cells.entries()) { if (n >= 90 || c.on === 'car') continue; const hot = c.burn ? 0.35 + c.h * 0.65 : Math.max(0, c.h - 0.25) * 0.5, char = Math.min(1, c.char * 1.6 + (c.burn ? 0.25 : 0)); if (char < 0.02 && hot < 0.02 && !c.trap) continue; if (c.on === 'wall') this.at(c.x + c.nx * 0.04, c.y + 0.75, c.z + c.nz * 0.04, Math.atan2(c.nx, c.nz), 0, 3.2, 4.6, 1); else this.at(c.x, this.still(c.x, c.z) + 0.025 + n * 0.0004, c.z, k, -Math.PI / 2, 4.4, 4.4, 1); this.m.toArray(this.marks.instanceMatrix.array, n * 16); this.info.setXYZW(n, char, hot, c.on === 'wall' ? (c.trap > 0 ? 2 : 0) : 1, (k * 0.37 + Math.abs(j.x) * 0.13) % 1); n++; } this.marks.count = n; this.marks.visible = n > 0; if (n) { this.marks.instanceMatrix.needsUpdate = true; this.info.needsUpdate = true; }
  }
  /** Water in the air, which has to start afresh every frame. */
  spray(g: Game, B: Beams, dt: number): void {
    const r = g.rescue; if (!r) return; const J = r.jet, go = (a: P3, b: P3, foam: boolean, thin: number, n: number) => { const w = throwTo(a, b), N = 9; let x = a.x, y = a.y, z = a.z; for (let k = 1; k <= N; k++) { const t = w.T * k / N, X = a.x + w.vx * t, Y = a.y + w.vy * t - 4.9 * t * t, Z = a.z + w.vz * t; B.add(x, y, z, X, Y, Z, (0.05 + k * 0.022) * thin, (0.05 + (k + 1) * 0.022) * thin, foam ? FOAM : JET, -(foam ? 0.8 : 0.75) * (1 - k / N * 0.45)); x = X; y = Y; z = Z; }
      for (let k = 0; k < n; k++) { const s = R() * 0.05, o = 0.9; this.smoke.add({ x: a.x + w.vx * s, y: a.y + w.vy * s, z: a.z + w.vz * s, vx: w.vx + (R() - 0.5) * o, vy: w.vy + (R() - 0.5) * o, vz: w.vz + (R() - 0.5) * o, life: w.T, size: 0.24 * thin, grow: foam ? 4.5 : 3, c: foam ? FOAM : WATER, alpha: foam ? 0.85 : 0.68, drop: 9.8 }); }
      /* A little shine, so that water shows at night. */ for (let k = 0; k < n; k++) { const s = R() * 0.05, o = 0.6; this.glow.add({ x: a.x + w.vx * s, y: a.y + w.vy * s, z: a.z + w.vz * s, vx: w.vx + (R() - 0.5) * o, vy: w.vy + (R() - 0.5) * o, vz: w.vz + (R() - 0.5) * o, life: w.T, size: 0.3 * thin, grow: 2, c: foam ? FOAM : JET, alpha: foam ? 0.3 : 0.22, drop: 9.8 }); } for (let k = 0; k < Math.ceil(n * 0.7); k++) { const a2 = R() * TAU, q = 1 + R() * 2.4; this.smoke.add({ x: b.x, y: b.y, z: b.z, vx: Math.cos(a2) * q, vy: 0.8 + R() * 2.2, vz: Math.sin(a2) * q, life: 0.4, size: 0.4, grow: 1.6, c: foam ? FOAM : WATER, alpha: foam ? 0.6 : 0.34, drop: 7 }); } };
    this.wet = Math.min(4, this.wet + dt * 70); const n = Math.floor(this.wet); this.wet -= n; if (J.on) { const N = this.hand(g), p = r.aim.p; go({ x: N.x + Math.sin(r.aim.h) * 0.35 * Math.cos(p), y: N.y + 0.35 * Math.sin(p), z: N.z + Math.cos(r.aim.h) * 0.35 * Math.cos(p) }, J, r.foam, 1, n); } if (r.mate && r.rig === 'engine') { const m = g.tr.me, s = Math.sin(m.h), c = Math.cos(m.h), f = { x: m.x + s * 1.6 + c * 0.6, y: 3.1, z: m.z + c * 1.6 - s * 0.6 }; go(f, r.mate, false, 0.8, Math.min(2, n)); }
  }
  /** Where firelight falls: up to three spots, each with how strong it is. */
  light(g: Game, U: THREE.Vector4[]): void {
    const l: number[][] = []; for (const j of g.fires) { const b = j.blaze; if (!b || !b.burning) continue; let x = 0, y = 0, z = 0, w = 0; for (const c of b.cells) if (c.burn) { x += (c.x + c.nx * 1.6) * c.h; y += c.y * c.h; z += (c.z + c.nz * 1.6) * c.h; w += c.h; } l.push([x / w, y / w + 0.4, z / w, Math.min(1.5, 0.45 + w * 0.13)]); } U.forEach((u, k) => { const q = l[k]; if (q) u.set(q[0], q[1], q[2], q[3]); else u.set(0, 0, 0, 0); });
  }
  /** Flames, smoke and steam, about twenty times a second. `some` is below 1 on slower devices. */
  puffs(g: Game, cam: THREE.Vector3, some: number, shake: (x: number, z: number, n: number) => void): void {
    const r = g.rescue; this.turn++; for (const j of g.fires) if (j.blaze) this.blaze(j, cam, some, g.sh.weather === 'rain');
    if (!r) return; for (const b of r.bursts.splice(0)) this.burst(b, shake); const J = r.jet; if (J.on && J.cell && (J.cell.burn || J.cell.h > 0.3)) this.smoke.add({ x: J.x, y: J.y, z: J.z, vx: (R() - 0.5) * 1.6 + J.cell.nx, vy: 1.6 + R(), vz: (R() - 0.5) * 1.6 + J.cell.nz, life: 1.5, size: 1, grow: 2.2, c: PALE, alpha: 0.42, drag: 0.7, spin: R() - 0.5 }); if (r.task?.kind === 'cut' && r.task.flash > 0.4) { const m = g.tr.me; for (let k = 0; k < 4; k++) this.glow.add({ x: m.fx + Math.sin(m.fh) * 0.7, y: 1, z: m.fz + Math.cos(m.fh) * 0.7, vx: (R() - 0.5) * 6, vy: 1 + R() * 3, vz: (R() - 0.5) * 6, life: 0.4, size: 0.15, c: EMBER, drop: 9 }); }
  }
  private blaze(j: Lit, cam: THREE.Vector3, some: number, rain: boolean): void {
    const b = j.blaze!, D = Math.hypot(j.x - cam.x, j.z - cam.z); if (D > 420) return; const fire = b.cells.filter((c) => c.burn), far = D > 150;
    // From far away, only a column of smoke to steer by.
    if (fire.length && this.turn % (far ? 4 : 5) === 0) { const c = fire[Math.floor(R() * fire.length)], top = c.on === 'wall' ? 3 : 1; this.smoke.add({ x: c.x + (R() - 0.5) * 2, y: c.y + top, z: c.z + (R() - 0.5) * 2, vx: 1.3, vy: 3.2 + R(), vz: 0.4, life: far ? 7 : 5, size: 1.9 + b.size * 2.4, grow: 2.6, c: rain ? GRAY : BLACK, alpha: 0.42 + b.size * 0.2, drag: 0.12, spin: (R() - 0.5) * 0.6 }); } if (far) { if (fire.length && this.turn % 3 === 0) { const c = fire[Math.floor(R() * fire.length)]; this.glow.add({ x: c.x + c.nx, y: c.y + 0.4, z: c.z + c.nz, vx: 0, vy: 1, vz: 0, life: 0.4, size: 3, c: FLAME, alpha: 0.5 }); } return; }
    const n = Math.min(fire.length, Math.round((3 + fire.length * 0.55) * some)); for (let k = 0; k < n; k++) this.flame(fire[Math.floor(R() * fire.length)], some);
    if (fire.length && R() < 0.7) { const c = fire[Math.floor(R() * fire.length)]; this.glow.add({ x: c.x + c.nx * 0.5, y: c.y + 0.6, z: c.z + c.nz * 0.5, vx: (R() - 0.5) * 2 + c.nx, vy: 2 + R() * 3, vz: (R() - 0.5) * 2 + c.nz, life: 1 + R(), size: 0.11, c: EMBER, drag: 0.4, drop: -0.6 }); }
    for (const c of b.cells) { if (c.trap > 0) { /* A room holding its breath: smoke is drawn in, then shoved out. */ const t = Math.sin(this.turn * 0.153); if (t > 0.1 && R() < 0.75) { const s = (R() - 0.5) * 1.1; this.smoke.add({ x: c.x + (c.nx ? 0.1 * c.nx : s), y: c.y + (c.on === 'car' ? 0 : 0.7), z: c.z + (c.nz ? 0.1 * c.nz : s), vx: c.nx * 2.1 * t, vy: 0.7, vz: c.nz * 2.1 * t, life: 1.5, size: 0.8, grow: 1.9, c: DIRTY, alpha: 0.75, drag: 1.1, spin: R() - 0.5 }); } } else if (!c.burn && c.h > 0.3 && c.f > 0.04 && R() < 0.22) this.smoke.add({ x: c.x + c.nx * 0.3, y: c.y + 0.3, z: c.z + c.nz * 0.3, vx: 0.2, vy: 1.1, vz: 0.1, life: 1.9, size: 0.55, grow: 2, c: PALE, alpha: 0.34, drag: 0.3, spin: R() - 0.5 }); }
  }
  private flame(c: Cell, some: number): void {
    const wall = c.on === 'wall', w = wall ? 1.05 : c.on === 'car' ? 1.5 : 1.9, u = (R() - 0.5) * w, v = (R() - 0.5) * (wall ? 0.2 : w), x = c.x + (wall ? (c.nz ? u : 0) + c.nx * 0.25 : u), z = c.z + (wall ? (c.nx ? u : 0) + c.nz * 0.25 : v), y = c.y + (wall ? R() * 0.9 - 0.45 : 0), h = 0.45 + c.h * 0.75, oil = c.oil;
    this.smoke.add({ x, y, z, vx: c.nx * (0.9 + R() * 0.8) + (R() - 0.5) * 0.5, vy: 1.7 + h * 1.9 + R(), vz: c.nz * (0.9 + R() * 0.8) + (R() - 0.5) * 0.5, life: 0.62 + R() * 0.45, size: (0.95 + R() * 0.55) * h * (some < 0.8 ? 1.25 : 1), grow: 0.75, c: oil ? BLACK : GRAY, alpha: 0.85, heat: 1.25, drag: 0.9, spin: (R() - 0.5) * 3 });
    if (R() < 0.5) this.glow.add({ x, y: y + 0.15, z, vx: c.nx * 0.5, vy: 1.8 * h, vz: c.nz * 0.5, life: 0.3 + R() * 0.2, size: 1.7 * h, c: oil ? EMBER : FLAME, alpha: 0.42 });
  }
  private burst(b: { x: number; y: number; z: number; big: number }, shake: (x: number, z: number, n: number) => void): void { shake(b.x, b.z, 8); for (let k = 0; k < 34; k++) { const a = R() * TAU, q = 2 + R() * 5; this.smoke.add({ x: b.x, y: b.y, z: b.z, vx: Math.cos(a) * q, vy: 1 + R() * 5, vz: Math.sin(a) * q, life: 0.9 + R() * 0.9, size: 1.5 + R(), grow: 1.6, c: BLACK, alpha: 0.9, heat: 1.5, drag: 1.8, spin: (R() - 0.5) * 3 }); } for (let k = 0; k < 30; k++) this.glow.add({ x: b.x, y: b.y, z: b.z, vx: (R() - 0.5) * 14, vy: R() * 9, vz: (R() - 0.5) * 14, life: 0.7 + R() * 0.6, size: 0.2, c: EMBER, drop: 9 }); this.glow.add({ x: b.x, y: b.y, z: b.z, life: 0.35, size: 9, c: FLAME }); }
}
