// enemy-ai.js — the ash-born hunt the weakest warden.
// Each enemy scores every reachable tile: kills first, then expected damage
// on the frailest target, shoves into hazards, and advancing when out of reach.

import { movementRange, canAttackFrom, forecast, shovePreview, unitAt } from './combat-forecast.js';
import { manhattan, terrainAt } from './maps-terrain.js';

/** Plan one enemy activation. Returns {path, dest, action} where action is
 *  {type:'attack'|'shove', target} or null (advance / hold). */
export function planEnemyTurn(map, units, enemy) {
  const wardens = units.filter(u => u.alive && u.side === 'player');
  if (!wardens.length) return { path: [], dest: enemy, action: null };
  const reach = movementRange(map, units, enemy);
  let best = null;

  for (const node of reach.values()) {
    const from = { x: node.x, y: node.y };
    const tile = terrainAt(map, node.x, node.y);
    let score = (tile?.elev || 0) * 4 + (tile?.cover || 0) * 0.15 - (tile?.hazard ? 30 : 0);

    for (const target of wardens) {
      const frailty = 1 - target.hp / target.maxHp;         // hunt the weakest
      if (canAttackFrom(map, enemy, from, target)) {
        const f = forecast(map, units, enemy, from, target);
        let s = score + (f.hit / 100) * f.dmg * (1.6 + frailty * 2.2);
        if (f.kills) s += 90 + frailty * 40;                // secure the kill
        if (f.counter) s -= (f.counter.hit / 100) * f.counter.dmg * 0.7;
        if (!best || s > best.score) best = { score: s, path: node.path, dest: from, action: { type: 'attack', target } };
      }
      if (enemy.shover && manhattan(from, target) === 1) {
        const shove = shovePreview(map, units, from, target);
        if (shove && (shove.kind === 'hazard' || shove.kind === 'fall')) {
          const s = score + (shove.kind === 'fall' ? 120 : 26 + frailty * 30);
          if (!best || s > best.score) best = { score: s, path: node.path, dest: from, action: { type: 'shove', target } };
        }
      }
    }
    // advance toward the weakest warden when nothing is in reach
    const weakest = [...wardens].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    const advance = score - manhattan(from, weakest) * 3 - node.cost * 0.2;
    if (!best || advance > best.score) {
      // only replace a real attack plan with a clearly better advance (never)
      if (!best || !best.action) best = { score: advance, path: node.path, dest: from, action: null };
    }
  }
  if (!best) return { path: [], dest: { x: enemy.x, y: enemy.y }, action: null };
  // don't loiter on a fire pit for no gain
  if (!best.action && terrainAt(map, best.dest.x, best.dest.y)?.hazard) {
    best = { path: [], dest: { x: enemy.x, y: enemy.y }, action: null };
  }
  return best;
}
