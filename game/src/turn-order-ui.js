// turn-order-ui.js — the turn-order ribbon across the top, the active-unit
// card, the damage-forecast panel, roster and battle log.

const $ = id => document.getElementById(id);
export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function renderRibbon(state) {
  const el = $('turn-ribbon');
  const order = state.order;
  el.innerHTML = '<div class="ribbon-label">TURN ORDER →</div>' + order.map(u => {
    const cls = ['ribbon-unit', u.side,
      state.active === u && state.phase !== 'over' ? 'active' : '',
      u.acted && state.active !== u ? 'acted' : '',
      !u.alive ? 'dead' : ''].join(' ');
    const frac = Math.max(0, u.hp / u.maxHp * 100);
    return `<div class="${cls}" title="${esc(u.name)} — ${esc(u.label)}, speed ${u.spd}">
      ${state.active === u && state.phase !== 'over' ? '<div class="now">NOW</div>' : ''}
      <div class="face">${u.alive ? u.face : '☠'}</div>
      <div class="rname">${esc(u.name)}</div>
      <div class="rmeta">SPD ${u.spd} · HP ${Math.max(0, u.hp)}/${u.maxHp}</div>
      <div class="hpbar"><div class="hpfill" style="width:${frac}%"></div></div>
    </div>`;
  }).join('');
}

export function renderSidebar(state) {
  $('map-title').textContent = `Map ${state.mapIdx + 1} of 3 · ${state.map.name}`;
  $('round-label').textContent = `Round ${state.round}`;
  const foes = state.units.filter(u => u.alive && u.side === 'enemy').length;
  $('objective').innerHTML = `<b>Objective:</b> ${esc(state.map.objective)}<br>` +
    `<b>${foes}</b> ash-born remain · wardens standing: <b>${state.units.filter(u => u.alive && u.side === 'player').length}</b>`;

  const a = state.active;
  if (state.phase === 'over') {
    $('active-card').innerHTML = state.endHtml || '';
  } else if (a) {
    const step = state.phase === 'enemy' ? `${esc(a.name)} is hunting your weakest warden…`
      : state.mode === 'move' ? '① Click a blue tile to move (or click an enemy in red range)'
      : state.mode === 'action' ? '② Choose Attack, Shove' + (a.heal ? ', Heal' : '') + ' or Wait'
      : state.mode.startsWith('confirm') ? '③ Confirm — or Cancel to rethink'
      : '② Click a highlighted target';
    $('active-card').innerHTML = `
      <div class="who">${a.face} ${esc(a.name)} <span style="font-size:14px;color:var(--muted)">${esc(a.label)} Lv${a.level}</span>
      <span class="side ${a.side === 'player' ? 'you' : 'foe'}">${a.side === 'player' ? 'YOUR TURN' : 'ENEMY TURN'}</span></div>
      <div class="stats">
        <span>HP <b>${Math.max(0, a.hp)}/${a.maxHp}</b></span><span>${esc(a.weapon)}</span>
        <span>ATK <b>${a.atk}</b></span><span>DEF <b>${a.def}</b></span>
        <span>MOVE <b>${a.move}</b></span><span>RANGE <b>${a.minR}–${a.maxR}</b></span><span>SPD <b>${a.spd}</b></span>
      </div><div class="step">${step}</div>`;
  }
  renderForecast(state);
  renderRoster(state);
  $('legend').innerHTML = `<h3>TERRAIN LEGEND</h3><div class="items">
    <span>▲ hill +hit/dmg</span><span>♣ pine cover −20 hit</span><span>♨ fire pit −8</span>
    <span>▼ chasm = fall</span><span>≈ river exposed</span><span>✚ shrine +4 HP</span>
    <span>⚔ flank +15 hit</span></div>`;
  $('battle-log').innerHTML = state.log.slice(0, 4).map(l => `<div>${esc(l)}</div>`).join('') ||
    '<div>The ember line holds… for now.</div>';
  updateButtons(state);
}

function renderForecast(state) {
  const el = $('forecast-panel');
  const a = state.active, t = state.forecastTarget;
  if (state.shove && t && a) {
    const s = state.shove;
    el.innerHTML = `<h3>➤ SHOVE PREVIEW</h3>
      <div class="duel"><span>${a.face} ${esc(a.name)}</span><span class="vs">SHOVES</span><span>${t.face} ${esc(t.name)}</span></div>
      <table>
        <tr><td>Result</td><td class="${s.kind === 'push' ? 'warn' : 'good'}">${esc(s.label)}</td></tr>
        <tr><td>Hit chance</td><td class="good">100% (shoves always land)</td></tr>
        <tr><td>${esc(t.name)} HP</td><td>${t.hp} → ${s.dmg >= 999 ? '☠ FALLEN' : Math.max(0, t.hp - s.dmg) + (s.dmg >= t.hp ? ' ☠' : '')}</td></tr>
        <tr><td>Counterattack</td><td>None — shoved units can't answer</td></tr>
      </table>
      <div class="mods"><span class="mod-chip good">Terrain is the weapon</span></div>`;
    return;
  }
  if (state.healTarget && a) {
    const t2 = state.healTarget;
    el.innerHTML = `<h3>✚ HEAL FORECAST</h3>
      <div class="duel"><span>${a.face} ${esc(a.name)}</span><span class="vs">HEALS</span><span>${t2.face} ${esc(t2.name)}</span></div>
      <table><tr><td>Restores</td><td class="good">+${Math.min(a.heal, t2.maxHp - t2.hp)} HP</td></tr>
      <tr><td>${esc(t2.name)} HP</td><td>${t2.hp} → ${Math.min(t2.maxHp, t2.hp + a.heal)}</td></tr></table>`;
    return;
  }
  if (!t || !a || !state.forecast) {
    el.innerHTML = `<h3>⚔ DAMAGE FORECAST</h3><div class="empty">Hover or click an enemy inside the red
      attack range to see hit %, damage and the counterattack <b>before</b> you commit.
      Hills, pine cover and flanking all move the numbers.</div>`;
    return;
  }
  const f = state.forecast;
  const counter = f.counter
    ? `<tr><td>Counterattack</td><td class="${f.counter.kills ? 'bad' : 'warn'}">${f.counter.hit}% · ${f.counter.dmg} dmg${f.counter.kills ? ' ☠ KILLS YOU' : ''}</td></tr>`
    : `<tr><td>Counterattack</td><td class="good">None ${f.kills ? '(target falls)' : '(out of their range)'}</td></tr>`;
  el.innerHTML = `<h3>⚔ DAMAGE FORECAST ${state.mode === 'confirm-attack' ? '— CONFIRM?' : ''}</h3>
    <div class="duel"><span>${a.face} ${esc(a.name)}</span><span class="vs">${esc(a.weapon)} →</span><span>${t.face} ${esc(t.name)}</span></div>
    <table>
      <tr><td>Hit chance</td><td class="${f.hit >= 80 ? 'good' : f.hit >= 60 ? 'warn' : 'bad'}">${f.hit}%</td></tr>
      <tr><td>Damage</td><td>${f.dmg} &nbsp;(${t.hp} HP → ${Math.max(0, t.hp - f.dmg)}${f.kills ? ' ☠ KILL' : ''})</td></tr>
      ${counter}
    </table>
    ${f.mods.length ? `<div class="mods">${f.mods.map(m =>
      `<span class="mod-chip ${m.good ? 'good' : 'bad'}">${esc(m.text)}</span>`).join('')}</div>` : ''}`;
}

function renderRoster(state) {
  $('roster').innerHTML = '<h3>WARDEN ROSTER — THE FALLEN DO NOT RETURN</h3>' + state.roster.map(u => `
    <div class="roster-row ${u.fallen ? 'fallen' : ''}">
      <span class="face">${u.fallen ? '☠' : u.face}</span><span>${esc(u.name)}</span>
      <span class="lvl">${esc(u.label)} Lv${u.level}</span>
      ${u.fallen ? '<span class="fallen-tag">FALLEN</span>' : `<span class="hp">${Math.max(0, u.hp)}/${u.maxHp} HP · ${u.kills} kills</span>`}
    </div>`).join('');
}

function updateButtons(state) {
  const playerTurn = state.phase === 'player' && state.active?.side === 'player';
  const confirming = state.mode?.startsWith('confirm');
  const set = (id, enabled, armed) => {
    const b = $(id); b.disabled = !enabled; b.classList.toggle('armed', !!armed);
  };
  set('btn-attack', playerTurn && !confirming, state.mode === 'target-attack');
  set('btn-shove', playerTurn && !confirming, state.mode === 'target-shove');
  set('btn-heal', playerTurn && !confirming && !!state.active?.heal, state.mode === 'target-heal');
  set('btn-wait', playerTurn && !confirming, false);
  set('btn-undo', playerTurn && state.moved && !confirming, false);
  $('btn-confirm').classList.toggle('hidden', !confirming);
  $('btn-cancel').classList.toggle('hidden', !confirming);
  if (confirming) $('btn-confirm').textContent =
    state.mode === 'confirm-shove' ? '✔ Confirm shove' :
    state.mode === 'confirm-heal' ? '✔ Confirm heal' : '✔ Confirm attack';
}

export function showBanner(text, isPlayer) {
  const b = $('phase-banner');
  if (!text) { b.classList.add('hidden'); return; }
  b.textContent = text;
  b.classList.toggle('player', !!isPlayer);
  b.classList.remove('hidden');
}
