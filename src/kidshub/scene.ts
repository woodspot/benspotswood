// The Kids' Games page: a sunny meadow with friends waving from behind the buttons.
import { friends } from '../kids3d/friends';
import { Land } from '../kids3d/land';
import { World } from '../kids3d/world';

const w = World.make({ fov: 34 });
if (w) {
  w.view(6, 0.36); new Land(w);
  friends(w, ['lion', 'rabbit', 'elephant', 'fox', 'panda', 'duck'], (wide) => wide ? [[0.1, 0.62, 0.17], [0.07, 0.9, 0.24], [0.9, 0.6, 0.18], [0.93, 0.9, 0.24], [0.2, 0.75, 0.0], [0.8, 0.75, 0.0]].map((q) => q as [number, number, number]).filter((q) => q[2]) : [[0.1, 0.55, 0.2], [0.12, 0.97, 0.26], [0.9, 0.55, 0.2], [0.88, 0.97, 0.26]]);
  w.go();
}
