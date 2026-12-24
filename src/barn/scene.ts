// Barnyard in 3D: a farm where the animals really hide inside, behind and under things.
import * as THREE from 'three';
import { patch } from '../gfx/stage';
import { Critter } from '../kids3d/animals';
import * as farm from '../kids3d/farm';
import { friends } from '../kids3d/friends';
import { Land } from '../kids3d/land';
import { World, drop, ease } from '../kids3d/world';
import type { Spot } from './game';

const w = World.make({ fov: 34 });
if (w) {
  w.view(6, 0.3); const land = new Land(w, { tufts: 6000, noBits: (x, z) => z > -38 && Math.abs(x) < 2 - z * 0.62 }), spots: [number, number, number][] = []; const pool = farm.water(w.stage.shared, patch);
  const MAKE: Record<Spot, () => farm.Prop> = { barn: () => farm.barn(w.skin), hay: () => farm.hay(w.skin), tree: () => farm.oak(w.skin), pond: () => farm.pond(w.skin, pool), coop: () => farm.coop(w.skin), tractor: () => farm.tractor(w.skin), flowers: () => farm.patchOfFlowers(w.skin), fence: () => farm.fence(w.skin) };
  // Peek: a thing to hide in at each place, and whoever is hiding there.
  interface Hide { g: THREE.Group; p: farm.Prop; spot: Spot; who: Critter | null; t: number; open: boolean; rustle: number }
  w.follow<Hide>('.spot', (el) => el.dataset.spot!, (el) => { const spot = el.dataset.spot as Spot, p = MAKE[spot](), g = new THREE.Group(); g.add(p.root); w.add(g); return { g, p, spot, who: null, t: 0, open: false, rustle: 2 + Math.random() * 8 }; }, (h, el, _r, dt) => {
    // Use the place's own box (not its squash while pressed).
    const par = w.rect(el.parentElement!), s = el.offsetWidth, q = w.ground(par.left + el.offsetLeft - el.parentElement!.offsetLeft + s / 2, par.top + el.offsetTop - el.parentElement!.offsetTop + s * 0.88), size = s * 0.94 * q.s, now = el.classList.contains('open');
    spots.push([q.p.x, q.p.z, size * 0.62]); h.g.position.copy(q.p); h.g.scale.setScalar(size); h.g.rotation.y = -Math.atan2(q.p.x, -q.p.z) * 0.75;
    if (now && !h.open) { if (h.who) drop(h.who.root); h.who = new Critter(el.dataset.animal!, w.skin); h.g.add(h.who.root); w.add(h.g); h.who.cheer = 1; h.who.speak(1.9); setTimeout(() => { if (h.who) { h.who.hop(1); h.who.cheer = 0; } }, 1300); const at = new THREE.Vector3(0, h.spot === 'pond' ? 0.05 : 0.5, 0.1).applyMatrix4(h.g.matrixWorld); w.sparkle(at, size * 0.22, h.spot === 'pond' ? [0xffffff, 0x9fe0ff] : h.spot === 'hay' ? [0xffdf7a, 0xf0c04a] : h.spot === 'tree' ? [0x7fd04a, 0x4fa83a] : [0xffffff, 0xffe27a], 22, h.spot !== 'tree' && h.spot !== 'hay'); }
    h.open = now; h.t += ((now ? 1 : 0) - h.t) * ease(now ? 7 : 6, dt); let jig = 0; h.rustle -= dt; if (h.rustle < 0.7 && !now) jig = Math.sin(h.rustle * 26) * 0.12 * Math.max(0, h.rustle); if (h.rustle < 0) h.rustle = 5 + Math.random() * 12; h.p.open(h.t, w.t); h.p.root.rotation.z = jig;
    if (h.who) { const u = h.t, over = u + Math.sin(u * Math.PI) * 0.18, a = h.p.from, b = h.p.to, r = h.who.root; r.position.set(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * over, a[2] + (b[2] - a[2]) * u); r.scale.setScalar(Math.max(0.01, (0.35 + 0.65 * u) * h.p.size / 2.15)); r.rotation.y = 0; h.who.step(dt); if (!now && h.t < 0.02) { drop(r); h.who = null; } }
  }, (h) => drop(h.g));
  // Who says?: the animals wait in the meadow.
  interface Ask { c: Critter; done: boolean; wig: boolean }
  w.follow<Ask>('.critter', (el) => el.dataset.animal!, (el) => { const c = new Critter(el.dataset.animal!, w.skin); w.add(c.root); return { c, done: false, wig: false }; }, (a, el, r, dt) => {
    const s = el.offsetWidth, k = Math.min(1.1, r.width / s), found = el.classList.contains('found'), wig = el.classList.contains('wiggle'), q = w.ground(r.left + r.width / 2, r.top + r.height / 2 + s * 0.46), c = a.c; spots.push([q.p.x, q.p.z + 0.3, s * q.s * 0.45]); c.root.position.copy(q.p); c.root.scale.setScalar(Math.max(0.01, s * 1.02 * k * q.s / 2.15)); c.root.rotation.y = -Math.atan2(q.p.x, -q.p.z) * 0.8;
    if (found && !a.done) { c.speak(2.2); c.cheer = 1; c.hop(2); const p = q.p.clone(); p.y += s * q.s * 0.5; w.sparkle(p, s * q.s * 0.3, [0xffe27a, 0xffffff, 0xff9ac8], 26); setTimeout(() => (c.happy = true), 1900); } a.done = found; if (wig && !a.wig) { c.shake(); c.speak(1.6); setTimeout(() => el.classList.remove('wiggle'), 500); } a.wig = wig; c.step(dt);
  }, (a) => drop(a.c.root));
  const pals = friends(w, ['cow', 'pig', 'sheep', 'duck'], (wide) => wide ? [[0.1, 0.84, 0.3], [0.9, 0.86, 0.28], [0.2, 0.52, 0.14], [0.82, 0.54, 0.11]] : [[0.18, 0.95, 0.32], [0.82, 0.96, 0.3], [0.15, 0.4, 0.15], [0.85, 0.4, 0.12]]);
  const menu = document.getElementById('menu')!; w.tick.push(() => { for (const c of pals) c.root.visible = !menu.hidden; land.mow(spots); spots.length = 0; }); w.go();
}
