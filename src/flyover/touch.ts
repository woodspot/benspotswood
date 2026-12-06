// On-screen controls for phones and tablets: a thumb stick on the left (it appears where the thumb
// lands), a throttle slider on the right, and buttons for flaps, brakes and rudder. They show up
// the first time the screen is touched, or straight away on a touch-first device.
import { Pilot, touch } from './input';
import { clamp } from './math';

const STICK_R = 62;

export interface TouchActions { flapsUp: () => void; flapsDown: () => void; unlock: () => void }

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement, html = '') {
  const e = document.createElement(tag);
  e.className = cls;
  if (html) e.innerHTML = html;
  parent.append(e);
  return e;
}

/** Keeps a finger's moves coming to this element even when it slides off (harmless if the browser refuses). */
const capture = (e: HTMLElement, id: number) => { try { e.setPointerCapture(id); } catch { /* not a live pointer */ } };

let thrFill: HTMLElement, thrLabel: HTMLElement, thrKnob: HTMLElement;
let shown = false;

export function showTouch() {
  if (shown) return;
  shown = true;
  document.body.classList.add('touch');
}

export function initTouch(hud: HTMLElement, a: TouchActions) {
  const root = el('div', 'tc', hud);

  // Stick: a zone covering the lower left; the base jumps to where the thumb lands.
  const zone = el('div', 'tc-zone', root);
  const base = el('div', 'tc-base', zone);
  const knob = el('div', 'tc-knob', base);
  let stickId: number | null = null, cx = 0, cy = 0;
  const moveKnob = (dx: number, dy: number) => {
    const d = Math.hypot(dx, dy), k = d > STICK_R ? STICK_R / d : 1;
    knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    touch.x = clamp((dx * k) / STICK_R, -1, 1);
    touch.y = clamp((dy * k) / STICK_R, -1, 1);
  };
  zone.addEventListener('pointerdown', (e) => {
    if (stickId !== null) return;
    a.unlock();
    stickId = e.pointerId;
    capture(zone, e.pointerId);
    const r = zone.getBoundingClientRect();
    cx = e.clientX; cy = e.clientY;
    base.style.left = `${e.clientX - r.left}px`;
    base.style.top = `${e.clientY - r.top}px`;
    base.classList.add('live');
    touch.on = true;
    moveKnob(0, 0);
  });
  zone.addEventListener('pointermove', (e) => { if (e.pointerId === stickId) moveKnob(e.clientX - cx, e.clientY - cy); });
  const release = (e: PointerEvent) => {
    if (e.pointerId !== stickId) return;
    stickId = null;
    touch.on = false; touch.x = 0; touch.y = 0;
    knob.style.transform = '';
    base.classList.remove('live');
    base.style.left = ''; base.style.top = '';
  };
  zone.addEventListener('pointerup', release);
  zone.addEventListener('pointercancel', release);

  // Throttle: drag anywhere on the track; it stays where you leave it.
  const thr = el('div', 'tc-thr', root);
  const track = el('div', 'tc-track', thr);
  thrFill = el('div', 'tc-fill', track);
  thrKnob = el('div', 'tc-tknob', track);
  thrLabel = el('div', 'tc-tlabel', thr);
  const setThr = (e: PointerEvent) => {
    const r = track.getBoundingClientRect();
    touch.throttle = clamp(1 - (e.clientY - r.top) / r.height, 0, 1);
  };
  let thrId: number | null = null;
  thr.addEventListener('pointerdown', (e) => { a.unlock(); thrId = e.pointerId; capture(thr, e.pointerId); setThr(e); });
  thr.addEventListener('pointermove', (e) => { if (e.pointerId === thrId) setThr(e); });
  thr.addEventListener('pointerup', () => { thrId = null; });
  thr.addEventListener('pointercancel', () => { thrId = null; });

  // Buttons: flaps (tap), brakes and rudder (hold).
  const pad = el('div', 'tc-pad', root);
  const btn = (cls: string, html: string, press: () => void, release?: () => void) => {
    const b = el('button', `tc-btn ${cls}`, pad, html);
    b.addEventListener('pointerdown', (e) => { a.unlock(); capture(b, e.pointerId); b.classList.add('down'); press(); e.preventDefault(); });
    const up = () => { b.classList.remove('down'); release?.(); };
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  };
  btn('fu', 'FLAPS<br>▲', a.flapsUp);
  btn('fd', 'FLAPS<br>▼', a.flapsDown);
  btn('rl', '◀<br>RUDDER', () => { touch.rudder = -1; }, () => { touch.rudder = 0; });
  btn('br', 'BRAKE', () => { touch.brake = true; }, () => { touch.brake = false; });
  btn('rr', 'RUDDER<br>▶', () => { touch.rudder = 1; }, () => { touch.rudder = 0; });

  if (matchMedia('(pointer: coarse)').matches) showTouch();
  addEventListener('touchstart', showTouch, { once: true, passive: true });
}

/** Keeps the throttle slider in step with the throttle (which keys or a gamepad may also move). */
export function updateTouch(p: Pilot) {
  if (!shown) return;
  const t = p.ctl.throttle;
  thrFill.style.height = `${t * 100}%`;
  thrKnob.style.bottom = `calc(${t * 100}% - 14px)`;
  thrLabel.textContent = `${Math.round(t * 100)}%`;
}
