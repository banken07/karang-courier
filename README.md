# Karang Courier — Seaplane of the Thousand Isles

[![make.fun · best-flight-game-20261220-1200](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/banken07/karang-courier/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/banken07/karang-courier/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)

Fly the mail between emerald islands in the K-7 Camar, a twin-float seaplane.
Six courier sorties across a seeded tropical archipelago: harbour gates,
medicine drops over stilt villages, a lighthouse photo pass, a volcano-crater
survey, a storm run through gusting fronts, and a final grass-strip landing.

- Real flight model: throttle, pitch, bank, coordinated turns, stall, flaps,
  fuel burn, hull damage, water and strip landings, storm turbulence.
- Original low-poly WebGL world built in code: islands, rice terraces, a
  volcano, villages, docks, a lighthouse, sailboats and a drifting cloud deck.
- Full instrument HUD: compass tape, airspeed and altitude tapes, artificial
  horizon, minimap chart, mission card — plus a lit six-gauge cockpit view.
- Procedural WebAudio engine, wind and chimes. No assets, no network.

## Play

Serve the `game/` folder with any static server and open `index.html`:

```sh
python3 -m http.server --directory game 8080
# then open http://localhost:8080
```

Controls: Shift/X throttle, W/S or arrows for the stick, A/D to bank,
hold the mouse to steer, F flaps, B drop cargo, Space brake,
C camera (chase / cockpit / tower), M chart, P pause, R restart.

## Layout

- `game/` — the playable game (static files, ES modules, no build step)
- `game/src/world.js` — archipelago heightfield and landmarks
- `game/src/aircraft.js` — flight model
- `game/src/missions.js` — the six-sortie campaign
- `game/src/render3d.js` — WebGL renderer and world mesh
- `game/src/models.js` — geometry builders and the seaplane
- `game/src/hud.js` — instruments and screens
- `screenshots/` — real renders of the game
- `main.ts` + `vendor/makefun-game.ts` — make.fun dossier hand-in
