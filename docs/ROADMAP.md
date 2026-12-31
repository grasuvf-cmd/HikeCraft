# HikeCraft roadmap: the rest of the work, in small sessions

Sessions 1-9a are finished and merged (see `docs/HANDOFF.md`). The remaining work is split into **23 small sessions (10-32)**, so each one fits comfortably in a single sitting and can be tested and merged on its own.

**Size legend:** **S** = about half of an earlier session (one new system or one screen), **M** = about one earlier session (e.g. Session 6 or 8a).

**Definition of done (every session):** new rules have headless tests, `npm run smoke` is green, `npm run build` is green, anything visible was checked in a real browser (`scripts/browser/`), `docs/HANDOFF.md` is updated, the work is merged to `main` and **pushed after every step** (a lost sandbox once cost us a session).

**Originality rule (applies to everything below):** HikeCraft is its own game. Every creature, dimension, block, texture, sound and piece of music is original: its own name, its own look, generated in code. Never recreate another game's characters, art, sounds or music. The genre mechanics (mining, crafting, survival) are fine.

**Flexibility:** if playtesting turns up problems, a fix pass of half a session can be inserted after any session. Parts D and E (audio, performance) can be moved earlier if you prefer.

| # | Session | Size | Part |
|---|---|---|---|
| 10 | Projectiles + bow and arrows | M | A Combat |
| 11 | Ranged creature + difficulty setting | S | A Combat |
| 12 | Explosion engine + swelling creature | M | A Combat |
| 13 | Blinking creature + splitting creature + balance pass | S | A Combat |
| 14 | Experience orbs, levels, XP bar | S | B Progression |
| 15 | Enchanting | M | B Progression |
| 16 | Weather | S | B Progression |
| 17 | Structure framework + small surface structures | M | C World |
| 18 | Underground structures | M | C World |
| 19 | Dimensions I: multi-world saves + portals | M | C World |
| 20 | Dimensions II: the second world's terrain and blocks | M | C World |
| 21 | Dimensions III: its creatures, loot, polish | S | C World |
| 22 | Audio I: engine + sound effects | S | D Audio/UI |
| 23 | Audio II: ambience + original music | S | D Audio/UI |
| 24 | Settings screen | S | D Audio/UI |
| 25 | Key rebinding + gamepad | S | D Audio/UI |
| 26 | UI polish: title, pause, loading, stats | S | D Audio/UI |
| 27 | Greedy meshing + profiler | M | E Performance |
| 28 | Web Workers | M | E Performance |
| 29 | Culling, memory budget, quality presets | S | E Performance |
| 30 | Desktop wrapper (Tauri/Electron) | M | F Release |
| 31 | Installers, icons, backups, release checklist | S | F Release |
| 32 | Release candidate: full playtest + fix sweep | S | F Release |

---

## Part A: Combat and creatures

### 10. Projectiles + bow and arrows (M)
- `game/projectiles.ts`: projectile list with position, velocity, gravity, block collision (stick into the block, or vanish), hit test against creatures along the travelled segment (reuse `MobManager.raycast`), damage by speed. Pure logic, headless-testable.
- Items: `bow` (3 sticks + 3 silk thread), `arrow` (flint over stick over feather; add `flint`, a 10% drop from gravel). Hold right-click to draw (0-1 s charge, a draw animation or HUD hint), release to fire; uses one arrow in survival; stuck arrows can be picked up. Arrow render = a small box mesh.
- Players can shoot every creature and animal. Render + save: arrows are not saved (they vanish on quit).
- **Done when:** arrows arc, stick in walls, hit and damage creatures (more damage when fully drawn), tests + browser check pass.

### 11. Ranged creature + difficulty setting (S)
- One ORIGINAL ranged creature (own name and look) that keeps 8-12 blocks away, retreats when approached and shoots bolts (reuses projectiles; damage to the player goes through armor).
- Difficulty (Peaceful / Normal / Hard) chosen in the New World screen, stored in the save (FORMAT_VERSION bump + migration, default Normal): Peaceful = no hostile spawns and existing ones despawn; Hard = more damage and a higher cap.
- **Done when:** the creature fights sensibly (never stuck at an edge, never through walls), difficulty changes behaviour, tests + browser check pass.

### 12. Explosion engine + swelling creature (M)
- `world/explosion.ts`: `explode(world, x, y, z, radius, power)` destroys blocks by per-block blast resistance (never bedrock), damages entities with distance falloff (armor applies), optional drops, batches lighting updates so it does not hitch.
- One ORIGINAL creature that hisses, swells (model scale animation) within a 1.5 s fuse when near the player, then explodes; backing off or killing it cancels the fuse.
- **Done when:** craters look right, nothing floats wrongly (attached blocks pop via the existing support rules), no performance spike, tests + browser check pass.

### 13. Blinking creature + splitting creature + balance pass (S)
- ORIGINAL creature that teleports short distances toward the player and is hurt by water; drops a small special item.
- ORIGINAL blob creature in size tiers that splits into smaller ones when killed.
- Balance pass over all creatures: spawn weights/caps, damage, speeds, drop rates; document the numbers.
- **Done when:** both behave, balance notes are in HANDOFF, tests + browser check pass.

## Part B: Progression

### 14. Experience orbs, levels, XP bar (S)
- XP orbs dropped by creatures, ores and smelting; they drift to the player; level curve; XP bar above the hotbar. Saved (FORMAT_VERSION bump).
- **Done when:** orbs spawn/collect, levels increase, bar renders, save/load keeps XP.

### 15. Enchanting (M)
- Stacks can carry enchantments (extend the saved stack format with a version bump + migration). An enchanting table block + screen that spends levels and lapis. A small set of ORIGINAL-named enchantments: sharper weapons, faster mining, damage-reducing armor, longer-lasting tools.
- **Done when:** enchantments affect the numbers (mining time, damage, armor, durability), show in tooltips, persist, tests + browser check pass.

### 16. Weather (S)
- Rain (and snow in cold biomes) with simple particles, sky/fog darkening, occasional thunder with lightning flashes (no fire spreading), a weather timer saved with the world. Rain hydrates exposed farmland.
- **Done when:** weather cycles, looks right in a screenshot, does not tank frame rate, tests for the state machine.

## Part C: World content

### 17. Structure framework + small surface structures (M)
- A deterministic, seed-based structure placer that works across chunk borders (structures are decided per "region cell", then written into whichever chunks they overlap). Prefab format: palette + layers. Three small surface structures with loot chests (e.g. a ruined hut, a well, an abandoned camp), original designs.
- **Done when:** the same seed always gives the same structures, none are cut at chunk borders, loot tables work, tests (determinism + cross-chunk) pass.

### 18. Underground structures (M)
- Branching tunnel networks with supports and chests, and sealed vaults with better loot and a creature nest block that spawns a chosen creature type while the player is near.
- **Done when:** found while caving, loot + nests work, no structure floods or collapses oddly, tests pass.

### 19. Dimensions I: multi-world saves + portals (M)
- Save format: chunks keyed by dimension (version bump + migration); runtime switching of the active world; a portal mechanic (build a frame from a specific block, activate with a specific item), travel with coordinate scaling, safe arrival spot.
- **Done when:** you can go back and forth, both worlds persist independently, tests (save/migration + travel math) pass.

### 20. Dimensions II: the second world's terrain and blocks (M)
- An ORIGINAL second dimension with its own name, palette and rules (no sky light, own light colour/fog, liquid seas, own ores). 6-8 new blocks with original textures. A generator in `world/` (headless-testable).
- **Done when:** it generates, lights correctly, looks good in screenshots, performance is acceptable.

### 21. Dimensions III: its creatures, loot, polish (S)
- Two ORIGINAL creatures native to it, unique loot, return-portal safety (no spawn-trapping), ambient colour/fog polish.
- **Done when:** a full trip there and back is fun and safe, tests + browser check pass.

## Part D: Audio and UI

### 22. Audio I: engine + sound effects (S)
- WebAudio engine with buses (effects, ambience, music, UI), procedural synthesis of ORIGINAL sound effects (footsteps by surface, digging/placing, hits, pickups, UI clicks, creature noises), distance attenuation. Synth functions are pure enough to unit-test (finite, bounded samples).
- **Done when:** actions have sound, no clipping, mute works.

### 23. Audio II: ambience + original music (S)
- Ambience (wind, cave drips, water), an original generative music system (scales/chords, calm day / tense night / cave variants), separate volume channels.
- **Done when:** music plays and changes with context without repeating obviously, volume channels work.

### 24. Settings screen (S)
- Render distance, FOV, mouse sensitivity, volume sliders, graphics toggles (ambient occlusion, fancy water), saved locally, applied live.
- **Done when:** settings persist and each one visibly/audibly works.

### 25. Key rebinding + gamepad (S)
- Rebind every action (conflict detection, reset), gamepad support (sticks, triggers, basic menu navigation).
- **Done when:** the whole game is playable with a gamepad and custom keys; tests for the binding logic.

### 26. UI polish: title, pause, loading, stats (S)
- Procedural title art, nicer menus, a loading screen with tips, credits, a stats screen (play time, distance, blocks mined, creatures defeated) saved with the world.
- **Done when:** no placeholder-looking screens remain.

## Part E: Performance

### 27. Greedy meshing + profiler (M)
- Merge coplanar faces where lighting/AO allow (keep the look identical), on-screen profiler (chunk gen/mesh time, triangles, draw calls). Measure on a real GPU if you can.
- **Done when:** triangle count drops a lot, visuals are unchanged, tests prove equal visible coverage.

### 28. Web Workers (M)
- Move terrain generation + meshing off the main thread (transfer typed arrays), keep edits consistent, fall back to the main thread if workers are unavailable. Message protocol tested with a fake worker in Node.
- **Done when:** no frame hitches while exploring fast, edits still instant.

### 29. Culling, memory budget, quality presets (S)
- Frustum/distance culling per chunk, memory caps, Low / Medium / High presets (auto-suggested from measured FPS).
- **Done when:** the Low preset runs smoothly on weak hardware, High looks best.

## Part F: Release

### 30. Desktop wrapper (M)
- A `desktop/` project (Tauri preferred, Electron as fallback) that runs the built game offline in a window: fullscreen, pointer lock, save location, dev run documented.
- **Done when:** `npm run desktop` opens the game, saves persist between runs.

### 31. Installers, icons, backups, release checklist (S)
- Procedural app icon, installers for Windows/macOS/Linux, save-on-quit, backup/export UX, version stamp, written release checklist.
- **Done when:** an installer builds and installs on at least one platform.

### 32. Release candidate (S)
- A full playtest against a written checklist, bug-fix sweep, final balance, final docs, tag `v1.0`.
- **Done when:** the checklist passes and the tag is pushed.
