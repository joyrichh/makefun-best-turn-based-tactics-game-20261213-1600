// board-render.js — all art is drawn in code: terrain, unit figures,
// movement/attack overlays, shove arrows and floating damage numbers.

import { COLS, ROWS, TILE, tileChar, key } from './maps-terrain.js';

const TILE_COLORS = {
  '.': ['#4a3b2a', '#423324'], 'F': ['#2e4a2a', '#284124'], 'H': ['#6b5433', '#5f4a2c'],
  '#': ['#55504e', '#4a4543'], '~': ['#274b63', '#214257'], 'B': ['#7a5a36', '#6e512f'],
  '*': ['#5a2410', '#4d1e0d'], 'X': ['#120e14', '#0d0a10'], 'S': ['#4a4430', '#413c2a'],
  'T': ['#5c2a2a', '#512424'],
};

export function drawBoard(ctx, state, now) {
  const { map, units } = state;
  ctx.clearRect(0, 0, COLS * TILE, ROWS * TILE);
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTile(ctx, state, x, y, now);
  drawOverlays(ctx, state, now);
  // units sorted so lower rows overlap naturally
  for (const u of [...units].filter(u => u.alive).sort((a, b) => a.y - b.y)) drawUnit(ctx, state, u, now);
  drawFlankMarker(ctx, state);
  drawShoveArrow(ctx, state, now);
  drawCursor(ctx, state);
  drawFloaters(ctx, state, now);
}

function drawTile(ctx, state, x, y, now) {
  const ch = tileChar(state.map, x, y);
  const px = x * TILE, py = y * TILE;
  const [c1, c2] = TILE_COLORS[ch] || TILE_COLORS['.'];
  ctx.fillStyle = (x + y) % 2 ? c1 : c2;
  ctx.fillRect(px, py, TILE, TILE);
  // deterministic speckle so tiles don't look flat
  ctx.fillStyle = 'rgba(255,220,170,0.07)';
  const seed = (x * 37 + y * 91) % 5;
  ctx.fillRect(px + 8 + seed * 11, py + 10 + seed * 9, 4, 3);
  ctx.fillRect(px + 44 - seed * 6, py + 48 - seed * 5, 5, 3);

  if (ch === 'F') { // pine trees = cover
    for (const [ox, oy, s] of [[20, 44, 1], [44, 40, 0.8], [32, 54, 0.65]]) {
      ctx.fillStyle = '#173d1c';
      ctx.beginPath(); ctx.moveTo(px + ox, py + oy - 30 * s); ctx.lineTo(px + ox - 13 * s, py + oy); ctx.lineTo(px + ox + 13 * s, py + oy); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#22602c';
      ctx.beginPath(); ctx.moveTo(px + ox, py + oy - 30 * s); ctx.lineTo(px + ox - 8 * s, py + oy - 6 * s); ctx.lineTo(px + ox + 8 * s, py + oy - 6 * s); ctx.closePath(); ctx.fill();
    }
    badge(ctx, px, py, '♣', '#9fe870');
  } else if (ch === 'H' || ch === 'T') { // elevation
    ctx.strokeStyle = 'rgba(255,200,120,0.55)'; ctx.lineWidth = 2.5;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(px + 12 + i * 6, py + 52 - i * 9); ctx.lineTo(px + 34, py + 30 - i * 9); ctx.lineTo(px + 56 - i * 6, py + 52 - i * 9);
      ctx.stroke();
    }
    badge(ctx, px, py, '▲', '#ffd94d');
    if (ch === 'T') { ctx.font = '30px serif'; ctx.textAlign = 'center'; ctx.fillText('♛', px + 34, py + 40); }
  } else if (ch === '#') { // ruined wall
    ctx.fillStyle = '#6a6460'; ctx.fillRect(px + 5, py + 12, TILE - 10, TILE - 20);
    ctx.fillStyle = '#7d7672'; ctx.fillRect(px + 5, py + 12, TILE - 10, 12);
    ctx.strokeStyle = '#3c3836'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(px + 5, py + 34); ctx.lineTo(px + TILE - 5, py + 34);
    ctx.moveTo(px + 26, py + 12); ctx.lineTo(px + 26, py + 34); ctx.moveTo(px + 46, py + 34); ctx.lineTo(px + 46, py + TILE - 8); ctx.stroke();
  } else if (ch === '~') { // ember river
    ctx.strokeStyle = 'rgba(140,210,255,0.6)'; ctx.lineWidth = 2.5;
    const drift = Math.sin(now / 700 + x + y) * 3;
    for (const oy of [20, 38, 54]) {
      ctx.beginPath(); ctx.moveTo(px + 6, py + oy + drift);
      ctx.quadraticCurveTo(px + 24, py + oy - 6 + drift, px + 40, py + oy + drift);
      ctx.quadraticCurveTo(px + 52, py + oy + 5 + drift, px + 62, py + oy + drift); ctx.stroke();
    }
  } else if (ch === 'B') { // bridge planks
    ctx.fillStyle = '#8a683f';
    for (let i = 0; i < 4; i++) ctx.fillRect(px + 3, py + 6 + i * 16, TILE - 6, 11);
    ctx.strokeStyle = '#5a4020'; ctx.lineWidth = 2; ctx.strokeRect(px + 3, py + 4, TILE - 6, TILE - 8);
  } else if (ch === '*') { // fire pit
    ctx.fillStyle = '#2a1206'; ctx.beginPath(); ctx.ellipse(px + 34, py + 42, 26, 15, 0, 0, 7); ctx.fill();
    const flick = Math.sin(now / 130 + x * 3 + y * 7) * 4;
    for (const [ox, h, col] of [[24, 30, '#ff6a2a'], [36, 40, '#ffb347'], [47, 26, '#ff8a3d']]) {
      ctx.fillStyle = col; ctx.beginPath();
      ctx.moveTo(px + ox - 8, py + 46); ctx.quadraticCurveTo(px + ox, py + 46 - h - flick, px + ox + 8, py + 46);
      ctx.closePath(); ctx.fill();
    }
    badge(ctx, px, py, '♨8', '#ffb347');
  } else if (ch === 'X') { // chasm
    const g = ctx.createRadialGradient(px + 34, py + 34, 4, px + 34, py + 34, 44);
    g.addColorStop(0, '#000'); g.addColorStop(1, '#241a2e');
    ctx.fillStyle = g; ctx.fillRect(px, py, TILE, TILE);
    ctx.strokeStyle = 'rgba(180,140,255,0.4)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(px + 6, py + 14); ctx.lineTo(px + 26, py + 30); ctx.lineTo(px + 18, py + 52);
    ctx.moveTo(px + 62, py + 10); ctx.lineTo(px + 44, py + 34); ctx.lineTo(px + 54, py + 58); ctx.stroke();
    badge(ctx, px, py, '▼', '#c792ff');
  } else if (ch === 'S') { // shrine
    ctx.fillStyle = '#8a7a4a'; ctx.fillRect(px + 24, py + 26, 20, 26);
    ctx.fillStyle = '#ffd94d'; ctx.font = 'bold 24px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('✚', px + 34, py + 34);
    badge(ctx, px, py, '+4', '#7ed957');
  }
  ctx.strokeStyle = 'rgba(20,12,6,0.55)'; ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
}

function badge(ctx, px, py, text, color) {
  ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'left';
  const w = ctx.measureText(text).width + 8;
  ctx.fillStyle = 'rgba(10,6,3,0.72)';
  ctx.beginPath(); ctx.roundRect(px + 3, py + 3, w, 17, 5); ctx.fill();
  ctx.fillStyle = color; ctx.fillText(text, px + 7, py + 16);
}

function drawOverlays(ctx, state, now) {
  const pulse = 0.16 + Math.sin(now / 320) * 0.05;
  if (state.moveTiles && (state.mode === 'move')) {
    for (const node of state.moveTiles.values()) {
      ctx.fillStyle = `rgba(63,169,245,${pulse + 0.14})`;
      ctx.fillRect(node.x * TILE + 2, node.y * TILE + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = 'rgba(120,205,255,0.85)'; ctx.lineWidth = 1.6;
      ctx.strokeRect(node.x * TILE + 2.5, node.y * TILE + 2.5, TILE - 5, TILE - 5);
    }
  }
  if (state.attackOverlay?.length) {
    for (const t of state.attackOverlay) {
      ctx.fillStyle = `rgba(255,60,50,${pulse + 0.22})`;
      ctx.fillRect(t.x * TILE + 2, t.y * TILE + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = 'rgba(255,110,90,0.95)'; ctx.lineWidth = 2.6;
      ctx.strokeRect(t.x * TILE + 2.5, t.y * TILE + 2.5, TILE - 5, TILE - 5);
    }
  }
  // path preview to hovered move tile
  if (state.mode === 'move' && state.hover && state.moveTiles?.has(key(state.hover.x, state.hover.y))) {
    const node = state.moveTiles.get(key(state.hover.x, state.hover.y));
    const active = state.active;
    ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(active.x * TILE + 34, active.y * TILE + 34);
    for (const p of node.path) ctx.lineTo(p.x * TILE + 34, p.y * TILE + 34);
    ctx.stroke();
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath(); ctx.arc(state.hover.x * TILE + 34, state.hover.y * TILE + 34, 7, 0, 7); ctx.fill();
  }
  // forecast target ring + flank marker
  if (state.forecastTarget) {
    const t = state.forecastTarget;
    ctx.strokeStyle = '#ffd94d'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.arc(t.x * TILE + 34, t.y * TILE + 36, 30, 0, 7); ctx.stroke();
  }
}

function drawUnit(ctx, state, u, now) {
  const px = u.x * TILE + 34, py = u.y * TILE + 38;
  const isActive = state.active === u && state.phase !== 'over';
  const bob = isActive ? Math.sin(now / 240) * 2.5 : 0;
  // base ring: blue wardens, red ash-born, gold = acting now
  ctx.beginPath(); ctx.ellipse(px, py + 20, 24, 9, 0, 0, 7);
  ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fill();
  ctx.lineWidth = isActive ? 4 : 2.5;
  ctx.strokeStyle = isActive ? '#ffd94d' : (u.side === 'player' ? '#3fa9f5' : '#ff4d4d');
  ctx.beginPath(); ctx.ellipse(px, py + 20, 24, 9, 0, 0, 7); ctx.stroke();
  if (isActive) {
    ctx.strokeStyle = `rgba(255,217,77,${0.5 + Math.sin(now / 240) * 0.3})`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(px, py + 20, 29, 12, 0, 0, 7); ctx.stroke();
    ctx.fillStyle = '#ffd94d'; ctx.font = 'bold 16px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('▼', px, py - 44 + bob);
  }
  const grey = u.acted && !isActive;
  ctx.save();
  if (grey) ctx.globalAlpha = 0.55;
  // cloak / body
  const scale = u.boss ? 1.35 : 1;
  ctx.translate(px, py + bob); ctx.scale(scale, scale);
  ctx.fillStyle = u.color;
  ctx.beginPath(); ctx.moveTo(-13, 20); ctx.quadraticCurveTo(-15, -8, 0, -14);
  ctx.quadraticCurveTo(15, -8, 13, 20); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.moveTo(0, -14); ctx.quadraticCurveTo(15, -8, 13, 20); ctx.lineTo(0, 20); ctx.closePath(); ctx.fill();
  // head + helm/hood
  ctx.fillStyle = u.side === 'player' ? '#f2c99a' : '#c9b8a6';
  ctx.beginPath(); ctx.arc(0, -20, 9.5, 0, 7); ctx.fill();
  ctx.fillStyle = u.color;
  ctx.beginPath(); ctx.arc(0, -23, 10, Math.PI, 0); ctx.fill();
  if (u.boss) { // horns + crown
    ctx.strokeStyle = '#ffd94d'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-9, -26); ctx.quadraticCurveTo(-18, -34, -15, -42);
    ctx.moveTo(9, -26); ctx.quadraticCurveTo(18, -34, 15, -42); ctx.stroke();
  }
  // eyes
  ctx.fillStyle = u.side === 'player' ? '#241708' : '#ff3322';
  ctx.fillRect(-5, -21, 3, 3); ctx.fillRect(2.5, -21, 3, 3);
  drawWeapon(ctx, u);
  ctx.restore();
  // name + HP bar
  ctx.font = 'bold 12.5px sans-serif'; ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(8,5,2,0.75)';
  const label = u.boss ? '♚ ASH TYRANT' : u.name;
  const w = ctx.measureText(label).width + 10;
  ctx.beginPath(); ctx.roundRect(px - w / 2, py - 46, w, 16, 5); ctx.fill();
  ctx.fillStyle = u.side === 'player' ? '#cdeaff' : '#ffd0c2';
  ctx.fillText(label, px, py - 34);
  const bw = 46, frac = Math.max(0, u.hp / u.maxHp);
  ctx.fillStyle = '#120d0a'; ctx.fillRect(px - bw / 2, py + 24, bw, 7);
  ctx.fillStyle = frac > 0.5 ? '#7ed957' : frac > 0.25 ? '#ffb347' : '#ff4d4d';
  ctx.fillRect(px - bw / 2 + 1, py + 25, (bw - 2) * frac, 5);
  ctx.font = 'bold 10.5px sans-serif'; ctx.fillStyle = '#fff';
  ctx.fillText(`${u.hp}`, px, py + 40);
}

function drawWeapon(ctx, u) {
  ctx.lineCap = 'round';
  if (u.cls === 'archer' || u.cls === 'hexer') {
    ctx.strokeStyle = '#8a5a2a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(15, -2, 15, -1.2, 1.2); ctx.stroke();
    ctx.strokeStyle = '#eee'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(15 + 15 * Math.cos(-1.2), -2 + 15 * Math.sin(-1.2));
    ctx.lineTo(15 + 15 * Math.cos(1.2), -2 + 15 * Math.sin(1.2)); ctx.stroke();
  } else if (u.cls === 'lancer' || u.cls === 'stinger') {
    ctx.strokeStyle = '#c9c9c9'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(10, 14); ctx.lineTo(24, -26); ctx.stroke();
    ctx.fillStyle = '#e8f4ff'; ctx.beginPath();
    ctx.moveTo(24, -34); ctx.lineTo(19, -24); ctx.lineTo(28, -23); ctx.closePath(); ctx.fill();
  } else if (u.cls === 'mage' || u.cls === 'cleric' || u.boss) {
    ctx.strokeStyle = '#6b4423'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(13, 18); ctx.lineTo(17, -26); ctx.stroke();
    ctx.fillStyle = u.cls === 'cleric' ? '#ffd94d' : '#ff6a2a';
    ctx.beginPath(); ctx.arc(17, -30, 6, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,200,100,0.5)';
    ctx.beginPath(); ctx.arc(17, -30, 10, 0, 7); ctx.fill();
  } else { // blade / maul
    ctx.strokeStyle = '#dfe9f2'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(11, 8); ctx.lineTo(26, -18); ctx.stroke();
    ctx.strokeStyle = '#8a5a2a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(8, 13); ctx.lineTo(13, 5); ctx.stroke();
  }
  // shield for wardens/brutes
  if (u.cls === 'warden' || u.cls === 'brute') {
    ctx.fillStyle = u.side === 'player' ? '#2b6ea8' : '#7a2a1a';
    ctx.beginPath(); ctx.moveTo(-20, -8); ctx.lineTo(-9, -11); ctx.lineTo(-9, 8);
    ctx.quadraticCurveTo(-14, 16, -20, 8); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#ffd94d'; ctx.lineWidth = 1.6; ctx.stroke();
  }
}

function drawFlankMarker(ctx, state) {
  if (!state.forecast?.flank || !state.forecastTarget) return;
  const t = state.forecastTarget;
  ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(10,6,3,0.85)';
  ctx.beginPath(); ctx.roundRect(t.x * TILE + 6, t.y * TILE + TILE - 19, 56, 17, 5); ctx.fill();
  ctx.fillStyle = '#7ed957'; ctx.fillText('⚔ FLANK', t.x * TILE + 34, t.y * TILE + TILE - 6);
}
function drawShoveArrow(ctx, state, now) {
  const s = state.shove;
  if (!s || !state.forecastTarget) return;
  const t = state.forecastTarget;
  const x1 = t.x * TILE + 34, y1 = t.y * TILE + 34;
  const x2 = s.x * TILE + 34, y2 = s.y * TILE + 34;
  const danger = s.kind === 'hazard' || s.kind === 'fall';
  ctx.strokeStyle = danger ? '#ff6a2a' : '#ffd94d';
  ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.setLineDash([12, 8]); ctx.lineDashOffset = -now / 40;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.setLineDash([]);
  const ang = Math.atan2(y2 - y1, x2 - x1);
  ctx.fillStyle = danger ? '#ff6a2a' : '#ffd94d';
  ctx.beginPath();
  ctx.moveTo(x2 + Math.cos(ang) * 16, y2 + Math.sin(ang) * 16);
  ctx.lineTo(x2 + Math.cos(ang + 2.5) * 14, y2 + Math.sin(ang + 2.5) * 14);
  ctx.lineTo(x2 + Math.cos(ang - 2.5) * 14, y2 + Math.sin(ang - 2.5) * 14);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = danger ? '#ff6a2a' : '#ffd94d'; ctx.lineWidth = 3.5;
  ctx.strokeRect(s.x * TILE + 4.5, s.y * TILE + 4.5, TILE - 9, TILE - 9);
  ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center';
  const label = s.kind === 'fall' ? '▼ FALLS!' : s.kind === 'hazard' ? '♨ INTO THE FIRE −8' : s.kind === 'slam' ? '✦ SLAM −5' : '➤ PUSHED';
  const w = ctx.measureText(label).width + 16;
  ctx.fillStyle = 'rgba(30,10,2,0.88)';
  ctx.beginPath(); ctx.roundRect(x2 - w / 2, y2 - TILE / 2 - 24, w, 22, 7); ctx.fill();
  ctx.fillStyle = '#ffd9a8'; ctx.fillText(label, x2, y2 - TILE / 2 - 8);
}

function drawCursor(ctx, state) {
  if (!state.cursor || state.shot) return;
  const { x, y } = state.cursor;
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5;
  const px = x * TILE, py = y * TILE, L = 14;
  for (const [cx, cy, dx, dy] of [[px, py, 1, 1], [px + TILE, py, -1, 1], [px, py + TILE, 1, -1], [px + TILE, py + TILE, -1, -1]]) {
    ctx.beginPath(); ctx.moveTo(cx + dx * 3, cy + dy * L); ctx.lineTo(cx + dx * 3, cy + dy * 3); ctx.lineTo(cx + dx * L, cy + dy * 3); ctx.stroke();
  }
}

function drawFloaters(ctx, state, now) {
  state.floaters = state.floaters.filter(f => now - f.born < 1500);
  for (const f of state.floaters) {
    const age = (now - f.born) / 1500;
    ctx.globalAlpha = 1 - age * age;
    ctx.font = '900 26px sans-serif'; ctx.textAlign = 'center';
    ctx.strokeStyle = '#1a0d02'; ctx.lineWidth = 5;
    const y = f.y * TILE + 20 - age * 42;
    ctx.strokeText(f.text, f.x * TILE + 34, y);
    ctx.fillStyle = f.color; ctx.fillText(f.text, f.x * TILE + 34, y);
    ctx.globalAlpha = 1;
  }
}
