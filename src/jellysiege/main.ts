// Jelly Siege: the menu, the controls, the tower guide, the map editor and the game loop.
import {
  canTier, CROSS_TIER, DIFF, JELLY, rbe, MAPS, MODE_IDS, MODES, statLine, statsFor, TARGETS, THEME_IDS, THEMES, TOWER, TOWERS, WIN_ROUND,
  type Difficulty, type JellyId, type MapDef, type Mode, type Pt, type Role, type Target, type TowerId,
} from './data';
import { decode, deleteDraft, encode, loadDrafts, newId, problems, saveDraft, snap, toMap, type Draft } from './mapkit';
import { drawMapPreview, View, type Ghost } from './render';
import { firstRound } from './rounds';
import {
  allowed, collect, DT, load, newGame, place, placeProblem, save, sell, sellValue, startRound, step, towerCost, upgrade, upgradeCost,
  type Saved, type State, type Tower,
} from './sim';
import { isMuted, setMuted, sfx, unlock } from './sound';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const SAVE_KEY = 'jellysiege.save';
const BEST_KEY = 'jellysiege.best';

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
    <div class="info-head"><span class="info-icon">${def.icon}</span><div><b>${def.name}</b><small>${ROLE_NAME[def.role]} · 💰${price(def.cost)}</small></div></div>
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

type GuideTab = 'towers' | 'jellies' | 'modes';
function showGuide(tab: GuideTab = 'towers'): void {
  const tabs = `<div class="tabs">${(['towers', 'jellies', 'modes'] as const)
    .map((x) => `<button data-tab="${x}" class="${x === tab ? 'on' : ''}">${x[0].toUpperCase() + x.slice(1)}</button>`).join('')}</div>`;
  let body = '';
  if (tab === 'towers') {
    body = (['attack', 'support', 'money'] as Role[])
      .map((r) => `<h3>${ROLE_NAME[r]}</h3><div class="guide-list">${TOWERS.filter((t) => t.role === r)
        .map((t) => `<button class="guide-item" data-tower="${t.id}"><span class="gi-icon">${t.icon}</span><span><b>${t.name}</b> <em>💰${t.cost}</em><br><small>${t.desc}</small></span></button>`)
        .join('')}</div>`)
      .join('');
  } else if (tab === 'jellies') {
    body = `<p class="note">Each hit knocks a layer off. The jelly underneath is a different colour and usually quicker. If a jelly gets through, you lose a life for every layer left in it.</p>
      <div class="jelly-list">${(Object.keys(JELLY) as JellyId[]).map(jellyCard).join('')}</div>`;
  } else {
    body = `<div class="guide-list">${MODE_IDS.map((m) => `<div class="guide-item"><span><b>${MODES[m].name}</b><br><small>${MODES[m].about}</small></span></div>`).join('')}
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
  return `<div class="jelly-card"><img src="${view.jellyPicture(k)}" alt="" width="56" height="56" />
    <div><b>${j.name}</b><p class="stats">${tags}</p><small>${j.about}</small><br><small class="pops">Pops into: ${kids}.</small></div></div>`;
}

// ── Menu ───────────────────────────────────────────────────────

let pickedMap = MAPS[0].id;
let pickedDiff: Difficulty = 'normal';
let pickedMode: Mode = 'standard';

const bestKey = (map: string, diff: Difficulty, mode: Mode) => `${map}.${diff}${mode === 'standard' ? '' : '.' + mode}`;
const best = (): Record<string, number> => JSON.parse(localStorage.getItem(BEST_KEY) ?? '{}');
function noteBest(st: State): void {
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

function showMenu(): void {
  $('menu').hidden = false;
  $('game').hidden = true;
  $('editor').hidden = true;
  closeDialog();
  running = false;
  testing = null;
  const b = best();
  const maps = allMaps();
  if (!maps.some((m) => m.id === pickedMap)) pickedMap = MAPS[0].id;
  $('maps').innerHTML = maps.map((m) => {
    const scores = (['easy', 'normal', 'hard'] as Difficulty[])
      .map((d) => {
        const v = b[bestKey(m.id, d, 'standard')];
        return `${DIFF[d].name[0]}: ${v ? (v >= WIN_ROUND ? '👑' : '') + v : '–'}`;
      })
      .join(' · ');
    return `<div class="map-card${m.id === pickedMap ? ' on' : ''}" data-map="${m.id}" role="button" tabindex="0">
      <canvas width="200" height="120"></canvas>
      <span class="map-name">${esc(m.name)} <small class="lvl lvl-${m.level}">${m.level}${m.paths.length > 1 ? ' · 2 paths' : ''}</small></span>
      <span class="map-best">${scores}</span>
      ${m.custom ? `<button class="edit" data-edit="${m.id}" title="Edit this map">✏️</button>` : ''}
    </div>`;
  }).join('') + `<button class="map-card new-map" id="new-map"><span class="plus">＋</span><span class="map-name">New map</span><span class="map-best">Draw your own path</span></button>`;
  $('maps').querySelectorAll<HTMLElement>('.map-card[data-map]').forEach((el) => {
    const m = maps.find((x) => x.id === el.dataset.map)!;
    drawMapPreview(el.querySelector('canvas')!, m);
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
  const sv = savedGame();
  const cont = $<HTMLButtonElement>('continue');
  cont.hidden = !sv;
  if (sv) {
    const name = MAPS.find((m) => m.id === sv.map)?.name ?? sv.mapDef?.name ?? 'map';
    cont.textContent = `Continue: ${name}, round ${sv.round}`;
  }
}

$('play').onclick = () => {
  unlock();
  const map = allMaps().find((m) => m.id === pickedMap) ?? MAPS[0];
  localStorage.removeItem(SAVE_KEY);
  startGame(newGame(map, pickedDiff, pickedMode));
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
const view = new View($<HTMLCanvasElement>('view'));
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

function startGame(state: State): void {
  s = state;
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
  view.resize();
  view.clearFx();
  renderPanel();
  updateHud();
  if (!running) {
    running = true;
    lastFrame = performance.now();
    requestAnimationFrame(frame);
  }
}

function frame(now: number): void {
  if (!running) return;
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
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
  view.draw(s, live ? dt * speed : 0, sel, ghost);
  updateHud();
  requestAnimationFrame(frame);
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
        sfx.coin();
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
        showDialog('The jellies got through!', `<p>You made it to round ${s.round} on ${esc(s.map.name)}.</p>`, [
          ['Try again', () => startGame(newGame(s.map, s.diff, s.mode))],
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
  const el = $('news');
  el.innerHTML = `<img src="${view.jellyPicture(k, 40)}" alt="" /><span><b>New jelly: ${JELLY[k].name}</b><small>${JELLY[k].about}</small></span><em>ⓘ</em>`;
  el.hidden = false;
  el.onclick = () => {
    el.hidden = true;
    showGuide('jellies');
  };
  clearTimeout(newsTimer);
  newsTimer = window.setTimeout(() => (el.hidden = true), 7000);
}
let newsTimer = 0;

// ── HUD ────────────────────────────────────────────────────────

let shownCash = -1;
function updateHud(): void {
  $('lives').textContent = `❤️ ${s.lives}`;
  $('cash').textContent = `💰 ${s.cash}`;
  $('round').textContent = `Round ${s.round}${s.round <= WIN_ROUND ? ` / ${WIN_ROUND}` : ''}`;
  const go = $<HTMLButtonElement>('go');
  go.hidden = s.inRound || s.lost;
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
    ['Restart', () => startGame(newGame(s.map, s.diff, s.mode))],
    [testing ? 'Back to editor' : 'Menu', exitGame],
  ];
  showDialog('Paused', `<p>${esc(s.map.name)} · ${DIFF[s.diff].name} · ${MODES[s.mode].name}</p><p>${testing ? 'Test games are not saved.' : 'Your game is saved at the end of each round.'}</p>`, btns);
};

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
    p.innerHTML = `<div class="tinfo">
      <div class="thead"><span class="ticon">${def.icon}</span><div><b>${def.name}</b><small>${sub}</small></div>
        <button class="x" id="tinfo" title="Everything this tower does">ⓘ</button><button class="x" id="desel" title="Close (Esc)">✕</button></div>
      <p class="stats">${statLine(t.kind, t.eff).map((x) => `<span>${x}</span>`).join('')}</p>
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
          <span class="b-icon">${t.icon}</span><span class="b-name">${t.name}</span><span class="b-cost">💰${towerCost(s, t.id)}</span>${key <= 9 ? `<kbd>${key}</kbd>` : ''}
          <button class="i" data-info="${t.id}" title="What does it do?">ⓘ</button></div>`;
      }).join('')}</div>`;
    };
    const hint = placing
      ? `<b>${TOWER[placing].name}</b>: ${TOWER[placing].desc}<br>Tap the map to put it down. <button id="more" class="link">More info</button> · <button id="cancel" class="link">Cancel</button>`
      : 'Pick a tower, then tap the map. Tap ⓘ to see what a tower does.';
    p.innerHTML = `<div class="hint">${hint}</div>${section('attack')}${section('support')}${section('money')}`;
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

const canvas = $<HTMLCanvasElement>('view');
let downOnMap = false;

function updateGhost(e: PointerEvent): void {
  if (!placing) return;
  const { x, y } = view.toWorld(e.clientX, e.clientY);
  ghost = { kind: placing, x, y, ok: !placeProblem(s, placing, x, y) && s.cash >= towerCost(s, placing) };
}

canvas.addEventListener('pointerdown', (e) => {
  unlock();
  downOnMap = true;
  canvas.setPointerCapture(e.pointerId);
  const { x, y } = view.toWorld(e.clientX, e.clientY);
  if (!placing && collect(s, x, y)) {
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
    const { x, y } = view.toWorld(e.clientX, e.clientY);
    if (collect(s, x, y, 22)) handleEvents();
  }
});
canvas.addEventListener('pointerleave', (e) => {
  if (e.pointerType === 'mouse') ghost = null;
});
canvas.addEventListener('pointerup', (e) => {
  if (!downOnMap) return;
  downOnMap = false;
  const { x, y } = view.toWorld(e.clientX, e.clientY);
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
  const hit = s.towers.find((t) => Math.hypot(t.x - x, t.y - y) <= TOWER[t.kind].r + 8);
  select(hit ?? null);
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
  } else if (e.key === ' ') {
    e.preventDefault();
    unlock();
    if (!s.inRound) begin();
    else cycleSpeed();
  } else if (e.key === 'f' || e.key === 'F') cycleSpeed();
  else if (e.key === 'p' || e.key === 'P') paused = !paused;
});

addEventListener('resize', () => {
  if (!$('game').hidden) view.resize();
  if (!$('editor').hidden) {
    edView.resize();
    drawEd();
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && running && s.inRound) paused = true;
});

// ── Map editor ─────────────────────────────────────────────────

const edView = new View($<HTMLCanvasElement>('ed-view'));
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
  edView.resize();
  renderEd();
}

function drawEd(): void {
  edView.drawEditor(toMap(draft), draft.paths, edPath, edHover);
}

function renderEd(): void {
  drawEd();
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
    startGame(newGame(toMap(cleanDraft()), pickedDiff, pickedMode));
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

const edCanvas = $<HTMLCanvasElement>('ed-view');
const edPoint = (e: PointerEvent): Pt => {
  const { x, y } = edView.toWorld(e.clientX, e.clientY);
  return [Math.max(0, Math.min(1000, snap(x))), Math.max(0, Math.min(600, snap(y)))];
};
function pointAtCursor(e: PointerEvent): { p: number; i: number } | null {
  const { x, y } = edView.toWorld(e.clientX, e.clientY);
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
    drawEd();
    return;
  }
  edHover = e.pointerType === 'mouse' ? pt : null;
  drawEd();
});
edCanvas.addEventListener('pointerleave', () => {
  edHover = null;
  drawEd();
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

// For testing: ?debug gives the console a handle on the game.
if (location.search.includes('debug'))
  Object.assign(window, { jelly: { get s() { return s; }, step, view, handleEvents, sel: (t: Tower | null) => select(t), draw: () => view.draw(s, 0.016, sel, ghost) } });
