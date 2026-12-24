// Match It in 3D: thick, shiny cards that really turn over, in the meadow with friends.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { friends } from '../kids3d/friends';
import { Land } from '../kids3d/land';
import { drawn, painted } from '../kids3d/pictures';
import { World, drop, ease } from '../kids3d/world';

const w = World.make({ fov: 32 });
if (w) {
  w.view(6, 0.42); new Land(w, { noBits: (x, z) => z > -30 && Math.abs(x) < 10 });
  const body = new RoundedBoxGeometry(1, 4 / 3, 0.09, 5, 0.044), edge = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.25, clearcoat: 0.7 }), won = new THREE.MeshPhysicalMaterial({ color: 0x4fd070, roughness: 0.2, clearcoat: 0.8, emissive: 0x1f8a3a, emissiveIntensity: 0.5 }), goal = new THREE.MeshPhysicalMaterial({ color: 0xffcf3a, roughness: 0.2, clearcoat: 0.8, emissive: 0xc07a00, emissiveIntensity: 0.3 });
  const rounded = (x: number, y: number, r: number) => { const s = new THREE.Shape(); s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y); s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y); const g = new THREE.ShapeGeometry(s, 10), p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / (2 * y) + 0.5, p.getY(i) / (2 * y) + 0.5); return g; };
  const plate = rounded(0.45, 0.617, 0.1), white = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.35, clearcoat: 0.5 }), pic = new THREE.PlaneGeometry(0.76, 0.76);
  const back = new THREE.MeshPhysicalMaterial({ roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.1, map: painted(w, 512, (g, s) => { const l = g.createLinearGradient(0, 0, 0, s); l.addColorStop(0, '#ffd24a'); l.addColorStop(1, '#f59a1e'); g.fillStyle = l; g.fillRect(0, 0, s, s); g.fillStyle = 'rgba(255,255,255,.28)'; for (let y = 0; y < 11; y++) for (let x = 0; x < 11; x++) { g.beginPath(); g.arc((x + (y % 2) / 2) * s / 10, y * s / 10, s * 0.014, 0, 7); g.fill(); } g.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2, r = s * (i % 2 ? 0.1 : 0.2); g.lineTo(s / 2 + Math.sin(a) * r, s / 2 - Math.cos(a) * r); } g.closePath(); g.lineJoin = 'round'; g.lineWidth = s * 0.05; g.strokeStyle = g.fillStyle = '#fff6d8'; g.stroke(); g.fill(); g.lineWidth = s * 0.014; g.strokeStyle = '#ef8a1a'; g.stroke(); }) });
  interface Card { g: THREE.Group; box: THREE.Mesh; turn: number; v: number; face: THREE.MeshStandardMaterial; t: number; was: boolean; wig: number } const cards = new Map<Element, Card>();
  w.follow<Card>('.card', (el) => `${el.dataset.i}${el.dataset.e}`, (el) => {
    const g = new THREE.Group(), box = new THREE.Mesh(body, edge), f = new THREE.Mesh(plate, white), b = new THREE.Mesh(plate, back), face = new THREE.MeshStandardMaterial({ map: drawn(w, el.dataset.e!), transparent: true, roughness: 0.5 }), p = new THREE.Mesh(pic, face); box.castShadow = box.receiveShadow = true; f.position.z = 0.047; p.position.z = 0.054; b.position.z = -0.047; b.rotation.y = Math.PI; f.receiveShadow = p.receiveShadow = true; g.add(box, f, p, b); w.add(g); const c = { g, box, turn: el.classList.contains('up') ? 0 : Math.PI, v: 0, face, t: Math.random() * 6, was: false, wig: 0 }; cards.set(el, c); return c;
  }, (c, el, r, dt) => {
    c.t += dt; const to = el.classList.contains('up') ? 0 : Math.PI, n = Math.max(1, Math.ceil(dt / 0.016)); for (let i = 0; i < n; i++) { const h = dt / n; c.v += ((to - c.turn) * 150 - c.v * 17) * h; c.turn += c.v * h; } const lift = Math.sin(Math.min(Math.PI, Math.max(0, c.turn))), W = el.offsetWidth, z = Math.min(1.2, r.height / (el.offsetHeight || 1)), found = el.classList.contains('found'); if (found && !c.was) w.sparkle(c.g.position, c.g.scale.x * 0.3, [0xffe27a, 0xffffff, 0x9ff0b0], 20); c.was = found; c.box.material = found ? won : el.closest('.target-card') ? goal : edge; c.wig = Math.max(0, c.wig - dt);
    const q = w.front(r.left + r.width / 2, r.top + r.height / 2, 14 - lift * 0.7); c.g.position.copy(q.p); c.g.scale.setScalar(W * z * q.s); c.g.quaternion.copy(w.cam.quaternion); c.g.rotateX(0.06 + Math.sin(c.t * 1.1) * 0.02); c.g.rotateY(Math.sin(c.t * 0.8) * 0.05 + c.turn); c.g.rotateZ(Math.sin(c.wig * 26) * c.wig * 0.35);
  }, (c, el) => { cards.delete(el); c.face.dispose(); drop(c.g); });
  document.addEventListener('animationstart', (e) => { const c = cards.get(e.target as Element); if (c && e.animationName === 'wiggle') c.wig = 0.5; });
  void ease; const pals = friends(w, ['cat', 'cat', 'dog', 'dog'], (wide) => wide ? [[0.1, 0.92, 0.28], [0.24, 0.98, 0.24], [0.9, 0.92, 0.28], [0.76, 0.98, 0.24]] : [[0.16, 0.97, 0.27], [0.84, 0.97, 0.27], [0.5, 0.97, 0.0001], [0.5, 0.97, 0.0001]]), menu = document.getElementById('menu')!;
  w.tick.push(() => { for (const c of pals) c.root.visible = !menu.hidden && c.root.scale.x > 0.05; });
  w.go();
}
