// Gridhaven: the page. Tools, touch and mouse, the ledger and other sheets, saving, and the clock.
import { BUILDING, BUILDINGS, DAYS, DEPOT, EMPTY, FERRY, H, HOLDS, HOMES, LANE, LAWS, MONTHS, MUD, OPENS, PRICE, RAIL, RIDGE, SEA, SPAN, STAGES, STATION, TRADE, TRAIN, TRAM, W, WALL, type LawId, type ToolId } from './data';
import { City, isPlot, isRoad, newCity, xy } from './sim';
import { Chart, VIEWS } from './render';
import { portraits } from '../gfx/portrait';
import { plotModel } from './models';
import { buildingModel, spanTower, trainModel, tramModel } from './grand';
import { TALES, household } from './people';
import { SCENARIOS, judge } from './towns';
import { hasMusic, hum, isMuted, play, setMusic, setMuted, unlock, passing } from './sound';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const num = (n: number) => Math.round(n).toLocaleString('en-US');
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const SAVE = 'gridhaven.save', DONE = 'gridhaven.done', SEEN = 'gridhaven.seen', NIGHTS = 'gridhaven.nights';
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); return true; } catch { return false; } };
const done = new Set<string>(JSON.parse(read(DONE) ?? '[]'));

let city = newCity(Date.now() % 100000), playing = false, speed = 0, last = 0, owed = 0, tool: ToolId = 'pan', group = '', pick = -1, heard = 0;
let saveFailed = false;
const undo: { day: number; text: string }[] = [];
const chart = new Chart($<HTMLCanvasElement>('map')); chart.nights = read(NIGHTS) !== '0';
/** Behind the title: your own town if there is one, or else a finished village. */
let show: City | null = null;
function stageShow(): void {
  if (show) return; try { const t = read(SAVE); show = t ? City.load(t) : null; } catch { show = null; } if (!show || show.pop < 200) show = SCENARIOS[1].setup();
  chart.view = ''; chart.repaint(show); let sx = 0, sy = 0, n = 0; for (let i = 0; i < W * H; i++) if (show.lvl[i]) { const [x, y] = xy(i); sx += x; sy += y; n++; } chart.cam = { x: n ? sx / n : W / 2, y: n ? sy / n : H / 2, z: 40 }; heart = { x: chart.cam.x, y: chart.cam.y };
}
let heart = { x: W / 2, y: H / 2 };

// ── Tools ──────────────────────────────────────────────────────
const b = (...n: number[]) => n.map((k): [ToolId, string, string] => [`b${k}`, BUILDINGS[k]!.name, `${num(BUILDINGS[k]!.cost)}`]);
const clear: [ToolId, string, string] = ['clear', 'Clear', '4 a tile'];
const GROUPS: [string, [ToolId, string, string][]][] = [
  ['Move', []],
  ['Roads', [['lane', 'Lane', '12 a tile'], ['avenue', 'Avenue', '42 a tile'], ['span', 'Grand bridge', `${PRICE.span} a tile`], clear]],
  ['Plots', [['homes', 'Homes', '10 a tile'], ['trade', 'Trade', '12 a tile'], ['yards', 'Yards', '12 a tile'], clear]],
  ['Supply', b(1, 2, 3, 13, 4, 5, 14)], ['Services', b(6, 15, 7, 16, 8, 17, 9, 19, 18, 20)], ['Leisure', b(10, 23, 11, 21, 22, 25, 24)],
  ['Travel', [['tram', 'Tram line', `${PRICE.tram} a tile`], ...b(DEPOT, FERRY), ['rail', 'Railway', `${PRICE.rail} a tile`], ...b(STATION), clear]],
  ['Shore', [...b(12, 26), ['wall', 'Sea wall', '45 a tile'], clear]], ['Landmarks', b(30, 31, 32, 33, 34)],
];
const ABOUT: Partial<Record<ToolId, string>> = { span: 'Drag it over water. Broad, tall and lit at night: carries ten lanes of traffic, and people come to look at it once it is five tiles long.', tram: 'Drag it along roads, from homes to work, then build a tram depot beside it.', rail: 'Drag it over open land, and across roads and water. Lay it past a station to another station, or to the edge of the map.' };
/** Pictures for the tool buttons, taken from the real models. */
const pics: Partial<Record<ToolId, string>> = {};
function snap(): void {
  try { const list = Array.from({ length: BUILDINGS.length - 1 }, (_, k) => k + 1), all = portraits([...list.map((k) => ({ geo: buildingModel(k), a: 0xf0e2c4, b: Number.parseInt(BUILDINGS[k]!.roof.slice(1), 16) || 0x8f3d2a, fill: 1.25, cut: -0.06 })), { geo: plotModel(0, 2, 0), a: 0xf0e2c4, b: 0x9c4b30, cut: -0.02, fill: 1.2 }, { geo: plotModel(1, 3, 1), a: 0xe2c7a0, b: 0x3d5563, cut: -0.02, fill: 1.2 }, { geo: plotModel(2, 3, 0), a: 0xd8c4a4, b: 0x7a5230, cut: -0.02, fill: 1.2 }, { geo: tramModel(), a: 0xa63a2c, fill: 1.2 }, { geo: trainModel(1), fill: 1.2 }, { geo: spanTower(), cut: -0.1, fill: 1.3 }]);
    list.forEach((k, n) => (pics[`b${k}` as ToolId] = all[n])); [pics.homes, pics.trade, pics.yards, pics.tram, pics.rail, pics.span] = all.slice(list.length); setTool(tool); } catch { /* the buttons work without pictures */ }
}
const SWATCH: Partial<Record<ToolId, string>> = { homes: '#c4694c', trade: '#4f7d92', yards: '#a88645' };
function setTool(t: ToolId, g = group): void {
  tool = t; group = g; ghost = null; $('tag').hidden = true;
  const items = GROUPS.find(([n]) => n === g)?.[1] ?? [];
  $('groups').innerHTML = GROUPS.map(([n]) => `<button data-g="${n}" class="${n === g ? 'on' : ''}">${n}</button>`).join('');
  $('items').innerHTML = items.map(([id, n, p]) => { const at = city.waits(id), own = id[0] === 'b' && BUILDINGS[+id.slice(1)]!.grand && city.has(+id.slice(1)); return `<button data-t="${id}" class="${id === t ? 'on' : ''}${at || own ? ' later' : ''}" title="${esc(id[0] === 'b' ? BUILDINGS[+id.slice(1)]!.about : ABOUT[id] ?? n)}">${pics[id] ? `<img src="${pics[id]}" alt="">` : ''}${SWATCH[id] ? `<i class="sw" style="background:${SWATCH[id]}"></i>` : ''}${n}<small>${own ? 'Built' : at ? `🔒 ${STAGES[at][1]}` : p}</small></button>`; }).join('');
}
$('groups').onclick = (e) => {
  const g = (e.target as HTMLElement).closest('button')?.dataset.g; if (!g) return;
  if (g !== 'Move') { pick = -1; showCard(); }
  play.tap(); setTool(g === 'Move' ? 'pan' : GROUPS.find(([n]) => n === g)![1].find(([t]) => !city.waits(t) && !(t[0] === 'b' && BUILDINGS[+t.slice(1)]!.grand && city.has(+t.slice(1))))?.[0] ?? 'pan', g);
};
$('items').onclick = (e) => {
  const t = (e.target as HTMLElement).closest('button')?.dataset.t as ToolId | undefined; if (!t) return;
  const at = city.waits(t), about = t[0] === 'b' ? BUILDINGS[+t.slice(1)]!.about : ABOUT[t];
  if (at) { play.no(); say(`Opens when the town is a ${STAGES[at][1].toLowerCase()}, at ${num(STAGES[at][0])} people. ${about ?? ''}`); return; }
  play.tap(); setTool(t); if (about) say(about);
};

// ── Drawing strokes ────────────────────────────────────────────
let ghost: { tiles: number[]; ok: boolean; size?: number; type?: number } | null = null;
let start = -1, plan: number[] = [], cost = 0;
const sizeOf = (t: ToolId) => (t[0] === 'b' ? BUILDINGS[+t.slice(1)]!.size : 1);
/** The tiles a drag covers: a bent line for roads and walls, a box for plots and clearing. */
function cover(a: number, z: number): number[] {
  const [x1, y1] = xy(a), [x2, y2] = xy(z), out: number[] = [];
  if (tool === 'lane' || tool === 'avenue' || tool === 'wall' || tool === 'span' || tool === 'tram' || tool === 'rail') {
    const wide = Math.abs(x2 - x1) >= Math.abs(y2 - y1), cx = wide ? x2 : x1, cy = wide ? y1 : y2;
    const go = (ax: number, ay: number, bx: number, by: number) => { const n = Math.max(Math.abs(bx - ax), Math.abs(by - ay)); for (let k = 0; k <= n; k++) out.push((ay + Math.sign(by - ay) * k) * W + ax + Math.sign(bx - ax) * k); };
    go(x1, y1, cx, cy); go(cx, cy, x2, y2);
    return [...new Set(out)];
  }
  for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) out.push(y * W + x);
  return out;
}
function aim(from: number, to: number, px: number, py: number): void {
  const one = tool[0] === 'b';
  const tiles = one ? [to] : cover(from, to), checks = tiles.map((i) => city.check(tool, i));
  plan = tiles.filter((_, n) => checks[n].cost >= 0); cost = checks.reduce((s, q) => s + Math.max(0, q.cost), 0);
  const poor = !city.sandbox && cost > city.money, why = checks.find((q) => q.why)?.why;
  ghost = { tiles: plan.length ? plan : tiles, ok: plan.length > 0 && !poor, size: sizeOf(tool), type: one ? +tool.slice(1) : 0 };
  const tag = $('tag'); tag.hidden = false; tag.style.left = `${Math.max(80, Math.min(innerWidth - 80, px))}px`; tag.style.top = `${Math.max(130, py)}px`;
  tag.textContent = !plan.length ? why ?? 'Nothing to do here' : poor ? `Costs ${num(cost)}: too much` : `${num(cost)} crowns`;
}
function commit(): void {
  $('tag').hidden = true; ghost = null;
  if (!plan.length) { play.no(); return; }
  if (!city.sandbox && cost > city.money) { play.no(); say('Not enough crowns for that.'); return; }
  undo.push({ day: city.day, text: city.save() }); if (undo.length > 12) undo.shift();
  for (const i of plan) city.apply(tool, i);
  if (!speed) city.refresh();
  tool === 'clear' ? play.clear() : play.build();
  plan = []; hud(); keep(); if (tool[0] === 'b' && BUILDINGS[+tool.slice(1)]!.grand) { play.cheer(); say(`${BUILDINGS[+tool.slice(1)]!.name} is finished. The whole town has come out to look.`); setTool('pan', 'Move'); }
}
function takeBack(): void {
  const u = undo.pop();
  if (!u || city.day - u.day > DAYS) { undo.length = 0; say('Nothing recent to undo.'); return; }
  adopt(City.load(u.text)); play.tap(); say('Undone.');
}

// ── Pointer, wheel and keys ────────────────────────────────────
const map = $('map'), hands = new Map<number, { x: number; y: number }>();
let moved = 0, mode: '' | 'pan' | 'build' | 'pinch' = '', gap = 0, twist = 0;
map.oncontextmenu = (e) => e.preventDefault();
map.onpointerdown = (e) => {
  unlock(); map.setPointerCapture(e.pointerId); hands.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (hands.size === 2) { mode = 'pinch'; ghost = null; plan = []; $('tag').hidden = true; const [p, q] = [...hands.values()]; gap = Math.hypot(p.x - q.x, p.y - q.y); twist = 0; return; }
  if (hands.size > 1) return;
  moved = 0; const i = chart.toTile(e.clientX, e.clientY);
  if (tool === 'pan' || tool === 'ask' || e.button || i < 0) { mode = 'pan'; return; }
  mode = 'build'; start = i; aim(i, i, e.clientX, e.clientY);
};
map.onpointermove = (e) => {
  const h = hands.get(e.pointerId);
  if (!h) { if (e.pointerType === 'mouse' && tool !== 'pan' && tool !== 'ask') { const i = chart.toTile(e.clientX, e.clientY); if (i >= 0) aim(i, i, e.clientX, e.clientY); } return; }
  const dx = e.clientX - h.x, dy = e.clientY - h.y; moved += Math.abs(dx) + Math.abs(dy);
  if (mode === 'pinch' && hands.size >= 2) {
    const [a, z] = [...hands.values()], ox = (a.x + z.x) / 2, oy = (a.y + z.y) / 2, was = Math.atan2(z.y - a.y, z.x - a.x); h.x = e.clientX; h.y = e.clientY;
    const [p, q] = [...hands.values()], g = Math.hypot(p.x - q.x, p.y - q.y), mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2; let tw = Math.atan2(q.y - p.y, q.x - p.x) - was; if (Math.abs(tw) > 3) tw = 0;
    chart.drag(ox, oy, mx, my); chart.zoom(g / Math.max(1, gap), mx, my); twist += tw; if (Math.abs(twist) > 0.2) { chart.turn += tw; chart.yaw = chart.turn; } gap = g; return;
  }
  const fx = h.x, fy = h.y; h.x = e.clientX; h.y = e.clientY;
  if (mode === 'pan') chart.drag(fx, fy, e.clientX, e.clientY);
  else if (mode === 'build') { const i = chart.toTile(e.clientX, e.clientY); if (i >= 0) aim(tool[0] === 'b' ? i : start, i, e.clientX, e.clientY); }
};
map.onpointerup = (e) => {
  hands.delete(e.pointerId);
  if (mode === 'build') commit(); else if (mode === 'pan' && moved < 8) { const i = chart.toTile(e.clientX, e.clientY); if (e.button && tool !== 'pan') setTool('pan', 'Move'); else inspect(i); }
  if (!hands.size) mode = ''; else if (mode !== 'pinch') mode = '';
};
map.onpointercancel = (e) => { hands.delete(e.pointerId); mode = ''; ghost = null; plan = []; $('tag').hidden = true; };
map.onpointerleave = () => { if (!hands.size) { ghost = null; $('tag').hidden = true; } };
map.addEventListener('wheel', (e) => { e.preventDefault(); chart.zoom(Math.exp(-e.deltaY * 0.0012), e.clientX, e.clientY); }, { passive: false });
const keys = new Set<string>();
onkeydown = (e) => {
  if ((e.target as HTMLElement).tagName === 'INPUT' || !playing) return;
  const k = e.key.toLowerCase();
  if (!$('sheet').hidden) { if (k === 'escape') close(); return; }
  if (k === ' ') { e.preventDefault(); setSpeed(speed ? 0 : 1); } else if ('123'.includes(k)) setSpeed(+k);
  else if (k === 'escape') { setTool('pan', 'Move'); inspect(-1); } else if (k === 'z') takeBack(); else if (k === 'q') chart.turn -= Math.PI / 4; else if (k === 'e') chart.turn += Math.PI / 4; else keys.add(k);
};
onkeyup = (e) => keys.delete(e.key.toLowerCase());
onblur = () => keys.clear();

// ── What is this? ──────────────────────────────────────────────
function inspect(i: number): void { pick = pick === i ? -1 : i; showCard(); }
function showCard(): void {
  const el = $('card'); el.hidden = pick < 0; if (pick < 0) return;
  const c = city, i = pick, k = c.kind[i], land = ['Channel', 'Mudflat', 'Meadow', 'Ridge'][c.elev[i]];
  let name = c.wood[i] ? 'Copse' : land, text = c.elev[i] === MUD ? 'Costs more to build on, and floods first.' : c.elev[i] === RIDGE ? 'High and dry: surges never reach it.' : c.elev[i] === SEA ? 'Roads cross water as bridges, at five times the price.' : 'Good building land.';
  let good = '';
  if (isRoad(k)) { name = k === SPAN ? 'Grand bridge' : c.elev[i] === SEA ? 'Bridge' : k === LANE ? 'Lane' : 'Avenue'; text = `Traffic: ${Math.round(c.traffic[i] * 100)}% of what it can carry.${c.traffic[i] > 1 && k === LANE ? ' Widen it to an avenue.' : ''}${c.track[i] & TRAM ? c.live[i] & TRAM ? ' Trams run here.' : ' Tram rails, but no trams: put a depot beside the line.' : ''}${c.track[i] & TRAIN ? ' Level crossing.' : ''}`; }
  else if (k === RAIL) { name = 'Railway'; text = c.live[i] & TRAIN ? 'Trains run here.' : 'No trains yet. The line must pass a station, and reach another one or the edge of the map.'; }
  else if (k === WALL) { name = 'Sea wall'; text = 'Storm surges cannot pass it.'; }
  else if (k === BUILDING) { const q = BUILDINGS[c.type[i]]!; name = q.name; const t = c.type[i]; text = `${q.about} Costs ${q.upkeep} crowns a month.${t === DEPOT ? ` All trams carry ${num(c.riders.tram)} riders.` : t === FERRY ? ` All ferries carry ${num(c.riders.ferry)} riders.` : t === STATION ? ` Trains carry ${num(c.riders.rail)} riders${c.linked ? ', and the line reaches the world outside' : ''}.` : q.beds ? ` The town has ${num(c.visitors)} visitors and ${num(c.beds)} beds.` : ''}`; good = 'Working well.'; }
  else if (isPlot(k)) {
    const n = HOLDS[k][c.lvl[i]]; name = k === HOMES ? 'Homes' : k === TRADE ? 'Trade' : 'Yards';
    text = `${c.lvl[i] ? `Size ${c.lvl[i]} of 5, ${n} ${k === HOMES ? 'people' : 'jobs'}` : 'Marked out, not built yet'}. ${land}. Land value ${Math.round(c.value[i])}, smoke ${Math.round(c.smoke[i])}, crime ${Math.round(c.crime[i])}.`;
    if (k === HOMES && c.lvl[i]) text += `</p><p class="folk">${household(c, i)}`; if (c.ride[i] > 0.02) text += `</p><p>${Math.round(c.ride[i] * 100)}% travel by tram, ferry or train.`;
    good = c.lvl[i] === 5 ? 'Thriving.' : 'Has all it needs, and will grow in time.';
  }
  const w = c.wants(i);
  el.innerHTML = `<button class="x" aria-label="Close">✕</button><h3>${name}</h3><p>${text}</p>${c.fire[i] ? '<p class="bad"><b>On fire!</b></p>' : ''}${w.length ? `<ul>${w.map((t) => `<li>${t}</li>`).join('')}</ul>` : good ? `<p class="good">${good}</p>` : ''}`;
  el.querySelector('button')!.onclick = () => inspect(-1);
}

// ── Top strip, notes and goals ─────────────────────────────────
let shown = -1, asked = 0;
const SPEEDS = ['❚❚', '▶', '▶▶', '▶▶▶'];
function setSpeed(n: number): void { speed = n; $('speed').innerHTML = SPEEDS.map((s, k) => `<button data-s="${k}" class="${k === n ? 'on' : ''}" aria-label="${['Pause', 'Slow', 'Quick', 'Fast'][k]}">${s}</button>`).join(''); }
$('speed').onclick = (e) => { const s = (e.target as HTMLElement).closest('button')?.dataset.s; if (s) { play.tap(); setSpeed(+s); } };
const stamp = (day: number) => `${MONTHS[Math.floor(day / DAYS) % 12]} ${(day % DAYS) + 1}, year ${Math.floor(day / DAYS / 12) + 1}`;
function hud(): void {
  const c = city, net = c.net$();
  $('town').textContent = c.name; $('when').textContent = `${STAGES[c.stage][1]} · ${stamp(c.day)}`;
  $('money').textContent = c.sandbox ? '∞ crowns' : `${num(c.money)} crowns`; $('money').className = c.money < 0 ? 'bad' : '';
  $('flow').textContent = `${net >= 0 ? '+' : '−'}${num(Math.abs(net))} a month`; $('flow').className = net < 0 ? 'bad' : 'good';
  $('pop').textContent = `${num(c.pop)} people`; $('mood').innerHTML = `Mood ${Math.round(c.happy)}${c.visitors >= 5 ? `<em> · ${num(c.visitors)} visitors</em>` : ''}`; if (c.stage !== shown) { shown = c.stage; setTool(tool); }
  const a = c.ask, pill = $('ask'); pill.hidden = !a; if (a) pill.innerHTML = `<b>${TALES[a.kind].title}</b><small>${a.name} is waiting, for ${Math.max(1, a.until - c.day)} more days</small>`;
  $('tides').innerHTML = ([['Homes', c.demand.homes, '#c4694c'], ['Trade', c.demand.trade, '#4f7d92'], ['Yards', c.demand.yards, '#a88645']] as const)
    .map(([n, v, col]) => `<div class="tide"><div aria-label="${n} demand ${Math.round(v * 100)}"><u style="background:${col};${v >= 0 ? `left:50%;width:${v * 50}%` : `right:50%;width:${-v * 50}%;opacity:.45`}"></u></div>${n}</div>`).join('');
  const s = SCENARIOS.find((q) => q.id === c.scenario), g = $('goal'); g.hidden = !s;
  if (s) g.innerHTML = `<b>${s.name}</b><br>${s.goal}<br>${s.progress(c)}<br>${Math.max(0, s.years * 12 - c.month)} months left`;
}
const FACES = { ledger: 'Orsolo Finch, ledger', works: 'Idony Marsh, works', people: 'Pip Harrowgate, townsfolk', harbor: 'Captain Teal, harbor' };
function say(text: string, bad = false, at?: number): void {
  const el = document.createElement('button'); el.textContent = text; if (bad) el.className = 'bad';
  el.onclick = () => { if (at !== undefined && at >= 0) look(at); el.remove(); };
  const box = $('toast'); box.append(el); while (box.children.length > 2) box.firstChild!.remove();
  setTimeout(() => el.remove(), 7000);
}
function look(i: number): void { [chart.cam.x, chart.cam.y] = xy(i).map((v) => v + 0.5); chart.cam.z = Math.max(chart.cam.z, 22); pick = i; showCard(); }
function gossip(): void {
  const fresh = city.news.filter((n) => n.day > heard); if (!fresh.length) return;
  heard = city.day; const n = fresh.find((q) => q.bad) ?? fresh[0]; say(`${FACES[n.who]}: ${n.text}`, n.bad, n.at); n.bad ? play.bad() : play.news();
}

/** Somebody is at the door. It opens by itself unless you are busy building or in a hurry. */
function knock(): void { const a = city.ask; if (!a || a.id === asked) return; asked = a.id; play.knock(); if (tool === 'pan' && speed < 3) askSheet(); }
// ── Sheets ─────────────────────────────────────────────────────
let held = 0;
function open(html: string): HTMLElement { if ($('sheet').hidden) { held = speed; setSpeed(0); } $('sheet').hidden = false; $('page').innerHTML = html; $('page').scrollTop = 0; return $('page'); }
function close(): void { if (!playing) return; $('sheet').hidden = true; setSpeed(held); hud(); }
$('sheet').onclick = (e) => { if (e.target === $('sheet')) close(); };
const on = (id: string, f: () => void) => { const el = document.getElementById(id); if (el) el.onclick = () => { unlock(); play.tap(); f(); }; };

function ledger(): void {
  const c = city; c.ledger = c.budget();
  const line = (n: string, id: string, v: number, max: number, got: number, unit = '%') => `<label class="slide">${n}<input type="range" id="${id}" min="0" max="${max}" step="${max > 20 ? 5 : 1}" value="${v}"><span>${v}${unit}</span><span class="${got < 0 ? 'bad' : 'good'}">${num(got)}</span></label>`;
  const l = c.ledger;
  open(`<h2>Ledger</h2><p>Monthly balance: <b class="${c.net$() < 0 ? 'bad' : 'good'}">${num(c.net$())} crowns</b></p>
    <h3>Taxes</h3>${line('Homes', 'tax-homes', c.tax.homes, 20, l.homes)}${line('Trade', 'tax-trade', c.tax.trade, 20, l.trade)}${line('Yards', 'tax-yards', c.tax.yards, 20, l.yards)}<p>Around 8% suits everyone. Higher taxes drive people away.</p>
    ${([['Visitors', l.visitors], ['Trams, ferries and trains', l.travel], ['Town rules and deals', l.rules]] as const).map(([n, v]) => (Math.round(v) ? `<p class="sum">${n}<b class="${v < 0 ? 'bad' : 'good'}">${num(v)}</b></p>` : '')).join('')}
    <h3>Funding</h3>${line('Roads', 'fund-roads', c.fund.roads, 120, l.roads)}${line('Supply', 'fund-utilities', c.fund.utilities, 120, l.utilities)}${line('Services', 'fund-services', c.fund.services, 120, l.services)}
    <h3>Loan</h3><p>${c.loan ? `You owe ${num(c.loan)} crowns, paying ${num(-l.loan)} a month.` : 'No loan.'}</p>
    <div class="row"><button id="borrow" ${c.loan > 5000 ? 'disabled' : ''}>Borrow 5,000</button><button id="repay" ${c.loan > 0 && c.money > 0 ? '' : 'disabled'}>Repay what you can</button></div>
    <h3>People over time</h3><canvas class="graph" id="graph" width="500" height="90"></canvas><div class="row"><button id="ok">Done</button></div>`);
  for (const [set, names] of [['tax', ['homes', 'trade', 'yards']], ['fund', ['roads', 'utilities', 'services']]] as const) for (const n of names) {
    const el = $<HTMLInputElement>(`${set}-${n}`);
    el.oninput = () => { (el.nextElementSibling as HTMLElement).textContent = `${el.value}%`; (c[set] as Record<string, number>)[n] = +el.value; };
    el.onchange = () => { const y = $('page').scrollTop; ledger(); $('page').scrollTop = y; };
  }
  on('borrow', () => { c.borrow(); ledger(); }); on('repay', () => { const p = Math.min(c.loan, Math.max(0, c.money)); c.loan -= p; c.money -= p; ledger(); }); on('ok', () => { keep(); close(); });
  const g = $<HTMLCanvasElement>('graph').getContext('2d')!, d = c.history, top = Math.max(10, ...d);
  g.strokeStyle = '#e0a94a'; g.lineWidth = 2; g.beginPath(); d.forEach((v, n) => g.lineTo(d.length < 2 ? 0 : n / (d.length - 1) * 498 + 1, 86 - v / top * 80)); g.stroke();
}
function askSheet(): void {
  const c = city, a = c.ask; if (!a) { close(); return; } const t = TALES[a.kind];
  open(`<h2>${t.title}</h2><p class="from"><b>${a.name}</b> ${t.who}.</p><p>${t.text(c, a)}</p><div class="list">${t.choices.map((q, n) => { const cost = c.priceOf(n), poor = !c.sandbox && cost > Math.max(0, c.money); return `<button data-n="${n}" ${poor ? 'disabled' : ''}><b>${q.label}</b><small>${q.note}${cost ? `. Costs ${num(cost)} crowns` : ''}</small></button>`; }).join('')}</div><div class="row">${a.at >= 0 ? '<button id="see">Show me where</button>' : ''}<button id="wait">Decide later</button></div>`);
  on('see', () => { close(); look(a.at); }); on('wait', close);
  $('page').querySelectorAll<HTMLElement>('[data-n]').forEach((el) => (el.onclick = () => { const said = c.answer(+el.dataset.n!); if (!said) return; heard = c.day; if (!speed) c.refresh(); play.news(); keep(); open(`<h2>${t.title}</h2><p>${said}</p><div class="row"><button id="ok" class="on">Carry on</button></div>`); on('ok', close); hud(); }));
}
/** The town hall: how the town is doing, what comes next, and its rules. */
function hall(): void {
  const c = city, next = STAGES[c.stage + 1], used = LAWS.filter((l) => c.law(l.id)).length, opens = [...BUILDINGS.flatMap((q) => (q && q.stage === c.stage + 1 ? [q.name] : [])), ...(Object.keys(OPENS) as ToolId[]).filter((t) => OPENS[t] === c.stage + 1).map((t) => ({ tram: 'Tram lines', rail: 'Railways', span: 'Grand bridges' } as Record<string, string>)[t])], marks = BUILDINGS.flatMap((q, n) => (q?.grand && c.has(n) ? [q.name] : [])), ride = c.riders.tram + c.riders.ferry + c.riders.rail;
  open(`<h2>Town hall</h2><p><b>${STAGES[c.stage][1]}</b>${next ? `. Next: <b>${next[1]}</b> at ${num(next[0])} people.` : ', and there is nothing grander.'}</p>${next ? `<div class="meter"><u style="width:${Math.min(100, c.pop / next[0] * 100)}%"></u></div><p><small>${opens.length ? `Opens: ${opens.join(', ')}. ` : ''}Room for ${Math.min(6, c.stage + 2)} rules.</small></p>` : ''}
    <p>${num(c.visitors)} visitors, ${num(c.beds)} beds${c.linked ? ', and a railway to the outside world' : ''}. ${ride ? `${num(ride)} people ride: ${num(c.riders.tram)} by tram, ${num(c.riders.ferry)} by ferry, ${num(c.riders.rail)} by train.` : 'Everybody goes by road.'} ${marks.length ? `Landmarks: ${marks.join(', ')}.` : 'No landmarks yet.'}</p>
    <h3>Rules, ${used} of ${c.seats}</h3><div class="list laws">${LAWS.map((l) => { const at = c.sandbox || c.stage >= l.stage ? 0 : l.stage, is = c.law(l.id); return `<button data-l="${l.id}" class="${is ? 'on' : ''}" ${at || (!is && used >= c.seats) ? 'disabled' : ''}><b>${is ? '✔ ' : ''}${l.name}</b><small>${at ? `🔒 ${STAGES[at][1]}` : `${l.good}. <i>${l.bad}.</i>`}</small></button>`; }).join('')}</div><div class="row"><button id="ok">Done</button></div>`);
  on('ok', () => { keep(); close(); });
  $('page').querySelectorAll<HTMLElement>('[data-l]').forEach((el) => (el.onclick = () => { const id = el.dataset.l as LawId, y = $('page').scrollTop; if (c.laws[id]) delete c.laws[id]; else c.laws[id] = true; play.tap(); if (!speed) c.refresh(); hall(); $('page').scrollTop = y; }));
}
function views(): void {
  open(`<h2>Map views</h2><div class="grid2">${VIEWS.map(([v, n, t]) => `<button data-v="${v}" class="${chart.view === v ? 'on' : ''}">${n}<br><small>${t}</small></button>`).join('')}</div>`)
    .onclick = (e) => { const el = (e.target as HTMLElement).closest('button'); if (el && el.dataset.v !== undefined) { chart.view = el.dataset.v as typeof chart.view; $('page').onclick = null; $('views-btn').classList.toggle('on', !!chart.view); close(); } };
}
function newsSheet(): void {
  open(`<h2>News of ${esc(city.name)}</h2>${city.news.map((n, k) => `<div class="news"><small>${stamp(n.day)} · ${FACES[n.who]}</small><br>${n.text}${n.at !== undefined && n.at >= 0 ? ` <button data-n="${k}">Show me</button>` : ''}</div>`).join('') || '<p>All quiet so far.</p>'}<div class="row"><button id="ok">Done</button></div>`);
  $('page').querySelectorAll<HTMLElement>('[data-n]').forEach((el) => (el.onclick = () => { const at = city.news[+el.dataset.n!].at!; close(); look(at); })); on('ok', close);
}
function help(back: () => void): void {
  open(`<h2>How to play</h2>
    <p><b>1. Lay a lane</b> on dry land. Roads carry power and water too, so everything on connected roads shares them. Plots must be within two tiles of a road.</p>
    <p><b>2. Mark out plots.</b> Homes bring people, yards and trade give them work. The three gauges at the top fill to the right when more of that kind is wanted.</p>
    <p><b>3. Supply it.</b> Add wind sails and a spring pump beside a road, then press ▶.</p>
    <p><b>4. Tap any plot</b> to learn what is holding it back.</p>
    <p><b>5. Grow up.</b> Schools, infirmaries, watch houses and gardens let plots grow taller. Keep smoky yards and peat burners away from homes, and widen jammed lanes to avenues.</p>
    <p><b>6. Beat the traffic.</b> Lay a tram line along roads from homes to work, with a depot beside it. Ferries link landings on the same water. A railway to the edge of the map brings the world to you.</p>
    <p><b>7. Show off.</b> New buildings open as the town grows. Landmarks bring visitors, inns give them beds, and both bring money. In the town hall you can set the town's rules.</p>
    <p><b>People will come to see you.</b> There is rarely one right answer, and some of them come back.</p>
    <p><b>Mind the water.</b> Mudflats flood first; ridges never do. Sea walls hold a surge back.</p>
    <p><b>Moving around:</b> two fingers to move and zoom, or the mouse wheel and right-drag. Keys: WASD or arrows to move, space to pause, 1 to 3 for speed, Q and E to turn the view (or twist with two fingers), Z to undo, Esc to put a tool down.</p>
    <div class="row"><button id="ok" class="on">Got it</button></div>`); on('ok', back);
}
function title(): void {
  const saved = playing || !!read(SAVE); document.body.classList.toggle('home', !playing); if (!playing) stageShow();
  open(`<h1>Gridhaven</h1><p>Raise a harbor town on a tidal delta, one lane at a time.</p>
    <div class="list">${saved ? `<button id="go" class="on">${playing ? 'Back to town' : 'Continue your town'}</button>` : ''}
    <button id="new" class="${saved ? '' : 'on'}">New town<small>An open-ended game on a fresh delta</small></button>
    <button id="tales">Scenarios<small>${done.size} of ${SCENARIOS.length} finished</small></button><button id="how">How to play</button></div>
    <div class="pair"><label class="tick"><input type="checkbox" id="snd" ${isMuted() ? '' : 'checked'}> Sound</label><label class="tick"><input type="checkbox" id="mus" ${hasMusic() ? 'checked' : ''}> Music</label></div>
    <label class="tick"><input type="checkbox" id="sky" ${chart.nights ? 'checked' : ''}> Let night fall</label>
    <div class="row">Graphics <span class="seg" id="look">${(['low', 'medium', 'high'] as const).map((q) => `<button data-q="${q}" class="${chart.stage.quality === q ? 'on' : ''}">${q[0].toUpperCase() + q.slice(1)}</button>`).join('')}</span></div>
    ${playing ? `<label class="tick"><input type="checkbox" id="dis" ${city.disasters ? 'checked' : ''}> Storms, fires, fog and sinking ground</label>` : ''}
    <div class="row"><a href="/">⬅ All games</a></div>`);
  on('go', () => { if (!playing) { try { begin(City.load(read(SAVE)!)); } catch { say('That save could not be opened.', true); freshSheet(); } } else close(); });
  on('new', freshSheet); on('tales', tales); on('how', () => help(title));
  $<HTMLInputElement>('sky').onchange = (e) => { chart.nights = (e.target as HTMLInputElement).checked; write(NIGHTS, chart.nights ? '1' : '0'); };
  $('look').onclick = (e) => { const q = (e.target as HTMLElement).closest('button')?.dataset.q as 'low' | 'medium' | 'high' | undefined; if (!q) return; play.tap(); chart.setQuality(q); $('look').querySelectorAll('button').forEach((el) => el.classList.toggle('on', el.dataset.q === q)); };
  $<HTMLInputElement>('snd').onchange = (e) => setMuted(!(e.target as HTMLInputElement).checked);
  $<HTMLInputElement>('mus').onchange = (e) => setMusic((e.target as HTMLInputElement).checked);
  const d = document.getElementById('dis') as HTMLInputElement | null; if (d) d.onchange = () => { city.disasters = d.checked; };
}
const warn = () => (playing || read(SAVE) ? '<p class="bad">This replaces your current town.</p>' : '');
function freshSheet(): void {
  let c = newCity(1 + Math.floor(Math.random() * 99999));
  open(`<h2>New town</h2><label>Name <input id="nm" maxlength="24" value="Gridhaven" style="font:inherit;padding:8px;width:60%"></label>
    <p><canvas id="mini" width="288" height="288" style="width:min(288px,100%);border:1px solid var(--ink);image-rendering:pixelated"></canvas></p>
    <label class="tick"><input type="checkbox" id="dis" checked> Storms, fires, fog and sinking ground</label><label class="tick"><input type="checkbox" id="box"> Sandbox: unlimited crowns</label>${warn()}
    <div class="row"><button id="ok" class="on">Found the town</button><button id="again">Another map</button><button id="back">Back</button></div>`);
  const mini = () => { const g = $<HTMLCanvasElement>('mini').getContext('2d')!; for (let i = 0; i < W * H; i++) { const [x, y] = xy(i); g.fillStyle = c.wood[i] ? '#8fae78' : ['#a8c6c2', '#c9b78c', '#e6e2bd', '#c2ae78'][c.elev[i]]; g.fillRect(x * 4, y * 4, 4, 4); } };
  mini(); on('again', () => { c = newCity(1 + Math.floor(Math.random() * 99999)); mini(); }); on('back', title);
  on('ok', () => { c.name = $<HTMLInputElement>('nm').value.trim() || 'Gridhaven'; c.disasters = $<HTMLInputElement>('dis').checked; c.sandbox = $<HTMLInputElement>('box').checked; begin(c); });
}
function tales(): void {
  open(`<h2>Scenarios</h2>${warn()}<div class="list">${SCENARIOS.map((s) => `<button data-id="${s.id}">${done.has(s.id) ? '✔ ' : ''}<b>${s.name}</b><small>${s.tale}</small><small><b>Goal:</b> ${s.goal} ${s.years} years.</small></button>`).join('')}</div><div class="row"><button id="back">Back</button></div>`);
  on('back', title);
  $('page').querySelectorAll<HTMLElement>('[data-id]').forEach((el) => (el.onclick = () => { const s = SCENARIOS.find((q) => q.id === el.dataset.id)!; open('<h2>Drawing the chart…</h2>'); setTimeout(() => { const c = s.setup(); c.scenario = s.id; begin(c); }, 40); }));
}
function finish(): void {
  const won = city.result === 'won', s = SCENARIOS.find((q) => q.id === city.scenario);
  if (won) { play.cheer(); done.add(city.scenario); write(DONE, JSON.stringify([...done])); } else play.bad();
  open(`<h2>${won ? 'Well done!' : s && city.debtMonths < 12 ? 'Time is up' : 'The bank has taken the town'}</h2><p>${won ? `${s!.name} is complete, in ${city.month} months.` : s ? `The goal was: ${s.goal}` : 'A year of debt was too much. Try a lighter touch with services early on.'}</p>
    <div class="row">${won ? '<button id="on" class="on">Keep playing</button>' : ''}<button id="menu">Menu</button></div>`);
  on('on', () => { city.scenario = ''; city.result = ''; keep(); close(); }); on('menu', () => { try { localStorage.removeItem(SAVE); } catch { /* private mode */ } playing = false; title(); });
}
new ResizeObserver(() => document.documentElement.style.setProperty('--bar', `${$('top').offsetHeight + 16}px`)).observe($('top'));
on('hall-btn', hall); on('ask', askSheet); on('menu-btn', title); on('money-btn', ledger); on('ledger-btn', ledger); on('views-btn', views); on('news-btn', newsSheet); on('undo-btn', takeBack);

// ── Saving and the clock ───────────────────────────────────────
function keep(): void {
  if (!playing || city.result === 'lost') return;
  const ok = write(SAVE, city.save());
  if (!ok && !saveFailed) say('This browser is not letting the game save.', true); saveFailed = !ok;
}
function adopt(c: City): void { city = c; heard = c.day; asked = 0; shown = -1; chart.repaint(c); pick = -1; showCard(); hud(); }
function begin(c: City): void {
  playing = true; show = null; chart.turn = chart.yaw = 0; document.body.classList.remove('home'); undo.length = 0; chart.view = ''; $('views-btn').classList.remove('on'); adopt(c); setTool('pan', 'Move');
  let sx = 0, sy = 0, n = 0; for (let i = 0; i < W * H; i++) if (c.kind[i] !== EMPTY && c.kind[i] <= BUILDING) { const [x, y] = xy(i); sx += x; sy += y; n++; }
  chart.cam = { x: n ? sx / n : W / 2, y: n ? sy / n : H / 2, z: n ? 18 : Math.max(9, Math.min(innerWidth, innerHeight) / 46) };
  held = 0; close(); keep();
  if (!read(SEEN)) { write(SEEN, '1'); help(close); }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) keep(); });
addEventListener('pagehide', keep);
const PACE = [0, 2.5, 8, 26];
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  const push = 14 * dt * 20 / chart.cam.z;
  if (keys.size) chart.push(((keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0)) * push, ((keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0)) * push);
  if (playing && speed && $('sheet').hidden) {
    owed += dt * PACE[speed]; const until = performance.now() + 12; let ran = false;
    while (owed >= 1 && performance.now() < until) { owed--; city.tick(); ran = true; if (city.day % DAYS === 0) { judge(city); keep(); if (city.result) { hud(); finish(); break; } } }
    owed = Math.min(owed, 3);
    if (ran) { hud(); passing([...(city.riders.tram >= 1 ? ['tram' as const] : []), ...(city.riders.rail >= 1 || city.linked ? ['rail' as const] : []), ...(city.riders.ferry >= 1 ? ['ferry' as const] : [])]); gossip(); if (playing && !city.result) knock(); if (pick >= 0) showCard(); }
  }
  if (show) { chart.turn = chart.yaw = Math.sin(now / 60000) * 0.9 - 0.35; const side = innerWidth > 640 ? -5 : 0, c = Math.cos(chart.yaw), s = Math.sin(chart.yaw), down = innerWidth > 640 ? 0 : 4; chart.cam.x = heart.x + Math.sin(now / 23000) * 4 + side * c + down * s; chart.cam.y = heart.y + Math.cos(now / 29000) * 4 - side * s + down * c; }
  chart.draw(show ?? city, now, dt, ghost, show ? -1 : pick, !playing || (!speed && !!$('sheet').hidden) ? !show : false); hum();
  requestAnimationFrame(frame);
}
setTool('pan', 'Move'); setSpeed(0); hud(); title(); requestAnimationFrame(frame); setTimeout(snap, 600);
if (import.meta.env.DEV) Object.assign(window, { gridhaven: { get city() { return city; }, chart, begin, City } });
