// Static game data: terrain, unit classes and the three campaign maps.
// Terrain letters in the map rows: . plain  = road  F forest  M mountain
// ~ water  # fort  V village. Terrain drives movement cost and defence.

export const COLS = 12;
export const ROWS = 9;

export const TERRAIN = {
  '.': { name: 'Plain',    cost: 1,        def: 0, avoid: 0,  color: '#8fae5d', dark: '#7d9c4f' },
  '=': { name: 'Road',     cost: 1,        def: 0, avoid: 0,  color: '#c9b083', dark: '#b89d6e' },
  'F': { name: 'Forest',   cost: 2,        def: 2, avoid: 15, color: '#4e7d46', dark: '#40683a' },
  'M': { name: 'Mountain', cost: 3,        def: 3, avoid: 10, color: '#9a8d7d', dark: '#7e7263' },
  '~': { name: 'River',    cost: Infinity, def: 0, avoid: 0,  color: '#4a7fa5', dark: '#3a6a8c' },
  '#': { name: 'Fort',     cost: 2,        def: 3, avoid: 10, color: '#b8a888', dark: '#9c8c6c', heal: 4 },
  'V': { name: 'Village',  cost: 1,        def: 1, avoid: 5,  color: '#a8b06a', dark: '#939c57', heal: 3 },
};

// hp / atk / def / mov / range [min,max] / glyph drawn on the token.
export const CLASSES = {
  knight:  { name: 'Knight',  hp: 30, atk: 11, def: 6, mov: 4, range: [1, 1], glyph: 'K', desc: 'Armoured melee anchor' },
  archer:  { name: 'Archer',  hp: 22, atk: 10, def: 3, mov: 4, range: [2, 3], glyph: 'A', desc: 'Longbow, strikes from afar' },
  cavalry: { name: 'Cavalry', hp: 26, atk: 12, def: 4, mov: 7, range: [1, 1], glyph: 'C', desc: 'Fast lance, flanking charge' },
  mage:    { name: 'Mage',    hp: 20, atk: 13, def: 2, mov: 4, range: [1, 2], glyph: 'M', desc: 'Ember magic ignores armour' , magic: true },
  cleric:  { name: 'Cleric',  hp: 22, atk: 6,  def: 3, mov: 4, range: [1, 1], glyph: '+', desc: 'Heals allies for 12 HP', heal: 12 },
  raider:  { name: 'Raider',  hp: 26, atk: 10, def: 4, mov: 5, range: [1, 1], glyph: 'R', desc: 'Bandit axeman' },
  bowman:  { name: 'Bowman',  hp: 20, atk: 9,  def: 2, mov: 4, range: [2, 3], glyph: 'B', desc: 'Bandit bowman' },
  lancer:  { name: 'Lancer',  hp: 24, atk: 11, def: 3, mov: 7, range: [1, 1], glyph: 'L', desc: 'Raider horseman' },
  hexer:   { name: 'Hexer',   hp: 18, atk: 12, def: 1, mov: 4, range: [1, 2], glyph: 'H', desc: 'Dark magic, ignores armour', magic: true },
  brute:   { name: 'Brute',   hp: 38, atk: 12, def: 5, mov: 3, range: [1, 1], glyph: 'X', desc: 'Huge, slow, terrifying' },
};

export const LEVELS = [
  {
    id: 'ford',
    title: 'Chapter 1 · The Ember Ford',
    objective: 'rout',
    goalText: 'Rout every raider',
    brief: 'Raiders hold the river ford. Cross, use the forest for cover, and wipe them out.',
    map: [
      '..F....~~.F.',
      '.F..==.~~...',
      '....==.~~.F.',
      '..F.==.~~...',
      'V...=====F..',
      '....==.~~...',
      '.F..==.~~.M.',
      '....==.~~.MM',
      '..F....~~...',
    ],
    player: [
      ['knight', 1, 4], ['archer', 0, 3], ['cavalry', 1, 6],
      ['mage', 0, 5], ['cleric', 0, 4],
    ],
    enemy: [
      ['raider', 8, 4], ['raider', 9, 2], ['bowman', 10, 5],
      ['lancer', 9, 7], ['raider', 9, 6], ['hexer', 11, 3],
    ],
  },
  {
    id: 'fort',
    title: 'Chapter 2 · Seize Ashen Fort',
    objective: 'seize',
    goalText: 'Seize the fort (move onto it)',
    brief: 'The old fort commands the valley. Fight through the woods and plant your banner on its gate.',
    map: [
      'MM...F...F..',
      'M..F....F.#.',
      '..F..==...F.',
      '.F...==.F...',
      'V....==.....',
      '..F..==..F..',
      '.F...==.F...',
      '....F==.....',
      '..F....F..V.',
    ],
    player: [
      ['knight', 1, 4], ['archer', 0, 3], ['cavalry', 1, 6],
      ['mage', 0, 5], ['cleric', 0, 4], ['archer', 1, 2],
    ],
    enemy: [
      ['raider', 8, 4], ['bowman', 9, 2], ['lancer', 8, 7],
      ['raider', 10, 5], ['hexer', 10, 1], ['brute', 9, 1],
      ['raider', 7, 3],
    ],
  },
  {
    id: 'hold',
    title: 'Chapter 3 · Hold the Village',
    objective: 'survive',
    surviveTurns: 6,
    goalText: 'Survive 6 turns',
    brief: 'Waves of raiders want the village stores. Hold the line until the militia arrives on turn 7.',
    map: [
      '..F..M..F...',
      '.F...M...F..',
      '....F....M..',
      '..V..==..F..',
      '.V.V.==.....',
      '..V..==..F..',
      '....F....M..',
      '.F...M...F..',
      '..F..M..F...',
    ],
    player: [
      ['knight', 3, 4], ['archer', 2, 3], ['cavalry', 3, 6],
      ['mage', 2, 5], ['cleric', 1, 4], ['knight', 4, 2],
    ],
    enemy: [
      ['raider', 9, 4], ['lancer', 10, 2], ['bowman', 10, 6],
      ['raider', 8, 7], ['hexer', 11, 4], ['brute', 10, 1],
      ['lancer', 11, 7],
    ],
  },
];
