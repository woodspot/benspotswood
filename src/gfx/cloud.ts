// One saved game that follows the player from device to device, with an easy code and no account.
// It uses the same small program on our own server as the family sync (public/api/sync.php).
// The code is the key: it goes in a header, and the server only ever keeps a scrambled form of it.
const API = '/api/sync.php';
const WORDS = 'acorn anchor apple badger banjo barley basil beacon biscuit bramble breeze button candle canyon carrot castle cedar cherry clover cobble comet copper cricket daisy dolphin ember falcon feather fiddle garden ginger goat harbor hazel heron honey island jigsaw juniper kettle lantern lemon lobster magnet maple marble meadow mitten muffin nutmeg orchard otter paddle pebble pepper pickle pigeon plum pocket puffin pumpkin rabbit ribbon river rocket saddle salmon sparrow spoon squirrel sunset teapot thimble thunder tiger trumpet tulip turnip velvet violet waffle walnut whistle willow window yonder'.split(' ');
export interface Copy { v: string; t: number }
/** What this device remembers: the code, and the copy it last had in common with the server. */
export interface Link { code: string; t: number; h: string; at: number }
export type Step = 'same' | 'send' | 'take' | 'ask';

export const print = (s: string): string => { let a = 0x811c9dc5, b = 5381; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = (Math.imul(b, 33) + c) | 0; } return `${s.length.toString(36)}.${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}`; };
export const tidy = (code: string): string => code.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
export function newCode(): string { const r = crypto.getRandomValues(new Uint32Array(4)), w = (n: number) => WORDS[n % WORDS.length]; return `${w(r[0])}-${w(r[1])}-${w(r[2])}-${String(r[3] % 10000).padStart(4, '0')}`; }
/** Only one side has changed since they last agreed: the newer one wins. Both have: the player chooses. */
export function decide(mine: string | null, link: Pick<Link, 'h'>, theirs: Copy | null): Step {
  if (!theirs) return mine === null ? 'same' : 'send'; if (mine === null) return 'take'; if (mine === theirs.v) return 'same';
  const I = print(mine) !== link.h, they = print(theirs.v) !== link.h; return I && they ? 'ask' : I ? 'send' : 'take';
}
export class CloudError extends Error { constructor(public status: number, text: string) { super(text); } }

export class Cloud {
  link: Link | null = null; /** The other device's copy, waiting for the player to choose. */ clash: Copy | null = null; /** What went wrong last time, if anything did. */ trouble = ''; private busy: Promise<Step> | null = null; private timer = 0;
  constructor(private save: string, private memo: string, private prefix: string, private store: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> = localStorage) { try { const l = JSON.parse(store.getItem(memo) ?? 'null') as Link | null; if (l && typeof l.code === 'string') this.link = l; } catch { /* nothing usable */ } }
  private get mine(): string | null { try { return this.store.getItem(this.save); } catch { return null; } }
  get dirty(): boolean { const m = this.mine; return !!this.link && m !== null && print(m) !== this.link.h; }
  private remember(c: Copy): void { if (!this.link) return; this.link = { ...this.link, t: c.t, h: print(c.v), at: Date.now() }; this.store.setItem(this.memo, JSON.stringify(this.link)); }
  private async call(action: string, code: string, body?: unknown, last = false): Promise<Copy | null> {
    let r: Response; try { r = await fetch(`${API}?action=${action}`, { method: 'POST', cache: 'no-store', keepalive: last, headers: { 'X-Family-Code': `${this.prefix} ${code}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }); } catch { throw new CloudError(0, 'No connection right now. Your game is safe on this device.'); }
    if (!r.ok) throw new CloudError(r.status, r.status === 404 ? 'No saved game has that code. Check the spelling.' : r.status === 429 ? 'Too many tries. Wait an hour, then try again.' : 'The server is not answering properly. Your game is safe on this device.');
    const q = (await r.json().catch(() => { throw new CloudError(500, 'The server is not answering properly. Your game is safe on this device.'); })) as { state?: Record<string, { v: string | null; t: number }> }, c = q.state?.[this.save]; return c && typeof c.v === 'string' ? { v: c.v, t: c.t } : null;
  }
  /** Start sharing this device's game under a new code. */
  async create(): Promise<Step> { const code = newCode(); await this.call('create', code); this.link = { code, t: 0, h: '', at: 0 }; this.store.setItem(this.memo, JSON.stringify(this.link)); return this.sync(); }
  /** Use a game from another device. Nothing here is replaced until `sync` or the player says so. */
  async join(text: string): Promise<Step> { const code = tidy(text); if (code.length < 6) throw new CloudError(404, 'That code looks too short.'); await this.call('join', code); this.link = { code, t: 0, h: '', at: 0 }; this.store.setItem(this.memo, JSON.stringify(this.link)); return this.sync(); }
  /** Bring both copies into step. `calm` says whether the player is in the middle of a shift, so that the game is never swapped under them. It is asked at the last moment. */
  sync(calm: () => boolean = () => false): Promise<Step> { if (!this.link) return Promise.resolve('same'); return (this.busy ??= this.run(calm).then((s) => { this.trouble = ''; return s; }, (e: Error) => { this.trouble = e.message; throw e; }).finally(() => { this.busy = null; })); }
  private async run(calm: () => boolean): Promise<Step> {
    const L = this.link!, theirs = await this.call('pull', L.code), mine = this.mine; if (this.link?.code !== L.code) return 'same'; const s = decide(mine, this.link, theirs); this.clash = null;
    if (s === 'same') { if (theirs) this.remember(theirs); } else if (s === 'send') return this.send(mine!, theirs); else if (s === 'ask') this.clash = theirs; else if (calm()) return 'same'; else this.take(theirs!); return s;
  }
  private take(c: Copy): void { this.store.setItem(this.save, c.v); this.remember(c); this.clash = null; }
  /** `was` tells the server which copy this one follows. If another device got there first, the player chooses. */
  private async send(v: string, over: Copy | null): Promise<Step> { const c = { v, t: Math.max(Date.now(), (over?.t ?? 0) + 2) }, now = await this.call('push', this.link!.code, { changes: { [this.save]: { ...c, was: over?.t ?? 0 } } }); if (now && now.v !== v) { this.clash = now; return 'ask'; } this.remember(c); this.clash = null; return 'send'; }
  async choose(mine: boolean): Promise<void> { const c = this.clash, m = this.mine; if (!c || !this.link) return; if (mine && m !== null) await this.send(m, c); else this.take(c); }
  /** The game has been saved here: send it on before long. */
  soon(ms = 15000): void { if (!this.link || this.timer) return; this.timer = window.setTimeout(() => { this.timer = 0; if (this.dirty) this.sync(() => true).catch(() => { /* next time */ }); }, ms); }
  /** The page is going away, so there is only time for one message. It only counts if no other device has saved since. */
  last(): void { const v = this.mine, L = this.link; if (!L || !L.t || v === null || this.busy || this.clash || !this.dirty) return; const c = { v, t: L.t + 1 }; this.call('push', L.code, { changes: { [this.save]: { ...c, was: L.t } } }, v.length < 50000).then((s) => { if (s && s.v === v && this.link?.code === L.code) this.remember(c); }).catch(() => { /* next time */ }); }
  leave(): void { this.link = this.clash = null; this.trouble = ''; clearTimeout(this.timer); this.timer = 0; this.store.removeItem(this.memo); }
  /** Delete the copy on the server. Every device keeps its own. */
  async forget(): Promise<void> { if (this.link) { await this.call('forget', this.link.code); this.leave(); } }
}
