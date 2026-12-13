// Battle engine: state, movement ranges (Dijkstra over terrain costs),
// combat maths with terrain defence / flanking / counters, enemy AI plans
// and objective checks. Pure logic — rendering and input live elsewhere.
import { COLS, ROWS, TERRAIN, CLASSES, LEVELS } from './data.js';
import { makeRng, hashSeed } from './rng.js';

export const key = (x, y) => x + ',' + y;
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
export const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

let nextId = 1;
function spawn(side, [type, x, y]) {
  const c = CLASSES[type];
  return {
    id: nextId++, side, type, x, y,
    hp: c.hp, maxHp: c.hp, atk: c.atk, def: c.def, mov: c.mov,
    range: c.range, acted: false, moved: false, alive: true,
    px: x, py: y, // render position (tiles, fractional while sliding)
  };
}

export function newBattle(levelIndex) {
  const level = LEVELS[levelIndex];
  nextId = 1;
  return {
    levelIndex, level,
    grid: level.map.map((row) => row.split('')),
    units: [
      ...level.player.map((u) => spawn('player', u)),
      ...level.enemy.map((u) => spawn('enemy', u)),
    ],
    turn: 1, phase: 'player', // 'player' | 'enemy' | 'over'
    selectedId: null, cursor: { x: 1, y: 4 }, hover: null,
    log: ['Turn 1 — your move, commander.'],
    rng: makeRng(hashSeed(level.id) ^ 0x9e3779b9),
    result: null, kills: 0, losses: 0, damageDealt: 0,
    banner: null, floaters: [], particles: [], shake: 0,
  };
}

export const terrainAt = (s, x, y) => TERRAIN[s.grid[y][x]];
export const unitAt = (s, x, y) =>
  s.units.find((u) => u.alive && u.x === x && u.y === y) || null;
export const alive = (s, side) => s.units.filter((u) => u.alive && u.side === side);

// Tiles a unit can reach this turn: Dijkstra where entering a tile costs
// its terrain cost; enemies block passage, allies may be passed through
// but not stopped on. Returns Map key -> {x,y,cost,path}.
export function movementRange(s, unit) {
  const best = new Map();
  const start = { x: unit.x, y: unit.y, cost: 0, path: [{ x: unit.x, y: unit.y }] };
  best.set(key(unit.x, unit.y), start);
  const queue = [start];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cur.x + dx, y = cur.y + dy;
      if (!inBounds(x, y)) continue;
      const step = terrainAt(s, x, y).cost;
      if (!isFinite(step)) continue;
      const occ = unitAt(s, x, y);
      if (occ && occ.side !== unit.side) continue;
      const cost = cur.cost + step;
      if (cost > unit.mov) continue;
      const prev = best.get(key(x, y));
      if (prev && prev.cost <= cost) continue;
      const node = { x, y, cost, path: [...cur.path, { x, y }] };
      best.set(key(x, y), node);
      queue.push(node);
    }
  }
  // Cannot stop on an ally's tile (except its own starting tile).
  for (const [k, node] of best) {
    const occ = unitAt(s, node.x, node.y);
    if (occ && occ.id !== unit.id) best.delete(k);
  }
  return best;
}

// Every tile the unit could attack from any tile it can reach (red zone),
// plus the subset attackable from where it currently stands.
export function attackRange(s, unit, reach) {
  const fromReach = new Set();
  const fromHere = new Set();
  const add = (cx, cy, set) => {
    for (let dx = -unit.range[1]; dx <= unit.range[1]; dx++) {
      for (let dy = -unit.range[1]; dy <= unit.range[1]; dy++) {
        const d = Math.abs(dx) + Math.abs(dy);
        if (d < unit.range[0] || d > unit.range[1]) continue;
        if (inBounds(cx + dx, cy + dy)) set.add(key(cx + dx, cy + dy));
      }
    }
  };
  for (const node of reach.values()) add(node.x, node.y, fromReach);
  add(unit.x, unit.y, fromHere);
  return { fromReach, fromHere };
}

export function targetsFrom(s, unit, x, y) {
  return s.units.filter((u) => {
    if (!u.alive || u.side === unit.side) return false;
    const d = Math.abs(u.x - x) + Math.abs(u.y - y);
    return d >= unit.range[0] && d <= unit.range[1];
  });
}

export function healTargetsFrom(s, unit, x, y) {
  if (!CLASSES[unit.type].heal) return [];
  return s.units.filter((u) =>
    u.alive && u.side === unit.side && u.id !== unit.id &&
    u.hp < u.maxHp && Math.abs(u.x - x) + Math.abs(u.y - y) === 1);
}

// Flanking: +2 damage when an ally of the attacker stands next to the
// defender on a different side than the attacker.
function flankBonus(s, atk, def) {
  const sides = new Set();
  for (const u of s.units) {
    if (!u.alive || u.side !== atk.side || dist(u, def) !== 1) continue;
    sides.add((u.x - def.x) + ',' + (u.y - def.y));
  }
  return sides.size >= 2 ? 2 : 0;
}

// Predicted outcome of atk striking def (no randomness applied yet).
export function forecast(s, atk, def) {
  const magic = !!CLASSES[atk.type].magic;
  const terr = terrainAt(s, def.x, def.y);
  const flank = flankBonus(s, atk, def);
  const dmg = Math.max(1, atk.atk + flank - (magic ? 0 : def.def) - terr.def);
  const hit = Math.max(55, Math.min(100, 92 - terr.avoid));
  const d = dist(atk, def);
  const canCounter = def.alive && d >= def.range[0] && d <= def.range[1];
  let counter = 0;
  if (canCounter) {
    const defMagic = !!CLASSES[def.type].magic;
    const atkTerr = terrainAt(s, atk.x, atk.y);
    counter = Math.max(1, def.atk - (defMagic ? 0 : atk.def) - atkTerr.def);
  }
  return { dmg, hit, crit: 12, flank, counter, canCounter,
           lethal: dmg >= def.hp };
}

function strike(s, atk, def, events) {
  const f = forecast(s, atk, def);
  const roll = s.rng() * 100;
  if (roll > f.hit) {
    events.push({ kind: 'miss', unit: def, text: 'MISS' });
    s.log.push(`${CLASSES[atk.type].name} missed ${CLASSES[def.type].name}.`);
    return;
  }
  const crit = s.rng() * 100 < f.crit;
  const dmg = crit ? Math.ceil(f.dmg * 1.6) : f.dmg;
  def.hp -= dmg;
  if (atk.side === 'player') s.damageDealt += dmg;
  events.push({ kind: crit ? 'crit' : 'hit', unit: def, text: (crit ? 'CRIT ' : '') + '-' + dmg });
  s.log.push(`${CLASSES[atk.type].name} hit ${CLASSES[def.type].name} for ${dmg}${crit ? ' (critical!)' : ''}.`);
  if (def.hp <= 0) {
    def.hp = 0; def.alive = false;
    events.push({ kind: 'death', unit: def, text: 'FALLEN' });
    s.log.push(`${CLASSES[def.type].name} has fallen.`);
    if (def.side === 'enemy') s.kills++; else s.losses++;
  }
}

// Resolve one attack including the defender's counterattack.
// Returns visual events for the renderer (floaters / particles / sound).
export function resolveAttack(s, atk, def) {
  const events = [{ kind: 'swing', unit: atk, target: def }];
  strike(s, atk, def, events);
  if (def.alive) {
    const d = dist(atk, def);
    if (d >= def.range[0] && d <= def.range[1]) {
      events.push({ kind: 'swing', unit: def, target: atk });
      strike(s, def, atk, events);
    }
  }
  atk.acted = true;
  checkEnd(s);
  return events;
}

export function resolveHeal(s, healer, target) {
  const amount = Math.min(CLASSES[healer.type].heal, target.maxHp - target.hp);
  target.hp += amount;
  healer.acted = true;
  s.log.push(`${CLASSES[healer.type].name} healed ${CLASSES[target.type].name} for ${amount}.`);
  return [{ kind: 'heal', unit: target, text: '+' + amount }];
}

// Win / lose evaluation after any action.
export function checkEnd(s) {
  if (s.result) return s.result;
  const players = alive(s, 'player').length;
  const enemies = alive(s, 'enemy').length;
  let result = null;
  if (players === 0) result = 'defeat';
  else if (s.level.objective === 'rout' && enemies === 0) result = 'victory';
  else if (s.level.objective === 'seize' && (enemies === 0 ||
           s.units.some((u) => u.alive && u.side === 'player' && s.grid[u.y][u.x] === '#')))
    result = 'victory';
  else if (s.level.objective === 'survive' && s.turn > s.level.surviveTurns)
    result = 'victory';
  if (result) { s.result = result; s.phase = 'over'; }
  return result;
}

export function rating(s) {
  const survivors = alive(s, 'player').length;
  const total = s.level.player.length;
  const score = survivors * 100 + s.kills * 40 - (s.turn - 1) * 25 -
    s.losses * 60 + (s.result === 'victory' ? 300 : 0);
  const grade = s.result !== 'victory' ? '—'
    : score >= total * 100 + 380 ? 'S'
    : score >= total * 100 + 220 ? 'A'
    : score >= total * 100 + 60 ? 'B' : 'C';
  return { score: Math.max(0, score), grade, survivors, total };
}

// ---- Enemy AI ------------------------------------------------------------
// For one enemy unit, choose {path, target|null}: prefer a killing blow,
// then highest expected damage (focus wounded units), otherwise advance
// toward the nearest player along the cheapest reachable tile.
export function planEnemy(s, unit) {
  const reach = movementRange(s, unit);
  let bestAttack = null;
  for (const node of reach.values()) {
    for (const target of targetsFrom(s, unit, node.x, node.y)) {
      const ghost = { ...unit, x: node.x, y: node.y };
      const f = forecast(s, ghost, target);
      const expected = (f.dmg * f.hit) / 100;
      const value = expected + (f.lethal ? 60 : 0) +
        (1 - target.hp / target.maxHp) * 8 - f.counter * 0.45 - node.cost * 0.1;
      if (!bestAttack || value > bestAttack.value)
        bestAttack = { path: node.path, target, value };
    }
  }
  if (bestAttack) return bestAttack;
  const foes = alive(s, unit.side === 'player' ? 'enemy' : 'player');
  // On a seize map the player's planner also pushes for the fort itself.
  const goals = [...foes];
  if (unit.side === 'player' && s.level.objective === 'seize')
    for (let y = 0; y < s.grid.length; y++)
      for (let x = 0; x < s.grid[y].length; x++)
        if (s.grid[y][x] === '#') goals.push({ x, y });
  let bestMove = null;
  for (const node of reach.values()) {
    const nearest = goals.length ? Math.min(...goals.map((f) =>
      Math.abs(f.x - node.x) + Math.abs(f.y - node.y))) : 0;
    const terrDef = terrainAt(s, node.x, node.y).def;
    const value = -nearest * 10 + terrDef * 2 - node.cost * 0.2 + s.rng() * 0.5;
    if (!bestMove || value > bestMove.value)
      bestMove = { path: node.path, target: null, value };
  }
  return bestMove || { path: [{ x: unit.x, y: unit.y }], target: null };
}

// Start-of-phase upkeep: terrain healing, acted flags reset.
export function beginPhase(s, side) {
  for (const u of s.units) {
    if (!u.alive || u.side !== side) continue;
    u.acted = false; u.moved = false;
    const heal = terrainAt(s, u.x, u.y).heal;
    if (heal && u.hp < u.maxHp) {
      u.hp = Math.min(u.maxHp, u.hp + heal);
      s.floaters.push({ x: u.x, y: u.y, text: '+' + heal, color: '#9fe870', t: 0 });
    }
  }
}
