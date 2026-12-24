// Lockmere: one owner, up to three prisons. They run side by side on one clock, each with its own bank account.
import { DAY, SITE_COST, SITE_NAME, SITES } from './data';
import { Prison } from './sim';

export class Company {
  constructor(public sites: Prison[], public at = 0) {}
  get here(): Prison { return this.sites[this.at]; }
  /** Why another site cannot be opened yet, or nothing if it can. */
  blocked(cost = SITE_COST): string {
    const p = this.here; if (p.scenario) return 'Finish the scenario first'; if (this.sites.length >= SITES.length) return 'Three prisons is as many as the state allows';
    if (p.name_ < SITE_NAME && !p.sandbox) return `Needs a name of ${SITE_NAME}. Yours is ${Math.round(p.name_)}`; return p.sandbox || p.money >= cost ? '' : `Needs ${cost.toLocaleString('en-US')} in this prison's account`;
  }
  open(p: Prison, name: string, cost: number, fund: number): boolean {
    const from = this.here; if (this.blocked(cost + fund) || !from.spend(cost + fund)) return false;
    p.name = name; p.place = SITES.findIndex((_, k) => !this.sites.some((q) => q.place === k)); p.t = from.t; p.money = fund; p.sandbox = from.sandbox; p.trouble = from.trouble; p.stories = from.stories; p.changed = true;
    for (const o of p.offers) o.until += p.day; this.sites.push(p); return true;
  }
  money(from: Prison, to: Prison, n: number): boolean { n = Math.min(n, Math.floor(from.money)); if (n <= 0 || from === to) return false; from.money -= n; to.money += n; return true; }
  /** Move people of one risk level by bus: 40 each. Returns how many went. */
  people(from: Prison, to: Prison, level: number, n: number): number {
    const go = from.inmates.filter((i) => i.level === level && i.state === 'ok' && !i.held).slice(0, Math.min(n, Math.max(0, to.spare))); if (!go.length || from === to || !from.spend(go.length * 40)) return 0;
    for (const i of go) { from.leave(i); const g = to.gate(); Object.assign(i, { id: to.next++, ties: {}, cell: -1, room: -1, goal: -1, spot: -1, ...g, px: g.x, py: g.y, doing: 'Arriving' }); to.note(i, `Moved here from ${from.name}.`); to.inmates.push(i); }
    to.bus = to.t; to.settle(); return go.length;
  }
  tick(): void {
    for (const p of this.sites) p.tick();
    if (this.here.t % DAY === 0) for (const p of this.sites) if (p.money < 0 && !p.sandbox) { const rich = this.sites.reduce((a, b) => (b.money > a.money ? b : a)); if (rich.money > 0 && this.money(rich, p, Math.min(rich.money, -p.money + 500))) p.tell('books', `${rich.name} covered an overdraft at ${p.name}.`, true); }
  }
  save(): string { return `{"c":2,"at":${this.at},"sites":[${this.sites.map((p) => p.save()).join(',')}]}`; }
  static load(text: string): Company { const o = JSON.parse(text); return o.c === 2 ? new Company(o.sites.map((s: Record<string, unknown>) => Prison.load(s)), o.at) : new Company([Prison.load(o)]); }
}
