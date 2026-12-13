# EMBERLINE WARDENS — grid tactics where terrain is the weapon

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/joyrichh/makefun-best-turn-based-tactics-game-20261213-1600/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/joyrichh/makefun-best-turn-based-tactics-game-20261213-1600/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)

Five wardens hold the ember line against the ash-born across three maps.
Every decision is shown before you commit: blue movement range, red attack
range, and a damage forecast with hit %, damage, counterattack, and the
elevation / cover / flanking modifiers that produced the numbers. Or skip
the sword entirely — shove an enemy into a fire pit or off a chasm edge,
with the landing tile previewed by an arrow before you confirm.

## Play

Serve this directory and open the game in desktop Chrome:

```sh
node serve.ts          # then open http://localhost:8080
# or: python3 -m http.server 8941  →  http://127.0.0.1:8941/game/index.html
```

No network, no external assets — all art and sound are generated in code.

- **Turn order:** wardens and ash-born interleave by speed on the ribbon
  across the top; the active unit is highlighted with a NOW marker, acted
  units dim, the dead grey out.
- **Your activation:** click a blue tile to move (path preview on hover),
  then Attack, Shove, Heal (cleric) or Wait. Hover an enemy in red range
  for its forecast; click to lock it, then Confirm or Cancel. Undo (U)
  steps back before you act.
- **Terrain:** ▲ high ground +10 hit/+2 dmg, ♣ pinewood cover −20 hit,
  ≈ river leaves you exposed, ♨ fire pits burn for 8, ▼ chasms kill,
  ✚ shrines heal. ⚔ Flanking (an ally beside the target) adds +15 hit/+2 dmg.
- **Shove:** always lands, no counterattack. Preview shows push, slam,
  fire-pit burn, or a fatal fall before you confirm.
- **Campaign:** 3 maps (Ember Ford, The Shattered Stair, Throne of Ash).
  Permadeath-lite roster — a fallen warden never returns; survivors heal
  half their wounds and level up from kills. Enemy AI advances and hunts
  your weakest warden, secures kills, and brutes shove you into hazards.
- **Keys:** arrows/WASD cursor, Enter select/confirm, 1 Attack, 2 Shove,
  3 Heal, Space Wait, U Undo, Esc Cancel, M Mute, R restart after the end.

## Screenshots

`?shot=1` mid-battle at the ford: blue movement + red attack overlays,
flanking forecast (99% · 10 dmg · counter 79% · 2). `?shot=2` shove
preview knocking the Cinder Brute into a fire pit. `?shot=3` enemy turn
on the Throne of Ash — the Tyrant's forecast kills the weakest warden.
`?shot=4` victory summary with the fallen warden struck from the roster.
Shot states only stage positions; all rendering is the game's own code.

## Source layout

- `game/src/maps-terrain.js` — the 3 maps and what every tile does
- `game/src/units-roster.js` — warden/ash-born classes, permadeath roster, XP
- `game/src/combat-forecast.js` — movement/attack ranges, forecast math, shove preview
- `game/src/enemy-ai.js` — AI scoring: kills, weakest-target hunting, hazard shoves
- `game/src/board-render.js` — all canvas art: terrain, figures, overlays, arrows
- `game/src/turn-order-ui.js` — turn-order ribbon, forecast panel, roster, log
- `game/src/main-game.js` — campaign state machine, input, combat resolution
- `main.ts` + `vendor/makefun-game.ts` — dossier hand-in per the kit contract

[Competition page](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
