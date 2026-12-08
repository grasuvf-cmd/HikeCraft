# HANDOFF

Stack: TypeScript + Vite + Three.js. Desktop only, offline, singleplayer. Original procedural assets only. Not for publishing.
Commands: `npm install`, `npm run dev`, `npm run smoke` (headless tests), `npm run build`.

## Status
- Session 0: repo initialized.
- **Session 4 DONE: saving.** Verified in a REAL headless Chromium (Playwright, software GL) + 40 smoke tests: visuals look correct (textures, tints, plants, water, hotbar), and the full save/reload/export/import/delete flow works with no console errors. Also fixed (reported by user in Session 3 testing): climbing out of water onto land (boost when swimming into a 1-block ledge).
  - `save/codec.ts` RLE (chunks ~11% of raw), `save/types.ts` (WorldMeta, FORMAT_VERSION=1, normalizeMeta = validate + migrate hook), `save/storage.ts` (IndexedDB: `worlds` + `chunks` stores, key `worldId:cx:cz`, meta + chunks written in ONE transaction), `save/serialize.ts` (`.hikesave` JSON export/import).
  - Design: only EDITED chunks are stored (whole chunk, RLE + biomes + maxY); everything else regenerates from the seed. World keeps edited far chunks compressed in memory (`persisted`), `pruneFar` frees chunk data beyond radius+3, `flush()/markWritten()` track what still needs writing. Autosave every 20 s while playing, on tab hide/close, and on Save & Quit. Player pos/rot/fly, hotbar, selected slot and time of day are saved. Pausing (Esc) freezes the day clock.
  - UI: `ui/menu.ts` (title screen with world list, New World with name + seed, Import, per-world Export/Delete (2-step), pause menu with Resume / Export World / Save & Quit). `game/game.ts` = one loaded world (scene, player, chunks, sky, saving); `main.ts` = app glue. `window.__hike` is a test hook (`{game, sh}`).
  - If the generator changes later, UNEDITED chunks change but edited chunks keep their old terrain, so expect cliffs at the boundary; acceptable for dev saves. Never change CHUNK_HEIGHT/CHUNK_SIZE or reorder block ids without bumping FORMAT_VERSION and writing a migration.
  - Browser tests: `scripts/browser/e2e.py` and `screenshot.py` (Playwright; start `npx vite preview --port 4173` first; Chromium needs `--use-angle=swiftshader` flags in headless).
  - PERF NOTE: radius 6 = ~800K triangles (software GL gives ~10 fps; real GPUs are fine but this is wasteful). Session 11: greedy meshing, lower default radius, worker meshing.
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

## Next: Session 5 (inventory, crafting, survival)
Survival mode vs creative toggle per world (store in WorldMeta; bump to FORMAT_VERSION 2 with migration, default creative for old saves), health + hunger + damage (fall, drowning, lava, cactus), block hardness / tool tiers / mining time + break progress overlay, item entities (drops that can be picked up), real inventory (36 slots + hotbar, saved in meta), inventory + 2x2 and 3x3 crafting UI, recipe data file, tool/armor items need an ITEM registry separate from blocks (item ids >= 256 so block ids stay stable), respawn on death + bed/spawn point later. Keep the creative palette (current hotbar behaviour) for creative mode.

## Known gaps after Session 3
- No water flow simulation (static oceans/lakes only), no rivers. No fall damage/drowning/lava damage yet (health arrives in Session 5). Lava/water have no light; real lighting in Session 6. Block breaking is instant (no hardness) until Session 5. Trees can overlap each other and don't cross chunk borders (by design).
- Mesher/generator still run on the main thread (fine at radius 6, ~9 ms/chunk generation). Worker move is a Session 11 item unless it stutters.

## Roadmap
1 Engine core (done) | 2 Player & interaction (done) | 3 Terrain & biomes (done) | 4 Saving (done) | 5 Inventory & crafting | 6 Blocks round 2 & lighting | 7 Passive mobs | 8 Hostile mobs (no bosses) | 9 Extra depth (structures, XP, weather, Nether-style dimension) | 10 Audio/UI/settings (rebindable keys, gamepad) | 11 Performance | 12 Desktop packaging (Tauri/Electron)
