# Continuing HikeCraft with any tool, any account, or by hand

Nothing about this project lives in a chat or an account. **Everything is in this repository.** Any developer, any AI assistant, or any Claude account can pick it up.

## 1. Get running (5 minutes)
```
git clone https://github.com/grasuvf-cmd/HikeCraft && cd HikeCraft
git checkout main                 # main = the latest finished session (currently Session 9a)
npm install
npm run dev                       # play it in the browser (desktop, mouse + keyboard)
npm run smoke                     # ALL headless test suites; must print "all ... passed" 6 times
npm run build                     # type-check + production build
```
Requirements: Node 20+ and a normal desktop browser (Chrome/Edge/Firefox). No other tools needed.

## 2. Read these, in this order
1. `docs/HANDOFF.md` - architecture, every finished session, known gaps. `docs/ROADMAP.md` - the remaining work as 23 small sessions with scope and a definition of done.
2. `src/world/blocks.ts` (block registry) and `src/game/items.ts` (item registry) - how content is defined.
3. The test files in `scripts/` - they double as executable documentation of the rules.

## 3. Safety nets (use them)
- `npm run smoke` runs 6 suites (~335 checks): world/mesher/physics, survival logic, lighting + containers, shapes + ticks. **If it is green, you have not broken the rules.** Add checks when you add rules.
- The lighting suite contains a property test (random edits must equal a full recompute). If you touch `world/lighting.ts` and it fails, trust the test.
- `scripts/browser/*.py` (survival, creative, lighting, shapes, harvest, mobs, mobs2, hostile) are end-to-end checks in a real browser (Python + Playwright). Optional but valuable: `pip install playwright && playwright install chromium`, start `npx vite preview --port 4175`, run e.g. `python3 scripts/browser/survival.py 4175`. In headless Chromium without a GPU, stub `requestPointerLock` (the scripts do) or rendering stalls.

## 4. Rules that must not be broken (they protect saved worlds)
- **Block ids and item ids are append-only.** Never renumber or reuse an id. `BLOCKS[i].id === i` is tested.
- Item ids `< 256` are block items; `>= 256` are other items. Tools: 270-289; hoes: 290-294; door/seeds/wheat: 300-302; meats/leather/feather: 303-312; shears/bed/egg: 313-315; tattered cloth/silk thread: 316-317; armor: 320-335. New items start at 318 (skip 320-335). Block ids 0-75 are used; new blocks start at 76.
- Changing `CHUNK_SIZE`, `CHUNK_HEIGHT` (128) or `SEA` (40) breaks every existing save.
- Changing what gets saved => bump `FORMAT_VERSION` in `src/save/types.ts` and add a migration in `normalizeMeta`; add a test.
- Light (`chunk.sky/blk`) and biomes are derived data. Only blocks, per-block `meta`, block entities, the player and the inventory are saved.
- Keep `src/world/*` and `src/render/mesher.ts` free of `three.js` imports (they are tested in Node and meant to move into Web Workers).

- **Originality:** HikeCraft is its own game in the voxel-sandbox genre. All names, art, creatures, textures and (later) sounds/music must be original and generated in code; never copy assets, characters, creature designs or text from another game. Genre mechanics (mining, crafting, survival) are fine; recreations of specific characters or their art are not. Give new creatures and dimensions their own names and looks.

## 5. Working with an AI assistant (any vendor)
- Give it the repo (zip, GitHub link, or an agentic tool that can open the folder). Chat-only assistants can't run the tests: paste them the output of `npm run smoke` and `npm run build` after every change.
- Work in small steps from the checklist in `docs/HANDOFF.md`. Ask for tests with every change.
- Tools that run code on your machine (for example Claude Code, or any agentic coding tool) are the best fit: they can run the dev server, the tests and the browser scripts themselves.
- Paste this as the first message:

> You are continuing development of HikeCraft, an offline, singleplayer, desktop Minecraft-like voxel game (TypeScript + Vite + Three.js). Read `docs/CONTINUING.md` and `docs/HANDOFF.md` fully before changing anything. Run `npm install`, `npm run smoke` (all suites must pass) and `npm run build`. Then start the next session in the roadmap in HANDOFF.md (Session 10: projectiles + bow and arrows; the full plan is in docs/ROADMAP.md) on a new branch, working in small, tested steps. After each item: run the tests, add tests for new rules, keep `npm run build` green, and commit with a clear message. Respect the "Rules that must not be broken" in CONTINUING.md. Use only original, procedurally generated art and sounds (no copied assets). When the session is done, update HANDOFF.md and merge to `main`.

## 6. Security note
Never share a GitHub token in a chat or commit it. Create a fine-grained token limited to this one repository, with a short expiry, and delete it when finished.
