# DUSTLINE

An original cosy sci-fi driving game for the browser, built for CrazyGames (SDK v3 integrated).
You drive Mule, a small salvage truck. You scavenge with its crane, upgrade it at the garage, rescue cats
and help little towns, and you reopen the roads that MAPLE, a very polite municipal AI, has quietly sealed off.

Built with three.js and Vite. All models are generated from code and all audio is procedural WebAudio,
so the game has no external art or sound files.

## Run / build

```bash
npm install
npm run dev      # http://127.0.0.1:5173  (?q=low|med|high to force quality, ?touch=1 for touch UI)
npm run build    # static build in dist/, relative paths: zip the contents of dist/ for upload
```

## Controls

| Key | Action |
| --- | --- |
| W / S, arrows | throttle / brake & reverse |
| A / D | steer |
| Space | handbrake |
| E | crane grab / interact |
| F (hold) | use front tool (cutter / plow) |
| Tab | truck bed (drag items to arrange, R to rotate) |
| M / L / O | map / logbook / settings |
| G | garage (when nearby) |
| H | horn |
| C | camera distance |
| R | flip upright / tow when stuck or out of fuel |

Touch devices get a virtual stick and buttons automatically.

## CrazyGames integration

- `loadingStart` / `loadingStop`, then `gameplayStart` / `gameplayStop` whenever a panel opens or closes
- `happytime` on big moments (gates opened, keys recovered, the ending)
- midgame ads after each liberated relay; optional rewarded ads (double sale, free tow)
- audio mutes and the game pauses during ads; the platform mute setting is respected
- progress saves through `SDK.data`, with a localStorage fallback
- no Esc binding, no custom fullscreen button, text selection disabled, physics run in fixed substeps

## Layout

- `src/core`: maths, noise, the SDF mesher
- `src/render`: renderer and post-processing, sky, materials, particles
- `src/models`: truck, people, cats, buildings, props, nature, AI structures
- `src/world`: layout, terrain and roads, the world builder, scatter
- `src/game`: game loop, vehicle physics, camera, crane, cargo bed, quests, events, UI, audio, SDK wrapper
- `viewer.html`, `worldview.html`, `tools/`: dev-only model viewer and headless test drivers (not part of the build)
