// Animals sitting around behind a start screen, waving now and then.
import { Critter } from './animals';
import type { World } from './world';

/** Friends sitting in the meadow, at places given across and down the screen. */
export function friends(w: World, ids: string[], places: (wide: boolean) => [number, number, number][]): Critter[] {
  const all = ids.map((id) => { const c = new Critter(id, w.skin); w.add(c.root); return c; });
  const put = () => { const { w: W, h: H } = w.stage, at = places(W > H); all.forEach((c, i) => { const q = at[i]; c.root.visible = !!q; if (!q) return; const g = w.ground(q[0] * W, q[1] * H); c.root.position.copy(g.p); c.root.scale.setScalar(Math.min(W, H) * q[2] * g.s / 2.1); c.root.rotation.y = -Math.atan2(g.p.x, -g.p.z) * 0.9; }); };
  put(); w.onSize.push(put); let next = 1.5;
  w.tick.push((dt) => { next -= dt; if (next < 0) { next = 1.6 + Math.random() * 2; const c = all[Math.floor(Math.random() * all.length)]; if (Math.random() < 0.5) c.hop(2); else { c.cheer = 1; c.happy = Math.random() < 0.5; setTimeout(() => { c.cheer = 0; c.happy = false; }, 1300); } } for (const c of all) c.step(dt); });
  return all;
}
