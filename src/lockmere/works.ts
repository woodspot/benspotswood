// Lockmere: the things that keep a prison running, and what happens when they stop.
//
//  * Power and water: rooms draw both by the hour. When supply falls short, rooms go dark one by one until the rest can cope.
//  * Stores: food, supplies and fuel arrive by truck through the gate, along with whatever the driver was paid to forget.
//  * Fires start small, spread from tile to tile, and leave a room shut until it is repaired.
//  * Tunnels grow a little every night from a cell wing to the far side of the fence. Whoever gets out is hunted for three days.
//  * Wings give a group of cells its own risk levels, timetable and officers.
import { CREW_COST, CHECKS, DAY, DRAW, HALVES, LEVELS, MAINS, MAINS_COST, MID, PLANT, PUMP, REPAIR, ROOMS, S, STOCKS, SUPPLIERS, TICKS, WINGS, type Hour, type RoomId, type StockId } from './data';
import type { Inmate, Person, Prison, Room, Worker } from './sim';

export interface Fire { room: number; x: number; y: number; size: number; fuel: number }
export interface Dig { id: number; room: number; tiles: number[]; done: number; crew: number[]; known: boolean; hinted: boolean; open: number }
export interface Loose { who: Inmate; until: number; rate: number }
export interface Wing { id: number; name: string; color: string; levels: [boolean, boolean, boolean]; plan: Hour[] | null }

const clamp = (v: number, a = 0, b = 100) => (v < a ? a : v > b ? b : v);
const HEAVY = new Set<RoomId>(['kitchen', 'laundry', 'workshop', 'showers', 'clinic', 'pump', 'store']);
const OUTSIDE = new Set<RoomId>(['yard', 'farm']);
export const tiles = (r: Room) => r.w * r.h;
/** A badly burned room is closed until somebody mends it. */
export const shut = (r: Room) => (r.burnt ?? 0) > 0.3;
export const wingOf = (p: Prison, r?: Room): Wing | undefined => (r?.wing ? p.wings.find((w) => w.id === r.wing) : undefined);
/** What to call a cell room in the news. */
export function called(p: Prison, r?: Room): string { if (!r) return 'the prison'; const w = wingOf(p, r); if (w) return `the ${w.name} wing`; if (r.type !== 'cells') return `the ${ROOMS[r.type].name.toLowerCase()}`; const all = p.rooms.filter((q) => q.type === 'cells'); return all.length > 1 ? `cell wing ${all.indexOf(r) + 1}` : 'the cell wing'; }

// ── Power and water ────────────────────────────────────────────
/** How much of the prison is doing each thing at an hour, from 0 to 1. Wings on their own timetable flatten the busy hours. */
function doing(p: Prison, what: Hour[], hour: number): number {
  const h = hour % 24; if (p.lockdown) return what.includes('lock') ? 1 : 0; if (!p.inmates.length) return what.includes(p.plan[0][h]) ? 1 : 0;
  let n = 0; for (const i of p.inmates) if (what.includes(p.planFor(i)[h])) n++; return n / p.inmates.length;
}
/** What the prison draws at an hour: power, then water. */
export function draw(p: Prison, hour: number): [number, number, Map<number, number>] {
  const h = hour % 24, meal = Math.max(doing(p, ['meal'], h), doing(p, ['meal'], h + 1)), wash = doing(p, ['wash'], h), work = doing(p, ['work'], h), free = doing(p, ['free', 'yard'], h), dim = h < 7 || h >= 18, each = new Map<number, number>();
  let watts = 0, water = 0;
  for (const r of p.rooms) {
    if (shut(r) || !r.doors.length && r.type !== 'tower') continue; const t = r.type, [a, b] = DRAW[t] ?? [0.1, 0], n = tiles(r);
    const use = t === 'kitchen' ? 0.25 + 0.75 * meal : t === 'showers' ? 0.1 + 0.9 * wash : t === 'workshop' || t === 'laundry' || t === 'classroom' || t === 'counsel' || t === 'farm' ? 0.1 + 0.9 * work : t === 'gym' || t === 'library' || t === 'chapel' || t === 'visiting' ? 0.2 + 0.8 * free : 1;
    const e = n * (a * use + (dim && !OUTSIDE.has(t) ? 0.03 : 0) + (p.has('climate') && !OUTSIDE.has(t) && (p.season === 1 || p.season === 3) ? 0.04 : 0)) * (p.has('cameras') ? 1.08 : 1); each.set(r.id, e); watts += e; water += n * b * (t === 'farm' && p.season === 3 ? 0 : use);
  }
  return [watts, water, each];
}
/** The busiest hour of the day, for power and for water. */
export function peak(p: Prison): { power: number; water: number; at: number; wet: number } { let power = 0, water = 0, at = 0, wet = 0; for (let h = 0; h < 24; h++) { const [a, b] = draw(p, h); if (a > power) { power = a; at = h; } if (b > water) { water = b; wet = h; } } return { power, water, at, wet }; }
export const cut = (p: Prison) => p.spell('blackout') || p.spell('linefault');
export const plants = (p: Prison) => p.rooms.reduce((s, r) => s + (r.type === 'plant' && !r.fuse && !shut(r) ? tiles(r) * PLANT : 0), 0);
export const pumps = (p: Prison) => p.rooms.reduce((s, r) => s + (r.type === 'pump' && !r.fuse && !shut(r) && !r.dark ? tiles(r) * PUMP : 0), 0);
export function supply(p: Prison): { line: number; own: number; sun: number; water: number } { return { line: cut(p) ? 0 : MAINS.power[p.mains[0]], own: p.fuel > 0 ? plants(p) : 0, sun: p.has('solar') ? 30 : 0, water: (p.spell('burst') ? 0 : MAINS.water[p.mains[1]]) + pumps(p) }; }
export const dark = (p: Prison, room: number) => !!p.room(room)?.dark;
/** Doors on electric locks spring open in the dark, unless there are batteries. */
export const unlocked = (p: Prison, r?: Room) => !!r?.dark && !p.has('backup');

/** Works out who has power this hour. Rooms marked to stay on go last. */
export function power(p: Prison): void {
  const [need, wet, each] = draw(p, p.hour), s = supply(p), base = s.line + s.sun, own = Math.min(s.own, Math.max(0, need - base)), have = base + own;
  if (own > 0) p.fuel = Math.max(0, p.fuel - own / 10); p.load = { need, have: base + s.own, own, water: wet, wet: s.water };
  p.flow = wet > 0 ? Math.min(1, s.water / wet) : 1; const was = new Set(p.rooms.filter((r) => r.dark).map((r) => r.id)), on = new Map<number, boolean>(); let left = have;
  const order = [...p.rooms].sort((a, b) => rank(p, b) - rank(p, a));
  for (const r of order) { const e = each.get(r.id) ?? 0; let ok = !r.fuse || r.type === 'plant' || r.type === 'pump'; if (ok && e > 0) { if (e <= left + 0.01) left -= e; else ok = false; } if (r.type === 'cells' && p.has('solar')) ok = true; on.set(r.id, ok); }
  let lost = 0, cells: Room | undefined; for (const r of p.rooms) { const d = !on.get(r.id) && !OUTSIDE.has(r.type) && r.type !== 'plant'; if (d !== !!r.dark) p.lit++; r.dark = d; if (d && !was.has(r.id)) { lost++; if (r.type === 'cells') cells = r; } }
  p.black = p.rooms.length > 3 && p.rooms.filter((r) => r.dark).length > p.rooms.length * 0.5;
  if (lost && p.t > p.cutTold) { p.cutTold = p.t + 5 * TICKS; const night = p.hour < 6 || p.hour >= 20, f = p.rooms.find((r) => r.dark && !was.has(r.id))!;
    if (!f.fuse) p.tally.cuts = (p.tally.cuts ?? 0) + 1;
    p.tell('deputy', cells && night && !p.has('backup') ? `The power is out in ${called(p, cells)}, and the doors have sprung open.` : f.fuse ? `A fuse has blown in ${called(p, f)}.` : `Not enough power. ${lost === 1 ? `${called(p, f).replace(/^t/, 'T').replace(/^c/, 'C')} has` : `${lost} rooms have`} gone dark.`, true, { x: f.x, y: f.y }); }
}
const rank = (p: Prison, r: Room) => (r.keep ? 100 : 0) + (r.type === 'pump' ? 60 : r.type === 'cells' || r.type === 'quiet' ? 40 : r.type === 'tower' || r.type === 'clinic' ? 35 : r.type === 'kitchen' ? 30 : HEAVY.has(r.type) ? 0 : 15) + (r.id * 7 + p.day) % 10;
/** Once an hour: fuses, worn machines and faults on the line. */
function faults(p: Prison): void {
  for (const r of p.rooms) if (r.type === 'plant' || r.type === 'pump') r.wear = Math.min(100, (r.wear ?? 0) + (r.type === 'plant' ? (p.load.own > 0 ? 0.5 : 0.12) : 0.13));
  if (!p.trouble || p.day < 2) return; const strain = p.load.have ? p.load.need / p.load.have : 1;
  if (p.rand() < 0.0028 * strain * strain) { const l = p.rooms.filter((r) => HEAVY.has(r.type) && r.type !== 'pump' && !r.fuse && !r.dark), r = l[Math.floor(p.rand() * l.length)]; if (r) { r.fuse = 14 * TICKS; if (p.rand() < 0.2) ignite(p, r, 'A blown fuse has started a fire in'); } }
  for (const r of p.rooms) if ((r.type === 'plant' || r.type === 'pump') && !r.fuse && p.rand() < Math.max(0, (r.wear ?? 0) - 35) * 0.00028) { r.fuse = 20 * TICKS; p.tell('deputy', r.type === 'plant' ? 'The generators have broken down.' : 'The pumps have stopped.', true, { x: r.x, y: r.y }); }
  if (!cut(p) && p.rand() < (p.season === 3 ? 0.0011 : 0.0005)) { p.spells.linefault = p.t + (4 + Math.floor(p.rand() * 9)) * TICKS; if (supply(p).own + supply(p).sun < p.load.need) p.tell('books', 'The valley line has failed. The power company says it will be a few hours.', true); }
}
export function mainsUp(p: Prison, which: 0 | 1): boolean { const next = p.mains[which] + 1; if (next >= MAINS_COST.length || p.spell('nolines') || !p.spend(MAINS_COST[next])) return false; p.mains[which] = next; power(p); return true; }
/** Pay somebody from outside to mend a room at once. */
export function mendCost(r: Room): number { return Math.round((r.fuse ? REPAIR : 0) + (r.burnt ?? 0) * tiles(r) * ROOMS[r.type].cost * 0.5); }
export function mend(p: Prison, r: Room): boolean { if (!mendCost(r) || p.fires.some((f) => f.room === r.id) || !p.spend(mendCost(r))) return false; r.fuse = 0; r.burnt = 0; if (r.wear) r.wear = 10; p.changed = true; power(p); return true; }

// ── Stores and deliveries ──────────────────────────────────────
export function room4(p: Prison, k: StockId): number { let n = k === 'food' ? 150 : k === 'goods' ? 40 : 0; for (const r of p.rooms) if (!shut(r)) { if (r.type === 'store') n += tiles(r) * (k === 'food' ? 22 : k === 'goods' ? 7 : 6); else if (r.type === 'kitchen' && k === 'food') n += tiles(r) * 9; else if (r.type === 'plant' && k === 'fuel') n += tiles(r) * 14; } return n; }
/** How many days the stock lasts at today's rate. */
export function lasts(p: Prison, k: StockId): number { const use = k === 'food' ? p.inmates.length * 3 : k === 'goods' ? Math.min(p.inmates.length, p.total('workshop')) * 0.42 + Math.min(p.inmates.length, p.total('laundry')) * 0.25 + 0.5 : Math.max(1, (p.load.need - supply(p).sun) / 10 * 24 * 0.7); return p[k] / Math.max(0.5, use); }
export const coming = (p: Prison) => !p.spell('closed');
function truck(p: Prison): void {
  const s = SUPPLIERS[p.supplier]; if (!coming(p) || p.rand() < s.late) { if (coming(p)) p.tell('books', `The truck from ${s.name} did not come today.`, lasts(p, 'food') < 2); return; }
  let load = 0; for (const k of Object.keys(STOCKS) as StockId[]) { const want = room4(p, k) * [0.45, 0.75, 1][p.order] - p[k]; if (want <= 0) continue; const n = Math.ceil(want), price = n * STOCKS[k].price * s.price; if (price && !p.sandbox && p.money < price) continue; p[k] += n; p.today.supply -= Math.round(price); load += n; }
  if (!load) return; p.truck = p.t; if (p.check) { const w = nearest(p, p.gate(), (q) => q.type === 'officer' && !q.rest && !q.wing); if (w) w.post = p.t + (p.check === 2 ? 4 : 1) * TICKS; }
  if (!p.trouble || p.day < 1) return; const look = p.has('xray') ? 0.95 : [0, 0.5, 0.92][p.check];
  if (p.rand() < s.risk * (p.spell('deal') || p.spell('driver') ? 1.8 : 1)) {
    const what = p.rand() < 0.45 ? 'pills' : p.rand() < 0.75 ? 'tool' : 'blade', name = { pills: 'pills in the flour', tool: 'a file inside a loaf', blade: 'two blades under the soap' }[what];
    if (p.rand() < look) { p.tell('deputy', `Officers at the gate found ${name}.`, false, p.gate()); p.safety = clamp(p.safety + 1); p.name_ = clamp(p.name_ + 0.3); }
    else { const l = p.inmates.filter((i) => !i.item).sort((a, b) => (b.trait === 'schemer' ? 50 : 0) + b.anger + (b.crew ? 20 : 0) - (a.trait === 'schemer' ? 50 : 0) - a.anger - (a.crew ? 20 : 0)); for (const i of l.slice(0, 2 + Math.floor(p.rand() * 2))) i.item = what as Inmate['item']; }
  }
  const i = p.inmates.find((q) => q.state === 'ok' && !q.held && q.item === 'tool' && (q.anger > 42 || q.trait === 'schemer') && q.room >= 0 && !dark(p, q.room)); // the oldest way out there is
  if (i && !p.has('xray') && p.rand() < [0.16, 0.035, 0][p.check]) p.escaped(i, 'left in the back of the delivery truck');
}

// ── Fires ──────────────────────────────────────────────────────
export function ignite(p: Prison, r: Room, why = 'There is a fire in', x = r.x + Math.floor(p.rand() * r.w), y = r.y + Math.floor(p.rand() * r.h)): void {
  if (!p.trouble || r.type === 'yard' || r.type === 'tower' || p.fires.length > 40 || p.fires.some((f) => f.x === x && f.y === y)) return; const first = !p.fires.length;
  p.fires.push({ room: r.id, x, y, size: 14, fuel: 100 }); if (first) { p.tally.fires = (p.tally.fires ?? 0) + 1; p.quietDays = 0; p.tell('deputy', `${why} ${called(p, r)}!`, true, { x, y }); }
}
export const burning = (p: Prison, room: number) => p.fires.some((f) => f.room === room);
export function callCrew(p: Prison): boolean { if (!p.fires.length || p.engine > p.t - 60 || !p.spend(CREW_COST)) return false; p.engine = p.t + 5; return true; }
function blaze(p: Prison): void {
  if (p.engine === p.t) { const g = p.gate(); for (let k = 0; k < 4; k++) p.guest('fire', { x: g.x, y: g.y }); }
  if (!p.fires.length) return; const wet = p.has('sprinklers') && p.flow > 0.3 && !p.spell('burst'), ext = p.has('extinguishers') ? 2.3 : 1;
  for (const f of [...p.fires]) {
    let put = wet ? 5.5 : 0; for (const w of p.workers) if (!w.away && (w.type === 'officer' || w.type === 'mechanic' || w.room === f.room) && Math.hypot(w.x - f.x, w.y - f.y) < 1.9) put += 2.3 * ext * (0.7 + w.skill / 200); for (const g of p.guests) if (g.kind === 'fire' && Math.hypot(g.x - f.x, g.y - f.y) < 3.2) put += 6;
    f.size = Math.min(100, f.size + 2.6 - put); f.fuel -= f.size / 40; const r = p.room(f.room); if (r) { const was = Math.floor((r.burnt ?? 0) * 8); r.burnt = Math.min(1, (r.burnt ?? 0) + f.size / 100 * 0.05 / tiles(r)); if (Math.floor(r.burnt * 8) !== was) p.changed = true; }
    for (const q of p.inmates) if (f.size > 25 && Math.hypot(q.x - f.x, q.y - f.y) < 1.6) q.health = clamp(q.health - 0.35);
    if (f.size <= 0 || f.fuel <= 0 || !r) { p.fires.splice(p.fires.indexOf(f), 1); continue; }
    if (f.size > 40 && p.rand() < 0.035) { const [dx, dy] = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(p.rand() * 4)], x = f.x + dx, y = f.y + dy, q = p.roomAt(x, y); if (q && (q.id === f.room || p.rand() < 0.3)) ignite(p, q, 'The fire has reached', x, y); }
  }
  if (!p.fires.length) { const l = p.rooms.filter(shut); p.tell('deputy', l.length ? `The fire is out. ${called(p, l[0]).replace(/^t/, 'T').replace(/^c/, 'C')} is closed until it is repaired.` : 'The fire is out.', false); for (const g of p.guests) if (g.kind === 'fire') g.stay = 0; }
}
function sparks(p: Prison): void { // a chance each hour, where there is heat and work
  if (!p.trouble || p.day < 3 || p.fires.length) return;
  for (const r of p.rooms) { if (r.dark || shut(r)) continue; const odds = r.type === 'kitchen' ? 0.0011 : r.type === 'workshop' ? 0.0007 : r.type === 'laundry' ? 0.0006 : r.type === 'plant' ? 0.00015 : 0; if (odds && p.inmates.length && p.rand() < odds * (p.spell('grease') ? 6 : 1)) ignite(p, r); }
}

// ── Tunnels ────────────────────────────────────────────────────
/** A straight way out from a cell wing to the nearest stretch of fence. */
function route(p: Prison, r: Room): number[] {
  const h = HALVES[p.land], a = MID - h, z = MID + h, cx = r.x + (r.w >> 1), cy = r.y + (r.h >> 1), d = [cx - a, z - 1 - cx, cy - a, z - 1 - cy], k = d.indexOf(Math.min(...d)), out: number[] = [], [dx, dy] = [[-1, 0], [1, 0], [0, -1], [0, 1]][k];
  for (let x = cx, y = cy; x >= 0 && y >= 0 && x < S && y < S; x += dx, y += dy) { out.push(y * S + x); if (!p.inside(x, y)) { x += dx; y += dy; if (x >= 0 && y >= 0 && x < S && y < S) out.push(y * S + x); break; } } return out;
}
const willing = (i: Inmate) => !i.held && !i.star && i.sick <= 0 && !i.tells && i.reform < 60 && i.left > 3 * DAY && (i.anger > 30 || i.trait === 'schemer' || i.level === 2);
export function dig(p: Prison, r: Room, crew: Inmate[]): Dig { const d: Dig = { id: p.next++, room: r.id, tiles: route(p, r), done: 0.4, crew: crew.map((i) => i.id), known: false, hinted: false, open: 0 }; p.digs.push(d); p.tally.tunnels = (p.tally.tunnels ?? 0) + 1; return d; }
export const diggers = (p: Prison, d: Dig) => p.inmates.filter((i) => d.crew.includes(i.id));
function night(p: Prison): void {
  for (const i of p.inmates) if (i.item === 'tool' && i.room === i.cell && i.state === 'ok' && p.hourFor(i) === 'sleep' && p.rand() < 0.05) { const r = p.room(i.cell); if (r) { r.hide = Math.min(5, (r.hide ?? 0) + 1); i.item = ''; i.plot = 0; } }
  for (const d of [...p.digs]) {
    const r = p.room(d.room), crew = diggers(p, d).filter((i) => i.state === 'ok' && i.room === d.room && !i.held); if (!r) { p.digs.splice(p.digs.indexOf(d), 1); continue; } d.crew = d.crew.filter((id) => p.inmates.some((i) => i.id === id));
    const watch = p.workers.filter((w) => w.type === 'officer' && w.room === d.room);
    if (watch.length && p.rand() < watch.reduce((s, w) => s + (w.dog ? 2 : 1), 0) * [0, 0.006, 0.018, 0.05][p.rules.search] * [0.5, 1, 2][r.watch] * (0.4 + d.done / d.tiles.length) * (r.dark ? 0 : 1)) { found(p, d, 'Officers have found'); continue; }
    if (!crew.length || p.hourFor(crew[0]) !== 'sleep') continue;
    if (!d.known || !watch.length) d.done += 0.075 * Math.min(4, crew.length) * (1 + 0.12 * (r.hide ?? 0)) * (r.dark ? 1.5 : 1) * (watch.length ? 0.35 : 1) / (p.has('floors') ? 3 : 1) / (p.fence === 2 ? 1.25 : 1);
    if (!d.hinted && d.done > d.tiles.length * 0.45) { d.hinted = true; const farm = p.rooms.some((q) => q.type === 'farm'); p.tell('deputy', farm ? 'There is fresh earth in the farm garden, and it did not come from the garden.' : 'The drains are blocked with earth. Somebody is getting rid of a lot of it.', true); }
    if (d.done >= d.tiles.length) {
      const out = d.tiles[d.tiles.length - 1], go = crew.slice(0, 3); p.digs.splice(p.digs.indexOf(d), 1); r.hide = 0;
      p.tell('deputy', `There is a hole under the fence! ${go.length} ${go.length === 1 ? 'person has' : 'people have'} crawled out from ${called(p, r)}.`, true, { x: out % S, y: (out / S) | 0 });
      go.forEach((i, k) => { i.x = i.px = out % S + (k - 1) * 0.6; i.y = i.py = ((out / S) | 0) + (k % 2) * 0.5; i.room = i.goal = -1; i.item = ''; i.plot = 0; i.state = 'run'; }); p.holes.push(out); if (p.holes.length > 3) p.holes.shift(); p.changed = true;
    }
  }
  if (p.trouble && p.hour === 1 && p.day > 4 && p.digs.length < 2) for (const r of p.rooms) if (r.type === 'cells' && (r.hide ?? 0) > 0 && !p.digs.some((d) => d.room === r.id)) { const l = p.inmates.filter((i) => i.cell === r.id && willing(i)); if (l.length >= 2 && p.rand() < 0.06 * (r.hide ?? 0)) { dig(p, r, l.sort((a, b) => b.anger - a.anger).slice(0, 4)); break; } }
}
export function found(p: Prison, d: Dig, how: string): void {
  const r = p.room(d.room), l = diggers(p, d), at = d.tiles[Math.min(d.tiles.length - 1, Math.floor(d.done))]; p.digs.splice(p.digs.indexOf(d), 1); if (r) r.hide = 0; p.safety = clamp(p.safety + 3); p.name_ = clamp(p.name_ + 1); p.changed = true;
  for (const i of l) { i.anger = clamp(i.anger + 8); i.plot = 0; if (p.rules.answer) i.held = p.rules.answer === 1 ? DAY / 2 : DAY * 2; p.note(i, 'Was caught digging a tunnel.'); }
  p.tell('deputy', `${how} a tunnel under ${called(p, r)}, ${Math.round(d.done / d.tiles.length * 100)}% of the way out. ${l.length ? `${l[0].name}${l.length > 1 ? ` and ${l.length - 1} more` : ''} dug it.` : ''}`, false, { x: at % S, y: (at / S) | 0 });
}
/** Turn a room upside down. Finds almost everything, and nobody thanks you for it. */
export function shake(p: Prison, r: Room): string | null {
  if (r.shaken === p.day || !p.staff('officer')) return null; r.shaken = p.day; const n = p.inmates.filter((i) => i.cell === r.id || i.room === r.id); let got = r.hide ?? 0; r.hide = 0;
  for (const i of n) { i.anger = clamp(i.anger + [5, 7, 11][p.rules.manner]); if (i.item && p.rand() < 0.85) { i.item = ''; i.plot = 0; got++; } } const d = p.digs.find((q) => q.room === r.id); if (d && p.rand() < 0.93) { found(p, d, 'The search turned up'); return 'Officers lifted the floor, and found a tunnel.'; }
  return got ? `Officers found ${got} hidden thing${got === 1 ? '' : 's'}.` : 'Officers turned the room over and found nothing.';
}

// ── After an escape ────────────────────────────────────────────
export function hunt(p: Prison, effort: number): void { for (const l of p.loose) l.rate = Math.max(l.rate, [0.009, 0.026, 0.045][effort] * (effort === 1 && p.total('kennel') ? 1.7 : 1)); }
function chase(p: Prison): void {
  for (const l of [...p.loose]) {
    if (p.rand() < l.rate && p.beds > 0) { p.loose.splice(p.loose.indexOf(l), 1); const i = l.who, g = p.gate(); Object.assign(i, { ...g, px: g.x, py: g.y, state: 'ok', room: -1, goal: -1, spot: -1, cell: -1, foe: -1, item: '', plot: 0, held: DAY * 2, ties: {}, doing: 'Brought back', left: i.left + 5 * DAY }); p.inmates.push(i); p.tally.caught = (p.tally.caught ?? 0) + 1; p.name_ = clamp(p.name_ + 4); p.safety = clamp(p.safety + 5); p.today.bonus += 1500; p.note(i, 'Brought back after an escape.');
      p.tell('inspector', `${i.name} was found ${['asleep in a barn', 'at a bus stop in Brask', 'in a sister\'s attic', 'halfway across the moor, with a blister'][i.id % 4]}, and is back. The state returns half the fine.`); }
    else if (l.until <= p.t) { p.loose.splice(p.loose.indexOf(l), 1); p.name_ = clamp(p.name_ - 2); p.tell('inspector', `The search for ${l.who.name} has been called off.`, true); }
  }
}
/** An inmate who quietly tells the deputy what goes on. */
export function recruit(p: Prison, i: Inmate): boolean { if (i.tells || !p.spend(300)) return false; if (p.rand() < 0.35 + i.reform / 130 - (i.crew ? 0.25 : 0) - i.anger / 300) { i.tells = true; return true; } i.anger = clamp(i.anger + 5); p.note(i, 'Was asked to inform, and refused.'); return false; }
function whispers(p: Prison): void {
  for (const i of p.inmates) if (i.tells && i.state === 'ok') {
    p.today.supply -= 40; const r = p.room(i.cell), d = p.digs.find((q) => q.room === i.cell && !q.known);
    if (d && p.rand() < 0.45) { d.known = true; p.changed = true; p.tell('deputy', `A quiet word from ${i.name}: somebody is digging under ${called(p, r)}.`, true, r); } else if (r?.hide && p.rand() < 0.35) { p.tell('deputy', `A quiet word from ${i.name}: there are ${r.hide} tools hidden in ${called(p, r)}. Search it when you like.`, false, r); }
    if (p.rand() < 0.035) { i.tells = false; i.health = clamp(i.health - 30); i.anger = clamp(i.anger + 20); p.note(i, 'Somebody found out who had been talking.'); p.tell('doctor', `${i.name} was hurt in the night. Somebody found out who had been talking.`, true, i); }
  }
}

// ── Wings ──────────────────────────────────────────────────────
export function newWing(p: Prison, r: Room): Wing { const k = WINGS.findIndex(([n]) => !p.wings.some((w) => w.name === n)), [name, color] = WINGS[Math.max(0, k)], w: Wing = { id: p.next++, name, color, levels: [true, true, true], plan: null }; p.wings.push(w); r.wing = w.id; sort(p); return w; }
export function endWing(p: Prison, w: Wing): void { p.wings.splice(p.wings.indexOf(w), 1); for (const r of p.rooms) if (r.wing === w.id) r.wing = 0; for (const q of p.workers) if (q.wing === w.id) q.wing = 0; sort(p); }
export const takes = (p: Prison, r: Room, level: number) => wingOf(p, r)?.levels[level] ?? true;
/** People in a wing that no longer takes them are moved as soon as a bed is free somewhere that does. */
export function sort(p: Prison): void { p.changed = true; p.plans(); }
/** One risk level behind the doors makes a wing calmer, and so does an officer who knows everybody's name. */
export function calmer(p: Prison, r?: Room): number { const w = wingOf(p, r); if (!w) return 0; return (w.levels.filter(Boolean).length === 1 ? 3 : 0) + (p.workers.some((q) => q.wing === w.id && !q.away) ? 2 : 0); }

// ── The clock ──────────────────────────────────────────────────
export const nearest = (p: Prison, at: { x: number; y: number }, ok: (w: Worker) => boolean): Worker | undefined => p.workers.filter((w) => !w.away && ok(w)).sort((a, b) => dist(a, at) - dist(b, at))[0];
const dist = (a: Person | { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
export function everyTick(p: Prison): void {
  blaze(p); for (const r of p.rooms) if (r.fuse) { r.fuse = Math.max(0, r.fuse - 1); if (!r.fuse) { if (r.wear) r.wear = Math.min(r.wear, 45); power(p); } }
  if (p.riot && p.t % 6 === 0) for (const r of p.rooms) if (!burning(p, r.id) && p.rand() < 0.008 * p.inmates.filter((i) => i.state === 'riot' && i.room === r.id).length ** 0.5) ignite(p, r, 'Rioters have set fire to');
}
export function everyHour(p: Prison): void {
  faults(p); power(p); sparks(p); night(p); chase(p); if (p.hour === 10) truck(p); if (p.hour === 15) whispers(p);
  const n = p.inmates.length; if (n) { const busy = p.rooms.filter((r) => !shut(r)); for (const i of p.inmates) { const t = p.room(i.room)?.type; if (t === 'workshop') p.goods -= 0.06; else if (t === 'laundry') p.goods -= 0.04; else if (t === 'clinic') p.goods -= 0.1; } if (!busy.length) p.goods = Math.max(0, p.goods); } p.goods = Math.max(0, p.goods);
}
/** A mechanic's day: broken things first, then burned rooms, then looking after the machines. */
export function job(p: Prison): Room | undefined { const l = p.rooms.filter((r) => r.doors.length && !burning(p, r.id)); return l.find((r) => r.fuse && (r.type === 'plant' || r.type === 'pump')) ?? l.find((r) => r.fuse) ?? l.filter((r) => (r.burnt ?? 0) > 0.01).sort((a, b) => (b.burnt ?? 0) - (a.burnt ?? 0))[0] ?? l.filter((r) => (r.wear ?? 0) > 20).sort((a, b) => (b.wear ?? 0) - (a.wear ?? 0))[0]; }
export function tinker(p: Prison, w: Worker, r: Room): void { const k = 0.7 + w.skill / 120; if (r.fuse) { r.fuse = Math.max(0, r.fuse - 9 * k); if (r.fuse < 1) { r.fuse = 0; if (r.wear) r.wear = 15; power(p); p.tell('deputy', `${w.name} has mended ${called(p, r)}.`); } } else if (r.burnt) { const was = shut(r); r.burnt = Math.max(0, r.burnt - 0.012 * k / Math.sqrt(tiles(r))); if (was !== shut(r) || !r.burnt) { p.changed = true; if (was) p.tell('deputy', `${called(p, r).replace(/^t/, 'T').replace(/^c/, 'C')} is open again.`); } } else if (r.wear) r.wear = Math.max(0, r.wear - 0.25 * k); }
/** What needs attention, in plain words. */
export function woes(p: Prison): string[] {
  const o: string[] = [], n = p.inmates.length, k = peak(p), s = supply(p), burnt = p.rooms.find(shut), broken = p.rooms.find((r) => r.fuse);
  if (p.fires.length) o.push('A room is on fire. Call the fire crew.'); if (n && lasts(p, 'food') < 1) o.push('There is less than a day of food left. A storeroom keeps more.');
  for (const d of p.digs) if (d.known) o.push(`Somebody is digging under ${called(p, p.room(d.room))}. Tap the room and search it.`);
  if (burnt) o.push(`Fire has closed ${called(p, burnt)}. Pay for repairs, or have a mechanic mend it.`); if (broken) o.push(broken.type === 'plant' ? 'The generators are broken.' : broken.type === 'pump' ? 'The pumps are broken.' : `There is no power in ${called(p, broken)} until the fuse is mended.`);
  if (k.power > s.line + s.own + s.sun) o.push(`At ${k.at}:00 you use more power than you have, so rooms go dark. See Supply.`); if (k.water > s.water) o.push(`There is not enough water at ${k.wet}:00. See Supply.`);
  if (p.rooms.some((r) => r.type === 'plant') && p.fuel < 5) o.push('The generators have no fuel.'); if (p.rooms.some((r) => (r.type === 'plant' || r.type === 'pump') && (r.wear ?? 0) > 60)) o.push('Generators or pumps are badly worn. A mechanic would look after them.');
  if (p.wings.length) { const m = p.inmates.filter((i) => { const r = p.room(i.cell); return r && !takes(p, r, i.level); }).length; if (m) o.push(`${m} ${m === 1 ? 'person is' : 'people are'} in a wing that is not meant for them. No other wing has a free bed.`); for (let l = 0; l < 3; l++) if (p.inmates.some((i) => i.level === l) && !p.rooms.some((r) => r.type === 'cells' && takes(p, r, l))) o.push(`No wing takes ${LEVELS[l].name.toLowerCase()} inmates.`); }
  return o;
}
/** A prison from before all this: mains big enough for what is already there, and full shelves. */
export function moveIn(p: Prison): void { const k = peak(p), fit = (list: number[], v: number) => { const n = list.findIndex((c) => c >= v * 1.12); return n < 0 ? list.length - 1 : n; }; p.mains = [fit(MAINS.power, k.power), fit(MAINS.water, k.water)]; stock(p); }
export function stock(p: Prison): void { p.food = room4(p, 'food'); p.goods = room4(p, 'goods'); p.fuel = room4(p, 'fuel'); }
export const checkName = (p: Prison) => CHECKS[p.check][0];
