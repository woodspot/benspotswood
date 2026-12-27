// How a dog moves: which leg goes when, where each paw is set down, and what the back, neck, ears and tail do.
// It is worked out from the ground up. A paw on the ground stays where it is while the body passes over it.
type V3 = [number, number, number]; type Quat = [number, number, number, number];
/** A dog's bones, each from where it starts to where it ends, standing still. x is the dog's left and z its nose. */
export interface Frame { seg: [V3, V3][]; par: number[]; names: string[]; size: number }
/** What the dog is up to. Angles in radians. `turn` is how fast it is turning, `nod` 0 is head up and 1 is nose to the ground. */
export interface Doing { v: number; turn: number; nod: number; sit: number; wag: number; pant: number; look: number; lookUp: number; wind: number }
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v)), ramp = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], len = (a: V3): number => Math.hypot(a[0], a[1], a[2]), mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s], dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a: V3): V3 => mul(a, 1 / (len(a) || 1)), cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const join = (a: Quat, b: Quat): Quat => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const spin = (q: Quat, v: V3): V3 => { const u: V3 = [q[0], q[1], q[2]], t = mul(cross(u, v), 2); return add(add(v, mul(t, q[3])), cross(u, t)); };
/** Turned down by `p`, to the left by `y`, and tipped over by `r`. */
const turned = (p: number, y = 0, r = 0): Quat => join(join([0, Math.sin(y / 2), 0, Math.cos(y / 2)], [Math.sin(p / 2), 0, 0, Math.cos(p / 2)]), [0, 0, Math.sin(r / 2), Math.cos(r / 2)]);
const fromTo = (a: V3, b: V3): Quat => { const c = cross(a, b), w = 1 + dot(a, b), l = Math.hypot(c[0], c[1], c[2], w) || 1; return [c[0] / l, c[1] / l, c[2] / l, w / l]; };
const LEGS = [['L', false], ['R', false], ['L', true], ['R', true]] as const;
interface Leg { front: boolean; b: number[]; top: V3; mid: V3; low: V3; foot: V3; a: number; c: number; pole: V3; d: V3[] }

export class Hound {
  /** For every bone, a 3x4 table that moves the resting dog into this pose. */
  readonly out: Float32Array; phase = 0; t = 0; private go = 0; private heat = 0; private bend = 0; private flap = 0; private flapV = 0; private bob = 0; private wagAt = 0; private speed = 0; private n: Record<string, number> = {}; private legs: Leg[]; private sat = 0; readonly P: V3[]; private Q: Quat[]; private f: Frame; private h: number; private reach: number;
  /** Where each paw is now, and whether it is on the ground. */
  readonly paws = LEGS.map(() => ({ x: 0, y: 0, z: 0, down: true }));
  constructor(f: Frame) {
    this.f = f;
    f.names.forEach((n, k) => { this.n[n] = k; }); this.out = new Float32Array(f.names.length * 12); this.P = f.seg.map((s) => [...s[0]] as V3); this.Q = f.seg.map(() => [0, 0, 0, 1] as Quat);
    this.legs = LEGS.map(([s, back]) => { const b = (back ? ['thigh', 'shank', 'meta', 'toe'] : ['arm', 'fore', 'paw']).map((n) => this.n[n + s]), S = b.map((k) => f.seg[k]), top = S[0][0], mid = S[1][0], low = S[2][0], foot = back ? S[3][0] : S[2][1], line = unit(sub(low, top)), m = sub(mid, top); return { front: !back, b, top, mid, low, foot, a: len(m), c: len(sub(low, mid)), pole: unit(sub(m, mul(line, dot(m, line)))), d: S.map((q) => unit(sub(q[1], q[0]))) }; });
    this.h = f.seg[this.n.armL][0][1]; this.reach = Math.min(...this.legs.map((l) => l.a + l.c));
    // How far the back tips for the rump to reach the ground when sitting.
    const hip = this.legs[2].top[1], rump = this.h * 0.3, d = this.legs[0].top[2] - this.legs[2].top[2]; this.sat = Math.asin(clamp((hip - rump) / d, 0, 0.95));
  }
  /** Stride length at this speed, and how much of it each paw spends on the ground. */
  stride(v: number): { long: number; duty: number } { const g = this.h / 0.8, F = v * v / (9.8 * this.h * 1.2), long = 2.35 * this.h * 1.2 * Math.pow(Math.max(0.05, F), 0.29); void g; return { long, duty: Math.min(mix(0.66, 0.44, ramp(0.35, 1.1, F)), this.reach * 1.0 / long) }; }
  /** Move on by `dt` seconds. */
  step(dt: number, o: Doing): void {
    const f = this.f, n = this.n, P = this.P, Q = this.Q, H = this.h; this.t += dt; const T = this.t, soft = (k: number): number => 1 - Math.exp(-dt * k);
    this.speed += (o.v - this.speed) * soft(14); const v = o.v, F = v * v / (9.8 * H * 1.2), { long, duty } = this.stride(v); this.go += ((v > 0.12 ? 1 : 0) - this.go) * soft(v > 0.12 ? 12 : 8); this.phase = (this.phase + v * dt / long) % 1; this.bend += (clamp(o.turn, -5, 5) * 0.09 * ramp(0.2, 1.5, v) - this.bend) * soft(8); this.heat = clamp(this.heat + dt * (v > 5 ? 0.12 : -0.03), 0, 1);
    const go = this.go, trot = ramp(0.35, 0.95, F), run = ramp(3, 6.5, F), ph = this.phase * Math.PI * 2, sit = o.sit * (1 - go), s2 = Math.sin(ph * 2), r1 = Math.sin(ph + 0.9);
    const flex = run * go * (this.legs[2].c / H < 0.45 ? 0.17 : 0.3) * Math.sin(ph + 0.4), rise = go * H * ((1 - run) * mix(0.012, 0.035, trot) * -Math.cos(ph * 2 + mix(0, 1.2, trot)) + run * 0.05 * Math.sin(ph - 0.6) - run * 0.005), breath = Math.sin(T * (o.pant > 0.3 || this.heat > 0.3 ? 11 : 2.2)) * 0.003 * (1 - go);
    const sway = go * (1 - run) * Math.sin(ph) * mix(0.05, 0.025, trot), tip = this.sat * sit, nose = clamp(o.nod, -0.3, 1.15), pitch = run * go * 0.07 * r1;
    // The back, from the hips forward, then all of it shifted so that the shoulders are where the front legs need them.
    const spine: [string, Quat][] = [['pelvis', turned(-tip * 1.12 + pitch - flex * 1.2, sway - this.bend * 0.8, -sway * 0.8)], ['lumbar', turned(-tip * 1.06 + pitch - flex * 0.1, -this.bend * 0.3, 0)], ['thorax', turned(-tip * 0.86 + pitch + flex * 0.75 + nose * 0.05 * (nose > 0 ? 1 : 0), -sway * 0.7 + this.bend * 0.3, sway * 0.6)]];
    const S = f.seg, at = (k: number): void => { const p = f.par[k]; P[k] = add(P[p], spin(Q[p], sub(S[k][0], S[p][0]))); }; P[n.pelvis] = [...S[n.pelvis][0]]; for (const [k, q] of spine) { if (k !== 'pelvis') at(n[k]); Q[n[k]] = q; }
    const sh = this.legs[0].top, now = add(P[n.thorax], spin(Q[n.thorax], sub([0, sh[1], sh[2]], S[n.thorax][0]))), want: V3 = [0, sh[1] + rise + breath - Math.max(0, nose) * H * 0.1 - sit * H * 0.03, sh[2] - sit * H * 0.12], move = sub(want, now); for (const [k] of spine) P[n[k]] = add(P[n[k]], move);
    // The neck and head hold their own angle, whatever the back does.
    const look = clamp(o.look, -1.5, 1.5) * (1 - 0.6 * go) + this.bend * 1.6, nd = Math.max(0, nose), up = Math.min(0, nose), level = run * go * 0.34 + trot * go * 0.1; at(n.neck1); Q[n.neck1] = turned(nd * 1.32 + up * 0.4 + level - sit * 0.22 + flex * 0.2, look * 0.3); at(n.neck2); Q[n.neck2] = turned(nd * 1.28 + up * 0.3 + level * 0.8 - sit * 0.16, look * 0.6); at(n.head); const tilt = Math.sin(T * 0.21) > 0.86 ? sit * 0.2 * Math.sin(T * 1.1) : 0; Q[n.head] = turned(nd * 0.92 - up * 0.2 + sit * 0.03 - o.lookUp + go * (1 - run) * 0.03 * s2 + nd * 0.05 * Math.sin(T * 7), look, tilt);
    const puff = Math.max(o.pant, this.heat * 0.9, run * go * 0.8) * (nd > 0.4 ? 0.2 : 1), open = puff * (0.17 + 0.05 * Math.sin(T * 17)); at(n.jaw); Q[n.jaw] = join(Q[n.head], turned(open)); const lift = rise * 9 / H + o.wind * (0.5 + 0.3 * Math.sin(T * 19) + 0.2 * Math.sin(T * 31)); this.flapV += ((-this.flap * 160 - this.flapV * 11) + (lift - this.bob) * 900 * 0.18) * Math.min(dt, 0.033); this.flap = clamp(this.flap + this.flapV * Math.min(dt, 0.033), -0.35, 1.1); this.bob = mix(this.bob, lift, soft(3));
    const upEar = S[n.earL][1][1] > S[n.earL][0][1]; for (const s of [1, -1]) { const k = s > 0 ? n.earL : n.earR, tw = Math.max(0, Math.sin(T * 0.9 + s * 1.7) - 0.9) * 2.2; at(k); Q[k] = join(Q[n.head], upEar ? turned(-0.12 * puff - run * go * 0.75 - o.wind * 0.45 - this.flap * 0.2 + tw * 0.3, s * tw, 0) : turned(-run * go * 0.35 - o.wind * 0.35 + nd * -0.5, 0, s * (this.flap * 0.75 + run * go * 0.25))); }
    // The tail wags from the root, each part a little later than the one before.
    this.wagAt += dt * mix(9, 15, clamp(o.wag, 0, 1)); const base = Q[n.pelvis], w = o.wag * mix(0.3, 0.42, sit), tq: Quat[] = []; for (let k = 0; k < 4; k++) { const e = [n.tail1, n.tail2, n.tail3, n.tail4][k], d = unit(sub(S[e][1], S[e][0])), flat = Math.atan2(d[1], -d[2]), hold = -run * go * (0.55 + k * 0.05) * (upEar ? 1 : 0.4) - trot * go * 0.22 - o.wag * (upEar ? 0.5 : 0.12); at(e); const free = turned(hold, Math.sin(this.wagAt - k * 0.7) * w * (0.8 + k * 0.42) + sway - this.bend * 0.7, 0); tq[k] = join(k ? tq[k - 1] : base, join([-0, 0, 0, 1], free)); if (k) { const p = tq[k - 1], own = turned(hold, Math.sin(this.wagAt - k * 0.7) * w * (0.8 + k * 0.42) + sway, 0); void p; tq[k] = join(turned(-tip * 0.2), own); } else tq[k] = join(turned(-tip * 0.35), free);
      if (sit > 0.01) { const rest = turned(clamp(-flat - (P[e][1] - H * 0.1) * 2.2, -1.6, 1.6), Math.sin(this.wagAt - k * 0.7) * w * (0.8 + k * 0.42), 0); tq[k] = blend(tq[k], rest, sit); } Q[e] = tq[k]; }
    // Each paw: planted and carried back under the body, or lifted and swung forward.
    const when = [mix(mix(0.25, 0.5, trot), 0.56, run), mix(mix(0.75, 1, trot), 0.68, run), 0, mix(0.5, 0.13, run)], path = long * duty;
    this.legs.forEach((l, k) => {
      const p = (this.phase + when[k]) % 1, on = p < duty, e = on ? p / duty : (p - duty) / (1 - duty), back = 1 - (l.front ? 0 : 0.02); let z = 0, y = 0, curl = 0; const high = H * mix(mix(0.11, 0.2, trot), l.front ? 0.22 : 0.2, run);
      if (on) { z = path * (0.5 - e); curl = l.front ? ramp(0.72, 1, e) * 0.55 : ramp(0.45, 1, e) * 0.6; } else { const m = -Math.min(1.4, (1 - duty) / duty) * path, a = e * e, b = a * e; z = (2 * b - 3 * a + 1) * -path / 2 + (b - 2 * a + e) * m + (-2 * b + 3 * a) * path / 2 + (b - a) * m; y = high * Math.pow(Math.sin(Math.PI * Math.pow(e, 0.85)), 1.3); curl = mix(l.front ? 0.55 : 0.6, 0, ramp(0.55, 1, e)) + Math.sin(Math.PI * Math.min(1, e * 1.25)) * (l.front ? mix(0.6, 0.85, trot) : 0.4); if (e < 0.04) y *= e / 0.04; }
      z *= go * back; y *= go; curl *= go; const root = l.front ? n.thorax : n.pelvis, top = add(P[root], spin(Q[root], sub(l.top, S[root][0]))), paw = this.paws[k]; let foot: V3 = [l.foot[0] * (1 - go * 0.25 * (1 - run * 0.2)) , l.foot[1] + y, l.foot[2] + z + (l.front ? -sit * H * 0.04 : 0)];
      if (l.front) { const bone = turned(curl + 0), low = sub(foot, spin(bone, sub(l.foot, l.low))); this.limb(l, top, low, bone); }
      else { // Sitting, the hind feet lie flat from heel to toe, beside the rump.
        const m0 = sub(l.low, l.foot), bone = turned(curl * 0.85), flatFoot: V3 = [l.foot[0] * 1.25, l.foot[1], top[2] + H * 0.36], lay = Math.atan2(m0[1], -m0[2]) - 0.16, sb = turned(-lay); if (sit > 0) foot = add(mul(foot, 1 - sit), mul(flatFoot, sit)); const q = sit > 0 ? blend(bone, sb, sit) : bone; this.limb(l, top, add(foot, spin(q, m0)), q); const toe = l.b[3]; P[toe] = add(P[l.b[2]], spin(Q[l.b[2]], sub(S[toe][0], S[l.b[2]][0]))); Q[toe] = on || go < 0.5 ? turned(curl * go * 0.12) : turned(curl * 0.9); }
      paw.x = foot[0]; paw.y = foot[1] - l.foot[1]; paw.z = foot[2]; paw.down = on || go < 0.5;
    });
    for (let k = 0; k < S.length; k++) { const [a, b, c, d] = Q[k], o2 = k * 12, M = this.out, J = S[k][0], p = P[k]; M[o2] = 1 - 2 * (b * b + c * c); M[o2 + 1] = 2 * (a * b - c * d); M[o2 + 2] = 2 * (a * c + b * d); M[o2 + 4] = 2 * (a * b + c * d); M[o2 + 5] = 1 - 2 * (a * a + c * c); M[o2 + 6] = 2 * (b * c - a * d); M[o2 + 8] = 2 * (a * c - b * d); M[o2 + 9] = 2 * (b * c + a * d); M[o2 + 10] = 1 - 2 * (a * a + b * b); for (let r = 0; r < 3; r++) M[o2 + r * 4 + 3] = p[r] - (M[o2 + r * 4] * J[0] + M[o2 + r * 4 + 1] * J[1] + M[o2 + r * 4 + 2] * J[2]); }
  }
  /** Bend a leg so that it reaches from the body to the paw. */
  private limb(l: Leg, top: V3, low: V3, end: Quat): void {
    const g = sub(low, top), full = l.a + l.c, d = clamp(len(g), Math.abs(l.a - l.c) * 1.02 + 0.001, full * 0.998), u = unit(g), x = (l.a * l.a - l.c * l.c + d * d) / (2 * d), y = Math.sqrt(Math.max(0, l.a * l.a - x * x)), side = unit(sub(l.pole, mul(u, dot(l.pole, u)))), mid = add(top, add(mul(u, x), mul(side, y))), hand = add(top, mul(u, d)), [b0, b1, b2] = l.b;
    this.P[b0] = top; this.Q[b0] = fromTo(l.d[0], unit(sub(mid, top))); this.P[b1] = mid; this.Q[b1] = fromTo(unit(sub(l.low, l.mid)), unit(sub(hand, mid))); this.P[b2] = hand; this.Q[b2] = end;
  }
}
function blend(a: Quat, b: Quat, t: number): Quat { const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -t : t, q = a.map((v, k) => v * (1 - t) + b[k] * s), l = Math.hypot(...q) || 1; return q.map((v) => v / l) as Quat; }
/** Bend the resting points and their directions into the pose. */
export function bend(m: Float32Array, rest: Float32Array, nor: Float32Array, J: Uint8Array, W: Uint8Array, pos: Float32Array, out: Float32Array): void {
  for (let i = 0, n = rest.length / 3; i < n; i++) { const a = i * 3, x = rest[a], y = rest[a + 1], z = rest[a + 2], p = nor[a], q = nor[a + 1], r = nor[a + 2]; let X = 0, Y = 0, Z = 0, A = 0, B = 0, C = 0; for (let k = i * 4, e = k + 4; k < e; k++) { const w = W[k]; if (!w) continue; const o = J[k] * 12; X += w * (m[o] * x + m[o + 1] * y + m[o + 2] * z + m[o + 3]); Y += w * (m[o + 4] * x + m[o + 5] * y + m[o + 6] * z + m[o + 7]); Z += w * (m[o + 8] * x + m[o + 9] * y + m[o + 10] * z + m[o + 11]); A += w * (m[o] * p + m[o + 1] * q + m[o + 2] * r); B += w * (m[o + 4] * p + m[o + 5] * q + m[o + 6] * r); C += w * (m[o + 8] * p + m[o + 9] * q + m[o + 10] * r); } pos[a] = X / 255; pos[a + 1] = Y / 255; pos[a + 2] = Z / 255; out[a] = A / 255; out[a + 1] = B / 255; out[a + 2] = C / 255; }
}
