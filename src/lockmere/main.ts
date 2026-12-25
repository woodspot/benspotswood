// Lockmere: the page. Building, people, rules, contracts and money sheets, saving and the clock.
import { CREWS, FENCES, HOURS, LAND_COST, LEVELS, MID, PATH_COST, PRODUCTS, RETOOL, ROOMS, RULES, S, SEASONS, SITE_BUILT, SITE_COST, SITES, STAFF, TICKS, TRAITS, UPGRADES, type Hour, type ProductId, type RoomId, type StaffId } from './data';
import { NEEDS, Prison, type Inmate, type Person, type Room, type Worker } from './sim';
import { Model, type Ghost, type View } from './render';
import { Company } from './company';
import { describe } from './stories';
import { SCENARIOS, empty, judge, ready } from './sites';
import { hasMusic, hum, isMuted, play, setMusic, setMuted, unlock } from './sound';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const num = (n: number) => Math.round(n).toLocaleString('en-US'), esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const SLOTS = 4, slotKey = (n: number) => (n ? `lockmere.save.${n + 1}` : 'lockmere.save'), DONE = 'lockmere.done', SEEN = 'lockmere.seen';
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, write = (k: string, v: string) => { try { localStorage.setItem(k, v); return true; } catch { return false; } };
const done = new Set<string>(JSON.parse(read(DONE) ?? '[]'));
type Tool = 'move' | 'path' | 'clear' | 'shift' | 'route' | RoomId;
let jail = ready(5), playing = false, speed = 0, last = 0, owed = 0, tool: Tool = 'move', group = 'Move', heard = 0, noSave = false, held = 0;
let pick: { person?: Person; room?: Room } = {}, ghost: Ghost | null = null, start: [number, number] | null = null, end: [number, number] = [0, 0];
let co = new Company([jail]), slot = Math.max(0, Math.min(SLOTS - 1, +(read('lockmere.slot') ?? 0) || 0)), view: View = '', follow: Person | null = null, moving: { r: Room; w: number; h: number } | null = null, route: number[] = [], pops = read('lockmere.pops') !== '0', asked = 0;
const model = new Model($<HTMLCanvasElement>('map'));

// ── Tools ──────────────────────────────────────────────────────
const GROUPS: [string, Tool[]][] = [['Move', []], ['Paths', ['path', 'clear']], ['Living', ['cells', 'canteen', 'kitchen', 'showers', 'yard']], ['Purpose', ['workshop', 'classroom', 'library', 'counsel', 'clinic', 'visiting', 'chapel', 'gym', 'laundry', 'farm']], ['Security', ['reception', 'staff', 'quiet', 'tower', 'kennel', 'armory', 'route']], ['Land', []]];
function setTool(t: Tool, g = group): void {
  tool = t; group = g; ghost = null; start = null; $('tag').hidden = true; if (t !== 'shift') moving = null; if (t !== 'route') route = []; bar_();
  $('groups').innerHTML = GROUPS.map(([n]) => `<button data-g="${n}" class="${n === g ? 'on' : ''}">${n}</button>`).join('');
  $('items').innerHTML = (GROUPS.find(([n]) => n === g)?.[1] ?? []).map((id) => { const r = id in ROOMS ? ROOMS[id as RoomId] : null; return `<button data-t="${id}" class="${id === t ? 'on' : ''}">${r ? `<i class="sw" style="background:${r.floor}"></i>${r.name}<small>${r.cost} a tile</small>` : id === 'path' ? `Path<small>${PATH_COST} a tile</small>` : id === 'route' ? 'Patrol route<small>Free</small>' : 'Remove<small>30% back on rooms</small>'}</button>`; }).join('');
}
$('groups').onclick = (e) => { const g = (e.target as HTMLElement).closest('button')?.dataset.g; if (!g) return; play.tap(); if (g === 'Land') { landSheet(); return; } setTool(g === 'Move' ? 'move' : GROUPS.find(([n]) => n === g)![1][0], g); hint(); };
$('items').onclick = (e) => { const t = (e.target as HTMLElement).closest('button')?.dataset.t as Tool | undefined; if (t) { play.tap(); setTool(t); hint(); } };
function hint(): void { if (tool in ROOMS) { const r = ROOMS[tool as RoomId]; say(`${r.about} Drag out at least ${r.min[0]} by ${r.min[1]}, touching a path.`); } else if (tool === 'path') say('Drag a line. Rooms open a door onto any path beside them.'); else if (tool === 'route') say('Tap rooms and paths in the order an officer should walk them, then press Done.'); }

// ── The strip for moving a room or drawing a patrol ────────────
function bar_(): void {
  const el = $('bar'); el.hidden = tool !== 'shift' && tool !== 'route';
  if (tool === 'shift' && moving) { el.innerHTML = `<b>Moving the ${ROOMS[moving.r.type].name.toLowerCase()}.</b> Tap or drag to its new place.<button id="b-turn">Turn</button><button id="b-stop">Cancel</button>`; on('b-turn', () => { [moving!.w, moving!.h] = [moving!.h, moving!.w]; if (ghost) { end = [ghost.x + (moving!.w >> 1), ghost.y + (moving!.h >> 1)]; } bar_(); }); on('b-stop', () => setTool('move', 'Move')); }
  else if (tool === 'route') { el.innerHTML = `<b>Patrol: ${route.length} stop${route.length === 1 ? '' : 's'}</b><button id="b-done" class="on" ${route.length < 2 ? 'disabled' : ''}>Done</button><button id="b-back" ${route.length ? '' : 'disabled'}>Remove last</button><button id="b-stop">Cancel</button>`; on('b-done', saveRoute); on('b-back', () => { route.pop(); bar_(); }); on('b-stop', () => setTool('move', 'Move')); }
}
function saveRoute(): void {
  const b = { id: jail.next++, name: `Patrol ${jail.beats.length + 1}`, stops: [...route] }; jail.beats.push(b); const w = jail.workers.filter((q) => q.type === 'officer' && !jail.beats.some((k) => k.id === q.beat))[0]; if (w) { w.beat = b.id; w.leg = 0; w.busy = 0; }
  setTool('move', 'Move'); keep(); play.build(); say(w ? `${w.name} now walks ${b.name}. Change who does in Staff.` : `${b.name} is ready. Hire an officer to walk it.`);
}
function undo(): void { if (jail.undo()) { play.build(); pick = {}; card(); keep(); hud(); } else { play.no(); say(jail.undos ? 'You cannot afford to undo that.' : 'Nothing to undo.'); } }
$('undo').onclick = () => { unlock(); undo(); };

// ── Placing things ─────────────────────────────────────────────
function line(a: [number, number], b: [number, number]): [number, number][] {
  const o: [number, number][] = [], wide = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]), c: [number, number] = wide ? [b[0], a[1]] : [a[0], b[1]];
  for (const [p, q] of [[a, c], [c, b]]) { const n = Math.max(Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1])); for (let k = 0; k <= n; k++) o.push([p[0] + Math.sign(q[0] - p[0]) * k, p[1] + Math.sign(q[1] - p[1]) * k]); } return o;
}
function box(): [number, number, number, number] { if (tool === 'shift' && moving) return [end[0] - (moving.w >> 1), end[1] - (moving.h >> 1), moving.w, moving.h]; const a = start!, x = Math.min(a[0], end[0]), y = Math.min(a[1], end[1]); return tool === 'tower' ? [end[0], end[1], 2, 2] : [x, y, Math.abs(end[0] - a[0]) + 1, Math.abs(end[1] - a[1]) + 1]; }
const near = (x: number, y: number, w: number, h: number) => { for (let i = x; i < x + w; i++) if (jail.path[(y - 1) * S + i] || jail.path[(y + h) * S + i]) return true; for (let j = y; j < y + h; j++) if (jail.path[j * S + x - 1] || jail.path[j * S + x + w]) return true; return false; };
function aim(cx: number, cy: number): void {
  const tag = $('tag'); let text: string;
  if (tool === 'route') return;
  if (tool === 'shift' && moving) { const [x, y, w, h] = box(), c = jail.checkMove(moving.r, x, y, w, h), poor = !jail.sandbox && c.cost > jail.money; ghost = { x, y, w, h, ok: !c.why && !poor }; text = c.why ?? (poor ? `${num(c.cost)}: too much` : `Move here for ${num(c.cost)}${near(x, y, w, h) || moving.r.type === 'tower' ? '' : ' · no path beside it yet'}`); }
  else  if (tool === 'path' || tool === 'clear') {
    const b = line(start!, end), xs = b.map((q) => q[0]), ys = b.map((q) => q[1]); const n = b.filter(([x, y]) => jail.inside(x, y) && !jail.path[y * S + x] && !jail.roomAt(x, y)).length;
    ghost = tool === 'clear' ? { x: end[0], y: end[1], w: 1, h: 1, ok: false } : { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs) + 1, h: Math.max(...ys) - Math.min(...ys) + 1, ok: n > 0 };
    text = tool === 'clear' ? (jail.roomAt(...end) ? `Remove ${ROOMS[jail.roomAt(...end)!.type].name}` : 'Remove path') : `${num(new Set(b.map(String)).size * PATH_COST)}`;
  } else {
    const [x, y, w, h] = box(), c = jail.checkRoom(tool as RoomId, x, y, w, h), q = ROOMS[tool as RoomId], poor = !jail.sandbox && c.cost > jail.money;
    ghost = { x, y, w, h, ok: !c.why && !poor }; text = c.why ? `${w} × ${h}: ${c.why}` : poor ? `${num(c.cost)}: too much` : `${w} × ${h} · ${num(c.cost)} · ${Math.max(1, Math.floor(w * h / q.per))} ${q.unit}${near(x, y, w, h) || tool === 'tower' ? '' : ' · no path beside it yet'}`;
  }
  tag.hidden = false; tag.textContent = text; tag.style.left = `${Math.max(120, Math.min(innerWidth - 120, cx))}px`; tag.style.top = `${Math.max(130, cy)}px`;
}
function commit(): void {
  $('tag').hidden = true; let ok = false;
  if (tool === 'route') { const [x, y] = end, i = y * S + x; start = null; if (jail.inside(x, y) && (jail.path[i] || (jail.roomAt(x, y) && jail.roomAt(x, y)!.type !== 'tower')) && route.length < 12) { route.push(i); play.tap(); } else play.no(); bar_(); return; }
  if (tool === 'shift' && moving) { jail.mark(); const done_ = jail.marked(jail.moveRoom(moving.r, ...box())); ghost = null; start = null; if (done_) { play.build(); pick = { room: moving.r }; setTool('move', 'Move'); card(); keep(); hud(); } else play.no(); return; }
  jail.mark();
  if (tool === 'path') { for (const [x, y] of line(start!, end)) ok = jail.addPath(x, y) || ok; if (ok) jail.relink(); }
  else if (tool === 'clear') { const r = jail.roomAt(...end); if (r) confirmClear(r); else ok = jail.remove(...end); }
  else ok = !!jail.addRoom(tool as RoomId, ...box()); jail.marked(ok);
  ghost = null; start = null; if (ok) { play.build(); keep(); hud(); } else if (tool !== 'clear') play.no();
}
function confirmClear(r: Room): void { open(`<h2>Remove this ${ROOMS[r.type].name.toLowerCase()}?</h2><p>You get ${num(ROOMS[r.type].cost * r.w * r.h * 0.3)} back.</p><div class="row"><button id="yes" class="on">Remove it</button><button id="no">Keep it</button></div>`); on('yes', () => { jail.mark(); jail.marked(jail.remove(r.x, r.y)); pick = {}; card(); keep(); close(); }); on('no', close); }

// ── Pointer and keys ───────────────────────────────────────────
const map = $('map'), hands = new Map<number, { x: number; y: number }>(); let mode: '' | 'pan' | 'build' | 'pinch' = '', moved = 0, gap = 1;
map.oncontextmenu = (e) => e.preventDefault();
map.onpointerdown = (e) => {
  unlock(); map.setPointerCapture(e.pointerId); hands.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (hands.size === 2) { mode = 'pinch'; ghost = null; start = null; $('tag').hidden = true; const [p, q] = [...hands.values()]; gap = Math.hypot(p.x - q.x, p.y - q.y); return; } if (hands.size > 1) return;
  moved = 0; if (tool === 'move' || e.button) { mode = 'pan'; return; } follow_(null); mode = 'build'; start = end = model.toTile(e.clientX, e.clientY); aim(e.clientX, e.clientY);
};
map.onpointermove = (e) => {
  const h = hands.get(e.pointerId); if (!h) return; const ox = h.x, oy = h.y; moved += Math.abs(e.clientX - ox) + Math.abs(e.clientY - oy); const mid = () => { const [p, q] = [...hands.values()]; return [(p.x + q.x) / 2, (p.y + q.y) / 2] as const; }, was = mode === 'pinch' && hands.size > 1 ? mid() : null; h.x = e.clientX; h.y = e.clientY;
  if (was) { const to = mid(), [p, q] = [...hands.values()], g = Math.hypot(p.x - q.x, p.y - q.y); model.drag(...was, ...to); model.zoom(g / Math.max(1, gap), ...to); gap = g; }
  else if (mode === 'pan') { if (moved > 8) follow_(null); model.drag(ox, oy, e.clientX, e.clientY); } else if (mode === 'build' && start) { end = model.toTile(e.clientX, e.clientY); aim(e.clientX, e.clientY); }
};
map.onpointerup = (e) => { hands.delete(e.pointerId); if (mode === 'build' && start) commit(); else if (mode === 'pan' && moved < 8) { if (e.button && tool !== 'move') setTool('move', 'Move'); else choose(e.clientX, e.clientY); } if (!hands.size || mode !== 'pinch') mode = ''; };
map.onpointercancel = (e) => { hands.delete(e.pointerId); mode = ''; ghost = null; start = null; $('tag').hidden = true; };
map.addEventListener('wheel', (e) => { e.preventDefault(); model.zoom(Math.exp(-e.deltaY * 0.0012), e.clientX, e.clientY); }, { passive: false });
const keys = new Set<string>();
onkeydown = (e) => { if ((e.target as HTMLElement).tagName === 'INPUT' || !playing) return; const k = e.key.toLowerCase(); if (k === 'z' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if ($('sheet').hidden) undo(); return; } if (!$('sheet').hidden) { if (k === 'escape') close(); return; } if (k === ' ') { e.preventDefault(); setSpeed(speed ? 0 : 1); } else if ('123'.includes(k)) setSpeed(+k); else if (k === 'escape') { setTool('move', 'Move'); pick = {}; card(); } else if (k === 'f' && pick.person) follow_(follow ? null : pick.person); else { if ('wasd'.includes(k) || k.startsWith('arrow')) follow_(null); keys.add(k); } };
function follow_(p: Person | null): void { if (follow === p) return; follow = p; if (p) model.cam.z = Math.max(model.cam.z, 2.3); if (!$('card').hidden) card(); }
onkeyup = (e) => keys.delete(e.key.toLowerCase()); onblur = () => keys.clear();

// ── Cards for a person or a room ───────────────────────────────
function choose(cx: number, cy: number): void {
  let best: Person | undefined, bd = 20; for (const p of [...jail.inmates, ...jail.workers.filter((w) => !w.away)]) { const [x, y] = model.whereIs(p), d = Math.hypot(x - cx, y - cy); if (d < bd) { bd = d; best = p; } }
  const r = jail.roomAt(...model.toTile(cx, cy)); pick = best ? { person: best } : r ? { room: r } : {}; if (follow && pick.person !== follow) follow = pick.person ?? null; card();
}
const stay = () => `<div class="opts" style="margin-top:8px"><button id="c-follow" class="${follow && follow === pick.person ? 'on' : ''}">${follow && follow === pick.person ? 'Following' : 'Follow'}</button></div>`;
const bar = (n: string, v: number, bad = true) => `<div class="need">${n}<div><u style="width:${v}%;background:${(bad ? v : 100 - v) > 65 ? '#b5402e' : (bad ? v : 100 - v) > 40 ? '#d39a3a' : '#3f8a6e'}"></u></div></div>`;
const LABEL = { food: 'Hunger', rest: 'Tiredness', clean: 'Unwashed', air: 'Cooped up', company: 'Loneliness', family: 'Homesick' };
let cardWas = '', touching = false;
$('card').onpointerdown = () => { touching = true; }; addEventListener('pointerup', () => { setTimeout(() => { touching = false; }); }); addEventListener('pointercancel', () => { touching = false; });
const links = (i: Inmate, good: boolean) => { const l = Object.entries(i.ties).filter(([, v]) => (good ? v >= 50 : v <= -50)).map(([id]) => jail.inmates.find((q) => q.id === +id)).filter((q): q is Inmate => !!q); return l.length ? `<p>${good ? 'Friends' : 'Enemies'}: ${l.map((q) => `<button class="link" data-who="${q.id}">${esc(q.name)}</button>`).join(', ')}</p>` : ''; };
function card(live = false): void {
  if (live && touching) return; // leave the buttons alone while one is being pressed
  const el = $('card'), p = pick.person, r = pick.room; el.hidden = !p && !r; if (!p && !r) return; let h = '<button class="x" aria-label="Close">✕</button>';
  if (p && 'needs' in p) {
    const i = p as Inmate; if (!jail.inmates.includes(i)) { pick = {}; el.hidden = true; return; }
    h += `<h3>${esc(i.name)}</h3><p>${LEVELS[i.level].name}, ${Math.max(0, Math.ceil(i.left / 288))} days left${i.star ? ', famous' : ''}${i.crew ? `, runs with ${CREWS[i.crew]}` : ''}.<br>${i.state === 'fight' ? '<b class="bad">Fighting</b>' : i.state === 'riot' ? '<b class="bad">Rioting</b>' : i.state === 'run' ? '<b class="bad">Escaping</b>' : i.doing}${i.habit > 25 ? ' · addiction' : ''}${i.sick > 0 ? ' · flu' : ''}</p><p><b>${TRAITS[i.trait][0]}</b>, ${TRAITS[i.trait][1]}. Once a ${i.was}. Hopes to ${i.hope}.</p>${links(i, true)}${links(i, false)}${bar('Anger', i.anger)}${bar('Health', i.health, false)}${NEEDS.map((k) => bar(LABEL[k], i.needs[k])).join('')}${bar('Readiness', i.reform, false)}<p><small>Readiness is how likely they are to stay out after release.</small></p>${i.log.length ? `<ul>${i.log.slice(0, 4).map(([t, q]) => `<li><small>Day ${Math.floor(t / 288) + 1}.</small> ${esc(q)}</li>`).join('')}</ul>` : ''}${stay()}`;
  } else if (p) { const w = p as Worker; if (!jail.workers.includes(w)) { pick = {}; el.hidden = true; return; } h += `<h3>${esc(w.name)}</h3><p>${STAFF[w.type].name}, paid ${num(STAFF[w.type].wage * jail.wage)} a day.${w.type === 'officer' ? ` ${w.rest ? 'Taking a break' : jail.beats.find((b) => b.id === w.beat) ? `Walking ${jail.beats.find((b) => b.id === w.beat)!.name}` : 'On duty'}${w.dog ? ', with a dog' : ''}.` : ''}</p>${bar('Skill', w.skill, false)}${w.type === 'officer' ? bar('Tiredness', w.tired) : ''}${stay()}`; }
  else { const q = ROOMS[r!.type], n = jail.inmates.filter((i) => i.room === r!.id).length, off = jail.workers.filter((w) => w.room === r!.id && w.type === 'officer').length; h += `<h3>${q.name}</h3><p>${q.about}</p><p>${r!.w} by ${r!.h}, ${jail.places(r!)} ${q.unit}. ${n} inmates and ${off} officers here now. Costs ${num(q.upkeep * r!.w * r!.h)} a day.</p>${r!.doors.length || r!.type === 'tower' ? '' : '<p class="bad">No path beside it, so nobody can get in.</p>'}${q.needs && !jail.staff(q.needs) ? `<p class="bad">Needs a ${STAFF[q.needs].name.toLowerCase()}.</p>` : ''}<div class="opts">${['Light', 'Normal', 'Close'].map((t, k) => `<button data-w="${k}" class="${r!.watch === k ? 'on' : ''}">${t}</button>`).join('')}</div><small>How closely officers watch this room</small>${r!.type === 'workshop' ? `<p style="margin-top:9px"><b>Makes</b></p><div class="grow">${(Object.keys(PRODUCTS) as ProductId[]).map((k) => `<button data-make="${k}" class="${(r!.makes ?? 'plates') === k ? 'on' : ''}">${PRODUCTS[k].name}<br><small>${Math.round(jail.market[k] * PRODUCTS[k].worth * 100)}% of standard price</small></button>`).join('')}</div><small>${PRODUCTS[r!.makes ?? 'plates'].about}. Changing over costs ${RETOOL}.</small>` : ''}<div class="opts" style="margin-top:9px"><button id="c-move">Move this room</button></div>${r!.type === 'tower' ? '' : `<p style="margin-top:9px"><b>Expand</b></p><div class="grow">${[[2, '↖'], [0, '↗'], [1, '↙'], [3, '↘']].map(([s, a]) => { const c = jail.checkGrow(r!, s as number), poor = !jail.sandbox && c.cost > jail.money; return `<button data-grow="${s}" ${c.why || poor ? 'disabled' : ''}>${a} <small>${c.why ?? (poor ? `${num(c.cost)}: too much` : num(c.cost))}</small></button>`; }).join('')}</div>`}`; }
  if (live && h === cardWas) return; cardWas = h;
  el.innerHTML = h; el.querySelectorAll<HTMLElement>('[data-grow]').forEach((b) => (b.onclick = () => { jail.mark(); if (jail.marked(jail.grow(r!, +b.dataset.grow!))) { play.build(); keep(); hud(); } else play.no(); card(); }));
  el.querySelectorAll<HTMLElement>('[data-who]').forEach((b) => (b.onclick = () => { const q = jail.inmates.find((i) => i.id === +b.dataset.who!); if (q) { pick = { person: q }; if (follow) follow = q; else model.look(q.x, q.y); play.tap(); card(); } }));
  el.querySelectorAll<HTMLElement>('[data-make]').forEach((b) => (b.onclick = () => { if (jail.retool(r!, b.dataset.make as ProductId)) play.build(); else play.no(); card(); hud(); }));
  on('c-follow', () => follow_(follow === pick.person ? null : pick.person ?? null)); on('c-move', () => { const q = r!; pick = {}; card(); setTool('shift', 'Move'); moving = { r: q, w: q.w, h: q.h }; bar_(); });
  el.querySelector<HTMLElement>('.x')!.onclick = () => { pick = {}; follow = null; card(); }; el.querySelectorAll<HTMLElement>('[data-w]').forEach((b) => (b.onclick = () => { r!.watch = +b.dataset.w!; play.tap(); card(); }));
}

// ── Top strip and notes ────────────────────────────────────────
const SP = ['❚❚', '▶', '▶▶', '▶▶▶'];
function setSpeed(n: number): void { speed = n; $('speed').innerHTML = SP.map((s, k) => `<button data-s="${k}" class="${k === n ? 'on' : ''}" aria-label="${['Pause', 'Slow', 'Quick', 'Fast'][k]}">${s}</button>`).join(''); }
$('speed').onclick = (e) => { const s = (e.target as HTMLElement).closest('button')?.dataset.s; if (s) { unlock(); play.tap(); setSpeed(+s); } };
function hud(): void {
  const p = jail, b = p.budget(); $('clock').textContent = `Day ${p.day + 1}, ${String(p.hour).padStart(2, '0')}:${String(Math.floor(p.t % TICKS / 3) * 15).padStart(2, '0')}`; $('now').textContent = `${p.lockdown ? 'Lockdown' : HOURS[p.plan[0][p.hour]].name}, ${SEASONS[p.season].toLowerCase()}`; $('undo').hidden = !p.undos; const waiting = co.sites.flatMap((q) => q.asks.map((a) => [q, a] as const)), pill = $('ask'); pill.hidden = !waiting.length || !!p.riot; if (waiting.length) { const [q, a] = waiting[0]; pill.innerHTML = `<b>${describe(q, a).title}</b>${co.sites.length > 1 ? ` at ${esc(q.name)}` : ''}<small>Decide within ${Math.max(1, Math.ceil((a.until - q.t) / TICKS))} hours${waiting.length > 1 ? `, and ${waiting.length - 1} more` : ''}</small>`; }
  $('money').textContent = p.sandbox ? '$ ∞' : `$${num(p.money)}`; $('money').className = p.money < 0 ? 'bad' : ''; $('flow').textContent = `${b >= 0 ? '+' : '−'}${num(Math.abs(b))} yesterday`; $('flow').className = b < 0 ? 'bad' : 'good';
  $('count').textContent = `${p.inmates.length} inmates`; $('beds').textContent = `${p.beds} beds, ${p.staff('officer')} officers`;
  const g = (n: string, v: number, bad = false) => `<div class="gauge"><div aria-label="${n} ${Math.round(v)}"><u style="width:${v}%;background:${(bad ? 100 - v : v) > 60 ? '#6cc0a0' : (bad ? 100 - v : v) > 40 ? '#e0a83c' : '#e06a50'}"></u></div>${n}</div>`; $('gauges').innerHTML = g('Anger', p.anger, true) + g('Care', p.care) + g('Safety', p.safety) + g('Name', p.name_);
  $('badge').hidden = !p.offers.length; $('badge').textContent = String(p.offers.length);
  const s = SCENARIOS.find((q) => q.id === p.scenario), el = $('goal'); el.hidden = !s; if (s) el.innerHTML = `<b>${s.name}</b><br>${s.goal}<br><b>${s.progress(p)}</b><br>${Math.max(0, s.days - p.day)} days left`;
  const a = $('alarm'), want = p.riot ? 'riot' : p.lockdown ? 'lock' : ''; if (a.dataset.k !== want) { a.dataset.k = want; a.hidden = !want; a.innerHTML = want === 'riot' ? '<b>Riot!</b><button id="a-lock">Lockdown on/off</button><button id="a-state">Call the state (4,000)</button>' : '<b>Lockdown.</b> Everyone stays in the cells.<button id="a-lock">End it</button>'; on('a-lock', () => { jail.lockdown = !jail.lockdown; hud(); }); on('a-state', () => { if (!jail.callState()) say('You cannot afford that.'); hud(); }); }
}
const FACES = { deputy: 'Ansa Broom, deputy', books: 'Felix Underhay, books', doctor: 'Dr. Mabry Quill', inspector: 'Thora Vance, inspector' };
const stamp = (t: number) => `Day ${Math.floor(t / 288) + 1}, ${String(Math.floor(t / TICKS) % 24).padStart(2, '0')}:00`;
function say(text: string, bad = false, at?: [number, number]): void { const el = document.createElement('button'); el.textContent = text; if (bad) el.className = 'bad'; el.onclick = () => { if (at) model.look(...at); el.remove(); }; const b = $('toast'); b.append(el); while (b.children.length > 2) b.firstChild!.remove(); setTimeout(() => el.remove(), 7000); }
const quiet = new Set<number>();
function gossip(): void {
  const wait = co.sites.flatMap((q) => q.asks.map((a) => a.id * 10 + q.place)).find((k) => k > 0 && k !== asked && !quiet.has(k)); if (wait !== undefined && tool === 'move') { quiet.add(wait); asked = wait; play.news(); if (pops && speed < 3) { askSheet(); return; } }
  for (const q of co.sites) if (q !== jail) for (const m of q.news) if (m.t > heard && /riot|escaped|overdrawn|covered/.test(m.text)) say(`${q.name}: ${m.text}`, true);
  const n = jail.news.filter((q) => q.t > heard); if (!n.length) return; heard = jail.t; say(`${FACES[n[0].who]}: ${n[0].text}`, n[0].bad, n[0].at); if (n.some((q) => /riot|heading for/.test(q.text))) { play.alarm(); if (speed > 1) setSpeed(1); } else if (n[0].bad) play.bad(); else play.news(); }

// ── Sheets ─────────────────────────────────────────────────────
function open(html: string): void { if ($('sheet').hidden) { held = speed; setSpeed(0); } $('sheet').hidden = false; $('page').innerHTML = html; $('page').scrollTop = 0; }
function close(): void { if (!playing) return; $('sheet').hidden = true; setSpeed(held); hud(); }
$('sheet').onclick = (e) => { if (e.target === $('sheet')) close(); };
function on(id: string, f: () => void): void { const el = document.getElementById(id); if (el) el.onclick = () => { unlock(); play.tap(); f(); }; }
const each = (sel: string, f: (d: DOMStringMap) => void) => $('page').querySelectorAll<HTMLElement>(sel).forEach((el) => (el.onclick = () => { play.tap(); f(el.dataset); }));
const again = (f: () => void) => { const y = $('page').scrollTop; f(); $('page').scrollTop = y; }, OK = '<div class="row"><button id="ok" class="on">Done</button></div>';
const SHEETS: Record<string, () => void> = {
  contracts() {
    const p = jail; open(`<h2>Intake</h2><p>Counties pay you by the day for each person you hold. You have <b>${p.spare}</b> free beds.</p>${p.coming.map((o) => `<div class="item"><span>${o.n} from ${o.from}<small>${LEVELS[o.level].name}, arriving at 8:00</small></span></div>`).join('')}${p.offers.map((o) => `<div class="item"><span><b>${o.n} people, ${LEVELS[o.level].name.toLowerCase()}</b><small>${o.from} · about ${LEVELS[o.level].pay} a day each · ${num(o.bonus)} on arrival · offer ends day ${o.until + 1}</small></span><span><button data-id="${o.id}" ${o.n > p.spare ? 'disabled' : ''}>Accept</button></span></div>`).join('') || '<p>No offers today. A better name brings more.</p>'}${OK}`);
    each('[data-id]', (d) => { p.accept(+d.id!); again(SHEETS.contracts); }); on('ok', close);
  },
  staff() {
    const p = jail; open(`<h2>Staff</h2>${(Object.keys(STAFF) as StaffId[]).map((k) => `<div class="item"><span><b>${STAFF[k].name}</b><small>${STAFF[k].about} ${STAFF[k].wage} a day, ${STAFF[k].hire} to hire.</small></span><span><button data-f="${k}" aria-label="Let one go">−</button><b>${p.roster(k)}</b><button data-h="${k}" aria-label="Hire one">+</button></span></div>`).join('')}${p.workers.length ? `<h3>Everybody</h3><p>People get better with time. A two-day course costs 400 and helps a lot. Officers tire on duty and recover in the staff room.</p>${[...p.workers].sort((a, b) => Object.keys(STAFF).indexOf(a.type) - Object.keys(STAFF).indexOf(b.type)).map((w) => `<div class="item"><span><b>${esc(w.name)}</b><small>${STAFF[w.type].name} · skill ${Math.round(w.skill)}${w.type === 'officer' ? ` · ${w.tired > 70 ? 'exhausted' : w.tired > 40 ? 'tired' : 'rested'}` : ''}${w.away ? ` · away ${Math.ceil(w.away / TICKS)} hours` : ''}</small></span><span>${w.type === 'officer' && p.beats.length ? `<select data-beat="${w.id}" aria-label="Patrol for ${esc(w.name)}"><option value="-1">Goes where needed</option>${p.beats.map((b) => `<option value="${b.id}" ${w.beat === b.id ? 'selected' : ''}>${b.name}</option>`).join('')}</select>` : ''}<button data-train="${w.id}" ${w.away || w.skill >= 95 ? 'disabled' : ''}>Course</button><button data-bye="${w.id}" aria-label="Let ${esc(w.name)} go">✕</button></span></div>`).join('')}` : ''}${p.beats.length ? `<h3>Patrols</h3>${p.beats.map((b) => `<div class="item"><span><b>${b.name}</b><small>${b.stops.length} stops, walked by ${p.workers.filter((w) => w.beat === b.id).map((w) => esc(w.name)).join(', ') || 'nobody'}</small></span><span><button data-nob="${b.id}">Remove</button></span></div>`).join('')}` : '<p>Draw patrol routes from Security, below the map.</p>'}<p>Wages come to ${num(-p.forecast().wages)} a day.</p><div class="row"><button id="lock">${p.lockdown ? 'End lockdown' : 'Order a lockdown'}</button><button id="ok" class="on">Done</button></div>`);
    each('[data-h]', (d) => { if (!p.hire(d.h as StaffId)) play.no(); again(SHEETS.staff); }); each('[data-f]', (d) => { p.fire(d.f as StaffId); again(SHEETS.staff); }); const man = (id?: string) => p.workers.find((w) => w.id === +id!)!;
    each('[data-train]', (d) => { if (!p.course(man(d.train))) play.no(); again(SHEETS.staff); }); each('[data-bye]', (d) => { p.dismiss(man(d.bye)); again(SHEETS.staff); }); each('[data-nob]', (d) => { p.beats = p.beats.filter((b) => b.id !== +d.nob!); again(SHEETS.staff); });
    $('page').querySelectorAll<HTMLSelectElement>('[data-beat]').forEach((el) => (el.onchange = () => { const w = man(el.dataset.beat); w.beat = +el.value; w.leg = 0; w.busy = 0; })); on('lock', () => { p.lockdown = !p.lockdown; close(); }); on('ok', close);
  },
  rules() { const p = jail; open(`<h2>Rules</h2>${RULES.map((r) => `<div class="rule"><b>${r.name}</b><div class="opts">${r.options.map(([n], k) => `<button data-r="${r.id}" data-k="${k}" class="${p.rules[r.id] === k ? 'on' : ''}">${n}</button>`).join('')}</div><small>${r.options[p.rules[r.id]][1]}</small></div>`).join('')}${OK}`); each('[data-r]', (d) => { p.rules[d.r as keyof typeof p.rules] = +d.k!; again(SHEETS.rules); }); on('ok', close); },
  plan() { planSheet(0, 'work'); },
  books() {
    const p = jail, y = p.yesterday, rows: [string, number][] = [['Contracts', y.contract], ['Workshops', y.work], ['Arrivals and good releases', y.bonus], ['Wages', y.wages], ['Rooms', y.rooms], ['Meals', y.meals], ['Pay for work', y.pay], ['Fines', y.fines]], t = p.tally;
    open(`<h2>Books</h2><h3>Yesterday</h3><table>${rows.map(([n, v]) => `<tr><td>${n}</td><td class="${v < 0 ? 'bad' : ''}">${num(v)}</td></tr>`).join('')}<tr><td><b>Total</b></td><td><b class="${p.budget() < 0 ? 'bad' : 'good'}">${num(p.budget())}</b></td></tr></table><h3>In the bank</h3><canvas class="graph" id="graph" width="560" height="80"></canvas><h3>So far</h3><p>${t.freed} released, ${t.freed ? Math.round(100 - t.back / t.freed * 100) : 100}% stayed out. ${t.fights} fights, ${t.riots} riots, ${t.escapes} escapes, ${t.deaths} deaths.</p>${OK}`);
    const g = $<HTMLCanvasElement>('graph').getContext('2d')!, d = p.history, hi = Math.max(1, ...d), lo = Math.min(0, ...d); g.strokeStyle = '#2f7a62'; g.lineWidth = 2; g.beginPath(); d.forEach((v, n) => g.lineTo(d.length < 2 ? 0 : n / (d.length - 1) * 556 + 2, 76 - (v - lo) / (hi - lo) * 72)); g.stroke(); on('ok', close);
  },
  news() { const w = jail.worries(); open(`<h2>Report</h2>${jail.asks.length ? '<div class="row"><button id="decide" class="on">A decision is waiting</button></div>' : ''}<h3>What needs attention</h3>${w.length ? `<ul>${w.map((q) => `<li>${q}</li>`).join('')}</ul>` : '<p>Nothing urgent.</p>'}<h3>Lately</h3>${jail.news.map((n) => `<div class="item"><span><small>${stamp(n.t)} · ${FACES[n.who]}</small>${esc(n.text)}</span></div>`).join('') || '<p>All quiet.</p>'}${OK}`); on('decide', askSheet); on('ok', close); },
  upgrades() {
    const p = jail; open(`<h2>Upgrades</h2><p>Better equipment needs money, and a good enough name for suppliers to deal with you. Yours is <b>${Math.round(p.name_)}</b>.</p>${UPGRADES.map((u) => { const own = p.has(u.id), low = !p.sandbox && p.name_ < u.name_, poor = !p.sandbox && p.money < u.cost; return `<div class="item"><span><b>${u.name}</b><small>${u.about}</small></span><span>${own ? '<b class="good">Fitted</b>' : `<button data-u="${u.id}" ${low || poor ? 'disabled' : ''}>${low ? `Name ${u.name_}` : num(u.cost)}</button>`}</span></div>`; }).join('')}${OK}`);
    each('[data-u]', (d) => { if (p.buy(d.u as (typeof UPGRADES)[number]['id'])) play.cheer(); else play.no(); again(SHEETS.upgrades); }); on('ok', close);
  },
  sites() {
    const why = co.blocked(), many = co.sites.length > 1, opt = (skip = -1) => co.sites.map((q, k) => (k === skip ? '' : `<option value="${k}">${esc(q.name)}</option>`)).join('');
    open(`<h2>Your prisons</h2>${co.sites.map((q, k) => `<div class="item"><span><b>${esc(q.name)}</b><small>${SITES[q.place].name} · ${q.inmates.length} inmates, ${q.spare} free beds · $${num(q.money)} · care ${Math.round(q.care)}, name ${Math.round(q.name_)}</small></span><span><button data-site="${k}" ${k === co.at ? 'disabled' : ''}>${k === co.at ? 'You are here' : 'Go there'}</button></span></div>`).join('')}
      ${many ? `<h3>Send from ${esc(jail.name)}</h3><p>To <select id="to">${opt(co.at)}</select></p><div class="opts">${[1000, 5000, 20000].map((n) => `<button data-cash="${n}" ${jail.money < n ? 'disabled' : ''}>$${num(n)}</button>`).join('')}</div><p></p><div class="opts">${LEVELS.map((l, k) => { const n = jail.inmates.filter((i) => i.level === k).length; return `<button data-send="${k}" ${n ? '' : 'disabled'}>5 ${l.name.toLowerCase()} <small>of ${n}</small></button>`; }).join('')}</div><small>Moving people costs 40 each, and they leave friends behind.</small>` : ''}
      <h3>Open another prison</h3>${why ? `<p>${why}.</p>` : ''}<p>A new site costs ${num(SITE_COST)}, and starts with 20,000 moved from this account. Prisons run side by side, and cover each other's overdrafts.</p><label>Name <input id="nn" maxlength="24" value="${['Lockmere', 'Highfell', 'Redstone'][co.sites.length] ?? 'Annex'}" style="font:inherit;padding:8px;width:55%"></label><div class="row"><button id="n-bare" ${co.blocked(SITE_COST + 20000) ? 'disabled' : ''}>Empty field</button><button id="n-built" ${co.blocked(SITE_COST + SITE_BUILT + 20000) ? 'disabled' : ''}>Ready built, ${num(SITE_BUILT)} more</button></div>${OK}`);
    const to = () => co.sites[+$<HTMLSelectElement>('to').value], make = (built: boolean) => { const seed = 1 + Math.floor(Math.random() * 99999), p = built ? ready(seed) : empty(seed); if (built) for (const o of empty(seed).offers) p.offers.push({ ...o, id: p.next++ }); if (co.open(p, $<HTMLInputElement>('nn').value.trim() || 'Annex', SITE_COST + (built ? SITE_BUILT : 0), 20000)) { play.cheer(); visit(co.sites.length - 1); close(); say(`${p.name} is yours. ${SITES[p.place].about}.`); } else play.no(); };
    each('[data-site]', (d) => { visit(+d.site!); close(); }); each('[data-cash]', (d) => { if (!co.money(jail, to(), +d.cash!)) play.no(); keep(); again(SHEETS.sites); }); each('[data-send]', (d) => { const n = co.people(jail, to(), +d.send!, 5); if (!n) play.no(); say(n ? `${n} people are on the bus to ${to().name}.` : `${to().name} has no free beds for them.`); keep(); again(SHEETS.sites); });
    on('n-bare', () => make(false)); on('n-built', () => make(true)); on('ok', close);
  },
  views() {
    open(`<h2>Map views</h2><div class="list">${([['', 'Normal', 'No tint'], ['anger', 'Anger', 'How angry people are in each room, and where fights keep starting'], ['goods', 'Smuggling', 'Rooms where officers find things, or suspect they come from'], ['cover', 'Officer cover', 'Ground officers and lookouts have watched lately. Red means nobody goes there']] as [View, string, string][]).map(([k, n, t]) => `<button data-v="${k}" class="${view === k ? 'on' : ''}">${n}<small>${t}</small></button>`).join('')}</div>${OK}`);
    each('[data-v]', (d) => { view = d.v as View; $('legend').hidden = !view; $('legend-name').textContent = { '': '', anger: 'Anger', goods: 'Smuggling', cover: 'Officer cover' }[view]; $('legend-low').textContent = view === 'cover' ? 'Watched' : 'Low'; $('legend-high').textContent = view === 'cover' ? 'Never seen' : 'High'; close(); }); on('ok', close);
  },
};
function visit(k: number): void { co.at = k; jail = co.here; pick = {}; follow = null; setTool('move', 'Move'); card(); model.look(MID, MID + 1); hud(); keep(); }
function askSheet(): void {
  const q = co.sites.find((p) => p === jail && p.asks.length) ?? co.sites.find((p) => p.asks.length); if (!q) { close(); return; } const a = q.asks[0], d = describe(q, a), i = q.inmates.find((w) => w.id === a.who);
  open(`<h2>${d.title}</h2>${co.sites.length > 1 ? `<p><b>${esc(q.name)}</b></p>` : ''}<p>${esc(d.text)}</p>${i ? `<p><small>${LEVELS[i.level].name}. ${TRAITS[i.trait][0]}, once a ${i.was}, hopes to ${i.hope}. Anger ${Math.round(i.anger)}, readiness ${Math.round(i.reform)}.</small></p>` : ''}<div class="list">${d.choices.map((c, k) => `<button data-k="${k}" ${c.cost && !q.sandbox && q.money < c.cost ? 'disabled' : ''}><b>${c.label}</b>${c.cost ? ` · ${num(c.cost)}` : ''}<small>${c.note}</small></button>`).join('')}</div><div class="row"><button id="later">Decide later</button></div><label class="tick"><input type="checkbox" id="pops" ${pops ? 'checked' : ''}> Open decisions as they happen</label>`);
  $<HTMLInputElement>('pops').onchange = (e) => { pops = (e.target as HTMLInputElement).checked; write('lockmere.pops', pops ? '1' : '0'); };
  each('[data-k]', (b) => { const said = q.answer(a.id, +b.k!); if (said === null) { play.no(); askSheet(); return; } heard = q.t; keep(); open(`<h2>${d.title}</h2><p>${esc(said)}</p><div class="row"><button id="ok" class="on">Carry on</button></div>`); on('ok', close); }); on('later', close);
}
$('ask').onclick = () => { unlock(); play.tap(); askSheet(); };
function planSheet(who: number, brush: Hour): void {
  const p = jail; open(`<h2>Day plan</h2><div class="opts">${['Low and medium risk', 'High risk'].map((n, k) => `<button data-who="${k}" class="${k === who ? 'on' : ''}">${n}</button>`).join('')}</div><p>Choose an activity, then tap the hours. Giving high-risk inmates different hours keeps groups apart and rooms emptier.</p><div class="opts">${(Object.keys(HOURS) as Hour[]).map((h) => `<button data-b="${h}" class="${h === brush ? 'on' : ''}"><i class="sw" style="background:${HOURS[h].color}"></i>${HOURS[h].name}</button>`).join('')}</div><p></p><div class="hours">${p.plan[who].map((h, k) => `<button data-hr="${k}" style="background:${HOURS[h].color}">${k}:00<br>${HOURS[h].name.split(' ')[0]}</button>`).join('')}</div>${OK}`);
  each('[data-who]', (d) => planSheet(+d.who!, brush)); each('[data-b]', (d) => again(() => planSheet(who, d.b as Hour))); each('[data-hr]', (d) => { p.plan[who][+d.hr!] = brush; again(() => planSheet(who, brush)); }); on('ok', close);
}
function landSheet(): void {
  const p = jail, nextF = FENCES[p.fence + 1], land = LAND_COST[p.land]; open(`<h2>Land and fence</h2><div class="item"><span><b>More land</b><small>${land ? `Move the fence out on every side, for ${num(land)}` : 'You own everything up to the lake'}</small></span><span><button id="land" ${land && (p.sandbox || p.money >= land) ? '' : 'disabled'}>Buy</button></span></div><div class="item"><span><b>${FENCES[p.fence][0]}</b><small>${nextF ? `Replace it with a ${nextF[0].toLowerCase()} for ${num(nextF[1])}. Slows escapes.` : 'As strong as it gets'}</small></span><span><button id="fence" ${nextF && (p.sandbox || p.money >= nextF[1]) ? '' : 'disabled'}>Upgrade</button></span></div>${OK}`);
  on('land', () => { p.mark(); p.marked(p.expand()); play.build(); landSheet(); }); on('fence', () => { p.mark(); p.marked(p.strengthen()); play.build(); landSheet(); }); on('ok', close);
}
function help(back: () => void): void {
  open(`<h2>How to play</h2><p><b>1. Paths first.</b> Rooms only work when they touch a path that leads to the gate.</p><p><b>2. Drag out rooms.</b> Start with a cell wing, kitchen, canteen, showers, yard and staff room.</p><p>To make a room bigger later, tap it and choose which wall to push out.</p><p><b>3. Hire staff.</b> A cook, and about one officer for every five inmates.</p><p><b>4. Open Intake</b> and accept a contract. The bus comes at 8:00. Then press ▶.</p><p><b>5. Tap anyone</b> to see what they need. Unmet needs and harsh rules raise anger, and anger brings fights, escapes and riots.</p><p><b>6. Choose what kind of prison this is.</b> Workshops make money now. Classes, counseling and visits send people home for good, which pays a bonus and builds your name.</p><p><b>7. Decide.</b> People come to you with problems, and the world brings its own. Nothing has only one right answer.</p><p><b>8. Grow.</b> Spend on Upgrades, then open a second prison from Sites. Map views show anger, smuggling and officer cover.</p><p><b>Made a mistake?</b> Press Undo, or Ctrl+Z. Tap a room to move it.</p><p><b>Moving around:</b> two fingers to move and zoom, or the mouse wheel and right-drag. WASD or arrows to move, space to pause, 1 to 3 for speed, F to follow the person you picked.</p><div class="row"><button id="ok" class="on">Got it</button></div>`); on('ok', back);
}
function title(): void {
  const saved = playing || !!read(slotKey(slot)), any = used().length; open(`<h1>Lockmere</h1><p>Build and run a private prison beside a cold lake. The state pays by the head. What happens to the people inside is up to you.</p><div class="list">${saved ? `<button id="go" class="on">${playing ? 'Back to work' : 'Continue'}<small>${esc(peek(slot))}</small></button>` : ''}${any ? `<button id="slots">Saved prisons<small>${any} of ${SLOTS} places used</small></button>` : ''}<button id="fresh" class="${saved ? '' : 'on'}">New prison<small>An empty field, or a small working prison</small></button><button id="tales">Scenarios<small>${done.size} of ${SCENARIOS.length} finished</small></button><button id="how">How to play</button></div><label class="tick"><input type="checkbox" id="snd" ${isMuted() ? '' : 'checked'}> Sound</label><label class="tick"><input type="checkbox" id="mus" ${hasMusic() ? 'checked' : ''}> Music</label>${playing ? `<label class="tick"><input type="checkbox" id="trb" ${jail.trouble ? 'checked' : ''}> Fights, smuggling, escapes and riots</label><label class="tick"><input type="checkbox" id="sto" ${jail.stories ? 'checked' : ''}> Stories and surprise events</label>` : ''}<p>Graphics</p><div class="opts" id="look">${(['low', 'medium', 'high'] as const).map((q) => `<button data-q="${q}" class="${model.stage.quality === q ? 'on' : ''}">${q[0].toUpperCase() + q.slice(1)}</button>`).join('')}</div><div class="row"><a href="/">⬅ All games</a></div>`);
  each('[data-q]', (d) => { model.setQuality(d.q as 'low' | 'medium' | 'high'); $('look').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.q === d.q)); });
  on('go', () => { if (playing) { close(); return; } openSlot(slot); }); on('slots', slotSheet); on('fresh', freshSheet); on('tales', tales); on('how', () => help(title));
  $<HTMLInputElement>('snd').onchange = (e) => setMuted(!(e.target as HTMLInputElement).checked); $<HTMLInputElement>('mus').onchange = (e) => setMusic((e.target as HTMLInputElement).checked); const t = document.getElementById('trb') as HTMLInputElement | null; if (t) t.onchange = () => { for (const q of co.sites) q.trouble = t.checked; }; const u = document.getElementById('sto') as HTMLInputElement | null; if (u) u.onchange = () => { for (const q of co.sites) { q.stories = u.checked; if (!u.checked) q.asks = []; } hud(); };
}
const used = () => Array.from({ length: SLOTS }, (_, k) => k).filter((k) => !!read(slotKey(k)));
/** One line about a saved game, without opening it. */
function peek(k: number): string { if (playing && k === slot) return `${jail.name}, day ${jail.day + 1}`; try { const o = JSON.parse(read(slotKey(k))!), q = o.c === 2 ? o.sites[o.at] : o, s = SCENARIOS.find((w) => w.id === q.scenario); return `${q.name}, day ${Math.floor(q.t / 288) + 1}, ${q.inmates.length} inmates${s ? `, ${s.name}` : ''}${o.sites?.length > 1 ? `, ${o.sites.length} prisons` : ''}`; } catch { return 'Cannot be read'; } }
function openSlot(k: number): void { try { const c = Company.load(read(slotKey(k))!); useSlot(k); start_(c); } catch { say('That save could not be opened.', true); } }
function useSlot(k: number): void { if (playing) keep(); playing = false; slot = k; write('lockmere.slot', String(k)); }
function slotSheet(): void {
  keep(); open(`<h2>Saved prisons</h2><p>Each place keeps itself up to date while you play.</p>${Array.from({ length: SLOTS }, (_, k) => `<div class="item"><span><b>Place ${k + 1}</b><small>${read(slotKey(k)) ? esc(peek(k)) : 'Empty'}</small></span><span>${read(slotKey(k)) ? `<button data-o="${k}">${playing && k === slot ? 'Playing' : 'Open'}</button><button data-x="${k}">Delete</button>` : ''}</span></div>`).join('')}<div class="row"><button id="back">Back</button></div>`); on('back', title);
  each('[data-o]', (d) => { if (playing && +d.o! === slot) close(); else openSlot(+d.o!); });
  each('[data-x]', (d) => { const k = +d.x!; open(`<h2>Delete this prison?</h2><p>${esc(peek(k))}. This cannot be undone.</p><div class="row"><button id="yes">Delete it</button><button id="no" class="on">Keep it</button></div>`); on('no', slotSheet); on('yes', () => { if (k === slot) playing = false; try { localStorage.removeItem(slotKey(k)); } catch { /* private mode */ } if (used().length) slotSheet(); else title(); }); });
}
/** A new game goes in an empty place if there is one; otherwise the player picks which to replace. */
function place(go: () => void): void {
  const free = Array.from({ length: SLOTS }, (_, k) => k).find((k) => !read(slotKey(k)) && !(playing && k === slot)); if (free !== undefined) { useSlot(free); go(); return; }
  open(`<h2>All ${SLOTS} places are full</h2><p>Choose a prison to replace. It will be gone for good.</p><div class="list">${Array.from({ length: SLOTS }, (_, k) => `<button data-o="${k}">Place ${k + 1}<small>${esc(peek(k))}</small></button>`).join('')}</div><div class="row"><button id="back" class="on">Back</button></div>`); on('back', title); each('[data-o]', (d) => { useSlot(+d.o!); go(); });
}
function freshSheet(): void {
  open(`<h2>New prison</h2><label>Name <input id="nm" maxlength="24" value="Lockmere" style="font:inherit;padding:8px;width:60%"></label><label class="tick"><input type="checkbox" id="built" checked> Start with a small prison already built</label><label class="tick"><input type="checkbox" id="trb" checked> Fights, smuggling, escapes and riots</label><label class="tick"><input type="checkbox" id="box"> Sandbox: unlimited money</label><label class="tick"><input type="checkbox" id="sto" checked> Stories and surprise events</label><p>Land <select id="where">${SITES.map((q, k) => `<option value="${k}">${q.name}</option>`).join('')}</select></p><div class="row"><button id="ok" class="on">Open the gates</button><button id="back">Back</button></div>`); on('back', title);
  on('ok', () => { const c = (id: string) => $<HTMLInputElement>(id).checked, seed = 1 + Math.floor(Math.random() * 99999), p = c('built') ? ready(seed) : empty(seed); if (c('built')) { p.money = 14000; for (const o of empty(seed).offers) p.offers.push({ ...o, id: p.next++ }); for (const s of ['officer', 'officer', 'cook'] as StaffId[]) p.hire(s, true); } p.name = $<HTMLInputElement>('nm').value.trim() || 'Lockmere'; p.trouble = c('trb'); p.sandbox = c('box'); p.stories = c('sto'); p.place = +$<HTMLSelectElement>('where').value; place(() => begin(p)); });
}
function tales(): void { open(`<h2>Scenarios</h2><div class="list">${SCENARIOS.map((s) => `<button data-id="${s.id}">${done.has(s.id) ? '✔ ' : ''}<b>${s.name}</b><small>${s.tale}</small><small><b>Goal:</b> ${s.goal} ${s.days} days.</small></button>`).join('')}</div><div class="row"><button id="back">Back</button></div>`); on('back', title); each('[data-id]', (d) => { const s = SCENARIOS.find((q) => q.id === d.id)!, p = s.setup(); p.scenario = s.id; place(() => begin(p)); }); }
function finish(): void {
  const won = jail.result === 'won', s = SCENARIOS.find((q) => q.id === jail.scenario); if (won) { play.cheer(); done.add(jail.scenario); write(DONE, JSON.stringify([...done])); } else play.bad();
  open(`<h2>${won ? 'Well run' : jail.debtDays >= 10 ? 'The money ran out' : 'Out of time'}</h2><p>${won ? `${s!.name} is complete, in ${jail.day} days.` : s ? `The goal was: ${s.goal}` : 'Ten days overdrawn, and the state has taken the keys.'}</p><div class="row">${won ? '<button id="on" class="on">Keep going</button>' : ''}<button id="menu">Menu</button></div>`);
  on('on', () => { jail.scenario = ''; jail.result = ''; keep(); close(); }); on('menu', () => { try { localStorage.removeItem(slotKey(slot)); } catch { /* private mode */ } playing = false; title(); });
}
on('menu-btn', title); on('money-btn', SHEETS.books); document.querySelectorAll<HTMLElement>('#side button').forEach((b) => (b.onclick = () => { unlock(); play.tap(); SHEETS[b.dataset.p!](); }));

// ── Saving and the clock ───────────────────────────────────────
function keep(): void { if (!playing || jail.result === 'lost') return; const ok = write(slotKey(slot), co.save()); if (!ok && !noSave) say('This browser is not letting the game save.', true); noSave = !ok; }
function begin(p: Prison): void { start_(new Company([p])); }
function start_(c: Company): void { co = c; const p = jail = co.here; playing = true; heard = p.t; quiet.clear(); pick = {}; follow = null; card(); p.changed = true; setTool('move', 'Move'); model.look(MID, MID + 1); model.cam.z = Math.max(0.5, Math.min(1.5, Math.min(innerWidth / 820, innerHeight / 480))); held = 0; close(); keep(); if (!read(SEEN)) { write(SEEN, '1'); help(close); } }
document.addEventListener('visibilitychange', () => { if (document.hidden) keep(); }); addEventListener('pagehide', keep);
const PACE = [0, 5, 16, 56];
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000), c = model.cam, push = 14 * dt / c.z; last = now;
  const held_ = (a: string, b: string) => (keys.has(a) || keys.has(b) ? push : 0); if (keys.size) model.push(held_('d', 'arrowright') - held_('a', 'arrowleft'), held_('s', 'arrowdown') - held_('w', 'arrowup'));
  if (playing && speed && $('sheet').hidden) {
    owed += dt * PACE[speed]; const until = performance.now() + 12; let ran = false;
    while (owed >= 1 && performance.now() < until) { owed--; co.tick(); ran = true; if (jail.t % 288 === 0) { judge(jail); keep(); } if (!jail.result && co.sites.some((q) => q.result === 'lost')) jail.result = 'lost'; if (jail.result) { hud(); finish(); break; } if (!$('sheet').hidden) break; } owed = Math.min(owed, 3);
    if (ran) { hud(); gossip(); card(true); }
  }
  if (follow) { const f = speed ? Math.min(1, owed) : 1; if (follow.x < 0 || !(jail.inmates as Person[]).concat(jail.workers).includes(follow)) follow = null; else { const [tx, ty] = model.spot(follow.px + (follow.x - follow.px) * f, follow.py + (follow.y - follow.py) * f), e = 1 - Math.exp(-dt * 6); c.x += (tx - c.x) * e; c.y += (ty - c.y) * e; model.limit(); } }
  model.draw(jail, now, speed ? Math.min(1, owed) : 1, ghost, pick, tool !== 'move', view, route); hum(jail.riot); requestAnimationFrame(frame);
}
setTool('move', 'Move'); setSpeed(0); hud(); title(); requestAnimationFrame(frame);
if (import.meta.env.DEV) Object.assign(window, { lockmere: { get jail() { return jail; }, get co() { return co; }, model, begin, ready, askSheet } });
