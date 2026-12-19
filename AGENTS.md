# Blasto - Agent Instructions

## Project Overview
Blasto (v2.0.1) is a vertical arcade shooter built with TypeScript + HTML5 Canvas 2D, vector/neon look. ES modules bundled with esbuild. Web (blasto.pro) + Android (Capacitor 8).

## Project Structure

```
src/
  core/
    types.ts              - Shared TypeScript interfaces/types
    constants.ts          - Game config, ship designs (hull drawing), asteroid/boss/power-up types
    input.ts              - Input manager (keyboard, mouse, touch, menu navigation)
    debug.ts              - ?debug=1 overlay, debug keys, playtest log button
    performance.ts        - Frame profiler + quality tiers (high/medium/low)
    quality.ts            - Current quality settings accessor
    screen.ts             - Cached screen size
    utils.ts              - Helpers (getDesignSVG → rendered ship preview)
  entities/
    player.ts             - Player ship state, movement, shooting, bullet pool
    player-render.ts      - Ship + bullet rendering, ship previews (getDesignPreview)
    asteroid.ts           - Asteroids, wave/phase manager, spawn queue
    boss.ts               - Boss logic (4 types incl. Serpent), BossManager, death sequence
    boss-render.ts        - Boss rendering (vector/neon)
    powerup.ts            - Power-ups, activation, manager
    powerup-render.ts     - Power-up crystals (falling + orbiting), missile, freeze frost
  systems/
    collision.ts          - Collisions (spatial grid) + rockets
    difficulty.ts         - Wave curve (CURVE), dynamic difficulty (DifficultyDirector), BOSS_TUNING
    effects.ts            - Particles, engine trail, explosions, shake, flash, hit-stop, announcements
    stats.ts              - Run stats (DPS, hits, escapes) + playtest log
    glow.ts               - Cached additive glow sprites
    audio.ts              - Procedural sound effects
    spatial-grid.ts       - Spatial hash for collisions
  monetization/
    ads.ts                - AdMob banner + rewarded ad (native only)
  ui/
    leaderboard.ts        - Local (localStorage) + global (API) leaderboard
    customization.ts      - Ajustes screen (color, ships, shots, background, DIFICULTAD)
    logo.ts               - Logo SVGs
  background.ts           - Parallax backgrounds
  main.ts                 - Entry point, Game orchestrator class
css/styles.css            - UI styles
index.html                - Production entry point (dist/game.min.js)
index.dev.html            - Dev entry point (dist/game.js, gitignored)
build.js                  - esbuild build (dev + prod bundles, copies to www/)
```

## Development Workflow
- `pnpm run build` → `dist/game.js` (dev) + `dist/game.min.js` (prod), copied to `www/`.
- `pnpm run watch` → rebuild on change. Serve the folder statically and open `index.dev.html` (or `index.html`).
- Type check: `pnpm exec tsc --noEmit`.
- Balance tooling: open with `?debug=1` (see Debug below).

## Android
- App ID `pro.blasto.game`, portrait, fullscreen immersive, screen kept on.
- JDK 21 + Android SDK (`android/local.properties`).
- Release signing: `android/app/blasto-release.jks` + `android/app/release-signing.properties` (never commit).
- Build: `pnpm run build` → `pnpm exec cap sync android` → `cd android && .\gradlew assembleRelease` (APK) / `bundleRelease` (AAB).
- Full procedure in `RELEASE.md`. Current: versionName 2.0.1, versionCode 14.

## Game Balance (details in `BALANCE.md`)

### Player
- `fireRate` 25 ms, but with the 16.7 ms fixed step it fires every ~33 ms (≈30/s). Reference DPS 30.
- Bullet damage 1, speed 350 px/s, radius 18.

### Asteroids
| Type   | HP  | fallSpeed | Split | Effective HP |
|--------|-----|-----------|-------|--------------|
| LIGHT  | 10  | 70 px/s   | none  | 10 |
| MED    | 20  | 50 px/s   | 2× LIGHT | 40 |
| BLUE   | 35  | 50 px/s   | 2× MED | 115 |
| PURPLE | 50  | 40 px/s   | 2× BLUE | 280 |
| RED    | 100 | 30 px/s   | 2× PURPLE | 660 |

### Waves & Spawning (`src/systems/difficulty.ts` › `CURVE`)
- Phase budget (effective HP) = `90 × waveMult × phaseMult[1.0, 1.3, 1.6] × dda`, sawtooth `waveMult = (1 + 0.6·block) × (1 + 0.1·posInBlock)` (blocks of 5 waves).
- Types unlock at waves LIGHT/MED 1, BLUE 3, PURPLE 7, RED 12; phase 1 never uses the heaviest unlocked type.
- Spawn gap = effHP / (pressure × 30), clamped 250–2500 ms, ±15 %. Pressure 0.55 → 1.0 (+0.025/wave).
- Phase pause 600 ms (waves 1-3) / 1000 ms; wave pause 1500 ms. Queue runs in game time; X from lanes (never the last 2).

### Dynamic Difficulty (`DifficultyDirector`)
- Factor 0.8–1.3, max ±0.05 per phase (EMA). Inputs: escapes/spawned, hits taken, clear time vs expected.
- Scales asteroid budget, spawn pressure, boss HP and boss fire rate. Continue → −0.1. Saved as `blasto_skill` (next run clamped 0.85–1.15).

### Start Wave
- Block starts 1/6/11/16/21/26, unlocked when reached (`blasto_bestWave`), chosen in Ajustes → DIFICULTAD (`blasto_startWave`). Start button shows the chosen wave. Score starts at 0 + free TRIPLE.

### Bosses (`BOSS_TUNING`, `src/entities/boss.ts`, `src/entities/boss-render.ts`)
- Phase 3 of every 5th wave. First four: horizontal → pattern → asteroid_spawner → serpent, then random without repeat.
- `HP = 30 × TTK(wave) × hitFactor × dda`, TTK 12 s (wave 5) → 25 s (wave 30). `BOSS_TYPES.hp` is legacy.
- Phase 2 below 50 % HP ("¡FURIA!"): 15 % faster fire + pattern change. +5000 points on kill.

| Type | hitFactor | Attack | Phase 2 |
|------|-----------|--------|---------|
| horizontal (Jefe Alien) | 0.70 | 1 shot / 600 ms @225 | 2 shots in a V |
| pattern (Nave de Asalto) | 0.75 | 3-way / 800 ms @250 | 5-way |
| asteroid_spawner (Asteroide Madre) | 0.90 | MED every 2 s | every 1.4 s |
| serpent (Serpiente) | 0.80 | 3-way from head / 900 ms @220 + body drop every 2.4 s | 5-way, drops every 1.6 s, faster zigzag |

- Serpent: head + 9 segments following the head trail (`SERPENT`). HP 40 % head / 60 % segments; each destroyed segment +6 % speed; killing the head kills the boss.
- Entry animation 1.2 s (no firing), muzzle glow during the last ~30 % of the fire timer, hit flash, 1.2 s death sequence + 0.55 s slow-mo. No on-screen boss name or HP bar.
- Boss timers use game time (not `Date.now()`).

### Power-ups
- Every 10 kills: LIFE 8 % (if not active), else 15 % regular. Regular weights: TRIPLE 40 %, ROCKET 20 %, SHIELD 20 %, FREEZE 20 %.
- Pickups are glowing crystals; collect with 7 hits or by touching them. One slot: the first collected crystal orbits the ship until used (double tap / double click / right click / Space). Collecting another while one is stored activates the new one at once. LIFE never uses the slot (applied immediately; red ring on the ship). Stored crystal is kept in `blasto_savedGame`. No bottom HUD icons; shield/triple blink their last 2 s.
- Durations: TRIPLE 10 s, ROCKET instant, SHIELD 10 s, FREEZE 8 s, LIFE until hit.
- TRIPLE: 3 bullets per shot (center + 2 from the wing mounts at ±12°). ROCKET: one homing missile (accelerates to 560 px/s, limited turn rate) that always kills the largest asteroid (retargets if it dies).
- Rendering in `src/entities/powerup-render.ts`: faceted crystals per type (shape + color; cracks per hit), orbiting crystal with spark trail, missile + trail, freeze frost/vignette.

### Score
- Bullet hit: 1. Asteroid destroyed: HP × 3. Boss: +5000. These are multiplied by `1 + wave × 0.05`. Phase/wave complete: +3000 each. New 5-wave block: +10000.

### Continue & Score Submission
- One continue per run (native: rewarded ad; web: free).
- Score saved/submitted once per run: on final death, or when leaving the game-over screen (restart, menu, app backgrounded).

### Monetization
- Ads only (AdMob banner + rewarded continue). No in-app purchases; all ships, shots and backgrounds are free.
- Google login lives in branch `feature/google-login` (disabled, not shipped).

### Debug (`?debug=1`, `src/core/debug.ts`)
- Overlay: wave/phase, queue, DPS, DDA, hits/escapes, FPS/tier, boss HP + TTK. Keys: N next wave, B boss (1-4 picks type), G god mode, K kill all, U spawn next power-up.
- Playtest log per phase in `blasto_playtest` (last 20 runs) + "Copiar log" button.

## Visual Style
- Vector/neon 2D. Glows use cached additive sprites (`src/systems/glow.ts`), no per-frame `shadowBlur`. Glows/particles are reduced on the low quality tier.
- Ship hulls are drawn by each design's `draw()` with shared helpers (`fillStrokeShip`, `bodyFill`, `cockpit`, `shipPart`) in `constants.ts`; engines/nav lights come from each design's `engines`/`tips`.

## Customization
### Ships
| ID | Name | Default Color |
|----|------|---------------|
| wing | Ala | #a3e635 |
| crescent | Media Luna | #cbd5e1 |
| interceptor | Interceptor | #22d3ee |
| raptor | Raptor | #f43f5e |
| titan | Titán | #f59e0b |
| mantis | Mantis | #e879f9 |

Default/fallback design: `wing` (`DEFAULT_DESIGN_ID`). Unknown ids (localStorage, leaderboard) fall back to it. Previews are rendered from the same `design.draw` via `getDesignPreview()`.

### Shots
`glow` Brillo · `elongated` Alargado · `dual` Doble · `beam` Láser · `spark` Chispa · `vortex` Vórtice · `plasma` Plasma.

### localStorage Keys
- `blasto_playerName`, `blasto_high`, `blasto_leaderboard`
- `blasto_playerDesign`, `blasto_playerColor`, `blasto_bulletStyle`, `blasto_background`
- `blasto_bestWave`, `blasto_startWave`, `blasto_skill`, `blasto_savedGame`, `blasto_playtest`

## Leaderboards
- Local: `blasto_leaderboard`, top 5 by score.
- Global: `https://api.blasto.pro` — `GET /api/get-leaderboard?limit=100`, `POST /api/submit-score`. 4 s timeout, 60 s cache.

## Deployment (blasto.pro)
- Docker: nginx:alpine serving `index.html` + `dist/` + `css/`.

## Commands
```bash
pnpm install                 # Install dependencies (ALWAYS use pnpm)
pnpm run build               # Dev + production bundles
pnpm run watch               # Watch mode
pnpm exec tsc --noEmit       # Type check
pnpm exec cap sync android   # Sync web build into the Android project
```

**IMPORTANT:** This project uses pnpm.

## Git Ignore Notes
- `node_modules/`, `dist/`, `www/`, `index.dev.html`, `docs/`, `.claude/` are gitignored.
- `android/` is gitignored except files already tracked (Gradle files, manifest, Java sources); new native files need `git add -f`.
