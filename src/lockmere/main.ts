// Lockmere: the page. Building, people, rules, contracts and money sheets, saving and the clock.
import { CREWS, FENCES, HOURS, LAND_COST, LEVELS, MID, PATH_COST, ROOMS, RULES, S, STAFF, TICKS, type Hour, type RoomId, type StaffId } from './data';
import { NEEDS, Prison, type Inmate, type Person, type Room, type Worker } from './sim';
import { Model, type Ghost } from './render';
import { SCENARIOS, empty, judge, ready } from './sites';
import { hasMusic, hum, isMuted, play, setMusic, setMuted, unlock } from './sound';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const num = (n: number) => Math.round(n).toLocaleString('en-US'), esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const SAVE = 'lockmere.save', DONE = 'lockmere.done', SEEN = 'lockmere.seen';
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, write = (k: string, v: string) => { try { localStorage.setItem(k, v); return true; } catch { return false; } };
const done = new Set<string>(JSON.parse(read(DONE) ?? '[]'));
type Tool = 'move' | 'path' | 'clear' | RoomId;
let jail = ready(5), playing = false, speed = 0, last = 0, owed = 0, tool: Tool = 'move', group = 'Move', heard = 0, noSave = false, held = 0;
let pick: { person?: Person; room?: Room } = {}, ghost: Ghost | null = null, start: [number, number] | null = null, end: [number, number] = [0, 0];
const model = new Model($<HTMLCanvasElement>('map'));

// ── Tools ──────────────────────────────────────────────────────
const GROUPS: [string, Tool[]][] = [['Move', []], ['Paths', ['path', 'clear']], ['Living', ['cells', 'canteen', 'kitchen', 'showers', 'yard']], ['Purpose', ['workshop', 'classroom', 'library', 'counsel', 'clinic', 'visiting']], ['Security', ['reception', 'staff', 'quiet', 'tower']], ['Land', []]];
function setTool(t: Tool, g = group): void {
  tool = t; group = g; ghost = null; start = null; $('tag').hidden = true;
  $('groups').innerHTML = GROUPS.map(([n]) => `<button data-g="${n}" class="${n === g ? 'on' : ''}">${n}</button>`).join('');
  $('items').innerHTML = (GROUPS.find(([n]) => n === g)?.[1] ?? []).map((id) => { const r = id in ROOMS ? ROOMS[id as RoomId] : null; return `<button data-t="${id}" class="${id === t ? 'on' : ''}">${r ? `<i class="sw" style="background:${r.floor}"></i>${r.name}<small>${r.cost} a tile</small>` : id === 'path' ? `Path<small>${PATH_COST} a tile</small>` : 'Remove<small>30% back on rooms</small>'}</button>`; }).join('');
}
$('groups').onclick = (e) => { const g = (e.target as HTMLElement).closest('button')?.dataset.g; if (!g) return; play.tap(); if (g === 'Land') { landSheet(); return; } setTool(g === 'Move' ? 'move' : GROUPS.find(([n]) => n === g)![1][0], g); hint(); };
$('items').onclick = (e) => { const t = (e.target as HTMLElement).closest('button')?.dataset.t as Tool | undefined; if (t) { play.tap(); setTool(t); hint(); } };
function hint(): void { if (tool in ROOMS) { const r = ROOMS[tool as RoomId]; say(`${r.about} Drag out at least ${r.min[0]} by ${r.min[1]}, touching a path.`); } else if (tool === 'path') say('Drag a line. Rooms open a door onto any path beside them.'); }

// ── Placing things ─────────────────────────────────────────────
function line(a: [number, number], b: [number, number]): [number, number][] {
  const o: [number, number][] = [], wide = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]), c: [number, number] = wide ? [b[0], a[1]] : [a[0], b[1]];
  for (const [p, q] of [[a, c], [c, b]]) { const n = Math.max(Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1])); for (let k = 0; k <= n; k++) o.push([p[0] + Math.sign(q[0] - p[0]) * k, p[1] + Math.sign(q[1] - p[1]) * k]); } return o;
}
function box(): [number, number, number, number] { const a = start!, x = Math.min(a[0], end[0]), y = Math.min(a[1], end[1]); return tool === 'tower' ? [end[0], end[1], 2, 2] : [x, y, Math.abs(end[0] - a[0]) + 1, Math.abs(end[1] - a[1]) + 1]; }
const near = (x: number, y: number, w: number, h: number) => { for (let i = x; i < x + w; i++) if (jail.path[(y - 1) * S + i] || jail.path[(y + h) * S + i]) return true; for (let j = y; j < y + h; j++) if (jail.path[j * S + x - 1] || jail.path[j * S + x + w]) return true; return false; };
function aim(cx: number, cy: number): void {
  const tag = $('tag'); let text: string;
  if (tool === 'path' || tool === 'clear') {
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
  if (tool === 'path') { for (const [x, y] of line(start!, end)) ok = jail.addPath(x, y) || ok; if (ok) jail.relink(); }
  else if (tool === 'clear') { const r = jail.roomAt(...end); if (r) confirmClear(r); else ok = jail.remove(...end); }
  else ok = !!jail.addRoom(tool as RoomId, ...box());
  ghost = null; start = null; if (ok) { play.build(); keep(); hud(); } else if (tool !== 'clear') play.no();
}
function confirmClear(r: Room): void { open(`<h2>Remove this ${ROOMS[r.type].name.toLowerCase()}?</h2><p>You get ${num(ROOMS[r.type].cost * r.w * r.h * 0.3)} back.</p><div class="row"><button id="yes" class="on">Remove it</button><button id="no">Keep it</button></div>`); on('yes', () => { jail.remove(r.x, r.y); pick = {}; card(); keep(); close(); }); on('no', close); }

// ── Pointer and keys ───────────────────────────────────────────
const map = $('map'), hands = new Map<number, { x: number; y: number }>(); let mode: '' | 'pan' | 'build' | 'pinch' = '', moved = 0, gap = 1;
map.oncontextmenu = (e) => e.preventDefault();
map.onpointerdown = (e) => {
  unlock(); map.setPointerCapture(e.pointerId); hands.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (hands.size === 2) { mode = 'pinch'; ghost = null; start = null; $('tag').hidden = true; const [p, q] = [...hands.values()]; gap = Math.hypot(p.x - q.x, p.y - q.y); return; } if (hands.size > 1) return;
  moved = 0; if (tool === 'move' || e.button) { mode = 'pan'; return; } mode = 'build'; start = end = model.toTile(e.clientX, e.clientY); aim(e.clientX, e.clientY);
};
map.onpointermove = (e) => {
  const h = hands.get(e.pointerId); if (!h) return; const dx = e.clientX - h.x, dy = e.clientY - h.y, c = model.cam; moved += Math.abs(dx) + Math.abs(dy); h.x = e.clientX; h.y = e.clientY;
  if (mode === 'pinch' && hands.size > 1) { c.x -= dx / 2 / c.z; c.y -= dy / 2 / c.z; const [p, q] = [...hands.values()], g = Math.hypot(p.x - q.x, p.y - q.y); zoom(g / Math.max(1, gap), (p.x + q.x) / 2, (p.y + q.y) / 2); gap = g; }
  else if (mode === 'pan') { c.x -= dx / c.z; c.y -= dy / c.z; model.limit(); } else if (mode === 'build' && start) { end = model.toTile(e.clientX, e.clientY); aim(e.clientX, e.clientY); }
};
map.onpointerup = (e) => { hands.delete(e.pointerId); if (mode === 'build' && start) commit(); else if (mode === 'pan' && moved < 8) { if (e.button && tool !== 'move') setTool('move', 'Move'); else choose(e.clientX, e.clientY); } if (!hands.size || mode !== 'pinch') mode = ''; };
map.onpointercancel = (e) => { hands.delete(e.pointerId); mode = ''; ghost = null; start = null; $('tag').hidden = true; };
function zoom(f: number, x: number, y: number): void { const c = model.cam, ox = x - innerWidth / 2, oy = y - innerHeight / 2, z = c.z; c.z = Math.max(0.35, Math.min(4, z * f)); c.x += ox / z - ox / c.z; c.y += oy / z - oy / c.z; model.limit(); }
map.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.0012), e.clientX, e.clientY); }, { passive: false });
const keys = new Set<string>();
onkeydown = (e) => { if ((e.target as HTMLElement).tagName === 'INPUT' || !playing) return; const k = e.key.toLowerCase(); if (!$('sheet').hidden) { if (k === 'escape') close(); return; } if (k === ' ') { e.preventDefault(); setSpeed(speed ? 0 : 1); } else if ('123'.includes(k)) setSpeed(+k); else if (k === 'escape') { setTool('move', 'Move'); pick = {}; card(); } else keys.add(k); };
onkeyup = (e) => keys.delete(e.key.toLowerCase()); onblur = () => keys.clear();

// ── Cards for a person or a room ───────────────────────────────
function choose(cx: number, cy: number): void {
  let best: Person | undefined, bd = 20; for (const p of [...jail.inmates, ...jail.workers]) { const [x, y] = model.toScreen(p.x, p.y), d = Math.hypot(x - cx, y - 9 * model.cam.z - cy); if (d < bd) { bd = d; best = p; } }
  const r = jail.roomAt(...model.toTile(cx, cy)); pick = best ? { person: best } : r ? { room: r } : {}; card();
}
const bar = (n: string, v: number, bad = true) => `<div class="need">${n}<div><u style="width:${v}%;background:${(bad ? v : 100 - v) > 65 ? '#b5402e' : (bad ? v : 100 - v) > 40 ? '#d39a3a' : '#3f8a6e'}"></u></div></div>`;
const LABEL = { food: 'Hunger', rest: 'Tiredness', clean: 'Unwashed', air: 'Cooped up', company: 'Loneliness', family: 'Homesick' };
let cardWas = '', touching = false;
$('card').onpointerdown = () => { touching = true; }; addEventListener('pointerup', () => { setTimeout(() => { touching = false; }); }); addEventListener('pointercancel', () => { touching = false; });
function card(live = false): void {
  if (live && touching) return; // leave the buttons alone while one is being pressed
  const el = $('card'), p = pick.person, r = pick.room; el.hidden = !p && !r; if (!p && !r) return; let h = '<button class="x" aria-label="Close">✕</button>';
  if (p && 'needs' in p) {
    const i = p as Inmate; if (!jail.inmates.includes(i)) { pick = {}; el.hidden = true; return; }
    h += `<h3>${esc(i.name)}</h3><p>${LEVELS[i.level].name}, ${Math.max(0, Math.ceil(i.left / 288))} days left${i.crew ? `, runs with ${CREWS[i.crew]}` : ''}.<br>${i.state === 'fight' ? '<b class="bad">Fighting</b>' : i.state === 'riot' ? '<b class="bad">Rioting</b>' : i.state === 'run' ? '<b class="bad">Escaping</b>' : i.doing}${i.habit > 25 ? ' · addiction' : ''}</p>${bar('Anger', i.anger)}${bar('Health', i.health, false)}${NEEDS.map((k) => bar(LABEL[k], i.needs[k])).join('')}${bar('Readiness', i.reform, false)}<p><small>Readiness is how likely they are to stay out after release.</small></p>`;
  } else if (p) { const w = p as Worker; if (!jail.workers.includes(w)) { pick = {}; el.hidden = true; return; } h += `<h3>${STAFF[w.type].name}</h3><p>${STAFF[w.type].about} Paid ${STAFF[w.type].wage} a day.</p>`; }
  else { const q = ROOMS[r!.type], n = jail.inmates.filter((i) => i.room === r!.id).length, off = jail.workers.filter((w) => w.room === r!.id && w.type === 'officer').length; h += `<h3>${q.name}</h3><p>${q.about}</p><p>${r!.w} by ${r!.h}, ${jail.places(r!)} ${q.unit}. ${n} inmates and ${off} officers here now. Costs ${num(q.upkeep * r!.w * r!.h)} a day.</p>${r!.doors.length || r!.type === 'tower' ? '' : '<p class="bad">No path beside it, so nobody can get in.</p>'}${q.needs && !jail.staff(q.needs) ? `<p class="bad">Needs a ${STAFF[q.needs].name.toLowerCase()}.</p>` : ''}<div class="opts">${['Light', 'Normal', 'Close'].map((t, k) => `<button data-w="${k}" class="${r!.watch === k ? 'on' : ''}">${t}</button>`).join('')}</div><small>How closely officers watch this room</small>${r!.type === 'tower' ? '' : `<p style="margin-top:9px"><b>Expand</b></p><div class="grow">${[[2, '↖'], [0, '↗'], [1, '↙'], [3, '↘']].map(([s, a]) => { const c = jail.checkGrow(r!, s as number), poor = !jail.sandbox && c.cost > jail.money; return `<button data-grow="${s}" ${c.why || poor ? 'disabled' : ''}>${a} <small>${c.why ?? (poor ? `${num(c.cost)}: too much` : num(c.cost))}</small></button>`; }).join('')}</div>`}`; }
  if (live && h === cardWas) return; cardWas = h;
  el.innerHTML = h; el.querySelectorAll<HTMLElement>('[data-grow]').forEach((b) => (b.onclick = () => { if (jail.grow(r!, +b.dataset.grow!)) { play.build(); keep(); hud(); } else play.no(); card(); }));
  el.querySelector<HTMLElement>('.x')!.onclick = () => { pick = {}; card(); }; el.querySelectorAll<HTMLElement>('[data-w]').forEach((b) => (b.onclick = () => { r!.watch = +b.dataset.w!; play.tap(); card(); }));
}

// ── Top strip and notes ────────────────────────────────────────
const SP = ['❚❚', '▶', '▶▶', '▶▶▶'];
function setSpeed(n: number): void { speed = n; $('speed').innerHTML = SP.map((s, k) => `<button data-s="${k}" class="${k === n ? 'on' : ''}" aria-label="${['Pause', 'Slow', 'Quick', 'Fast'][k]}">${s}</button>`).join(''); }
$('speed').onclick = (e) => { const s = (e.target as HTMLElement).closest('button')?.dataset.s; if (s) { unlock(); play.tap(); setSpeed(+s); } };
function hud(): void {
  const p = jail, b = p.budget(); $('clock').textContent = `Day ${p.day + 1}, ${String(p.hour).padStart(2, '0')}:${String(Math.floor(p.t % TICKS / 3) * 15).padStart(2, '0')}`; $('now').textContent = p.lockdown ? 'Lockdown' : HOURS[p.plan[0][p.hour]].name;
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
function gossip(): void { const n = jail.news.filter((q) => q.t > heard); if (!n.length) return; heard = jail.t; say(`${FACES[n[0].who]}: ${n[0].text}`, n[0].bad, n[0].at); if (n.some((q) => /riot|heading for/.test(q.text))) { play.alarm(); if (speed > 1) setSpeed(1); } else if (n[0].bad) play.bad(); else play.news(); }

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
    const p = jail; open(`<h2>Staff</h2>${(Object.keys(STAFF) as StaffId[]).map((k) => `<div class="item"><span><b>${STAFF[k].name}</b><small>${STAFF[k].about} ${STAFF[k].wage} a day, ${STAFF[k].hire} to hire.</small></span><span><button data-f="${k}" aria-label="Let one go">−</button><b>${p.staff(k)}</b><button data-h="${k}" aria-label="Hire one">+</button></span></div>`).join('')}<p>Wages come to ${num(-p.forecast().wages)} a day.</p><div class="row"><button id="lock">${p.lockdown ? 'End lockdown' : 'Order a lockdown'}</button><button id="ok" class="on">Done</button></div>`);
    each('[data-h]', (d) => { if (!p.hire(d.h as StaffId)) play.no(); again(SHEETS.staff); }); each('[data-f]', (d) => { p.fire(d.f as StaffId); again(SHEETS.staff); }); on('lock', () => { p.lockdown = !p.lockdown; close(); }); on('ok', close);
  },
  rules() { const p = jail; open(`<h2>Rules</h2>${RULES.map((r) => `<div class="rule"><b>${r.name}</b><div class="opts">${r.options.map(([n], k) => `<button data-r="${r.id}" data-k="${k}" class="${p.rules[r.id] === k ? 'on' : ''}">${n}</button>`).join('')}</div><small>${r.options[p.rules[r.id]][1]}</small></div>`).join('')}${OK}`); each('[data-r]', (d) => { p.rules[d.r as keyof typeof p.rules] = +d.k!; again(SHEETS.rules); }); on('ok', close); },
  plan() { planSheet(0, 'work'); },
  books() {
    const p = jail, y = p.yesterday, rows: [string, number][] = [['Contracts', y.contract], ['Workshops', y.work], ['Arrivals and good releases', y.bonus], ['Wages', y.wages], ['Rooms', y.rooms], ['Meals', y.meals], ['Pay for work', y.pay], ['Fines', y.fines]], t = p.tally;
    open(`<h2>Books</h2><h3>Yesterday</h3><table>${rows.map(([n, v]) => `<tr><td>${n}</td><td class="${v < 0 ? 'bad' : ''}">${num(v)}</td></tr>`).join('')}<tr><td><b>Total</b></td><td><b class="${p.budget() < 0 ? 'bad' : 'good'}">${num(p.budget())}</b></td></tr></table><h3>In the bank</h3><canvas class="graph" id="graph" width="560" height="80"></canvas><h3>So far</h3><p>${t.freed} released, ${t.freed ? Math.round(100 - t.back / t.freed * 100) : 100}% stayed out. ${t.fights} fights, ${t.riots} riots, ${t.escapes} escapes, ${t.deaths} deaths.</p>${OK}`);
    const g = $<HTMLCanvasElement>('graph').getContext('2d')!, d = p.history, hi = Math.max(1, ...d), lo = Math.min(0, ...d); g.strokeStyle = '#2f7a62'; g.lineWidth = 2; g.beginPath(); d.forEach((v, n) => g.lineTo(d.length < 2 ? 0 : n / (d.length - 1) * 556 + 2, 76 - (v - lo) / (hi - lo) * 72)); g.stroke(); on('ok', close);
  },
  news() { const w = jail.worries(); open(`<h2>Report</h2><h3>What needs attention</h3>${w.length ? `<ul>${w.map((q) => `<li>${q}</li>`).join('')}</ul>` : '<p>Nothing urgent.</p>'}<h3>Lately</h3>${jail.news.map((n) => `<div class="item"><span><small>${stamp(n.t)} · ${FACES[n.who]}</small>${esc(n.text)}</span></div>`).join('') || '<p>All quiet.</p>'}${OK}`); on('ok', close); },
};
function planSheet(who: number, brush: Hour): void {
  const p = jail; open(`<h2>Day plan</h2><div class="opts">${['Low and medium risk', 'High risk'].map((n, k) => `<button data-who="${k}" class="${k === who ? 'on' : ''}">${n}</button>`).join('')}</div><p>Choose an activity, then tap the hours. Giving high-risk inmates different hours keeps groups apart and rooms emptier.</p><div class="opts">${(Object.keys(HOURS) as Hour[]).map((h) => `<button data-b="${h}" class="${h === brush ? 'on' : ''}"><i class="sw" style="background:${HOURS[h].color}"></i>${HOURS[h].name}</button>`).join('')}</div><p></p><div class="hours">${p.plan[who].map((h, k) => `<button data-hr="${k}" style="background:${HOURS[h].color}">${k}:00<br>${HOURS[h].name.split(' ')[0]}</button>`).join('')}</div>${OK}`);
  each('[data-who]', (d) => planSheet(+d.who!, brush)); each('[data-b]', (d) => again(() => planSheet(who, d.b as Hour))); each('[data-hr]', (d) => { p.plan[who][+d.hr!] = brush; again(() => planSheet(who, brush)); }); on('ok', close);
}
function landSheet(): void {
  const p = jail, nextF = FENCES[p.fence + 1], land = LAND_COST[p.land]; open(`<h2>Land and fence</h2><div class="item"><span><b>More land</b><small>${land ? `Move the fence out on every side, for ${num(land)}` : 'You own everything up to the lake'}</small></span><span><button id="land" ${land && (p.sandbox || p.money >= land) ? '' : 'disabled'}>Buy</button></span></div><div class="item"><span><b>${FENCES[p.fence][0]}</b><small>${nextF ? `Replace it with a ${nextF[0].toLowerCase()} for ${num(nextF[1])}. Slows escapes.` : 'As strong as it gets'}</small></span><span><button id="fence" ${nextF && (p.sandbox || p.money >= nextF[1]) ? '' : 'disabled'}>Upgrade</button></span></div>${OK}`);
  on('land', () => { p.expand(); play.build(); landSheet(); }); on('fence', () => { p.strengthen(); play.build(); landSheet(); }); on('ok', close);
}
function help(back: () => void): void {
  open(`<h2>How to play</h2><p><b>1. Paths first.</b> Rooms only work when they touch a path that leads to the gate.</p><p><b>2. Drag out rooms.</b> Start with a cell wing, kitchen, canteen, showers, yard and staff room.</p><p>To make a room bigger later, tap it and choose which wall to push out.</p><p><b>3. Hire staff.</b> A cook, and about one officer for every five inmates.</p><p><b>4. Open Intake</b> and accept a contract. The bus comes at 8:00. Then press ▶.</p><p><b>5. Tap anyone</b> to see what they need. Unmet needs and harsh rules raise anger, and anger brings fights, escapes and riots.</p><p><b>6. Choose what kind of prison this is.</b> Workshops make money now. Classes, counseling and visits send people home for good, which pays a bonus and builds your name.</p><p><b>Moving around:</b> two fingers to move and zoom, or the mouse wheel and right-drag. WASD or arrows to move, space to pause, 1 to 3 for speed.</p><div class="row"><button id="ok" class="on">Got it</button></div>`); on('ok', back);
}
function title(): void {
  const saved = playing || !!read(SAVE); open(`<h1>Lockmere</h1><p>Build and run a private prison beside a cold lake. The state pays by the head. What happens to the people inside is up to you.</p><div class="list">${saved ? `<button id="go" class="on">${playing ? 'Back to work' : 'Continue'}</button>` : ''}<button id="fresh" class="${saved ? '' : 'on'}">New prison<small>An empty field, or a small working prison</small></button><button id="tales">Scenarios<small>${done.size} of ${SCENARIOS.length} finished</small></button><button id="how">How to play</button></div><label class="tick"><input type="checkbox" id="snd" ${isMuted() ? '' : 'checked'}> Sound</label><label class="tick"><input type="checkbox" id="mus" ${hasMusic() ? 'checked' : ''}> Music</label>${playing ? `<label class="tick"><input type="checkbox" id="trb" ${jail.trouble ? 'checked' : ''}> Fights, smuggling, escapes and riots</label>` : ''}<div class="row"><a href="/">⬅ All games</a></div>`);
  on('go', () => { if (playing) { close(); return; } try { begin(Prison.load(read(SAVE)!)); } catch { say('That save could not be opened.', true); freshSheet(); } }); on('fresh', freshSheet); on('tales', tales); on('how', () => help(title));
  $<HTMLInputElement>('snd').onchange = (e) => setMuted(!(e.target as HTMLInputElement).checked); $<HTMLInputElement>('mus').onchange = (e) => setMusic((e.target as HTMLInputElement).checked); const t = document.getElementById('trb') as HTMLInputElement | null; if (t) t.onchange = () => { jail.trouble = t.checked; };
}
const warn = () => (playing || read(SAVE) ? '<p class="bad">This replaces your current prison.</p>' : '');
function freshSheet(): void {
  open(`<h2>New prison</h2><label>Name <input id="nm" maxlength="24" value="Lockmere" style="font:inherit;padding:8px;width:60%"></label><label class="tick"><input type="checkbox" id="built" checked> Start with a small prison already built</label><label class="tick"><input type="checkbox" id="trb" checked> Fights, smuggling, escapes and riots</label><label class="tick"><input type="checkbox" id="box"> Sandbox: unlimited money</label>${warn()}<div class="row"><button id="ok" class="on">Open the gates</button><button id="back">Back</button></div>`); on('back', title);
  on('ok', () => { const c = (id: string) => $<HTMLInputElement>(id).checked, seed = 1 + Math.floor(Math.random() * 99999), p = c('built') ? ready(seed) : empty(seed); if (c('built')) { p.money = 14000; for (const o of empty(seed).offers) p.offers.push({ ...o, id: p.next++ }); for (const s of ['officer', 'officer', 'cook'] as StaffId[]) p.hire(s, true); } p.name = $<HTMLInputElement>('nm').value.trim() || 'Lockmere'; p.trouble = c('trb'); p.sandbox = c('box'); begin(p); });
}
function tales(): void { open(`<h2>Scenarios</h2>${warn()}<div class="list">${SCENARIOS.map((s) => `<button data-id="${s.id}">${done.has(s.id) ? '✔ ' : ''}<b>${s.name}</b><small>${s.tale}</small><small><b>Goal:</b> ${s.goal} ${s.days} days.</small></button>`).join('')}</div><div class="row"><button id="back">Back</button></div>`); on('back', title); each('[data-id]', (d) => { const s = SCENARIOS.find((q) => q.id === d.id)!, p = s.setup(); p.scenario = s.id; begin(p); }); }
function finish(): void {
  const won = jail.result === 'won', s = SCENARIOS.find((q) => q.id === jail.scenario); if (won) { play.cheer(); done.add(jail.scenario); write(DONE, JSON.stringify([...done])); } else play.bad();
  open(`<h2>${won ? 'Well run' : jail.debtDays >= 10 ? 'The money ran out' : 'Out of time'}</h2><p>${won ? `${s!.name} is complete, in ${jail.day} days.` : s ? `The goal was: ${s.goal}` : 'Ten days overdrawn, and the state has taken the keys.'}</p><div class="row">${won ? '<button id="on" class="on">Keep going</button>' : ''}<button id="menu">Menu</button></div>`);
  on('on', () => { jail.scenario = ''; jail.result = ''; keep(); close(); }); on('menu', () => { try { localStorage.removeItem(SAVE); } catch { /* private mode */ } playing = false; title(); });
}
on('menu-btn', title); on('money-btn', SHEETS.books); document.querySelectorAll<HTMLElement>('#side button').forEach((b) => (b.onclick = () => { unlock(); play.tap(); SHEETS[b.dataset.p!](); }));

// ── Saving and the clock ───────────────────────────────────────
function keep(): void { if (!playing || jail.result === 'lost') return; const ok = write(SAVE, jail.save()); if (!ok && !noSave) say('This browser is not letting the game save.', true); noSave = !ok; }
function begin(p: Prison): void { jail = p; playing = true; heard = p.t; pick = {}; card(); p.changed = true; setTool('move', 'Move'); model.look(MID, MID + 1); model.cam.z = Math.max(0.5, Math.min(1.5, Math.min(innerWidth / 820, innerHeight / 480))); held = 0; close(); keep(); if (!read(SEEN)) { write(SEEN, '1'); help(close); } }
document.addEventListener('visibilitychange', () => { if (document.hidden) keep(); }); addEventListener('pagehide', keep);
const PACE = [0, 5, 16, 56];
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000), c = model.cam, push = 420 * dt / c.z; last = now;
  if (keys.has('a') || keys.has('arrowleft')) c.x -= push; if (keys.has('d') || keys.has('arrowright')) c.x += push; if (keys.has('w') || keys.has('arrowup')) c.y -= push; if (keys.has('s') || keys.has('arrowdown')) c.y += push; if (keys.size) model.limit();
  if (playing && speed && $('sheet').hidden) {
    owed += dt * PACE[speed]; const until = performance.now() + 12; let ran = false;
    while (owed >= 1 && performance.now() < until) { owed--; jail.tick(); ran = true; if (jail.t % 288 === 0) { judge(jail); keep(); } if (jail.result) { hud(); finish(); break; } } owed = Math.min(owed, 3);
    if (ran) { hud(); gossip(); card(true); }
  }
  model.draw(jail, now, speed ? Math.min(1, owed) : 1, ghost, pick, tool !== 'move'); hum(jail.riot); requestAnimationFrame(frame);
}
setTool('move', 'Move'); setSpeed(0); hud(); title(); requestAnimationFrame(frame);
if (import.meta.env.DEV) Object.assign(window, { lockmere: { get jail() { return jail; }, model, begin, ready } });
