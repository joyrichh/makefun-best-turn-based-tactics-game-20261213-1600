// maps-terrain.js — the three campaign maps and what every tile does.
// Terrain is the weapon: hills raise hit/damage, forests give cover,
// fire pits and chasms punish a good shove.

export const COLS = 12, ROWS = 9, TILE = 68;

export const TERRAIN = {
  '.': { name: 'Ashfield',  cost: 1,        cover: 0,  elev: 0, icon: '' },
  'F': { name: 'Pinewood',  cost: 2,        cover: 20, elev: 0, icon: '♣' },
  'H': { name: 'High ground', cost: 2,      cover: 0,  elev: 1, icon: '▲' },
  '#': { name: 'Ruined wall', cost: Infinity, cover: 0, elev: 0, icon: '▦', blocks: true, blocksSight: true },
  '~': { name: 'Ember river', cost: 2,      cover: 0,  elev: 0, icon: '≈', evade: -10 },
  'B': { name: 'Bridge',    cost: 1,        cover: 0,  elev: 0, icon: '═' },
  '*': { name: 'Fire pit',  cost: 2,        cover: 0,  elev: 0, icon: '♨', hazard: 8 },
  'X': { name: 'Chasm',     cost: Infinity, cover: 0,  elev: 0, icon: '▼', chasm: true },
  'S': { name: 'Warden shrine', cost: 1,    cover: 10, elev: 0, icon: '✚', heal: 4 },
  'T': { name: 'Ash throne', cost: 1,       cover: 10, elev: 1, icon: '♛' },
};

export const MAPS = [
  {
    name: 'Ember Ford',
    objective: 'Rout the ash-born raiders. The ford is the only dry crossing — hold it, or shove them into the fire pits.',
    rows: [
      '....FF......',
      '..F....H..*.',
      '.....~~...F.',
      '.H...~~..#..',
      '.....BB.....',
      '..F..~~..*..',
      '....*~~.....',
      '.#...~~..F..',
      '....FF...H..',
    ],
    players: [[1, 4], [1, 2], [2, 6], [0, 3], [0, 5]],
    enemies: [
      ['husk', 8, 3], ['stinger', 9, 5], ['brute', 8, 6],
      ['hexer', 10, 2], ['husk', 9, 1], ['stinger', 7, 4],
    ],
  },
  {
    name: 'The Shattered Stair',
    objective: 'Cross the chasm stair. One bridge, high ground on both lips — a shove here is a death sentence.',
    rows: [
      '......X.....',
      '..HH..X..FF.',
      '.H.F..X...*.',
      '....*.X..H..',
      '..F...B...#.',
      '.#....X..F..',
      '....H.X.....',
      '..FF..X..H..',
      '......X..*..',
    ],
    players: [[1, 4], [2, 2], [1, 6], [0, 3], [0, 5]],
    enemies: [
      ['brute', 8, 4], ['stinger', 9, 3], ['hexer', 10, 6],
      ['husk', 8, 1], ['husk', 9, 7], ['stinger', 7, 5], ['hexer', 10, 2],
    ],
  },
  {
    name: 'Throne of Ash',
    objective: 'Break the Ash Tyrant on his throne. His guard will hunt your weakest warden — bait them into the pits.',
    rows: [
      '..#......#..',
      '..#...T...#.',
      '....F..F....',
      '.*...##...*.',
      '.....SS.....',
      '..H......H..',
      '....F..F....',
      '.#...**...#.',
      '............',
    ],
    players: [[5, 8], [3, 7], [8, 7], [4, 8], [7, 8]],
    enemies: [
      ['tyrant', 6, 1], ['brute', 4, 2], ['brute', 8, 2],
      ['hexer', 3, 1], ['hexer', 9, 1], ['stinger', 5, 4], ['stinger', 7, 4],
    ],
  },
];

export function terrainAt(map, x, y) {
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return null;
  return TERRAIN[map.rows[y][x]];
}
export function tileChar(map, x, y) { return map.rows[y][x]; }
export const key = (x, y) => x + ',' + y;
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
export const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
