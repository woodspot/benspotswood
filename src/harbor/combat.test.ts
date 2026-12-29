// Fighter missions, flown by a simple pilot with the same controls everybody has.
import { describe, expect, it } from 'vitest';
import type { FreeSet } from './air';
import { SORTIES, ZONES, onGround, type SortieId } from './combat';
import { Game, newCareer } from './game';
import { FIGHTERS, type PlaneId } from './hangar';
import { DECK, WET, along, land } from './isles';
import type { Inputs } from './traffic';

const rest = (): Inputs => ({ steer: 0, gas: 0, hand: false, mx: 0, mz: 0, run: false, lift: 0 }), wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), lim = (n: number) => Math.max(-1, Math.min(1, n));
const off = (id: SortieId, plane: PlaneId = 'viper', o: Partial<FreeSet> = {}) => { const g = new Game(newCareer(4), 0, undefined, 'air', { plane, port: 'skerry', hour: 13, weather: 'clear', sortie: id, ...o }); g.talk = null; return { g, A: g.air!, P: g.air!.plane, F: g.air!.fight! }; };
type Set = ReturnType<typeof off>;
/** Fly toward a point, no lower than is safe. It turns and climbs as a careful pilot could, without the stick in between: flying itself has its own tests. */
function to(P: Set['P'], x: number, y: number, z: number, v: number, dt = 1 / 30): Inputs { const e = wrap(Math.atan2(x - P.x, z - P.z) - P.h), safe = Math.max(WET, land(P.x, P.z), land(P.x + P.vx * 4, P.z + P.vz * 4), land(P.x + P.vx * 8, P.z + P.vz * 8)) + 80, up = Math.atan2(Math.max(y, safe) - P.y, Math.max(120, Math.hypot(x - P.x, z - P.z))); P.h += lim(e * 2.5) * 0.48 * dt; P.nose += Math.max(-0.5 * dt, Math.min(0.5 * dt, up - P.nose)); P.path = P.nose; P.v += Math.max(-9 * dt, Math.min(12 * dt, v - P.v)); P.want = P.v; P.bank = 0; return rest(); }
let run_ = false;
/** One step of a mission. Says what happened when it is over. */
function step(s: Set, dt = 1 / 30): void {
  const { g, A, P, F } = s; let i = rest(); const t = A.trip; if (!t) return; const f = F.sel; const near = F.foes.find((q) => ['guest', 'tank'].includes(q.kind)); if (F.warn && F.warn < 1300 && !F.flares.length) F.flare();
  if (near && t.sortie === 'guest') { const s = Math.sin(near.h), c = Math.cos(near.h), a = F.near < 1 ? [near.x + c * 45 + s * 30, near.z - s * 45 + c * 30] : [near.x + s * 170 + c * 10, near.z + c * 170 - s * 10], gap = (a[0] - P.x) * s + (a[1] - P.z) * c; i = to(P, a[0] + s * 260, near.y, a[1] + c * 260, 104 + Math.max(-30, Math.min(70, gap * 0.25))); if (F.near >= 1 && gap < 90 && Math.hypot(P.x - near.x, P.z - near.z) < 400) F.flare(); }
  else if (near) { const b = F.basket(); if (b) { const s = Math.sin(near.h), c = Math.cos(near.h), gap = (b.x - P.x) * s + (b.z - P.z) * c; i = to(P, b.x + s * 160, b.y - 2, b.z + c * 160, 118 + Math.max(-25, Math.min(70, (gap - 9) * 0.22))); } else i = to(P, near.x, near.y, near.z, 160); }
  else if (f && t.t >= 0) { const d = Math.hypot(f.x - P.x, f.y - P.y, f.z - P.z), q = F.lead(f); if (onGround(f)) { const b = F.mark(); if (d < 420) run_ = true; else if (d > 2600) run_ = false; i = run_ ? to(P, P.x + (P.x - f.x), f.y + 380, P.z + (P.z - f.z), 170) : to(P, f.x, d < 900 ? f.y + 150 : f.y + 340, f.z, 150); if (b && Math.hypot(b.x - f.x, b.z - f.z) < 30 + f.size) F.bomb(); } else i = d < 260 && f.kind !== 'drone' ? { ...to(P, P.x + Math.sin(P.h + 0.8) * 900, P.y + 40, P.z + Math.cos(P.h + 0.8) * 900, 190) } : to(P, q.x, q.y, q.z, Math.max(100, d > 900 ? 230 : f.v + 12)); if (F.lock >= 1 && !F.darts.some((m) => m.mine && m.to === f)) F.dart(); i.fire = d < 900; }
  else i = to(P, t.aim!.x, 900, t.aim!.z, 200); g.tick(dt, i); if (g.talk) g.talk = null; g.fx.length = 0;
}
function run(id: SortieId, plane: PlaneId = 'viper', max = 600): Set & { t: number } { const s = off(id, plane); s.P.real = false; let t = 0; for (; t < max && s.A.trip && s.P.mode === 'mine'; t += 1 / 30) step(s); return { ...s, t }; }

describe('fighter missions', () => {
  it('has clear water under every fight, and at the start', () => { for (const z of ZONES) for (let a = 0; a < 6.28; a += 0.3) for (const d of [0, 700, 1400]) expect(land(z.x + Math.sin(a) * d, z.z + Math.cos(a) * d), `${z.x} ${d}`).toBeLessThan(WET); for (const s of SORTIES) { const { P, A } = off(s.id); expect(P.low, s.id).toBe(false); expect(P.y - Math.max(WET, land(P.x, P.z))).toBeGreaterThan(150); expect(A.trip!.sortie).toBe(s.id); for (let k = 0; k < 90; k++) A.g.tick(1 / 30, rest()); expect(P.mode, s.id).toBe('mine'); } });
  for (const id of ['range', 'guest', 'pair', 'thirst', 'convoy', 'hill'] as const) it(`${id} can be done`, () => { const s = run(id, 'viper'); expect(`${s.P.mode} ${s.P.why} ${s.A.trip ? `still ${s.A.trip.score} left, near ${s.F.near} fuel ${s.F.fuel}` : 'done'}`).toBe('mine  done'); expect(s.A.stars(id)).toBeGreaterThan(0); });
  it('shield and the Baroness can be won, by somebody better than this in a better plane', () => { for (const id of ['shield', 'ace'] as const) { let won = 0; const l: string[] = []; for (let k = 0; k < 4 && !won; k++) { const s = run(id, 'raptor'); l.push(`${id} ${s.P.mode} ${s.t.toFixed(0)} ${s.A.trip?.score}`); if (s.A.stars(id)) won++; } expect(won, l.join()).toBeGreaterThan(0); } });
  it('hits back: a plane that does nothing gets shot at, and flares pull missiles away', () => { let hurt = 0; for (let k = 0; k < 3; k++) { const s = off('pair'); s.P.real = false; for (let t = 0; t < 150 && s.P.mode === 'mine' && s.A.trip; t += 1 / 30) { const i = to(s.P, ZONES[1].x, 900, ZONES[1].z, 150); s.g.tick(1 / 30, i); if (s.g.talk) s.g.talk = null; hurt = Math.max(hurt, s.P.hurt); } } expect(hurt).toBeGreaterThan(0.3); });
  it('is over when the plane is shot down, and offers another go', () => { const s = off('pair'); for (let k = 0; k < 30; k++) s.g.tick(1 / 30, rest()); s.F.struck(2); for (let k = 0; k < 240 && !s.g.talk; k++) s.g.tick(1 / 30, rest()); expect(s.g.talk!.opts[0].label).toContain('Try again'); s.g.choose(0); expect(s.P.low).toBe(false); expect(s.P.hurt).toBe(0); expect(s.A.trip!.sortie).toBe('pair'); });
});
describe('the carrier', () => {
  for (const id of FIGHTERS) it(`${id}: is thrown off the front, and Otto can bring it back`, () => { const s = off('trap', id); s.A.trip = null; const P = s.P; P.real = true; P.park(DECK); P.lineup(DECK, 1); let t = 0; for (; t < 40 && (P.low || P.y < DECK.y + 60) && P.mode === 'mine'; t += 1 / 30) P.tick(1 / 30, { ...rest(), gas: 1, lift: P.low ? (P.v > P.lift ? 0.5 : 0) : P.nose < 0.15 ? 0.4 : 0 }); expect(`${P.mode} ${P.why} ${P.low}`).toBe('mine  false'); P.fly_(DECK, true); for (t = 0; t < 400 && P.mode === 'mine' && !(P.touch && P.v < 0.6); t += 1 / 30) P.tick(1 / 30, { ...rest(), ...P.hand() }); expect(`${P.mode} ${P.why} ${P.touch?.port?.id}`).toBe('mine  deck'); expect(Math.abs(along(DECK, P.x, P.z)[0])).toBeLessThan(DECK.len / 2); });
  it('the landing mission counts when Otto does it, for one star', () => { const s = off('trap'); s.A.help(); expect(s.P.otto?.port).toBe(DECK); for (let t = 0; t < 400 && s.A.trip && s.P.mode === 'mine'; t += 1 / 30) { const w = s.g.steer(0, 0, 1 / 30); s.g.tick(1 / 30, { ...rest(), ...(w ?? {}) } as Inputs); if (s.g.talk) s.g.talk = null; } expect(`${s.P.mode} ${s.P.why}`).toBe('mine '); expect(s.A.stars('trap')).toBe(1); });
});
