# HANDOFF

Stack: TypeScript + Vite + Three.js. Desktop only, offline, singleplayer. Original procedural assets only. Not for publishing.
Commands: `npm install`, `npm run dev`, `npm run smoke` (headless tests), `npm run build`.

## Status
- Session 0: repo initialized.
- **Session 3 DONE: terrain & biomes.** 33 smoke tests + build pass; NOT yet visually verified in a browser (nobody has run Sessions 1-3 visually yet, so expect small visual bugs and report them first). Added: `world/noise.ts` (seeded Perlin + fbm), `world/biomes.ts` (12 biomes: plains, forest, desert, taiga, snowy plains, savanna, jungle, swamp, mountains, ocean, mesa, beach; grass/leaf tint palette baked into atlas variants `name#tintIndex`), `world/generator.ts` (continent/erosion/peak noise heights, climate biomes, 4-block-grid interpolated caves (tunnels + caverns, lava below y10), 6 ores + andesite/diorite/granite/gravel blobs, 5 tree species, plants, cactus, mesa terracotta bands, ice caps on cold oceans), **CHUNK_HEIGHT is now 128 and SEA = 40 (save format depends on these, don't change after Session 4)**, water + lava, translucent water pass (separate mesh/material, surface lowered 0.1), cross-quad plants, swimming, underwater fog/overlay, creative palette (Q/E swap the selected slot's block), spawn search, per-frame generation + meshing budgets (`ChunkRenderer`). Dev tool: `npm run biomes [seed]` prints biome histogram.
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

## Next: Session 4 (saving)
IndexedDB persistence: world list/menu, per-world metadata (seed, name, time, player pos/rot, hotbar), chunk storage as DIFFS vs the seeded generator (store only chunks that were edited; apply edits after generateChunk), autosave + save on tab close, export/import save file, versioned format with migrations. Chunk edits must be tracked (World.setBlock -> mark chunk `modified`). Unload far chunk data from memory once saved.

## Known gaps after Session 3
- No water flow simulation (static oceans/lakes only), no rivers. No fall damage/drowning/lava damage yet (health arrives in Session 5). Lava/water have no light; real lighting in Session 6. Block breaking is instant (no hardness) until Session 5. Trees can overlap each other and don't cross chunk borders (by design).
- Mesher/generator still run on the main thread (fine at radius 6, ~9 ms/chunk generation). Worker move is a Session 11 item unless it stutters.

## Roadmap
1 Engine core (done) | 2 Player & interaction (done) | 3 Terrain & biomes (done) | 4 Saving | 5 Inventory & crafting | 6 Blocks round 2 & lighting | 7 Passive mobs | 8 Hostile mobs (no bosses) | 9 Extra depth (structures, XP, weather, Nether-style dimension) | 10 Audio/UI/settings (rebindable keys, gamepad) | 11 Performance | 12 Desktop packaging (Tauri/Electron)
