// Moving and zooming the map: two fingers or the mouse wheel, and one finger once it is zoomed in.
import type { View } from './render';

/** How far a finger can wobble and still count as a tap. */
const SLOP = 9;

/**
 * Listens before the game does, and keeps a touch from it once that touch is moving the map.
 * `busy`: one finger is already dragging something (a tower, a spell). `drop`: let go of whatever was being done.
 */
export function moveMap(pad: HTMLElement, view: View, busy: () => boolean, drop: () => void, moved: () => void): void {
  const hands = new Map<number, { x: number; y: number }>();
  let moving = false;
  let start = { x: 0, y: 0 };
  const middle = () => {
    const [a, b = a] = [...hands.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, gap: Math.hypot(a.x - b.x, a.y - b.y) };
  };
  const take = () => {
    if (!moving) drop();
    moving = true;
  };

  pad.addEventListener('pointerdown', (e) => {
    if (e.isPrimary) {
      hands.clear();
      moving = false;
      start = { x: e.clientX, y: e.clientY };
    }
    if (e.button !== 0) return;
    hands.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (hands.size < 2) return;
    pad.setPointerCapture(e.pointerId);
    take();
    e.stopImmediatePropagation();
  });
  pad.addEventListener('pointermove', (e) => {
    const hand = hands.get(e.pointerId);
    if (!hand) return;
    if (!moving && view.zoomed && !busy() && Math.hypot(e.clientX - start.x, e.clientY - start.y) > SLOP) take();
    const was = middle();
    hand.x = e.clientX;
    hand.y = e.clientY;
    if (!moving) return;
    const now = middle();
    view.grip(was.x, was.y, now.x, now.y, was.gap > 10 && now.gap > 10 ? now.gap / was.gap : 1);
    moved();
    e.stopImmediatePropagation();
  });
  for (const ev of ['pointerup', 'pointercancel'] as const) pad.addEventListener(ev, (e) => {
    hands.delete(e.pointerId);
    if (ev === 'pointercancel') drop();
    if (moving) e.stopImmediatePropagation();
    if (!hands.size) moving = false;
  });
  pad.addEventListener('wheel', (e) => {
    e.preventDefault();
    const lines = e.deltaMode === 1 ? 33 : 1;
    view.grip(e.clientX, e.clientY, e.clientX, e.clientY, Math.exp(-Math.max(-240, Math.min(240, e.deltaY * lines)) * 0.0016));
    moved();
  }, { passive: false });
}
