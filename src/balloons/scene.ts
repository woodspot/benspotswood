// Balloon Pop in 3D: shiny balloons over a meadow. Every balloon on the page has a 3D one in the same place.
import * as THREE from 'three';
import { Critter } from '../kids3d/animals';
import { k, toy } from '../kids3d/fur';
import { Land } from '../kids3d/land';
import { World, drop } from '../kids3d/world';
import { Maker } from '../gfx/maker';
import { patch } from '../gfx/stage';
import { COLOR_HEX, type ShapeId, type Spec } from './game';

const DIST = 22;
const HEART = (q: number): [number, number] => { const t = q * Math.PI * 2; return [Math.sin(t) ** 3 * 0.54, (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * 0.0335 + 0.03]; };
/** How far the edge of each shape is from its middle, by angle. */
const EDGE: Record<string, (a: number) => number> = {
  star: (a) => { const p = Math.PI / 5, q = ((a + p * 20) % (2 * p)), t = Math.min(q, 2 * p - q) / p, R = 0.62, r = 0.36, x0 = R, x1 = r * Math.cos(p), y1 = r * Math.sin(p), c = Math.cos(t * p), s = Math.sin(t * p); return (x0 * y1) / (y1 * c + (x0 - x1) * s) * (1 - 0.1 * Math.exp(-t * t * 90)); },
  square: (a) => { const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)); return 0.45 / Math.pow(c ** 9 + s ** 9, 1 / 9); },
  triangle: (a) => { let m = 0; for (let i = 0; i < 3; i++) m += Math.max(0, Math.cos(a - Math.PI - i * 2.0944)) ** 13; return 0.33 / Math.pow(m, 1 / 13); },
  heart: (a) => { const n = 240; let best = 0.3; for (let i = 0; i < n; i++) { const [x0, y0] = HEART(i / n), [x1, y1] = HEART((i + 1) / n), dx = Math.sin(a), dy = Math.cos(a), ex = x1 - x0, ey = y1 - y0, d = dx * ey - dy * ex; if (Math.abs(d) < 1e-9) continue; const t = (x0 * ey - y0 * ex) / d, u = (x0 * dy - y0 * dx) / d; if (t > 0 && u >= 0 && u <= 1) best = t; } return best; },
};
function foil(shape: string): THREE.BufferGeometry {
  const N = 90, R = 14, v: number[] = [], ix: number[] = []; for (const side of [1, -1]) for (let j = 0; j <= R; j++) for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, q = j / R, e = EDGE[shape](a), r = e * q; const fat = 0.27 * Math.sqrt(Math.max(0, 1 - q ** 2.3)) * (0.72 + 0.28 * (1 - q)) * (1 + 0.05 * Math.sin(a * 36) * q * q); v.push(Math.sin(a) * r, Math.cos(a) * r, side * fat); }
  for (let s = 0; s < 2; s++) for (let j = 0; j < R; j++) for (let i = 0; i < N; i++) { const o = s * (R + 1) * N, a = o + j * N + i, b = o + j * N + (i + 1) % N, c = a + N, d = b + N; if (s) ix.push(a, b, c, b, d, c); else ix.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
function round(): THREE.BufferGeometry { const p: THREE.Vector2[] = []; for (let i = 0; i <= 40; i++) { const t = i / 40 * Math.PI, y = Math.cos(t), r = Math.sin(t) * (y < 0 ? 1 - 0.13 * y * y : 1); p.push(new THREE.Vector2(Math.max(0.0001, r * 0.45), y > 0 ? y * 0.49 : y * 0.57)); } p.push(new THREE.Vector2(0.045, -0.6)); return new THREE.LatheGeometry(p.reverse(), 44); }
const knot = () => { const m = new Maker(); m.add(new THREE.ConeGeometry(0.065, 0.09, 16, 1), k(0xffffff, 0.3), 0, -0.6, 0); return m.geo(); };
const line = () => { const q = Array.from({ length: 14 }, (_, i) => new THREE.Vector3(Math.sin(i * 0.8) * 0.03 * Math.min(1, i / 3), -0.63 - i * 0.03, Math.cos(i * 0.6) * 0.02)); return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(q), 30, 0.007, 5); };

class Sky {
  private geo: Record<string, THREE.BufferGeometry> = {}; private mats = new Map<string, THREE.Material>(); private str = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }); private lineGeo = line(); private knotGeo = knot();
  private shreds: { m: THREE.Mesh; v: THREE.Vector3; r: THREE.Vector3; t: number }[] = []; private shredGeo = new THREE.SphereGeometry(0.45, 5, 4, 0, 0.8, 1, 0.8).translate(-0.3, 0, -0.15);
  constructor(private w: World) {
    w.view(9, 0.74); new Land(w, { hills: 0.8, tufts: 2600 }); this.ride(); this.drift();
    interface B { g: THREE.Group; spec: Spec; s: number; t: number }
    w.follow<B>('.balloon', (el) => el.dataset.id!, (el) => { const spec = { color: el.dataset.color, shape: el.dataset.shape || null } as Spec, g = this.balloon(spec); w.add(g); return { g, spec, s: 1, t: Math.random() * 9 }; }, (b, el, _r, dt) => {
      const bw = el.offsetWidth, m = new DOMMatrixReadOnly(getComputedStyle(el).transform), cx = m.e + bw / 2, cy = m.f + bw * 0.58, q = w.front(cx, cy, DIST); b.t += dt; b.s = bw * q.s; b.g.position.copy(q.p); b.g.scale.setScalar(b.s); b.g.quaternion.copy(w.cam.quaternion); b.g.rotateZ(-Math.atan2(m.b, m.a) * 1.4); b.g.rotateY(Math.sin(b.t * 0.8) * 0.35);
    }, (b, el) => { if (el.dataset.popped) this.burst(b.g.position, b.s, b.spec); drop(b.g); });
    w.tick.push((dt) => { for (const s of this.shreds) { s.t -= dt; s.v.y -= dt * 14; s.v.multiplyScalar(Math.exp(-dt * 1.6)); s.m.position.addScaledVector(s.v, dt); s.m.rotation.x += s.r.x * dt; s.m.rotation.y += s.r.y * dt; if (s.t < 0.25) s.m.scale.multiplyScalar(Math.exp(-dt * 12)); if (s.t < 0) s.m.removeFromParent(); } this.shreds = this.shreds.filter((s) => s.t > 0); });
  }
  private mat(c: string, shiny: boolean): THREE.Material {
    const key = c + shiny; let m = this.mats.get(key); if (m) return m; const color = new THREE.Color(c);
    m = shiny ? patch(new THREE.MeshPhysicalMaterial({ color: color.clone().multiplyScalar(0.95), roughness: 0.2, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 1.5, side: THREE.DoubleSide }), this.w.stage.shared, { key: 'foil', bump: true, color: 'vec4 fw = texture2D(uSlope, vO.xy * 0.55); gBump = vec3(fw.x - 0.5, fw.y - 0.5, 0.0) * 0.3;', glow: 'gGlow = diffuseColor.rgb * 0.22;' })
      : patch(new THREE.MeshPhysicalMaterial({ color, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.04, transparent: true, opacity: 0.96, envMapIntensity: 1.3 }), this.w.stage.shared, { key: 'latex', color: 'float nv = clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0); vec3 base = diffuseColor.rgb; diffuseColor.rgb = mix(base * base * 0.8, base, smoothstep(0.0, 0.7, nv)); diffuseColor.a = mix(1.0, 0.93, nv);', glow: 'gGlow = base * (0.1 + 0.42 * pow(nv, 1.5) * smoothstep(0.6, -0.5, vO.y) * smoothstep(-0.6, -0.5, vO.y));' });
    this.mats.set(key, m); return m;
  }
  balloon(spec: { color: Spec['color']; shape: ShapeId | null }): THREE.Group {
    const g = new THREE.Group(), kind = spec.shape && spec.shape !== 'circle' ? spec.shape : spec.shape === 'circle' ? 'circle' : 'round', c = COLOR_HEX[spec.color];
    const geo = this.geo[kind] ??= kind === 'round' ? round() : kind === 'circle' ? new THREE.SphereGeometry(0.5, 44, 30) : foil(kind), b = new THREE.Mesh(geo, this.mat(c, !!spec.shape)); b.castShadow = true; g.add(b);
    if (kind === 'triangle') b.position.y = -0.1; if (kind !== 'round') b.scale.setScalar(kind === 'circle' ? 0.92 : 1.02);
    const n = new THREE.Mesh(this.knotGeo, this.mat(c, false)); const l = new THREE.Mesh(this.lineGeo, this.str); n.position.y = l.position.y = { round: 0, circle: 0.13, star: 0.24, square: 0.13, triangle: 0.2, heart: 0.09 }[kind]; g.add(n, l); return g;
  }
  private burst(p: THREE.Vector3, s: number, spec: Spec): void {
    const c = COLOR_HEX[spec.color], hex = new THREE.Color(c).getHex(); this.w.sparkle(p, s * 0.55, [hex, 0xffffff], 14); this.w.sparkle(p, s * 0.9, [0xffffff], 5, false);
    for (let i = 0; i < 11; i++) { const m = new THREE.Mesh(this.shredGeo, new THREE.MeshStandardMaterial({ color: c, roughness: 0.25, side: THREE.DoubleSide })), v = new THREE.Vector3().randomDirection(); m.position.copy(p).addScaledVector(v, s * 0.35); m.scale.setScalar(s * (0.35 + Math.random() * 0.5)); m.rotation.set(Math.random() * 6, Math.random() * 6, 0); this.w.scene.add(m); this.shreds.push({ m, v: v.multiplyScalar(s * (3 + Math.random() * 3)).add(new THREE.Vector3(0, s * 1.5, s)), r: new THREE.Vector3(Math.random() * 16 - 8, Math.random() * 16 - 8, 0), t: 0.75 + Math.random() * 0.3 }); }
  }
  /** Far-off balloons that have already got away. */
  private drift(): void { const cs = ['red', 'yellow', 'blue', 'green', 'purple', 'orange'].filter((c) => c in COLOR_HEX) as Spec['color'][], all = Array.from({ length: 9 }, (_, i) => { const g = this.balloon({ color: cs[i % cs.length], shape: null }); g.position.set((i * 37 % 90) - 45, 6 + i * 6, -62 - (i % 4) * 9); g.scale.setScalar(4); this.w.add(g); return g; }); const menu = document.getElementById('menu')!; this.w.tick.push((dt) => all.forEach((g, i) => { g.visible = !menu.hidden; g.position.y += dt * 1.1; g.rotation.z = Math.sin(this.w.t * 0.7 + i) * 0.1; if (g.position.y > 62) g.position.y = 2; })); }
  /** A hot-air balloon with two friends aboard. */
  private ride(): void {
    const m = new Maker(), C = [0xf2483e, 0xffc93a, 0x3f9bf0, 0x58c45a], G = 12; for (let i = 0; i < G; i++) { const pts: THREE.Vector2[] = []; for (let j = 0; j <= 24; j++) { const t = j / 24 * 2.72, r = Math.sin(t) * 1.6; pts.push(new THREE.Vector2(Math.max(0.001, r), Math.cos(t) * 1.75 + 3.9)); } m.add(new THREE.LatheGeometry(pts.reverse(), 5, i / G * 6.2832, 6.2832 / G), k(C[i % 4], 0.35)); }
    const W = k(0xb07a40, 0.85); for (let r = 0; r < 6; r++) m.add(new THREE.TorusGeometry(0.62 + (r === 5 ? 0.05 : 0), r === 5 ? 0.09 : 0.075, 8, 28), k(r % 2 ? 0xb98248 : 0xa06c36, 0.85), 0, r * 0.12, 0, Math.PI / 2); m.cyl(0, -0.06, 0, 0.5, 0.62, 0.62, W, 24); for (let i = 0; i < 4; i++) { const a = i / 4 * 6.283 + 0.78; m.rod([Math.sin(a) * 0.62, 0.6, Math.cos(a) * 0.62], [Math.sin(a) * 0.68, 2.35, Math.cos(a) * 0.68], 0.018, k(0x7a5a3a, 0.9)); }
    const g = new THREE.Group(); g.add(toy(m, this.w.skin)); const a = new Critter('bear', this.w.skin), b = new Critter('rabbit', this.w.skin); a.root.scale.setScalar(0.48); b.root.scale.setScalar(0.44); a.root.position.set(-0.27, 0.25, 0.1); b.root.position.set(0.3, 0.25, 0.12); g.add(a.root, b.root); g.scale.setScalar(3.5); g.traverse((o) => (o.castShadow = false)); this.w.add(g);
    this.w.tick.push((dt) => { const t = this.w.t; g.position.set(Math.sin(t * 0.05 - 1.1) * 19, 13 + Math.sin(t * 0.5) * 0.6, -54); g.rotation.set(0, Math.sin(t * 0.2) * 0.25, Math.sin(t * 0.6) * 0.03); a.cheer = Math.sin(t * 0.7) > 0.6 ? 1 : 0; b.cheer = Math.sin(t * 0.7 + 2) > 0.5 ? 1 : 0; a.step(dt); b.step(dt); });
  }
}
const w = World.make({ fov: 34 });
if (w) { new Sky(w); w.go(); }
