// main-game.js — Emberline Wardens campaign state machine.
// Initiative order by speed: wardens and ash-born interleave on the ribbon.
// Player activation = move (blue) → attack/shove/heal with a forecast → confirm.
// Enemy activation = AI hunts the weakest warden. Fallen wardens never return.

import { MAPS, TILE, terrainAt, key, manhattan, inBounds } from './maps-terrain.js';
import { makeRoster, makeEnemies, gainXp } from './units-roster.js';
import { movementRange, attackTiles, canAttackFrom, forecast, shovePreview, unitAt } from './combat-forecast.js';
import { planEnemyTurn } from './enemy-ai.js';
import { drawBoard } from './board-render.js';
import { renderRibbon, renderSidebar, showBanner, esc } from './turn-order-ui.js';

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const shotParam = new URLSearchParams(location.search).get('shot');

const state = {
  mapIdx: 0, map: MAPS[0], roster: [], units: [], order: [], active: null,
  round: 1, phase: 'title', mode: 'move', moveTiles: null, attackOverlay: [],
  hover: null, cursor: null, forecastTarget: null, forecast: null, shove: null,
  healTarget: null, origin: null, moved: false, log: [], floaters: [],
  stats: null, endHtml: '', shot: !!shotParam, token: 0, muted: false,
};
window.__emberline = state; // handy for play-testing in the console

// ---------- sound (tiny WebAudio blips, M to mute) ----------
let audio = null;
function blip(freq, dur = 0.09, type = 'square', gain = 0.05) {
  if (state.muted) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(gain, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + dur);
    o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + dur);
  } catch { /* sound is optional */ }
}
const sfx = {
  move: () => blip(330, 0.06, 'sine'),
  hit: () => { blip(160, 0.12, 'sawtooth', 0.08); },
  miss: () => blip(520, 0.1, 'sine', 0.04),
  shove: () => blip(110, 0.16, 'square', 0.09),
  heal: () => { blip(660, 0.12, 'sine'); setTimeout(() => blip(880, 0.14, 'sine'), 90); },
  death: () => blip(90, 0.35, 'sawtooth', 0.09),
  level: () => { blip(523, 0.1, 'triangle'); setTimeout(() => blip(784, 0.16, 'triangle'), 100); },
};

// ---------- campaign / map setup ----------
function newCampaign() {
  state.token++;
  state.roster = makeRoster();
  state.stats = { kills: 0, shoveKills: 0, shots: 0, hits: 0, rounds: 0 };
  state.log = [];
  loadMap(0);
}
function loadMap(idx) {
  state.mapIdx = idx; state.map = MAPS[idx]; state.round = 1;
  const standing = state.roster.filter(u => !u.fallen);
  standing.forEach((u, i) => {
    const [x, y] = state.map.players[Math.min(i, state.map.players.length - 1)];
    u.x = x; u.y = y; u.alive = true; u.acted = false;
    if (idx > 0) u.hp = Math.min(u.maxHp, u.hp + Math.ceil((u.maxHp - u.hp) / 2)); // recover half between maps
  });
  state.units = [...standing, ...makeEnemies(state.map)];
  state.endHtml = ''; state.phase = 'player';
  log(`Map ${idx + 1}: ${state.map.name}. ${state.map.objective}`);
  computeOrder();
  refresh();
}
function computeOrder() {
  state.order = state.units.filter(u => u.alive)
    .sort((a, b) => b.spd - a.spd || (a.side === b.side ? a.name.localeCompare(b.name) : a.side === 'player' ? -1 : 1));
}
function log(msg) { state.log.unshift(msg); state.log = state.log.slice(0, 8); }
function floater(x, y, text, color) { state.floaters.push({ x, y, text, color, born: performance.now() }); }

function refresh() {
  updateOverlays();
  renderRibbon(state);
  renderSidebar(state);
}
function updateOverlays() {
  const a = state.active;
  state.attackOverlay = [];
  if (!a || state.phase === 'over' || state.phase === 'title') return;
  if (state.mode === 'move' && a.side === 'player') {
    const from = (state.hover && state.moveTiles?.has(key(state.hover.x, state.hover.y))) ? state.hover : a;
    state.attackOverlay = attackTiles(state.map, a, from); // red drawn over blue: overlap reads purple
  } else if (['action', 'target-attack', 'confirm-attack'].includes(state.mode) || state.phase === 'enemy') {
    state.attackOverlay = attackTiles(state.map, a, a);
  } else if (state.mode === 'target-shove' || state.mode === 'confirm-shove') {
    state.attackOverlay = state.units.filter(u => u.alive && u.side === 'enemy' && manhattan(a, u) === 1)
      .map(u => ({ x: u.x, y: u.y }));
  } else if (state.mode === 'target-heal' || state.mode === 'confirm-heal') {
    state.attackOverlay = state.units.filter(u => u.alive && u.side === 'player' && u !== a && manhattan(a, u) <= 2)
      .map(u => ({ x: u.x, y: u.y }));
  }
}

// ---------- turn flow ----------
function startActivation(unit) {
  state.active = unit;
  state.cursor = { x: unit.x, y: unit.y };
  state.forecastTarget = null; state.forecast = null; state.shove = null; state.healTarget = null;
  state.moved = false; state.origin = { x: unit.x, y: unit.y };
  const tile = terrainAt(state.map, unit.x, unit.y);
  if (tile?.heal && unit.hp < unit.maxHp) {
    unit.hp = Math.min(unit.maxHp, unit.hp + tile.heal);
    floater(unit.x, unit.y, `+${tile.heal}`, '#7ed957');
    log(`${unit.name} rests at the shrine (+${tile.heal} HP).`);
  }
  if (tile?.hazard) {
    unit.hp -= tile.hazard;
    floater(unit.x, unit.y, `-${tile.hazard} ♨`, '#ff6a2a');
    log(`${unit.name} burns in the fire pit (−${tile.hazard} HP).`);
    if (unit.hp <= 0) { killUnit(unit, null); refresh(); return advanceTurn(); }
  }
  if (unit.side === 'player') {
    state.phase = 'player'; state.mode = 'move';
    state.moveTiles = movementRange(state.map, state.units, unit);
    showBanner(`YOUR TURN — ${unit.name.toUpperCase()}`, true);
    if (!state.shot) setTimeout(() => { if (state.active === unit && state.phase === 'player') showBanner(''); }, 1100);
    refresh();
  } else {
    state.phase = 'enemy'; state.mode = 'enemy'; state.moveTiles = null;
    showBanner(`ENEMY TURN — ${unit.name.toUpperCase()}`, false);
    refresh();
    if (!state.shot) runEnemy(unit, state.token);
  }
}
function advanceTurn() {
  if (state.phase === 'over' || state.phase === 'intermission') return;
  const next = state.order.find(u => u.alive && !u.acted);
  if (next) return startActivation(next);
  state.round++; state.stats.rounds++;
  for (const u of state.units) u.acted = false;
  computeOrder();
  log(`— Round ${state.round} —`);
  const first = state.order.find(u => u.alive);
  if (first) startActivation(first);
}
function endActivation(unit) {
  unit.acted = true;
  state.forecastTarget = null; state.forecast = null; state.shove = null; state.healTarget = null;
  if (checkMapEnd()) { refresh(); return; }
  advanceTurn();
}

function checkMapEnd() {
  const foes = state.units.filter(u => u.alive && u.side === 'enemy').length;
  const wardens = state.units.filter(u => u.alive && u.side === 'player').length;
  if (wardens === 0) {
    state.phase = 'over'; showBanner('DEFEAT — the ember line is broken', false); sfx.death();
    state.endHtml = endPanel('☠ DEFEAT', 'Every warden has fallen. The ash takes the ford, the stair and the throne.',
      `<button id="restart-btn" type="button">↻ Restart campaign (R)</button>`);
    return true;
  }
  if (foes === 0) {
    if (state.mapIdx >= MAPS.length - 1) {
      state.phase = 'over'; showBanner('★ VICTORY — the ember line holds ★', true); sfx.level();
      state.endHtml = victoryPanel();
    } else {
      state.phase = 'intermission'; showBanner(`MAP CLEARED — ${state.map.name}`, true); sfx.level();
      const fallen = state.roster.filter(u => u.fallen).map(u => u.name).join(', ');
      state.endHtml = endPanel('★ MAP CLEARED ★',
        `Survivors recover half their wounds.${fallen ? ` ${fallen} will not march on.` : ' No warden fell.'}`,
        `<button id="next-map-btn" type="button">▶ Next map: ${esc(MAPS[state.mapIdx + 1].name)}</button>`);
    }
    return true;
  }
  return false;
}
function endPanel(title, text, button) {
  return `<div class="end-panel"><div class="big">${title}</div><p style="margin:6px 0">${esc(text)}</p>${button}</div>`;
}
function victoryPanel() {
  const s = state.stats;
  const mvp = [...state.roster].sort((a, b) => b.kills - a.kills)[0];
  const fallen = state.roster.filter(u => u.fallen);
  const acc = s.shots ? Math.round(s.hits / s.shots * 100) : 100;
  return `<div class="end-panel"><div class="big">★ VICTORY ★</div>
    <p>The Ash Tyrant is broken and the ember line holds.</p>
    <table>
      <tr><td>Maps cleared</td><td>3 / 3</td></tr>
      <tr><td>Ash-born defeated</td><td>${s.kills} (${s.shoveKills} by shove)</td></tr>
      <tr><td>Attack accuracy</td><td>${acc}% (${s.hits}/${s.shots})</td></tr>
      <tr><td>MVP warden</td><td>${esc(mvp.name)} — ${mvp.kills} kills, Lv${mvp.level}</td></tr>
      <tr><td>Wardens fallen</td><td>${fallen.length ? fallen.map(u => esc(u.name)).join(', ') : 'None — flawless'}</td></tr>
    </table>
    <button id="restart-btn" type="button">↻ Play again (R)</button></div>`;
}

// ---------- combat resolution ----------
function killUnit(unit, killer, byShove = false) {
  unit.alive = false; unit.hp = Math.min(unit.hp, 0);
  if (unit.side === 'player') { unit.fallen = true; log(`☠ ${unit.name} has FALLEN — and will not return.`); }
  else log(`☠ ${unit.name} is destroyed${byShove ? ' by the shove' : ''}.`);
  floater(unit.x, unit.y, '☠', '#ff4d4d'); sfx.death();
  if (killer?.side === 'player') {
    killer.kills++; state.stats.kills++; if (byShove) state.stats.shoveKills++;
    if (gainXp(killer, 70)) { log(`★ ${killer.name} levels up to Lv${killer.level}!`); floater(killer.x, killer.y, 'LEVEL UP!', '#ffd94d'); sfx.level(); }
  }
}
function resolveAttack(attacker, target) {
  const f = forecast(state.map, state.units, attacker, attacker, target);
  if (attacker.side === 'player') state.stats.shots++;
  if (Math.random() * 100 < f.hit) {
    target.hp -= f.dmg;
    if (attacker.side === 'player') { state.stats.hits++; if (gainXp(attacker, 30)) log(`★ ${attacker.name} levels up to Lv${attacker.level}!`); }
    floater(target.x, target.y, `-${f.dmg}`, target.side === 'player' ? '#ff8a7a' : '#ffe9a8'); sfx.hit();
    log(`${attacker.name} hits ${target.name} for ${f.dmg} (${f.hit}%${f.flank ? ', flanking' : ''}).`);
    if (target.hp <= 0) { killUnit(target, attacker); return; }
  } else {
    floater(target.x, target.y, 'MISS', '#c9ab84'); sfx.miss();
    log(`${attacker.name} misses ${target.name} (${f.hit}% to hit).`);
  }
  // counterattack
  if (target.alive && canAttackFrom(state.map, target, target, attacker)) {
    const back = forecast(state.map, state.units, target, target, attacker);
    const dmg = Math.max(1, Math.floor(back.dmg * 0.7));
    if (Math.random() * 100 < back.hit) {
      attacker.hp -= dmg;
      floater(attacker.x, attacker.y, `-${dmg} counter`, '#ff8a7a'); sfx.hit();
      log(`${target.name} counters ${attacker.name} for ${dmg}.`);
      if (attacker.hp <= 0) killUnit(attacker, target);
    } else {
      floater(attacker.x, attacker.y, 'counter MISS', '#c9ab84');
      log(`${target.name}'s counter misses.`);
    }
  }
}
function resolveShove(attacker, target) {
  const s = shovePreview(state.map, state.units, attacker, target);
  if (!s) return;
  sfx.shove();
  log(`${attacker.name} shoves ${target.name}: ${s.label}.`);
  if (s.kind === 'push' || s.kind === 'hazard') { target.x = s.x; target.y = s.y; }
  if (s.dmg > 0) {
    target.hp -= s.dmg;
    floater(target.x, target.y, s.kind === 'fall' ? 'FALLS!' : `-${s.dmg} ♨`, '#ff6a2a');
    if (target.hp <= 0) killUnit(target, attacker, true);
  } else floater(target.x, target.y, 'SHOVED', '#ffd94d');
}
function resolveHeal(healer, target) {
  const amount = Math.min(healer.heal, target.maxHp - target.hp);
  target.hp += amount;
  floater(target.x, target.y, `+${amount}`, '#7ed957'); sfx.heal();
  log(`${healer.name} heals ${target.name} for ${amount} HP.`);
  if (gainXp(healer, 40)) log(`★ ${healer.name} levels up to Lv${healer.level}!`);
}

// ---------- enemy AI activation ----------
async function runEnemy(unit, token) {
  await sleep(700);
  if (token !== state.token || state.phase !== 'enemy') return;
  const plan = planEnemyTurn(state.map, state.units, unit);
  for (const step of plan.path) {
    unit.x = step.x; unit.y = step.y; sfx.move(); refresh();
    await sleep(190);
    if (token !== state.token) return;
  }
  if (plan.action?.target?.alive) {
    state.forecastTarget = plan.action.target;
    state.forecast = plan.action.type === 'attack'
      ? forecast(state.map, state.units, unit, unit, plan.action.target) : null;
    state.shove = plan.action.type === 'shove'
      ? shovePreview(state.map, state.units, unit, plan.action.target) : null;
    refresh();
    await sleep(650);
    if (token !== state.token) return;
    if (plan.action.type === 'attack') resolveAttack(unit, plan.action.target);
    else resolveShove(unit, plan.action.target);
    refresh();
    await sleep(600);
    if (token !== state.token) return;
  } else {
    log(`${unit.name} advances on your weakest warden.`);
  }
  if (unit.alive) endActivation(unit); else { unit.acted = true; if (!checkMapEnd()) advanceTurn(); refresh(); }
}

// ---------- player input ----------
function setForecast(target) {
  const a = state.active;
  state.forecastTarget = target; state.shove = null; state.healTarget = null;
  state.forecast = target ? forecast(state.map, state.units, a, a, target) : null;
}
function setShovePreview(target) {
  state.forecastTarget = target; state.forecast = null; state.healTarget = null;
  state.shove = shovePreview(state.map, state.units, state.active, target);
}
function clearPreview() {
  if (!state.mode.startsWith('confirm')) {
    state.forecastTarget = null; state.forecast = null; state.shove = null; state.healTarget = null;
  }
}
function clickTile(x, y) {
  if (state.phase !== 'player' || !state.active) return;
  const a = state.active;
  const clicked = unitAt(state.units, x, y);
  state.cursor = { x, y };

  if (state.mode.startsWith('confirm')) {
    if (clicked && clicked === state.forecastTarget) return confirmAction();
    if (clicked && clicked === state.healTarget) return confirmAction();
    return cancelConfirm();
  }
  if (state.mode === 'move') {
    if (clicked?.side === 'enemy') {
      if (canAttackFrom(state.map, a, a, clicked)) { setForecast(clicked); state.mode = 'confirm-attack'; return refresh(); }
      if (manhattan(a, clicked) === 1) { setShovePreview(clicked); state.mode = 'confirm-shove'; return refresh(); }
      log(`${clicked.name} is out of ${a.name}'s range — move closer (blue tiles).`); return refresh();
    }
    const node = state.moveTiles?.get(key(x, y));
    if (node) {
      a.x = x; a.y = y; state.moved = !(x === state.origin.x && y === state.origin.y);
      state.mode = 'action'; clearPreview(); sfx.move();
      log(`${a.name} moves to ${terrainAt(state.map, x, y).name}. Now attack, shove or wait.`);
      return refresh();
    }
    return;
  }
  if (state.mode === 'action' || state.mode === 'target-attack') {
    if (clicked?.side === 'enemy' && canAttackFrom(state.map, a, a, clicked)) {
      setForecast(clicked); state.mode = 'confirm-attack'; return refresh();
    }
    if (clicked?.side === 'enemy') log(`${clicked.name} is out of range from here (red tiles show reach).`);
    else if (state.mode === 'target-attack') state.mode = 'action';
    return refresh();
  }
  if (state.mode === 'target-shove') {
    if (clicked?.side === 'enemy' && manhattan(a, clicked) === 1) {
      setShovePreview(clicked); state.mode = 'confirm-shove';
    } else { log('Shove needs an adjacent enemy.'); state.mode = 'action'; }
    return refresh();
  }
  if (state.mode === 'target-heal') {
    if (clicked?.side === 'player' && clicked !== a && manhattan(a, clicked) <= 2) {
      state.healTarget = clicked; state.forecastTarget = null; state.mode = 'confirm-heal';
    } else { log('Heal needs an ally within 2 tiles.'); state.mode = 'action'; }
    return refresh();
  }
}
function hoverTile(x, y) {
  state.hover = { x, y };
  if (state.phase !== 'player' || !state.active || state.mode.startsWith('confirm')) { refresh(); return; }
  const a = state.active;
  const u = unitAt(state.units, x, y);
  if (u?.side === 'enemy' && state.mode === 'target-shove' && manhattan(a, u) === 1) setShovePreview(u);
  else if (u?.side === 'enemy' && canAttackFrom(state.map, a, a, u)) setForecast(u);
  else if (u?.side === 'player' && state.mode === 'target-heal' && u !== a && manhattan(a, u) <= 2) {
    state.healTarget = u; state.forecastTarget = null;
  } else clearPreview();
  refresh();
}
function armMode(mode) {
  if (state.phase !== 'player') return;
  if (state.mode === 'move') state.mode = 'action'; // acting from current tile
  state.mode = state.mode === mode ? 'action' : mode;
  clearPreview(); refresh();
}
function cancelConfirm() {
  state.forecastTarget = null; state.forecast = null; state.shove = null; state.healTarget = null;
  state.mode = state.moved ? 'action' : 'move';
  if (state.mode === 'move') state.moveTiles = movementRange(state.map, state.units, state.active);
  refresh();
}
function confirmAction() {
  if (state.resolving) return; // double-clicking the target must not attack twice
  const a = state.active;
  if (state.mode === 'confirm-attack' && state.forecastTarget) resolveAttack(a, state.forecastTarget);
  else if (state.mode === 'confirm-shove' && state.forecastTarget) resolveShove(a, state.forecastTarget);
  else if (state.mode === 'confirm-heal' && state.healTarget) resolveHeal(a, state.healTarget);
  else return;
  state.resolving = true;
  refresh();
  setTimeout(() => { state.resolving = false; if (state.active === a && state.phase === 'player') endActivation(a); }, state.shot ? 0 : 650);
}
function undoMove() {
  const a = state.active;
  if (state.phase !== 'player' || !state.moved) return;
  a.x = state.origin.x; a.y = state.origin.y; state.moved = false;
  state.mode = 'move'; clearPreview();
  state.moveTiles = movementRange(state.map, state.units, a);
  log(`${a.name} steps back. Choose another tile.`);
  refresh();
}

canvas.addEventListener('click', e => {
  const r = canvas.getBoundingClientRect();
  const x = Math.floor((e.clientX - r.left) / TILE), y = Math.floor((e.clientY - r.top) / TILE);
  if (inBounds(x, y)) clickTile(x, y);
});
canvas.addEventListener('mousemove', e => {
  const r = canvas.getBoundingClientRect();
  const x = Math.floor((e.clientX - r.left) / TILE), y = Math.floor((e.clientY - r.top) / TILE);
  if (inBounds(x, y) && (state.hover?.x !== x || state.hover?.y !== y)) hoverTile(x, y);
});
document.getElementById('btn-attack').onclick = () => armMode('target-attack');
document.getElementById('btn-shove').onclick = () => armMode('target-shove');
document.getElementById('btn-heal').onclick = () => armMode('target-heal');
document.getElementById('btn-wait').onclick = () => {
  if (state.phase === 'player') { log(`${state.active.name} holds position.`); endActivation(state.active); }
};
document.getElementById('btn-undo').onclick = undoMove;
document.getElementById('btn-confirm').onclick = confirmAction;
document.getElementById('btn-cancel').onclick = cancelConfirm;
document.getElementById('sidebar').addEventListener('click', e => {
  if (e.target.id === 'next-map-btn') { loadMap(state.mapIdx + 1); beginTurns(); }
  if (e.target.id === 'restart-btn') { newCampaign(); beginTurns(); }
});
document.getElementById('start-btn').onclick = () => {
  document.getElementById('title-overlay').classList.add('hidden');
  blip(440, 0.1, 'triangle');
  beginTurns();
};
function beginTurns() {
  showBanner('');
  const first = state.order.find(u => u.alive && !u.acted);
  if (first) startActivation(first);
}
window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (k === 'm') { state.muted = !state.muted; log(state.muted ? 'Sound muted.' : 'Sound on.'); refresh(); return; }
  if ((state.phase === 'over') && k === 'r') { newCampaign(); beginTurns(); return; }
  if (state.phase === 'title' && (k === 'enter' || k === ' ')) {
    document.getElementById('start-btn').click(); return;
  }
  if (state.phase !== 'player' || !state.cursor) return;
  const moves = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
  if (moves[k]) {
    e.preventDefault();
    const [dx, dy] = moves[k];
    state.cursor = { x: Math.max(0, Math.min(11, state.cursor.x + dx)), y: Math.max(0, Math.min(8, state.cursor.y + dy)) };
    hoverTile(state.cursor.x, state.cursor.y);
  } else if (k === 'enter') { e.preventDefault(); clickTile(state.cursor.x, state.cursor.y); }
  else if (k === ' ') { e.preventDefault(); document.getElementById('btn-wait').click(); }
  else if (k === '1') armMode('target-attack');
  else if (k === '2') armMode('target-shove');
  else if (k === '3') armMode('target-heal');
  else if (k === 'u') undoMove();
  else if (k === 'escape') { if (state.mode.startsWith('confirm')) cancelConfirm(); else { state.mode = state.moved ? 'action' : 'move'; clearPreview(); refresh(); } }
});

// ---------- staged screenshot states (?shot=1..4) ----------
function place(name, x, y, hp, acted = false) {
  const u = state.units.find(v => v.name === name);
  if (u) { u.x = x; u.y = y; if (hp != null) u.hp = hp; u.acted = acted; }
  return u;
}
function stageShot(n) {
  document.getElementById('title-overlay').classList.add('hidden');
  if (n === 1) { // mid-battle: blue move + red attack + forecast with flank
    state.round = 3;
    place('Kael', 5, 4, 24); place('Runa', 6, 3, 19, true); place('Sef', 3, 2, 22, true);
    place('Ilya', 2, 4, 20); place('Maren', 3, 6, 21, true);
    place('Vex', 6, 4, 17); place('Morra', 8, 5, 14, true); place('Skarn', 8, 6, 30);
    place('Ulf', 10, 2, 19); place('Hessa', 9, 1, 24); place('Drog', 9, 3, 18);
    state.log = ['Runa spears Vex from the river — flanking!', 'Morra stings Maren for 6.', '— Round 3 —'];
    computeOrder();
    const kael = state.units.find(u => u.name === 'Kael');
    state.active = kael; state.phase = 'player'; state.mode = 'move';
    state.origin = { x: kael.x, y: kael.y };
    state.moveTiles = movementRange(state.map, state.units, kael);
    setForecast(state.units.find(u => u.name === 'Vex'));
    showBanner('YOUR TURN — KAEL', true);
  } else if (n === 2) { // shove into the fire pit, preview arrow + panel
    state.round = 2;
    place('Kael', 7, 5, 26); place('Runa', 4, 4, 22, true); place('Sef', 3, 3, 22, true);
    place('Ilya', 2, 6, 17); place('Maren', 4, 6, 24, true);
    // Maren would stand in the pit at (4,6)=* — shift her
    place('Maren', 3, 5, 24, true);
    place('Skarn', 8, 5, 28); place('Vex', 8, 3, 15); place('Morra', 9, 3, 18, true);
    place('Ulf', 10, 2, 19); place('Hessa', 9, 1, 20); place('Drog', 10, 6, 12);
    state.log = ['Skarn lumbers beside the fire pit…', 'Sef pins Drog for 7.', '— Round 2 —'];
    computeOrder();
    const kael = state.units.find(u => u.name === 'Kael');
    state.active = kael; state.phase = 'player'; state.mode = 'confirm-shove';
    state.origin = { x: kael.x, y: kael.y };
    setShovePreview(state.units.find(u => u.name === 'Skarn'));
    showBanner('', true);
  } else if (n === 3) { // boss map, enemy phase, tyrant forecast on weakest
    loadMap(2); state.round = 4;
    place('Kael', 5, 4, 21, true); place('Runa', 6, 4, 18, true); place('Sef', 8, 6, 15, true);
    place('Ilya', 6, 2, 9); place('Maren', 4, 7, 20);
    place('Ash Tyrant', 6, 1, 38); place('Morra', 4, 2, 26); place('Skarn', 8, 2, 31);
    // enemy names by spawn order: tyrant, brute Morra, brute Skarn, hexer Ulf, hexer Hessa, stinger Drog, stinger Nyx
    place('Ulf', 3, 1, 19); place('Hessa', 9, 1, 14); place('Drog', 4, 3, 11, true); place('Nyx', 8, 3, 18);
    state.log = ['Ilya scorches the Tyrant for 11!', 'The Tyrant turns on the weakest warden…', '— Round 4 —'];
    computeOrder();
    const tyrant = state.units.find(u => u.cls === 'tyrant');
    state.active = tyrant; state.phase = 'enemy'; state.mode = 'enemy';
    setForecast(state.units.find(u => u.name === 'Ilya'));
    showBanner('ENEMY TURN — ASH TYRANT', false);
  } else if (n === 4) { // victory summary, roster shows the fallen
    loadMap(2); state.round = 6;
    for (const u of state.units.filter(u => u.side === 'enemy')) { u.alive = false; u.hp = 0; u.acted = true; }
    place('Kael', 5, 2, 14, true); place('Runa', 7, 3, 17, true); place('Sef', 4, 5, 19, true);
    place('Maren', 6, 4, 22, true);
    const ilya = state.roster.find(u => u.name === 'Ilya');
    ilya.fallen = true; ilya.alive = false; ilya.hp = 0; ilya.x = 6; ilya.y = 2;
    state.roster.find(u => u.name === 'Kael').kills = 5;
    state.roster.find(u => u.name === 'Kael').level = 3;
    state.roster.find(u => u.name === 'Sef').kills = 4;
    state.roster.find(u => u.name === 'Runa').kills = 3;
    state.stats = { kills: 20, shoveKills: 4, shots: 34, hits: 27, rounds: 14 };
    state.log = ['☠ Ash Tyrant is destroyed.', 'Kael levels up to Lv3!', 'The ember line holds.'];
    computeOrder();
    state.active = state.units.find(u => u.name === 'Kael');
    state.phase = 'over'; state.mode = 'over';
    state.endHtml = victoryPanel();
    showBanner('★ VICTORY — the ember line holds ★', true);
  }
  refresh();
}

// ---------- boot + render loop ----------
newCampaign();
if (shotParam) stageShot(Number(shotParam));
else refresh();
function frame(now) {
  drawBoard(ctx, state, now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
