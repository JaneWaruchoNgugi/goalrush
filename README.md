# GoalRush: Football Crash

A football-themed crash game built with React, TypeScript and HTML5 Canvas. A flaming football launches from the pitch and flies along a curved path while the multiplier climbs. Cash out before it explodes.

This is a playable local prototype that uses **virtual credits only**.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # engine unit tests (Vitest)
npm run build      # type-check + production build in dist/
npm run preview    # serve the production build
```

QA helper (dev builds only): `http://localhost:5173/?crash=1.5,8,30` plays those crash points in order, in a loop.

## Features

- **Game engine**: a state machine with the phases `WAITING → COUNTDOWN → FLYING (→ CASHED_OUT) → CRASHED → ROUND_COMPLETE`. The multiplier is time based (`m = e^(0.09·t)`). Crash points are provably fair: the SHA-256 hash is published before kick-off, the seed is revealed after the crash, and the History screen can verify each round.
- **Two independent bet panels**, each with stake input, +/−, quick stakes (10, 20, 50, 100), auto cash-out and a live cash-out value on the button. A bet placed mid-flight is queued for the next round.
- **Previous odds** run across the top of the game screen, newest first and coloured by size; tapping one opens the full history with verification.
- **One continuous journey** (`backgrounds/JourneyBackground.ts`) instead of a world picker. The camera altitude follows ln(multiplier), so the higher the multiplier the further the ball travels: the stadium (to ~1.4x), up through the clouds (~1.4x–2.5x), out of the atmosphere past a large Moon lit by the Sun (~2.5x–5.5x), then on among the planets. Legs blend through an offscreen layer with a travel effect over each change: rising through a rushing cloud layer, punching through a thick cloud bank into the dark, and a warp-speed star-streak jump to the planets. The journey rewinds to the stadium between rounds. Its legs:
  - *Stadium*: floodlight glows and sweeping beams, camera flashes in the stands, a moving crowd in the foreground, drifting clouds, and a stadium that sinks away as the ball climbs.
  - *Blue Sky*: three parallax cloud layers (near layers move faster), vertical cloud bob, a breathing sun with rotating rays, and floating light motes.
  - *Moon*: the blue fades to black, stars come out and a procedurally painted Moon (maria, craters, sunlit limb) rises past the ball.
  - *Space*: twinkling 3-layer starfield, glowing drifting planets, an animated nebula, a rotating galaxy, cosmic dust and shooting stars.
- **Football**: a 3D-rendered football (`scripts/build_ball_spin.py` → `ball-spin.webp`, 36 frames of a real truncated-icosahedron pattern) tumbles a full 360° as it flies, wrapped in fire. The flame body is a generated 16-frame looping sprite sheet (`scripts/build_flame_sheet.py` → `src/assets/football/flame-sheet.webp`, fractal-noise flame tongues that scroll down the tail and loop seamlessly), rotated to the flight direction and lengthened as the multiplier climbs. Live particles from `FireTrail.ts` lick over it, cooling from yellow to orange, red and smoke. Spark and ember particles, and a glowing green trail along a cubic Bezier path.
- **Crash**: the ball freezes at its real on-screen position, then the 9-frame crash/explosion sprite sequence plays, with football fragments, fire sparks, smoke, a flash, a shockwave and screen shake.
- **Audio**: all sounds are synthesised with Web Audio (no licensed files): launch, looping fire roar, milestones, cash-out, explosion, countdown and per-world ambience. Audio is off by default and has mute, ambience and volume controls.
- Responsive from phones to wide desktops (on wide screens the panels sit beside the game), canvas scaled to the device pixel ratio, persisted settings and demo balance, and a reduced-motion option.

## Architecture

```
src/
  game/                    framework-free game code
    GameState.ts           phases, bet states, snapshot + GameEngineApi contract
    GameEngine.ts          local authoritative round simulation (virtual credits)
    MultiplierEngine.ts    time-based multiplier curve
    CrashController.ts     seeded crash generation + verification
    Trajectory.ts          responsive Bezier flight path
    SpriteAnimator.ts      sprite sheet + time-based animation
    ParticleSystem.ts      pooled particles (sparks, embers, smoke, fragments)
    GameRenderer.ts        requestAnimationFrame canvas renderer
    AudioManager.ts        Web Audio synthesised sound
    assets.ts              asset manifest + sprite sheet layout/anchors
    backgrounds/           Stadium / Sky / Space worlds
  components/              React UI (header, canvas, panels, history, modals)
  hooks/                   useGameEngine (snapshot selectors, shared frame ticker), useGameAssets
  store/gameStore.ts       settings + UI store (useSyncExternalStore)
  styles/game.css
design-assets/             the original artwork you supplied
scripts/extract_assets.py  slices the artwork into src/assets (Pillow + numpy)
```

Rendering and the rules are separate. The renderer only reads `engine.getSnapshot()` and `engine.getMultiplier(now)`, and it never decides an outcome. React components subscribe to slices of the snapshot. Values that change every frame, such as the multiplier and the live cash-out amount, are written to the DOM through refs from one shared rAF ticker, so React does not re-render at 60 FPS.

## Going online (backend readiness)

`GameEngineApi` (in `GameState.ts`) is the only contract the UI uses. A server version would:

1. Run `GameEngine`-style rounds on a Node.js/Express server with crash generation (`CrashController`) server-side only.
2. Broadcast round events (phase, launch time, crash) over WebSockets. Clients derive the multiplier from the shared launch time.
3. Validate bets and cash-outs on the server using server time. Never trust a client balance, cash-out multiplier or random value.
4. Store players, balances and transactions (for example with Firebase Auth and Firestore), written only by the server.

The client then swaps `new GameEngine()` in `App.tsx` for a WebSocket client that implements the same interface.

## Assets

`scripts/extract_assets.py` rebuilds `src/assets/` from `design-assets/`:

- The football sheet is a 4×4 grid of 384×256 frames. Frames 0–4 are flight, 5–7 cracking, and 8–15 the explosion. Per-frame anchors (ball centre or explosion core) are in `src/game/assets.ts`.
- The world sheet is cut into backdrops (stadium, sky, space, nebula, galaxy) and keyed layers (clouds, crowd silhouettes, planets).

## Known limitations

- Single player, local simulation. There are no other players' bets and no real backend.
- Reloading the page refunds stakes that have not settled yet, including a bet in flight. This is fine for virtual credits, but a server must own this logic.
- The supplied backdrops are fairly low resolution (about 550 px wide), so they look soft when stretched across large screens. Higher-resolution source art would sharpen them.
- Sound effects are synthesised. Recorded, licensed sounds could replace them through `AudioManager`.
