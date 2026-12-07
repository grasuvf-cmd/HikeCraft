# HANDOFF

Stack: TypeScript + Vite + Three.js. Desktop only, offline, singleplayer. Original procedural assets only. Not for publishing.
Commands: `npm install`, `npm run dev`, `npm run smoke` (headless tests), `npm run build`.

## Status
- Session 0: repo initialized.
- **Session 1 DONE: engine core.** Verified: headless smoke tests pass, TypeScript + production build pass. NOT yet verified visually in a browser (no browser in the build sandbox), so first thing to do: run `npm run dev` and report anything odd.

## Architecture (keep these boundaries)
- `src/world/` data + generation only, never imports three.js. `blocks.ts` = data-driven block registry (ids are STABLE, never renumber; append only). `chunk.ts` 16x16x64 Uint8Array chunks. `world.ts` chunk map, getBlock/setBlock (setBlock dirties chunk + border neighbours). `generator.ts` placeholder hills + trees (replaced in Session 3).
- `src/render/` `mesher.ts` PURE culled mesher (no three import, so it can move to a Web Worker). `atlas.ts` procedural 16px textures -> canvas atlas. `chunkRenderer.ts` builds/disposes chunk meshes around the camera (2 per frame, main thread).
- `src/game/controls.ts` temporary free-fly camera (WASD, Space up, C down, Shift sprint, click to lock mouse).
- `scripts/smoke.ts` headless tests for world + mesher.

## Known limitations / notes for later
- Meshing runs on the main thread (fine at radius 6). Move to Web Worker in Session 3 or 11 if it hitches.
- No lighting yet (only per-face shading). Real lighting in Session 6.
- Leaves are alpha-tested; no transparent blocks (water/glass) yet, needs a second material pass (Session 3/6).
- Generated chunks live only in memory; persistence arrives in Session 4 (save only player edits as diffs vs. the seeded generator).
- Chunk height is 64 (terrain around y=24). Revisit if taller mountains/deeper caves need more (changing it affects save format, decide before Session 4).

## Next: Session 2 (player & interaction)
AABB collision + gravity + jumping + walking/sprinting, raycast (DDA) block break/place with highlight outline, hotbar (number keys/scroll), day-night cycle + sky. Swimming waits until water exists (Session 3).

## Roadmap
1 Engine core (done) | 2 Player & interaction | 3 Terrain & biomes | 4 Saving | 5 Inventory & crafting | 6 Blocks round 2 & lighting | 7 Passive mobs | 8 Hostile mobs (no bosses) | 9 Extra depth (structures, XP, weather, Nether-style dimension) | 10 Audio/UI/settings (rebindable keys, gamepad) | 11 Performance | 12 Desktop packaging (Tauri/Electron)
