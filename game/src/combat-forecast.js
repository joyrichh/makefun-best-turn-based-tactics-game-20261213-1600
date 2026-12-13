// combat-forecast.js — movement ranges, attack ranges and the damage forecast.
// Every number the panel shows is computed here: hit %, damage, counterattack,
// plus the elevation / cover / flanking modifiers that produced them.

import { COLS, ROWS, terrainAt, key, inBounds, manhattan } from './maps-terrain.js';

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const unitAt = (units, x, y) => units.find(u => u.alive && u.x === x && u.y === y);

/** Dijkstra movement range: Map key -> {x, y, cost, path:[{x,y}…]}. */
export function movementRange(map, units, unit) {
  const start = key(unit.x, unit.y);
  const best = new Map([[start, { x: unit.x, y: unit.y, cost: 0, path: [] }]]);
  const queue = [{ x: unit.x, y: unit.y, cost: 0, path: [] }];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    if (cur.cost > (best.get(key(cur.x, cur.y))?.cost ?? Infinity)) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inBounds(nx, ny)) continue;
      const t = terrainAt(map, nx, ny);
      if (!t || t.cost === Infinity) continue;
      const occ = unitAt(units, nx, ny);
      if (occ && occ.side !== unit.side) continue;          // enemies block
      const cost = cur.cost + t.cost;
      if (cost > unit.move) continue;
      const k = key(nx, ny);
      if (cost < (best.get(k)?.cost ?? Infinity)) {
        const node = { x: nx, y: ny, cost, path: [...cur.path, { x: nx, y: ny }] };
        best.set(k, node); queue.push(node);
      }
    }
  }
  // cannot end on an occupied tile (own tile is fine)
  for (const [k, node] of [...best]) {
    const occ = unitAt(units, node.x, node.y);
    if (occ && occ !== unit) best.delete(k);
  }
  return best;
}

/** Line of sight: ruined walls block ranged attacks. */
export function hasLineOfSight(map, a, b) {
  let x = a.x, y = a.y;
  const dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y);
  const sx = a.x < b.x ? 1 : -1, sy = a.y < b.y ? 1 : -1;
  let err = dx - dy, guard = 0;
  while ((x !== b.x || y !== b.y) && guard++ < 40) {
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
    if (x === b.x && y === b.y) break;
    if (terrainAt(map, x, y)?.blocksSight) return false;
  }
  return true;
}

/** Tiles a unit could strike from a given tile (the red overlay). */
export function attackTiles(map, unit, from) {
  const tiles = [];
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const d = Math.abs(x - from.x) + Math.abs(y - from.y);
    if (d < unit.minR || d > unit.maxR) continue;
    if (terrainAt(map, x, y)?.blocks) continue;
    if (unit.maxR > 1 && !hasLineOfSight(map, from, { x, y })) continue;
    tiles.push({ x, y });
  }
  return tiles;
}

export function canAttackFrom(map, attacker, from, target) {
  const d = manhattan(from, target);
  if (d < attacker.minR || d > attacker.maxR) return false;
  if (attacker.maxR > 1 && !hasLineOfSight(map, from, target)) return false;
  return true;
}

/** Flanking: an ally of the attacker stands beside the target (not the attacker). */
export function isFlanking(units, attacker, target) {
  return units.some(u => u.alive && u.side === attacker.side && u !== attacker &&
    manhattan(u, target) === 1);
}

/**
 * The full forecast for attacker striking target from `from`.
 * Returns hit %, damage, kill flag, counterattack, and named modifiers.
 */
export function forecast(map, units, attacker, from, target) {
  const aTile = terrainAt(map, from.x, from.y);
  const dTile = terrainAt(map, target.x, target.y);
  const mods = [];
  let hit = 85 + attacker.hit - target.evade;
  let dmg = attacker.atk - (attacker.magic ? Math.floor(target.def / 2) : target.def);

  const elevDiff = (aTile?.elev || 0) - (dTile?.elev || 0);
  if (elevDiff > 0) { hit += 10; dmg += 2; mods.push({ text: '▲ High ground +10 hit, +2 dmg', good: true }); }
  if (elevDiff < 0) { hit -= 10; dmg -= 1; mods.push({ text: '▼ Shooting uphill −10 hit', good: false }); }
  if (dTile?.cover) { hit -= dTile.cover; mods.push({ text: `♣ Cover −${dTile.cover} hit (${dTile.name})`, good: false }); }
  if (dTile?.evade) { hit -= dTile.evade; mods.push({ text: `≈ Exposed in river +${-dTile.evade} hit`, good: true }); }
  const flank = isFlanking(units, attacker, target);
  if (flank) { hit += 15; dmg += 2; mods.push({ text: '⚔ Flanking +15 hit, +2 dmg', good: true }); }
  if (attacker.magic) mods.push({ text: '✦ Magic ignores half defence', good: true });

  hit = clamp(hit, 35, 99);
  dmg = Math.max(1, dmg);
  const kills = dmg >= target.hp;

  let counter = null;
  if (!kills && canAttackFrom(map, target, target, { ...from, hp: attacker.hp })) {
    const back = forecastRaw(map, units, target, target, { ...attacker, x: from.x, y: from.y });
    counter = { hit: back.hit, dmg: Math.max(1, Math.floor(back.dmg * 0.7)), kills: Math.floor(back.dmg * 0.7) >= attacker.hp };
  }
  return { hit, dmg, kills, counter, mods, flank };
}
// counter uses the same math without recursing into its own counter
function forecastRaw(map, units, attacker, from, target) {
  const aTile = terrainAt(map, from.x, from.y), dTile = terrainAt(map, target.x, target.y);
  let hit = 85 + attacker.hit - target.evade;
  let dmg = attacker.atk - (attacker.magic ? Math.floor(target.def / 2) : target.def);
  const e = (aTile?.elev || 0) - (dTile?.elev || 0);
  if (e > 0) { hit += 10; dmg += 2; } if (e < 0) { hit -= 10; dmg -= 1; }
  if (dTile?.cover) hit -= dTile.cover;
  if (isFlanking(units, attacker, target)) { hit += 15; dmg += 2; }
  return { hit: clamp(hit, 35, 99), dmg: Math.max(1, dmg) };
}

/**
 * Shove preview: push target one tile directly away from `from`.
 * Landing in a fire pit burns, a chasm kills, a wall/unit slams.
 */
export function shovePreview(map, units, from, target) {
  const dx = Math.sign(target.x - from.x), dy = Math.sign(target.y - from.y);
  if (Math.abs(target.x - from.x) + Math.abs(target.y - from.y) !== 1) return null;
  const lx = target.x + dx, ly = target.y + dy;
  if (!inBounds(lx, ly)) return { kind: 'fall', x: lx, y: ly, dmg: 999, label: 'Shoved off the map — FALLS' };
  const t = terrainAt(map, lx, ly);
  const occ = unitAt(units, lx, ly);
  if (t.chasm) return { kind: 'fall', x: lx, y: ly, dmg: 999, label: 'Into the chasm — FALLS to death' };
  if (t.blocks || occ) return { kind: 'slam', x: target.x, y: target.y, dmg: 5, label: occ ? `Slammed into ${occ.name} — 5 dmg, no move` : 'Slammed into the wall — 5 dmg, no move' };
  if (t.hazard) return { kind: 'hazard', x: lx, y: ly, dmg: t.hazard, label: `Into the fire pit — ${t.hazard} burn dmg` };
  return { kind: 'push', x: lx, y: ly, dmg: 0, label: `Pushed to ${t.name} — no damage, new position` };
}
