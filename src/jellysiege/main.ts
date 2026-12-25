// Jelly Siege: the menu, the controls, the tower guide, the map editor and the game loop.
import { moveMap } from './hands';
import {
  canTier, CROSS_TIER, DIFF, JELLY, rbe, MAPS, MODE_IDS, MODES, statLine, statsFor, TARGETS, THEME_IDS, THEMES, TOWER, TOWERS, WIN_ROUND,
  type Difficulty, type JellyId, type MapDef, type Mode, type Pt, type Role, type Target, type TowerId,
} from './data';
import { decode, deleteDraft, encode, loadDrafts, newId, problems, saveDraft, snap, toMap, type Draft } from './mapkit';
import {
  COMBOS, CURSES, dailyFor, JAM_MAX, PERKS, RELICS, SPELL_IDS, SPELLS, SPOON_R, streak, TOFFEE_R, todayKey, WEATHER, WEATHER_PICKS, CARD_EVERY,
  type Card, type SpellId, type WeatherPick,
} from './extras';
import { JAM_ICON, View, type Aim, type Ghost, type Quality } from './render';
import { firstRound } from './rounds';
import {
  allowed, canCast, cast, chooseCard, choosePerk, collect, DT, load, newGame, perkOffer, place, placeProblem, pointAt, save, sell, sellValue, spellWait,
  startRound, step, towerCost, upgrade, upgradeCost, type GameOpts, type Saved, type State, type Tower,
} from './sim';
import { isMuted, setMuted, sfx, unlock } from './sound';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const SAVE_KEY = 'jellysiege.save';
const BEST_KEY = 'jellysiege.best';

// ── The picture ────────────────────────────────────────────────

const GFX_KEY = 'jellysiege.gfx';
const GFX: Record<Quality, string> = { low: 'Low', medium: 'Medium', high: 'High' };
const chosen = localStorage.getItem(GFX_KEY) as Quality | null;
let gfx: Quality = chosen && chosen in GFX ? chosen : matchMedia('(pointer: coarse)').matches ? 'medium' : 'high';
const view = new View($<HTMLCanvasElement>('view'), $<HTMLCanvasElement>('over'), gfx);
view.setQuality(gfx);
view.stage.auto = !chosen;
view.stage.onQuality = (q) => {
  gfx = q;
  view.relens();
  showGfx();
};
function setGfx(q: Quality): void {
  gfx = q;
  localStorage.setItem(GFX_KEY, q);
  view.stage.auto = false;
  view.setQuality(q);
  showGfx();
}
const gfxHtml = () => `<div class="gfx"><span>Graphics</span>${(Object.keys(GFX) as Quality[]).map((q) => `<button data-gfx="${q}" class="${q === gfx ? 'on' : ''}">${GFX[q]}</button>`).join('')}</div>`;
const showGfx = () => document.querySelectorAll<HTMLElement>('[data-gfx]').forEach((b) => b.classList.toggle('on', b.dataset.gfx === gfx));
document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest?.<HTMLElement>('[data-gfx]');
  if (b) setGfx(b.dataset.gfx as Quality);
});
const pic = (id: TowerId, cls = 'pic') => `<img class="${cls}" src="${view.towerPicture(id)}" alt="" draggable="false">`;

/** Where the picture goes. Beside the map the side panel is glass, so the land carries on underneath it. */
function layout(): void {
  const all = { x: 0, y: 0, w: innerWidth, h: innerHeight };
  const board = !$('game').hidden ? $('board') : !$('editor').hidden ? $('ed-board') : null;
  if (!board) return view.resize(all, all);
  const b = board.getBoundingClientRect();
  const tall = innerHeight > innerWidth;
  const top = tall ? 26 : Math.min(48, b.height * 0.09);
  view.resize(tall ? { x: b.left, y: b.top, w: b.width, h: b.height } : all, { x: b.left, y: b.top + top, w: b.width, h: b.height - top - (tall ? 2 : 10) });
}

// ── Dialogs ────────────────────────────────────────────────────

type Btn = [string, () => void];
function showDialog(title: string, html: string, buttons: Btn[], wide = false): HTMLElement {
  const d = $('dialog');
  d.innerHTML = `<div class="dlg${wide ? ' wide' : ''}"><h2>${title}</h2><div class="dlg-body">${html}</div><div class="dlg-btns">${buttons
    .map(([l], i) => `<button class="btn${i ? ' alt' : ''}">${l}</button>`).join('')}</div></div>`;
  d.querySelectorAll<HTMLButtonElement>('.dlg-btns button').forEach((b, i) => (b.onclick = buttons[i][1]));
  d.hidden = false;
  return d;
}
const closeDialog = () => {
  $('dialog').hidden = true;
};
$('dialog').addEventListener('pointerdown', (e) => {
  if (e.target === $('dialog') && !inGameOver) closeDialog();
});

// ── Tower guide ────────────────────────────────────────────────

const ROLE_NAME: Record<Role, string> = { attack: 'Attack', support: 'Support', money: 'Money' };

function towerInfoHtml(id: TowerId, t?: Tower, game?: State): string {
  const def = TOWER[id];
  const stats = t ? t.eff : statsFor(id, [0, 0]);
  const price = (c: number) => (game ? Math.round((c * DIFF[game.diff].costMul) / 5) * 5 : c);
  const path = (p: 0 | 1) => def.paths[p]
    .map((u, i) => {
      const owned = t && i < t.lv[p];
      const next = t && i === t.lv[p];
      const locked = t && next && canTier(t.lv, p) === 'locked';
      return `<li class="${owned ? 'got' : ''}${next ? ' next' : ''}${locked ? ' locked' : ''}">
        <span class="tier">${i + 1}</span><div><b>${u.name}</b> <em>💰${price(u.cost)}</em><br><small>${u.desc}</small></div>${owned ? '<span class="ok">✓</span>' : locked ? '<span class="ok">🔒</span>' : ''}</li>`;
    })
    .join('');
  return `<div class="info">
    <div class="info-head"><span class="info-icon">${pic(id)}</span><div><b>${def.name}</b><small>${ROLE_NAME[def.role]} · 💰${price(def.cost)}</small></div></div>
    <p>${def.desc}</p>
    <p class="stats">${statLine(id, stats).map((x) => `<span>${x}</span>`).join('')}</p>
    <div class="paths">
      <div><h3 class="p0">Path 1</h3><ol>${path(0)}</ol></div>
      <div><h3 class="p1">Path 2</h3><ol>${path(1)}</ol></div>
    </div>
    <p class="note">Each tower can take one path all the way to tier 4, and the other up to tier ${CROSS_TIER}.</p>
  </div>`;
}

function showTowerInfo(id: TowerId, t?: Tower, back?: () => void): void {
  const game = $('game').hidden ? undefined : s;
  showDialog(TOWER[id].name, towerInfoHtml(id, t, game), back ? [['Back', back], ['Close', closeDialog]] : [['Close', closeDialog]], true);
}

type GuideTab = 'towers' | 'jellies' | 'combos' | 'extras' | 'modes';
const COMBO_KEY = 'jellysiege.combos';
const comboBook = (): string[] => JSON.parse(localStorage.getItem(COMBO_KEY) ?? '[]');
function showGuide(tab: GuideTab = 'towers'): void {
  const tabs = `<div class="tabs">${(['towers', 'jellies', 'combos', 'extras', 'modes'] as const)
    .map((x) => `<button data-tab="${x}" class="${x === tab ? 'on' : ''}">${x === 'extras' ? 'Spells & more' : x[0].toUpperCase() + x.slice(1)}</button>`).join('')}</div>`;
  let body = '';
  if (tab === 'towers') {
    body = (['attack', 'support', 'money'] as Role[])
      .map((r) => `<h3>${ROLE_NAME[r]}</h3><div class="guide-list">${TOWERS.filter((t) => t.role === r)
        .map((t) => `<button class="guide-item" data-tower="${t.id}"><span class="gi-icon">${pic(t.id)}</span><span><b>${t.name}</b> <em>💰${t.cost}</em><br><small>${t.desc}</small></span></button>`)
        .join('')}</div>`)
      .join('');
  } else if (tab === 'jellies') {
    body = `<p class="note">Each hit knocks a layer off. The jelly underneath is a different colour and usually quicker. If a jelly gets through, you lose a life for every layer left in it.</p>
      <div class="jelly-list">${(Object.keys(JELLY) as JellyId[]).map(jellyCard).join('')}</div>`;
  } else if (tab === 'combos') {
    const book = comboBook();
    body = `<p class="note">Put two of the right towers side by side and they help each other: a gold line joins them. You've found ${book.length} of ${COMBOS.length}.</p>
      <div class="guide-list">${COMBOS.map((c) => book.includes(c.id)
        ? `<div class="guide-item"><span class="gi-icon">${pic(c.a)}${pic(c.b)}</span><span><b>${c.icon} ${c.name}</b><br><small>${TOWER[c.a].name} + ${TOWER[c.b].name}. ${c.desc}</small></span></div>`
        : `<div class="guide-item locked"><span class="gi-icon">${pic(c.a)}❔</span><span><b>???</b><br><small>Try putting a ${TOWER[c.a].name} right next to another tower.</small></span></div>`).join('')}</div>`;
  } else if (tab === 'extras') {
    body = `<h3>${JAM_ICON} Jam and spells</h3><p class="note">Popped jellies sometimes drop a jar of jam (tap it), bosses drop three, and you get 1 at the end of every round. Spend jam on spells with the buttons at the bottom left of the map (keys Q, W, E).</p>
      <div class="guide-list">${SPELL_IDS.map((id) => `<div class="guide-item"><span class="gi-icon">${SPELLS[id].icon}</span><span><b>${SPELLS[id].name}</b> <em>${SPELLS[id].cost} ${JAM_ICON}</em><br><small>${SPELLS[id].desc} Ready again after ${SPELLS[id].cd} seconds.</small></span></div>`).join('')}</div>
      <h3>⭐ Stars and perks</h3><p class="note">Attack towers earn a star at 150, 600 and 2000 pops; money towers at 400, 1500 and 5000 coins. Each star lets you pick one of two perks: tap the tower when it shows a <b>!</b>.</p>
      <div class="guide-list">${(Object.keys(PERKS) as (keyof typeof PERKS)[]).map((k) => `<div class="guide-item"><span class="gi-icon">${PERKS[k].icon}</span><span><b>${PERKS[k].name}</b> <small>(${PERKS[k].role})</small><br><small>${PERKS[k].desc}</small></span></div>`).join('')}</div>
      <h3>🍮 Jelly tricks</h3><p class="note">Jellies of the same kind squashed together for a moment (often in a frost cloud) merge into the next jelly up. Popped jellies sometimes leave a splash of goo that speeds up the next ones over it. The Big Wobbler dives under the path, and the Jelly King calls guards and freezes your best tower.</p>
      <h3>🌦️ Weather</h3><div class="guide-list">${(Object.keys(WEATHER) as (keyof typeof WEATHER)[]).map((w) => `<div class="guide-item"><span class="gi-icon">${WEATHER[w].icon}</span><span><b>${WEATHER[w].name}</b><br><small>${WEATHER[w].about}</small></span></div>`).join('')}
        <div class="guide-item"><span class="gi-icon">🔄</span><span><b>Changing</b><br><small>The weather changes every 5 rounds.</small></span></div></div>
      <h3>🍓 Jam Run relics</h3><div class="guide-list">${(Object.keys(RELICS) as (keyof typeof RELICS)[]).map((r) => `<div class="guide-item"><span class="gi-icon">${RELICS[r].icon}</span><span><b>${RELICS[r].name}</b><br><small>${RELICS[r].desc}</small></span></div>`).join('')}</div>
      <h3>💀 Jam Run curses</h3><p class="note">Curses pay a pile of coins straight away, but stay for the whole run.</p><div class="guide-list">${(Object.keys(CURSES) as (keyof typeof CURSES)[]).map((c) => `<div class="guide-item"><span class="gi-icon">${CURSES[c].icon}</span><span><b>${CURSES[c].name}</b><br><small>${CURSES[c].desc}</small></span></div>`).join('')}</div>`;
  } else {
    body = `<div class="guide-list">${MODE_IDS.map((m) => `<div class="guide-item"><span><b>${MODES[m].name}</b><br><small>${MODES[m].about}</small></span></div>`).join('')}
      <div class="guide-item"><span><b>📅 Daily Jelly</b><br><small>One map, mode and weather a day, the same for everyone, with rounds of their own. Keep a streak going!</small></span></div>
      <div class="guide-item"><span><b>Difficulty</b><br><small>Easy: 150 lives, 15% cheaper. Normal: 100 lives. Hard: 40 lives, 15% dearer.</small></span></div></div>`;
  }
  const d = showDialog('Guide', tabs + body, [['Close', closeDialog]], true);
  d.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => (b.onclick = () => showGuide(b.dataset.tab as GuideTab)));
  d.querySelectorAll<HTMLButtonElement>('[data-tower]').forEach((b) => (b.onclick = () => showTowerInfo(b.dataset.tower as TowerId, undefined, () => showGuide('towers'))));
}
$('guide').onclick = () => showGuide();

const SPEED_WORD = (v: number) => (v < 40 ? 'very slow' : v < 80 ? 'slow' : v < 110 ? 'steady' : v < 150 ? 'quick' : 'very fast');
function jellyCard(k: JellyId): string {
  const j = JELLY[k];
  const first = firstRound(k);
  const kids = j.children.length
    ? Object.entries(j.children.reduce<Record<string, number>>((a, c) => ((a[c] = (a[c] ?? 0) + 1), a), {}))
        .map(([c, n]) => `${n > 1 ? `${n} ` : ''}${JELLY[c as JellyId].name}${n > 1 ? 's' : ''}`).join(' and ')
    : 'nothing: it is gone';
  const tags = [
    `<span>${SPEED_WORD(j.speed)} (${j.speed})</span>`,
    j.big ? `<span>${j.hp} health</span>` : '',
    `<span>${rbe(k)} ${rbe(k) === 1 ? 'life' : 'lives'} if it gets through</span>`,
    j.armored ? '<span class="warn">needs iron-breaking</span>' : '',
    first ? `<span>from round ${first}</span>` : '',
  ].join('');
  return `<div class="jelly-card"><img src="${view.jellyPicture(k)}" alt="" width="64" height="64" />
    <div><b>${j.name}</b><p class="stats">${tags}</p><small>${j.about}</small><br><small class="pops">Pops into: ${kids}.</small></div></div>`;
}

// ── Menu ───────────────────────────────────────────────────────

let pickedMap = MAPS[0].id;
let pickedDiff: Difficulty = 'normal';
let pickedMode: Mode = 'standard';
let pickedWeather: WeatherPick = 'clear';
const DAILY_KEY = 'jellysiege.daily';
const dailyPlayed = (): Record<string, number> => JSON.parse(localStorage.getItem(DAILY_KEY) ?? '{}');
function noteDaily(st: State, start = false): void {
  if (!st.daily) return;
  const d = dailyPlayed();
  d[st.daily] = Math.max(d[st.daily] ?? 0, start ? 0 : st.round - 1);
  localStorage.setItem(DAILY_KEY, JSON.stringify(d));
}
const newSeed = () => 1 + Math.floor(Math.random() * 99999);
/** The same kind of game again: same map and settings (and the same day's seed). */
const optsOf = (st: State): GameOpts => ({ weather: st.weatherPick, seed: st.daily ? st.seed : st.mode === 'run' ? newSeed() : 0, daily: st.daily });
const again = (st: State) => newGame(st.map, st.diff, st.mode, optsOf(st));

const bestKey = (map: string, diff: Difficulty, mode: Mode) => `${map}.${diff}${mode === 'standard' ? '' : '.' + mode}`;
const best = (): Record<string, number> => JSON.parse(localStorage.getItem(BEST_KEY) ?? '{}');
function noteBest(st: State): void {
  if (st.daily) return noteDaily(st);
  const b = best();
  const k = bestKey(st.map.id, st.diff, st.mode);
  const reached = st.round - 1;
  if (reached > (b[k] ?? 0)) {
    b[k] = reached;
    localStorage.setItem(BEST_KEY, JSON.stringify(b));
  }
}
const allMaps = (): MapDef[] => [...MAPS, ...loadDrafts().map(toMap).filter((m) => m.paths.length)];
function savedGame(): Saved | null {
  try {
    const d = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null') as Saved | null;
    return d && (MAPS.some((m) => m.id === d.map) || d.mapDef) ? d : null;
  } catch {
    return null;
  }
}

const thumbs: [HTMLCanvasElement, MapDef][] = []; // map pictures still to draw
function showMenu(): void {
  $('menu').hidden = false;
  $('game').hidden = true;
  $('editor').hidden = true;
  closeDialog();
  running = false;
  testing = null;
  layout();
  const b = best();
  const maps = allMaps();
  if (!maps.some((m) => m.id === pickedMap)) pickedMap = MAPS[0].id;
  thumbs.length = 0;
  $('maps').innerHTML = maps.map((m) => {
    const scores = (['easy', 'normal', 'hard'] as Difficulty[])
      .map((d) => {
        const v = b[bestKey(m.id, d, 'standard')];
        return `${DIFF[d].name[0]}: ${v ? (v >= WIN_ROUND ? '👑' : '') + v : '–'}`;
      })
      .join(' · ');
    return `<div class="map-card${m.id === pickedMap ? ' on' : ''}" data-map="${m.id}" role="button" tabindex="0">
      <canvas width="400" height="240"></canvas>
      <span class="map-name">${esc(m.name)} <small class="lvl lvl-${m.level}">${m.level}${m.paths.length > 1 ? ' · 2 paths' : ''}</small></span>
      <span class="map-best">${scores}</span>
      ${m.custom ? `<button class="edit" data-edit="${m.id}" title="Edit this map">✏️</button>` : ''}
    </div>`;
  }).join('') + `<button class="map-card new-map" id="new-map"><span class="plus">＋</span><span class="map-name">New map</span><span class="map-best">Draw your own path</span></button>`;
  $('maps').querySelectorAll<HTMLElement>('.map-card[data-map]').forEach((el) => {
    const m = maps.find((x) => x.id === el.dataset.map)!;
    thumbs.push([el.querySelector('canvas')!, m]);
    el.onclick = (e) => {
      const edit = (e.target as HTMLElement).closest<HTMLElement>('[data-edit]');
      if (edit) {
        const d = loadDrafts().find((x) => x.id === edit.dataset.edit);
        if (d) openEditor(d);
        return;
      }
      pickedMap = m.id;
      showMenu();
    };
  });
  $('new-map').onclick = () => openEditor({ id: newId(), name: 'My map', theme: 'meadow', paths: [[]] });
  $('diffs').innerHTML = (['easy', 'normal', 'hard'] as Difficulty[])
    .map((d) => `<button class="diff${d === pickedDiff ? ' on' : ''}" data-d="${d}">${DIFF[d].name}<small>${DIFF[d].lives} lives</small></button>`)
    .join('');
  $('diffs').querySelectorAll<HTMLButtonElement>('.diff').forEach((el) => {
    el.onclick = () => {
      pickedDiff = el.dataset.d as Difficulty;
      showMenu();
    };
  });
  $('modes').innerHTML = MODE_IDS.map((m) => `<button class="chip${m === pickedMode ? ' on' : ''}" data-m="${m}">${MODES[m].name}</button>`).join('');
  $('modes').querySelectorAll<HTMLButtonElement>('.chip').forEach((el) => {
    el.onclick = () => {
      pickedMode = el.dataset.m as Mode;
      showMenu();
    };
  });
  $('mode-about').textContent = MODES[pickedMode].about;
  $('weathers').innerHTML = WEATHER_PICKS.map((w) => `<button class="chip${w === pickedWeather ? ' on' : ''}" data-w="${w}">${w === 'changing' ? '🔄 Changing' : `${WEATHER[w].icon} ${WEATHER[w].name}`}</button>`).join('');
  $('weathers').querySelectorAll<HTMLButtonElement>('.chip').forEach((el) => {
    el.onclick = () => {
      pickedWeather = el.dataset.w as WeatherPick;
      showMenu();
    };
  });
  $('weather-about').textContent = pickedWeather === 'changing' ? 'A new kind of weather every 5 rounds.' : WEATHER[pickedWeather].about;
  $('gfx').innerHTML = gfxHtml();
  const today = dailyFor(todayKey());
  const played = dailyPlayed();
  const dm = MAPS.find((m) => m.id === today.map)!;
  const wName = today.weather === 'changing' ? '🔄 Changing weather' : `${WEATHER[today.weather].icon} ${WEATHER[today.weather].name}`;
  const st = streak(played);
  $('daily').innerHTML = `<div><b>📅 Daily Jelly</b><small>${esc(dm.name)} · ${MODES[today.mode].name} · ${wName}</small>
    <small>${played[today.date] !== undefined ? `Best today: round ${played[today.date]}` : 'Not played yet today'}${st ? ` · 🔥 ${st} day${st > 1 ? 's' : ''} in a row` : ''}</small></div>
    <button class="btn alt small" id="daily-go">Play today's</button>`;
  $('daily-go').onclick = () => {
    unlock();
    localStorage.removeItem(SAVE_KEY);
    const g = newGame(dm, 'normal', today.mode, { seed: today.seed, weather: today.weather, daily: today.date });
    noteDaily(g, true);
    startGame(g);
  };
  const sv = savedGame();
  const cont = $<HTMLButtonElement>('continue');
  cont.hidden = !sv;
  if (sv) {
    const name = MAPS.find((m) => m.id === sv.map)?.name ?? sv.mapDef?.name ?? 'map';
    cont.textContent = `Continue${sv.daily ? ' the Daily' : sv.mode === 'run' ? ' the Jam Run' : ''}: ${name}, round ${sv.round}`;
  }
}

$('play').onclick = () => {
  unlock();
  const map = allMaps().find((m) => m.id === pickedMap) ?? MAPS[0];
  localStorage.removeItem(SAVE_KEY);
  startGame(newGame(map, pickedDiff, pickedMode, { weather: pickedWeather, seed: pickedMode === 'run' ? newSeed() : 0 }));
};
$('continue').onclick = () => {
  unlock();
  const sv = savedGame();
  if (sv) startGame(load(sv));
};
$('import').onclick = () => importCode();

function importCode(): void {
  const d = showDialog('Import a map', `<p>Paste a map code (it starts with <code>JS1.</code>).</p><textarea id="code-in" rows="4" spellcheck="false"></textarea><p class="err" id="code-err"></p>`, [
    ['Load it', () => {
      const got = decode(($('code-in') as HTMLTextAreaElement).value);
      if (!got) {
        $('code-err').textContent = "That code didn't work. Check it was copied in full.";
        return;
      }
      saveDraft(got);
      pickedMap = got.id;
      openEditor(got);
    }],
    ['Cancel', closeDialog],
  ]);
  (d.querySelector('textarea') as HTMLTextAreaElement).focus();
}

// ── Game ───────────────────────────────────────────────────────

let s: State = newGame(MAPS[0], 'normal');
let running = false;
let paused = false;
let speed = 1;
let acc = 0;
let lastFrame = 0;
let placing: TowerId | null = null;
let ghost: Ghost | null = null;
let sel: Tower | null = null;
let autoStart = localStorage.getItem('jellysiege.auto') === '1';
let autoTimer = 0;
let testing: Draft | null = null; // playing a map from the editor
let inGameOver = false;
let aiming: SpellId | null = null;
let aim: Aim | null = null;

function startGame(state: State): void {
  s = state;
  // Fresh dice each game; a daily game keeps the day's, so everyone plays the same one.
  if (!s.daily) s.rng = (Math.random() * 2 ** 32) >>> 0;
  $('menu').hidden = true;
  $('editor').hidden = true;
  $('game').hidden = false;
  closeDialog();
  inGameOver = false;
  paused = false;
  speed = 1;
  placing = null;
  ghost = null;
  sel = null;
  aiming = null;
  aim = null;
  spellKey = '';
  demo = null;
  layout();
  wholeMap();
  view.clearFx();
  renderPanel();
  updateHud();
  if (s.run?.offer) showCards();
  running = true;
  acc = 0;
}

// ── Behind the menu ────────────────────────────────────────────

/** A battle that plays itself on the map you picked. */
let demo: State | null = null;
let demoAcc = 0;
let demoT = 0;
function startDemo(map: MapDef): State {
  const g = newGame(map, 'easy', 'standard', { weather: pickedWeather === 'changing' ? 'clear' : pickedWeather });
  g.lives = 1e9;
  g.cash = 1e9;
  const kinds: TowerId[] = ['frog', 'dragon', 'orb', 'crab', 'tree', 'frost', 'roo', 'owl', 'cactus', 'bee', 'hamster', 'snail', 'turtle', 'piggy'];
  let n = 0;
  for (let ring = 40; ring <= 80 && n < kinds.length; ring += 20)
    for (let d = 180; d < g.paths[0].len - 60 && n < kinds.length; d += 130) {
      const p = pointAt(g.paths[0], d);
      const q = pointAt(g.paths[0], d + 6);
      const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      const side = (n % 2 ? 1 : -1) * (ring + 3);
      const x = p.x - ((q.y - p.y) / l) * side;
      const y = p.y + ((q.x - p.x) / l) * side;
      if (placeProblem(g, kinds[n], x, y)) continue;
      const t = place(g, kinds[n], x, y);
      if (t) for (let i = 0; i < n % 3; i++) upgrade(g, t, (n % 2) as 0 | 1);
      n++;
    }
  g.round = 9;
  g.events.length = 0;
  return g;
}
function drawDemo(real: number): void {
  const map = allMaps().find((m) => m.id === pickedMap) ?? MAPS[0];
  const next = thumbs.shift();
  if (next) next[0].getContext('2d')!.drawImage(view.thumb(next[1]), 0, 0);
  if (!demo || demo.map.id !== map.id || demo.lost) {
    demo = startDemo(map);
    view.clearFx();
  }
  const g = demo;
  if (pickedWeather !== 'changing') g.weather = g.weatherPick = pickedWeather;
  demoT += real;
  for (demoAcc += Math.min(real, 0.05); demoAcc >= DT; demoAcc -= DT) {
    if (!g.inRound) {
      if (g.round > 18) g.round = 9;
      startRound(g);
    }
    step(g);
    for (const c of [...g.coins]) if (c.age > 3) collect(g, c.x, c.y);
    for (const ev of g.events) if (ev.e !== 'coin') view.take(ev);
    g.events.length = 0;
  }
  view.draw(g, Math.min(real, 0.05), real, null, null, null, 40 + demoT);
}

function frame(now: number): void {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, Math.max(0, (now - lastFrame) / 1000));
  lastFrame = now;
  if (!running) {
    if (!$('editor').hidden) view.drawEditor(toMap(draft), draft.paths, edPath, edHover, dt);
    else if (!$('menu').hidden) drawDemo(dt);
    return;
  }
  const live = !paused && $('dialog').hidden;
  if (live) {
    acc += dt * speed;
    let n = 0;
    while (acc >= DT && n++ < 40) {
      step(s);
      acc -= DT;
      handleEvents();
    }
    if (acc > DT) acc = 0;
    if (autoTimer > 0 && (autoTimer -= dt) <= 0 && !s.inRound && !s.lost) begin();
  }
  view.draw(s, live ? dt * speed : 0, dt, sel, ghost, aim);
  updateHud();
  updateSpells();
}

function handleEvents(): void {
  for (const ev of s.events) {
    view.take(ev);
    switch (ev.e) {
      case 'pop':
        sfx.pop(ev.big);
        break;
      case 'clang':
        sfx.clang();
        break;
      case 'boom':
        sfx.boom();
        break;
      case 'zap':
        sfx.zap();
        break;
      case 'snipe':
        sfx.snipe();
        break;
      case 'frost':
        sfx.frost();
        break;
      case 'flame':
        sfx.flame();
        break;
      case 'coin':
        if (ev.jam) sfx.jam();
        else sfx.coin();
        break;
      case 'reflect':
        sfx.clang();
        break;
      case 'gum':
        sfx.gum();
        break;
      case 'merge':
        sfx.squish();
        break;
      case 'dive':
        sfx.dive();
        break;
      case 'kingFreeze':
        sfx.frost();
        showNews('👑', 'The Jelly King froze a tower!', `Your ${TOWER[ev.tower].name} is frozen for 6 seconds.`);
        break;
      case 'guards':
        sfx.leak();
        break;
      case 'combo': {
        sfx.combo();
        const book = comboBook();
        if (!book.includes(ev.id)) {
          book.push(ev.id);
          localStorage.setItem(COMBO_KEY, JSON.stringify(book));
          const c = COMBOS.find((x) => x.id === ev.id)!;
          showNews(c.icon, `New combo: ${c.name}!`, c.desc, 'combos');
        }
        if (sel) renderPanel();
        break;
      }
      case 'star':
        sfx.star();
        if (sel === ev.tower) renderPanel();
        break;
      case 'weather':
        showNews(WEATHER[ev.weather].icon, `The weather changed: ${WEATHER[ev.weather].name}`, WEATHER[ev.weather].about, 'extras');
        break;
      case 'spell':
        sfx.spell();
        break;
      case 'cards':
        showCards();
        break;
      case 'shoot':
        if (ev.tower === 'frog' || ev.tower === 'cactus' || ev.tower === 'roo') sfx.spit();
        break;
      case 'leak':
        sfx.leak();
        break;
      case 'roundEnd':
        sfx.roundEnd();
        view.floatText(500, 300, `Round ${ev.round} done  +💰${ev.bonus}`);
        if (!testing) {
          localStorage.setItem(SAVE_KEY, JSON.stringify(save(s)));
          noteBest(s);
        }
        renderPanel();
        if (autoStart && ev.round !== WIN_ROUND) autoTimer = 0.8;
        break;
      case 'win':
        sfx.win();
        showDialog('👑 You beat the Jelly King!', `<p>${esc(s.map.name)} on ${DIFF[s.diff].name} (${MODES[s.mode].name}), with ${s.lives} lives left. Keep going in freeplay to see how far you can get.</p>`, [
          ['Keep playing', closeDialog],
          [testing ? 'Back to editor' : 'Menu', exitGame],
        ]);
        break;
      case 'lose':
        sfx.lose();
        if (!testing) {
          localStorage.removeItem(SAVE_KEY);
          noteBest(s);
        }
        inGameOver = true;
        showDialog('The jellies got through!', `<p>You made it to round ${s.round} on ${esc(s.map.name)}${s.daily ? " in today's Daily Jelly" : s.mode === 'run' ? ' on your Jam Run' : ''}.</p>`, [
          ['Try again', () => startGame(again(s))],
          [testing ? 'Back to editor' : 'Menu', exitGame],
        ]);
        break;
    }
  }
  s.events.length = 0;
}

function exitGame(): void {
  inGameOver = false;
  if (testing) {
    const d = testing;
    running = false;
    openEditor(d, true);
  } else showMenu();
}

function begin(): void {
  if (startRound(s)) {
    sfx.start();
    autoTimer = 0;
    announceNew();
  }
}

/** The first time a kind of jelly turns up, say what it is. */
function announceNew(): void {
  const seen = new Set<string>(JSON.parse(localStorage.getItem('jellysiege.seen') ?? '[]'));
  const fresh = [...new Set(s.queue.map((q) => q.kind))].filter((k) => !seen.has(k));
  if (!fresh.length) return;
  for (const k of fresh) seen.add(k);
  localStorage.setItem('jellysiege.seen', JSON.stringify([...seen]));
  if (s.round === 1) return; // Lime and Orange: nothing to warn about yet
  const k = fresh[fresh.length - 1];
  showNews(`<img src="${view.jellyPicture(k)}" alt="" />`, `New jelly: ${JELLY[k].name}`, JELLY[k].about, 'jellies');
}
let newsTimer = 0;
/** A banner across the top of the map. Tap it to open that part of the guide. */
function showNews(pic: string, title: string, text: string, tab: GuideTab | null = null): void {
  const el = $('news');
  el.innerHTML = `${pic.startsWith('<') ? pic : `<span class="news-icon">${pic}</span>`}<span><b>${esc(title)}</b><small>${esc(text)}</small></span>${tab ? '<em>ⓘ</em>' : ''}`;
  el.hidden = false;
  el.onclick = () => {
    el.hidden = true;
    if (tab) showGuide(tab);
  };
  clearTimeout(newsTimer);
  newsTimer = window.setTimeout(() => (el.hidden = true), 7000);
}

// ── Jam Run cards ──────────────────────────────────────────────

function cardHtml(c: Card): string {
  if (c.kind === 'tower') {
    const t = TOWER[c.id];
    return `<span class="card-kind">New tower</span><span class="card-icon">${pic(t.id)}</span><b>${t.name}</b><small>${t.desc}</small>`;
  }
  if (c.kind === 'relic') return `<span class="card-kind">Relic</span><span class="card-icon">${RELICS[c.id].icon}</span><b>${RELICS[c.id].name}</b><small>${RELICS[c.id].desc}</small>`;
  return `<span class="card-kind curse">Curse · +💰${c.pay}</span><span class="card-icon">${CURSES[c.id].icon}</span><b>${CURSES[c.id].name}</b><small>${CURSES[c.id].desc} Pays 💰${c.pay} now.</small>`;
}
function showCards(): void {
  const offer = s.run?.offer;
  if (!offer) return;
  inGameOver = true; // a choice has to be made
  const d = showDialog('🍓 Pick a card', `<p>Round ${s.round - 1} done. Choose one to take with you.</p><div class="cards">${offer
    .map((c, i) => `<button class="card card-${c.kind}" data-card="${i}">${cardHtml(c)}</button>`).join('')}</div>${runSummary()}`, [], true);
  d.querySelectorAll<HTMLButtonElement>('[data-card]').forEach((b) => (b.onclick = () => {
    const c = chooseCard(s, Number(b.dataset.card));
    if (!c) return;
    inGameOver = false;
    sfx.upgrade();
    closeDialog();
    renderPanel();
    if (!testing) localStorage.setItem(SAVE_KEY, JSON.stringify(save(s)));
    if (autoStart) autoTimer = 0.8;
  }));
}
function runSummary(): string {
  const r = s.run;
  if (!r) return '';
  const chips = [
    ...r.pool.map((t) => `<span title="${esc(TOWER[t].name)}">${pic(t)}</span>`),
    ...r.relics.map((x) => `<span title="${esc(RELICS[x].name)}: ${esc(RELICS[x].desc)}">${RELICS[x].icon}</span>`),
    ...r.curses.map((x) => `<span class="curse" title="${esc(CURSES[x].name)}: ${esc(CURSES[x].desc)}">${CURSES[x].icon}</span>`),
  ];
  return `<p class="run-sum">Your run so far: ${chips.join('')}</p>`;
}

// ── HUD ────────────────────────────────────────────────────────

let shownCash = -1;
function updateHud(): void {
  $('lives').textContent = `❤️ ${s.lives}`;
  $('cash').textContent = `💰 ${s.cash}`;
  $('round').textContent = `Round ${s.round}${s.round <= WIN_ROUND ? ` / ${WIN_ROUND}` : ''}${s.weather !== 'clear' ? ` ${WEATHER[s.weather].icon}` : ''}`;
  const go = $<HTMLButtonElement>('go');
  go.hidden = s.inRound || s.lost || !!s.run?.offer;
  go.textContent = `▶ Round ${s.round}`;
  $('speed').textContent = `${speed}×`;
  $('pause').textContent = paused ? '▶' : '⏸';
  $('paused').hidden = !paused;
  $('mute').textContent = isMuted() ? '🔇' : '🔊';
  if (s.cash !== shownCash) {
    shownCash = s.cash;
    refreshAfford();
  }
}

$('go').onclick = () => {
  unlock();
  begin();
};
$<HTMLInputElement>('auto').checked = autoStart;
$<HTMLInputElement>('auto').onchange = (e) => {
  autoStart = (e.target as HTMLInputElement).checked;
  localStorage.setItem('jellysiege.auto', autoStart ? '1' : '0');
};
const SPEEDS = [1, 2, 3, 5, 10];
const cycleSpeed = () => {
  speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
};
$('speed').onclick = cycleSpeed;
$('pause').onclick = () => {
  paused = !paused;
};
$('mute').onclick = () => {
  unlock();
  setMuted(!isMuted());
};
$('quit').onclick = () => {
  const btns: Btn[] = [
    ['Keep playing', closeDialog],
    ['Guide', () => showGuide()],
    ['Restart', () => startGame(again(s))],
    [testing ? 'Back to editor' : 'Menu', exitGame],
  ];
  showDialog('Paused', `<p>${esc(s.map.name)} · ${DIFF[s.diff].name} · ${MODES[s.mode].name} · ${WEATHER[s.weather].icon} ${WEATHER[s.weather].name}${s.daily ? ' · 📅 Daily' : ''}</p>${runSummary()}<p>${testing ? 'Test games are not saved.' : 'Your game is saved at the end of each round.'}</p>${gfxHtml()}`, btns);
};

// ── Spells ─────────────────────────────────────────────────────

let spellKey = '';
function updateSpells(): void {
  const key = `${s.jam}|${s.inRound}|${aiming}|${SPELL_IDS.map((id) => Math.ceil(spellWait(s, id))).join(',')}`;
  if (key === spellKey) return;
  spellKey = key;
  $('spells').innerHTML = `<span class="jam" title="Jam: tap the jars that pop out of jellies">${JAM_ICON} ${s.jam}<small>/${JAM_MAX}</small></span>${SPELL_IDS.map((id, i) => {
    const sp = SPELLS[id];
    const wait = Math.ceil(spellWait(s, id));
    const ok = canCast(s, id);
    return `<button class="spell${ok ? '' : ' off'}${aiming === id ? ' on' : ''}" data-spell="${id}" title="${esc(sp.name)}: ${esc(sp.desc)} (${'QWE'[i]})">
      <span>${sp.icon}</span><em>${sp.cost}${JAM_ICON}</em>${wait ? `<i>${wait}</i>` : ''}</button>`;
  }).join('')}`;
  $('spells').querySelectorAll<HTMLButtonElement>('[data-spell]').forEach((b) => (b.onclick = () => useSpell(b.dataset.spell as SpellId)));
}
function useSpell(id: SpellId): void {
  unlock();
  if (aiming === id) {
    aiming = null;
    aim = null;
    spellKey = '';
    return;
  }
  if (!canCast(s, id)) {
    sfx.nope();
    const sp = SPELLS[id];
    const why = !s.inRound ? 'Spells work during a round.' : s.jam < sp.cost ? `${sp.name} needs ${sp.cost} jam.` : `${sp.name} is ready in ${Math.ceil(spellWait(s, id))}s.`;
    view.floatText(500, 560, why);
    return;
  }
  if (!SPELLS[id].aim) {
    cast(s, id);
    handleEvents();
    return;
  }
  placing = null;
  ghost = null;
  sel = null;
  renderPanel();
  aiming = id;
  aim = null;
  spellKey = '';
  view.floatText(500, 560, `Tap the map to use ${SPELLS[id].name}`);
}

// ── The side panel: the shop, or the picked tower ──────────────

const TARGET_NAME: Record<Target, string> = { first: 'First', last: 'Last', strong: 'Strong', close: 'Close' };
const shopOrder = () => TOWERS.filter((t) => allowed(s, t.id));

function renderPanel(): void {
  const p = $('panel');
  if (sel && s.towers.includes(sel)) {
    const t = sel;
    const def = TOWER[t.kind];
    const paths = ([0, 1] as const).map((i) => {
      const next = def.paths[i][t.lv[i]];
      const state = canTier(t.lv, i);
      const cost = upgradeCost(s, t, i);
      const pips = def.paths[i].map((u, k) => `<i class="${k < t.lv[i] ? 'got' : ''}" title="${u.name}"></i>`).join('');
      let body: string;
      if (state === 'max') body = `<div class="up-max">${def.paths[i][3].name} ✓ (maxed)</div>`;
      else if (state === 'locked') body = `<div class="up-lock">🔒 ${next.name}: the other path went past tier ${CROSS_TIER}.</div>`;
      else body = `<button class="up-btn" data-path="${i}" data-cost="${cost}"><b>${next.name}</b><span>${next.desc}</span><em>💰${cost}</em></button>`;
      return `<div class="up up-${i}"><div class="pips">${pips}</div>${body}</div>`;
    }).join('');
    const aims = def.role === 'attack' && !['frost', 'cactus', 'snail', 'bee'].includes(t.kind);
    const targets = aims
      ? `<div class="targets">${TARGETS.map((x) => `<button data-t="${x}" class="${t.target === x ? 'on' : ''}">${TARGET_NAME[x]}</button>`).join('')}</div>`
      : '';
    const sub = def.role === 'attack' ? `${t.pops} popped` : def.role === 'money' ? `earned 💰${t.earned}` : 'helping towers in range';
    const offer = perkOffer(t);
    const perkHtml = offer.length
      ? `<div class="perk-pick"><b>⭐ New star! Pick a perk:</b>${offer.map((k) => `<button class="perk-btn" data-perk="${k}"><span>${PERKS[k].icon}</span><b>${PERKS[k].name}</b><small>${PERKS[k].desc}</small></button>`).join('')}</div>`
      : '';
    const extras = [
      ...t.perks.map((k) => `<span title="${esc(PERKS[k].desc)}">${PERKS[k].icon} ${PERKS[k].name}</span>`),
      ...t.combos.map((id) => {
        const c = COMBOS.find((x) => x.id === id)!;
        return `<span class="combo" title="${esc(c.desc)}">${c.icon} ${c.name}</span>`;
      }),
    ];
    const starLine = t.stars ? '⭐'.repeat(t.stars) + ' ' : '';
    p.innerHTML = `<div class="tinfo">
      <div class="thead"><span class="ticon">${pic(t.kind)}</span><div><b>${def.name}</b><small>${starLine}${sub}</small></div>
        <button class="x" id="tinfo" title="Everything this tower does">ⓘ</button><button class="x" id="desel" title="Close (Esc)">✕</button></div>
      <p class="stats">${statLine(t.kind, t.eff).map((x) => `<span>${x}</span>`).join('')}</p>
      ${perkHtml}${extras.length ? `<p class="stats perks">${extras.join('')}</p>` : ''}
      ${targets}${paths}
      <button class="sell" id="sell">Sell for 💰${sellValue(t)}</button>
    </div>`;
    $('desel').onclick = () => select(null);
    $('tinfo').onclick = () => showTowerInfo(t.kind, t);
    $('sell').onclick = () => {
      sell(s, t);
      sfx.sell();
      select(null);
    };
    p.querySelectorAll<HTMLButtonElement>('.up-btn').forEach((b) => {
      b.onclick = () => {
        if (upgrade(s, t, Number(b.dataset.path) as 0 | 1)) {
          sfx.upgrade();
          renderPanel();
        } else sfx.nope();
      };
    });
    p.querySelectorAll<HTMLButtonElement>('[data-perk]').forEach((b) => {
      b.onclick = () => {
        if (choosePerk(s, t, b.dataset.perk as keyof typeof PERKS)) {
          sfx.star();
          renderPanel();
        }
      };
    });
    p.querySelectorAll<HTMLButtonElement>('.targets button').forEach((b) => {
      b.onclick = () => {
        t.target = b.dataset.t as Target;
        renderPanel();
      };
    });
  } else {
    const list = shopOrder();
    const section = (role: Role) => {
      const items = list.filter((t) => t.role === role);
      if (!items.length) return '';
      return `<h4>${ROLE_NAME[role]}</h4><div class="shop">${items.map((t) => {
        const key = list.indexOf(t) + 1;
        return `<div class="buy${placing === t.id ? ' on' : ''}" data-id="${t.id}" data-cost="${towerCost(s, t.id)}" role="button" tabindex="0" title="${esc(t.desc)}">
          <span class="b-icon">${pic(t.id)}</span><span class="b-name">${t.name}</span><span class="b-cost">💰${towerCost(s, t.id)}</span>${key <= 9 ? `<kbd>${key}</kbd>` : ''}
          <button class="i" data-info="${t.id}" title="What does it do?">ⓘ</button></div>`;
      }).join('')}</div>`;
    };
    const hint = placing
      ? `<b>${TOWER[placing].name}</b>: ${TOWER[placing].desc}<br>Tap the map to put it down. <button id="more" class="link">More info</button> · <button id="cancel" class="link">Cancel</button>`
      : 'Pick a tower, then tap the map. Tap ⓘ to see what a tower does.';
    const run = s.run
      ? `<button class="run-bar" id="run-bar">🍓 Jam Run: ${s.run.relics.length} relic${s.run.relics.length === 1 ? '' : 's'}, ${s.run.curses.length} curse${s.run.curses.length === 1 ? '' : 's'} · next card after round ${Math.ceil(s.round / CARD_EVERY) * CARD_EVERY}</button>`
      : '';
    p.innerHTML = `${run}<div class="hint">${hint}</div>${section('attack')}${section('support')}${section('money')}`;
    const rb = document.getElementById('run-bar');
    if (rb) rb.onclick = () => showDialog('🍓 Your Jam Run', runSummary() + `<div class="guide-list">${[
      ...s.run!.relics.map((x) => `<div class="guide-item"><span class="gi-icon">${RELICS[x].icon}</span><span><b>${RELICS[x].name}</b><br><small>${RELICS[x].desc}</small></span></div>`),
      ...s.run!.curses.map((x) => `<div class="guide-item"><span class="gi-icon">${CURSES[x].icon}</span><span><b>${CURSES[x].name}</b> <small>(curse)</small><br><small>${CURSES[x].desc}</small></span></div>`),
    ].join('') || '<p class="note">No relics or curses yet. You get a card every 5 rounds.</p>'}</div>`, [['Close', closeDialog]], true);
    p.querySelectorAll<HTMLElement>('.buy').forEach((b) => {
      b.onclick = (e) => {
        unlock();
        const info = (e.target as HTMLElement).closest<HTMLElement>('[data-info]');
        if (info) {
          showTowerInfo(info.dataset.info as TowerId);
          return;
        }
        pick(b.dataset.id as TowerId);
      };
    });
    const c = document.getElementById('cancel');
    if (c) c.onclick = () => pick(null);
    const m = document.getElementById('more');
    if (m && placing) {
      const id = placing;
      m.onclick = () => showTowerInfo(id);
    }
  }
  shownCash = -1;
}

function refreshAfford(): void {
  $('panel').querySelectorAll<HTMLElement>('[data-cost]').forEach((b) => {
    b.classList.toggle('poor', Number(b.dataset.cost) > s.cash);
  });
  if (sel) {
    const el = $('panel').querySelector('.sell');
    if (el) el.textContent = `Sell for 💰${sellValue(sel)}`;
  }
}

function pick(id: TowerId | null): void {
  aiming = null;
  aim = null;
  placing = placing === id ? null : id;
  ghost = null;
  sel = null;
  renderPanel();
}

function select(t: Tower | null): void {
  sel = t;
  placing = null;
  ghost = null;
  renderPanel();
}

// ── Pointer on the map ─────────────────────────────────────────

const canvas = $('pad');
let downOnMap = false;
const showFit = () => { $('fit').hidden = $('ed-fit').hidden = !view.zoomed; };
const wholeMap = () => { view.wholeMap(); showFit(); };
$('fit').onclick = $('ed-fit').onclick = wholeMap;
moveMap(canvas, view, () => !!(placing || aiming), () => {
  downOnMap = false;
  ghost = null;
  aim = null;
}, showFit);

function updateGhost(e: PointerEvent): void {
  if (aiming) {
    const { x, y } = view.toWorld(e.clientX, e.clientY);
    aim = { x, y, r: aiming === 'spoon' ? SPOON_R : TOFFEE_R, icon: SPELLS[aiming].icon };
    return;
  }
  if (!placing) return;
  const { x, y } = view.toWorld(e.clientX, e.clientY);
  ghost = { kind: placing, x, y, ok: !placeProblem(s, placing, x, y) && s.cash >= towerCost(s, placing) };
}

canvas.addEventListener('pointerdown', (e) => {
  unlock();
  downOnMap = true;
  canvas.setPointerCapture(e.pointerId);
  const { x, y } = view.toWorld(e.clientX, e.clientY);
  const bag = view.pickCoin(e.clientX, e.clientY, s.coins);
  if (!placing && !aiming && (bag ? collect(s, bag.x, bag.y) : collect(s, x, y))) {
    handleEvents();
    downOnMap = false;
    return;
  }
  updateGhost(e);
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse' || downOnMap) updateGhost(e);
  // Sweep over coin bags to pick them up.
  if (s.coins.length && (e.pointerType === 'mouse' || downOnMap)) {
    const bag = view.pickCoin(e.clientX, e.clientY, s.coins, 22);
    if (bag && collect(s, bag.x, bag.y)) handleEvents();
  }
});
canvas.addEventListener('pointerleave', (e) => {
  if (e.pointerType === 'mouse') ghost = null;
});
canvas.addEventListener('pointerup', (e) => {
  if (!downOnMap) return;
  downOnMap = false;
  const { x, y } = view.toWorld(e.clientX, e.clientY);
  if (aiming) {
    const id = aiming;
    aiming = null;
    aim = null;
    spellKey = '';
    if (cast(s, id, x, y)) handleEvents();
    else sfx.nope();
    return;
  }
  if (placing) {
    const id = placing;
    if (s.cash < towerCost(s, id)) {
      sfx.nope();
      view.floatText(x, y, 'Not enough coins');
    } else if (placeProblem(s, id, x, y)) {
      sfx.nope();
    } else if (place(s, id, x, y)) {
      sfx.place();
      if (!e.shiftKey) placing = null;
      renderPanel();
    }
    ghost = e.pointerType === 'mouse' && placing ? ghost : null;
    return;
  }
  select(view.pick(e.clientX, e.clientY, s.towers));
});

addEventListener('keydown', (e) => {
  if (!$('dialog').hidden) {
    if (e.key === 'Escape' && !inGameOver) closeDialog();
    return;
  }
  if ($('game').hidden) return;
  const list = shopOrder();
  if (e.key >= '1' && e.key <= '9' && list[Number(e.key) - 1]) pick(list[Number(e.key) - 1].id);
  else if (e.key === 'Escape') {
    pick(null);
    select(null);
  } else if ('qwe'.includes(e.key.toLowerCase()) && e.key.length === 1) useSpell(SPELL_IDS['qwe'.indexOf(e.key.toLowerCase())]); else if (e.key === ' ') {
    e.preventDefault();
    unlock();
    if (!s.inRound) begin();
    else cycleSpeed();
  } else if (e.key === 'f' || e.key === 'F') cycleSpeed();
  else if (e.key === 'p' || e.key === 'P') paused = !paused;
});

addEventListener('resize', () => {
  layout();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && running && s.inRound) paused = true;
});

// ── Map editor ─────────────────────────────────────────────────

let draft: Draft = { id: newId(), name: 'My map', theme: 'meadow', paths: [[]] };
let edPath = 0;
let edHover: Pt | null = null;
let dragging: { p: number; i: number } | null = null;
let dragMoved = false;
let pressTimer = 0;
let saved = true;

function openEditor(d: Draft, keepSaved = false): void {
  const wasSaved = saved;
  draft = JSON.parse(JSON.stringify(d)) as Draft;
  if (!draft.paths.length) draft.paths = [[]];
  edPath = 0;
  saved = keepSaved ? wasSaved : loadDrafts().some((x) => x.id === draft.id);
  running = false;
  testing = null;
  closeDialog();
  $('menu').hidden = true;
  $('game').hidden = true;
  $('editor').hidden = false;
  layout();
  wholeMap();
  view.clearFx();
  renderEd();
}

function renderEd(): void {
  const issues = problems(draft);
  const ok = draft.paths.some((p) => p.length >= 2);
  const exists = loadDrafts().some((x) => x.id === draft.id);
  $('ed-panel').innerHTML = `
    <h3>Map editor</h3>
    <label class="field">Name <input id="ed-name" maxlength="30" value="${esc(draft.name)}" /></label>
    <div class="field">Look</div>
    <div class="themes">${THEME_IDS.map((t) => `<button class="theme${t === draft.theme ? ' on' : ''}" data-theme="${t}" style="--g:${THEMES[t].ground[0]};--p:${THEMES[t].path[1]}">${THEMES[t].name}</button>`).join('')}</div>
    <div class="field">Paths <small>(jellies take turns)</small></div>
    <div class="ptabs">${draft.paths.map((pts, i) => `<button class="ptab p${i}${i === edPath ? ' on' : ''}" data-p="${i}">Path ${i + 1} <small>${pts.length} pts</small></button>`).join('')}
      ${draft.paths.length < 3 ? '<button class="ptab add" id="ed-add" title="Add another path">＋</button>' : ''}</div>
    <div class="ed-row">
      <button class="sbtn" id="ed-undo">↶ Undo point</button>
      <button class="sbtn" id="ed-clear">Clear path</button>
      ${draft.paths.length > 1 ? '<button class="sbtn" id="ed-rm">Remove path</button>' : ''}
    </div>
    <p class="ed-help">Tap the map to add points to the picked path. The first and last points join up to the nearest edge by themselves.</p>
    ${issues.length ? `<ul class="issues">${issues.map((x) => `<li>${x}</li>`).join('')}</ul>` : ok ? '<p class="good">Looks good!</p>' : ''}
    <div class="ed-row">
      <button class="btn small" id="ed-test" ${ok ? '' : 'disabled'}>▶ Test</button>
      <button class="btn small alt" id="ed-save" ${ok ? '' : 'disabled'}>${saved && exists ? 'Saved ✓' : 'Save'}</button>
    </div>
    <div class="ed-row">
      <button class="sbtn" id="ed-share" ${ok ? '' : 'disabled'}>📤 Share code</button>
      ${exists ? '<button class="sbtn danger" id="ed-del">🗑 Delete</button>' : ''}
      <button class="sbtn" id="ed-back">⬅ Menu</button>
    </div>`;
  const touch = () => {
    saved = false;
    renderEd();
  };
  $<HTMLInputElement>('ed-name').oninput = (e) => {
    draft.name = (e.target as HTMLInputElement).value;
    saved = false;
    const b = document.getElementById('ed-save');
    if (b) b.textContent = 'Save';
  };
  $('ed-panel').querySelectorAll<HTMLButtonElement>('[data-theme]').forEach((b) => (b.onclick = () => {
    draft.theme = b.dataset.theme as Draft['theme'];
    touch();
  }));
  $('ed-panel').querySelectorAll<HTMLButtonElement>('[data-p]').forEach((b) => (b.onclick = () => {
    edPath = Number(b.dataset.p);
    renderEd();
  }));
  const add = document.getElementById('ed-add');
  if (add) add.onclick = () => {
    draft.paths.push([]);
    edPath = draft.paths.length - 1;
    touch();
  };
  $('ed-undo').onclick = () => {
    draft.paths[edPath].pop();
    touch();
  };
  $('ed-clear').onclick = () => {
    draft.paths[edPath] = [];
    touch();
  };
  const rm = document.getElementById('ed-rm');
  if (rm) rm.onclick = () => {
    draft.paths.splice(edPath, 1);
    edPath = Math.max(0, edPath - 1);
    touch();
  };
  $('ed-test').onclick = () => {
    unlock();
    const d = JSON.parse(JSON.stringify(draft)) as Draft;
    startGame(newGame(toMap(cleanDraft()), pickedDiff, pickedMode, { weather: pickedWeather, seed: pickedMode === 'run' ? newSeed() : 0 }));
    testing = d;
  };
  $('ed-save').onclick = () => {
    saveDraft(cleanDraft());
    saved = true;
    pickedMap = draft.id;
    renderEd();
  };
  $('ed-share').onclick = () => {
    const code = encode(cleanDraft());
    const d = showDialog('Share this map', `<p>Send this code to someone. They can paste it into <b>Import a map code</b> on the menu.</p><textarea id="code-out" rows="4" readonly spellcheck="false">${code}</textarea><p class="good" id="copied"></p>`, [
      ['Copy', () => {
        ($('code-out') as HTMLTextAreaElement).select();
        void navigator.clipboard?.writeText(code).then(
          () => ($('copied').textContent = 'Copied!'),
          () => ($('copied').textContent = 'Select the code and copy it.'),
        );
      }],
      ['Done', closeDialog],
    ]);
    (d.querySelector('textarea') as HTMLTextAreaElement).select();
  };
  const del = document.getElementById('ed-del');
  if (del) del.onclick = () => {
    showDialog('Delete this map?', `<p>"${esc(draft.name)}" will be gone from this browser for good.</p>`, [
      ['Delete', () => {
        deleteDraft(draft.id);
        showMenu();
      }],
      ['Keep it', closeDialog],
    ]);
  };
  $('ed-back').onclick = () => {
    if (!saved && draft.paths.some((p) => p.length)) {
      showDialog('Leave without saving?', '<p>Your changes to this map will be lost.</p>', [
        ['Save and leave', () => {
          if (draft.paths.some((p) => p.length >= 2)) saveDraft(cleanDraft());
          pickedMap = draft.id;
          showMenu();
        }],
        ['Leave', showMenu],
        ['Stay', closeDialog],
      ]);
    } else showMenu();
  };
}

/** The draft without empty paths. */
function cleanDraft(): Draft {
  const d: Draft = { ...draft, name: draft.name.trim() || 'My map', paths: draft.paths.filter((p) => p.length >= 2) };
  if (!d.paths.length) d.paths = [[]];
  return d;
}

const edCanvas = $('ed-pad');
moveMap(edCanvas, view, () => !!dragging, () => {
  clearTimeout(pressTimer);
  dragging = null;
  edHover = null;
}, showFit);
const edPoint = (e: PointerEvent): Pt => {
  const { x, y } = view.toWorld(e.clientX, e.clientY);
  return [Math.max(0, Math.min(1000, snap(x))), Math.max(0, Math.min(600, snap(y)))];
};
function pointAtCursor(e: PointerEvent): { p: number; i: number } | null {
  const { x, y } = view.toWorld(e.clientX, e.clientY);
  for (let p = 0; p < draft.paths.length; p++)
    for (let i = 0; i < draft.paths[p].length; i++) {
      const [px, py] = draft.paths[p][i];
      if (Math.hypot(px - x, py - y) < 16) return { p, i };
    }
  return null;
}
function removePoint(at: { p: number; i: number }): void {
  draft.paths[at.p].splice(at.i, 1);
  edPath = at.p;
  saved = false;
  renderEd();
}
edCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
edCanvas.addEventListener('pointerdown', (e) => {
  edCanvas.setPointerCapture(e.pointerId);
  const at = pointAtCursor(e);
  if (e.button === 2) {
    if (at) removePoint(at);
    return;
  }
  dragMoved = false;
  dragging = at;
  if (at) {
    edPath = at.p;
    clearTimeout(pressTimer);
    pressTimer = window.setTimeout(() => {
      if (dragging && !dragMoved) {
        const d = dragging;
        dragging = null;
        skipUp = true;
        removePoint(d);
      }
    }, 600);
  }
});
let skipUp = false;
edCanvas.addEventListener('pointermove', (e) => {
  const pt = edPoint(e);
  if (dragging) {
    const cur = draft.paths[dragging.p][dragging.i];
    if (cur[0] !== pt[0] || cur[1] !== pt[1]) {
      dragMoved = true;
      draft.paths[dragging.p][dragging.i] = pt;
      saved = false;
    }
    return;
  }
  edHover = e.pointerType === 'mouse' ? pt : null;
});
edCanvas.addEventListener('pointerleave', () => {
  edHover = null;
});
edCanvas.addEventListener('pointerup', (e) => {
  clearTimeout(pressTimer);
  if (e.button === 2) return;
  if (skipUp) {
    skipUp = false;
    return;
  }
  if (dragging) {
    dragging = null;
    renderEd();
    return;
  }
  const pt = edPoint(e);
  const path = draft.paths[edPath];
  const last = path[path.length - 1];
  if (last && last[0] === pt[0] && last[1] === pt[1]) return;
  path.push(pt);
  saved = false;
  renderEd();
});

// iPhones ignore "no zooming" in the page settings, so stop pinch and double-tap zoom here.
for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
let lastTouchEnd = 0;
document.addEventListener('touchend', (e) => {
  const now = performance.now();
  const el = e.target as HTMLElement;
  // A second tap within 300ms would zoom: swallow it, except in text boxes.
  if (now - lastTouchEnd < 300 && !el.closest('input, textarea')) {
    e.preventDefault();
    (el.closest('button, [role=button]') as HTMLElement | null)?.click();
  }
  lastTouchEnd = now;
}, { passive: false });

showMenu();
requestAnimationFrame(frame);

// For testing: ?debug gives the console a handle on the game.
if (location.search.includes('debug'))
  Object.assign(window, { jelly: { get s() { return s; }, step, view, handleEvents, sel: (t: Tower | null) => select(t), draw: () => view.draw(s, 0.016, 0.016, sel, ghost, aim), cast, start: startGame, newGame, load } });
