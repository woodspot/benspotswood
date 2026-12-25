// A stand-in officer for tests: drives by the map, makes stops, answers calls and follows up cases.
import type { Game } from './game';
import type { Inputs } from './traffic';

const still = (): Inputs => ({ steer: 0, gas: 0, hand: false, mx: 0, mz: 0, run: false, lift: 0 });
export class Bot {
  path: number[] = []; goal = ''; stuck = 0; back = 0; since = 0; asked = 0; idle = 0; log: Record<string, number> = {}; met = new Map<string, number>();
  constructor(public g: Game, public skill = 1, public r: () => number = Math.random) {}
  private count(k: string): void { this.log[k] = (this.log[k] ?? 0) + 1; }
  /** One step: what to press, after making any choices on screen. */
  step(dt: number): Inputs {
    const g = this.g, t = g.tr, m = t.me, i = still(); if (g.talk) { this.answer(); return i; } this.since += dt;
    if (g.chase) { if (this.since > 6) { this.since = 0; if (g.chase.car && g.chase.t > 5) { g.sky(); if (!g.spikes()) g.backup(); } } if (g.chase.runner) { if (!m.foot && Math.abs(m.v) < 6) t.out(); g.sic(); if (m.foot) { const w = g.chase.runner, d = Math.hypot(w.x - m.fx, w.z - m.fz) || 1; i.mx = (w.x - m.fx) / d; i.mz = (w.z - m.fz) / d; i.run = true; return i; } i.gas = -1; return i; } }
    let p = g.prompt(); if (p && /helicopter|Take off|Land|the scent|^Pet /.test(p.label)) p = null; const again = p && !/window|driver/.test(p.label) && (this.met.get(p.label) ?? -99) > g.now - 70; if (p && !again && !p.off && !m.walkTo && (!g.stop || g.stop.c.doing === 'halt') && !/this person/.test(p.label)) { this.count(p.label.split(' ')[0]); this.met.set(p.label, g.now); p.go(); return i; } if (m.walkTo) return i;
    if (m.foot) { if (g.stop && !g.stop.done && t.far(g.stop.c) < 20) return i; g.fetch(); g.toCar(); return i; } if (g.stop && !g.stop.done && g.stop.c.tag.startsWith('van')) return this.to(g.stop.c.x, g.stop.c.z, i, dt, 9);
    if (g.stop && !g.stop.done) { const c = g.stop.c; return this.to(c.x - Math.sin(c.h) * 9, c.z - Math.cos(c.h) * 9, i, dt, 5); } if (g.chase?.car) { const c = g.chase.car; return this.to(c.x, c.z, i, dt, c.doing === 'halt' ? 9 : 0, true); }
    const c = g.target; if (c && c.doing === 'go' && t.far(c) < 34 && (Object.keys(c.seen).length || g.c.bolos.some((b) => b.plate === c.ride.plate)) && c.watch > 0) { if (g.pull()) { this.count('pull'); return i; } }
    const l = g.marks().filter((q) => q.kind !== 'base' && !(q.kind === 'person' && (this.met.get(`Talk to ${q.name}`) ?? -999) > g.now - 200) && (q.kind !== 'search' || g.calls.some((k) => k.type === 'missing' || k.type === 'getaway'))), h = t.here; if (!l.length) { this.idle += dt; const n = g.city.nodes[Math.floor(g.now / 40) * 17 % 72]; return this.to(n.x, n.z, i, dt, 12); }
    const near = l.reduce((a, b) => (Math.hypot(b.x - h.x, b.z - h.z) - (b.kind === 'call' ? 300 : 0) < Math.hypot(a.x - h.x, a.z - h.z) - (a.kind === 'call' ? 300 : 0) ? b : a)); let { x, z } = near; if (near.kind === 'search') { const k = g.calls.find((q) => q.mr), w = t.walkers.find((q) => q.tag === `call:${k?.id}:1`); if (w && k?.type === 'missing') { x = w.x; z = w.z; } } return this.to(x, z, i, dt, 11);
  }
  /** Drive toward a spot along the streets. */
  to(x: number, z: number, i: Inputs, dt: number, stop: number, hot = false): Inputs {
    const t = this.g.tr, m = t.me, city = this.g.city, d = Math.hypot(x - m.x, z - m.z); if (stop && d < stop) { i.gas = m.v > 0.3 ? -1 : 0; return i; }
    let ax = x, az = z; if (d > 26) { const near = city.curb(m.x, m.z), far = city.curb(x, z); if (!(near.a === far.a && near.b === far.b) && !(near.a === far.b && near.b === far.a)) { const p1 = city.route(near.a, far.a), p2 = city.route(near.b, far.a), len = (p: number[]) => p.reduce((s, n, k) => (k ? s + Math.hypot(city.nodes[n].x - city.nodes[p[k - 1]].x, city.nodes[n].z - city.nodes[p[k - 1]].z) : s), Math.hypot(city.nodes[p[0]].x - m.x, city.nodes[p[0]].z - m.z)), p = len(p1) < len(p2) ? p1 : p2; let n = 0; while (n < p.length - 1 && Math.hypot(city.nodes[p[n]].x - m.x, city.nodes[p[n]].z - m.z) < 13) n++; const N = city.nodes[p[n]], e = city.street(m.x, m.z), dn = Math.hypot(N.x - m.x, N.z - m.z); ax = N.x; az = N.z; if (e && dn > 20) { const dx = e.x ? Math.sign(N.x - m.x) : 0, dz = e.x ? 0 : Math.sign(N.z - m.z), A = city.nodes[e.a], lane = e.wide ? 3 : 2.1, on = e.x ? Math.abs(N.z - A.z) < 1 : Math.abs(N.x - A.x) < 1; if (on) { const go = Math.min(16, dn); ax = e.x ? m.x + dx * go : A.x - dz * lane; az = e.x ? A.z + dx * lane : m.z + dz * go; } } } }
    const a = Math.atan2(ax - m.x, az - m.z), e = Math.atan2(Math.sin(a - m.h), Math.cos(a - m.h)), D = Math.hypot(ax - m.x, az - m.z); if (this.back > 0) { this.back -= dt; i.gas = -1; i.steer = Math.sign(e); return i; }
    if (Math.abs(m.v) < 0.8) { this.stuck += dt; if (this.stuck > 1.6) { this.stuck = 0; this.back = 1.4 + this.r(); } } else this.stuck = 0; i.steer = Math.max(-1, Math.min(1, -e * 2.4)); const top = hot ? 27 : 17, want = Math.min(top, 5.5 + D * (hot ? 0.38 : 0.3), Math.abs(e) > 0.6 ? 6 : 99); const fx = Math.sin(m.h), fz = Math.cos(m.h); let gap = 99; for (const c of t.cars) { const dx = c.x - m.x, dz = c.z - m.z, f = dx * fx + dz * fz; if (f > 1 && f < 34 && Math.abs(-dx * fz + dz * fx) < 1.9 && c !== this.g.chase?.car) gap = Math.min(gap, f - 5.5); } const safe = Math.min(want, hot ? Math.max(5, gap) : Math.max(0, Math.sqrt(Math.max(0, gap) * 9))); i.gas = m.v < safe ? 1 : m.v > safe + 1 ? -1 : 0; return i;
  }
  /** Choose something sensible. Curious first, then decide by what has been found. */
  private answer(): void {
    const g = this.g, o = g.talk!.opts, call = g.calls.find((q) => q.state === 'there' && q.who.includes(g.talk!.who!)), at = (s: RegExp) => o.findIndex((q) => s.test(q.label) && !q.off); this.count(`talk:${g.talk!.title.split(' ')[0].slice(0, 9)}`); let k = -1; const c = g.c.cases.find((q) => q.state === 'open' && g.talk!.who && q.suspects.some((s) => s.id === g.talk!.who!.id));
    if (g.stop && at(/Decide/) >= 0) { for (const s of [/license/, /coming from/, /Shine/, /Run the/, /Check that/, /Search/]) { k = at(s); if (k >= 0) break; } if (g.stop.c.drunk && at(/Breath/) >= 0) k = at(/Breath/); if (k < 0) k = at(/Decide/); }
    else if (at(/Give a warning|good day/) >= 0) k = g.stop?.arrest ? at(/Arrest/) : g.stop && Object.keys(g.stop.seen).length ? at(/Write/) : at(/good day|warning/); else if (at(/Hand it/) >= 0) k = at(/Hand it/);
    else if (c && at(/Arrest them for this/) >= 0) { const s = c.suspects.find((q) => q.id === g.talk!.who!.id)!; if (!s.checked) g.phone(s); k = at(/Nobody saw/) >= 0 ? at(/Nobody saw/) : at(/fingerprints/) >= 0 ? at(/fingerprints/) : s.print === 'match' || (g.sureOf(c).length === 1 && g.sureOf(c)[0] === s.id && c.suspects.every((q) => q.asked)) ? at(/Arrest/) : at(/That is all/); }
    else if (at(/^Yes, it was/) >= 0) k = at(/^Yes, it was/); else if (at(/^Listen/) >= 0) { if (this.asked++ % 5 < 2) k = at(/^Listen/); else if (call && this.r() < this.skill * 0.85) k = 1 + call.truth; } if (k < 0) k = Math.floor(this.r() * o.length); if (o[k]?.off) k = o.findIndex((q) => !q.off); g.choose(k);
  }
}
