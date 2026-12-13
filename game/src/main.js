// Game controller: input (mouse + keyboard), turn flow, animated enemy
// phase, screens, screenshot staging (?shot=1..4) and a headless self-test
// (?test=1 auto-plays a full battle and reports into the DOM).
import { CLASSES, LEVELS } from './data.js';
import {
  newBattle, movementRange, attackRange, targetsFrom, healTargetsFrom,
  forecast, resolveAttack, resolveHeal, planEnemy, beginPhase, checkEnd,
  unitAt, alive, key,
} from './engine.js';
import { draw, pixelToTile, tileCenter, BUTTONS, LEVEL_CARDS } from './render.js';
import { sfx, setMuted, isMuted, unlockAudio } from './audio.js';

const canvas = document.getElementById('game');
const g = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
const TEST = params.has('test');
let speed = TEST ? 0.02 : 1; // enemy-phase pacing multiplier
const sleep = (ms) => new Promise((r) => setTimeout(r, ms * speed));

let state = newBattle(0);
const ui = {
  screen: 'title', selectedId: null, reach: null, attackTiles: null,
  targets: [], path: null, forecast: null, mouse: null, muted: false,
  buttonsEnabled: false, hasNext: false,
  hint: 'Choose a chapter to begin.',
};
let busy = false; // true while animations / enemy phase run

window.addEventListener('error', (e) => {
  document.body.dataset.errors = (document.body.dataset.errors || '') + e.message + ';';
});

function banner(text, color) {
  state.banner = { text, color, since: performance.now() };
}
function clearSelection() {
  ui.selectedId = null; ui.reach = null; ui.attackTiles = null;
  ui.targets = []; ui.path = null; ui.forecast = null;
  state.selectedId = null;
}
function selected() {
  return state.units.find((u) => u.id === ui.selectedId && u.alive) || null;
}

function startLevel(index) {
  state = newBattle(index);
  clearSelection();
  ui.screen = 'battle';
  ui.buttonsEnabled = true;
  ui.hasNext = index < LEVELS.length - 1;
  ui.hint = state.level.brief;
  banner(state.level.title.toUpperCase(), '#e8b64c');
  sfx.turn();
}

function select(unit) {
  ui.selectedId = unit.id;
  state.selectedId = unit.id;
  state.cursor = { x: unit.x, y: unit.y };
  ui.reach = movementRange(state, unit);
  ui.attackTiles = attackRange(state, unit, ui.reach).fromReach;
  ui.targets = [...targetsFrom(state, unit, unit.x, unit.y),
                ...healTargetsFrom(state, unit, unit.x, unit.y)];
  ui.path = null; ui.forecast = null;
  ui.hint = `${CLASSES[unit.type].name}: click a blue tile to move, a marked foe to attack.`;
  sfx.select();
}

// After a unit has moved, only its attack/heal options remain.
function stageAfterMove(unit) {
  ui.reach = null; ui.path = null;
  const tiles = new Set();
  for (let dx = -unit.range[1]; dx <= unit.range[1]; dx++)
    for (let dy = -unit.range[1]; dy <= unit.range[1]; dy++) {
      const d = Math.abs(dx) + Math.abs(dy);
      if (d >= unit.range[0] && d <= unit.range[1]) tiles.add(key(unit.x + dx, unit.y + dy));
    }
  ui.attackTiles = tiles;
  ui.targets = [...targetsFrom(state, unit, unit.x, unit.y),
                ...healTargetsFrom(state, unit, unit.x, unit.y)];
  ui.hint = ui.targets.length
    ? 'Choose a marked target, or press Wait.'
    : 'No target in range — press Wait to finish.';
}

async function animateMove(unit, path) {
  for (let i = 1; i < path.length; i++) {
    const from = path[i - 1], to = path[i];
    const steps = TEST ? 1 : 7;
    for (let sIdx = 1; sIdx <= steps; sIdx++) {
      unit.px = from.x + (to.x - from.x) * (sIdx / steps);
      unit.py = from.y + (to.y - from.y) * (sIdx / steps);
      await sleep(16);
    }
  }
  unit.x = path[path.length - 1].x;
  unit.y = path[path.length - 1].y;
  unit.px = unit.x; unit.py = unit.y;
  unit.moved = true;
}

function applyEvents(events) {
  for (const ev of events) {
    const u = ev.unit;
    if (ev.kind === 'swing') sfx.swing();
    if (ev.kind === 'hit' || ev.kind === 'crit' || ev.kind === 'miss') {
      sfx[ev.kind]();
      state.floaters.push({
        x: u.x, y: u.y, text: ev.text, t: 0,
        color: ev.kind === 'crit' ? '#ffd23d' : ev.kind === 'miss' ? '#cfd8dc' : '#ff6b57',
      });
      if (ev.kind !== 'miss') {
        state.shake = ev.kind === 'crit' ? 1 : 0.55;
        const { cx, cy } = tileCenter(u.x, u.y);
        for (let i = 0; i < (ev.kind === 'crit' ? 26 : 14); i++) {
          const a = Math.random() * Math.PI * 2, v = 40 + Math.random() * 130;
          state.particles.push({
            x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 50,
            r: 2 + Math.random() * 3, t: 0, life: 0.55,
            color: ev.kind === 'crit' ? '#ffd23d' : '#ff8a5c',
          });
        }
      }
    }
    if (ev.kind === 'heal') {
      sfx.heal();
      state.floaters.push({ x: u.x, y: u.y, text: ev.text, t: 0, color: '#9fe870' });
    }
    if (ev.kind === 'death') {
      sfx.death();
      state.floaters.push({ x: u.x, y: u.y, text: ev.text, t: 0, color: '#ffffff' });
      const { cx, cy } = tileCenter(u.x, u.y);
      for (let i = 0; i < 30; i++) {
        const a = Math.random() * Math.PI * 2, v = 30 + Math.random() * 110;
        state.particles.push({
          x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 70,
          r: 2 + Math.random() * 3.5, t: 0, life: 0.8, color: '#e8dcc0',
        });
      }
    }
  }
}

async function finishIfOver() {
  if (!checkEnd(state)) return false;
  clearSelection();
  ui.buttonsEnabled = false;
  await sleep(900);
  ui.screen = 'result';
  if (state.result === 'victory') sfx.victory(); else sfx.defeat();
  return true;
}

async function playerAttack(atk, def) {
  busy = true;
  ui.forecast = null;
  applyEvents(resolveAttack(state, atk, def));
  await sleep(620);
  clearSelection();
  busy = false;
  if (!(await finishIfOver()))
    ui.hint = 'Select the next hero, or press E to end the turn.';
}

async function playerHeal(healer, target) {
  busy = true;
  applyEvents(resolveHeal(state, healer, target));
  await sleep(520);
  clearSelection();
  busy = false;
  ui.hint = 'Select the next hero, or press E to end the turn.';
}

async function handleTile(tile) {
  if (busy || ui.screen !== 'battle' || state.phase !== 'player') return;
  state.cursor = { ...tile };
  const clicked = unitAt(state, tile.x, tile.y);
  const sel = selected();

  if (sel && !sel.acted) {
    // Attack / heal a marked target.
    const target = ui.targets.find((u) => u.x === tile.x && u.y === tile.y);
    if (target && target.side === 'enemy') return playerAttack(sel, target);
    if (target && target.side === 'player') return playerHeal(sel, target);
    // Move onto a reachable tile.
    if (ui.reach && ui.reach.has(key(tile.x, tile.y)) &&
        !(tile.x === sel.x && tile.y === sel.y)) {
      busy = true;
      const path = ui.reach.get(key(tile.x, tile.y)).path;
      ui.path = path;
      sfx.move();
      await animateMove(sel, path);
      busy = false;
      if (await finishIfOver()) return; // seized the fort
      stageAfterMove(sel);
      return;
    }
    if (tile.x === sel.x && tile.y === sel.y) { stageAfterMove(sel); return; }
  }
  if (clicked && clicked.side === 'player' && !clicked.acted) { select(clicked); return; }
  if (!sel || !sel.moved) clearSelection();
}

async function endTurn() {
  if (busy || ui.screen !== 'battle' || state.phase !== 'player') return;
  clearSelection();
  busy = true;
  ui.buttonsEnabled = false;
  state.phase = 'enemy';
  banner('ENEMY PHASE', '#ff8a70');
  sfx.enemy();
  ui.hint = 'The enemy is moving…';
  beginPhase(state, 'enemy');
  await sleep(950);
  for (const unit of alive(state, 'enemy')) {
    if (!unit.alive || state.result) continue;
    const plan = planEnemy(state, unit);
    ui.selectedId = unit.id;
    if (plan.path.length > 1) {
      sfx.move();
      await animateMove(unit, plan.path);
    }
    if (plan.target && plan.target.alive) {
      applyEvents(resolveAttack(state, unit, plan.target));
      await sleep(680);
    } else {
      unit.acted = true;
      await sleep(180);
    }
    if (await finishIfOver()) { busy = false; return; }
  }
  ui.selectedId = null;
  state.turn++;
  state.phase = 'player';
  beginPhase(state, 'player');
  state.log.push(`— Turn ${state.turn} —`);
  if (await finishIfOver()) { busy = false; return; } // survived long enough
  banner(`TURN ${state.turn} — YOUR PHASE`, '#7db4f0');
  sfx.turn();
  ui.hint = 'Your move. Tab jumps to the next ready hero.';
  ui.buttonsEnabled = true;
  busy = false;
}

function waitUnit() {
  const sel = selected();
  if (!sel || busy) return;
  sel.acted = true;
  clearSelection();
  ui.hint = 'Select the next hero, or press E to end the turn.';
  finishIfOver();
}

function updateHover(tile) {
  state.hover = tile;
  ui.forecast = null;
  ui.path = null;
  const sel = selected();
  if (!sel || !tile || busy) return;
  if (ui.reach && ui.reach.has(key(tile.x, tile.y)))
    ui.path = ui.reach.get(key(tile.x, tile.y)).path;
  const foe = unitAt(state, tile.x, tile.y);
  if (foe && foe.side === 'enemy' &&
      ui.targets.some((u) => u.id === foe.id))
    ui.forecast = { atk: sel, def: foe, f: forecast(state, sel, foe) };
}

// ---- input ---------------------------------------------------------------
function canvasPos(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * (canvas.width / rect.width),
    y: (event.clientY - rect.top) * (canvas.height / rect.height),
  };
}
canvas.addEventListener('mousemove', (event) => {
  ui.mouse = canvasPos(event);
  const tile = pixelToTile(ui.mouse.x, ui.mouse.y);
  if (tile) { state.cursor = tile; updateHover(tile); }
});
canvas.addEventListener('click', (event) => {
  unlockAudio();
  const pos = canvasPos(event);
  if (ui.screen === 'title') {
    const i = LEVEL_CARDS.findIndex((c) =>
      pos.x >= c.x && pos.x <= c.x + c.w && pos.y >= c.y && pos.y <= c.y + c.h);
    if (i >= 0) startLevel(i);
    return;
  }
  if (ui.screen === 'help') { ui.screen = state.phase === 'over' ? 'result' : 'battle'; return; }
  if (ui.screen === 'result') return;
  const btn = BUTTONS.find((b) =>
    pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h);
  if (btn) {
    if (btn.id === 'end') endTurn();
    else if (btn.id === 'wait') waitUnit();
    else if (btn.id === 'help') ui.screen = 'help';
    else if (btn.id === 'restart' && !busy) startLevel(state.levelIndex);
    else if (btn.id === 'menu' && !busy) { ui.screen = 'title'; clearSelection(); }
    return;
  }
  const tile = pixelToTile(pos.x, pos.y);
  if (tile) handleTile(tile);
});
canvas.addEventListener('contextmenu', (event) => {
  event.preventDefault();
  const sel = selected();
  if (sel && !sel.moved) clearSelection();
});

window.addEventListener('keydown', (event) => {
  unlockAudio();
  const k = event.key;
  if (k === 'm' || k === 'M') {
    setMuted(!isMuted()); ui.muted = isMuted(); return;
  }
  if (ui.screen === 'title') {
    if (['1', '2', '3'].includes(k)) startLevel(Number(k) - 1);
    if (k === 'Enter') startLevel(0);
    return;
  }
  if (k === 'p' || k === 'P' || k === 'Escape') {
    if (ui.screen === 'help') ui.screen = state.phase === 'over' ? 'result' : 'battle';
    else if (ui.screen === 'result' && k === 'Escape') ui.screen = 'title';
    else if (ui.screen === 'battle' && k === 'Escape') {
      const sel = selected();
      if (sel && !sel.moved) clearSelection(); else ui.screen = 'title';
    } else if (ui.screen === 'battle') ui.screen = 'help';
    return;
  }
  if (ui.screen === 'result') {
    if ((k === 'r' || k === 'R') && !busy) startLevel(state.levelIndex);
    if (k === 'Enter' && state.result === 'victory' && ui.hasNext)
      startLevel(state.levelIndex + 1);
    return;
  }
  if (ui.screen !== 'battle' || busy) return;
  const cur = state.cursor;
  if (k === 'ArrowLeft') cur.x = Math.max(0, cur.x - 1);
  else if (k === 'ArrowRight') cur.x = Math.min(11, cur.x + 1);
  else if (k === 'ArrowUp') cur.y = Math.max(0, cur.y - 1);
  else if (k === 'ArrowDown') cur.y = Math.min(8, cur.y + 1);
  else if (k === 'Enter' || k === ' ') { event.preventDefault(); handleTile({ ...cur }); }
  else if (k === 'Tab') {
    event.preventDefault();
    const ready = alive(state, 'player').filter((u) => !u.acted);
    if (ready.length) {
      const idx = ready.findIndex((u) => u.id === ui.selectedId);
      select(ready[(idx + 1) % ready.length]);
    }
  }
  else if (k === 'e' || k === 'E') endTurn();
  else if (k === 'r' || k === 'R') startLevel(state.levelIndex);
  else if (k === 'w' || k === 'W') waitUnit();
  updateHover({ ...state.cursor });
});

// ---- render loop -----------------------------------------------------------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!SHOT) { // screenshot scenes stay frozen exactly as staged
    for (const f of state.floaters) f.t += dt;
    state.floaters = state.floaters.filter((f) => f.t < 1.25);
    for (const p of state.particles) {
      p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt;
    }
    state.particles = state.particles.filter((p) => p.t < p.life);
    state.shake = Math.max(0, state.shake - dt * 2.2);
  }
  draw(g, state, ui, now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---- screenshot staging ----------------------------------------------------
// Deterministic mid-battle scenes (turn > 1, wounded units, highlights up)
// so the four store screenshots show a real game, not a fresh board.
function place(type, side, x, y, hp) {
  const u = state.units.find((v) => v.type === type && v.side === side && v.alive);
  u.x = x; u.y = y; u.px = x; u.py = y;
  if (hp) u.hp = hp;
  return u;
}
function stageShot(n) {
  startLevel(0);
  state.banner = null;
  if (n === 1) { ui.screen = 'title'; return; }
  // Shared mid-battle layout for shots 2–4.
  place('knight', 'player', 6, 4, 17);
  const cavalry = place('cavalry', 'player', 7, 4, 21);
  place('archer', 'player', 4, 2, 22);
  const mage = place('mage', 'player', 5, 6, 13);
  place('cleric', 'player', 4, 4, 22);
  const raider = place('raider', 'enemy', 8, 4, 14);
  place('bowman', 'enemy', 10, 5, 12);
  place('lancer', 'enemy', 9, 7, 24);
  const hexer = place('hexer', 'enemy', 10, 3, 18);
  state.log = ['Turn 2 — Cavalry charged across the ford.',
    'Knight hit Raider for 6.', 'Bowman hit Mage for 7.',
    '— Turn 3 —'];
  if (n === 2) {
    state.turn = 3;
    select(cavalry);
    state.hover = { x: raider.x, y: raider.y };
    state.cursor = { x: raider.x, y: raider.y };
    ui.forecast = { atk: cavalry, def: raider, f: forecast(state, cavalry, raider) };
    ui.hint = 'Cavalry selected — blue: move range, red: strike range. Forecast shown.';
  } else if (n === 3) {
    state.turn = 4;
    state.phase = 'enemy';
    ui.buttonsEnabled = false;
    hexer.x = 6; hexer.y = 6; hexer.px = 6; hexer.py = 6;
    mage.hp = 4;
    ui.selectedId = hexer.id;
    ui.targets = [mage];
    state.cursor = { x: mage.x, y: mage.y };
    banner('ENEMY PHASE', '#ff8a70');
    state.banner.since = performance.now() - 500;
    state.floaters = [
      { x: mage.x, y: mage.y, text: 'CRIT -9', t: 0.32, color: '#ffd23d' },
      { x: 6, y: 4, text: '-5', t: 0.55, color: '#ff6b57' },
    ];
    state.log.push('Hexer hit Mage for 9 (critical!).');
    ui.hint = 'The enemy is moving…';
  } else if (n === 4) {
    state.turn = 5;
    state.kills = 6; state.losses = 0; state.damageDealt = 148;
    for (const u of alive(state, 'enemy')) { u.alive = false; u.hp = 0; }
    state.result = 'victory';
    state.phase = 'over';
    ui.screen = 'result';
    ui.buttonsEnabled = false;
  }
}
if (SHOT) stageShot(Number(SHOT));

// ---- headless self-test ------------------------------------------------------
async function autoPlay() {
  startLevel(0);
  let guard = 0;
  while (!state.result && guard++ < 40) {
    for (const unit of alive(state, 'player')) {
      if (!unit.alive || unit.acted || state.result) continue;
      const plan = planEnemy(state, unit); // same planner drives both sides
      if (plan.path.length > 1) await animateMove(unit, plan.path);
      if (plan.target && plan.target.alive)
        applyEvents(resolveAttack(state, unit, plan.target));
      else if (CLASSES[unit.type].heal) {
        const hurt = healTargetsFrom(state, unit, unit.x, unit.y)[0];
        if (hurt) applyEvents(resolveHeal(state, unit, hurt));
        else unit.acted = true;
      } else unit.acted = true;
      checkEnd(state);
    }
    if (state.result) break;
    await endTurn();
  }
  await finishIfOver();
  document.body.dataset.result =
    `${state.result} turn=${state.turn} kills=${state.kills} losses=${state.losses}`;
  document.title = 'TEST ' + document.body.dataset.result;
}
if (TEST) autoPlay();

// Handle for automated play-testing.
window.__emberfall = { get state() { return state; }, startLevel, endTurn, autoPlay };
