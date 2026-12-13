// units-roster.js — warden classes, the ash-born, and the permadeath-lite roster.
// A warden who falls is gone for the rest of the campaign; survivors level up.

export const CLASSES = {
  warden:  { label: 'Warden',    face: '♞', weapon: 'Ember blade', hp: 30, atk: 11, def: 5, spd: 7,  move: 4, minR: 1, maxR: 1, hit: 8,  evade: 8,  color: '#3fa9f5' },
  lancer:  { label: 'Lancer',    face: '♜', weapon: 'Ash spear',   hp: 26, atk: 10, def: 4, spd: 9,  move: 5, minR: 1, maxR: 2, hit: 6,  evade: 12, color: '#39d0c4' },
  archer:  { label: 'Archer',    face: '♝', weapon: 'Pine bow',    hp: 22, atk: 10, def: 2, spd: 10, move: 4, minR: 2, maxR: 3, hit: 12, evade: 14, color: '#7ed957' },
  mage:    { label: 'Embermage', face: '♟', weapon: 'Cinder hex',  hp: 20, atk: 13, def: 1, spd: 6,  move: 4, minR: 1, maxR: 2, hit: 10, evade: 6,  color: '#c792ff', magic: true },
  cleric:  { label: 'Cleric',    face: '♔', weapon: 'Dawn mace',   hp: 24, atk: 8,  def: 3, spd: 8,  move: 4, minR: 1, maxR: 1, hit: 8,  evade: 10, color: '#ffd94d', heal: 11 },
  husk:    { label: 'Ash Husk',  face: '♟', weapon: 'Rust cleaver', hp: 24, atk: 9,  def: 3, spd: 5,  move: 4, minR: 1, maxR: 1, hit: 2,  evade: 4,  color: '#ff7a5c' },
  stinger: { label: 'Stinger',   face: '♞', weapon: 'Glass sting',  hp: 18, atk: 10, def: 1, spd: 9, move: 6, minR: 1, maxR: 1, hit: 8,  evade: 18, color: '#ff4d6d' },
  brute:   { label: 'Cinder Brute', face: '♜', weapon: 'Slag maul', hp: 36, atk: 12, def: 5, spd: 4,  move: 3, minR: 1, maxR: 1, hit: 0,  evade: 0,  color: '#e04e12', shover: true },
  hexer:   { label: 'Hexer',     face: '♝', weapon: 'Ash curse',    hp: 19, atk: 11, def: 1, spd: 7,  move: 4, minR: 1, maxR: 2, hit: 8,  evade: 8,  color: '#b04dff', magic: true },
  tyrant:  { label: 'ASH TYRANT', face: '♚', weapon: 'Thronebrand', hp: 52, atk: 15, def: 6, spd: 8,  move: 4, minR: 1, maxR: 2, hit: 10, evade: 8,  color: '#ff2222', boss: true, shover: true },
};

const WARDEN_NAMES = [
  ['warden', 'Kael'], ['lancer', 'Runa'], ['archer', 'Sef'],
  ['mage', 'Ilya'], ['cleric', 'Maren'],
];
const FOE_NAMES = ['Vex', 'Morra', 'Skarn', 'Ulf', 'Hessa', 'Drog', 'Nyx', 'Bram'];

let nextId = 1;
export function makeUnit(cls, name, side, x, y) {
  const c = CLASSES[cls];
  return {
    id: nextId++, cls, name, side, x, y, ...c,
    maxHp: c.hp, hp: c.hp, level: 1, xp: 0, kills: 0,
    acted: false, alive: true, fallen: false,
  };
}

/** Fresh campaign roster (permadeath-lite: fallen wardens stay fallen). */
export function makeRoster() {
  return WARDEN_NAMES.map(([cls, name]) => makeUnit(cls, name, 'player', 0, 0));
}
export function makeEnemies(map) {
  return map.enemies.map(([cls, x, y], i) =>
    makeUnit(cls, cls === 'tyrant' ? 'Ash Tyrant' : FOE_NAMES[i % FOE_NAMES.length], 'enemy', x, y));
}

/** XP + level-up: +3 max HP, +1 atk, +1 spd every other level. Returns true if levelled. */
export function gainXp(unit, amount) {
  if (unit.side !== 'player' || !unit.alive) return false;
  unit.xp += amount;
  if (unit.xp >= 100) {
    unit.xp -= 100; unit.level++;
    unit.maxHp += 3; unit.hp = Math.min(unit.maxHp, unit.hp + 3);
    unit.atk++; if (unit.level % 2 === 0) unit.spd++;
    return true;
  }
  return false;
}
