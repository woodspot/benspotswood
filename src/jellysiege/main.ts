// Jelly Siege: the menu, the controls and the game loop.
import { DIFF, MAPS, TARGETS, TOWER, TOWERS, WIN_ROUND, type Difficulty, type MapDef, type Target, type TowerId } from './data';
import { drawMapPreview, View, type Ghost } from './render';
import {
  DT, load, newGame, place, placeProblem, save, sell, sellValue, startRound, step, towerCost, upgrade, upgradeCost,
  type Saved, type State, type Tower,
} from './sim';
import { isMuted, setMuted, sfx, unlock } from './sound';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const SAVE_KEY = 'jellysiege.save';
const BEST_KEY = 'jellysiege.best';

// ── Menu ───────────────────────────────────────────────────────

let pickedMap: MapDef = MAPS[0];
let pickedDiff: Difficulty = 'normal';

const best = (): Record<string, number> => JSON.parse(localStorage.getItem(BEST_KEY) ?? '{}');
function noteBest(s: State): void {
  const b = best();
  const k = `${s.map.id}.${s.diff}`;
  const reached = s.round - 1;
  if (reached > (b[k] ?? 0)) {
    b[k] = reached;
    localStorage.setItem(BEST_KEY, JSON.stringify(b));
  }
}
function savedGame(): Saved | null {
  try {
    const d = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null') as Saved | null;
    return d && MAPS.some((m) => m.id === d.map) ? d : null;
  } catch {
    return null;
  }
}

function showMenu(): void {
  $('menu').hidden = false;
  $('game').hidden = true;
  running = false;
  const b = best();
  $('maps').innerHTML = MAPS.map(
    (m) => `<button class="map-card${m === pickedMap ? ' on' : ''}" data-map="${m.id}">
      <canvas width="200" height="120"></canvas>
      <span class="map-name">${m.name} <small class="lvl lvl-${m.level}">${m.level}</small></span>
      <span class="map-best">${(['easy', 'normal', 'hard'] as Difficulty[]).map((d) => `${DIFF[d].name[0]}: ${b[`${m.id}.${d}`] ? (b[`${m.id}.${d}`] >= WIN_ROUND ? '👑' : '') + b[`${m.id}.${d}`] : '–'}`).join(' · ')}</span>
    </button>`,
  ).join('');
  $('maps').querySelectorAll<HTMLButtonElement>('.map-card').forEach((el, i) => {
    drawMapPreview(el.querySelector('canvas')!, MAPS[i]);
    el.onclick = () => {
      pickedMap = MAPS[i];
      showMenu();
    };
  });
  $('diffs').innerHTML = (['easy', 'normal', 'hard'] as Difficulty[])
    .map((d) => `<button class="diff${d === pickedDiff ? ' on' : ''}" data-d="${d}">${DIFF[d].name}<small>${DIFF[d].lives} lives</small></button>`)
    .join('');
  $('diffs').querySelectorAll<HTMLButtonElement>('.diff').forEach((el) => {
    el.onclick = () => {
      pickedDiff = el.dataset.d as Difficulty;
      showMenu();
    };
  });
  const sv = savedGame();
  const cont = $<HTMLButtonElement>('continue');
  cont.hidden = !sv;
  if (sv) cont.textContent = `Continue: ${MAPS.find((m) => m.id === sv.map)!.name}, round ${sv.round}`;
}

$('play').onclick = () => {
  unlock();
  localStorage.removeItem(SAVE_KEY);
  startGame(newGame(pickedMap, pickedDiff));
};
$('continue').onclick = () => {
  unlock();
  const sv = savedGame();
  if (sv) startGame(load(sv, MAPS.find((m) => m.id === sv.map)!));
};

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

function startGame(state: State): void {
  s = state;
  $('menu').hidden = true;
  $('game').hidden = false;
  $('dialog').hidden = true;
  paused = false;
  speed = 1;
  placing = null;
  ghost = null;
  sel = null;
  view.resize();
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
  if (!paused && $('dialog').hidden) {
    acc += dt * speed;
    let n = 0;
    while (acc >= DT && n++ < 12) {
      step(s);
      acc -= DT;
      handleEvents();
    }
    if (acc > DT) acc = 0;
    if (autoTimer > 0 && (autoTimer -= dt) <= 0 && !s.inRound && !s.lost) begin();
  }
  view.draw(s, paused ? 0 : dt * speed, sel, ghost);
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
      case 'shoot':
        if (ev.tower === 'frog' || ev.tower === 'cactus') sfx.spit();
        break;
      case 'leak':
        sfx.leak();
        break;
      case 'roundEnd':
        sfx.roundEnd();
        view.floatText(500, 300, `Round ${ev.round} done  +💰${ev.bonus}`);
        localStorage.setItem(SAVE_KEY, JSON.stringify(save(s)));
        noteBest(s);
        renderPanel();
        if (autoStart && !(ev.round === WIN_ROUND)) autoTimer = 0.8;
        break;
      case 'win':
        sfx.win();
        showDialog(
          '👑 You beat the Jelly King!',
          `${s.map.name} on ${DIFF[s.diff].name}, with ${s.lives} lives left. Keep going in freeplay to see how far you can get.`,
          [['Keep playing', () => closeDialog()], ['Menu', () => showMenu()]],
        );
        break;
      case 'lose':
        sfx.lose();
        localStorage.removeItem(SAVE_KEY);
        noteBest(s);
        showDialog('The jellies got through!', `You made it to round ${s.round} on ${s.map.name}.`, [
          ['Try again', () => startGame(newGame(s.map, s.diff))],
          ['Menu', () => showMenu()],
        ]);
        break;
    }
  }
  s.events.length = 0;
}

function begin(): void {
  if (startRound(s)) {
    sfx.start();
    autoTimer = 0;
  }
}

// ── HUD ────────────────────────────────────────────────────────

let shownCash = -1;
function updateHud(): void {
  $('lives').textContent = `❤️ ${s.lives}`;
  $('cash').textContent = `💰 ${s.cash}`;
  $('round').textContent = `Round ${Math.min(s.round, s.inRound ? s.round : s.round)}${s.round <= WIN_ROUND ? ` / ${WIN_ROUND}` : ''}`;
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
const cycleSpeed = () => {
  speed = speed === 1 ? 2 : speed === 2 ? 3 : 1;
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
  paused = true;
  showDialog('Paused', 'Your game is saved at the start of each round.', [
    ['Keep playing', () => { paused = false; closeDialog(); }],
    ['Restart', () => startGame(newGame(s.map, s.diff))],
    ['Menu', () => { paused = false; showMenu(); }],
  ]);
};

function showDialog(title: string, text: string, buttons: [string, () => void][]): void {
  const d = $('dialog');
  d.innerHTML = `<div class="dlg"><h2>${title}</h2><p>${text}</p><div class="dlg-btns">${buttons.map(([l], i) => `<button class="btn${i ? ' alt' : ''}">${l}</button>`).join('')}</div></div>`;
  d.querySelectorAll('button').forEach((b, i) => (b.onclick = buttons[i][1]));
  d.hidden = false;
}
const closeDialog = () => {
  $('dialog').hidden = true;
};

// ── The side panel: the shop, or the picked tower ──────────────

const TARGET_NAME: Record<Target, string> = { first: 'First', last: 'Last', strong: 'Strong', close: 'Close' };

function renderPanel(): void {
  const p = $('panel');
  if (sel && s.towers.includes(sel)) {
    const t = sel;
    const def = TOWER[t.kind];
    const paths = ([0, 1] as const).map((i) => {
      const next = def.paths[i][t.lv[i]];
      const cost = upgradeCost(s, t, i);
      const pips = def.paths[i].map((u, k) => `<i class="${k < t.lv[i] ? 'got' : ''}" title="${u.name}"></i>`).join('');
      return `<div class="up up-${i}">
        <div class="pips">${pips}</div>
        ${next
          ? `<button class="up-btn" data-path="${i}" data-cost="${cost}"><b>${next.name}</b><span>${next.desc}</span><em>💰${cost}</em></button>`
          : `<div class="up-max">${def.paths[i][2].name} ✓</div>`}
      </div>`;
    }).join('');
    const targets = t.kind === 'tree' || t.kind === 'frost' || t.kind === 'cactus'
      ? ''
      : `<div class="targets">${TARGETS.map((x) => `<button data-t="${x}" class="${t.target === x ? 'on' : ''}">${TARGET_NAME[x]}</button>`).join('')}</div>`;
    p.innerHTML = `<div class="tinfo">
      <div class="thead"><span class="ticon">${def.icon}</span><div><b>${def.name}</b><small>${t.kind === 'tree' ? `+💰${t.stats.income} a round` : `${t.pops} popped`}</small></div><button class="x" id="desel" title="Close (Esc)">✕</button></div>
      ${targets}${paths}
      <button class="sell" id="sell">Sell for 💰${sellValue(t)}</button>
    </div>`;
    $('desel').onclick = () => select(null);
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
    p.innerHTML = `<div class="shop">${TOWERS.map((t, i) => `<button class="buy${placing === t.id ? ' on' : ''}" data-id="${t.id}" data-cost="${towerCost(s, t.id)}" title="${t.desc}">
        <span class="b-icon">${t.icon}</span><span class="b-name">${t.name}</span><span class="b-cost">💰${towerCost(s, t.id)}</span><kbd>${i + 1}</kbd></button>`).join('')}</div>
      <div class="hint">${placing ? `<b>${TOWER[placing].name}</b>: ${TOWER[placing].desc}<br>Tap the map to put it down. <button id="cancel" class="link">Cancel</button>` : 'Pick a tower, then tap the map.'}</div>`;
    p.querySelectorAll<HTMLButtonElement>('.buy').forEach((b) => {
      b.onclick = () => {
        unlock();
        pick(b.dataset.id as TowerId);
      };
    });
    const c = document.getElementById('cancel');
    if (c) c.onclick = () => pick(null);
  }
  shownCash = -1;
}

function refreshAfford(): void {
  $('panel').querySelectorAll<HTMLButtonElement>('[data-cost]').forEach((b) => {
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
  updateGhost(e);
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse' || downOnMap) updateGhost(e);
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
  if ($('game').hidden || !$('dialog').hidden) return;
  if (e.key >= '1' && e.key <= String(TOWERS.length)) pick(TOWERS[Number(e.key) - 1].id);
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
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && running && s.inRound) paused = true;
});

showMenu();

// For testing: ?debug gives the console a handle on the game.
if (location.search.includes('debug'))
  Object.assign(window, { jelly: { get s() { return s; }, step, view, handleEvents, sel: (t: Tower | null) => select(t), draw: () => view.draw(s, 0.016, sel, ghost) } });
