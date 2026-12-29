// How a car holds the road: four tires that only have so much grip between them, and weight that moves about.
import { clamp } from './data';

/** Speeds along the car and to its right, how fast it turns to the right, and how hard it is being pushed about. */
export interface Roll { f: number; l: number; w: number; ax: number; ay: number; /** How fast the back tires slide sideways, and whether any are spinning or locked. */ slip: number }
export interface Feel { base: number; push: number; top: number; /** All the grip there is, in meters a second, every second. */ grip: number; /** Heavier vehicles turn in later. */ lazy: number }
/** The angle at which a tire holds best. Past it, it lets go bit by bit. */
const PEAK = 0.13, hold = (a: number): number => { const s = a / PEAK, m = Math.abs(s); return m < 1 ? s * (1.5 - 0.5 * s * s) : Math.sign(s) * Math.max(0.74, 1 - (m - 1) * 0.06); };
/** One small step. steer is the angle of the front wheels, to the right; gas is from -1 to 1. */
export function roll(o: Roll, dt: number, steer: number, gas: number, hand: boolean, F: Feel): void {
  const v = Math.abs(o.f), a = F.base / 2, G = F.grip, fast = clamp((o.f - 3) / 4, 0, 1);
  // Along the road. Tires that are already busy turning have less left for speeding up and slowing down.
  const drive = gas > 0 ? (o.f < -0.5 ? 12 : F.push * (1 - Math.max(0, o.f) / F.top)) * gas : 0, brake = gas < 0 ? (o.f > 0.6 ? Math.min(15, G * 1.02) : o.f > -9 ? 5 : 0) * -gas : 0, side = Math.min(1, Math.abs(o.ay) / G); let long = drive * (1 - 0.35 * side) - brake * (1 - 0.3 * side); if (!gas) long -= Math.sign(o.f) * Math.min(v / dt, 1.7); if (hand) long -= Math.sign(o.f) * Math.min(v / dt, 5.5); o.f += long * dt; if (gas < 0 && o.f < 0.6 && o.f - long * dt > 0.6) o.f = 0.5;
  o.ax += (long - o.ax) * Math.min(1, dt * 7);
  // Across it. Braking puts the weight on the front wheels, and the throttle on the back ones.
  const shift = clamp(-o.ax * 0.016, -0.14, 0.17), front = 0.5 + shift, u = Math.max(3, v), back = Math.atan2(o.l - o.w * a, u), nose = Math.atan2(o.l + o.w * a, u), want = steer - nose, bite = clamp(want, -PEAK * 1.35, PEAK * 1.35);
  /* The back wheels do the pushing, so the throttle costs them grip: most of all in the wet. */ const busy = clamp((drive * 0.8) / G, 0, 0.93), lock = hand ? 0.34 : Math.sqrt(1 - busy * busy) * (gas < -0.8 ? 0.93 : 1), Ff = hold(bite) * G * front * 2 * (gas < -0.8 ? 0.86 : 1), Fr = hold(-back) * G * (1 - front) * 2 * lock, ay = (Ff + Fr) / 2, turn = (Ff - Fr) / 2 * a / (a * a * F.lazy);
  /* Walking pace: the wheels simply roll where they point. */ const slow = o.f / F.base * Math.tan(steer), w = o.w + turn * dt, l = o.l + ay * dt; o.w = slow + (w - slow) * fast; o.l = l * fast + o.l * Math.exp(-dt * 12) * (1 - fast);
  /* Sideways, it would spin like a top. A little help keeps it a slide, which a good driver can catch. */ const out = Math.abs(back); o.w *= Math.exp(-dt * (0.6 + (out > 0.55 && !hand ? 3.2 : 0))); if (out > 0.4) o.f -= Math.sign(o.f) * Math.min(v, (out - 0.4) * 7 * dt);
  o.ay += ((o.f * o.w * 0.5 + ay * 0.5) - o.ay) * Math.min(1, dt * 8); const loose = Math.max(0, Math.abs(o.l - o.w * a) - PEAK * 0.85 * v), stop = gas < -0.92 && o.f > 9 ? 2.5 : 0, spin = gas > 0.9 && drive > G * 0.72 && o.f < 9 && o.f > 0.5 ? 2.4 + (drive / G - 0.72) * 3 : 0; o.slip = Math.max(loose, stop, spin, hand && v > 5 ? 2.8 : 0);
}
