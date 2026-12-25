// A simple town builder used to set up scenario towns, and the scenarios themselves.
import { EMPTY, H, MEADOW, N, SEA, W, type ToolId } from './data';
import { City, isRoad, newCity, xy } from './sim';

const HOME = 0, SHOP = 1, YARD = 2;
/** Builds street blocks outward from the best open ground, adding power, water and services as it goes. */
export class Builder {
  private blocks: number[] = [];
  private used = 0;
  constructor(public c: City, private dirtyPower = false) {
    // Blocks are 8 by 5: lanes round the edge, plots inside. Start from the driest spot near the middle.
    const good = (x: number, y: number) => { let n = 0; for (let b = 0; b < 6; b++) for (let a = 0; a < 9; a++) if (c.elev[(y + b) * W + x + a] >= MEADOW) n++; return n; };
    let best = -1, bx = 0, by = 0;
    for (let y = 1; y + 6 < H; y += 5) for (let x = 1; x + 9 < W; x += 8) { const g = good(x, y) * 3 - Math.hypot(x - W / 2, y - H / 2); if (g > best) { best = g; bx = x; by = y; } }
    const seen = new Set([by * W + bx]), q = [by * W + bx];
    while (q.length) {
      const i = q.shift()!, [x, y] = xy(i); this.blocks.push(i);
      for (const [a, b] of [[8, 0], [0, 5], [-8, 0], [0, -5]]) {
        const nx = x + a, ny = y + b, j = ny * W + nx;
        if (nx < 1 || ny < 1 || nx + 9 >= W || ny + 6 >= H || seen.has(j) || good(nx, ny) < 44) continue;
        seen.add(j); q.push(j);
      }
    }
  }
  get left(): number { return this.blocks.length - this.used; }
  block(use: number): boolean {
    if (!this.left) return false;
    const o = this.blocks[this.used++], [x, y] = xy(o), c = this.c;
    for (let a = 0; a <= 8; a++) { c.apply('lane', o + a); c.apply('lane', o + 5 * W + a); }
    for (let b = 1; b < 5; b++) { c.apply('lane', o + b * W); c.apply('lane', o + b * W + 8); }
    const tool: ToolId = use === HOME ? 'homes' : use === SHOP ? 'trade' : 'yards';
    for (let b = 1; b < 5; b++) for (let a = 1; a < 8; a++) if (!(a > 3 && a < 6 && b > 1 && b < 4)) c.apply(tool, (y + b) * W + x + a);
    if (use !== YARD) c.apply('b10', o + 2 * W + 4);
    return true;
  }
  /** Put a building on open ground next to a road, near the last block, or in a block's free middle. */
  place(n: number, shore = false): boolean {
    const c = this.c, last = this.blocks[Math.max(0, this.used - 1)], [lx, ly] = xy(last);
    const tool: ToolId = `b${n}`;
    let best = -1, bd = 1e9;
    for (let i = 0; i < N; i++) {
      if (c.kind[i] !== EMPTY || c.elev[i] === SEA || c.check(tool, i).cost < 0) continue;
      const r = c.roadNear(i); if (r < 0 && !shore) continue;
      const [x, y] = xy(i), d = Math.hypot(x - lx, y - ly) + (r < 0 ? 40 : 0);
      if (d < bd) { bd = d; best = i; }
    }
    if (best < 0) return false;
    if (!c.apply(tool, best)) return false;
    if (c.roadNear(best) < 0) this.link(best);
    return true;
  }
  private link(i: number): void {
    const c = this.c; let [x, y] = xy(i), best = -1, bd = 1e9;
    for (let j = 0; j < N; j++) if (isRoad(c.kind[j])) { const [a, b] = xy(j), d = Math.abs(a - x) + Math.abs(b - y); if (d < bd) { bd = d; best = j; } }
    if (best < 0) return;
    const [tx, ty] = xy(best);
    while (x !== tx) { x += Math.sign(tx - x); c.apply('lane', y * W + x); }
    while (y !== ty) { y += Math.sign(ty - y); c.apply('lane', y * W + x); }
  }
  /** One month of sensible decisions. */
  month(reserve = 700): void {
    const c = this.c;
    const steps = Math.floor(c.pop / 1100);
    if (!this.used) { this.block(HOME); this.place(this.dirtyPower ? 3 : 1); this.place(4); this.block(YARD); return; }
    if (c.power.need > c.power.have * 0.85) { if (c.pop > 900 || this.dirtyPower) this.place(3) || this.place(1); else this.place(1); }
    if (c.water.need > c.water.have * 0.85) this.place(4);
    if (steps > this.served && c.money > 5500) { this.served++; this.place(8); this.place(9); this.place(6); this.place(7); }
    if (c.money < reserve + 700) return;
    const d = c.demand, most = Math.max(d.homes, d.trade, d.yards);
    if (most > 0.12) this.block(most === d.homes ? HOME : most === d.trade ? SHOP : YARD);
  }
  private served = 0;
}
/** Let a town grow by itself until it has this many people. */
function settle(c: City, pop: number, dirty = false): Builder {
  const b = new Builder(c, dirty), calm = c.disasters;
  c.disasters = false; c.nextAsk = 1e9;
  for (let m = 0; m < 120 && c.pop < pop; m++) { b.month(); for (let d = 0; d < 30; d++) c.tick(); }
  c.disasters = calm; c.day = 0; c.news = []; c.history = []; c.debtMonths = 0; c.quietUntil = 180; c.ask = null; c.later = []; c.told = []; c.spells = {}; c.nextAsk = 40; c.refresh();
  return b;
}

export interface Scenario { id: string; name: string; tale: string; goal: string; years: number; setup(): City; won(c: City): boolean; progress(c: City): string; yearly?(c: City): void }
const people = (c: City, n: number) => `${c.pop.toLocaleString('en-US')} of ${n.toLocaleString('en-US')} people`;
export const SCENARIOS: Scenario[] = [
  { id: 'first', name: 'First Lamps', tale: 'Three families, one boat and a promise that the ground is mostly dry.', goal: 'Reach 1,500 people.', years: 10,
    setup: () => newCity(41), won: (c) => c.pop >= 1500, progress: (c) => people(c, 1500) },
  { id: 'debt', name: 'Paper Fortunes', tale: 'Pellow Sound spent its future on borrowed money. The lenders would like a word.', goal: 'Clear every loan and hold 15,000 crowns.', years: 8,
    setup: () => { const c = newCity(77); settle(c, 1800); c.name = 'Pellow Sound'; c.money = 600; c.loan = 10000; c.tax = { homes: 5, trade: 5, yards: 5 }; c.fund.services = 120; return c; },
    won: (c) => c.loan <= 0 && c.money >= 15000, progress: (c) => `${Math.round(c.money).toLocaleString('en-US')} crowns, ${c.loan.toLocaleString('en-US')} owed` },
  { id: 'smoke', name: 'The Brown Season', tale: 'Cinderwick lit its burners and never put them out. Washing dries gray here.', goal: 'Bring average smoke over homes under 3, with 3,000 people or more.', years: 8,
    setup: () => {
      const c = newCity(123); settle(c, 1700, true); c.name = 'Cinderwick'; c.money = 1e6;
      // Five old burners stand right among the homes.
      for (let n = 0, i = 0; i < N && n < 5; i += 1) {
        const t = c.footprint(i, 2);
        if (t && t.every((j) => c.kind[j] === 3)) { t.forEach((j) => c.raze(j)); c.apply('b3', i); n++; i += W * 3; }
      }
      c.money = 5000; for (let n = 0; n < 10; n++) c.refresh(); return c;
    },
    won: (c) => c.pop >= 3000 && homeSmoke(c) < 3, progress: (c) => `Smoke ${homeSmoke(c).toFixed(1)}, ${people(c, 3000)}` },
  { id: 'surge', name: 'Every Autumn', tale: 'At Lowmarrow the sea visits each October. It has never once wiped its feet.', goal: 'Have 6,000 people after eight yearly surges.', years: 8,
    setup: () => { const c = newCity(208); settle(c, 1200); c.name = 'Lowmarrow'; c.money = 9000; return c; },
    won: (c) => c.month >= 95 && c.pop >= 6000, progress: (c) => `${people(c, 6000)}, year ${Math.min(8, Math.floor(c.month / 12) + 1)} of 8`, yearly: (c) => { if (c.month % 12 === 9) c.surge(4); } },
  { id: 'bridges', name: 'Two Halves', tale: 'Storms took the bridges of Tansy Reach. Each bank insists it is the real town.', goal: 'Reach 6,000 people with a mood of 58 or more.', years: 12,
    setup: () => { const c = newCity(312); settle(c, 1500); c.name = 'Tansy Reach'; for (let i = 0; i < N; i++) if (isRoad(c.kind[i]) && (c.elev[i] === SEA || xy(i)[0] === 36)) c.raze(i); c.money = 8000; c.refresh(); return c; },
    won: (c) => c.pop >= 6000 && c.happy >= 58, progress: (c) => `${people(c, 6000)}, mood ${Math.round(c.happy)}` },
  { id: 'rails', name: 'Rush Hour', tale: 'Every road in Long Eddy leads to the same bridge, and everybody is on it.', goal: 'Have 1,000 people riding trams, ferries or trains, in a town of 5,000.', years: 10,
    setup: () => { const c = newCity(77); settle(c, 2400); c.name = 'Long Eddy'; c.money = 11000; return c; },
    won: (c) => c.pop >= 5000 && riding(c) >= 1000, progress: (c) => `${riding(c).toLocaleString('en-US')} riding, ${people(c, 5000)}` },
  { id: 'season', name: 'The Grand Season', tale: 'Harlequin Bay has sun, sand and one very small hotel, which is shut.', goal: 'Host 400 visitors at once, with a mood of 55 or more.', years: 10,
    setup: () => { const c = newCity(41); settle(c, 2200); c.name = 'Harlequin Bay'; c.money = 14000; return c; },
    won: (c) => c.visitors >= 400 && c.happy >= 55, progress: (c) => `${Math.round(c.visitors)} visitors, mood ${Math.round(c.happy)}` },
];
const riding = (c: City) => Math.round(c.riders.tram + c.riders.ferry + c.riders.rail);
export function homeSmoke(c: City): number {
  let s = 0, n = 0;
  for (let i = 0; i < N; i++) if (c.kind[i] === 3 && c.lvl[i]) { s += c.smoke[i]; n++; }
  return n ? s / n : 0;
}
/** Called once a month: yearly events, then winning or running out of time. */
export function judge(c: City): void {
  const s = SCENARIOS.find((q) => q.id === c.scenario);
  if (!s || c.result) return;
  s.yearly?.(c);
  if (s.won(c)) c.result = 'won'; else if (c.month >= s.years * 12) c.result = 'lost';
}
