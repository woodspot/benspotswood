// Indoor things several games share: shiny tiles, a window with a cloud, bubbles and water.
import * as THREE from 'three';
import { patch } from '../gfx/stage';
import { Maker } from '../gfx/maker';
import { k, toy } from './fur';
import { cloud } from './land';
import { rbox } from './things';
import { drop, type World } from './world';

/** Glazed tiles, on the wall (xy) or the floor (xz), in two linear colors. */
export const tiles = (w: World, size: number, a: string, b: string, axis: 'xy' | 'xz', key: string) => patch(new THREE.MeshStandardMaterial({ roughness: 0.15, envMapIntensity: 1.0 }), w.stage.shared, { key: 'tile' + key, bump: true, color: `vec2 q = vW.${axis} / ${size.toFixed(2)}, f = abs(fract(q) - 0.5), id = floor(q); float r = fract(sin(dot(id, vec2(12.9, 78.2))) * 43758.5), e = max(f.x, f.y), gl = smoothstep(0.455, 0.475, e), lit = smoothstep(0.4, 0.46, e) * (1.0 - gl); diffuseColor.rgb = mix(mix(${a}, ${b}, r), vec3(0.75, 0.86, 0.88), gl); gRough = mix(0.12, 0.9, gl); vec2 s = sign(fract(q) - 0.5) * lit * step(vec2(e - 0.001), f) * 0.35; gBump = ${axis === 'xy' ? 'vec3(-s.x, -s.y, 0.0)' : 'vec3(-s.x, 0.0, -s.y)'};` });
export function walls(w: World, wall: [string, string], floor: [string, string], key: string): THREE.Group {
  const g = new THREE.Group(), a = new THREE.Mesh(new THREE.PlaneGeometry(120, 60), tiles(w, 2.1, wall[0], wall[1], 'xy', key + 'wall')), b = new THREE.Mesh(new THREE.PlaneGeometry(120, 60).rotateX(-Math.PI / 2), tiles(w, 2.6, floor[0], floor[1], 'xz', key + 'floor')); a.position.set(0, 25, -34); b.position.set(0, 0, -10); a.receiveShadow = b.receiveShadow = true; const m = new Maker(); m.box(0, 0, -33.6, 120, 1.0, 0.5, k(0xffffff, 0.3)); g.add(a, b, toy(m, w.skin)); return g;
}
export function windowed(w: World): THREE.Group {
  const g = new THREE.Group(), win = new Maker(), WH = k(0xffffff, 0.3); win.add(new THREE.PlaneGeometry(9.4, 7.4), k(0x6cc4f8, 0.8, { glow: 0.75, a: 0 }), 0, 0, 0); for (const [x, y, a, b] of [[0, 3.8, 10.4, 0.6], [0, -3.8, 10.4, 0.6], [4.9, 0, 0.6, 8.2], [-4.9, 0, 0.6, 8.2], [0, 0, 0.35, 7.4], [0, 0, 9.4, 0.35]]) rbox(win, x, y, 0.2, a, b, 0.5, 0.12, WH); rbox(win, 0, -4.3, 0.7, 11.4, 0.4, 1.6, 0.15, WH); g.add(toy(win, w.skin, false));
  const cm = new Maker(); cloud(cm, 4); const c = toy(cm, w.skin, false); c.scale.set(1.6, 1.6, 0.1); c.position.set(1.6, 0.9, 0.05); g.add(c); return g;
}
export const BUB = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0, transparent: true, opacity: 0.32, iridescence: 1, iridescenceIOR: 1.35, iridescenceThicknessRange: [150, 700], clearcoat: 1, envMapIntensity: 2.6, depthWrite: false }), bubble = new THREE.SphereGeometry(0.5, 24, 18);
export const DROP = new THREE.MeshPhysicalMaterial({ color: 0x9fe0ff, roughness: 0.02, transparent: true, opacity: 0.72, clearcoat: 1, envMapIntensity: 2.4 }), dropG = new THREE.SphereGeometry(0.75, 18, 14);
{ const p = dropG.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y > 0) { const t = 1 - y * 0.55; p.setX(i, p.getX(i) * t); p.setZ(i, p.getZ(i) * t); p.setY(i, y * 1.35); } } dropG.computeVertexNormals(); }
/** The little bubbles and water drops the games make on the page, as real ones. */
export function wetBits(w: World, dist: number, long: boolean): void {
  w.follow<THREE.Mesh>('.bub', () => 'b', () => w.add(new THREE.Mesh(bubble, BUB)), (o, _el, r) => { const q = w.front(r.left + r.width / 2, r.top + r.height / 2, dist); o.position.copy(q.p); o.scale.setScalar(r.width * 1.15 * q.s); }, drop);
  w.follow<THREE.Mesh>('.water', () => 'w', () => w.add(new THREE.Mesh(dropG, DROP)), (o, _el, r) => { const q = w.front(r.left + r.width / 2, r.top + r.height / 2, dist); o.position.copy(q.p); o.scale.set(5.5 * q.s, (long ? 13 : 6) * q.s, 5.5 * q.s); }, drop);
}
/** Put a thing at a place on the screen, facing the camera, `size` pixels for one unit. */
export function hold(w: World, o: THREE.Object3D, x: number, y: number, size: number, d: number): void { const q = w.front(x, y, d); o.position.copy(q.p); o.scale.setScalar(size * q.s); o.quaternion.copy(w.cam.quaternion); }
