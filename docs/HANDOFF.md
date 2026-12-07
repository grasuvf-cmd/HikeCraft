# HANDOFF

Stack: TypeScript + Vite + Three.js. Desktop only, offline, singleplayer. Original procedural assets only. Not for publishing.
Commands: `npm install`, `npm run dev`, `npm run smoke` (headless tests), `npm run build`.

## Status
- Session 0: repo initialized.
- **Session 2 DONE: player & interaction.** Smoke tests (17) + build pass; NOT yet visually verified in a browser. Added: `game/physics.ts` (pure AABB collision, substepped), `game/raycast.ts` (voxel DDA), `game/input.ts` (pointer lock, keys, mouse, wheel), `game/player.ts` (walk/sprint/jump/gravity, F = fly toggle), `game/interaction.ts` (break/place with 0.2s repeat, reach 6, can't place inside self, bedrock unbreakable, creative hotbar), `ui/hotbar.ts` (DOM hotbar drawn from atlas), `render/sky.ts` (600s day, sky/fog colours, square sun/moon, stars, world brightness).
- **Session 1 DONE: engine core.** Verified: headless smoke tests pass, TypeScript + production build pass. NOT yet verified visually in a browser (no browser in the build sandbox), so first thing to do: run `npm run dev` and report anything odd.

## Architecture (keep these boundaries)
- `src/world/` data + generation only, never imports three.js. `blocks.ts` = data-driven block registry (ids are STABLE, never renumber; append only). `chunk.ts` 16x16x64 Uint8Array chunks. `world.ts` chunk map, getBlock/setBlock (setBlock dirties chunk + border neighbours). `generator.ts` placeholder hills + trees (replaced in Session 3).
- `src/render/` `mesher.ts` PURE culled mesher (no three import, so it can move to a Web Worker). `atlas.ts` procedural 16px textures -> canvas atlas. `chunkRenderer.ts` builds/disposes chunk meshes around the camera (2 per frame, main thread).
- `src/game/` player, physics, raycast, input, interaction (see Status). Controls: WASD, Space jump, Shift sprint, F fly (Space up / C down), LMB break, RMB place, 1-9/wheel select.
- `scripts/smoke.ts` headless tests for world + mesher.

## Known limitations / notes for later
- Meshing runs on the main thread (fine at radius 6). Move to Web Worker in Session 3 or 11 if it hitches.
- No lighting yet (only per-face shading). Real lighting in Session 6.
- Leaves are alpha-tested; no transparent blocks (water/glass) yet, needs a second material pass (Session 3/6).
- Generated chunks live only in memory; persistence arrives in Session 4 (save only player edits as diffs vs. the seeded generator).
- Chunk height is 64 (terrain around y=24). Revisit if taller mountains/deeper caves need more (changing it affects save format, decide before Session 4).

## Next: Session 3 (terrain & biomes)
Seeded noise terrain (continental/erosion/temperature/humidity maps), ~11 biomes (plains, forest, desert, taiga, snow, savanna, jungle, swamp, mountains, ocean, mesa), caves + ores, water/lava (needs a transparent material pass + swimming), per-biome surface blocks/trees/vegetation. New blocks append to the registry (ids 10+). Decide chunk height (64 now) BEFORE Session 4 save format. Consider moving meshing to a Web Worker.

## Roadmap
1 Engine core (done) | 2 Player & interaction (done) | 3 Terrain & biomes | 4 Saving | 5 Inventory & crafting | 6 Blocks round 2 & lighting | 7 Passive mobs | 8 Hostile mobs (no bosses) | 9 Extra depth (structures, XP, weather, Nether-style dimension) | 10 Audio/UI/settings (rebindable keys, gamepad) | 11 Performance | 12 Desktop packaging (Tauri/Electron)
