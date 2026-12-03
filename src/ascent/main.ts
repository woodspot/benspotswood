// Ascent: menus, panels, the rocket designer, flights and the game loop.
import {
  BKind, BUILDINGS, BUILD_ORDER, Cost, GEAR, GOALS, Gear, PAD_UPGRADE, PARTS, PART_ORDER, PartId, RES, RES_LIST, RES_MASS, Res, SITES, SPECS,
  SiteType, TECH, TECHS, TechId, WEATHER, ZONES, costText, fmt,
} from './data';
import { stageProp } from './physics';
import { Ascent, DV, DesignPart, EARTH, LFUELS, FUEL_NAME, MARS_DV, MOON_DIST, PLANETS, Planet, WINDOW_HALF_H, abortAscent, altitude, giveControl, orbitOf, runToEnd, speed, stageNow, stepAscent, takeControl } from './physics';
import { EXAMPLES } from './designs';
import { FlyMark, Hit, Renderer, View, drawRocket, rocketSize } from './render';
import {
  AU, BodyId, Craft, Ctl, FS, Hold, Node, Prediction, SB, advance, airDensity, airVel, altOf, burnTime, canKepler, coastTo, craftDv, craftMass, craftThrust,
  headingOf, kepOf, keplerCoast, nodeAt, nodeDv, nodeLeft, phaseHint, planCapture, planCircularise, planCorrection, planTransfer, predict, speedOf, surfaceSpeeds, timeToAnomaly,
} from './space';
import * as G from './sim';
import { State, touchOk } from './sim';
import { engine, isMuted, setMuted, sfx, unlock } from './sound';
import { getUnits, loc, setUnits } from './units';
import * as AP from './autopilot';
import { FUELS, Issue, checkDesign, fixIndex, fixParts, fuelTag, partNeeds } from './checks';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('view');
const R = new Renderer(canvas);

let s: State | null = null;
const view: View = { mode: 'site', w: 800, h: 600, camX: 0, sel: null, ghost: null, now: 0, spaceSel: null };
const SPEEDS = [0, 1, 3, 10, 30, 100, 300];
let speedIdx = 1;
let buildKind: BKind | null = null;
type SheetKind = 'build' | 'research' | 'people' | 'rockets' | 'log' | 'menu' | 'bld' | 'exp' | 'space' | 'newsite';
let sheet: SheetKind | null = null;
let hits: Hit[] = [];
let flight: { a: Ascent; parts: DesignPart[]; siteType: SiteType; launchT: number; speed: number; endAt: number; logN: number; ctlKey: string; zoom: number; map: boolean } | null = null;
/** Steering held down (-1 towards straight up, 1 towards flat), from the on-screen buttons or the keyboard. */
let steer = 0;
let landing: { parts: DesignPart[]; type: SiteType; t0: number; ok: boolean; rep: G.Report; up?: boolean } | null = null;
let modalOpen = false;
let goalMin = false;
let lastSave = 0;
let lastUi = 0;
const esc = (t: string) => t.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]!));

// ---------- menu ----------
function showMenu() {
  $('menu').hidden = false;
  $('game').hidden = true;
  $('m-continue').hidden = !G.hasSave();
  $('m-sandbox').textContent = G.hasSave(localStorage, G.SANDBOX_KEY) ? '🧪 Sandbox (continue)' : '🧪 Sandbox: build and launch for fun';
  engine(0);
}
function startSandbox(fresh: boolean) {
  const l = fresh ? null : G.load(localStorage, G.SANDBOX_KEY);
  start(l ?? G.newSandbox());
  if (!l) setTimeout(() => showCard(`<h2><span class="big">🧪</span> Sandbox</h2>
    <p>Everything is researched, resources never run out, and rockets are built the moment you press Build.</p>
    <ul><li>Launch pads are ready at Haven, Shackleton Rim on the Moon, Arcadia Base on Mars and Occator Camp on Ceres.</li><li>Open 🚀 Rockets, then 🏭 Design a rocket. The examples are a good start.</li><li>On the 🌍 Space map you can jump straight to the next window to any planet.</li></ul>
    <p class="dim">The sandbox saves separately: your main game is safe.</p>
    <div class="actions"><button class="btn" data-act="card-close">Let's fly</button></div>`), 50);
}
$('m-sandbox').addEventListener('click', () => { unlock(); startSandbox(false); });
$('m-continue').addEventListener('click', () => { unlock(); const l = G.load(); if (l) start(l); });
$('m-new').addEventListener('click', () => {
  unlock();
  if (G.hasSave() && !confirm('Start a new game? Your saved game will be replaced.')) return;
  start(G.newGame());
  setTimeout(() => showCard(`<h2><span class="big">🏕️</span> Day 1</h2>
    <p>The cities fell a generation ago. Three of you camp at the edge of the ruins with a tent, a pedal generator and a little food.</p>
    <p>Somewhere out there are the old spaceports. If you can rebuild enough — metal, fuel, electronics, people — you can leave.</p>
    <ul><li>Tap a building, then <b>+</b> to put someone to work.</li><li>Anyone without a job builds what you place.</li><li>Follow the goal in the top-left.</li></ul>
    <div class="actions"><button class="btn" data-act="card-close">Let's begin</button></div>`), 50);
});
$('m-how').addEventListener('click', () => { $('how').hidden = !$('how').hidden; });

function start(state: State) {
  s = state;
  $('menu').hidden = true;
  $('game').hidden = false;
  view.mode = 'site';
  view.sel = null;
  sheet = null;
  closeSheet();
  layout();
  centreOnCamp();
  G.checkGoals(s);
  refreshUi(true);
}
function centreOnCamp() {
  if (!s) return;
  const st = G.curSite(s);
  const S = R.slot();
  const home = st.bld.find((b) => b.kind === 'shelter' || b.kind === 'habitat') ?? st.bld[0];
  view.camX = home ? home.x * S - view.w / 2 + S : (SITES[st.type].width * S) / 2 - view.w / 2;
  clampCam();
}
function clampCam() {
  if (!s) return;
  const S = R.slot();
  const W = SITES[G.curSite(s).type].width * S;
  view.camX = Math.max(-S * 3, Math.min(W - view.w + S * 3, view.camX));
  if (W + S * 6 < view.w) view.camX = (W - view.w) / 2;
}

// ---------- layout ----------
function layout() {
  view.w = window.innerWidth;
  view.h = window.innerHeight;
  R.resize(view.w, view.h);
  const top = (document.querySelector('.top') as HTMLElement).offsetHeight || 40;
  document.documentElement.style.setProperty('--top-h', top + 'px');
  clampCam();
}
window.addEventListener('resize', layout);

// ---------- toasts ----------
function toast(text: string) {
  const el = document.createElement('div');
  el.className = 'msg';
  el.textContent = loc(text);
  $('msgs').prepend(el);
  while ($('msgs').children.length > 4) $('msgs').lastElementChild!.remove();
  setTimeout(() => el.remove(), 5200);
}

// ---------- the loop ----------
let lastT = performance.now();
function frame(now: number) {
  const dt = Math.min(0.1, (now - lastT) / 1000);
  lastT = now;
  view.now = now / 1000;
  if (s) {
    if (flight) flightFrame(dt);
    else if (fly) flyFrame(dt);
    else if (landing) landingFrame();
    else {
      if (!modalOpen && SPEEDS[speedIdx] > 0) G.tick(s, dt * G.HOURS_PER_SEC * SPEEDS[speedIdx]);
      while (s.toasts.length) { const t = s.toasts.shift()!; toast(t); if (t.includes('built')) sfx('build'); else if (t.includes('joined')) sfx('recruit'); }
      if (!modalOpen && s.reports.length) showReport(s.reports.shift()!);
      view.padRight = sheet && view.w > 760 ? 440 : 0;
      if (view.mode === 'space') hits = R.drawSpace(s, view);
      else R.drawSite(s, G.curSite(s), view);
      if (now - lastUi > 350) { lastUi = now; refreshUi(false); }
      if (now - lastSave > 20_000) { lastSave = now; G.save(s); }
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
document.addEventListener('visibilitychange', () => { if (document.hidden && s) G.save(s); });
window.addEventListener('beforeunload', () => { if (s) G.save(s); });

// ---------- top bar, resources, goal ----------
function refreshUi(full: boolean) {
  if (!s) return;
  const st = G.curSite(s);
  // Site tabs
  const tabs = s.sites.map((x) => `<button class="site-tab ${x.id === s!.cur && view.mode === 'site' ? 'on' : ''}" data-act="site" data-v="${x.id}">${SITES[x.type].icon} ${esc(x.name)}</button>`);
  if (G.knows(s, 'convoys')) tabs.push(`<button class="site-tab add" data-act="sheet" data-v="newsite">＋ Site</button>`);
  setHtml('sites', tabs.join(''));
  // Pills
  const pills: string[] = [];
  pills.push(`<span class="pill">🕒 ${G.clock(s.t)}</span>`);
  pills.push(`<span class="speed">${SPEEDS.map((v, i) => `<button class="${i === speedIdx ? 'on' : ''}" data-act="speed" data-v="${i}">${v === 0 ? '⏸' : v + '×'}</button>`).join('')}</span>`);
  if (st.body === 'ceres') {
    const day = G.daylight(st, s.t) > 0.02;
    pills.push(`<span class="pill">${day ? '🌤️ Ceres day' : '🌑 Ceres night'} (9 hours)</span>`);
  } else if (st.body !== 'moon') {
    const w = WEATHER[st.weather];
    const fc = G.hasSat(s, 'weather') ? ` → ${WEATHER[st.wNext].icon} in ${Math.max(1, Math.round(st.wUntil - s.t))}h` : '';
    pills.push(`<span class="pill ${w.launchRisk >= 0.3 ? 'warn' : ''}" title="${esc(w.about)}">${w.icon} ${w.name}${fc}</span>`);
  } else {
    const night = G.isMoonNight(st, s.t);
    pills.push(`<span class="pill ${night ? 'warn' : ''}">${night ? '🌑 Lunar night' : '🌕 Lunar day'}</span>`);
  }
  const deficit = st.pUsed > st.pMade + 0.01;
  const cap = st.bld.reduce((n, b) => n + (b.done ? BUILDINGS[b.kind].battery ?? 0 : 0), 0);
  pills.push(`<span class="pill ${deficit && st.battery <= 0.1 ? 'warn' : ''}" title="Power made / used">⚡ ${fmt(st.pMade)}/${fmt(st.pUsed)}${cap ? ` 🔋${Math.round((st.battery / cap) * 100)}%` : ''}</span>`);
  const pop = G.people(s, st.id).length;
  pills.push(`<span class="pill click ${pop > G.housing(st) ? 'warn' : ''}" data-act="sheet" data-v="people">👥 ${pop}/${G.housing(st)}${st.morale < 0.7 ? ' 😟' : ''}</span>`);
  const rs = s.researching ? TECHS.find((t) => t.id === s!.researching)! : null;
  if (s.flags.sandbox) pills.push('<span class="pill">🧪 Sandbox</span>');
  else pills.push(`<span class="pill click ${!rs ? 'warn' : ''}" data-act="sheet" data-v="research">🔬 ${rs ? `${rs.icon} ${Math.floor(s.rp)}/${rs.cost}` : `Pick research (${Math.floor(s.rp)})`}</span>`);
  setHtml('pills', pills.join(''));
  // Resources
  const chips: string[] = [];
  for (const r of RES_LIST) {
    const n = st.res[r];
    const f = (st.flow[r] ?? 0) * 24;
    if (n < 0.05 && Math.abs(f) < 0.05) continue;
    const arrow = Math.abs(f) >= 0.1 ? `<i class="${f > 0 ? 'up' : 'dn'}">${f > 0 ? '+' : ''}${fmt(f)}/d</i>` : '';
    chips.push(`<span class="chip" title="${RES[r].name}: ${esc(RES[r].about)}">${RES[r].icon} ${fmt(n)}${arrow}</span>`);
  }
  setHtml('resbar', view.mode === 'site' ? chips.join('') : '');
  // Goal
  const g = s.flags.sandbox ? null : G.currentGoal(s);
  const gEl = $('goal');
  gEl.hidden = !g || view.mode !== 'site';
  gEl.classList.toggle('min', goalMin);
  if (g) setHtml('goal', `<b>Goal ${GOALS.indexOf(g) + 1}/${GOALS.length}</b>${esc(g.text)}<div class="hint">${esc(g.hint)}</div>`);
  document.querySelectorAll('.dock button').forEach((b) => {
    const el = b as HTMLElement;
    el.classList.toggle('on', (el.dataset.v && el.dataset.v === sheet) || (el.dataset.act === 'space' && view.mode === 'space'));
  });
  $('resbar').style.top = `calc(var(--top-h) + 2px)`;
  const rb = $('resbar').offsetHeight;
  gEl.style.top = `calc(var(--top-h) + ${rb + 8}px)`;
  if (sheet && (full || ['bld', 'research', 'people', 'rockets', 'space', 'log', 'exp', 'build', 'newsite'].includes(sheet))) renderSheet();
  layoutTop();
}
let topH = 0;
function layoutTop() {
  const h = (document.querySelector('.top') as HTMLElement).offsetHeight;
  if (h !== topH) { topH = h; document.documentElement.style.setProperty('--top-h', h + 'px'); }
}
const htmlCache = new Map<string, string>();
function setHtml(id: string, html: string) {
  if (htmlCache.get(id) === html) return;
  htmlCache.set(id, html);
  $(id).innerHTML = loc(html);
}

// ---------- sheets ----------
function openSheet(k: SheetKind) {
  sheet = k;
  $('sheet').hidden = false;
  htmlCache.delete('sheet-body');
  renderSheet();
  refreshUi(false);
}
function closeSheet() {
  sheet = null;
  $('sheet').hidden = true;
  if (view.sel !== null) view.sel = null;
}
function renderSheet() {
  if (!s || !sheet) return;
  const body = $('sheet-body');
  const scroll = body.scrollTop;
  let title = '', html = '';
  switch (sheet) {
    case 'build': [title, html] = buildSheet(); break;
    case 'research': [title, html] = researchSheet(); break;
    case 'people': [title, html] = peopleSheet(); break;
    case 'rockets': [title, html] = rocketsSheet(); break;
    case 'log': [title, html] = logSheet(); break;
    case 'menu': [title, html] = menuSheet(); break;
    case 'bld': [title, html] = bldSheet(); break;
    case 'exp': [title, html] = expSheet(); break;
    case 'space': [title, html] = spaceSheet(); break;
    case 'newsite': [title, html] = newSiteSheet(); break;
  }
  $('sheet-title').textContent = title;
  if (htmlCache.get('sheet-body') !== html) {
    htmlCache.set('sheet-body', html);
    body.innerHTML = loc(html);
    body.scrollTop = scroll;
  }
}

function buildSheet(): [string, string] {
  const st = G.curSite(s!);
  const tiles = BUILD_ORDER.filter((k) => {
    const d = BUILDINGS[k];
    if (k === 'habitat') return false;
    if (d.where !== 'both' && d.where !== st.body) return false;
    return true;
  }).sort((a, b) => Number(!G.knows(s!, BUILDINGS[a].tech)) - Number(!G.knows(s!, BUILDINGS[b].tech))).map((k) => {
    const d = BUILDINGS[k];
    const why = G.buildWhy(s!, st, k);
    const locked = d.tech && !G.knows(s!, d.tech);
    return `<button class="tile ${why ? 'off' : ''}" data-act="build-pick" data-v="${k}" title="${esc(d.about)}">
      <span class="ic">${locked ? '🔒' : d.icon}</span><b>${d.name}</b><small>${costText(d.cost) || 'free'}</small><small class="${why ? 'bad' : 'dim'}">${esc(why || d.about)}</small></button>`;
  });
  return [`🏗️ Build at ${st.name}`, `<p class="dim">Pick a building, then tap the ground to place it. Survivors without a job build it.</p><div class="grid">${tiles.join('')}</div>`];
}

function bldSheet(): [string, string] {
  const st = G.curSite(s!);
  const b = st.bld.find((x) => x.id === view.sel);
  if (!b) { closeSheet(); return ['', '']; }
  const d = BUILDINGS[b.kind];
  const out: string[] = [];
  out.push(`<p>${esc(d.about)}</p>`);
  if (!b.done) {
    const idle = G.idlePeople(s!, st.id).length;
    out.push(`<div class="box">🏗️ Under construction: ${Math.floor((b.prog / d.build) * 100)}%<div class="bar amber"><i style="width:${(b.prog / d.build) * 100}%"></i></div>${idle ? `${idle} free ${idle === 1 ? 'person is' : 'people are'} building.` : '<span class="bad">Nobody is free, so it is going slowly. Take someone off a job to speed it up.</span>'}</div>`);
  }
  if (d.workers && b.done) {
    const ws = G.workers(s!, b);
    out.push(`<div class="workers"><button data-act="assign" data-v="${b.id}" data-d="-1">−</button><div class="who"><b>${ws.length}/${d.workers} workers</b><br><span class="dim">${ws.map((p) => `${SPECS[p.spec].icon}${esc(p.name)}`).join(', ') || 'Nobody'}</span></div><button data-act="assign" data-v="${b.id}" data-d="1">+</button></div>`);
    const io: string[] = [];
    if (d.makes) io.push(`Makes ${costText(perDay(d.makes))} per worker per day`);
    if (d.uses) io.push(`Uses ${costText(perDay(d.uses))} per worker per day`);
    if (d.research) io.push(`🔬 ${fmt(d.research * 24)} research per worker per day${st.body === 'moon' ? ' (×1.5 on the Moon)' : ''}`);
    if (d.powerPerWorker) io.push(`⚡ ${d.powerPerWorker} power per worker`);
    if (d.draw) io.push(`Draws ⚡${d.draw} while working`);
    out.push(`<p class="dim">${io.join('<br>')}</p>`);
    const spec = b.kind === 'lab' ? 'Scientists' : ['workshop', 'assembly', 'smelter', 'lsmelter'].includes(b.kind) ? 'Engineers' : '';
    if (spec) out.push(`<p class="dim">${spec} work 50% faster here.</p>`);
  } else if (b.done) {
    const io: string[] = [];
    if (d.housing) io.push(`🏠 Room for ${d.housing}`);
    if (d.power) io.push(`⚡ ${d.power} power${d.solar ? ' in full sun' : d.wind ? ' (varies with wind)' : ''}`);
    if (d.battery) io.push(`🔋 Stores ${d.battery} ⚡h. Now ${fmt(st.battery)}`);
    if (d.draw) io.push(`Draws ⚡${d.draw}`);
    if (d.uses && !d.workers) io.push(`Burns ${costText(perDay(d.uses))} per day`);
    if (io.length) out.push(`<p class="dim">${io.join('<br>')}</p>`);
  }
  if (b.done) {
    if (b.kind === 'salvage') out.push(`<button class="btn" data-act="sheet" data-v="exp">🧭 Plan an expedition</button>`);
    if (b.kind === 'beacon') {
      const q = b.queue ?? 0;
      out.push(`<div class="box">📡 Recruits: ${q} on the way${q ? ` (next in ${Math.ceil(G.recruitHours(b) - (b.qProg ?? 0))}h)` : ''}<div class="bar"><i style="width:${q ? ((b.qProg ?? 0) / G.recruitHours(b)) * 100 : 0}%"></i></div>
        <button class="btn small" data-act="recruit">Call a survivor (${costText(G.recruitCost())})</button> <span class="dim">Housing ${G.people(s!, st.id).length + q}/${G.housing(st)}</span><br><span class="dim">${b.level >= 2 ? '8h each, 35% specialists' : '12h each, 15% specialists'}</span></div>`);
    }
    if (b.kind === 'assembly') {
      const r = s!.rockets.find((x) => x.site === st.id && !x.done);
      out.push(r ? `<div class="box">🚀 Building <b>${esc(r.name)}</b>: ${Math.floor((r.prog / r.need) * 100)}%<div class="bar amber"><i style="width:${(r.prog / r.need) * 100}%"></i></div>${G.workers(s!, b).length ? '' : '<span class="bad">Add workers to build it.</span>'}</div>` : '<p class="dim">No rocket under construction.</p>');
      out.push(`<button class="btn" data-act="designer">🏭 Open the designer</button> <button class="btn ghost" data-act="sheet" data-v="rockets">🚀 Rockets</button>`);
    }
    if (b.kind === 'pad') {
      out.push(`<p>Holds rockets up to <b>${G.padMax(st)} t</b> (level ${b.level}${st.body !== 'earth' ? `, in ${{ moon: 'lunar', mars: 'Martian', ceres: 'Ceres' }[st.body as 'moon']} gravity` : ''}).</p><button class="btn" data-act="sheet" data-v="rockets">🚀 Launch a rocket</button>`);
    }
    if (b.kind === 'pad' || b.kind === 'beacon') {
      const why = G.upgradeWhy(s!, st, b);
      const cost = b.kind === 'pad' ? PAD_UPGRADE[Math.min(3, b.level + 1)] : { metal: 40, electronics: 15 };
      if (why !== 'Fully upgraded') out.push(`<p><button class="btn small ${why ? 'ghost' : ''}" data-act="upgrade" data-v="${b.id}">⬆️ Upgrade (${costText(cost)})</button> <span class="dim">${esc(why)}</span></p>`);
    }
  }
  if (b.kind !== 'habitat') out.push(`<p style="margin-top:18px"><button class="btn small bad" data-act="demolish" data-v="${b.id}">🧨 ${b.done ? 'Demolish (50% back)' : 'Cancel (full refund)'}</button></p>`);
  return [`${d.icon} ${d.name}${b.level > 1 ? ` (level ${b.level})` : ''}`, out.join('')];
}
const lootText = (c: Cost) => (Object.entries(c) as [Res, number][]).map(([r, n]) => `${RES[r].icon}${n < 1 ? ' rare' : fmt(n)}`).join(' ');
const perDay = (c: Cost): Cost => Object.fromEntries(Object.entries(c).map(([r, n]) => [r, (n ?? 0) * 24]));

function researchSheet(): [string, string] {
  const out: string[] = [];
  out.push(`<p class="dim">Labs make research points. ${s!.researching ? '' : '<b class="warn">Pick something to research: points are banked until you do.</b>'} Banked: ${Math.floor(s!.rp)}</p>`);
  for (const era of [1, 2, 3, 4, 5, 6] as const) {
    out.push(`<h3>${['', 'Era 1: Scavenger', 'Era 2: Orbital', 'Era 3: Lunar', 'Era 4: Cislunar', 'Era 5: Interplanetary', 'Era 6: Deep Space'][era]}</h3>`);
    for (const t of TECHS.filter((x) => x.era === era)) {
      const done = s!.known.includes(t.id);
      const why = G.techWhy(s!, t.id);
      const cur = s!.researching === t.id;
      const pct = cur ? Math.min(100, (s!.rp / t.cost) * 100) : 0;
      out.push(`<button class="tech ${done ? 'done' : cur ? 'cur' : why ? 'lock' : ''}" data-act="research" data-v="${t.id}"><span class="ic">${done ? '✅' : t.icon}</span><span style="flex:1"><b>${t.name}</b> <span class="dim">${done ? '' : `${t.cost} 🔬`}</span><small>${esc(t.about)}</small>${why && !done ? `<small class="bad">${esc(why)}</small>` : ''}${cur ? `<div class="bar"><i style="width:${pct}%"></i></div>` : ''}</span></button>`);
    }
  }
  return ['🔬 Research', out.join('')];
}

function peopleSheet(): [string, string] {
  const st = G.curSite(s!);
  const ps = G.people(s!, st.id);
  const out: string[] = [];
  out.push(`<p class="dim">${ps.length} at ${st.name}, room for ${G.housing(st)}. Morale ${Math.round(st.morale * 100)}%. Food: ${fmt(st.res.food)} (${fmt(ps.length * 2)} a day).</p>`);
  out.push('<div class="list">');
  for (const p of ps) {
    let job = 'Free (building)';
    if (p.job.t === 'work') { const jb = p.job.b; const b = st.bld.find((x) => x.id === jb); job = b ? `${BUILDINGS[b.kind].icon} ${BUILDINGS[b.kind].name}` : 'Working'; }
    if (p.job.t === 'exp') { const je = p.job.e; const e = s!.exps.find((x) => x.id === je); job = e ? `🧭 ${ZONES[e.zone].name} (back in ${Math.ceil(e.end - s!.t)}h)` : 'Away'; }
    if (p.trapped) job = `<span class="bad">🧱 Trapped in the ${ZONES[p.trapped.zone].name}: ${Math.ceil(p.trapped.until - s!.t)}h left</span>`;
    else if (p.injuredUntil > s!.t) job = `<span class="warn">🩹 Hurt: ${Math.ceil(p.injuredUntil - s!.t)}h to recover</span>`;
    out.push(`<div class="item"><span style="font-size:1.4rem">${SPECS[p.spec].icon}</span><div class="grow"><b>${esc(p.name)}</b> <span class="dim">${SPECS[p.spec].name}</span><br><small>${job}</small></div>${p.job.t === 'work' ? `<button class="btn small ghost" data-act="free" data-v="${p.id}">Free</button>` : ''}</div>`);
  }
  out.push('</div>');
  const away = s!.survivors.filter((p) => p.site === null);
  if (away.length) out.push(`<h3>Away</h3><p class="dim">${away.map((p) => `${SPECS[p.spec].icon} ${esc(p.name)} (${p.job.t === 'crew' ? 'in space' : p.job.t === 'convoy' ? 'on a convoy' : 'flying'})`).join(', ')}</p>`);
  out.push(`<h3>Specialists</h3><p class="dim">${(['engineer', 'scientist', 'scavenger', 'pilot'] as const).map((k) => `${SPECS[k].icon} <b>${SPECS[k].name}</b>: ${SPECS[k].about}`).join('<br>')}</p>`);
  return ['👥 People', out.join('')];
}

function logSheet(): [string, string] {
  const lines = [...s!.log].reverse().slice(0, 120).map((l) => `<div class="log-line ${l.kind === 'bad' ? 'bad' : l.kind === 'good' ? '' : 'dim'}"><span class="t">${G.clock(l.t)}</span>${esc(l.text)}</div>`);
  return ['📜 Log', lines.join('') || '<p class="dim">Nothing yet.</p>'];
}

function menuSheet(): [string, string] {
  if (s!.flags.sandbox) return ['🧪 Sandbox', `<div class="list">
    <button class="btn ghost" data-act="mute">${isMuted() ? '🔇 Sound off' : '🔊 Sound on'}</button>
    <button class="btn ghost" data-act="units">📏 Units: ${getUnits() === 'us' ? 'US (miles, mph, feet)' : 'Metric (km, m/s)'}</button>
    <button class="btn ghost" data-act="how">❓ How to play</button>
    <button class="btn ghost" data-act="sandbox-new">🧪 Start a fresh sandbox</button>
    <button class="btn ghost" data-act="quit">🏠 Save and quit to menu</button></div>
    <p class="dim">Day ${G.dayOf(s!.t)} · ${s!.stats.launches} launches (${s!.stats.failures} failed) · ${s!.vessels.length} ships in space · ${s!.stations.length} stations</p>`];
  return ['☰ Menu', `<div class="list">
    <button class="btn ghost" data-act="save">💾 Save now</button>
    <button class="btn ghost" data-act="mute">${isMuted() ? '🔇 Sound off' : '🔊 Sound on'}</button>
    <button class="btn ghost" data-act="units">📏 Units: ${getUnits() === 'us' ? 'US (miles, mph, feet)' : 'Metric (km, m/s)'}</button>
    <button class="btn ghost" data-act="hard">🎚️ Difficulty: ${G.relaxed(s!) ? 'Relaxed' : 'Realistic'}</button>
    <p class="dim" style="margin:0">${G.relaxed(s!) ? 'Relaxed: new engines never fail, the weather is kinder, crews always get out, and 70% of a lost rocket comes back.' : 'Realistic: engines can fail, storms wreck launches, and a crew needs an Escape Tower.'}</p>
    <button class="btn ghost" data-act="how">❓ How to play</button>
    <button class="btn ghost" data-act="quit">🏠 Save and quit to menu</button>
    </div><h3>Progress</h3><p class="dim">Day ${G.dayOf(s!.t)} · ${s!.stats.launches} launches (${s!.stats.failures} failed) · ${s!.stats.expeditions} expeditions · ${s!.sats.length} satellites · ${s!.survivors.length} people</p>
    <h3>Goals</h3>${GOALS.map((g) => `<div class="${s!.goals.includes(g.id) ? 'good' : 'dim'}">${s!.goals.includes(g.id) ? '✅' : '⬜'} ${esc(g.text)}</div>`).join('')}`];
}

// ----- expeditions -----
const expDraft: { zone: string; team: Set<number>; gear: Set<Gear> } = { zone: 'suburbs', team: new Set(), gear: new Set() };
function expSheet(): [string, string] {
  const st = G.curSite(s!);
  const out: string[] = [];
  const zones = Object.keys(st.zones).filter((z) => G.zoneVisible(s!, z));
  if (!zones.includes(expDraft.zone)) expDraft.zone = zones[0] ?? '';
  if (!G.blds(st, 'salvage').length) return ['🧭 Expeditions', '<p>Build a Salvage Yard first.</p>'];
  if (!zones.length) return ['🧭 Expeditions', '<p>No ruins in reach of this site.</p>'];
  out.push('<h3>Where</h3><div class="list">');
  for (const z of zones) {
    const d = ZONES[z];
    const rich = st.zones[z];
    out.push(`<button class="item ${z === expDraft.zone ? 'sel' : ''}" data-act="exp-zone" data-v="${z}" style="text-align:left"><span style="font-size:1.4rem">${d.icon}</span><span class="grow"><b>${d.name}</b> <span class="dim">· ${d.hours}h · danger ${'⚠️'.repeat(d.danger)}</span><br><small class="dim">${esc(d.about)} Finds: ${lootText(d.loot)}</small><div class="bar"><i style="width:${rich * 100}%"></i></div></span></button>`);
  }
  if (!s!.flags.spaceport && st.type === 'home') out.push('<p class="dim">🗺️ Somewhere out there is an old spaceport. Research Old Maps, or spot it from orbit with a survey satellite.</p>');
  out.push('</div><h3>Team (1–4)</h3><div class="list">');
  const avail = G.people(s!, st.id).filter((p) => G.healthy(s!, p) && (p.job.t === 'idle' || p.job.t === 'work'));
  for (const id of [...expDraft.team]) if (!avail.some((p) => p.id === id)) expDraft.team.delete(id);
  for (const p of avail) out.push(`<label class="chk"><input type="checkbox" data-act="exp-team" data-v="${p.id}" ${expDraft.team.has(p.id) ? 'checked' : ''}> ${SPECS[p.spec].icon} ${esc(p.name)} <span class="dim">${p.spec !== 'none' ? SPECS[p.spec].name : ''}${p.job.t === 'work' ? ' (leaves their job)' : ''}</span></label>`);
  if (!avail.length) out.push('<p class="dim">Nobody is fit to go.</p>');
  out.push('</div><h3>Gear</h3>');
  for (const g of Object.keys(GEAR) as Gear[]) {
    const d = GEAR[g];
    const have = st.gear[g];
    const locked = d.tech && !G.knows(s!, d.tech);
    if (!have && expDraft.gear.has(g)) expDraft.gear.delete(g);
    out.push(`<div class="row" style="margin:4px 0"><label class="chk" style="flex:1"><input type="checkbox" data-act="exp-gear" data-v="${g}" ${expDraft.gear.has(g) ? 'checked' : ''} ${have ? '' : 'disabled'}> ${d.icon} ${d.name} <span class="dim">×${have} · ${esc(d.about)}</span></label>
      <button class="btn small ghost" data-act="craft" data-v="${g}" ${locked ? 'disabled' : ''}>${locked ? '🔒' : 'Make'} ${costText(d.cost)}</button></div>`);
  }
  const team = [...expDraft.team];
  const gear = [...expDraft.gear];
  if (team.length) {
    const { risk, hints } = G.expeditionRisk(s!, st, expDraft.zone, team, gear);
    const lbl = G.riskLabel(risk);
    out.push(`<div class="box"><b class="${risk >= 0.25 ? 'bad' : risk >= 0.12 ? 'warn' : 'good'}">Danger: ${lbl}</b> (${Math.round(risk * 100)}% chance of trouble) · back in ${G.expeditionHours(st, expDraft.zone, gear)}h${hints.length ? `<ul class="warns">${hints.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>` : ''}</div>`);
  }
  out.push(`<button class="btn" data-act="exp-send" ${team.length ? '' : 'disabled'}>🧭 Send the team</button>`);
  const away = s!.exps.filter((e) => e.site === st.id);
  if (away.length) out.push(`<h3>Out now</h3>${away.map((e) => `<div class="item"><span>${ZONES[e.zone].icon}</span><div class="grow">${ZONES[e.zone].name}: ${e.team.map((id) => esc(G.survivor(s!, id).name)).join(', ')}<div class="bar amber"><i style="width:${((s!.t - e.start) / (e.end - e.start)) * 100}%"></i></div></div><span class="dim">${Math.ceil(e.end - s!.t)}h</span></div>`).join('')}`);
  return ['🧭 Expeditions', out.join('')];
}

// ----- new sites and convoys -----
function newSiteSheet(): [string, string] {
  const st = G.curSite(s!);
  const out: string[] = [];
  out.push(`<p class="dim">Send 2 settlers with ${costText(G.FOUND_COST)} from ${st.name}. They arrive in 48 hours with a starter shelter.</p>`);
  const avail = G.people(s!, st.id).filter((p) => G.healthy(s!, p) && (p.job.t === 'idle' || p.job.t === 'work'));
  for (const t of ['equator', 'desert', 'polar'] as SiteType[]) {
    const d = SITES[t];
    const why = G.foundWhy(s!, st.id, t, avail.slice(0, 2).map((p) => p.id));
    const done = s!.sites.some((x) => x.type === t) || s!.convoys.some((c) => c.type === t);
    out.push(`<div class="box"><b>${d.icon} ${d.name}</b> <span class="dim">· latitude ${d.lat}°</span><br>${esc(d.about)}<br><span class="dim">${esc(d.perks)}</span><br>
      <button class="btn small" data-act="found" data-v="${t}" ${why ? 'disabled' : ''} style="margin-top:6px">${done ? 'Founded' : '🚚 Send convoy'}</button> <span class="bad">${done ? '' : esc(why)}</span></div>`);
  }
  const others = s!.sites.filter((x) => x.body === 'earth' && x.id !== st.id);
  if (others.length) out.push(`<h3>Supply convoys</h3><p class="dim">Truck up to 150 units to another Earth site (24h, 4 ⛽).</p>${others.map((o) => `<button class="btn small ghost" data-act="supplies" data-v="${o.id}">🚚 To ${esc(o.name)}</button>`).join(' ')}`);
  const going = s!.convoys;
  if (going.length) out.push(`<h3>On the road</h3>${going.map((c) => `<div class="dim">🚚 ${c.type ? `Founding ${SITES[c.type].name}` : `Supplies to ${esc(G.site(s!, c.to!).name)}`}: ${Math.ceil(c.end - s!.t)}h</div>`).join('')}`);
  return ['🚚 New launch sites', out.join('')];
}
function suppliesDialog(toId: number) {
  const st = G.curSite(s!);
  const cargo: Cost = {};
  const draw = () => {
    const total = Object.values(cargo).reduce((a, b) => a + (b ?? 0), 0);
    showCard(`<h2>🚚 Supplies to ${esc(G.site(s!, toId).name)}</h2>
      <p class="dim">Up to 150 units. The trucks burn 4 ⛽.</p>
      ${RES_LIST.filter((r) => st.res[r] >= 1).map((r) => `<div class="row" style="margin:4px 0"><span style="width:150px">${RES[r].icon} ${RES[r].name}</span><input type="number" min="0" max="${Math.floor(st.res[r])}" value="${cargo[r] ?? 0}" data-cargo="${r}" style="width:90px"> <span class="dim">of ${fmt(st.res[r])}</span></div>`).join('')}
      <p>Total: <b>${fmt(total)}</b> / 150</p>
      <div class="actions"><button class="btn ghost" data-act="card-close">Cancel</button><button class="btn" id="sup-go">Send</button></div>`);
    $('card').querySelectorAll<HTMLInputElement>('[data-cargo]').forEach((inp) => inp.addEventListener('change', () => { cargo[inp.dataset.cargo as Res] = Math.max(0, Number(inp.value) || 0); draw(); }));
    $('sup-go').addEventListener('click', () => { const err = G.sendSupplies(s!, st.id, toId, cargo); if (err) toast(err); else { closeCard(); toast('Convoy on its way.'); } });
  };
  draw();
}

// ----- rockets -----
function rocketsSheet(): [string, string] {
  const st = G.curSite(s!);
  const out: string[] = [];
  if (!G.knows(s!, 'rocketry')) return ['🚀 Rockets', '<p>Research <b>🚀 Rocketry</b> to build an Assembly Hall and a Launch Pad.</p>'];
  const hall = G.blds(st, 'assembly')[0];
  const pad = G.blds(st, 'pad')[0];
  out.push(`<p class="dim">${hall ? '🏭 Assembly Hall ready.' : '<span class="bad">No Assembly Hall here.</span>'} ${pad ? `🚀 Pad holds ${G.padMax(st)} t.` : '<span class="bad">No Launch Pad here.</span>'}</p>`);
  if (st.body === 'mars') out.push(`<p class="dim">${G.knows(s!, 'marsind') ? '🔴 Rockets launched here climb to Mars orbit: 4.1 km/s through thin air, in 0.38 g. They burn methalox from the Sabatier Plant. Wait out dust storms.' : '🔒 Research <b>🏗️ Mars Industry</b> to fly rockets from Mars.'}</p>`);
  if (st.body === 'ceres') out.push(`<p class="dim">${G.knows(s!, 'asteroids') ? `☄️ Rockets launched here float up to Ceres orbit: ${(PLANETS.ceres.ascent / 1000).toFixed(2)} km/s, in 3% of Earth's gravity. Hydrolox comes from the ice.` : '🔒 Research <b>☄️ Asteroid Mining</b> to fly rockets from Ceres.'}</p>`);
  if (st.body === 'moon') out.push(`<p class="dim">${G.knows(s!, 'lunarlaunch') ? '🌕 Rockets launched here go straight to lunar orbit: 1.87 km/s, no air, one sixth of the gravity. They burn Moon-made hydrolox.' : '🔒 Research <b>🌕 Lunar Launch</b> to fly rockets from the Moon.'}</p>`);
  out.push(`<button class="btn" data-act="designer" ${hall ? '' : 'disabled'}>🏭 Design a rocket</button>`);
  const rs = s!.rockets.filter((r) => r.site === st.id);
  out.push('<h3>Rockets here</h3>');
  if (!rs.length) out.push('<p class="dim">None yet. Design one, then press Build.</p>');
  for (const r of rs) {
    const di = st.body !== 'earth' ? G.designInfo(s!, r.parts, G.BODY_G[st.body], false) : G.designInfo(s!, r.parts);
    out.push(`<div class="item"><span style="font-size:1.4rem">🚀</span><div class="grow"><b>${esc(r.name)}</b> <span class="dim">${di.mass.toFixed(1)} t · ${(di.dvAscent / 1000).toFixed(2)} km/s</span>
      ${r.done ? '<br><small class="good">Ready on the pad</small>' : `<div class="bar amber"><i style="width:${(r.prog / r.need) * 100}%"></i></div><small class="dim">${Math.floor(r.prog)}/${r.need} work-hours${hall && G.workers(s!, hall).length ? '' : ' · <span class="bad">add workers to the Assembly Hall</span>'}</small>`}</div>
      ${r.done ? `<button class="btn small" data-act="launch" data-v="${r.id}">Launch</button>` : ''}<button class="btn small ghost" data-act="scrap" data-v="${r.id}" title="Scrap">🗑️</button></div>`);
  }
  if (s!.vessels.length || s!.sats.length || s!.stations.length) out.push(`<h3>In space</h3><p class="dim">${s!.vessels.length} ships, ${s!.stations.length} stations, ${s!.sats.length} satellites.</p><button class="btn ghost small" data-act="space">🌍 Open the space map</button>`);
  return ['🚀 Rockets', out.join('')];
}

// ---------- the designer ----------
interface Draft { name: string; parts: DesignPart[]; sel: number; id?: number; tab: 'parts' | 'rocket' | 'stats' }
let draft: Draft = { name: 'New rocket', parts: [], sel: -1, tab: 'rocket' };
function openDesigner(parts?: DesignPart[], name?: string, id?: number) {
  draft = { name: name ?? 'New rocket', parts: parts ? parts.map((x) => ({ ...x })) : [], sel: -1, id, tab: parts?.length ? 'rocket' : 'parts' };
  $('designer').hidden = false;
  modalOpen = true;
  renderDesigner();
}
function closeDesigner() { $('designer').hidden = true; modalOpen = false; }
function renderDesigner() {
  const st = G.curSite(s!);
  const onMoon = st.body !== 'earth';
  const onMars = st.body === 'mars';
  const onCeres = st.body === 'ceres';
  const gName = onMars ? 'Mars' : onCeres ? 'Ceres' : 'Moon';
  const di = onMoon ? G.designInfo(s!, draft.parts, G.BODY_G[st.body], false) : G.designInfo(s!, draft.parts);
  const known = (p: PartId) => G.knows(s!, PARTS[p].tech);
  const issues = checkDesign(draft.parts, st.body === 'earth', known);
  const twrNeed = onMars ? 1.3 : onMoon ? 1.1 : 1;
  const liftBad = di.info[0] && di.info[0].thrust > 0 && di.info[0].twr < twrNeed;
  const nBad = issues.filter((x) => x.level === 'bad').length + (liftBad ? 1 : 0);
  const needed = fixParts(issues);
  const partBtn = (p: PartId) => {
    const d = PARTS[p];
    const locked = !known(p);
    const need = needed.has(p) && !locked;
    return `<button class="part ${locked ? 'off' : ''} ${need ? 'need' : ''}" data-act="d-add" data-v="${p}" ${locked ? '' : `data-drag="p:${p}" data-dragdir="h"`} title="${esc(d.about)}"><span class="ic">${locked ? '🔒' : d.icon}</span><span><b>${d.name}${need ? ' <em class="needtag">needed</em>' : ''}</b><small>${partLine(p)}</small><small class="nd">${esc(partNeeds(p))}</small></span></button>`;
  };
  const cat = PART_ORDER.map(partBtn);
  const groups: [string, PartId[]][] = [
    ['Noses, payloads and crew', ['sounding', 'probe', 'capsule', 'science', 'rtg', 'sat_weather', 'sat_comms', 'sat_survey', 'cargo', 'habitat']],
    ['Station modules', ['station_core', 'hab_ring', 'depot_tank']],
    ['Structure', ['fairing', 'chute', 'escape', 'legs', 'heatshield', 'decoupler']],
    ['Tanks', ['kero_xs', 'kero_s', 'kero_m', 'kero_l', 'hl_m', 'hl_l', 'hl_xl', 'ml_m', 'ml_l', 'lh2_m', 'lh2_l']],
    ['Engines and boosters', ['old_sparrow', 'sparrow', 'swift', 'old_kestrel', 'kestrel', 'titan', 'heron', 'wren', 'condor', 'osprey', 'osprey_vac', 'lantern', 'srb_s', 'srb_l']],
  ];
  const needList = [...needed].filter(known);
  const catHtml = (needList.length ? `<h4 class="needhdr">✚ Your rocket needs one of these</h4>${needList.map(partBtn).join('')}` : '')
    + groups.map(([g, ids]) => `<h4>${g}</h4>${ids.map((p) => cat[PART_ORDER.indexOf(p)]).join('')}`).join('');
  // Stack list with stage headers
  const ps = G.partStages(draft.parts);
  const nStages = di.stages.length;
  let stackHtml = '';
  let lastStage = -1;
  draft.parts.forEach((x, i) => {
    const d = PARTS[x.p];
    if (ps[i] !== lastStage) { lastStage = ps[i]; stackHtml += `<div class="stagehdr">Stage ${ps[i] + 1}${ps[i] === nStages - 1 && nStages > 1 ? ' (top)' : ps[i] === 0 ? ' (fires first)' : ''}</div>`; }
    const nTxt = d.multi ? (d.kind === 'srb' ? `${x.n * 2}×` : `${x.n}×`) : '';
    const mine = issues.filter((y) => y.at === i);
    const lvl = mine.some((y) => y.level === 'bad') ? 'bad' : mine.length ? 'warn' : '';
    stackHtml += `<div class="sp ${i === draft.sel ? 'sel' : ''} ${d.kind === 'decoupler' ? 'dec' : ''} ${lvl}" data-act="d-sel" data-v="${i}" data-row="${i}"><span class="grip" data-drag="i:${i}" title="Drag to move, or drag off to remove">⠿</span><span>${d.icon}</span><span class="nm">${nTxt} ${d.name}${d.fuel ? ` ${fuelTag(d.fuel)}` : ''}</span>
      ${d.multi ? `<button data-act="d-n" data-v="${i}" data-d="-1">−</button><button data-act="d-n" data-v="${i}" data-d="1">+</button>` : ''}
      <button data-act="d-move" data-v="${i}" data-d="-1">▲</button><button data-act="d-move" data-v="${i}" data-d="1">▼</button><button data-act="d-del" data-v="${i}">✕</button></div>`;
    stackHtml += mine.map(issueHtml).join('');
  });
  if (draft.parts.length) {
    const sum: string[] = [];
    if (liftBad) sum.push(`<li class="bad">Too heavy to lift off: thrust-to-weight ${di.info[0].twr.toFixed(2)}, needs to be above ${twrNeed}. Add engines or boosters to the bottom stage, or use smaller tanks.</li>`);
    const warns = issues.filter((x) => x.level === 'warn').length;
    stackHtml = (nBad ? `<div class="dsum bad">⚠️ <b>${nBad} thing${nBad > 1 ? 's' : ''} missing or wrong</b>: see the red parts below.${sum.length ? `<ul>${sum.join('')}</ul>` : ''}</div>`
      : `<div class="dsum good">✅ Everything is connected${warns ? `, with ${warns} tip${warns > 1 ? 's' : ''} in yellow` : ''}.</div>`) + stackHtml;
  }
  if (!draft.parts.length) stackHtml = '<p class="dim">Empty. <b>Drag parts onto the rocket picture</b>, or tap them to add. Start with a nose or core at the top, then tanks, then an engine at the bottom.</p>';
  // Stats
  const stats: string[] = [];
  stats.push(`<div class="stagerow"><b>Whole rocket</b><span>Mass</span><span>${di.mass.toFixed(2)} t</span><span>Δv (vacuum)</span><span>${(di.dvVac / 1000).toFixed(2)} km/s</span>${onMoon ? '' : `<span>Δv (with air)</span><span>${(di.dvAscent / 1000).toFixed(2)} km/s</span>`}<span>Launch TWR${onMoon ? ` (${gName})` : ''}</span><span class="${di.info[0] && di.info[0].twr < (onMars ? 1.3 : onMoon ? 1.1 : 1) ? 'bad' : 'good'}">${di.info[0] ? di.info[0].twr.toFixed(2) : '-'}</span></div>`);
  di.info.forEach((x, i) => stats.push(`<div class="stagerow"><b>Stage ${i + 1}${i === 0 ? ' (first)' : ''}</b><span>Δv</span><span>${(x.dvVac / 1000).toFixed(2)} km/s</span><span>TWR${onMoon ? ` (${gName} g)` : i === 0 ? ' (sea level)' : ' (vacuum, Earth g)'}</span><span class="${x.twr < (i === 0 ? 1 : 0.5) && x.thrust > 0 ? 'bad' : ''}">${x.thrust > 0 ? x.twr.toFixed(2) : 'no engine'}</span><span>Burn time</span><span>${Math.round(x.burn)} s</span><span>Mass</span><span>${(x.m0 / 1000).toFixed(1)} → ${(x.m1 / 1000).toFixed(1)} t</span></div>`));
  // Mission planner
  const lat = SITES[st.type].lat;
  const rotGain = (EARTH.rotV * (Math.cos((lat * Math.PI) / 180) - Math.cos((40 * Math.PI) / 180)));
  const leo = 9150 - rotGain;
  const C = PLANETS.ceres, J = PLANETS.jupiter;
  const deep: [string, number][] = [];
  if (G.knows(s!, 'asteroids')) deep.push(['☄️ Ceres orbit', leo + C.depart + C.capture], ['☄️ Ceres landing', leo + C.depart + C.capture + C.land]);
  if (G.knows(s!, 'outer')) deep.push(['🟠 Jupiter orbit', leo + J.depart + J.capture]);
  const plan: [string, number][] = onCeres
    ? [['☄️ Ceres orbit', C.ascent], ['🌍 Towards Earth (in a window)', C.ascent + C.tei], ['🌍 Earth orbit (heat shield)', C.ascent + C.tei + 100]]
    : onMars
    ? [['🔴 Mars orbit', MARS_DV.ascent], ['🌍 Towards Earth (in a window)', MARS_DV.ascent + MARS_DV.tei], ['🌍 Earth orbit (capsule or heat shield)', MARS_DV.ascent + MARS_DV.tei + 100]]
    : onMoon
    ? [['🌕 Lunar orbit', DV.ascentMoon], ['🌍 Earth orbit (heat shield)', DV.ascentMoon + DV.tei + 100], ['🦵 Lunar orbit and land again', DV.ascentMoon + DV.landing], ['🌍 Earth orbit (no shield)', DV.ascentMoon + DV.tei + DV.tli]]
    : [['🌌 Space (100 km)', 2300], ['🛰️ Low orbit', leo], ['🌘 Moon flyby', leo + DV.tli], ['🌕 Lunar orbit', leo + DV.tli + DV.loi], ['🦵 Moon landing', leo + DV.tli + DV.loi + DV.landing], ['🔴 Mars orbit (heat shield)', leo + MARS_DV.tmi + MARS_DV.aero], ['🔴 Mars landing (shield and chute)', leo + MARS_DV.tmi + MARS_DV.aero + MARS_DV.land], ...deep];
  const have = onMoon ? di.dvVac : di.dvAscent;
  stats.push(`<h4>Mission planner <span class="dim">(Δv needed from ${esc(st.name)})</span></h4>`);
  for (const [lbl, need] of plan) {
    const f = Math.min(1, have / need);
    stats.push(`<div class="plan"><div class="lbl"><span>${lbl}</span><span>${(need / 1000).toFixed(1)} km/s ${have >= need ? '✅' : ''}</span></div><div class="track"><div class="fill ${have < need ? 'short' : ''}" style="width:${f * 100}%"></div></div></div>`);
  }
  if (!draft.parts.some((x) => PARTS[x.p].guided)) stats.push('<p class="dim">No probe core or capsule: it can only fly straight up.</p>');
  if (di.legs) {
    const top = di.info[di.info.length - 1];
    if (top) stats.push(`<p class="dim">Top stage TWR for landing: Moon <b>${((top.thrust / (top.m0 * 1.62)) || 0).toFixed(2)}</b> (needs 1.15+), Mars <b>${((top.thrust / (top.m0 * 3.71)) || 0).toFixed(2)}</b> (needs 1.2+)${G.knows(s!, 'asteroids') ? `, Ceres <b>${((top.thrust / (top.m0 * 0.28)) || 0).toFixed(1)}</b>` : ''}</p>`);
  }
  stats.push(`<h4>Cost</h4><p>${costText(di.cost) || '-'}<br><span class="dim">${di.hours} work-hours to assemble</span><br><span class="dim">Fuel per launch: ${costText(di.prop) || 'none'}</span></p>`);
  const pad = G.blds(st, 'pad')[0];
  if (pad && di.mass > G.padMax(st)) stats.push(`<p class="bad">Too heavy for this pad (${G.padMax(st)} t).</p>`);
  if (di.problems.length) stats.push(`<ul class="problems">${di.problems.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>`);
  if (di.locked.length) stats.push(`<p class="bad">Not researched: ${di.locked.map((p) => PARTS[p].name).join(', ')}</p>`);
  const orderWhy = G.orderWhy(s!, st.id, draft.parts);
  const examples = EXAMPLES.filter((e) => !!e.moon === (st.body === 'moon') && !!e.mars === onMars && !!e.ceres === onCeres && e.parts.every((x) => G.knows(s!, PARTS[x.p].tech)));
  $('designer').innerHTML = loc(`<header><h2>🏭 Assembly Hall</h2><input id="d-name" value="${esc(draft.name)}" maxlength="40">
    <select id="d-load"><option value="">Load design…</option>${s!.designs.map((d) => `<option value="d${d.id}">${esc(d.name)}</option>`).join('')}${examples.length ? `<optgroup label="Examples">${examples.map((e, i) => `<option value="e${i}">${esc(e.name)}</option>`).join('')}</optgroup>` : ''}</select>
    <button class="btn small ghost" data-act="d-new">New</button><button class="btn small ghost" data-act="d-save">💾 Save</button>
    <span class="grow"></span><span class="dim" style="font-size:.85rem">${esc(orderWhy)}</span>
    ${nBad && !orderWhy ? `<span class="bad" style="font-size:.85rem">⚠️ ${nBad} problem${nBad > 1 ? 's' : ''}</span>` : ''}${s!.flags.sandbox ? `<button class="btn small" data-act="d-try" ${orderWhy ? 'disabled' : ''} title="Build it instantly and go to the pad">🚀 Launch it</button>` : `<button class="btn small" data-act="d-order" ${orderWhy ? 'disabled' : ''}>🔨 Build (${costText(di.cost) || '-'})</button>`}<button class="x" data-act="d-close">✕</button></header>
    <div class="tabs2">${(['parts', 'rocket', 'stats'] as const).map((t) => `<button class="${draft.tab === t ? 'on' : ''}" data-act="d-tab" data-v="${t}">${{ parts: '🧩 Parts', rocket: `🚀 Rocket${nBad ? ` <span class="badge">${nBad}</span>` : ''}`, stats: '📊 Numbers' }[t]}</button>`).join('')}</div>
    <div class="dz catalog ${draft.tab === 'parts' ? 'show' : ''}">${catHtml}</div>
    <div class="dz build ${draft.tab === 'rocket' ? 'show' : ''}"><div class="stackwrap"><canvas id="rocket-cv"></canvas><div class="stack">${stackHtml}</div></div>
      <div class="tray" title="Drag a part up onto the rocket">${trayHtml(known, needed)}</div></div>
    <div class="dz stats ${draft.tab === 'stats' ? 'show' : ''}">${stats.join('')}</div>`);
  $<HTMLInputElement>('d-name').addEventListener('input', (e) => { draft.name = (e.target as HTMLInputElement).value; });
  $<HTMLSelectElement>('d-load').addEventListener('change', (e) => {
    const v = (e.target as HTMLSelectElement).value;
    if (v.startsWith('d')) { const d = s!.designs.find((x) => x.id === Number(v.slice(1))); if (d) draft = { ...draft, name: d.name, parts: d.parts.map((x) => ({ ...x })), id: d.id, sel: -1 }; }
    if (v.startsWith('e')) { const ex = examples[Number(v.slice(1))]; draft = { ...draft, name: ex.name, parts: ex.parts.map((x) => ({ ...x })), id: undefined, sel: -1 }; }
    renderDesigner();
  });
  drawDesignerRocket();
}
/** Parts as small chips, to drag onto the rocket. Needed ones first. */
function trayHtml(known: (p: PartId) => boolean, needed: Set<PartId>): string {
  const order = [...[...needed].filter(known), ...PART_ORDER.filter((p) => known(p) && !needed.has(p))];
  return order.map((p) => {
    const d = PARTS[p];
    return `<button class="chip ${needed.has(p) ? 'need' : ''}" data-act="d-add" data-v="${p}" data-drag="p:${p}" data-dragdir="v" title="${esc(d.name)}: ${esc(partNeeds(p))}"><span class="ic">${d.icon}</span><small>${esc(d.name.replace(/ \(.*\)$/, ''))}</small>${d.fuel ? `<i class="fdot" style="background:${FUELS[d.fuel].color}"></i>` : ''}</button>`;
  }).join('');
}
function issueHtml(x: Issue): string {
  const fixes = (x.fix ?? []).map((p) => {
    const locked = !G.knows(s!, PARTS[p].tech);
    return `<button class="btn small ${locked ? 'ghost' : ''}" data-act="d-fix" data-v="${p}" data-i="${x.at ?? -1}" ${locked ? `disabled title="Needs research: ${esc(TECH[PARTS[p].tech!]?.name ?? '')}"` : ''}>${locked ? '🔒' : '+'} ${PARTS[p].icon} ${PARTS[p].name}</button>`;
  }).join('');
  return `<div class="iss ${x.level}">${x.level === 'bad' ? '⛔' : '💡'} ${esc(x.text)}${fixes ? `<div class="fixes">${fixes}</div>` : ''}</div>`;
}
function partLine(p: PartId): string {
  const d = PARTS[p];
  const bits: string[] = [`${d.fuel ? fuelTag(d.fuel) + ' ' : ''}${d.kind === 'tank' || d.kind === 'srb' ? `${d.wet} t full` : `${d.mass} t`}`];
  if (d.thrust) bits.push(`${d.thrust} kN`, `Isp ${d.ispSL}/${d.ispVac}`);
  if (d.rel && d.rel < 0.9) bits.push(`${Math.round(d.rel * 100)}% reliable`);
  if (d.seats) bits.push(`${d.seats} seats`);
  bits.push(costText(d.cost));
  return bits.join(' · ');
}
let designLayout: { i: number; x0: number; x1: number; y0: number; y1: number; side?: boolean }[] = [];
function drawDesignerRocket() {
  const cv = document.getElementById('rocket-cv') as HTMLCanvasElement | null;
  if (!cv) return;
  designLayout = [];
  const w = cv.clientWidth, h = cv.clientHeight;
  if (!w || !h) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = w * dpr; cv.height = h * dpr;
  const c = cv.getContext('2d')!;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, w, h);
  if (!draft.parts.length) {
    c.fillStyle = '#3a3f4a'; c.fillRect(0, h - 22, w, 22);
    c.strokeStyle = dnd?.drop ? '#7ee787' : 'rgba(154,166,196,.5)'; c.setLineDash([6, 5]); c.lineWidth = 2;
    c.strokeRect(w / 2 - 40, h - 22 - 160, 80, 156); c.setLineDash([]);
    c.fillStyle = '#9aa6c4'; c.font = '13px system-ui'; c.textAlign = 'center';
    c.fillText('Drag parts here', w / 2, h - 22 - 80);
    return;
  }
  const sz = rocketSize(draft.parts);
  const k = Math.min((h - 60) / (sz.h + 2), (w - 30) / (sz.w + 1), 60);
  c.fillStyle = '#3a3f4a'; c.fillRect(0, h - 22, w, 22);
  drawRocket(c, draft.parts, w / 2, h - 22, k, { highlight: dnd?.from !== undefined ? dnd.from : draft.sel, layout: designLayout });
  // Where the dragged part would go.
  const dr = dnd?.drop;
  if (dnd?.started && PARTS[dnd.part].multi) {
    c.fillStyle = '#7ee787'; c.font = '11px system-ui'; c.textAlign = 'left';
    c.fillText(PARTS[dnd.part].kind === 'srb' ? 'Drop beside the rocket to strap boosters on' : `Drop beside another ${PARTS[dnd.part].name} to put them side by side`, 8, 30);
  }
  if (dr && dr.where === 'canvas') {
    c.strokeStyle = '#7ee787'; c.fillStyle = 'rgba(126,231,135,.25)'; c.lineWidth = 3;
    if (dr.side !== undefined) {
      for (const r of designLayout.filter((q) => q.i === dr.side)) { c.fillRect(r.x0 - 6, r.y0 - 3, r.x1 - r.x0 + 12, r.y1 - r.y0 + 6); c.strokeRect(r.x0 - 6, r.y0 - 3, r.x1 - r.x0 + 12, r.y1 - r.y0 + 6); }
    } else {
      const y = dropY(dr.at, h - 22);
      c.beginPath(); c.moveTo(w / 2 - 60, y); c.lineTo(w / 2 + 60, y); c.stroke();
      c.beginPath(); c.moveTo(w / 2 - 66, y - 6); c.lineTo(w / 2 - 58, y); c.lineTo(w / 2 - 66, y + 6); c.fill();
    }
  }
  // human for scale
  c.fillStyle = '#ffb347'; c.fillRect(w - 18, h - 22 - 1.8 * k, Math.max(1, 0.4 * k), 1.8 * k);
  c.fillStyle = '#9aa6c4'; c.font = '10px system-ui'; c.textAlign = 'right'; c.fillText(loc(`${sz.h.toFixed(0)} m tall`), w - 6, 14);
}
// ---------- drag and drop in the designer ----------
interface Drop { where: 'canvas' | 'list' | 'remove'; at: number; side?: number }
interface Dnd { part: PartId; from?: number; x: number; y: number; dir: string; touch: boolean; started: boolean; ghost: HTMLElement | null; drop: Drop | null }
let dnd: Dnd | null = null;
let dndClickBlock = 0;
/** The main-body extent of each part on the canvas (tanks can be several pieces). */
function bodyRects(): Map<number, { x0: number; x1: number; y0: number; y1: number }> {
  const m = new Map<number, { x0: number; x1: number; y0: number; y1: number }>();
  for (const r of designLayout) {
    if (r.side) continue;
    const q = m.get(r.i);
    if (!q) m.set(r.i, { ...r });
    else { q.x0 = Math.min(q.x0, r.x0); q.x1 = Math.max(q.x1, r.x1); q.y0 = Math.min(q.y0, r.y0); q.y1 = Math.max(q.y1, r.y1); }
  }
  return m;
}
/** The height on the canvas of the gap a part would drop into. */
function dropY(at: number, ground: number): number {
  const m = bodyRects();
  const ys = [...m.entries()].sort((a, b) => a[0] - b[0]);
  if (!ys.length) return ground;
  // Parts go top to bottom; boosters (side parts) are not in the body.
  const below = ys.find(([i]) => i >= at);
  if (below) return below[1].y0;
  return ys[ys.length - 1][1].y1;
}
/** Which part (by index) is drawn under a point on the canvas. */
function partAt(x: number, y: number): number {
  for (const r of designLayout) if (x >= r.x0 - 3 && x <= r.x1 + 3 && y >= r.y0 - 2 && y <= r.y1 + 2) return r.i;
  return -1;
}
function canvasDrop(x: number, y: number, part: PartId): Drop {
  const m = bodyRects();
  const n = draft.parts.length;
  if (!m.size) return { where: 'canvas', at: n };
  const d = PARTS[part];
  // Beside a part: the same part side by side (one more of it), or boosters strapped on.
  for (const [i, r] of m) {
    if (y < r.y0 - 2 || y > r.y1 + 2) continue;
    const out = x < r.x0 ? r.x0 - x : x > r.x1 ? x - r.x1 : 0;
    const edge = Math.max(10, (r.x1 - r.x0) * 0.2);
    const nearEdge = out > 0 ? out < 90 : x < r.x0 + edge || x > r.x1 - edge;
    const t = draft.parts[i];
    if (nearEdge && t.p === part && d.multi && (dnd?.from === undefined || dnd.from !== i)) return { where: 'canvas', at: i, side: i };
    if (out > 6 && out < 90 && d.kind === 'srb') return { where: 'canvas', at: i + 1 };
  }
  const sorted = [...m.entries()].sort((a, b) => a[0] - b[0]);
  if (y < sorted[0][1].y0) return { where: 'canvas', at: 0 };
  for (const [i, r] of sorted) if (y >= r.y0 - 1 && y <= r.y1 + 1) return { where: 'canvas', at: y < (r.y0 + r.y1) / 2 ? i : i + 1 };
  // In a gap between pieces (boosters are drawn off the body): the next part down.
  const nxt = sorted.find(([, r]) => r.y0 > y);
  return { where: 'canvas', at: nxt ? nxt[0] : n };
}
function findDrop(cx: number, cy: number): Drop | null {
  const D = dnd!;
  const cv = document.getElementById('rocket-cv');
  const inside = (el: Element | null) => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom; };
  if (cv && inside(cv)) { const r = cv.getBoundingClientRect(); return canvasDrop(cx - r.left, cy - r.top, D.part); }
  const stack = document.querySelector('#designer .stack');
  if (stack && inside(stack)) {
    const rows = [...stack.querySelectorAll<HTMLElement>('.sp[data-row]')];
    for (const row of rows) {
      const r = row.getBoundingClientRect();
      if (cy >= r.top && cy <= r.bottom) return { where: 'list', at: Number(row.dataset.row) + (cy > (r.top + r.bottom) / 2 ? 1 : 0) };
    }
    const last = rows[rows.length - 1];
    return { where: 'list', at: last && cy < last.getBoundingClientRect().top ? 0 : draft.parts.length };
  }
  return D.from !== undefined ? { where: 'remove', at: -1 } : null;
}
function dndLabel(D: Dnd): string {
  const d = PARTS[D.part];
  const dr = D.drop;
  if (!dr) return `${d.icon} ${d.name}`;
  if (dr.where === 'remove') return `🗑️ Remove ${d.name}`;
  if (dr.side !== undefined) return `🔗 ${d.icon} ${draft.parts[dr.side].n + (D.from !== undefined ? draft.parts[D.from].n : 1)}× side by side`;
  return `${D.from !== undefined ? '↕️' : '➕'} ${d.icon} ${d.name}`;
}
function dndMoveTo(cx: number, cy: number) {
  const D = dnd!;
  D.drop = findDrop(cx, cy);
  if (D.ghost) {
    D.ghost.style.left = `${cx}px`; D.ghost.style.top = `${cy}px`;
    D.ghost.textContent = dndLabel(D);
    D.ghost.classList.toggle('rm', D.drop?.where === 'remove');
    D.ghost.classList.toggle('ok', !!D.drop && D.drop.where !== 'remove');
  }
  document.querySelectorAll('#designer .sp.dropb, #designer .sp.dropa').forEach((e) => e.classList.remove('dropb', 'dropa'));
  if (D.drop?.where === 'list') {
    const rows = document.querySelectorAll<HTMLElement>('#designer .sp[data-row]');
    const at = D.drop.at;
    if (at < rows.length) rows[at]?.classList.add('dropb'); else rows[rows.length - 1]?.classList.add('dropa');
  }
  drawDesignerRocket();
}
function dndFinish(apply: boolean) {
  const D = dnd!;
  dnd = null;
  D.ghost?.remove();
  document.body.classList.remove('dragging');
  if (!D.started) return;
  dndClickBlock = performance.now();
  const dr = D.drop;
  if (!apply || !dr) { renderDesigner(); return; }
  const ps = draft.parts;
  if (dr.where === 'remove' && D.from !== undefined) {
    ps.splice(D.from, 1);
    draft.sel = -1;
    sfx('click');
    toast(`Removed the ${PARTS[D.part].name}.`);
  } else if (dr.side !== undefined) {
    const t = ps[dr.side];
    const add = D.from !== undefined ? ps[D.from].n : 1;
    t.n = Math.min(9, t.n + add);
    if (D.from !== undefined) ps.splice(D.from, 1);
    draft.sel = ps.indexOf(t);
    sfx('place');
  } else {
    let at = dr.at;
    let item: DesignPart = { p: D.part, n: 1 };
    if (D.from !== undefined) {
      item = ps[D.from];
      if (at === D.from || at === D.from + 1) { renderDesigner(); return; }
      ps.splice(D.from, 1);
      if (at > D.from) at--;
    }
    ps.splice(at, 0, item);
    draft.sel = at;
    sfx('place');
  }
  renderDesigner();
}
function initDesignerDnd() {
  const root = $('designer');
  root.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || dnd) return;
    const t = e.target as HTMLElement;
    let src = t.closest<HTMLElement>('[data-drag]');
    let dir = src?.dataset.dragdir ?? 'any';
    // Parts on the rocket picture can be picked up straight away.
    if (!src && t.id === 'rocket-cv') {
      const r = t.getBoundingClientRect();
      const i = partAt(e.clientX - r.left, e.clientY - r.top);
      if (i < 0) return;
      src = t; dir = 'any';
      dnd = { part: draft.parts[i].p, from: i, x: e.clientX, y: e.clientY, dir, touch: e.pointerType !== 'mouse', started: false, ghost: null, drop: null };
      return;
    }
    if (!src) return;
    const [k, v] = src.dataset.drag!.split(':');
    const from = k === 'i' ? Number(v) : undefined;
    const part = k === 'i' ? draft.parts[from!]?.p : (v as PartId);
    if (!part) return;
    dnd = { part, from, x: e.clientX, y: e.clientY, dir, touch: e.pointerType !== 'mouse', started: false, ghost: null, drop: null };
  });
  window.addEventListener('pointermove', (e) => {
    const D = dnd;
    if (!D) return;
    if (!D.started) {
      const dx = e.clientX - D.x, dy = e.clientY - D.y;
      if (Math.hypot(dx, dy) < 8) return;
      // On touch, a list scrolls one way: only a drag the other way picks the part up.
      if (D.touch && D.dir === 'v' && Math.abs(dy) < Math.abs(dx)) { dnd = null; return; }
      if (D.touch && D.dir === 'h' && Math.abs(dx) < Math.abs(dy)) { dnd = null; return; }
      D.started = true;
      D.ghost = document.createElement('div');
      D.ghost.className = 'dndghost';
      document.body.appendChild(D.ghost);
      document.body.classList.add('dragging');
    }
    e.preventDefault();
    dndMoveTo(e.clientX, e.clientY);
  }, { passive: false });
  window.addEventListener('pointerup', () => { if (dnd) dndFinish(true); });
  window.addEventListener('pointercancel', () => { if (dnd) dndFinish(false); });
  // A drag ends with a click on whatever was under it: ignore that one.
  root.addEventListener('click', (e) => { if (performance.now() - dndClickBlock < 300) { e.stopPropagation(); e.preventDefault(); } }, true);
}
initDesignerDnd();
function designerAct(act: string, el: HTMLElement) {
  const i = Number(el.dataset.v);
  switch (act) {
    case 'd-add': {
      const p = el.dataset.v as PartId;
      if (!G.knows(s!, PARTS[p].tech)) { toast(`Needs research: ${PARTS[p].tech}`); return; }
      const at = draft.sel >= 0 ? draft.sel + 1 : draft.parts.length;
      draft.parts.splice(at, 0, { p, n: 1 });
      draft.sel = at;
      sfx('click');
      break;
    }
    case 'd-fix': {
      const p = el.dataset.v as PartId;
      if (!G.knows(s!, PARTS[p].tech)) return;
      const at = fixIndex(draft.parts, Number(el.dataset.i), p);
      draft.parts.splice(at, 0, { p, n: 1 });
      draft.sel = at;
      draft.tab = 'rocket';
      sfx('click');
      toast(`Added a ${PARTS[p].name}.`);
      break;
    }
    case 'd-sel': draft.sel = draft.sel === i ? -1 : i; break;
    case 'd-n': { const x = draft.parts[i]; x.n = Math.max(1, Math.min(9, x.n + Number(el.dataset.d))); break; }
    case 'd-move': { const j = i + Number(el.dataset.d); if (j < 0 || j >= draft.parts.length) return; [draft.parts[i], draft.parts[j]] = [draft.parts[j], draft.parts[i]]; draft.sel = j; break; }
    case 'd-del': draft.parts.splice(i, 1); draft.sel = Math.min(draft.sel, draft.parts.length - 1); break;
    case 'd-new': draft = { name: 'New rocket', parts: [], sel: -1, tab: 'parts' }; break;
    case 'd-save': draft.id = G.saveDesign(s!, draft.name || 'Rocket', draft.parts, draft.id); toast('Design saved.'); break;
    case 'd-order': {
      const err = G.orderRocket(s!, s!.cur, draft.name || 'Rocket', draft.parts);
      if (err) { toast(err); return; }
      draft.id = G.saveDesign(s!, draft.name || 'Rocket', draft.parts, draft.id);
      toast(`🔨 ${draft.name} is being assembled. Staff the Assembly Hall to build it.`);
      sfx('place');
      closeDesigner();
      openSheet('rockets');
      return;
    }
    case 'd-try': {
      const err = G.orderRocket(s!, s!.cur, draft.name || 'Rocket', draft.parts);
      if (err) { toast(err); return; }
      draft.id = G.saveDesign(s!, draft.name || 'Rocket', draft.parts, draft.id);
      const r = s!.rockets[s!.rockets.length - 1];
      closeDesigner();
      openLaunch(r.id);
      return;
    }
    case 'd-close': closeDesigner(); return;
    case 'd-tab': draft.tab = el.dataset.v as Draft['tab']; break;
  }
  renderDesigner();
}

// ---------- launching ----------
interface LDraft { rocketId: number; target: 'sub' | 'orbit'; crew: Set<number>; cargo: Cost; turn: G.Turn; altKm: number }
let ld: LDraft | null = null;
function openLaunch(rocketId: number) {
  const r = s!.rockets.find((x) => x.id === rocketId);
  if (!r) return;
  const di = G.designInfo(s!, r.parts);
  ld = { rocketId, target: di.guided || G.site(s!, r.site).body === 'moon' ? 'orbit' : 'sub', crew: new Set(), cargo: {}, turn: 'normal', altKm: 150 };
  modalOpen = true;
  renderLaunch();
}
function renderLaunch() {
  if (!ld) return;
  const r = s!.rockets.find((x) => x.id === ld!.rocketId)!;
  const st = G.site(s!, r.site);
  const moon = st.body !== 'earth';
  const mars = st.body === 'mars';
  const ceres = st.body === 'ceres';
  const di = moon ? G.designInfo(s!, r.parts, G.BODY_G[st.body], false, ld.cargo) : G.designInfo(s!, r.parts);
  const opts: G.LaunchOpts = { target: ld.target, crew: [...ld.crew], cargo: ld.cargo, turn: ld.turn, altKm: ld.altKm };
  const chk = G.launchCheck(s!, r.id, opts);
  const w = WEATHER[st.weather];
  const crewList = G.people(s!, st.id).filter((p) => G.healthy(s!, p) && (p.job.t === 'idle' || p.job.t === 'work'));
  const load = G.cargoT(ld.cargo);
  const html = `<h2><span class="big">🚀</span> Launch ${esc(r.name)}</h2>
    <p class="dim">${di.mass.toFixed(1)} t · Δv ${((moon ? di.dvVac : di.dvAscent) / 1000).toFixed(2)} km/s · TWR ${di.info[0]?.twr.toFixed(2)}${moon ? ` (${mars ? 'Mars' : ceres ? 'Ceres' : 'Moon'})` : ''} · from ${esc(st.name)}${moon ? '' : ` (${SITES[st.type].lat}° latitude)`}</p>
    ${mars ? `<div class="box">🔴 <b>To Mars orbit.</b> The climb takes ${(MARS_DV.ascent / 1000).toFixed(2)} km/s. ${w.icon} ${w.name}${w.launchRisk ? `: ${Math.round(w.launchRisk * 100)}% chance the storm wrecks the launch` : ''}.</div>` : ceres ? `<div class="box">☄️ <b>To Ceres orbit.</b> Hardly any gravity and no air: the climb takes ${(PLANETS.ceres.ascent / 1000).toFixed(2)} km/s.</div>` : moon ? `<div class="box">🌕 <b>To lunar orbit.</b> No air and no weather: the climb takes ${(DV.ascentMoon / 1000).toFixed(2)} km/s. From orbit, dock at a station, head for Earth, or land again.</div>` : `<div class="box">${w.icon} <b>${w.name}</b>: ${esc(w.about)}${G.hasSat(s!, 'weather') ? `<br><span class="dim">Forecast: ${WEATHER[st.wNext].icon} ${WEATHER[st.wNext].name} in ${Math.max(1, Math.round(st.wUntil - s!.t))}h</span>` : ''}</div>`}
    ${moon ? '' : `<div class="field"><label>Mission</label><div class="opts">
      <button class="${ld.target === 'sub' ? 'on' : ''}" data-act="l-target" data-v="sub">🌌 Straight up (suborbital)</button>
      <button class="${ld.target === 'orbit' ? 'on' : ''}" data-act="l-target" data-v="orbit" ${di.guided ? '' : 'disabled'}>🛰️ Orbit</button></div></div>
    ${ld.target === 'orbit' ? `<div class="field"><label>Orbit height</label><div class="opts">${[120, 150, 200, 300].map((a) => `<button class="${ld!.altKm === a ? 'on' : ''}" data-act="l-alt" data-v="${a}">${a} km</button>`).join('')}</div></div>
    <div class="field"><label>Ascent profile</label><div class="opts">${(Object.keys(G.TURNS) as G.Turn[]).map((t) => `<button class="${ld!.turn === t ? 'on' : ''}" data-act="l-turn" data-v="${t}" title="${esc(G.TURNS[t].about)}">${G.TURNS[t].name}</button>`).join('')}</div><small class="dim">${esc(G.TURNS[ld.turn].about)}</small></div>` : ''}`}
    ${di.seats ? `<div class="field"><label>Crew (${ld.crew.size}/${di.seats} seats)</label>${crewList.map((p) => `<label class="chk"><input type="checkbox" data-act="l-crew" data-v="${p.id}" ${ld!.crew.has(p.id) ? 'checked' : ''}> ${SPECS[p.spec].icon} ${esc(p.name)} <span class="dim">${p.spec !== 'none' ? SPECS[p.spec].name : ''}</span></label>`).join('') || '<p class="dim">Nobody is free.</p>'}</div>` : ''}
    ${di.cargoCap ? `<div class="field"><label>Cargo (${load.toFixed(1)}/${di.cargoCap} t)</label>${(['food', 'metal', 'electronics', 'water', 'lox', 'lh2', 'scrap'] as Res[]).map((rr) => `<div class="row" style="margin:3px 0"><span style="width:180px">${RES[rr].icon} ${RES[rr].name} <span class="dim">${RES_MASS[rr] * 1000} kg</span></span><input type="number" min="0" value="${ld!.cargo[rr] ?? 0}" data-lcargo="${rr}" style="width:80px"> <span class="dim">have ${fmt(st.res[rr])}</span></div>`).join('')}</div>` : ''}
    <p class="dim">Fuel: ${(Object.entries(chk.prop) as [Res, number][]).map(([rr, n]) => `<span class="${st.res[rr] >= n ? '' : 'bad'}">${RES[rr].icon}${fmt(n)}</span>`).join(' ') || 'none'}</p>
    ${chk.errors.length ? `<ul class="errs">${chk.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}
    ${chk.warnings.length ? `<ul class="warns">${chk.warnings.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}
    <div class="actions"><button class="btn ghost" data-act="l-cancel">Cancel</button><button class="btn" data-act="l-go" ${chk.errors.length ? 'disabled' : ''}>${!G.airless(st.body) && w.launchRisk > 0 ? '⚠️ Launch anyway' : '🚀 Launch'}</button></div>`;
  showCard(html);
  $('card').querySelectorAll<HTMLInputElement>('[data-lcargo]').forEach((inp) => inp.addEventListener('change', () => { ld!.cargo[inp.dataset.lcargo as Res] = Math.max(0, Number(inp.value) || 0); renderLaunch(); }));
}
function doLaunch() {
  if (!ld) return;
  const r = s!.rockets.find((x) => x.id === ld!.rocketId)!;
  const st = G.site(s!, r.site);
  const parts = r.parts.map((x) => ({ ...x }));
  if (st.body !== 'earth') {
    const rep = G.surfaceLaunch(s!, r.id, { target: 'orbit', crew: [...ld.crew], cargo: ld.cargo, turn: ld.turn, altKm: 100 });
    if (typeof rep === 'string') { toast(rep); return; }
    ld = null;
    closeCard();
    closeSheet();
    s!.reports = s!.reports.filter((x) => x !== rep);
    landing = { parts, type: st.type, t0: performance.now(), ok: rep.good, rep, up: true };
    modalOpen = true;
    document.querySelector('.top')!.setAttribute('hidden', '');
    $('dock').hidden = true;
    $('resbar').hidden = true;
    $('goal').hidden = true;
    engine(0.6);
    sfx('stage');
    return;
  }
  const a = G.beginLaunch(s!, r.id, { target: ld.target, crew: [...ld.crew], cargo: ld.cargo, turn: ld.turn, altKm: ld.altKm });
  if (typeof a === 'string') { toast(a); return; }
  ld = null;
  closeCard();
  closeSheet();
  flight = { a, parts, siteType: st.type, launchT: s!.t, speed: 1, endAt: 0, logN: -1, ctlKey: '', zoom: 1, map: false };
  steer = 0;
  R.resetFlight();
  $('hud').innerHTML = '<div class="tele" id="tele"></div><div class="hudlog" id="hudlog"></div><div class="hudctl" id="hudctl"></div><div class="pilot" id="pilot"></div>';
  $('hud').hidden = false;
  document.querySelector('.top')!.setAttribute('hidden', '');
  $('dock').hidden = true;
  $('resbar').hidden = true;
  $('goal').hidden = true;
  modalOpen = true;
}
function flightFrame(dt: number) {
  const f = flight!;
  const a = f.a;
  if (a.mode !== 'done') {
    const prevStage = a.stage;
    const prevLog = a.log.length;
    if (a.manual && steer) a.manual.pitch = Math.max(-0.6, Math.min(2.4, a.manual.pitch + steer * 0.6 * dt));
    stepAscent(a, dt * f.speed);
    if (a.stage !== prevStage) sfx('stage');
    for (let i = prevLog; i < a.log.length; i++) if (a.log[i].kind === 'fail') sfx('bad');
    engine(a.thrusting ? 0.4 + 0.6 * Math.max(0, 1 - altitude(a) / 60_000) : 0);
    if ((a.mode as string) === 'done') { f.endAt = performance.now() + 1400; engine(0); if (a.end === 'breakup') sfx('boom'); }
  }
  R.flightZoom = f.zoom; R.flightMap = f.map;
  R.drawFlight(a, f.parts, f.siteType, f.launchT, view.now);
  hud();
  if (a.mode === 'done' && performance.now() > f.endAt) {
    const rep = G.endLaunch(s!, a);
    s!.reports = s!.reports.filter((x) => x !== rep);
    endFlightView();
    showReport(rep);
  }
}
/** What the autopilot's gravity turn would aim for at this height (radians from straight up). */
function autoPitch(a: Ascent) {
  const f = Math.max(0, Math.min(1, (altitude(a) - a.cfg.turnStart) / (a.cfg.turnEnd - a.cfg.turnStart)));
  return (Math.PI / 2) * Math.pow(f, 0.62);
}
const deg = (r: number) => Math.round((r * 180) / Math.PI);
function hud() {
  const f = flight!;
  const a = f.a;
  const alt = altitude(a);
  const o = orbitOf(a.x, a.y, a.vx, a.vy, EARTH);
  const t = Math.floor(a.t);
  const km = (m: number) => (Number.isFinite(m) ? `${(m / 1000).toFixed(1)} km` : '∞');
  $('tele').innerHTML = loc(`<span>Time</span><span>T+${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}</span>
    <span>Altitude</span><span>${km(alt)}</span><span>${alt < 30_000 ? 'Speed (over ground)' : 'Speed (orbital)'}</span><span>${Math.round(alt < 30_000 ? surfaceSpeed(a) : speed(a))} m/s</span>
    <span>Apoapsis</span><span>${o.ap > 0 ? km(o.ap) : '-'}</span><span>Periapsis</span><span class="${o.pe > EARTH.atmoTop ? 'good' : ''}">${o.pe > -EARTH.radius * 0.95 ? km(o.pe) : '-'}</span>
    <span>Pitch</span><span>${deg(a.pitch)}°${a.pitch < 0.05 ? ' (up)' : Math.abs(a.pitch - Math.PI / 2) < 0.05 ? ' (flat)' : ''}</span>
    <span>Stage</span><span>${a.stage + 1}/${a.cfg.stages.length}</span><span>Throttle</span><span>${a.thrusting ? Math.round(a.throttle * 100) + '%' : 'off'}</span>
    <span>Air pressure (Q)</span><span class="${a.q > a.cfg.qLimit * 0.75 ? 'bad' : ''}">${(a.q / 1000).toFixed(1)} kPa</span><span>Δv used</span><span>${(a.dvUsed / 1000).toFixed(2)} km/s</span>${fuelGauge(a)}`);
  if (a.log.length !== f.logN) {
    f.logN = a.log.length;
    $('hudlog').innerHTML = loc(a.log.slice(-5).map((l) => `<div class="${l.kind ?? ''}">T+${Math.floor(l.t)}s ${esc(l.text)}</div>`).join(''));
  }
  // The buttons are only rebuilt when something about them changes, so a tap is never lost mid-press.
  const done = a.mode === 'done';
  const canStage = a.stage < a.cfg.stages.length - 1 && a.mode !== 'pad';
  const canAim = !done && !a.manual && a.cfg.guided && a.cfg.targetAlt > 0 && a.mode !== 'circ';
  const key = [f.speed, !!a.manual, canStage, done, f.map, canAim, a.cfg.targetAlt].join();
  if (key !== f.ctlKey) {
    f.ctlKey = key;
    $('hudctl').innerHTML = done ? '' : `${[1, 4, 16, 64].map((v) => `<button class="${f.speed === v ? 'on' : ''}" data-act="f-speed" data-v="${v}">${v}×</button>`).join('')}<button data-act="f-skip" title="Let the autopilot finish the flight">⏭ Skip</button>
      <button data-act="f-zoom" data-v="1.6" title="Zoom in (+)">＋</button><button data-act="f-zoom" data-v="0.625" title="Zoom out (−)">－</button><button class="${f.map ? 'on' : ''}" data-act="f-map" title="Switch between the rocket and a map of the orbit (Tab)">${f.map ? '🚀 Rocket' : '🌍 Map'}</button>
      ${canAim ? `<button data-act="f-alt" data-v="50" title="Aim for a higher orbit">⬆️ Higher</button><span class="pthr">${loc(`${Math.round(a.cfg.targetAlt / 1000)} km`)}</span><button data-act="f-alt" data-v="-50" title="Aim for a lower orbit">⬇️ Lower</button>` : ''}`;
    const stageBtn = `<button data-act="f-stage" ${canStage ? '' : 'disabled'} title="Drop this stage now (Space)">✂️ Stage</button>`;
    $('pilot').innerHTML = done ? '' : a.manual
      ? `<div class="prow"><button class="hold" data-hold="-1" title="Steer towards straight up (← or A)">⟲</button><div class="pmid" id="pmid"></div><button class="hold" data-hold="1" title="Steer east, towards flat (→ or D)">⟳</button></div>
         <div class="prow"><button data-act="f-thr" data-v="0" title="Cut the engines (X)">⏹ Cut</button><button data-act="f-thr" data-v="-0.1" title="Throttle down (↓ or S)">−</button><span id="pthr" class="pthr"></span><button data-act="f-thr" data-v="0.1" title="Throttle up (↑ or W)">+</button><button data-act="f-thr" data-v="1" title="Full throttle (Z)">⏫ Full</button></div>
         <div class="prow">${stageBtn}<button data-act="f-auto" title="Hand back to the autopilot (M)">🤖 Autopilot</button><button class="abort" data-act="f-abort">🚨 Abort</button></div>`
      : `<div class="prow"><button class="take" data-act="f-manual" title="Fly it yourself (M)">🕹️ Take control</button>${stageBtn}<button class="abort" data-act="f-abort">🚨 Abort</button></div>`;
  }
  if (a.manual && !done) {
    const climbing = a.cfg.targetAlt > 0;
    const vUp = (a.vx * a.x + a.vy * a.y) / Math.hypot(a.x, a.y);
    const hint = alt < 1000 ? 'Climb straight up first, then lean east.'
      : !climbing ? 'Unguided: no orbit, just height.'
      : o.pe > EARTH.atmoTop ? 'In orbit! Cut the engines.'
      : a.thrusting && alt > 15_000 && alt < 60_000 && vUp < 250 && a.manual.pitch > 1 && o.ap < a.cfg.targetAlt ? 'Climbing too slowly: steer back up a little, or you will fall back into the air.'
      : o.ap >= a.cfg.targetAlt && alt < o.ap - 8000 ? `Apoapsis ${(o.ap / 1000).toFixed(0)} km is enough: cut the engines, coast up, then burn flat (90°) near the top.`
      : o.ap >= a.cfg.targetAlt ? 'Near the top: burn flat (90°) to lift the periapsis above 70 km.'
      : `Gravity turn: about ${deg(autoPitch(a))}° here. Cut when the apoapsis reaches ${(a.cfg.targetAlt / 1000).toFixed(0)} km.`;
    $('pmid').innerHTML = loc(`<b>${deg(a.manual.pitch)}°</b><small>${esc(hint)}</small>`);
    $('pthr').textContent = `${Math.round(a.manual.throttle * 100)}%`;
  }
}
/** A bar of fuel left for each stage still on the rocket. */
function fuelGauge(a: Ascent): string {
  const rows: string[] = [];
  for (let i = a.stage; i < a.cfg.stages.length; i++) {
    const full = a.startProp[i];
    if (!(full > 0)) continue;
    const left = Math.max(0, Math.min(1, stageProp(a.sts[i]) / full));
    const col = left < 0.15 ? '#ff7b72' : left < 0.35 ? '#ffb347' : '#7ee787';
    rows.push(`<div class="fg ${i === a.stage ? 'now' : ''}"><b>⛽ Stage ${i + 1}</b><i><em style="width:${(left * 100).toFixed(1)}%;background:${col}"></em></i><b>${Math.round(left * 100)}%</b></div>`);
  }
  return rows.length ? `<div class="fuel">${rows.join('')}</div>` : '';
}
function surfaceSpeed(a: Ascent) {
  const omega = (EARTH.rotV * Math.cos((a.cfg.lat * Math.PI) / 180)) / EARTH.radius;
  return Math.hypot(a.vx - omega * a.y, a.vy + omega * a.x);
}
function endFlightView() {
  flight = null;
  engine(0);
  $('hud').hidden = true;
  document.querySelector('.top')!.removeAttribute('hidden');
  $('dock').hidden = false;
  $('resbar').hidden = false;
  modalOpen = false;
  view.mode = 'site';
  refreshUi(true);
}

// ---------- flying in space, by hand ----------
const WARPS = [1, 10, 100, 1000, 10_000, 100_000, 1_000_000, 10_000_000];
interface Fly {
  vId: number; craft: Craft; ctl: Ctl; warp: number; target: BodyId | null; pred: Prediction | null; predAt: number;
  zoom: number; viewRef: BodyId | null; ctlKey: string; auto: boolean; burning: boolean; warpTo: number | null; moonSite: G.LandType;
  logs: { text: string; kind?: string }[]; logN: number; nodePos: { ref: BodyId; x: number; y: number } | null; lastSave: number;
  /** The mission autopilot, when it has the controls. */ pilot: AP.Pilot | null; pilotNode: unknown; pilotKey: string;
}
let fly: Fly | null = null;
const flyV = () => (fly ? s!.vessels.find((x) => x.id === fly!.vId) : undefined);
function flyLog(text: string, kind?: string) { fly?.logs.push({ text, kind }); }
const bodyName = (b: BodyId) => SB[b].name.replace(/^./, (m) => m.toUpperCase());
function distText(m: number) { return m >= 1e10 ? `${(m / AU).toFixed(2)} AU` : m >= 1e7 ? `${fmt(Math.round(m / 1e6) * 1000)} km` : m >= 10_000 ? `${fmt(Math.round(m / 1000))} km` : `${(m / 1000).toFixed(1)} km`; }
function durText(h: number) { if (h < 1 / 60) return `${Math.max(0, Math.round(h * 3600))}s`; if (h < 1) return `${Math.floor(h * 60)}m ${Math.round((h * 3600) % 60)}s`; if (h < 48) return `${Math.floor(h)}h ${Math.floor((h % 1) * 60)}m`; return `${Math.floor(h / 24)} days`; }
/** Places worth aiming for from here. */
function flyTargets(): BodyId[] {
  const out: BodyId[] = ['earth', 'moon', ...G.reachable(s!)];
  return out.filter((b, i) => out.indexOf(b) === i);
}
function defaultTarget(f: FS, v: G.Vessel): BodyId | null {
  if (f.ref === 'earth') return v.dest ?? 'moon';
  if (f.ref === 'sun') return v.dest ?? 'mars';
  return 'earth';
}
function startFly(vId: number) {
  const err = G.flyStart(s!, vId);
  if (err) { toast(err); sfx('bad'); return; }
  const v = s!.vessels.find((x) => x.id === vId)!;
  $('overlay').hidden = true;
  closeSheet();
  const moonCol = s!.sites.find((x) => x.body === 'moon');
  fly = {
    vId, craft: G.craftOf(v), ctl: { throttle: 0, hold: 'pro', heading: 0, node: null }, warp: 1, target: defaultTarget(v.fs!, v), pred: null, predAt: 0,
    zoom: 1, viewRef: null, ctlKey: '', auto: false, burning: false, warpTo: null, moonSite: (moonCol?.type as G.LandType) ?? 'mare', logs: [], logN: -1, nodePos: null, lastSave: performance.now(), pilot: null, pilotNode: null, pilotKey: '',
  };
  steer = 0;
  flyLog(`🕹️ You have the controls of ${v.name}.`);
  $('hud').innerHTML = '<div class="tele" id="tele"></div><div class="hudlog" id="hudlog"></div><div class="hudctl" id="hudctl"></div><div class="pilot" id="pilot"></div>';
  $('hud').classList.add('flying');
  $('hud').hidden = false;
  document.querySelector('.top')!.setAttribute('hidden', '');
  $('dock').hidden = true;
  $('resbar').hidden = true;
  $('goal').hidden = true;
  modalOpen = true;
}
function endFly(rep: G.Report | null, body?: BodyId) {
  const F = fly!;
  const v = s!.vessels.find((x) => x.id === F.vId);
  fly = null;
  engine(0);
  if (s!.flying === F.vId) {
    const r = G.flyEnd(s!, F.vId);
    rep = rep ?? r;
  }
  if (rep) s!.reports = s!.reports.filter((x) => x !== rep);
  $('hud').classList.remove('flying');
  $('hud').hidden = true;
  document.querySelector('.top')!.removeAttribute('hidden');
  $('dock').hidden = false;
  $('resbar').hidden = false;
  modalOpen = false;
  const col = body && body !== 'earth' ? s!.sites.find((x) => x.body === body) : undefined;
  if (rep && rep.good && col && !s!.vessels.includes(v!)) { s!.cur = col.id; view.mode = 'site'; centreOnCamp(); }
  else if (rep && rep.good && body === 'earth' && !s!.vessels.includes(v!)) view.mode = 'site';
  else enterSpace();
  if (rep) showReport(rep);
  else if (v && v.loc === 'free') toast(`${v.name} coasts on. Open 🌍 Space to fly it again.`);
  refreshUi(true);
  G.save(s!);
}
/** When the planned burn should start: half its length before the node. */
function burnStart(F: Fly): number {
  const n = F.ctl.node!;
  return n.t - burnTime(F.craft, nodeDv(n)) / 2 / 3600;
}
function finishNode(F: Fly, f: FS, text: string) {
  const was = F.ctl.node;
  F.ctl.throttle = 0; F.ctl.node = null; F.ctl.burned = undefined; F.auto = false; F.burning = false; F.nodePos = null; F.predAt = 0;
  if (F.ctl.hold === 'node') F.ctl.hold = 'pro';
  flyLog(text, 'good');
  sfx('good');
  // A long burn never lands exactly on the plan: line up a small fix while it is cheap.
  if (was?.label.startsWith('Transfer') && F.target) {
    const r = planCorrection(f, F.target, G.shielded(flyV()!));
    if (typeof r !== 'string' && nodeDv(r.node) > 0.5) setNode(F, f, r.node, ' A small fix to the aim, while it is cheap.');
  }
}
function flyAutopilot(F: Fly, f: FS) {
  const n = F.ctl.node;
  if (!n) return;
  const left = nodeLeft(F.ctl)!;
  const rem = Math.hypot(left[0], left[1]);
  const dot = left[0] * n.dvx + left[1] * n.dvy;
  if (F.ctl.throttle > 0 && (F.auto || F.ctl.hold === 'node') && (dot <= 0 || rem < 0.3)) { finishNode(F, f, `✅ Burn done: ${n.label}.`); return; }
  if (!F.auto) return;
  F.ctl.hold = 'node';
  if (!F.burning) {
    const start = burnStart(F);
    if (f.t < start) {
      F.ctl.throttle = 0;
      if ((start - f.t) * 3600 > 20) { F.warpTo = start - 10 / 3600; F.warp = WARPS[WARPS.length - 1]; }
      return;
    }
    F.burning = true;
    F.warp = 1;
  }
  if (craftThrust(F.craft) <= 0 && F.craft.stage < F.craft.stages.length - 1) {
    F.craft.stage++; G.syncCraft(flyV()!, F.craft); sfx('stage'); flyLog('✂️ Staged.', 'stage'); F.ctlKey = '';
  }
  const acc = craftThrust(F.craft) / craftMass(F.craft);
  F.ctl.throttle = acc > 0 ? Math.max(0.02, Math.min(1, rem / (acc * 1.5))) : 0;
  // A long burn goes by faster; the last seconds at normal speed.
  F.warp = acc > 0 && rem / acc > 40 ? 10 : 1;
}
const pilotEnv: AP.PilotEnv = {
  windowJumpH: (from, to) => {
    const home = to === 'earth';
    const w = G.planetWindow((home ? from : to) as Planet, s!.t, home);
    return w.open ? 0 : w.hours + WINDOW_HALF_H;
  },
};
function runPilot(F: Fly, f: FS, v: G.Vessel) {
  const p = F.pilot!;
  if (p.done || p.fail) return;
  const out = AP.pilotStep(p, f, F.craft, F.ctl, pilotEnv);
  for (const l of out.logs) flyLog(l, l.startsWith('⚠️') ? 'fail' : l.startsWith('✔️') || l.startsWith('🏁') || l.startsWith('✅') ? 'good' : undefined);
  if (out.staged) { G.syncCraft(v, F.craft); sfx('stage'); F.ctlKey = ''; }
  if (out.jumpH) { keplerCoast(f, out.jumpH * 3600); G.tick(s!, f.t - s!.t); F.predAt = 0; }
  if (F.ctl.node !== F.pilotNode) {
    F.pilotNode = F.ctl.node;
    F.predAt = 0;
    if (F.ctl.node) { const g = coastTo(f, F.ctl.node.t); F.nodePos = { ref: g.ref, x: g.x, y: g.y }; } else F.nodePos = null;
  }
  if (out.warpTo !== undefined) { F.warpTo = out.warpTo; F.warp = WARPS[WARPS.length - 1]; }
  else { F.warpTo = null; F.warp = [...WARPS].reverse().find((w) => w <= out.warp) ?? 1; }
  if (p.done) { sfx('good'); F.warp = 1; F.ctl.throttle = 0; }
  if (p.fail) { sfx('bad'); F.warp = 1; F.ctl.throttle = 0; }
}
/** Hand the controls back to the player. */
function stopPilot(F: Fly, why = '✋ You have the controls.') {
  if (!F.pilot) return;
  F.pilot = null; F.ctl.node = null; F.ctl.throttle = 0; F.nodePos = null; F.warp = 1; F.warpTo = null; F.ctlKey = ''; F.pilotKey = '';
  if (F.ctl.hold === 'node') F.ctl.hold = 'pro';
  flyLog(why);
}
/** Where the autopilot can take this ship. */
function autoDialog() {
  const F = fly!, v = flyV()!, f = v.fs!;
  const dvHave = craftDv(F.craft);
  const goals: BodyId[] = [f.ref, ...flyTargets().filter((b) => b !== f.ref)].filter((b) => b !== 'sun');
  const rows: string[] = [];
  for (const g of goals) {
    for (const land of [false, true]) {
      if (land && g === 'jupiter') continue;
      const p = AP.planMission(f, F.craft, g, land);
      const label = `${SB[g].icon} ${land ? (g === 'earth' ? 'Come home to Earth' : `Land on ${SB[g].name}`) : `Orbit ${SB[g].name}`}`;
      if (typeof p === 'string') {
        if (p.startsWith('Already')) continue;
        rows.push(`<div class="apopt off"><b>${label}</b><small>${esc(p)}</small></div>`);
        continue;
      }
      const need = AP.missionDv(p, f.ref);
      const short = need > dvHave * 1.02;
      const days = p.steps.some((x) => x.id === 'window') ? (() => { const h = pilotEnv.windowJumpH(f.ref, g); return h > 0 ? ` Waits ${Math.round(h / 24)} days for the window.` : ''; })() : '';
      rows.push(`<button class="apopt ${short ? 'short' : ''}" data-act="fap" data-k="${g}" data-v="${land ? 1 : 0}"><b>${label}</b><small>${p.steps.length} steps · needs about ${(need / 1000).toFixed(1)} km/s, has ${(dvHave / 1000).toFixed(1)}${short ? ' ⚠️ probably not enough fuel' : ' ✅'}.${days}</small></button>`);
    }
  }
  showCard(`<h2>🤖 Autopilot</h2><p class="dim">Pick where to go. The autopilot flies the whole trip and shows each step as it goes. Tap ✋ Take over at any time.</p><div class="aplist">${rows.join('') || '<p>Nowhere to go from here.</p>'}</div><div class="actions"><button class="btn ghost" data-act="card-close">Close</button></div>`);
}
function startPilot(goal: BodyId, land: boolean) {
  const F = fly!, f = flyV()!.fs!;
  const p = AP.planMission(f, F.craft, goal, land);
  if (typeof p === 'string') { toast(p); sfx('bad'); return; }
  F.ctl.node = null; F.auto = false; F.burning = false; F.nodePos = null;
  F.pilot = p; F.pilotNode = null; F.pilotKey = ''; F.ctlKey = '';
  if (land && SB[goal].rho0 === 0) F.moonSite = F.moonSite ?? 'mare';
  closeCard();
  flyLog(`🤖 Autopilot: ${land ? `land on ${SB[goal].name}` : `orbit ${SB[goal].name}`}, in ${p.steps.length} steps.`, 'good');
  sfx('build');
}
/** The autopilot's checklist, in place of the hand controls. */
function pilotPanel(F: Fly): string {
  const p = F.pilot!;
  const items = p.steps.map((x, i) => `<li class="${i < p.i || p.done ? 'done' : i === p.i ? (p.fail ? 'failed' : 'now') : ''}">${i < p.i || p.done ? '✅' : i === p.i ? (p.fail ? '⚠️' : '▶️') : '⬜'} ${esc(x.label)}</li>`).join('');
  const head = p.done ? `🏁 ${esc(p.note)}` : p.fail ? `⚠️ ${esc(p.fail)}` : `🤖 ${p.land ? (p.goal === 'earth' ? 'Coming home to Earth' : `Landing on ${SB[p.goal].name}`) : `To orbit around ${SB[p.goal].name}`}`;
  const btns = p.done || p.fail
    ? `<button class="btn small" data-act="fl">🗺️ Back to the map</button><button class="btn small ghost" data-act="fap-stop">🕹️ Fly by hand</button>${p.fail ? '<button class="btn small ghost" data-act="fauto">🤖 Try another trip</button>' : ''}`
    : '<button class="btn small ghost" data-act="fap-stop">✋ Take over</button>';
  return `<div class="appanel"><div class="aphead">${head}</div><ol class="apsteps">${items}</ol><div class="apnote" id="apnote"></div><div class="prow">${btns}</div></div>`;
}
function effWarp(F: Fly, f: FS): number {
  let w = F.warp;
  if (F.ctl.throttle > 0) w = Math.min(w, 100);
  if (airDensity(f) > 0 || altOf(f) < 30_000) w = Math.min(w, 10);
  return w;
}
function flyFrame(dt: number) {
  const F = fly!;
  const v = flyV();
  if (!v || !v.fs) { endFly(null); return; }
  const f = v.fs;
  const paused = !$('overlay').hidden;
  if (!paused) {
    if (steer) {
      if (F.ctl.hold !== 'free') { F.ctl.heading = headingOf(f, F.ctl); F.ctl.hold = 'free'; }
      F.ctl.heading -= steer * 1.4 * dt;
    }
    if (F.pilot) runPilot(F, f, v);
    else flyAutopilot(F, f);
    let sdt = dt * effWarp(F, f);
    if (F.warpTo !== null) {
      const left = (F.warpTo - f.t) * 3600;
      if (left <= sdt) { sdt = Math.max(0, left); F.warpTo = null; F.warp = 1; }
    }
    if (F.ctl.node && !F.auto && F.warp > 1 && F.ctl.throttle === 0) {
      const left = (burnStart(F) - f.t) * 3600 - 20;
      if (left > 0 && left < sdt) { sdt = left; F.warp = 1; F.warpTo = null; flyLog('⏰ Nearly time for the planned burn: warp stopped.'); }
    }
    for (let guard = 0; guard < 6 && sdt > 1e-6; guard++) {
      const was = F.craft.chuteOpen;
      G.autoChute(F.craft, f);
      if (!was && F.craft.chuteOpen) flyLog('🪂 The parachutes opened.', 'good');
      const { used, ev } = advance(f, F.craft, F.ctl, sdt, 2500);
      sdt -= used;
      G.syncCraft(v, F.craft);
      if (!ev) break;
      F.predAt = 0;
      if (ev.kind === 'stage') { sfx('stage'); flyLog('✂️ That stage was empty: dropped it.', 'stage'); }
      else if (ev.kind === 'empty') { F.ctl.throttle = 0; F.auto = false; F.burning = false; if (F.pilot && !F.pilot.done) F.pilot.fail = 'Out of fuel.'; flyLog('⛽ Out of fuel.', 'fail'); sfx('bad'); break; }
      else if (ev.kind === 'soi') { v.been = [...new Set([...(v.been ?? []), ev.body])]; F.warp = 1; F.warpTo = null; F.viewRef = null; flyLog(`${SB[ev.body].icon} Now in ${SB[ev.body].name}'s pull.`, 'good'); break; }
      else if (ev.kind === 'air') { F.warp = Math.min(F.warp, 10); flyLog(`🔥 Into the air of ${SB[f.ref].name}.`); break; }
      else if (ev.kind === 'chuteRip') { flyLog('💥 The parachutes tore away: they opened too fast.', 'fail'); sfx('bad'); }
      else if (ev.kind === 'touch') { const b = f.ref; if (!touchOk(ev.vert, ev.horiz) || b === 'earth') sfx(b === 'earth' ? 'good' : 'boom'); endFly(G.flyTouch(s!, v.id, ev.vert, ev.horiz, F.moonSite), b); return; }
      else if (ev.kind === 'burnup') { sfx('boom'); const b = f.ref; endFly(G.flyBurnUp(s!, v.id), b); return; }
    }
    if (f.t > s!.t) G.tick(s!, f.t - s!.t);
    if (!s!.vessels.includes(v)) { endFly(null); return; }
    engine(F.ctl.throttle > 0 && craftThrust(F.craft) > 0 ? 0.25 + 0.5 * F.ctl.throttle : 0);
  }
  const now = performance.now();
  if (now - F.predAt > (F.ctl.throttle > 0 ? 150 : 700)) {
    F.predAt = now;
    F.pred = predict(f, F.craft, F.target, 2500);
  }
  if (now - F.lastSave > 20_000) { F.lastSave = now; G.save(s!); }
  const view = F.viewRef ?? f.ref;
  const top = Math.max(...['tele', 'hudctl', 'hudlog'].map((id) => $(id).getBoundingClientRect().bottom));
  const bottom = $('pilot').getBoundingClientRect().top;
  R.drawFly({ top, bottom, fs: f, view, zoom: F.zoom, pred: F.pred, heading: headingOf(f, F.ctl), thrust: F.ctl.throttle > 0 && craftThrust(F.craft) > 0 ? F.ctl.throttle : 0, target: F.target,
    nodePos: F.nodePos, marks: flyMarks(F, f), chute: F.craft.chuteOpen, speedAir: Math.hypot(...airVel(f)), now: performance.now() / 1000, node: F.ctl.node });
  flyHud(F, f);
}
/** Markers on the path: its low and high points around this body, where it hits, and the closest pass by the target. */
function flyMarks(F: Fly, f: FS): FlyMark[] {
  const p = F.pred;
  if (!p) return [];
  const out: FlyMark[] = [];
  const segEnd = p.soi.length ? p.soi[0].i : p.pts.length;
  let lo = -1, hi = -1;
  for (let i = 1; i < segEnd; i++) {
    const d = Math.hypot(p.pts[i].x, p.pts[i].y);
    if (lo < 0 || d < Math.hypot(p.pts[lo].x, p.pts[lo].y)) lo = i;
    if (hi < 0 || d > Math.hypot(p.pts[hi].x, p.pts[hi].y)) hi = i;
  }
  const R0 = SB[f.ref].radius;
  const k = kepOf(f);
  if (lo > 0 && p.end !== 'impact' || (lo > 0 && p.soi.length)) out.push({ ref: f.ref, x: p.pts[lo].x, y: p.pts[lo].y, t: p.pts[lo].t, text: `Low ${distText(Math.hypot(p.pts[lo].x, p.pts[lo].y) - R0)}`, color: '#7ec8ff' });
  if (hi > 0 && k.bound && p.end === 'loop') out.push({ ref: f.ref, x: p.pts[hi].x, y: p.pts[hi].y, t: p.pts[hi].t, text: `High ${distText(Math.hypot(p.pts[hi].x, p.pts[hi].y) - R0)}`, color: '#7ec8ff' });
  const segT = (i: number) => { let j = i; while (j > 0 && p.pts[j - 1].ref === p.pts[i].ref) j--; return p.pts[j].t; };
  if (p.end === 'impact') { const q = p.pts[p.pts.length - 1]; out.push({ ref: q.ref, x: q.x, y: q.y, t: q.t, anchorT: segT(p.pts.length - 1), text: `💥 Hits ${SB[q.ref].name}`, color: '#ff7b72' }); }
  for (const e of p.soi) {
    if (e.body === 'sun') continue;
    // The low point inside each sphere it enters.
    let j = -1;
    for (let i = e.i; i < p.pts.length && p.pts[i].ref === e.body; i++) if (j < 0 || Math.hypot(p.pts[i].x, p.pts[i].y) < Math.hypot(p.pts[j].x, p.pts[j].y)) j = i;
    if (j >= 0 && !(p.end === 'impact' && j === p.pts.length - 1)) out.push({ ref: e.body, x: p.pts[j].x, y: p.pts[j].y, t: p.pts[j].t, anchorT: segT(j), text: `${SB[e.body].icon} Low ${distText(Math.hypot(p.pts[j].x, p.pts[j].y) - SB[e.body].radius)}`, color: '#ffb347' });
  }
  if (F.target && p.closest && !p.soi.some((e) => e.body === F.target) && F.target !== f.ref) {
    const q = p.pts[p.closest.i];
    out.push({ ref: q.ref, x: q.x, y: q.y, t: q.t, anchorT: segT(p.closest.i), text: `Closest to ${SB[F.target].name}: ${distText(p.closest.d)}`, color: '#d2a8ff' });
  }
  return out;
}
function flyHint(F: Fly, f: FS): string {
  const k = kepOf(f), alt = altOf(f), b = SB[f.ref];
  const p = F.pred;
  const sp = surfaceSpeeds(f);
  const g = b.mu / Math.hypot(f.x, f.y) ** 2;
  if (alt < 40_000 && b.rho0 === 0 && f.ref !== 'sun' && (sp.vert < -1 || alt < 2000)) {
    const acc = craftThrust(F.craft) / craftMass(F.craft) - g;
    const stop = acc > 0 ? (sp.vert * sp.vert + sp.horiz * sp.horiz) / (2 * acc) : Infinity;
    return `${!F.craft.legs ? '⚠️ No landing legs! ' : ''}Hold 🛬 Land and brake: full throttle at about ${distText(stop * 1.15 + 300)} up. Touch down slower than ${G.TOUCH_SAFE.vert} m/s down and ${G.TOUCH_SAFE.horiz} sideways.`;
  }
  if (airDensity(f) > 0) return F.craft.chutes ? `In the air. The parachutes open by themselves below 12 km once slower than 280 m/s.${f.ref === 'mars' ? ' Then hold 🛬 Land and brake on engines.' : ''}` : f.ref === 'earth' ? '⚠️ No parachute: there is no way to land safely on Earth.' : 'No parachute: brake hard on the engines with 🛬 Land.';
  if (F.ctl.node) return '';
  if (f.ref === 'sun') return p?.soi.length ? `Cruising round the Sun. Reaches ${SB[p.soi[0].body].name} in ${durText(p.soi[0].t - f.t)}: press ⏭ to warp there.` : p?.closest && F.target ? `Cruising round the Sun. Closest to ${SB[F.target].name}: ${distText(p.closest.d)}. 🧭 Plan → Fine-tune the aim.` : 'Cruising round the Sun.';
  const lowMark = flyMarks(F, f).find((m) => m.ref === f.ref && m.text.startsWith('Low') && m.t > f.t + 1 / 60);
  if ((!k.bound || k.ap > b.lowMax) && lowMark && p?.end !== 'impact') return `Passing ${b.name}: lowest ${lowMark.text.slice(4)} up in ${durText(lowMark.t - f.t)}. To stay, brake there (retrograde): 🧭 Plan → Brake into orbit.`;
  if (p?.soi.length && p.soi[0].body !== 'sun') {
    const to = p.soi[0].body;
    if (p.end === 'impact' && p.endBody === to) return `⚠️ On course to hit ${SB[to].name} in ${durText(p.soi[0].t - f.t)}. 🧭 Plan → Fine-tune the aim (or land there!).`;
    return `On the way to ${SB[to].name}: there in ${durText(p.soi[0].t - f.t)}. Press ⏭ to warp, then brake at the low point.`;
  }
  if (!k.bound) return p?.soi.length ? `Leaving ${b.name}'s pull in ${durText(p.soi[0].t - f.t)}.` : `Passing ${b.name}. To stay, brake (retrograde) at the low point: 🧭 Plan → Brake into orbit.`;
  if (p?.end === 'impact' || (k.bound && k.pe < (b.rho0 > 0 ? b.atmoTop : 20_000))) {
    if (b.rho0 > 0) return `Coming down into ${b.name}'s air. ${F.craft.shield ? 'The heat shield takes the heat' : '⚠️ No heat shield: it may burn up'}; the parachutes open by themselves.`;
    const lm = flyMarks(F, f).find((m) => m.ref === f.ref && m.text.startsWith('Low'));
    return `Coming down${lm ? `: lowest ${lm.text.slice(4)} in ${durText(lm.t - f.t)}` : ''}. Before the low point, hold 🛬 Land and fire to kill the sideways speed, then let it down gently. Press ⏭ to warp.`;
  }
  const ph = F.target ? phaseHint(f, F.target) : null;
  if (ph && k.ap < b.lowMax) return `${bodyName(F.target!)} is ${Math.round(ph.now)}° ahead. Burn prograde about ${(Math.sqrt(b.mu * (2 / Math.hypot(f.x, f.y) - 2 / (Math.hypot(f.x, f.y) + MOON_DIST))) - speedOf(f)).toFixed(0)} m/s when it is ${Math.round(ph.best)}° ahead, or let 🧭 Plan work it out.`;
  if (F.target && SB[F.target].parent === 'sun' && f.ref === 'earth') {
    const w = G.planetWindow(F.target as Planet, s!.t);
    return w.open ? `The window to ${SB[F.target].name} is open (${Math.ceil(w.hours / 24)} days left): 🧭 Plan the transfer.` : `The next window to ${SB[F.target].name} opens in ${Math.ceil(w.hours / 24)} days. 🧭 Plan can warp you there.`;
  }
  return `In orbit around ${b.name}. 🧭 Plan a trip, or burn retrograde to come down.`;
}
function flyHud(F: Fly, f: FS) {
  const k = kepOf(f), alt = altOf(f);
  const low = alt < 40_000;
  const sp = surfaceSpeeds(f);
  const m = craftMass(F.craft), thr = craftThrust(F.craft);
  const marks = flyMarks(F, f);
  const lo = marks.find((x) => x.text.startsWith('Low')), hi = marks.find((x) => x.text.startsWith('High'));
  $('tele').innerHTML = loc(`<span>Near</span><span>${SB[f.ref].icon} ${bodyName(f.ref)}</span><span>Height</span><span>${distText(alt)}</span>
    ${low ? `<span>Falling / sideways</span><span>${Math.round(-sp.vert)} / ${Math.round(Math.abs(sp.horiz))} m/s</span>` : `<span>Speed</span><span>${Math.round(speedOf(f)).toLocaleString()} m/s</span>`}
    <span>Low point</span><span class="${k.pe > Math.max(SB[f.ref].atmoTop, 0) ? 'good' : 'bad'}">${lo ? lo.text.slice(4) : k.pe < 0 ? 'underground' : distText(k.pe)}</span><span>High point</span><span>${hi ? hi.text.slice(5) : k.bound ? distText(k.ap) : 'escaping'}</span>
    <span>Δv left</span><span>${(craftDv(F.craft) / 1000).toFixed(2)} km/s</span><span>TWR ${SB[f.ref].icon}</span><span>${thr > 0 && f.ref !== 'sun' ? (thr / (m * (SB[f.ref].mu / SB[f.ref].radius ** 2))).toFixed(2) : '-'}</span>
    <span>Throttle</span><span>${F.ctl.throttle > 0 ? Math.round(F.ctl.throttle * 100) + '%' : 'off'}</span><span>Time</span><span>${G.clock(s!.t)}</span>`);
  if (F.logs.length !== F.logN) { F.logN = F.logs.length; $('hudlog').innerHTML = loc(F.logs.slice(-4).map((l) => `<div class="${l.kind ?? ''}">${esc(l.text)}</div>`).join('')); }
  const hasAir = SB[f.ref].rho0 > 0 && alt < SB[f.ref].atmoTop;
  const key = [F.warp, F.ctl.hold, !!F.ctl.node, F.auto, F.craft.stage < F.craft.stages.length - 1, hasAir && F.craft.chutes > 0 && !F.craft.chuteOpen, F.target, f.ref, F.viewRef].join();
  if (F.pilot) {
    const p = F.pilot;
    const pk = [p.i, p.done, p.fail, F.warp].join();
    if (pk !== F.pilotKey) {
      F.pilotKey = pk; F.ctlKey = '';
      $('hudctl').innerHTML = `<button data-act="fz" data-v="1.6" title="Zoom in">＋</button><button data-act="fz" data-v="0.625" title="Zoom out">－</button><button data-act="fview" title="Look from another world">🔭 ${bodyName(F.viewRef ?? f.ref)}</button><button class="on" disabled>⏩ ${F.warp >= 1000 ? fmt(F.warp) : F.warp}×</button>`;
      $('pilot').innerHTML = pilotPanel(F);
    }
    const note = loc(esc(p.done || p.fail ? '' : p.note));
    const el = document.getElementById('apnote');
    if (el && el.dataset.h !== note) { el.dataset.h = note; el.innerHTML = note; }
    return;
  }
  if (key !== F.ctlKey) {
    F.ctlKey = key;
    const wi = WARPS.indexOf(F.warp);
    $('hudctl').innerHTML = `<button data-act="fw" data-v="-1" ${wi <= 0 ? 'disabled' : ''} title="Slower (,)">⏪</button><button class="on" data-act="fw" data-v="0" title="Time warp">${F.warp >= 1000 ? fmt(F.warp) : F.warp}×</button><button data-act="fw" data-v="1" ${wi >= WARPS.length - 1 ? 'disabled' : ''} title="Faster (.)">⏩</button>
      <button data-act="fn" title="Warp to the next thing that happens (N)">⏭ Next</button><button data-act="fz" data-v="1.6" title="Zoom in">＋</button><button data-act="fz" data-v="0.625" title="Zoom out">－</button><button data-act="fview" title="Look from another world">🔭 ${bodyName(F.viewRef ?? f.ref)}</button>
      <button data-act="fp" title="Plan a burn (P)">🧭 Plan</button><button class="take" data-act="fauto" title="Let the autopilot fly a whole trip">🤖 Autopilot</button><button data-act="fl" title="Back to the Space map">🗺️ Map</button>`;
    const h = (id: Hold, icon: string, label: string, tip: string) => `<button class="${F.ctl.hold === id ? 'take' : ''}" data-act="fh" data-v="${id}" title="${tip}">${icon} ${label}</button>`;
    $('pilot').innerHTML = `<div class="prow"><button class="hold" data-hold="-1" title="Turn left (A)">⟲</button>${h('pro', '⬆️', 'Pro', 'Point along the way you are going: speeds you up, raises the far side of the orbit')}${h('retro', '⬇️', 'Retro', 'Point backwards: slows you down, lowers the far side')}${h('out', '↗️', 'Out', 'Point away from the world below')}${h('in', '↙️', 'In', 'Point at the world below')}${h('surf', '🛬', 'Land', 'Point against your motion over the ground: for braking to land')}${F.ctl.node ? h('node', '🎯', 'Burn', 'Point along the planned burn') : ''}<button class="hold" data-hold="1" title="Turn right (D)">⟳</button></div>
      <div class="prow"><button data-act="ft" data-v="0" title="Cut the engines (X)">⏹ Cut</button><button data-act="ft" data-v="-0.1" title="Throttle down (S)">−</button><span id="pthr" class="pthr"></span><button data-act="ft" data-v="0.1" title="Throttle up (W)">+</button><button data-act="ft" data-v="1" title="Full throttle (Z)">⏫ Full</button>
        <button data-act="fs" ${F.craft.stage < F.craft.stages.length - 1 ? '' : 'disabled'} title="Drop this stage (Space)">✂️ Stage</button>${hasAir && F.craft.chutes > 0 && !F.craft.chuteOpen ? '<button data-act="fc">🪂 Chutes</button>' : ''}
        ${f.ref === 'moon' ? `<button data-act="fsite" title="Where on the Moon a landing counts">📍 ${F.moonSite === 'pole' ? 'Shackleton (pole)' : 'Mare'}</button>` : ''}<button data-act="ftg" title="What to aim for">🎯 ${F.target ? bodyName(F.target) : 'No target'}</button></div>
      <div class="fhint"><span id="fhint"></span>${F.ctl.node ? `<span class="fbtns"><button class="btn small ${F.auto ? 'ghost' : ''}" data-act="fa">${F.auto ? '✋ Stop the autopilot' : '🤖 Fly the burn'}</button><button class="btn small ghost" data-act="fp-clear">✖ Clear</button></span>` : ''}</div>`;
  }
  $('pthr').textContent = `${Math.round(F.ctl.throttle * 100)}%`;
  let hint = flyHint(F, f);
  const n = F.ctl.node;
  if (n) {
    const left = nodeLeft(F.ctl)!;
    const rem = Math.hypot(left[0], left[1]);
    const start = burnStart(F);
    hint = `<b>🎯 ${esc(n.label)}</b>: ${fmt(Math.round(rem))} m/s ${F.burning || f.t >= start ? '<b class="good">burning</b>' : `in ${durText(start - f.t)}`} (about ${durText(burnTime(F.craft, rem) / 3600)} long). ${F.auto ? '🤖 The autopilot is flying it.' : 'Hold 🎯 Burn and fire when the time comes, or let the autopilot do it.'}`;
    if (rem > craftDv(F.craft) + 1) hint += `<br><small class="bad">Not enough Δv for this burn: ${(craftDv(F.craft) / 1000).toFixed(2)} km/s left.</small>`;
  } else hint = esc(hint);
  if ($('fhint').dataset.h !== hint) { $('fhint').dataset.h = hint; $('fhint').innerHTML = loc(hint); }
}
/** Warp to whatever happens next: the planned burn, a new sphere of influence, the low or high point, the ground. */
function flyNext(F: Fly, f: FS) {
  const c: number[] = [];
  if (F.ctl.node) c.push(burnStart(F) - 15 / 3600);
  const p = F.pred;
  if (p) {
    for (const e of p.soi) c.push(e.t);
    for (const m of flyMarks(F, f)) if (m.ref === f.ref) c.push(m.t - (m.text.startsWith('💥') ? 0.1 : 60 / 3600));
  }
  const next = c.filter((t) => t > f.t + 30 / 3600).sort((a, b) => a - b)[0];
  if (next === undefined) { toast('Nothing coming up: warp with ⏩.'); return; }
  F.warpTo = next;
  F.warp = WARPS[WARPS.length - 1];
}
function planDialog() {
  const F = fly!, v = flyV()!, f = v.fs!;
  const k = kepOf(f);
  const rows: string[] = [];
  const btn = (act: string, label: string, extra = '', note = '') => rows.push(`<div class="box"><button class="btn small" data-act="${act}" ${extra}>${label}</button>${note ? `<br><small class="dim">${note}</small>` : ''}</div>`);
  if (k.bound && f.ref !== 'sun') {
    for (const t of flyTargets()) {
      if (t === f.ref) continue;
      const T = SB[t], R0 = SB[f.ref];
      const ok = T.parent === f.ref || R0.parent === t || (R0.parent && R0.parent === T.parent);
      if (!ok) continue;
      let note = t === 'earth' && v.crew.length && !G.shielded(v) ? '⚠️ No heat shield: it will aim for a low Earth orbit, not the air.' : '';
      if (T.parent === 'sun' && R0.parent === 'sun') {
        const home = t === 'earth';
        const P = (home ? f.ref : t) as Planet;
        const w = G.planetWindow(P, s!.t, home);
        note += w.open ? ` The window is open: ${Math.ceil(w.hours / 24)} days left.` : ` The window opens in ${Math.ceil(w.hours / 24)} days.`;
        if (!w.open) rows.push(`<div class="box"><button class="btn small ghost" data-act="fp-warpwin" data-k="${P}" data-v="${home ? 1 : 0}">⏩ Warp to the window ${home ? 'home' : `to ${PLANETS[P].name}`}</button>${k.apR > SB[f.ref].soi * 0.06 ? '<br><small class="bad">Only from a low, round orbit.</small>' : ''}</div>`);
      }
      btn('fp-transfer', `${T.icon} Transfer to ${T.name}`, `data-k="${t}"`, note.trim());
    }
    btn('fp-circ', '⭕ Round off the orbit at its high point', 'data-k="ap"');
    btn('fp-circ', '⭕ Round off the orbit at its low point', 'data-k="pe"');
    btn('fp-down', `⬇️ Come down to ${f.ref === 'earth' ? 'the sea' : 'the surface'}`, '', SB[f.ref].rho0 > 0 ? 'Lowers the low point into the air.' : 'Lowers the low point to just above the ground: then brake with 🛬 Land.');
  }
  if (f.ref !== 'sun' && (!k.bound || k.ap > SB[f.ref].lowMax)) btn('fp-capture', `🛑 Brake into a low orbit around ${SB[f.ref].name}`, '', 'Burns retrograde at the low point of this pass.');
  if (F.target && F.target !== f.ref && (!k.bound || f.ref === 'sun' || (F.pred?.soi.length ?? 0) > 0)) btn('fp-correct', `🎯 Fine-tune the aim at ${SB[F.target].name}`, '', 'A small burn now to pass at the right height.');
  if (F.ctl.node) btn('fp-clear', '✖ Clear the planned burn');
  showCard(`<h2>🧭 Plan a burn</h2><p class="dim">The plan is a marker on your path. Fly it yourself (hold 🎯 Burn and fire), or let the autopilot.</p>${rows.join('') || '<p>Nothing to plan from here.</p>'}<div class="actions"><button class="btn ghost" data-act="card-close">Close</button></div>`);
}
function setNode(F: Fly, f: FS, n: Node | string, extra = '') {
  if (typeof n === 'string') { toast(n); sfx('bad'); return; }
  F.ctl.node = n; F.ctl.burned = undefined; F.auto = false; F.burning = false; F.predAt = 0;
  const g = coastTo(f, n.t);
  F.nodePos = { ref: g.ref, x: g.x, y: g.y };
  flyLog(`🧭 Planned: ${n.label}, ${fmt(Math.round(nodeDv(n)))} m/s in ${durText(n.t - f.t)}.${extra}`);
  closeCard();
  sfx('build');
}
function flyAct(act: string, v: string, el: HTMLElement): boolean {
  const F = fly;
  if (!F) return false;
  const ves = flyV();
  if (!ves?.fs) return false;
  const f = ves.fs;
  switch (act) {
    case 'fauto': autoDialog(); return true;
    case 'fap': startPilot(el.dataset.k as BodyId, v === '1'); return true;
    case 'fap-stop': stopPilot(F); return true;
    case 'fh': if (F.pilot) stopPilot(F); if (v === 'node' && !F.ctl.node) return true; F.ctl.hold = v as Hold; F.ctlKey = ''; return true;
    case 'ft': { if (F.pilot) stopPilot(F); const d = Number(v); F.auto = false; F.ctl.throttle = v === '0' || v === '1' ? d : Math.max(0, Math.min(1, Math.round((F.ctl.throttle + d) * 10) / 10)); return true; }
    case 'fs': if (F.craft.stage < F.craft.stages.length - 1) { F.craft.stage++; G.syncCraft(ves, F.craft); sfx('stage'); flyLog('✂️ Staged.', 'stage'); F.ctlKey = ''; F.predAt = 0; } return true;
    case 'fc': F.craft.chuteOpen = true; G.syncCraft(ves, F.craft); flyLog('🪂 Parachutes out.'); return true;
    case 'fw': { const i = WARPS.indexOf(F.warp) + Number(v); F.warp = WARPS[Math.max(0, Math.min(WARPS.length - 1, i))]; F.warpTo = null; return true; }
    case 'fn': flyNext(F, f); return true;
    case 'fz': F.zoom = Math.max(0.05, Math.min(400, F.zoom * Number(v))); return true;
    case 'fview': {
      const opts: BodyId[] = [f.ref];
      if (SB[f.ref].parent) opts.push(SB[f.ref].parent!);
      if (F.target && !opts.includes(F.target)) opts.push(F.target);
      const cur = opts.indexOf(F.viewRef ?? f.ref);
      const nx = opts[(cur + 1) % opts.length];
      F.viewRef = nx === f.ref ? null : nx; F.zoom = 1; F.ctlKey = ''; return true;
    }
    case 'ftg': { const ts = flyTargets().filter((b) => b !== f.ref); const i = F.target ? ts.indexOf(F.target) : -1; F.target = ts[(i + 1) % ts.length] ?? null; F.predAt = 0; return true; }
    case 'fsite': F.moonSite = F.moonSite === 'pole' ? 'mare' : 'pole'; F.ctlKey = ''; return true;
    case 'fa': if (F.ctl.node) { F.auto = !F.auto; if (!F.auto) { F.ctl.throttle = 0; F.burning = false; } } return true;
    case 'fp': if (F.pilot) stopPilot(F); planDialog(); return true;
    case 'fl': endFly(null); return true;
    case 'fp-clear': F.ctl.node = null; F.auto = false; F.burning = false; F.nodePos = null; F.ctl.throttle = 0; if (F.ctl.hold === 'node') F.ctl.hold = 'pro'; closeCard(); return true;
    case 'fp-circ': setNode(F, f, planCircularise(f, el.dataset.k as 'ap' | 'pe')); return true;
    case 'fp-capture': setNode(F, f, planCapture(f)); return true;
    case 'fp-down': {
      const b = SB[f.ref];
      const k = kepOf(f);
      const goal = b.rho0 > 0 ? (f.ref === 'earth' ? 45_000 : 25_000) : Math.min(8000, b.radius * 0.01);
      const tH = k.e > 0.01 ? f.t + timeToAnomaly(f, Math.PI) : f.t + 120 / 3600;
      const g = coastTo(f, tH);
      const r1 = Math.hypot(g.x, g.y), rp = b.radius + goal;
      const vNew = Math.sqrt((b.mu * 2 * rp) / (r1 * (r1 + rp)));
      setNode(F, f, nodeAt(f, tH, vNew - speedOf(g), 0, `Come down to ${b.name}`));
      return true;
    }
    case 'fp-transfer': {
      const t = el.dataset.k as BodyId;
      F.target = t;
      const r = planTransfer(f, t, G.shielded(ves));
      if (typeof r === 'string') { toast(r); sfx('bad'); return true; }
      setNode(F, f, r.node, r.missKm > 5000 ? ` It misses by ${distText(r.missKm * 1000)}: try nearer the window.` : '');
      return true;
    }
    case 'fp-correct': {
      if (!F.target) return true;
      const r = planCorrection(f, F.target, G.shielded(ves));
      if (typeof r === 'string') { toast(r); sfx('bad'); return true; }
      setNode(F, f, r.node);
      return true;
    }
    case 'fp-warpwin': {
      if (!canKepler(f)) { toast('Only from a low, round orbit'); return true; }
      const P = el.dataset.k as Planet, home = v === '1';
      const w = G.planetWindow(P, s!.t, home);
      if (w.open) { toast('The window is already open'); return true; }
      const jump = w.hours + WINDOW_HALF_H;
      keplerCoast(f, jump * 3600);
      G.tick(s!, f.t - s!.t);
      F.predAt = 0;
      closeCard();
      flyLog(`⏩ Warped ${Math.round(jump / 24)} days to the middle of the window.`);
      return true;
    }
  }
  return false;
}

// ---------- space ----------
function enterSpace() {
  view.mode = 'space';
  view.sel = null;
  if (s!.vessels.length && !s!.vessels.some((v) => v.id === view.spaceSel)) view.spaceSel = s!.vessels[0].id;
  showShip(view.spaceSel);
  openSheet('space');
}
/** Zoom the Space map. Out past the Moon it becomes the planets; in on the Earth it becomes the Earth and Moon. */
function zoomSpace(f: number) {
  let z = (view.spaceZoom ?? 1) * f;
  if (!view.solar && z < 0.45) { view.solar = true; z = 3; }
  else if (view.solar && z > 6) { view.solar = false; z = 0.5; }
  view.spaceZoom = view.solar ? Math.max(0.6, z) : Math.min(4, z);
}
/** A ship out among the planets shows on the planets map; one near home on the Earth and Moon. */
function showShip(id: number | null) {
  const ves = s!.vessels.find((x) => x.id === id);
  if (!ves) return;
  const far = !!G.planetAt(ves.loc) || ves.dir === 'tomars' || ves.dir === 'frommars' || (ves.loc === 'free' && !!ves.fs && ves.fs.ref !== 'earth' && ves.fs.ref !== 'moon');
  if (far !== !!view.solar) { view.solar = far; view.spaceZoom = 1; }
}
function leaveSpace() { view.mode = 'site'; if (sheet === 'space') closeSheet(); refreshUi(true); }
function spaceSheet(): [string, string] {
  const out: string[] = [];
  out.push(`<div class="opts" style="margin-bottom:8px"><button class="${view.solar ? '' : 'on'}" data-act="view-solar" data-v="0">🌍 Earth and Moon</button><button class="${view.solar ? 'on' : ''}" data-act="view-solar" data-v="1">☀️ Solar system</button><button data-act="space-zoom" data-v="1.5" title="Zoom in">＋</button><button data-act="space-zoom" data-v="0.667" title="Zoom out">－</button></div>`);
  for (const p of G.reachable(s!)) {
    const P = PLANETS[p];
    const wo = G.planetWindow(p, s!.t), wb = G.planetWindow(p, s!.t, true);
    const d = (h: number) => Math.max(1, Math.ceil(h / 24));
    out.push(`<p class="dim">${P.icon} Window to ${P.name}: ${wo.open ? `<b class="good">open</b>, ${d(wo.hours)} days left` : `opens in ${d(wo.hours)} days`}.${P.canReturn ? ` Window home: ${wb.open ? `<b class="good">open</b>, ${d(wb.hours)} days left` : `in ${d(wb.hours)} days`}.` : ''}</p>`);
    if (s!.flags.sandbox) out.push(`<p>${wo.open ? '' : `<button class="btn small ghost" data-act="skip-window" data-v="0" data-k="${p}">⏩ Jump to the ${P.name} window</button> `}${wb.open || !P.canReturn ? '' : `<button class="btn small ghost" data-act="skip-window" data-v="1" data-k="${p}">⏩ Jump to the window home</button>`}</p>`);
  }
  out.push(`<p class="dim">Ships in orbit stay there until you act. Time warp (top bar) speeds up long trips.</p>`);
  if (!s!.vessels.length) out.push('<p>No ships in space. Launch something with a probe core or capsule to orbit.</p>');
  for (const v of s!.vessels) {
    const dv = G.vesselDv(v);
    const sel = v.id === view.spaceSel;
    const left = Math.max(0, Math.ceil(v.t1 - s!.t));
    const eta = left > 72 ? `${Math.ceil(left / 24)} days` : `${left}h`;
    const where = v.loc === 'free' && v.fs ? `🛸 Free flight near ${SB[v.fs.ref].name}, ${distText(altOf(v.fs))} up` : v.loc !== 'transfer' && v.loc !== 'free' ? G.ORBIT_NAME[v.loc] : `➡️ To ${{ in: 'Earth orbit', out: 'the Moon', tomars: PLANETS[v.dest ?? 'mars'].name, frommars: 'Earth' }[v.dir ?? 'out']}: arriving in ${eta}`;
    const stnHere = !G.moving(v) ? G.stationAt(s!, v.loc) : undefined;
    const live = G.liveParts(v);
    out.push(`<div class="box" style="${sel ? 'border-color:var(--accent)' : ''}" data-act="v-sel" data-v="${v.id}"><b>🚀 ${esc(v.name)}</b><br><span class="dim">${where} · Δv ${(dv / 1000).toFixed(2)} km/s${v.crew.length ? ` · crew: ${v.crew.map((id) => esc(G.survivor(s!, id).name)).join(', ')}` : ''}</span><br><small class="dim">${live.map((x) => PARTS[x.p].icon).join(' ')}${Object.keys(v.cargo).length ? ` · cargo ${costText(v.cargo)}` : ''}</small>`);
    if (sel) {
      const acts: string[] = [];
      if (v.loc !== 'transfer') {
        const fw = G.flyWhy(v);
        acts.push(`<button class="btn small" data-act="fly-auto" data-v="${v.id}" ${fw ? 'disabled' : ''}>🤖 Autopilot: pick a place</button><button class="btn small ghost" data-act="fly" data-v="${v.id}" ${fw ? 'disabled' : ''}>🕹️ ${v.loc === 'free' ? 'Fly it' : 'Fly it yourself'}</button>${fw ? `<br><small class="dim">${esc(fw)}</small>` : ''}`);
      }
      if (v.loc === 'leo') {
        const tw = G.transferWhy(s!, v);
        acts.push(`<button class="btn small" data-act="v-transfer" data-v="${v.id}" ${tw.why ? 'disabled' : ''}>🌕 Go to the Moon (${(DV.tli / 1000).toFixed(2)} km/s)</button>${tw.why ? `<br><small class="bad">${esc(tw.why)}</small>` : tw.warn ? `<br><small class="warn">${esc(tw.warn)}</small>` : ''}`);
        for (const p of G.reachable(s!)) {
          const P = PLANETS[p];
          const mw = G.toPlanetWhy(s!, v, p);
          acts.push(`<button class="btn small" data-act="v-planet" data-v="${v.id}" data-k="${p}" ${mw.why ? 'disabled' : ''}>${P.icon} Go to ${P.name} (${(P.depart / 1000).toFixed(2)} km/s, then ${(G.captureDv(v, p) / 1000).toFixed(2)} km/s to stop · ${Math.round(P.transferH / 24)} days)</button>${mw.why ? `<br><small class="bad">${esc(mw.why)}</small>` : mw.warn ? `<br><small class="warn">${esc(mw.warn)}</small>` : ''}`);
        }
      }
      if (v.loc === 'transfer' && s!.flags.sandbox) acts.push(`<button class="btn small ghost" data-act="v-skip" data-v="${v.id}">⏩ Arrive now (sandbox)</button>`);
      const here = G.planetAt(v.loc);
      if (here) {
        const P = PLANETS[here];
        if (P.land) acts.push(`<button class="btn small" data-act="v-land" data-v="${v.id}">🦵 Land on ${P.name}…</button>`);
        if (P.canReturn) {
          const why = G.fromPlanetWhy(s!, v);
          acts.push(`<button class="btn small ghost" data-act="v-frommars" data-v="${v.id}" ${why ? 'disabled' : ''}>🌍 Head home to Earth (${((P.tei + G.earthCaptureDv(v, here)) / 1000).toFixed(2)} km/s)</button>${why ? `<br><small class="bad">${esc(why)}</small>` : ''}`);
        } else acts.push(`<small class="dim">${P.icon} ${G.vesselHas(v, 'science') ? `Studying ${P.name}: ${fmt(G.JUPITER_RP * 24)} research a day.` : `No Science Package aboard, so it has nothing more to send home from ${P.name}.`}</small>`);
      }
      if (v.loc === 'llo') {
        acts.push(`<button class="btn small" data-act="v-land" data-v="${v.id}">🦵 Land…</button>`);
        const why = G.toEarthWhy(s!, v);
        acts.push(`<button class="btn small ghost" data-act="v-toearth" data-v="${v.id}" ${why ? 'disabled' : ''}>🌍 Fly to Earth orbit (${(G.earthOrbitDv(v) / 1000).toFixed(2)} km/s)</button>${why ? `<br><small class="bad">${esc(why)}</small>` : ''}`);
      }
      if (G.liveParts(v).some((x) => ['station', 'stationmod'].includes(PARTS[x.p].kind))) {
        const why = G.deployWhy(s!, v);
        acts.push(`<button class="btn small" data-act="v-deploy" data-v="${v.id}" ${why ? 'disabled' : ''}>🛰️ ${stnHere ? `Attach modules to ${esc(stnHere.name)}` : 'Deploy the station'}</button>${why ? `<br><small class="bad">${esc(why)}</small>` : ''}`);
      }
      if (stnHere) {
        const rw = G.refuelWhy(s!, v);
        const sp = G.tankSpace(v);
        acts.push(`<div class="dim" style="margin-top:4px">Docked at <b>${esc(stnHere.name)}</b></div>`);
        acts.push(`<button class="btn small" data-act="v-refuel" data-v="${v.id}" ${rw ? 'disabled' : ''}>⛽ Refuel (room for ${LFUELS.reduce((a, f) => a + sp[f], 0).toFixed(1)} t)</button>${rw ? `<small class="dim">${esc(rw)}</small>` : ''}`);
        const keep = v.loc === 'llo' && G.vesselHas(v, 'legs') ? DV.landing + 150 : 0;
        const spare = G.offloadable(s!, v, keep);
        const ow = G.offloadWhy(s!, v, keep);
        if (spare >= 0.05 || !keep) acts.push(`<button class="btn small ghost" data-act="v-offload" data-v="${v.id}" data-k="${keep}" ${ow ? 'disabled' : ''}>⛽ Offload ${spare.toFixed(1)} t of fuel${keep ? ', keeping enough to land' : ''}</button>${ow ? `<small class="dim">${esc(ow)}</small>` : ''}`);
        if (keep) { const all = G.offloadable(s!, v, 0); acts.push(`<button class="btn small ghost" data-act="v-offload" data-v="${v.id}" data-k="0" ${G.offloadWhy(s!, v, 0) ? 'disabled' : ''}>⛽ Offload all ${all.toFixed(1)} t</button>`); }
        if (v.cargo.food) acts.push(`<button class="btn small ghost" data-act="v-food" data-v="${v.id}">🥕 Unload ${fmt(v.cargo.food)} food</button>`);
        for (const id of v.crew) acts.push(`<button class="btn small ghost" data-act="v-crew" data-v="${v.id}" data-p="${id}" data-to="1">👤 ${esc(G.survivor(s!, id).name)}: move aboard the station</button>`);
        for (const id of stnHere.crew) acts.push(`<button class="btn small ghost" data-act="v-crew" data-v="${v.id}" data-p="${id}" data-to="0">👤 ${esc(G.survivor(s!, id).name)}: board this ship</button>`);
      }
      if (G.vesselHas(v, 'capsule') && !G.moving(v)) {
        const why = G.returnWhy(s!, v);
        acts.push(`<button class="btn small ghost" data-act="v-return" data-v="${v.id}" ${why ? 'disabled' : ''}>🪂 Return to Earth</button>${why ? `<br><small class="bad">${esc(why)}</small>` : ''}`);
      }
      if (!v.crew.length && !G.moving(v)) acts.push(`<button class="btn small ghost" data-act="v-deorbit" data-v="${v.id}">🔥 ${{ leo: 'Deorbit', llo: 'Crash it into the Moon', lmo: 'Crash it on Mars', lco: 'Crash it on Ceres', ljo: 'Dive into Jupiter' }[v.loc as 'leo']}</button>`);
      out.push(`<div style="margin-top:8px;display:flex;flex-direction:column;gap:6px;align-items:flex-start">${acts.join('')}</div>`);
    }
    out.push('</div>');
  }
  if (s!.stations.length) {
    out.push('<h3>Stations</h3>');
    for (const stn of s!.stations) {
      const depot = G.stationDepot(stn);
      const fuel = G.stationFuel(stn);
      const mods = (Object.entries(stn.mods) as [PartId, number][]).map(([p, n]) => `${PARTS[p].icon}${n > 1 ? '×' + n : ''}`).join(' ');
      out.push(`<div class="box"><b>🛰️ ${esc(stn.name)}</b> <span class="dim">${G.ORBIT_NAME[stn.loc]}</span><br>
        <small class="dim">${mods} · crew ${stn.crew.length}/${G.stationRoom(stn)}${stn.crew.length ? `: ${stn.crew.map((id) => esc(G.survivor(s!, id).name)).join(', ')}` : ''} · 🥕 ${fmt(stn.food)}</small>
        <div class="dim" style="margin-top:4px">⛽ Depot ${fuel.toFixed(1)} / ${depot} t${fuel > 0.05 ? ` <small>(${LFUELS.filter((f) => (stn.fuel[f] ?? 0) > 0.05).map((f) => `${stn.fuel[f].toFixed(1)} ${FUEL_NAME[f]}`).join(', ')})</small>` : ''}</div>
        <div class="bar"><i style="width:${depot ? Math.min(100, (fuel / depot) * 100) : 0}%"></i></div>
        ${stn.crew.length ? `<small class="dim">The crew do research in orbit${stn.food <= 0 ? ', <span class="bad">but they are out of food</span>' : ''}.</small>` : '<small class="dim">Ships in the same orbit can dock: select one above to refuel, offload or move crew.</small>'}</div>`);
    }
  }
  if (s!.sats.length) out.push(`<h3>Satellites</h3>${s!.sats.map((x) => `<div class="dim">${x.kind === 'weather' ? '🌦️' : x.kind === 'comms' ? '📶' : '🔭'} ${x.name}</div>`).join('')}`);
  const cols = s!.sites.filter((x) => x.body !== 'earth');
  if (cols.length) out.push(`<h3>Colonies</h3>${cols.map((c) => `<button class="btn small ghost" data-act="site" data-v="${c.id}">${SITES[c.type].icon} ${esc(c.name)} (${G.people(s!, c.id).length})</button>`).join(' ')}`);
  return ['🌍 Space', out.join('')];
}
function landDialog(vId: number) {
  const v = s!.vessels.find((x) => x.id === vId);
  if (!v) return;
  modalOpen = true;
  const rows = G.landSites(v).map((t) => {
    const d = SITES[t];
    const { errors, hard } = G.landCheck(s!, v, t);
    const colony = s!.sites.find((x) => x.type === t);
    return `<div class="box"><b>${d.icon} ${d.name}</b>${colony ? ' <span class="good">(colony)</span>' : ''}<br><span class="dim">${esc(d.about)} ${esc(d.perks)}</span><br><span class="dim">${t === 'mars' ? 'Heat shield, parachute and legs, then ' : ''}${(G.LAND_DV[t] / 1000).toFixed(2)} km/s and ${{ mars: 'Mars', ceres: 'Ceres' }[t as 'mars'] ?? 'lunar'} TWR ${G.LAND_TWR[t]}. Has ${(G.vesselDv(v) / 1000).toFixed(2)} km/s, TWR ${G.landingTwr(v, G.BODY_G[d.body]).toFixed(2)}.</span>
      ${errors.length ? `<ul class="errs">${errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>` : '<p class="good">Ready to land.</p>'}${hard.length ? `<p class="bad">${esc(hard[0])}</p>` : ''}
      <button class="btn small ${errors.length ? 'bad' : ''}" data-act="v-land-go" data-v="${v.id}" data-t="${t}" ${hard.length ? 'disabled' : ''}>${errors.length ? 'Try anyway' : 'Land here'}</button></div>`;
  });
  showCard(`<h2><span class="big">🦵</span> Land ${esc(v.name)}</h2>${rows.join('')}<div class="actions"><button class="btn ghost" data-act="card-close">Cancel</button></div>`);
}
function doLand(vId: number, t: G.LandType) {
  const v = s!.vessels.find((x) => x.id === vId);
  if (!v) return;
  const st = G.vesselStages(v);
  const top = st.length - 1;
  const ps = G.partStages(v.parts);
  // The landing is flown by whatever is left: draw the live parts.
  const parts = v.parts.filter((_, i) => ps[i] >= Math.min(v.stage, top));
  const r = G.land(s!, vId, t);
  closeCard();
  if (typeof r === 'string') { toast(r); return; }
  s!.reports = s!.reports.filter((x) => x !== r);
  closeSheet();
  landing = { parts, type: t, t0: performance.now(), ok: r.good, rep: r };
  modalOpen = true;
  document.querySelector('.top')!.setAttribute('hidden', '');
  $('dock').hidden = true;
  $('resbar').hidden = true;
  $('goal').hidden = true;
  engine(0.5);
}
function landingFrame() {
  const L = landing!;
  const f = Math.min(1, (performance.now() - L.t0) / 5000);
  R.drawLanding(L.parts, L.type, f, L.ok, view.now, L.up);
  if (f > 0.8) engine(0);
  if (!L.ok && f > 0.82 && f < 0.84) sfx('boom');
  if (f >= 1) {
    landing = null;
    document.querySelector('.top')!.removeAttribute('hidden');
    $('dock').hidden = false;
    $('resbar').hidden = false;
    modalOpen = false;
    const col = s!.sites.find((x) => x.type === L.type && x.body !== 'earth');
    if (L.up) { if (L.ok) enterSpace(); else view.mode = 'site'; }
    else if (L.ok && col) { s!.cur = col.id; view.mode = 'site'; centreOnCamp(); }
    else view.mode = 'space';
    showReport(L.rep);
    refreshUi(true);
  }
}

// ---------- cards and reports ----------
function showCard(html: string, cls = '') {
  $('card').className = `card ${cls}`;
  $('card').innerHTML = loc(html);
  $('overlay').hidden = false;
  modalOpen = true;
}
function closeCard() {
  $('overlay').hidden = true;
  modalOpen = !$('designer').hidden || !!flight || !!landing || !!fly;
  ld = null;
}
let lastReport: G.Report | null = null;
function showReport(r: G.Report) {
  sfx(r.good ? 'good' : 'bad');
  const log = r.log?.length ? `<details><summary class="dim">Flight log</summary><div class="flightlog">${r.log.map((l) => `<div class="${l.kind ?? ''}">T+${Math.floor(l.t)}s ${esc(l.text)}</div>`).join('')}</div></details>` : '';
  const canFly = r.fly !== undefined && s?.vessels.some((x) => x.id === r.fly);
  const again = r.relaunch !== undefined && s?.rockets.some((x) => x.id === r.relaunch && x.done);
  lastReport = r;
  const tips = r.tips?.length ? `<div class="tips"><b>💡 How to fix it</b><ul>${r.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>` : '';
  const btns = canFly ? `<button class="btn" data-act="fly-auto" data-v="${r.fly}">🤖 Autopilot</button><button class="btn ghost" data-act="fly" data-v="${r.fly}">🕹️ Fly it</button><button class="btn ghost" data-act="card-close">Later</button>`
    : `${r.fix ? '<button class="btn" data-act="try-fix">🔧 Open the suggested design</button>' : ''}${again ? `<button class="btn ${r.fix ? 'ghost' : ''}" data-act="relaunch" data-v="${r.relaunch}">🔁 Launch again</button>` : ''}<button class="btn ghost" data-act="card-close">OK</button>`;
  showCard(`<h2><span class="big">${r.icon}</span>${esc(r.title)}</h2><ul>${r.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>${tips}${log}<div class="actions">${btns}</div>`, r.good ? 'good' : 'bad');
}

// ---------- clicks ----------
document.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
  if (!el || !s && !['card-close'].includes(el.dataset.act!)) return;
  const act = el.dataset.act!;
  const v = el.dataset.v ?? '';
  if (act.startsWith('d-')) { designerAct(act, el); return; }
  if (fly && flyAct(act, v, el)) return;
  if (act === 'fly') { closeCard(); startFly(Number(v)); return; }
  if (act === 'fly-auto') { closeCard(); startFly(Number(v)); if (fly) autoDialog(); return; }
  if (el.tagName === 'INPUT' && act !== 'exp-team' && act !== 'exp-gear' && act !== 'l-crew') return;
  let err = '';
  switch (act) {
    case 'sheet':
      if (sheet === v) closeSheet(); else { if (view.mode === 'space' && v !== 'space') leaveSpace(); openSheet(v as SheetKind); }
      break;
    case 'close': closeSheet(); if (view.mode === 'space') leaveSpace(); break;
    case 'space': if (view.mode === 'space') leaveSpace(); else enterSpace(); break;
    case 'site': s!.cur = Number(v); view.mode = 'site'; view.sel = null; if (sheet === 'space' || sheet === 'bld') closeSheet(); centreOnCamp(); refreshUi(true); break;
    case 'speed': speedIdx = Number(v); refreshUi(false); break;
    case 'build-pick': {
      const k = v as BKind;
      err = G.buildWhy(s!, G.curSite(s!), k);
      if (!err) { buildKind = k; closeSheet(); showBuildBar(); }
      break;
    }
    case 'build-cancel': cancelBuild(); break;
    case 'assign': err = G.assign(s!, Number(v), Number(el.dataset.d) as 1 | -1); sfx('click'); break;
    case 'free': { const p = G.survivor(s!, Number(v)); p.job = { t: 'idle' }; break; }
    case 'demolish': G.demolish(s!, Number(v)); closeSheet(); break;
    case 'upgrade': err = G.upgrade(s!, s!.cur, Number(v)); break;
    case 'recruit': err = G.recruit(s!, s!.cur); if (!err) toast('📡 Calling out on the radio…'); break;
    case 'research': err = G.startResearch(s!, v as TechId); if (!err) sfx('click'); break;
    case 'exp-zone': expDraft.zone = v; break;
    case 'exp-team': { const id = Number(v); if (expDraft.team.has(id)) expDraft.team.delete(id); else if (expDraft.team.size < 4) expDraft.team.add(id); break; }
    case 'exp-gear': { const g = v as Gear; if (expDraft.gear.has(g)) expDraft.gear.delete(g); else expDraft.gear.add(g); break; }
    case 'craft': err = G.craftGear(s!, s!.cur, v as Gear); if (!err) sfx('build'); break;
    case 'exp-send':
      err = G.sendExpedition(s!, s!.cur, expDraft.zone, [...expDraft.team], [...expDraft.gear]);
      if (!err) { toast(`🧭 The team heads for the ${ZONES[expDraft.zone].name}.`); expDraft.team.clear(); expDraft.gear.clear(); sfx('place'); }
      break;
    case 'found': {
      const st = G.curSite(s!);
      const avail = G.people(s!, st.id).filter((p) => G.healthy(s!, p) && (p.job.t === 'idle' || p.job.t === 'work'));
      err = G.foundSite(s!, st.id, v as SiteType, avail.slice(0, 2).map((p) => p.id));
      break;
    }
    case 'supplies': suppliesDialog(Number(v)); break;
    case 'designer': openDesigner(); break;
    case 'launch': openLaunch(Number(v)); break;
    case 'relaunch': closeCard(); if (s!.rockets.some((x) => x.id === Number(v))) openLaunch(Number(v)); break;
    case 'try-fix': if (lastReport?.fix) { const fx = lastReport.fix; closeCard(); openDesigner(fx.parts, `${fx.name} Mk II`); toast(`Suggested: ${fx.changes.join(', ')}`); } break;
    case 'scrap': if (confirm('Scrap this rocket? You get some materials back.')) G.scrapRocket(s!, Number(v)); break;
    case 'l-target': ld!.target = v as 'sub' | 'orbit'; renderLaunch(); return;
    case 'l-alt': ld!.altKm = Number(v); renderLaunch(); return;
    case 'l-turn': ld!.turn = v as G.Turn; renderLaunch(); return;
    case 'l-crew': { const id = Number(v); if (ld!.crew.has(id)) ld!.crew.delete(id); else ld!.crew.add(id); renderLaunch(); return; }
    case 'l-cancel': closeCard(); return;
    case 'l-go': doLaunch(); return;
    case 'f-speed': flight!.speed = Number(v); return;
    case 'f-zoom': if (flight) flight.zoom = Math.max(1e-6, Math.min(6, flight.zoom * Number(v))); return;
    case 'f-map': if (flight) { flight.map = !flight.map; flight.zoom = 1; } return;
    case 'f-alt': {
      const a = flight?.a;
      if (!a || !a.cfg.guided || a.cfg.targetAlt <= 0) return;
      a.cfg.targetAlt = Math.max(100_000, Math.min(2_000_000, a.cfg.targetAlt + Number(v) * 1000));
      // Already coasting to a lower top: climb again.
      const o = orbitOf(a.x, a.y, a.vx, a.vy, EARTH);
      if (a.mode === 'coast' && o.ap < a.cfg.targetAlt * 0.97) a.mode = 'ascent';
      toast(loc(`🎯 Aiming for a ${Math.round(a.cfg.targetAlt / 1000)} km orbit.`));
      return;
    }
    case 'f-manual': if (flight) takeControl(flight.a); return;
    case 'f-auto': if (flight) giveControl(flight.a); return;
    case 'f-stage': if (flight && stageNow(flight.a)) sfx('stage'); return;
    case 'f-thr': if (flight?.a.manual) { const d = Number(v); flight.a.manual.throttle = v === '0' || v === '1' ? d : Math.max(0, Math.min(1, flight.a.manual.throttle + d)); } return;
    case 'f-abort': {
      if (!flight) return;
      const fm = s!.flight;
      if (fm?.crew.length && !fm.escape && !confirm('There is no escape tower: the crew will not survive an abort. Abort anyway?')) return;
      if (!fm?.crew.length && !confirm('Destroy the rocket and end the flight?')) return;
      abortAscent(flight.a); flight.endAt = performance.now() + 1200; engine(0); sfx('boom'); return;
    }
    case 'f-skip': if (flight) { runToEnd(flight.a); flight.endAt = performance.now() + 300; engine(0); } return;
    case 'v-sel': view.spaceSel = Number(v); showShip(view.spaceSel); break;
    case 'v-transfer': err = G.transfer(s!, Number(v)); if (!err) sfx('good'); break;
    case 'v-return': err = G.returnHome(s!, Number(v)); break;
    case 'v-deorbit': if (confirm('Deorbit this ship? It will burn up.')) G.deorbit(s!, Number(v)); break;
    case 'v-land': landDialog(Number(v)); return;
    case 'v-toearth': err = G.toEarthOrbit(s!, Number(v)); if (!err) sfx('good'); break;
    case 'v-deploy': err = G.deployStation(s!, Number(v)); if (!err) sfx('good'); break;
    case 'v-refuel': err = G.refuel(s!, Number(v)); if (!err) sfx('build'); break;
    case 'v-offload': err = G.offloadFuel(s!, Number(v), Number(el.dataset.k)); if (!err) sfx('build'); break;
    case 'v-food': err = G.unloadFood(s!, Number(v)); break;
    case 'v-crew': err = G.moveCrew(s!, Number(v), Number(el.dataset.p), el.dataset.to === '1'); break;
    case 'v-land-go': doLand(Number(v), el.dataset.t as G.LandType); return;
    case 'v-planet': err = G.toPlanet(s!, Number(v), el.dataset.k as Planet); if (!err) sfx('good'); break;
    case 'v-frommars': err = G.fromPlanet(s!, Number(v)); if (!err) sfx('good'); break;
    case 'v-skip': err = G.skipTransit(s!, Number(v)); break;
    case 'skip-window': err = G.skipToWindow(s!, v === '1', (el.dataset.k ?? 'mars') as Planet); break;
    case 'view-solar': view.solar = v === '1'; view.spaceZoom = 1; break;
    case 'space-zoom': zoomSpace(Number(v)); return;
    case 'sandbox-new': if (confirm('Start a fresh sandbox? This one will be replaced.')) { closeSheet(); startSandbox(true); } return;
    case 'card-close': closeCard(); return;
    case 'save': G.save(s!); toast('💾 Saved.'); break;
    case 'hard': s!.flags.hard = !s!.flags.hard; toast(s!.flags.hard ? '🎚️ Realistic: engines can fail and storms bite.' : '🎚️ Relaxed: the game forgives more.'); break;
    case 'mute': setMuted(!isMuted()); break;
    case 'units': setUnits(getUnits() === 'us' ? 'metric' : 'us'); htmlCache.clear(); toast(getUnits() === 'us' ? '📏 US units: miles, feet, mph and tons.' : '📏 Metric units: km, m/s and tonnes.'); break;
    case 'how': closeSheet(); showCard(`<h2>❓ How to play</h2>${$('how').innerHTML}<div class="actions"><button class="btn" data-act="card-close">OK</button></div>`); return;
    case 'quit': G.save(s!); s = null; closeSheet(); showMenu(); return;
  }
  if (err) { toast(err); sfx('bad'); }
  if (sheet) { htmlCache.delete('sheet-body'); renderSheet(); }
  refreshUi(false);
});
$('goal').addEventListener('click', () => { goalMin = !goalMin; refreshUi(false); });

function showBuildBar() {
  const d = BUILDINGS[buildKind!];
  const bar = $('buildbar');
  bar.hidden = false;
  bar.innerHTML = `<span>${d.icon} Tap the ground to place the <b>${d.name}</b> (${costText(d.cost) || 'free'})</span><button class="btn small ghost" data-act="build-cancel">Cancel</button>`;
}
function cancelBuild() { buildKind = null; view.ghost = null; $('buildbar').hidden = true; }

// ---------- canvas input ----------
let drag: { x: number; y: number; cam: number; moved: boolean; id: number } | null = null;
// Two fingers on the Space map: pinch to zoom.
const touches = new Map<number, { x: number; y: number }>();
let pinchD = 0;
canvas.addEventListener('pointerdown', (e) => { touches.set(e.pointerId, { x: e.clientX, y: e.clientY }); pinchD = 0; });
canvas.addEventListener('pointermove', (e) => {
  if (!touches.has(e.pointerId)) return;
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (touches.size !== 2 || view.mode !== 'space' || fly) return;
  const [a, b] = [...touches.values()];
  const d = Math.hypot(a.x - b.x, a.y - b.y);
  if (pinchD > 0 && d > 0) zoomSpace(d / pinchD);
  pinchD = d;
  if (drag) drag.moved = true;
});
const untouch = (e: PointerEvent) => { touches.delete(e.pointerId); pinchD = 0; };
canvas.addEventListener('pointerup', untouch);
canvas.addEventListener('pointercancel', untouch);
canvas.addEventListener('pointerdown', (e) => {
  unlock();
  drag = { x: e.clientX, y: e.clientY, cam: view.camX, moved: false, id: e.pointerId };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!s || flight || landing) return;
  if (drag && drag.id === e.pointerId) {
    const dx = e.clientX - drag.x;
    if (Math.abs(dx) > 6 || Math.abs(e.clientY - drag.y) > 6) drag.moved = true;
    if (drag.moved && view.mode === 'site') { view.camX = drag.cam - dx; clampCam(); }
  }
  if (buildKind && view.mode === 'site') updateGhost(e.clientX, e.clientY);
});
canvas.addEventListener('pointerup', (e) => {
  if (!s || !drag || flight || landing) { drag = null; return; }
  const tap = !drag.moved;
  drag = null;
  if (!tap) return;
  if (view.mode === 'space') {
    const h = hits.find((x) => x.kind === 'vessel' && Math.hypot(x.x - e.clientX, x.y - e.clientY) < x.r);
    if (h) { view.spaceSel = h.id; openSheet('space'); }
    else if (hits.some((x) => x.kind === 'station' && Math.hypot(x.x - e.clientX, x.y - e.clientY) < x.r)) openSheet('space');
    return;
  }
  const st = G.curSite(s);
  if (buildKind) {
    updateGhost(e.clientX, e.clientY);
    if (view.ghost?.ok) {
      const err = G.placeBuilding(s, st.id, buildKind, view.ghost.x);
      if (err) { toast(err); sfx('bad'); }
      else {
        sfx('place');
        const k = buildKind;
        if (G.buildWhy(s, st, k)) cancelBuild();
        if (!G.idlePeople(s, st.id).length) toast('Nobody is free, so it will build slowly. Take someone off a job to speed it up.');
      }
    } else toast('No room there.');
    return;
  }
  const hit = R.hitSite(st, view, e.clientX, e.clientY);
  if (hit.bld !== null) { view.sel = hit.bld; openSheet('bld'); sfx('click'); }
  else if (sheet === 'bld') closeSheet();
});
function updateGhost(px: number, py: number) {
  const st = G.curSite(s!);
  const hit = R.hitSite(st, view, px, py);
  const size = BUILDINGS[buildKind!].size;
  const x = hit.slot - Math.floor((size - 1) / 2);
  view.ghost = { kind: buildKind!, x, ok: G.placeOk(st, buildKind!, x) };
}
canvas.addEventListener('wheel', (e) => {
  if (flight) { flight.zoom = Math.max(1e-6, Math.min(6, flight.zoom * Math.exp(-e.deltaY * 0.0015))); e.preventDefault(); return; }
  if (view.mode === 'space' && !fly) { zoomSpace(Math.exp(-e.deltaY * 0.0015)); e.preventDefault(); return; }
  if (view.mode !== 'site') return;
  if (fly) { fly.zoom = Math.max(0.05, Math.min(400, fly.zoom * Math.exp(-e.deltaY * 0.0015))); e.preventDefault(); return; }
  view.camX += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY);
  clampCam();
  e.preventDefault();
}, { passive: false });
window.addEventListener('keydown', (e) => {
  if (!s || (e.target as HTMLElement).tagName === 'INPUT') return;
  if (e.key === 'Escape') {
    if (buildKind) cancelBuild();
    else if (!$('overlay').hidden && !flight) closeCard();
    else if (!$('designer').hidden) closeDesigner();
    else if (sheet) closeSheet();
    else if (view.mode === 'space') leaveSpace();
  }
  if (fly) {
    const F = fly, k = e.key.toLowerCase();
    if (!$('overlay').hidden) return;
    const act = (a: string, v = '') => { flyAct(a, v, document.body); };
    if (k === 'arrowleft' || k === 'a') steer = -1;
    if (k === 'arrowright' || k === 'd') steer = 1;
    if (k === 'arrowup' || k === 'w') act('ft', '0.1');
    if (k === 'arrowdown' || k === 's') act('ft', '-0.1');
    if (k === 'x') act('ft', '0');
    if (k === 'z') act('ft', '1');
    if (k === ' ') { act('fs'); e.preventDefault(); }
    if (k === ',') act('fw', '-1');
    if (k === '.') act('fw', '1');
    if (k === 'n') act('fn');
    if (k === 'p') act('fp');
    if (k === '=' || k === '+') act('fz', '1.6');
    if (k === '-') act('fz', '0.625');
    if (k.startsWith('arrow')) e.preventDefault();
    void F;
    return;
  }
  if (flight && flight.a.mode !== 'done') {
    const a = flight.a, k = e.key.toLowerCase();
    if (k === 'm') { if (a.manual) giveControl(a); else takeControl(a); }
    if (k === ' ') { if (stageNow(a)) sfx('stage'); e.preventDefault(); }
    if (k === 'tab') { flight.map = !flight.map; flight.zoom = 1; e.preventDefault(); }
    if (k === '=' || k === '+') flight.zoom = Math.min(6, flight.zoom * 1.6);
    if (k === '-') flight.zoom = Math.max(1e-6, flight.zoom * 0.625);
    if (a.manual) {
      if (k === 'arrowleft' || k === 'a') steer = -1;
      if (k === 'arrowright' || k === 'd') steer = 1;
      if (k === 'arrowup' || k === 'w') a.manual.throttle = Math.min(1, a.manual.throttle + 0.1);
      if (k === 'arrowdown' || k === 's') a.manual.throttle = Math.max(0, a.manual.throttle - 0.1);
      if (k === 'x') a.manual.throttle = 0;
      if (k === 'z') a.manual.throttle = 1;
      if (k.startsWith('arrow')) e.preventDefault();
    }
    return;
  }
  if (flight || modalOpen) return;
  if (e.key === ' ') { speedIdx = speedIdx === 0 ? 1 : 0; e.preventDefault(); refreshUi(false); }
  if (e.key >= '1' && e.key <= '5') { speedIdx = Number(e.key); refreshUi(false); }
  if (e.key === 'b') openSheet('build');
  if (e.key === 'r') openSheet('research');
  if (e.key === 'ArrowLeft') { view.camX -= 80; clampCam(); }
  if (e.key === 'ArrowRight') { view.camX += 80; clampCam(); }
});

window.addEventListener('keyup', (e) => { if (['arrowleft', 'arrowright', 'a', 'd'].includes(e.key.toLowerCase())) steer = 0; });
// Hold-to-steer buttons in the flight HUD.
$('hud').addEventListener('pointerdown', (e) => {
  const b = (e.target as HTMLElement).closest('[data-hold]') as HTMLElement | null;
  if (!b) return;
  steer = Number(b.dataset.hold);
  b.setPointerCapture(e.pointerId);
  e.preventDefault();
});
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) $('hud').addEventListener(ev, () => { steer = 0; });

showMenu();
layout();
// Development only: a handle for testing from the console. Not in production builds.
if (import.meta.env.DEV) (window as unknown as { __ascent: unknown }).__ascent = { get s() { return s; }, G };
