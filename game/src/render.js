// Canvas renderer: procedurally painted terrain, unit tokens, range
// highlights, side panel with forecast, HUD, banners and overlay screens.
// Everything is drawn with paths — the game ships zero image assets.
import { COLS, ROWS, TERRAIN, CLASSES, LEVELS } from './data.js';
import { key, terrainAt, unitAt, alive, forecast, rating } from './engine.js';

export const TILE = 64;
export const BOARD = { x: 24, y: 92, w: COLS * TILE, h: ROWS * TILE };
export const PANEL = { x: 812, y: 92, w: 444, h: ROWS * TILE };
export const tileCenter = (x, y) => ({
  cx: BOARD.x + x * TILE + TILE / 2, cy: BOARD.y + y * TILE + TILE / 2,
});
export const pixelToTile = (px, py) => {
  const x = Math.floor((px - BOARD.x) / TILE);
  const y = Math.floor((py - BOARD.y) / TILE);
  return x >= 0 && y >= 0 && x < COLS && y < ROWS ? { x, y } : null;
};

// Deterministic per-tile decoration hash (stable between frames).
const deco = (x, y, n) => {
  let h = (x * 374761393 + y * 668265263 + n * 974634211) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

const INK = '#f3e9d2', DIM = '#c9b995', GOLD = '#e8b64c';

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
function text(g, str, x, y, size, color, align = 'left', bold = false) {
  g.fillStyle = color;
  g.font = `${bold ? 'bold ' : ''}${size}px Georgia, serif`;
  g.textAlign = align; g.textBaseline = 'middle';
  g.fillText(str, x, y);
}

function drawTerrainTile(g, s, x, y) {
  const ch = s.grid[y][x];
  const t = TERRAIN[ch];
  const px = BOARD.x + x * TILE, py = BOARD.y + y * TILE;
  g.fillStyle = (x + y) % 2 ? t.color : t.dark;
  g.fillRect(px, py, TILE, TILE);
  // speckles
  g.fillStyle = 'rgba(0,0,0,0.10)';
  for (let i = 0; i < 5; i++)
    g.fillRect(px + deco(x, y, i) * 58 + 2, py + deco(x, y, i + 9) * 58 + 2, 3, 2);
  if (ch === 'F') {
    for (let i = 0; i < 3; i++) {
      const tx = px + 14 + deco(x, y, i + 20) * 36;
      const ty = py + 16 + deco(x, y, i + 30) * 30;
      g.fillStyle = '#5a4632'; g.fillRect(tx - 2, ty + 8, 4, 8);
      g.fillStyle = i ? '#2f5d33' : '#38693c';
      g.beginPath();
      g.moveTo(tx, ty - 16); g.lineTo(tx - 11, ty + 10); g.lineTo(tx + 11, ty + 10);
      g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.16)';
      g.beginPath();
      g.moveTo(tx, ty - 16); g.lineTo(tx - 5, ty + 2); g.lineTo(tx + 2, ty + 2);
      g.closePath(); g.fill();
    }
  } else if (ch === 'M') {
    g.fillStyle = '#6f6355';
    g.beginPath();
    g.moveTo(px + 8, py + 52); g.lineTo(px + 32, py + 12); g.lineTo(px + 56, py + 52);
    g.closePath(); g.fill();
    g.fillStyle = '#f4f0e6';
    g.beginPath();
    g.moveTo(px + 24, py + 26); g.lineTo(px + 32, py + 12); g.lineTo(px + 40, py + 26);
    g.lineTo(px + 35, py + 22); g.lineTo(px + 32, py + 27); g.lineTo(px + 29, py + 22);
    g.closePath(); g.fill();
    g.fillStyle = 'rgba(0,0,0,0.18)';
    g.beginPath();
    g.moveTo(px + 32, py + 12); g.lineTo(px + 56, py + 52); g.lineTo(px + 32, py + 52);
    g.closePath(); g.fill();
  } else if (ch === '~') {
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const wy = py + 14 + i * 18 + deco(x, y, i) * 6;
      g.beginPath();
      g.moveTo(px + 6, wy);
      g.quadraticCurveTo(px + 20, wy - 5, px + 32, wy);
      g.quadraticCurveTo(px + 44, wy + 5, px + 58, wy);
      g.stroke();
    }
  } else if (ch === '#') {
    g.fillStyle = '#8d7c5f'; g.fillRect(px + 6, py + 14, 52, 42);
    g.fillStyle = '#a08c68';
    for (let i = 0; i < 4; i++) g.fillRect(px + 6 + i * 14, py + 6, 9, 12);
    g.fillStyle = '#5d4c33'; g.fillRect(px + 25, py + 34, 14, 22);
    g.fillStyle = '#c33d2e';
    g.beginPath();
    g.moveTo(px + 32, py + 6); g.lineTo(px + 32, py - 2); // flag pole area
    g.lineTo(px + 46, py + 2); g.lineTo(px + 32, py + 6);
    g.fill();
    g.strokeStyle = '#4a3a24'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(px + 32, py - 2); g.lineTo(px + 32, py + 14); g.stroke();
  } else if (ch === 'V') {
    g.fillStyle = '#e6d7b8'; g.fillRect(px + 14, py + 30, 36, 24);
    g.fillStyle = '#a34a32';
    g.beginPath();
    g.moveTo(px + 10, py + 32); g.lineTo(px + 32, py + 14); g.lineTo(px + 54, py + 32);
    g.closePath(); g.fill();
    g.fillStyle = '#5d4c33'; g.fillRect(px + 27, py + 40, 10, 14);
    g.fillStyle = '#ffd97a'; g.fillRect(px + 17, py + 38, 7, 7);
  } else if (ch === '=') {
    g.fillStyle = 'rgba(90,70,40,0.35)';
    g.fillRect(px, py + 26, TILE, 3); g.fillRect(px, py + 38, TILE, 3);
  }
  g.strokeStyle = 'rgba(40,30,16,0.28)'; g.lineWidth = 1;
  g.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
}

function drawHighlights(g, s, ui, time) {
  const pulse = 0.5 + 0.5 * Math.sin(time / 260);
  if (ui.reach) {
    for (const node of ui.reach.values()) {
      const px = BOARD.x + node.x * TILE, py = BOARD.y + node.y * TILE;
      g.fillStyle = `rgba(70,150,255,${0.20 + pulse * 0.09})`;
      g.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
      g.strokeStyle = 'rgba(160,210,255,0.9)'; g.lineWidth = 2;
      g.strokeRect(px + 3, py + 3, TILE - 6, TILE - 6);
    }
  }
  if (ui.attackTiles) {
    for (const k of ui.attackTiles) {
      const [x, y] = k.split(',').map(Number);
      if (ui.reach && ui.reach.has(k)) continue;
      const px = BOARD.x + x * TILE, py = BOARD.y + y * TILE;
      g.fillStyle = `rgba(230,60,40,${0.26 + pulse * 0.10})`;
      g.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
      g.strokeStyle = 'rgba(255,120,90,0.75)'; g.lineWidth = 1.5;
      g.strokeRect(px + 4, py + 4, TILE - 8, TILE - 8);
    }
  }
  if (ui.path && ui.path.length > 1) {
    g.strokeStyle = '#ffe9a8'; g.lineWidth = 4; g.lineCap = 'round';
    g.beginPath();
    ui.path.forEach((p, i) => {
      const { cx, cy } = tileCenter(p.x, p.y);
      if (i === 0) g.moveTo(cx, cy); else g.lineTo(cx, cy);
    });
    g.stroke();
  }
  // Target markers on attackable / healable units.
  for (const u of ui.targets || []) {
    const { cx, cy } = tileCenter(u.x, u.y);
    g.strokeStyle = u.side === 'enemy' ? '#ff5040' : '#7fe870';
    g.lineWidth = 3;
    const r = 26 + pulse * 3;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      g.beginPath();
      g.moveTo(cx + sx * r, cy + sy * r - sy * 12);
      g.lineTo(cx + sx * r, cy + sy * r);
      g.lineTo(cx + sx * r - sx * 12, cy + sy * r);
      g.stroke();
    }
  }
  // Cursor
  const c = s.cursor;
  g.strokeStyle = '#fff3c4'; g.lineWidth = 3;
  g.strokeRect(BOARD.x + c.x * TILE + 2, BOARD.y + c.y * TILE + 2, TILE - 4, TILE - 4);
}

function drawUnit(g, s, u, ui, time) {
  const cx = BOARD.x + u.px * TILE + TILE / 2;
  const cy = BOARD.y + u.py * TILE + TILE / 2;
  const big = u.type === 'brute';
  const r = big ? 26 : 22;
  const player = u.side === 'player';
  const bob = u.acted ? 0 : Math.sin(time / 420 + u.id * 1.7) * 1.6;
  // shadow
  g.fillStyle = 'rgba(0,0,0,0.32)';
  g.beginPath(); g.ellipse(cx, cy + r - 2, r * 0.85, 7, 0, 0, Math.PI * 2); g.fill();
  // token body
  const grad = g.createRadialGradient(cx - 7, cy - 9 + bob, 4, cx, cy + bob, r + 4);
  if (player) { grad.addColorStop(0, '#7db4f0'); grad.addColorStop(1, '#2456a8'); }
  else { grad.addColorStop(0, '#f08a6d'); grad.addColorStop(1, '#a82c1e'); }
  g.fillStyle = u.acted && player ? '#5a6a80' : grad;
  g.beginPath(); g.arc(cx, cy + bob, r, 0, Math.PI * 2); g.fill();
  g.lineWidth = 3;
  g.strokeStyle = ui.selectedId === u.id ? '#ffe066' : player ? '#dbeafe' : '#ffd9d0';
  g.stroke();
  g.lineWidth = 1.5;
  g.strokeStyle = 'rgba(255,255,255,0.45)';
  g.beginPath(); g.arc(cx, cy + bob, r - 5, 0, Math.PI * 2); g.stroke();
  // class glyph
  text(g, CLASSES[u.type].glyph, cx, cy + bob + 1, big ? 26 : 22, '#ffffff', 'center', true);
  // acted check
  if (u.acted && player) text(g, '✓', cx + r - 4, cy - r + 6, 16, '#b8f0a8', 'center', true);
  // HP bar
  const bw = 46, bx = cx - bw / 2, by = cy + r + 3;
  g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(bx - 1, by - 1, bw + 2, 8);
  const frac = u.hp / u.maxHp;
  g.fillStyle = frac > 0.5 ? '#5fd35f' : frac > 0.25 ? '#e8b64c' : '#e84c3d';
  g.fillRect(bx, by, bw * frac, 6);
  text(g, String(u.hp), cx, by + 13, 11, '#ffffff', 'center', true);
}

function drawHud(g, s, ui) {
  g.fillStyle = '#241a12'; g.fillRect(0, 0, 1280, 80);
  g.fillStyle = GOLD; g.fillRect(0, 80, 1280, 3);
  text(g, '⚔ EMBERFALL TACTICS', 24, 30, 26, GOLD, 'left', true);
  text(g, s.level.title, 24, 60, 16, DIM);
  const phaseText = s.phase === 'player' ? 'YOUR PHASE'
    : s.phase === 'enemy' ? 'ENEMY PHASE' : 'BATTLE OVER';
  const phaseColor = s.phase === 'player' ? '#7db4f0' : s.phase === 'enemy' ? '#ff8a70' : GOLD;
  roundRect(g, 520, 14, 240, 52, 10);
  g.fillStyle = '#171008'; g.fill();
  g.strokeStyle = phaseColor; g.lineWidth = 2; g.stroke();
  text(g, `TURN ${s.turn}`, 640, 30, 20, INK, 'center', true);
  text(g, phaseText, 640, 54, 15, phaseColor, 'center', true);
  text(g, `Objective: ${s.level.goalText}`, 1256, 28, 18, INK, 'right', true);
  text(g, `Your squad ${alive(s, 'player').length}  ·  Enemies left ${alive(s, 'enemy').length}` +
    (s.level.objective === 'survive' ? `  ·  Hold ${Math.max(0, s.level.surviveTurns - s.turn + 1)} more turns` : ''),
    1256, 56, 16, DIM, 'right');
  // bottom hint bar
  g.fillStyle = '#241a12'; g.fillRect(0, 676, 1280, 44);
  g.fillStyle = GOLD; g.fillRect(0, 676, 1280, 2);
  text(g, ui.hint, 24, 698, 16, DIM);
  text(g, 'Click select/move/attack · Arrows+Enter · Tab next unit · E end turn · P help · M sound ' +
    (ui.muted ? 'OFF' : 'ON'), 1256, 698, 14, '#8d7c5f', 'right');
}

export const BUTTONS = [
  { id: 'end', label: '▶  END TURN  (E)', x: PANEL.x + 16, y: 560, w: 200, h: 46 },
  { id: 'wait', label: 'Wait', x: PANEL.x + 228, y: 560, w: 92, h: 46 },
  { id: 'help', label: 'Help (P)', x: PANEL.x + 332, y: 560, w: 96, h: 46 },
  { id: 'restart', label: 'Restart (R)', x: PANEL.x + 16, y: 614, w: 200, h: 34 },
  { id: 'menu', label: 'Chapters', x: PANEL.x + 228, y: 614, w: 200, h: 34 },
];

function drawPanel(g, s, ui) {
  roundRect(g, PANEL.x, PANEL.y, PANEL.w, PANEL.h, 12);
  g.fillStyle = '#2b2015'; g.fill();
  g.strokeStyle = '#57452c'; g.lineWidth = 2; g.stroke();
  const x = PANEL.x + 18;
  let y = PANEL.y + 26;
  const sel = s.units.find((u) => u.id === ui.selectedId && u.alive);
  const hoverUnit = s.hover ? unitAt(s, s.hover.x, s.hover.y) : null;
  const focus = hoverUnit || sel;

  if (focus) {
    const c = CLASSES[focus.type];
    const terr = terrainAt(s, focus.x, focus.y);
    text(g, `${focus.side === 'player' ? '◆' : '◇'} ${c.name}`, x, y, 24,
      focus.side === 'player' ? '#9cc8ff' : '#ffab94', 'left', true);
    text(g, c.desc, x, y + 26, 14, DIM);
    y += 52;
    const stats = [
      ['HP', `${focus.hp} / ${focus.maxHp}`], ['ATK', focus.atk],
      ['DEF', focus.def], ['MOV', focus.mov],
      ['RANGE', focus.range[0] === focus.range[1] ? focus.range[0] : `${focus.range[0]}–${focus.range[1]}`],
      ['GROUND', `${terr.name} (+${terr.def} def)`],
    ];
    stats.forEach(([label, value], i) => {
      const sx = x + (i % 3) * 140, sy = y + Math.floor(i / 3) * 44;
      roundRect(g, sx, sy - 16, 130, 38, 7);
      g.fillStyle = '#1d150d'; g.fill();
      text(g, label, sx + 10, sy - 4, 11, '#9a865f', 'left', true);
      text(g, String(value), sx + 10, sy + 13, 16, INK, 'left', true);
    });
    y += 96;
    if (focus.side === 'player') {
      text(g, focus.acted ? 'Already acted this turn.'
        : focus.moved ? 'Moved — now attack, heal or Wait.'
        : 'Blue tiles: move range · Red: attack range', x, y, 15, '#bcd6a8');
      y += 24;
    }
  } else {
    text(g, 'Select a blue unit', x, y, 22, INK, 'left', true);
    text(g, 'Blue tiles show where it can move;', x, y + 28, 15, DIM);
    text(g, 'red tiles show where it can strike.', x, y + 50, 15, DIM);
    y += 84;
  }

  // Combat forecast
  const fc = ui.forecast;
  if (fc) {
    roundRect(g, x, y, PANEL.w - 36, 92, 9);
    g.fillStyle = '#3d1d14'; g.fill();
    g.strokeStyle = '#c96a4a'; g.lineWidth = 2; g.stroke();
    text(g, `⚔ ${CLASSES[fc.atk.type].name} → ${CLASSES[fc.def.type].name}`,
      x + 14, y + 20, 18, '#ffd9c4', 'left', true);
    text(g, `Damage ${fc.f.dmg}${fc.f.lethal ? '  (LETHAL!)' : ''} · Hit ${fc.f.hit}% · Crit ${fc.f.crit}%` +
      (fc.f.flank ? ` · Flank +${fc.f.flank}` : ''), x + 14, y + 46, 16, INK);
    text(g, fc.f.canCounter
      ? `Counterattack: ${fc.f.counter} damage back`
      : 'No counterattack (out of their range)', x + 14, y + 70, 15, DIM);
    y += 104;
  }

  // Terrain legend
  text(g, 'TERRAIN', x, y + 6, 13, '#9a865f', 'left', true);
  y += 22;
  const legend = [['F', 'Forest +2 def, move 2'], ['M', 'Mountain +3 def, move 3'],
    ['#', 'Fort +3 def, heals'], ['V', 'Village +1 def, heals'], ['~', 'River: impassable']];
  legend.forEach(([ch, label], i) => {
    const lx = x + (i % 2) * 212, ly = y + Math.floor(i / 2) * 24;
    g.fillStyle = TERRAIN[ch].color; g.fillRect(lx, ly - 8, 16, 16);
    g.strokeStyle = 'rgba(0,0,0,0.4)'; g.strokeRect(lx, ly - 8, 16, 16);
    text(g, label, lx + 22, ly, 13.5, DIM);
  });
  y += 78;

  // Battle log
  text(g, 'BATTLE LOG', x, y, 13, '#9a865f', 'left', true);
  y += 20;
  for (const line of s.log.slice(-4)) {
    text(g, '· ' + line, x, y, 14, '#d8c9a4');
    y += 20;
  }

  // Buttons
  for (const b of BUTTONS) {
    const enabled = ui.buttonsEnabled && (b.id !== 'wait' || !!sel);
    roundRect(g, b.x, b.y, b.w, b.h, 9);
    g.fillStyle = b.id === 'end' && enabled ? '#8a5a16' : '#1d150d';
    g.fill();
    g.strokeStyle = enabled ? GOLD : '#57452c'; g.lineWidth = 2; g.stroke();
    text(g, b.label, b.x + b.w / 2, b.y + b.h / 2, b.h > 40 ? 18 : 15,
      enabled ? INK : '#77694e', 'center', true);
  }
}

function drawBanner(g, s, time) {
  if (!s.banner) return;
  const age = time - s.banner.since;
  if (age > 1600) return;
  const alpha = age < 200 ? age / 200 : age > 1250 ? (1600 - age) / 350 : 1;
  g.save();
  g.globalAlpha = Math.max(0, alpha);
  g.fillStyle = 'rgba(16,10,6,0.82)';
  g.fillRect(0, 300, 1280, 110);
  g.fillStyle = s.banner.color; g.fillRect(0, 300, 1280, 3); g.fillRect(0, 407, 1280, 3);
  text(g, s.banner.text, 640, 355, 46, s.banner.color, 'center', true);
  g.restore();
}

function overlay(g, title, titleColor) {
  g.fillStyle = 'rgba(12,8,5,0.78)'; g.fillRect(0, 0, 1280, 720);
  roundRect(g, 240, 70, 800, 580, 18);
  g.fillStyle = '#2b2015'; g.fill();
  g.strokeStyle = GOLD; g.lineWidth = 3; g.stroke();
  text(g, title, 640, 128, 44, titleColor, 'center', true);
}

export const LEVEL_CARDS = LEVELS.map((_, i) => ({
  x: 300, y: 300 + i * 104, w: 680, h: 88,
}));

function drawTitle(g, s, ui) {
  overlay(g, '⚔ EMBERFALL TACTICS', GOLD);
  text(g, 'Command five heroes across three battles. Terrain is armour,', 640, 176, 19, INK, 'center');
  text(g, 'flanking is damage, and every enemy answers back.', 640, 204, 19, INK, 'center');
  text(g, 'Choose a chapter:', 640, 262, 18, DIM, 'center', true);
  LEVELS.forEach((level, i) => {
    const card = LEVEL_CARDS[i];
    const hover = ui.mouse && ui.mouse.x >= card.x && ui.mouse.x <= card.x + card.w &&
      ui.mouse.y >= card.y && ui.mouse.y <= card.y + card.h;
    roundRect(g, card.x, card.y, card.w, card.h, 12);
    g.fillStyle = hover ? '#4a3517' : '#1d150d'; g.fill();
    g.strokeStyle = hover ? GOLD : '#57452c'; g.lineWidth = 2; g.stroke();
    text(g, level.title, card.x + 26, card.y + 28, 23, INK, 'left', true);
    text(g, `Objective: ${level.goalText}  ·  ${level.player.length} heroes vs ${level.enemy.length} enemies`,
      card.x + 26, card.y + 60, 16, DIM);
    text(g, '▶', card.x + card.w - 40, card.y + 44, 28, GOLD, 'center', true);
  });
  text(g, 'Mouse or keyboard (arrows + Enter) · Tab next unit · E end turn · P help',
    640, 628, 15, '#9a865f', 'center');
}

function drawHelp(g) {
  overlay(g, 'HOW TO PLAY', GOLD);
  const lines = [
    ['Goal', 'Each chapter has its own objective: rout, seize the fort, or survive.'],
    ['Move', 'Click a blue hero, then a blue tile. Forest costs 2, mountains 3, rivers block.'],
    ['Attack', 'After moving, click a red-marked enemy. Hover first to see the forecast.'],
    ['Counter', 'Defenders strike back if you are inside their range — archers cannot counter up close.'],
    ['Terrain', 'Forest +2 defence, mountain/fort +3. Forts and villages heal each turn.'],
    ['Flanking', 'Attack with an ally on another side of the foe for +2 damage.'],
    ['Cleric', 'Click a wounded ally next to the cleric to heal 12 HP instead of attacking.'],
    ['Keys', 'Arrows + Enter · Tab next hero · E end turn · R restart · P help · M mute'],
  ];
  lines.forEach(([head, body], i) => {
    const y = 196 + i * 52;
    text(g, head, 320, y, 19, GOLD, 'left', true);
    text(g, body, 470, y, 17, INK);
  });
  text(g, 'Click anywhere or press P to return', 640, 628, 16, DIM, 'center');
}

function drawResult(g, s, ui) {
  const win = s.result === 'victory';
  const r = rating(s);
  overlay(g, win ? '★ VICTORY ★' : 'DEFEAT', win ? GOLD : '#ff8a70');
  text(g, win ? s.level.goalText + ' — accomplished.' : 'Your squad has fallen…',
    640, 186, 21, INK, 'center');
  if (win) {
    g.beginPath(); g.arc(640, 300, 62, 0, Math.PI * 2);
    g.fillStyle = '#1d150d'; g.fill();
    g.strokeStyle = GOLD; g.lineWidth = 4; g.stroke();
    text(g, r.grade, 640, 302, 72, GOLD, 'center', true);
    text(g, 'RANK', 640, 386, 15, DIM, 'center', true);
  }
  const rows = [
    ['Turns taken', s.turn], ['Enemies defeated', s.kills],
    ['Heroes standing', `${r.survivors} / ${r.total}`],
    ['Damage dealt', s.damageDealt], ['Score', r.score],
  ];
  rows.forEach(([label, value], i) => {
    const y = 436 + i * 34;
    text(g, label, 480, y, 19, DIM, 'right');
    text(g, String(value), 520, y, 19, INK, 'left', true);
  });
  text(g, ui.hasNext && win ? 'Press Enter for the next chapter · R replay · Esc chapters'
    : 'Press R to retry · Esc for chapters', 640, 628, 17, GOLD, 'center', true);
}

export function draw(g, s, ui, time) {
  g.save();
  if (s.shake > 0) {
    const m = s.shake * 6;
    g.translate((Math.random() - 0.5) * m, (Math.random() - 0.5) * m);
  }
  g.fillStyle = '#171008'; g.fillRect(-10, -10, 1300, 740);
  for (let y = 0; y < ROWS; y++)
    for (let x = 0; x < COLS; x++) drawTerrainTile(g, s, x, y);
  g.strokeStyle = '#57452c'; g.lineWidth = 4;
  g.strokeRect(BOARD.x - 2, BOARD.y - 2, BOARD.w + 4, BOARD.h + 4);
  drawHighlights(g, s, ui, time);
  const sorted = [...s.units].filter((u) => u.alive).sort((a, b) => a.py - b.py);
  for (const u of sorted) drawUnit(g, s, u, ui, time);
  // particles
  for (const p of s.particles) {
    g.globalAlpha = Math.max(0, 1 - p.t / p.life);
    g.fillStyle = p.color;
    g.beginPath(); g.arc(p.x, p.y, p.r, 0, Math.PI * 2); g.fill();
  }
  g.globalAlpha = 1;
  // floating combat text
  for (const f of s.floaters) {
    const { cx, cy } = tileCenter(f.x, f.y);
    const rise = f.t * 46;
    g.globalAlpha = Math.max(0, 1 - f.t / 1.25);
    g.font = 'bold 26px Georgia, serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 5; g.strokeStyle = 'rgba(0,0,0,0.75)';
    g.strokeText(f.text, cx, cy - 34 - rise);
    g.fillStyle = f.color;
    g.fillText(f.text, cx, cy - 34 - rise);
  }
  g.globalAlpha = 1;
  drawHud(g, s, ui);
  drawPanel(g, s, ui);
  drawBanner(g, s, time);
  if (ui.screen === 'title') drawTitle(g, s, ui);
  else if (ui.screen === 'help') drawHelp(g);
  else if (ui.screen === 'result') drawResult(g, s, ui);
  g.restore();
}
