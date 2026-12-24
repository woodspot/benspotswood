// Nova Frontier: menus, controls (mouse, keys and touch) and the game loop.
import { BKind, BUILDINGS, BUILD_LIST, Cost, DT, HERO_XP, LOST, PLAYER, RES_ICON, ROMAN, TECHS, TILE, TechId, UNITS, UPGRADES, UnitKind, WILD, costText, stationName, techCost } from './data';
import { DIFFS, Diff } from './ai';
import { CAPS, MapSize, SIZES, STYLES, SkirmishOpts, advance, newSkirmish } from './game';
import { MapStyle } from './map';
import { MISSIONS, Mission, missionOf, newMission, objText } from './missions';
import { Quality, Renderer, View, icon, lean, prepIcons, toScreen as project, toWorld as unproject } from './render';
import { Showcase } from './showcase';
import {
  Bld, Ent, RALLY_CD, State, Unit, bMaxHp, buildWhy, cmdAbility, cmdBuild, cmdCancel, cmdCancelBuild, cmdHold, cmdMove, cmdRally,
  cmdResearch, cmdReturn, cmdSmart, cmdStop, cmdTrain, entAt, maxHp, placeOk, rad, supply, teamAlive, techWhy, trainWhy,
  unitArmor, unitAtk, unitRange, visibleTo0, cmdPatrol, cmdExplore, cmdUpgrade, supplyOf, upgradeWhy, nextTechLevel, techLevel, armed, towerAtk, towerRange,
} from './sim';
import { isMuted, setMuted, sfx, unlock } from './sound';
import * as sim from './sim';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('view');
const mini = $<HTMLCanvasElement>('mini');
const R = new Renderer(canvas, $<HTMLCanvasElement>('hud'), mini);

// ---------- graphics quality ----------
const GFX_KEY = 'novafrontier.gfx';
const GFX_NAMES: Record<Quality, string> = { low: 'Low', medium: 'Medium', high: 'High' };
function setGfx(q: Quality, save: boolean) {
  R.stage.setQuality(q);
  if (save) { localStorage.setItem(GFX_KEY, q); R.stage.auto = false; }
  $('p-gfx').textContent = `✨ Graphics: ${GFX_NAMES[q]}`;
}
{
  const q = localStorage.getItem(GFX_KEY) as Quality | null;
  // Until the player picks a setting, a device that can't keep up is turned down by itself.
  R.stage.auto = !q;
  setGfx(q && q in GFX_NAMES ? q : window.innerWidth < 760 ? 'medium' : 'high', false);
}
R.stage.onQuality = (q) => {
  setGfx(q, false);
  if (s) say(`Graphics set to ${GFX_NAMES[q]} to keep things smooth (change it in the pause menu)`, '', 4);
};
$('p-gfx').addEventListener('click', () => setGfx(R.quality === 'high' ? 'medium' : R.quality === 'medium' ? 'low' : 'high', true));

// ---------- saved progress ----------
interface Camp { won: string[]; heroXp: number }
function loadCamp(): Camp {
  try {
    const c = JSON.parse(localStorage.getItem('novafrontier.campaign') ?? '');
    if (c && Array.isArray(c.won)) return { won: c.won, heroXp: Number(c.heroXp) || 0 };
  } catch { /* first visit */ }
  return { won: [], heroXp: 0 };
}
const saveCamp = (c: Camp) => localStorage.setItem('novafrontier.campaign', JSON.stringify(c));
let camp = loadCamp();

const SK_DEFAULT: SkirmishOpts = { style: 'meadow', size: 'medium', foes: 1, diff: 'normal', seed: 1, wild: true, cap: 80 };
function loadSk(): SkirmishOpts {
  try { return { ...SK_DEFAULT, ...JSON.parse(localStorage.getItem('novafrontier.skirmish') ?? '{}') }; } catch { return { ...SK_DEFAULT }; }
}
let sk = loadSk();
const saveSk = () => localStorage.setItem('novafrontier.skirmish', JSON.stringify(sk));
function loadWins(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem('novafrontier.wins') ?? '{}'); } catch { return {}; }
}

// ---------- the game being played ----------
let s: State | null = null;
let started: { kind: 'mission'; m: Mission } | { kind: 'skirmish'; o: SkirmishOpts } | null = null;
let paused = false;
const SPEEDS = [1, 1.5, 2, 3];
let speedIdx = 0;
let acc = 0;
let lastT = 0;
let endShown = false;
const view: View = { cam: { x: 0, y: 0, z: 1 }, w: 800, h: 600, sel: new Set(), box: null, ghost: null, pings: [], alpha: 0, hover: null };
type Mode = null | { t: 'build'; kind: BKind } | { t: 'amove' } | { t: 'patrol' };
let mode: Mode = null;
let buildMenu = false;
const groups: number[][] = Array.from({ length: 10 }, () => []);
let lastGroupKey = { d: -1, t: 0 };
let lastAlert: { x: number; y: number } | null = null;
let tipAt = 0;

function layout() {
  const panelH = (document.querySelector('.panel') as HTMLElement).offsetHeight || 184;
  const topH = (document.querySelector('.top') as HTMLElement).offsetHeight || 40;
  document.documentElement.style.setProperty('--panel-h', panelH + 'px');
  document.documentElement.style.setProperty('--top-h', topH + 4 + 'px');
  view.w = window.innerWidth;
  view.h = window.innerHeight - panelH;
  R.resize(view.w, view.h);
  clampCam();
}
window.addEventListener('resize', layout);
new ResizeObserver(() => { if (s) layout(); }).observe(document.querySelector('.top') as HTMLElement);
new ResizeObserver(() => { if (s) layout(); }).observe(document.querySelector('.panel') as HTMLElement);

function clampCam() {
  if (!s) return;
  const c = view.cam;
  const mw = s.map.w * TILE, mh = s.map.h * TILE;
  const vw = view.w / c.z, vh = view.h / c.z;
  const pad = 60;
  c.x = vw > mw + pad * 2 ? (mw - vw) / 2 : Math.max(-pad, Math.min(mw - vw + pad, c.x));
  c.y = vh > mh + pad * 2 ? (mh - vh) / 2 : Math.max(-pad - 40, Math.min(mh - vh + pad, c.y));
}
function centerOn(x: number, y: number) {
  view.cam.x = x - view.w / view.cam.z / 2;
  view.cam.y = y - view.h / view.cam.z / 2;
  clampCam();
}
const toWorld = (sx: number, sy: number) => unproject(view, sx, sy);
const toScreen = (wx: number, wy: number) => project(view, wx, wy);

function startGame(st: State, how: NonNullable<typeof started>) {
  s = st;
  started = how;
  paused = false;
  acc = 0;
  endShown = false;
  mode = null;
  buildMenu = false;
  view.sel.clear();
  view.pings = [];
  view.ghost = null;
  for (const g of groups) g.length = 0;
  lastAlert = null;
  tipAt = 0;
  shownTip = -1;
  $('menu').hidden = true;
  $('brief').hidden = true;
  $('end').hidden = true;
  $('pause').hidden = true;
  $('game').hidden = false;
  for (const p of st.players) prepIcons(p.color);
  layout();
  view.cam.z = window.innerWidth < 760 ? 0.95 : 1.25;
  const home = st.blds.find((b) => b.team === PLAYER) ?? st.units.find((u) => u.team === PLAYER);
  if (home) centerOn(home.x, home.y);
  // No base yet: start with the whole party picked.
  if (!st.blds.some((b) => b.team === PLAYER)) for (const u of st.units) if (u.team === PLAYER) view.sel.add(u.id);
  infoKey = cmdKey = groupKey = '';
  msgsEl.innerHTML = '';
  objEl.classList.toggle('min', window.innerWidth < 600 || window.innerHeight < 520);
  if (how.kind === 'mission') say(`${how.m.icon} ${how.m.title}: ${how.m.goal}`, 'gold', 6);
  else say('Destroy every rival station to win.', 'gold', 5);
}

// ---------- messages ----------
const msgsEl = $('msgs');
function say(text: string, kind: '' | 'alert' | 'gold' = '', secs = 3.5) {
  const d = document.createElement('div');
  d.className = 'msg ' + kind;
  d.textContent = text;
  msgsEl.appendChild(d);
  while (msgsEl.children.length > 4) msgsEl.firstChild!.remove();
  setTimeout(() => d.remove(), secs * 1000);
}

function handleEvents() {
  if (!s) return;
  for (const e of s.events) {
    const seen = e.x == null || visibleTo0(s, e.x, e.y!);
    switch (e.t) {
      case 'alert':
        sfx.alert();
        say('⚠️ ' + (e.text ?? 'Under attack!'), 'alert');
        lastAlert = { x: e.x!, y: e.y! };
        view.pings.push({ x: e.x!, y: e.y!, t: 0, color: '#ff5a5a' });
        break;
      case 'trained':
        if (e.team === PLAYER) { sfx.trained(); if (e.kind !== 'worker') say(`${UNITS[e.kind as UnitKind].name} is ready`); }
        break;
      case 'built':
        if (e.team === PLAYER) { sfx.built(); say(`${BUILDINGS[e.kind as BKind].name} is online`); }
        break;
      case 'research':
        if (e.team === PLAYER) { sfx.research(); say(`${TECHS[e.kind as TechId].icon} ${e.text ?? TECHS[e.kind as TechId].name} researched`, 'gold'); }
        break;
      case 'upgraded':
        if (e.team === PLAYER) { sfx.research(); say(`⬆️ ${e.text} is ready`, 'gold'); }
        break;
      case 'boom': if (seen) sfx.thunk(); break;
      case 'die':
        if (e.id != null) view.sel.delete(e.id);
        if (seen) { if (e.kind && e.kind in BUILDINGS) sfx.crumble(); else sfx.die(); }
        if (e.team !== PLAYER && e.kind === 'hall' && e.team !== WILD && e.team !== LOST) say(`The ${s.players[e.team!].name} Command Station is destroyed!`, 'gold');
        break;
      case 'hit': if (seen) sfx.hit(); break;
      case 'shoot': if (seen) sfx.shoot(); break;
      case 'thunk': if (seen) sfx.thunk(); break;
      case 'level': sfx.level(); say('⭐ ' + e.text, 'gold'); break;
      case 'rally': if (e.team === PLAYER) sfx.rally(); break;
      case 'objective': sfx.objective(); say('✔ ' + e.text, 'gold', 4); tipAt = 0; break;
      case 'rescue': case 'msg': sfx.objective(); say(e.text ?? '', 'gold', 6); break;
    }
  }
  s.events.length = 0;
}

// ---------- what is picked ----------
function selected(): Ent[] {
  if (!s) return [];
  const out: Ent[] = [];
  for (const id of view.sel) {
    const e = s.byId.get(id);
    if (e && !e.dead) out.push(e);
    else view.sel.delete(id);
  }
  return out;
}
const myUnits = () => selected().filter((e): e is Unit => e.unit && e.team === PLAYER);
function myBld(): Bld | null {
  const sel = selected();
  return sel.length === 1 && !sel[0].unit && sel[0].team === PLAYER ? sel[0] : null;
}
const canSee = (e: Ent) => e.team === PLAYER || (e.unit ? visibleTo0(s!, e.x, e.y) : e.seen || s!.revealAll);

function pick(ids: number[], add = false) {
  if (!add) view.sel.clear();
  for (const id of ids) view.sel.add(id);
  buildMenu = false;
  mode = null;
  view.ghost = null;
  if (ids.length) sfx.select();
}

function clickSelect(wx: number, wy: number, shift: boolean, dbl: boolean, pad = 6) {
  if (!s) return;
  const e = entAt(s, wx, wy, pad);
  if (!e || !canSee(e)) { if (!shift) pick([]); return; }
  if (dbl && e.unit && e.team === PLAYER) {
    const ids = s.units.filter((u) => u.team === PLAYER && u.kind === e.kind && u.kind !== 'fighter' && onScreen(u)).map((u) => u.id);
    pick(ids, shift);
    return;
  }
  if (shift && e.unit && e.team === PLAYER && myUnits().length) {
    if (view.sel.has(e.id)) view.sel.delete(e.id); else view.sel.add(e.id);
    sfx.select();
    return;
  }
  pick([e.id]);
}
function onScreen(u: Unit) {
  const p = toScreen(u.x, u.y);
  return p.x >= 0 && p.y >= 0 && p.x <= view.w && p.y <= view.h;
}
function boxSelect(x0: number, y0: number, x1: number, y1: number, shift: boolean) {
  if (!s) return;
  const a = Math.min(x0, x1), b = Math.max(x0, x1), c = Math.min(y0, y1), d = Math.max(y0, y1);
  let ids = s.units.filter((u) => {
    if (u.team !== PLAYER || u.kind === 'fighter') return false;
    const p = toScreen(u.x, u.y);
    return p.x >= a && p.x <= b && p.y >= c && p.y <= d;
  });
  // A box round warships and drones picks just the warships.
  if (ids.some((u) => u.kind !== 'worker') && !shift) ids = ids.filter((u) => u.kind !== 'worker');
  if (ids.length) pick(ids.map((u) => u.id), shift);
  else if (!shift) pick([]);
}

function order(wx: number, wy: number) {
  if (!s) return;
  const us = myUnits();
  if (mode) { mode = null; view.ghost = null; return; }
  if (us.length) {
    const r = cmdSmart(s, us.map((u) => u.id), wx, wy);
    const color = r === 'attack' ? '#ff5a5a' : r === 'gather' || r === 'build' ? '#ffd54a' : '#7dff8a';
    view.pings.push({ x: wx, y: wy, t: 0, color });
    if (r === 'attack') sfx.attack(); else sfx.order();
    buildMenu = false;
    return;
  }
  const b = myBld();
  if (b && b.done && (BUILDINGS[b.kind].trains.length)) {
    cmdRally(s, b.id, wx, wy);
    view.pings.push({ x: wx, y: wy, t: 0, color: '#7dff8a' });
    sfx.order();
  }
}

function tryPlace(wx: number, wy: number, keep: boolean) {
  if (!s || !mode || mode.t !== 'build') return;
  const kind = mode.kind;
  const n = BUILDINGS[kind].size;
  const tx = Math.round(wx / TILE - n / 2), ty = Math.round(wy / TILE - n / 2);
  const workers = myUnits().filter((u) => u.kind === 'worker');
  if (!workers.length) { mode = null; return; }
  const why = buildWhy(s, PLAYER, kind);
  if (why) { sfx.nope(); say(why); return; }
  if (!placeOk(s, PLAYER, kind, tx, ty)) { sfx.nope(); say('Can’t build there'); return; }
  // The nearest picked drone goes; the rest carry on.
  const cx = (tx + n / 2) * TILE, cy = (ty + n / 2) * TILE;
  const w = [...workers].sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy))[0];
  const b = cmdBuild(s, [w.id], kind, tx, ty);
  if (b) { sfx.place(); view.pings.push({ x: cx, y: cy, t: 0, color: '#ffd54a' }); }
  if (!keep) { mode = null; view.ghost = null; buildMenu = false; }
}

// ---------- the command card ----------
interface Cmd { icon: string; key: string; name: string; text: string; cost?: Cost; why?: string | null; on?: boolean; cool?: number; act: () => void }

function cmdsFor(): Cmd[] {
  if (!s) return [];
  const st = s;
  const us = myUnits();
  const out: Cmd[] = [];
  if (us.length) {
    const workers = us.filter((u) => u.kind === 'worker');
    const fighters = us.filter((u) => u.kind !== 'worker');
    if (workers.length && buildMenu) {
      for (const k of BUILD_LIST) {
        const d = BUILDINGS[k];
        out.push({
          icon: icon(k), key: d.key, name: d.name, text: d.text + (d.supply ? ` Crew room +${d.supply}.` : ''), cost: d.cost, why: buildWhy(st, PLAYER, k),
          on: mode?.t === 'build' && mode.kind === k,
          act: () => { mode = { t: 'build', kind: k }; },
        });
      }
      out.push({ icon: '↩️', key: 'ESCAPE', name: 'Back', text: 'Back to the drone’s orders.', act: () => { buildMenu = false; mode = null; view.ghost = null; } });
      return out;
    }
    if (fighters.length) {
      out.push({ icon: '⚔️', key: 'A', name: 'Attack-move', text: 'Then click or tap the map: fly there and fight anything on the way.', on: mode?.t === 'amove', act: () => { mode = { t: 'amove' }; } });
    }
    out.push({ icon: '✋', key: 'S', name: 'Stop', text: 'Stop what they are doing.', act: () => cmdStop(st, us.map((u) => u.id)) });
    if (fighters.length) out.push({ icon: '🛡️', key: 'H', name: 'Hold', text: 'Hold position and only fight what comes in range.', act: () => cmdHold(st, us.map((u) => u.id)) });
    if (fighters.length) {
      out.push({ icon: '🔁', key: 'P', name: 'Patrol', text: 'Then click or tap the map: fly back and forth between here and there, fighting anything that comes along.', on: mode?.t === 'patrol', act: () => { mode = { t: 'patrol' }; } });
    }
    out.push({
      icon: '🧭', key: 'X', name: 'Explore', text: 'Fly off and chart unexplored space by themselves. Once everything is charted they roam the map and keep watch. Scouts are best at it.',
      act: () => { cmdExplore(st, us.map((u) => u.id)); say('🧭 Exploring', '', 1.5); sfx.order(); },
    });
    const fox = us.find((u) => u.kind === 'fox');
    if (fox) {
      const left = Math.max(0, fox.abilityCd - st.time);
      out.push({
        icon: '🔥', key: 'R', name: 'Overdrive', text: 'Ships near the Valkyrie hit 30% harder and fly 15% faster for 10 seconds.',
        why: left > 0 ? `Ready in ${Math.ceil(left)}s` : null, cool: left / RALLY_CD, act: () => { if (cmdAbility(st, fox.id)) say('🔥 Overdrive!', 'gold', 2); },
      });
    }
    if (workers.length) {
      out.push({ icon: '🔧', key: 'B', name: 'Build', text: 'Pick a station to build.', act: () => { buildMenu = true; } });
      if (workers.some((u) => u.carry > 0)) out.push({ icon: '📦', key: 'G', name: 'Bring it home', text: 'Take what they carry to the nearest drop-off.', act: () => cmdReturn(st, workers.map((u) => u.id)) });
    }
    return out;
  }
  const b = myBld();
  if (!b) return out;
  const d = BUILDINGS[b.kind];
  if (!b.done) {
    out.push({ icon: '❌', key: 'X', name: 'Cancel', text: 'Stop building it and get the cost back.', act: () => { cmdCancelBuild(st, b.id); pick([]); } });
    return out;
  }
  for (const k of d.trains) {
    if (k === 'fox' && !st.heroOk) continue;
    const u = UNITS[k];
    out.push({
      icon: icon(k), key: u.key, name: k === 'fox' && st.heroXp[PLAYER] > 0 ? 'Rebuild the Valkyrie' : u.name, text: u.text + (u.supply > 1 ? ` Takes ${u.supply} crew.` : ''),
      cost: u.cost, why: trainWhy(st, b, k), act: () => { if (cmdTrain(st, b.id, k)) sfx.order(); },
    });
  }
  for (const id of d.techs) {
    const t = TECHS[id];
    const why = techWhy(st, b, id);
    const lv = Math.min(t.max, nextTechLevel(st, PLAYER, id));
    const have = techLevel(st, PLAYER, id);
    out.push({
      icon: t.icon, key: t.key, name: t.max > 1 ? `${t.name} ${ROMAN[lv]}` : t.name,
      text: t.text + (t.max > 1 ? ` (You have level ${have} of ${t.max}.)` : ''),
      cost: why === 'Done' ? undefined : techCost(id, lv), why, act: () => { if (cmdResearch(st, b.id, id)) sfx.order(); },
    });
  }
  const ups = UPGRADES[b.kind];
  const next = ups?.[b.level - 1];
  if (next) {
    out.push({
      icon: '⬆️', key: 'U', name: `Upgrade to ${next.name}`, text: next.text, cost: next.cost, why: upgradeWhy(st, b),
      act: () => { if (cmdUpgrade(st, b.id)) sfx.order(); },
    });
  }
  if (b.queue.length) out.push({ icon: '❌', key: 'X', name: 'Cancel', text: 'Cancel the last thing in the queue and get the cost back.', act: () => cmdCancel(st, b.id) });
  return out;
}

const cmdsEl = $('cmds');
const tipEl = $('tip');
let cmdKey = '';
let cmdList: Cmd[] = [];
let hoverCmd = -1;
let tipTimer = 0;
function renderCmds() {
  cmdList = cmdsFor();
  const key = JSON.stringify(cmdList.map((c) => [c.icon, c.why, c.on, c.cool ? Math.ceil(c.cool * 20) : 0, c.name]));
  if (key === cmdKey) return;
  cmdKey = key;
  cmdsEl.innerHTML = '';
  cmdList.forEach((c, i) => {
    const b = document.createElement('button');
    b.className = 'cmd' + (c.why ? ' off' : '') + (c.on ? ' on' : '');
    b.innerHTML = `${c.icon}<span class="k">${c.key === 'ESCAPE' ? 'Esc' : c.key}</span>` + (c.cost ? `<span class="c">${costText(c.cost)}</span>` : '') +
      (c.cool ? `<span class="cool" style="transform:scaleY(${c.cool.toFixed(2)})"></span>` : '');
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      unlock();
      // Touch screens have no hover, so show what the button does for a moment.
      if (e.pointerType === 'touch') {
        hoverCmd = i;
        showTip();
        clearTimeout(tipTimer);
        tipTimer = window.setTimeout(() => { hoverCmd = -1; showTip(); }, 2200);
      }
      runCmd(c);
    });
    b.addEventListener('pointerenter', () => { hoverCmd = i; showTip(); });
    b.addEventListener('pointerleave', () => { if (hoverCmd === i) { hoverCmd = -1; showTip(); } });
    cmdsEl.appendChild(b);
  });
  showTip();
}
function showTip() {
  const c = cmdList[hoverCmd];
  if (!c) { tipEl.hidden = true; return; }
  tipEl.hidden = false;
  tipEl.innerHTML = `<b>${c.name}</b>${c.key && c.key !== 'ESCAPE' ? ` <span style="opacity:.6">(${c.key})</span>` : ''}${c.cost ? ` · ${costText(c.cost)}` : ''}<br>${c.text}` +
    (c.why ? `<br><span class="why">${c.why}</span>` : '');
}
function runCmd(c: Cmd) {
  if (c.why && c.why !== 'Done') { sfx.nope(); say(c.why); return; }
  if (c.why === 'Done') return;
  c.act();
  cmdKey = '';
}

// ---------- the info panel ----------
const infoEl = $('info');
let infoKey = '';
const pct = (k: number) => `${Math.round(Math.max(0, Math.min(1, k)) * 100)}%`;
function doing(u: Unit): string {
  const o = u.order;
  if (o.t === 'gather') return u.carryRes === 'food' ? `Mining crystal (${u.carry})` : `Mining alloy (${u.carry})`;
  if (o.t === 'ret') return `Carrying ${u.carry} ${u.carryRes === 'food' ? 'crystal' : 'alloy'} home`;
  if (o.t === 'build') return 'Building';
  if (o.t === 'attack') return 'Fighting';
  if (o.t === 'move') return o.amove ? 'Flying (attack-move)' : 'Flying';
  if (o.t === 'hold') return 'Holding position';
  return u.kind === 'worker' ? 'Idle' : 'Ready';
}
function renderInfo() {
  if (!s) return;
  const sel = selected();
  let html = '';
  if (!sel.length) {
    const m = missionOf(s);
    const counts: Partial<Record<UnitKind, number>> = {};
    for (const u of s.units) if (u.team === PLAYER) counts[u.kind] = (counts[u.kind] ?? 0) + 1;
    const line = (Object.keys(counts) as UnitKind[]).map((k) => `${icon(k, undefined, 'ico s')} ${counts[k]}`).join('  ');
    html = `<div class="doing">${m ? `<b>${m.icon} ${m.title}</b><br>` : ''}Pick a ship or station to see what it can do.<br><span style="opacity:.8">${line}</span></div>`;
  } else if (sel.length === 1) {
    const e = sel[0];
    const owner = e.team === PLAYER ? '' : `<span style="color:${s.players[e.team].color}">${s.players[e.team].name}</span> · `;
    if (e.unit) {
      const d = UNITS[e.kind];
      const mh = maxHp(e);
      let extra = '';
      if (e.kind === 'fox') {
        const next = HERO_XP[e.level] ?? null;
        const prev = HERO_XP[e.level - 1] ?? 0;
        extra = `<div class="hpline">Level ${e.level}${next ? ` · ${e.xp} / ${next} xp` : ' (top level)'}</div>` + (next ? `<div class="bar xp"><i style="width:${pct((e.xp - prev) / (next - prev))}"></i></div>` : '');
      }
      html = `<div class="one"><div class="big">${icon(e.kind, s.players[e.team].color, 'ico b')}</div><div><h3>${owner}${d.name}</h3>
        <div class="bar"><i style="width:${pct(e.hp / mh)}"></i></div><div class="hpline">${Math.ceil(e.hp)} / ${mh} hull</div>${extra}
        <div class="statrow"><span>⚔️ <b>${Math.round(unitAtk(s, e))}</b></span><span>🛡️ <b>${unitArmor(s, e)}</b></span>${d.shot ? `<span>🎯 <b>${unitRange(s, e)}</b></span>` : ''}<span>👟 <b>${d.speed}</b></span>${e.buff > s.time ? '<span>🔥 Overdrive</span>' : ''}</div>
        ${e.team === PLAYER ? `<div class="doing">${doing(e)}</div>` : ''}</div></div>`;
    } else {
      const d = BUILDINGS[e.kind];
      const mh = bMaxHp(e);
      const title = stationName(e.kind, e.level) + (e.level > 1 ? ` <span class="lvl">${ROMAN[e.level]}</span>` : '');
      const guns = armed(e) ? `<div class="statrow"><span>⚔️ <b>${towerAtk(s, e)}</b></span><span>🎯 <b>${towerRange(s, e)}</b></span></div>` : '';
      const research = e.team === PLAYER && d.techs.length
        ? '<div class="statrow">' + d.techs.map((id) => `<span title="${TECHS[id].name}">${TECHS[id].icon} <b>${techLevel(s!, PLAYER, id)}/${TECHS[id].max}</b></span>`).join('') + '</div>' : '';
      let q = '';
      if (e.team === PLAYER && e.queue.length) {
        q = '<div class="queue"><span class="lbl">Making:</span>' + e.queue.map((it, i) => {
          const pic = it.up ? '⬆️' : it.tech ? TECHS[it.kind as TechId].icon : icon(it.kind as UnitKind);
          return `<button data-q="${i}" title="Tap to cancel">${pic}${i === 0 ? `<i style="width:${pct(it.t / it.total)}"></i>` : ''}</button>`;
        }).join('') + '</div>';
      }
      const sp = e.team === PLAYER ? supply(s, PLAYER) : null;
      html = `<div class="one"><div class="big">${icon(e.kind, s.players[e.team].color, 'ico b')}</div><div><h3>${owner}${title}</h3>
        <div class="bar"><i style="width:${pct(e.hp / mh)}"></i></div><div class="hpline">${Math.ceil(e.hp)} / ${mh} hull</div>${guns}${research}
        ${!e.done ? `<div class="bar prog"><i style="width:${pct(e.progress / d.time)}"></i></div><div class="hpline">Being built: ${pct(e.progress / d.time)}</div>` : ''}
        <div class="doing">${e.kind === 'house' ? `Living space for ${supplyOf(e)} more crew.` : d.text}${d.supply && sp ? ` (Crew: ${sp.used} / ${sp.cap})` : ''}${e.done && d.trains.length && e.team === PLAYER ? '<br><span style="opacity:.7">Right-click or tap the map to set where new ships go.</span>' : ''}</div>${q}</div></div>`;
    }
  } else {
    html = '<div class="many">' + sel.slice(0, 36).map((e) => {
      const pic = icon(e.kind, s!.players[e.team].color);
      const k = e.unit ? e.hp / maxHp(e) : e.hp / bMaxHp(e);
      return `<button data-id="${e.id}" title="Pick just this one (Shift: drop it)">${pic}<i style="width:${pct(k)};background:${k > 0.6 ? '#5ee06a' : k > 0.3 ? '#f2c94c' : '#ef5350'}"></i></button>`;
    }).join('') + (sel.length > 36 ? `<span class="lbl">+${sel.length - 36}</span>` : '') + '</div>';
  }
  if (sel.length) html = '<button class="clear" data-clear title="Let go (Esc)">✖</button>' + html;
  if (html === infoKey) return;
  infoKey = html;
  infoEl.innerHTML = html;
}
infoEl.addEventListener('pointerdown', (e) => {
  if (!s) return;
  const t = (e.target as HTMLElement).closest('button');
  if (!t) return;
  e.preventDefault();
  if (t.dataset.clear != null) { pick([]); return; }
  if (t.dataset.q != null) { const b = myBld(); if (b) { cmdCancel(s, b.id, Number(t.dataset.q)); sfx.order(); } return; }
  const id = Number(t.dataset.id);
  if (e.shiftKey) view.sel.delete(id);
  else {
    const u = s.byId.get(id);
    pick([id]);
    if (u && e.detail > 1) centerOn(u.x, u.y);
  }
});

// ---------- top bar and objectives ----------
const objEl = $('objectives');
objEl.addEventListener('pointerdown', (e) => { e.preventDefault(); objEl.classList.toggle('min'); renderTop(); });
let shownTip = -1;
function renderTop() {
  if (!s) return;
  const p = s.players[PLAYER];
  $('r-food').textContent = `${RES_ICON.food} ${Math.floor(p.res.food)}`;
  $('r-wood').textContent = `${RES_ICON.wood} ${Math.floor(p.res.wood)}`;
  const sp = supply(s, PLAYER);
  const supEl = $('r-sup');
  supEl.textContent = `👥 ${sp.used} / ${sp.cap}`;
  supEl.classList.toggle('warn', sp.used >= sp.cap);
  const t = Math.floor(s.time);
  $('r-time').textContent = `⏱ ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  const idle = s.units.filter((u) => u.team === PLAYER && u.kind === 'worker' && u.order.t === 'idle').length;
  $('idle-n').textContent = String(idle);
  $('b-idle').classList.toggle('warn', idle > 0);
  $('b-speed').textContent = `▶ ${SPEEDS[speedIdx]}×`;
  $('b-sound').textContent = isMuted() ? '🔇' : '🔊';

  const m = missionOf(s);
  let html = '';
  if (m && s.mission) {
    const cur = s.mission.done.findIndex((d, i) => !d && !m.objectives[i].optional);
    html = `<b>${objEl.classList.contains('min') ? '▸' : '▾'} ${m.icon} ${m.title}</b>` + m.objectives.map((o, i) => `<div class="${s!.mission!.done[i] ? 'ok' : o.optional ? 'opt2' : ''}${i === cur ? ' cur' : ''}">${s!.mission!.done[i] ? '✔' : '◻'} ${objText(o, s!)}</div>`).join('');
    // A tip every so often, in order.
    const tipN = Math.min(m.tips.length - 1, Math.floor(s.time / 40));
    if (tipN !== shownTip) shownTip = tipN;
    if (m.tips[shownTip] && s.time < 600 + tipAt) html += `<div class="tipline">💡 ${m.tips[shownTip]}</div>`;
  } else {
    const foes = started?.kind === 'skirmish' ? started.o.foes : 0;
    html = `<b>${objEl.classList.contains('min') ? '▸' : '▾'} ⚔️ Skirmish</b><div class="cur">Destroy every rival station.</div>` + s.players.filter((x) => x.team >= 1 && x.team <= foes)
      .map((x) => `<div class="${teamAlive(s!, x.team) ? '' : 'ok'}"><span style="color:${x.color}">■</span> ${x.name}${teamAlive(s!, x.team) ? '' : ' (beaten)'}</div>`).join('');
  }
  if (objEl.innerHTML !== html) objEl.innerHTML = html;
}

// ---------- end of a game ----------
function showEnd() {
  if (!s || !started) return;
  endShown = true;
  const win = s.over === 'win';
  if (win) sfx.win(); else sfx.lose();
  $('end-title').textContent = win ? '🎉 Victory!' : '💔 Defeat';
  $('end-text').textContent = s.overText;
  const t = Math.floor(s.time);
  const st = s.stats;
  const trained = Object.values(st.trained).reduce((a, b) => a + (b ?? 0), 0);
  $('end-stats').innerHTML = [
    ['Time', `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`],
    ['Crystal mined', Math.floor(st.gathered.food)],
    ['Alloy mined', Math.floor(st.gathered.wood)],
    ['Ships built', trained],
    ['Enemies destroyed', st.kills],
    ['Ships lost', st.lost],
  ].map(([a, b]) => `<span>${a}</span><span>${b}</span>`).join('');
  let next: Mission | null = null;
  if (started.kind === 'mission') {
    const m = started.m;
    if (win) {
      if (!camp.won.includes(m.id)) camp.won.push(m.id);
      if (m.hero) camp.heroXp = Math.max(camp.heroXp, s.heroXp[PLAYER]);
      saveCamp(camp);
      const i = MISSIONS.indexOf(m);
      next = MISSIONS[i + 1] ?? null;
    }
  } else if (win) {
    const w = loadWins();
    const k = started.o.diff;
    w[k] = (w[k] ?? 0) + 1;
    localStorage.setItem('novafrontier.wins', JSON.stringify(w));
  }
  const nb = $('e-next');
  nb.hidden = !next;
  nb.onclick = () => { if (next) showBrief(next); };
  $('e-again').textContent = started.kind === 'mission' ? (win ? 'Play this mission again' : 'Try again') : 'Play again';
  $('end').hidden = false;
}

function restart() {
  if (!started) return;
  if (started.kind === 'mission') startGame(newMission(started.m, camp.heroXp), started);
  else {
    const o = { ...started.o, seed: started.o.seed };
    startGame(newSkirmish(o), { kind: 'skirmish', o });
  }
}

function toMenu() {
  s = null;
  started = null;
  $('game').hidden = true;
  $('end').hidden = true;
  $('pause').hidden = true;
  $('brief').hidden = true;
  $('menu').hidden = false;
  view.sel.clear();
  renderMenu();
}

// ---------- the loop ----------
const showcase = new Showcase();
const keysDown = new Set<string>();
let mouse = { x: -1, y: -1, inside: false };
function frame(now: number) {
  const dt = Math.min(0.1, (now - (lastT || now)) / 1000);
  lastT = now;
  if (s) {
    if (!paused && !s.over) {
      acc += dt * SPEEDS[speedIdx];
      let n = 0;
      while (acc >= DT && n < 10) { advance(s); acc -= DT; n++; }
      if (n >= 10) acc = 0;
      handleEvents();
    }
    if (s.over && !endShown) showEnd();
    // Looking around: arrow keys and the screen edge.
    const pan = (900 * dt) / view.cam.z;
    let dx = 0, dy = 0;
    if (keysDown.has('ArrowLeft')) dx -= pan;
    if (keysDown.has('ArrowRight')) dx += pan;
    if (keysDown.has('ArrowUp')) dy -= pan;
    if (keysDown.has('ArrowDown')) dy += pan;
    if (mouse.inside && !dragging && document.hasFocus()) {
      const m = 8;
      if (mouse.x <= m) dx -= pan;
      if (mouse.x >= window.innerWidth - m) dx += pan;
      if (mouse.y <= m) dy -= pan;
      if (mouse.y >= window.innerHeight - m) dy += pan;
    }
    if (dx || dy) { view.cam.x += dx; view.cam.y += dy; clampCam(); }
    for (const p of view.pings) p.t += dt;
    view.pings = view.pings.filter((p) => p.t < 0.6);
    view.alpha = paused || s.over ? 1 : Math.min(1, acc / DT);
    if (mode?.t === 'build' && mouse.x >= 0) {
      const w = toWorld(mouse.x, mouse.y);
      const n = BUILDINGS[mode.kind].size;
      const tx = Math.round(w.x / TILE - n / 2), ty = Math.round(w.y / TILE - n / 2);
      view.ghost = { kind: mode.kind, tx, ty, ok: placeOk(s, PLAYER, mode.kind, tx, ty) && !buildWhy(s, PLAYER, mode.kind) };
    } else view.ghost = null;
    canvas.classList.toggle('aim', !!mode);
    R.draw(s, view);
    R.drawMini(s, view);
    uiTimer -= dt;
    if (uiTimer <= 0) { uiTimer = 0.12; renderTop(); renderInfo(); renderCmds(); renderGroups(); }
  } else showcase.draw(R, dt);
  requestAnimationFrame(frame);
}
let uiTimer = 0;

// ---------- pointer on the map ----------
let dragging = false;
let down: { x: number; y: number; btn: number; touch: boolean; t: number; moved: boolean; box: boolean; cx: number; cy: number } | null = null;
let lastClick = { t: 0, x: 0, y: 0 };
const touches = new Map<number, { x: number; y: number }>();
let pinch: { d: number; z: number; mx: number; my: number } | null = null;
let longPress: number | null = null;

canvas.addEventListener('contextmenu', (e) => e.preventDefault());
mini.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  unlock();
  if (!s) return;
  try { canvas.setPointerCapture(e.pointerId); } catch { /* not a live pointer */ }
  const touch = e.pointerType === 'touch';
  if (touch) {
    touches.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    if (touches.size === 2) {
      const [a, b] = [...touches.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: view.cam.z, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
      down = null;
      view.box = null;
      if (longPress) clearTimeout(longPress);
      return;
    }
  }
  down = { x: e.offsetX, y: e.offsetY, btn: e.button, touch, t: performance.now(), moved: false, box: false, cx: view.cam.x, cy: view.cam.y };
  const w = toWorld(e.offsetX, e.offsetY);
  if (e.button === 2) { order(w.x, w.y); down = null; return; }
  if (e.button === 1) { dragging = true; return; }
  if (e.button === 0 && mode) {
    if (mode.t === 'build' && touch) {
      // On a touch screen the first tap shows where it would go, and a second tap there builds it.
      const n = BUILDINGS[mode.kind].size;
      const tx = Math.round(w.x / TILE - n / 2), ty = Math.round(w.y / TILE - n / 2);
      const prev = view.ghost;
      if (prev && Math.abs(prev.tx - tx) <= 1 && Math.abs(prev.ty - ty) <= 1) tryPlace((prev.tx + n / 2) * TILE, (prev.ty + n / 2) * TILE, false);
      else { mouse = { x: e.offsetX, y: e.offsetY, inside: false }; say('Tap again to build it there', '', 1.6); }
    } else if (mode.t === 'build') tryPlace(w.x, w.y, e.shiftKey);
    else if (mode.t === 'amove' || mode.t === 'patrol') {
      const us = myUnits().filter((u) => u.kind !== 'worker');
      if (mode.t === 'patrol') cmdPatrol(s, us.map((u) => u.id), w.x, w.y);
      else cmdMove(s, us.map((u) => u.id), w.x, w.y, true);
      view.pings.push({ x: w.x, y: w.y, t: 0, color: mode.t === 'patrol' ? '#9ff3ff' : '#ff5a5a' });
      sfx.attack();
      if (!e.shiftKey) mode = null;
    }
    down = null;
    return;
  }
  if (touch && selectMode) {
    down.box = true;
    view.box = { x0: down.x, y0: down.y, x1: down.x, y1: down.y };
    return;
  }
  if (touch) {
    longPress = window.setTimeout(() => {
      if (down && !down.moved) { down.box = true; view.box = { x0: down.x, y0: down.y, x1: down.x, y1: down.y }; navigator.vibrate?.(15); }
    }, 380);
  }
});
canvas.addEventListener('pointermove', (e) => {
  mouse = { x: e.offsetX, y: e.offsetY, inside: true };
  if (!s) return;
  if (e.pointerType === 'touch') {
    if (!touches.has(e.pointerId)) return;
    touches.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    if (pinch && touches.size >= 2) {
      const [a, b] = [...touches.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const before = toWorld(mx, my);
      view.cam.z = Math.max(0.5, Math.min(2.3, pinch.z * (d / pinch.d)));
      const after = toWorld(mx, my);
      view.cam.x += before.x - after.x + (pinch.mx - mx) / view.cam.z;
      view.cam.y += before.y - after.y + (pinch.my - my) / view.cam.z / lean(view.cam.z);
      pinch.mx = mx; pinch.my = my;
      clampCam();
      return;
    }
  }
  if (!down) {
    const w = toWorld(e.offsetX, e.offsetY);
    const h = entAt(s, w.x, w.y, 4);
    view.hover = h && canSee(h) ? h : null;
    return;
  }
  const dist = Math.hypot(e.offsetX - down.x, e.offsetY - down.y);
  if (dist > 8) down.moved = true;
  if (down.btn === 1 || (down.touch && !down.box)) {
    if (down.moved) {
      dragging = true;
      if (longPress) { clearTimeout(longPress); longPress = null; }
      view.cam.x = down.cx - (e.offsetX - down.x) / view.cam.z;
      view.cam.y = down.cy - (e.offsetY - down.y) / view.cam.z / lean(view.cam.z);
      clampCam();
    }
    return;
  }
  if (down.btn === 0 && (down.moved || down.box)) view.box = { x0: down.x, y0: down.y, x1: e.offsetX, y1: e.offsetY };
});
function endPointer(e: PointerEvent) {
  if (longPress) { clearTimeout(longPress); longPress = null; }
  if (e.pointerType === 'touch') {
    touches.delete(e.pointerId);
    if (pinch) { if (touches.size < 2) pinch = null; down = null; dragging = false; return; }
  }
  if (!s || !down) { dragging = false; return; }
  const d = down;
  down = null;
  dragging = false;
  if (d.btn === 1) return;
  if (view.box) {
    const b = view.box;
    view.box = null;
    if (Math.abs(b.x1 - b.x0) > 6 || Math.abs(b.y1 - b.y0) > 6) {
      boxSelect(b.x0, b.y0, b.x1, b.y1, e.shiftKey);
      if (selectMode) setSelectMode(false);
      return;
    }
  }
  if (d.moved) return;
  const w = toWorld(d.x, d.y);
  const now = performance.now();
  const dbl = now - lastClick.t < 350 && Math.hypot(d.x - lastClick.x, d.y - lastClick.y) < 12;
  lastClick = { t: now, x: d.x, y: d.y };
  if (d.touch) {
    // Tap: pick what's there, or, with ships picked, tell them to go there.
    const ent = entAt(s, w.x, w.y, 14);
    const mineThere = ent && canSee(ent) && ent.team === PLAYER;
    const helpBuild = ent && !ent.unit && ent.team === PLAYER && !ent.done && myUnits().some((u) => u.kind === 'worker');
    if (myUnits().length && (!mineThere || helpBuild)) { order(w.x, w.y); return; }
    if (!ent && myBld()) { order(w.x, w.y); return; }
    clickSelect(w.x, w.y, false, dbl, 14);
    return;
  }
  clickSelect(w.x, w.y, e.shiftKey, dbl);
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('pointerleave', () => { mouse.inside = false; view.hover = null; });
document.addEventListener('pointerleave', () => { mouse.inside = false; });
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (!s) return;
  const before = toWorld(e.offsetX, e.offsetY);
  view.cam.z = Math.max(0.5, Math.min(2.3, view.cam.z * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
  const after = toWorld(e.offsetX, e.offsetY);
  view.cam.x += before.x - after.x;
  view.cam.y += before.y - after.y;
  clampCam();
}, { passive: false });
// Keep the page itself from zooming.
document.addEventListener('wheel', (e) => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
document.addEventListener('gesturestart', (e) => e.preventDefault());

// Minimap: left jumps, right orders.
function miniWorld(e: PointerEvent) {
  const r = mini.getBoundingClientRect();
  return { x: ((e.clientX - r.left) / r.width) * s!.map.w * TILE, y: ((e.clientY - r.top) / r.height) * s!.map.h * TILE };
}
let miniDown = false;
mini.addEventListener('pointerdown', (e) => {
  if (!s) return;
  unlock();
  const w = miniWorld(e);
  if (e.button === 2) { order(w.x, w.y); return; }
  if (mode?.t === 'amove' || mode?.t === 'patrol') {
    const ids = myUnits().filter((u) => u.kind !== 'worker').map((u) => u.id);
    if (mode.t === 'patrol') cmdPatrol(s, ids, w.x, w.y);
    else cmdMove(s, ids, w.x, w.y, true);
    mode = null;
    sfx.attack();
    return;
  }
  miniDown = true;
  try { mini.setPointerCapture(e.pointerId); } catch { /* not a live pointer */ }
  centerOn(w.x, w.y);
});
mini.addEventListener('pointermove', (e) => { if (miniDown && s) { const w = miniWorld(e); centerOn(w.x, w.y); } });
mini.addEventListener('pointerup', () => { miniDown = false; });

// ---------- groups ----------
const GROUP_SLOTS = 5;
const groupsEl = $('groups');
function groupIds(d: number): number[] {
  if (!s) return [];
  groups[d] = groups[d].filter((id) => { const e = s!.byId.get(id); return !!e && !e.dead && e.team === PLAYER; });
  return groups[d];
}
function saveGroup(d: number) {
  const ids = myUnits().filter((u) => u.kind !== 'fighter').map((u) => u.id);
  const b = myBld();
  groups[d] = ids.length ? ids : b ? [b.id] : [];
  if (groups[d].length) { say(`Group ${d} saved (${groups[d].length})`, '', 1.5); sfx.select(); }
  else say(`Group ${d} cleared`, '', 1.2);
  groupKey = '';
}
/** Pick a group wherever its ships are. Picking it again jumps the camera to them. */
function selectGroup(d: number) {
  const ids = groupIds(d);
  if (!s || !ids.length) return;
  const now = performance.now();
  const same = ids.length === view.sel.size && ids.every((id) => view.sel.has(id));
  if (same || (lastGroupKey.d === d && now - lastGroupKey.t < 450)) {
    let x = 0, y = 0;
    for (const id of ids) { const e = s.byId.get(id)!; x += e.x; y += e.y; }
    centerOn(x / ids.length, y / ids.length);
  }
  lastGroupKey = { d, t: now };
  pick(ids);
}
let groupKey = '';
function renderGroups() {
  if (!s) return;
  const parts: string[] = [];
  let key = '';
  for (let d = 1; d <= GROUP_SLOTS; d++) {
    const ids = groupIds(d);
    const counts = new Map<string, number>();
    for (const id of ids) { const e = s.byId.get(id)!; counts.set(e.kind, (counts.get(e.kind) ?? 0) + 1); }
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    const on = ids.length > 0 && ids.length === view.sel.size && ids.every((id) => view.sel.has(id));
    key += `${d}:${ids.length}:${top}:${on};`;
    parts.push(`<button class="slot${ids.length ? '' : ' empty'}${on ? ' on' : ''}" data-g="${d}" title="${ids.length ? 'Pick this group (again to jump to it). Right-click or hold to save what you have picked here.' : 'Pick some ships, then tap here to save them as a group.'}">` +
      `<span class="n">${d}</span>${top ? icon(top as UnitKind, s.players[PLAYER].color, 'ico g') : '<span class="plus">+</span>'}${ids.length ? `<span class="c">${ids.length}</span>` : ''}</button>`);
  }
  if (key === groupKey) return;
  groupKey = key;
  groupsEl.innerHTML = parts.join('');
}
let groupHold: number | null = null;
let groupHeld = false;
groupsEl.addEventListener('pointerdown', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-g]');
  if (!b || !s) return;
  e.preventDefault();
  unlock();
  if (e.button === 2) { saveGroup(Number(b.dataset.g)); return; }
  groupHeld = false;
  const d = Number(b.dataset.g);
  groupHold = window.setTimeout(() => { groupHeld = true; saveGroup(d); navigator.vibrate?.(20); }, 500);
});
groupsEl.addEventListener('pointerup', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-g]');
  if (groupHold) { clearTimeout(groupHold); groupHold = null; }
  if (!b || !s || e.button === 2 || groupHeld) return;
  const d = Number(b.dataset.g);
  if (!groupIds(d).length) { if (view.sel.size) saveGroup(d); else say('Pick some ships first, then tap a slot to save them', '', 2); return; }
  selectGroup(d);
});
groupsEl.addEventListener('pointerleave', () => { if (groupHold) { clearTimeout(groupHold); groupHold = null; } });
groupsEl.addEventListener('contextmenu', (e) => e.preventDefault());

// ---------- keys ----------
window.addEventListener('keydown', (e) => {
  if (!s || $('game').hidden) return;
  const k = e.key;
  if (k.startsWith('Arrow')) { keysDown.add(k); e.preventDefault(); return; }
  if (k === 'Escape') {
    if (mode) { mode = null; view.ghost = null; return; }
    if (buildMenu) { buildMenu = false; return; }
    if (!$('end').hidden) return;
    if (view.sel.size) { pick([]); return; }
    togglePause();
    return;
  }
  if (k === 'F10' || k === 'Pause') { togglePause(); e.preventDefault(); return; }
  if (paused) return;
  if (/^[0-9]$/.test(k)) {
    const d = Number(k);
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      saveGroup(d);
      return;
    }
    selectGroup(d);
    return;
  }
  if (k === '.') { pickIdle(); return; }
  if (k === ' ') {
    e.preventDefault();
    if (lastAlert) centerOn(lastAlert.x, lastAlert.y);
    else { const sel = selected()[0]; if (sel) centerOn(sel.x, sel.y); }
    return;
  }
  if (k === '+' || k === '=') { speedIdx = Math.min(SPEEDS.length - 1, speedIdx + 1); return; }
  if (k === '-') { speedIdx = Math.max(0, speedIdx - 1); return; }
  const up = k.toUpperCase();
  const c = cmdsFor().find((x) => x.key === up);
  if (c) { e.preventDefault(); runCmd(c); }
});
window.addEventListener('keyup', (e) => keysDown.delete(e.key));
window.addEventListener('blur', () => keysDown.clear());

function pickIdle() {
  if (!s) return;
  const idle = s.units.filter((u) => u.team === PLAYER && u.kind === 'worker' && u.order.t === 'idle');
  if (!idle.length) return;
  const cur = myUnits()[0];
  const i = cur ? (idle.findIndex((u) => u.id === cur.id) + 1) % idle.length : 0;
  pick([idle[i].id]);
  centerOn(idle[i].x, idle[i].y);
}

function togglePause() {
  if (!s || s.over) return;
  paused = !paused;
  $('pause').hidden = !paused;
}

$('b-idle').addEventListener('click', pickIdle);
let selectMode = false;
function setSelectMode(on: boolean) {
  selectMode = on;
  $('b-select').classList.toggle('on', on);
  if (on) say('Drag a box round the ships you want', '', 2);
}
$('b-select').addEventListener('click', () => setSelectMode(!selectMode));
$('b-army').addEventListener('click', () => {
  if (!s) return;
  pick(s.units.filter((u) => u.team === PLAYER && u.kind !== 'worker' && u.kind !== 'fighter' && u.kind !== 'scout').map((u) => u.id));
});
$('b-speed').addEventListener('click', () => { speedIdx = (speedIdx + 1) % SPEEDS.length; });
$('b-sound').addEventListener('click', () => { setMuted(!isMuted()); unlock(); });
$('b-menu').addEventListener('click', togglePause);
$('p-resume').addEventListener('click', togglePause);
$('p-restart').addEventListener('click', restart);
$('p-quit').addEventListener('click', toMenu);
$('e-again').addEventListener('click', restart);
$('e-menu').addEventListener('click', toMenu);

// ---------- menus ----------
function chips<T extends string | number | boolean>(el: HTMLElement, opts: [T, string][], cur: T, set: (v: T) => void) {
  el.innerHTML = '';
  for (const [v, label] of opts) {
    const b = document.createElement('button');
    b.textContent = label;
    b.className = v === cur ? 'on' : '';
    b.onclick = () => { set(v); renderMenu(); };
    el.appendChild(b);
  }
}

function renderMenu() {
  camp = loadCamp();
  const ms = $('missions');
  ms.innerHTML = '';
  MISSIONS.forEach((m, i) => {
    const open = i === 0 || camp.won.includes(MISSIONS[i - 1].id) || camp.won.includes(m.id);
    const b = document.createElement('button');
    b.className = 'mission';
    b.disabled = !open;
    b.innerHTML = `<span class="mi">${open ? m.icon : '🔒'}</span><b>${i + 1}. ${m.title}</b><small>${open ? m.goal : 'Win the mission before this one to open it.'}</small>${camp.won.includes(m.id) ? '<span class="won">✔ Won</span>' : ''}`;
    b.onclick = () => showBrief(m);
    ms.appendChild(b);
  });
  $('hero-note').textContent = camp.heroXp > 0 ? `★ Flagship Valkyrie: level ${heroLevel(camp.heroXp)}` : '';

  chips($('sk-style'), (Object.keys(STYLES) as MapStyle[]).map((k) => [k, STYLES[k].label]), sk.style, (v) => { sk.style = v; saveSk(); });
  $('sk-style-about').textContent = STYLES[sk.style].text;
  chips($('sk-size'), (Object.keys(SIZES) as MapSize[]).map((k) => [k, SIZES[k].label]), sk.size, (v) => { sk.size = v; saveSk(); });
  chips($('sk-foes'), [[1, '1'], [2, '2'], [3, '3']], sk.foes, (v) => { sk.foes = v; saveSk(); });
  chips($('sk-diff'), (Object.keys(DIFFS) as Diff[]).map((k) => [k, DIFFS[k].label]), sk.diff, (v) => { sk.diff = v; saveSk(); });
  chips($('sk-wild'), [[true, 'Yes'], [false, 'No']], sk.wild, (v) => { sk.wild = v; saveSk(); });
  chips($('sk-cap'), CAPS, sk.cap ?? 80, (v) => { sk.cap = v; saveSk(); });
  const w = loadWins();
  const wl = (Object.keys(DIFFS) as Diff[]).filter((k) => w[k]).map((k) => `${DIFFS[k].label}: ${w[k]}`).join(' · ');
  $('sk-best').textContent = wl ? `Skirmish wins: ${wl}` : '';
}
function heroLevel(xp: number) {
  let lv = 1;
  for (let i = 1; i < HERO_XP.length; i++) if (xp >= HERO_XP[i]) lv = i + 1;
  return lv;
}

document.querySelectorAll<HTMLButtonElement>('#menu-tabs button').forEach((b) => {
  b.onclick = () => {
    document.querySelectorAll('#menu-tabs button').forEach((x) => x.classList.toggle('on', x === b));
    for (const t of ['campaign', 'skirmish', 'how']) $('tab-' + t).hidden = t !== b.dataset.tab;
  };
});

function showBrief(m: Mission) {
  $('end').hidden = true;
  $('brief').hidden = false;
  $('brief-icon').textContent = m.icon;
  $('brief-title').textContent = `${MISSIONS.indexOf(m) + 1}. ${m.title}`;
  $('brief-story').innerHTML = m.story.map((p) => `<p>${p}</p>`).join('');
  $('brief-goal').textContent = '🎯 ' + m.goal;
  $('brief-go').onclick = () => { unlock(); startGame(newMission(m, camp.heroXp), { kind: 'mission', m }); };
  $('brief-back').onclick = () => { $('brief').hidden = true; if (s) toMenu(); };
}

$('sk-play').addEventListener('click', () => {
  unlock();
  const o = { ...sk, seed: Math.floor(Math.random() * 1e9) };
  startGame(newSkirmish(o), { kind: 'skirmish', o });
});

renderMenu();
requestAnimationFrame(frame);

if (location.search.includes('debug')) {
  (window as unknown as Record<string, unknown>).nova = {
    get s() { return s; }, view, advance, centerOn, pick,
    reveal() { if (s) s.revealAll = !s.revealAll; },
    rad, cmdsFor, sim, R,
  };
}
