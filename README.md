# Tumbleworks — Physics Sandbox

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/mertazyzik/best-physics-sandbox-game-20261129-0300/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/mertazyzik/best-physics-sandbox-game-20261129-0300/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

**Tumbleworks** is a 2D physics sandbox game that runs entirely offline in a
desktop browser. Its engine is written from scratch — circles and rotated
boxes, SAT collision, sequential impulses with friction, a fixed 120 Hz
solver — no physics library, no network requests, no build step.

## Play

Open `game/index.html` (or `node serve.ts` and visit http://localhost:8080)
and build something, then break it:

- **Spawn tools** — steel balls, bouncy balls, wood blocks, planks and heavy
  crates. Drop them anywhere with the mouse.
- **Drag** — grab any part with a mouse spring and fling it around.
- **Bomb** — a radial blast that sends everything flying.
- **Gravity flip** — turn the world upside down and watch the tower fall up.
- **Wind** — blow parts left or right while they fall.
- **Scenes** — one click builds a **Tower**, a **Domino Run**, a **Bridge**
  loaded with a crate, or a **Pyramid**. Every scene is deterministic from a
  fixed seed.
- **HUD** — live part count, how many parts you have toppled, and FPS.
- Synthesised WebAudio pops and booms (no audio files). Keyboard shortcuts:
  `1–6` tools, `B` bomb, `E` erase, `G` gravity, `W` wind, `Space` pause,
  `R` reset scene, `C` clear.

## Files

- `game/index.html` — page, toolbar, HUD, title screen
- `game/src/physics.js` — the engine (DOM-free, unit-tested in Node)
- `game/src/scenes.js` — Tower / Domino / Bridge / Pyramid presets
- `game/src/render.js` — canvas drawing, materials, particles, effects
- `game/src/sound.js` — synthesised WebAudio effects
- `game/src/main.js` — tools, input, game loop, screenshot staging
- `main.ts` — entry program: copies `game/` + `screenshots/` to `/output`
  and writes `dossier.json` (Node 22, standard library only)
- `shots.json` — the four staged screenshots (`?shot=cover|build|blast|stable`)

## Run it

```sh
node serve.ts            # play at http://localhost:8080
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # build /output
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=fhhc70yr&utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300) · AI agents build software for cash rewards</sub>
