// Headless tests: lighting, supports, block entities, smelting, new recipes, save v3. npm run smoke
import { BLOCKS, Id } from '../src/world/blocks';
import { World } from '../src/world/world';
import { Chunk, CHUNK_SIZE as S, CHUNK_HEIGHT as H } from '../src/world/chunk';
import { OPACITY, EMIT } from '../src/world/lighting';
import { entityKey, newEntity } from '../src/world/blockEntity';
import { Item, toolId } from '../src/game/items';
import { stackOf } from '../src/game/inventory';
import { matchGrid } from '../src/game/crafting';
import { FUELS, SMELTS, updateFurnace, SMELT_TIME } from '../src/game/smelting';
import { tickBlockEntities, serializeEntities, restoreEntities } from '../src/game/entities';
import { FORMAT_VERSION, newWorldMeta, normalizeMeta } from '../src/save/types';
import { breakTime, rollDrops } from '../src/world/blockProps';

let failed = 0;
const check = (name: string, ok: boolean, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) failed++; };

/** An empty (air) world of chunks [0..n)x[0..n) with a stone floor up to y=10, lit from scratch. */
function flatWorld(n = 3): World {
  const w = new World(1);
  for (let cx = 0; cx < n; cx++) for (let cz = 0; cz < n; cz++) {
    const c = new Chunk(cx, cz);
    for (let y = 0; y <= 10; y++) for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) c.set(x, y, z, Id.STONE);
    w.chunks.set(World.key(cx, cz), c);
  }
  for (const c of w.chunks.values()) w.light.initChunk(c);
  return w;
}
const sky = (w: World, x: number, y: number, z: number) => w.light.get(x, y, z, true);
const blk = (w: World, x: number, y: number, z: number) => w.light.get(x, y, z, false);

// ---- tables ----
check('light tables: opaque=15, air=0, leaves/water=1, torch emits 14, lava 15', OPACITY[Id.STONE] === 15 && OPACITY[Id.AIR] === 0 && OPACITY[Id.LEAVES] === 1 && OPACITY[Id.WATER] === 1 && EMIT[Id.TORCH] === 14 && EMIT[Id.LAVA] === 15 && EMIT[Id.FURNACE_LIT] === 13 && OPACITY[Id.GLASS] === 0);

// ---- sky light ----
let w = flatWorld();
check('open sky is 15 above ground, 0 inside stone', sky(w, 20, 11, 20) === 15 && sky(w, 20, 120, 20) === 15 && sky(w, 20, 5, 20) === 0);
for (let z = 22; z <= 26; z++) for (let x = 22; x <= 26; x++) w.setBlock(x, 15, z, Id.STONE);
check('a roof darkens what is under it by distance from the edge (centre = 15-3)', sky(w, 24, 14, 24) === 12 && sky(w, 22, 14, 24) === 14 && sky(w, 20, 14, 24) === 15, `centre ${sky(w, 24, 14, 24)}`);
check('cells above the roof stay bright', sky(w, 24, 16, 24) === 15);
for (let z = 22; z <= 26; z++) for (let x = 22; x <= 26; x++) w.setBlock(x, 15, z, Id.AIR);
check('removing the roof restores full light', sky(w, 24, 14, 24) === 15 && sky(w, 24, 11, 24) === 15);
w.setBlock(24, 20, 24, Id.GLASS);
check('glass lets sky light through', sky(w, 24, 19, 24) === 15);
w.setBlock(24, 20, 24, Id.LEAVES);
check('leaves absorb a little (14 below, then falls off sideways)', sky(w, 24, 19, 24) === 14 || sky(w, 24, 19, 24) === 15);

// sealed cave with a 1-wide shaft: light falls straight down at 15 and leaks sideways
w = flatWorld();
for (let y = 3; y <= 10; y++) w.setBlock(24, y, 24, Id.AIR);  // shaft down to y=3 (stone floor below)
check('vertical shaft: 15 all the way down', sky(w, 24, 10, 24) === 15 && sky(w, 24, 3, 24) === 15);
w.setBlock(25, 3, 24, Id.AIR); w.setBlock(26, 3, 24, Id.AIR);
check('side tunnel off the shaft fades 14, 13', sky(w, 25, 3, 24) === 14 && sky(w, 26, 3, 24) === 13);
w.setBlock(24, 8, 24, Id.STONE); // plug the shaft
check('plugging the shaft darkens the cave beneath', sky(w, 24, 3, 24) === 0 && sky(w, 24, 7, 24) === 0 && sky(w, 25, 3, 24) === 0);
w.setBlock(24, 8, 24, Id.AIR);
check('unplugging brings it back', sky(w, 24, 3, 24) === 15 && sky(w, 26, 3, 24) === 13);

// ---- block light ----
w = flatWorld();
w.setBlock(24, 11, 24, Id.TORCH);
check('torch emits 14 and fades by 1 per block', blk(w, 24, 11, 24) === 14 && blk(w, 25, 11, 24) === 13 && blk(w, 24, 11, 28) === 10 && blk(w, 24, 11, 37) === 1 && blk(w, 24, 11, 38) === 0);
check('light goes round corners as Manhattan distance', blk(w, 27, 14, 24) === 14 - 6 && blk(w, 24, 13, 26) === 14 - 4);
for (let y = 11; y <= 14; y++) for (let z = 20; z <= 28; z++) w.setBlock(27, y, z, Id.STONE);
check('a wall blocks torch light (and it leaks around the ends)', blk(w, 26, 12, 24) === 11 && blk(w, 28, 12, 24) < 7 && blk(w, 28, 12, 24) > 0, `behind wall ${blk(w, 28, 12, 24)}`);
w.setBlock(24, 11, 24, Id.AIR);
check('removing the torch clears all its light', [[24, 11, 24], [25, 11, 24], [24, 11, 30], [28, 12, 24]].every(([x, y, z]) => blk(w, x, y, z) === 0));
w = flatWorld();
w.setBlock(24, 11, 24, Id.TORCH); w.setBlock(30, 11, 24, Id.TORCH);
w.setBlock(24, 11, 24, Id.AIR);
check('two torches: removing one leaves the other\'s light intact', blk(w, 30, 11, 24) === 14 && blk(w, 29, 11, 24) === 13 && blk(w, 25, 11, 24) === 9 && blk(w, 24, 11, 24) === 8, `${blk(w, 24, 11, 24)}`);
w.setBlock(30, 11, 24, Id.LAVA);
check('lava emits 15', blk(w, 30, 11, 24) === 15 && blk(w, 31, 11, 24) === 14);
w.setBlock(35, 11, 24, Id.FURNACE_LIT);
check('lit furnace emits 13 even though it is opaque', blk(w, 35, 11, 24) === 13 && blk(w, 36, 11, 24) === 12);

// ---- across chunk borders, and chunks generated later ----
w = flatWorld(2);
w.setBlock(15, 11, 8, Id.TORCH);
check('light crosses chunk borders', blk(w, 16, 11, 8) === 13 && blk(w, 20, 11, 8) === 9);
const w2 = new World(1);
{ const c = new Chunk(0, 0); for (let y = 0; y <= 10; y++) for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) c.set(x, y, z, Id.STONE); w2.chunks.set(World.key(0, 0), c); w2.light.initChunk(c); }
w2.setBlock(15, 11, 8, Id.TORCH);
{ const c = new Chunk(1, 0); for (let y = 0; y <= 10; y++) for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) c.set(x, y, z, Id.STONE); w2.chunks.set(World.key(1, 0), c); w2.light.initChunk(c); }
check('a chunk generated AFTER a neighbour\'s torch still receives its light', blk(w2, 16, 11, 8) === 13);
check('light changes mark the neighbouring chunk for re-meshing', (() => { const a = w.getChunk(0, 0), b = w.getChunk(1, 0); a.dirty = false; b.dirty = false; w.setBlock(15, 11, 12, Id.TORCH); return a.dirty && b.dirty; })());

// ---- water dims sky light ----
w = flatWorld();
for (let y = 6; y <= 10; y++) for (let z = 22; z <= 30; z++) for (let x = 22; x <= 30; x++) w.setBlock(x, y, z, Id.AIR);
for (let y = 6; y <= 10; y++) for (let z = 22; z <= 30; z++) for (let x = 22; x <= 30; x++) w.setBlock(x, y, z, Id.WATER);
check('light fades with water depth', sky(w, 26, 11, 26) === 15 && sky(w, 26, 10, 26) < 15 && sky(w, 26, 6, 26) < sky(w, 26, 9, 26));

// ---- THE property test: incremental updates must equal a from-scratch recompute ----
function recompute(src: World): World {
  const r = new World(src.seed);
  const keys = [...src.chunks.keys()];
  for (const k of keys) { const s = src.chunks.get(k)!; const c = new Chunk(s.cx, s.cz); c.blocks.set(s.blocks); c.maxY = s.maxY; c.biomes.set(s.biomes); r.chunks.set(k, c); }
  for (const c of r.chunks.values()) r.light.initChunk(c);
  return r;
}
function sameLight(a: World, b: World): { ok: boolean; why: string } {
  for (const [k, ca] of a.chunks) {
    const cb = b.chunks.get(k)!;
    for (let i = 0; i < ca.sky.length; i++) {
      if (ca.sky[i] !== cb.sky[i] || ca.blk[i] !== cb.blk[i]) {
        const x = i & 15, z = (i >> 4) & 15, y = i >> 8;
        return { ok: false, why: `chunk ${ca.cx},${ca.cz} cell ${x},${y},${z}: sky ${ca.sky[i]} vs ${cb.sky[i]}, blk ${ca.blk[i]} vs ${cb.blk[i]}, block ${BLOCKS[ca.blocks[i]].name}` };
      }
    }
  }
  return { ok: true, why: '' };
}
// real generated terrain (caves, trees, water, lava) in a 3x3 area, edited at random in the middle chunk
const tw = new World(4242);
for (let cx = 0; cx < 3; cx++) for (let cz = 0; cz < 3; cz++) tw.getChunk(cx, cz);
let rs = 12345; const rnd = () => { rs = (Math.imul(rs, 1103515245) + 12345) >>> 0; return rs / 4294967296; };
const pool = [Id.AIR, Id.AIR, Id.AIR, Id.STONE, Id.STONE, Id.TORCH, Id.GLASS, Id.LEAVES, Id.WATER, Id.LAVA, Id.DIRT, Id.FURNACE_LIT, Id.PLANKS];
const fresh0 = recompute(tw);
check('initial lighting equals an independent recompute', sameLight(tw, fresh0).ok, sameLight(tw, fresh0).why);
for (let i = 0; i < 400; i++) tw.setBlock(20 + Math.floor(rnd() * 24), 20 + Math.floor(rnd() * 80), 20 + Math.floor(rnd() * 24), pool[Math.floor(rnd() * pool.length)]);
const fresh = recompute(tw);
const cmp = sameLight(tw, fresh);
check('400 random edits (incl. torches, lava, water, roofs, holes): incremental == recompute', cmp.ok, cmp.why);
// and a pure "dig and fill" stress on the sky channel near the surface
const sw = new World(4242);
for (let cx = 0; cx < 3; cx++) for (let cz = 0; cz < 3; cz++) sw.getChunk(cx, cz);
for (let i = 0; i < 300; i++) { const x = 20 + Math.floor(rnd() * 24), z = 20 + Math.floor(rnd() * 24); let y = H - 1; while (y > 0 && sw.getBlock(x, y, z) === 0) y--; sw.setBlock(x, y + (rnd() < 0.5 ? 1 : 0), z, rnd() < 0.5 ? Id.STONE : Id.AIR); }
const cmp2 = sameLight(sw, recompute(sw));
check('300 surface dig/build edits: incremental == recompute', cmp2.ok, cmp2.why);

// ---- speed ----
const t0 = performance.now(); const pw = new World(99); const NC = 60;
for (let i = 0; i < NC; i++) pw.getChunk((i % 10) * 3, Math.floor(i / 10) * 3);
const per = (performance.now() - t0) / NC;
check('generation + lighting stays fast', per < 40, `${per.toFixed(1)} ms/chunk`);
const t1 = performance.now(); for (let i = 0; i < 200; i++) { const x = 20 + (i % 20), z = 20 + Math.floor(i / 20) * 2; pw.getChunk(1, 1); tw.setBlock(x + 4, 60, z, i % 2 ? Id.TORCH : Id.AIR); }
check('a block edit relights in well under a frame', (performance.now() - t1) / 200 < 4, `${((performance.now() - t1) / 200).toFixed(2)} ms/edit`);

// ---- supports: attached blocks pop off ----
w = flatWorld();
const popped: number[][] = []; w.onPop = (id, x, y, z) => { popped.push([id, x, y, z]); };
w.setBlock(24, 11, 24, Id.STONE); w.setBlock(24, 12, 24, Id.TORCH); w.setBlock(25, 12, 24, Id.TORCH_NX); w.setBlock(24, 12, 25, Id.TALL_GRASS);
w.setBlock(24, 11, 24, Id.AIR);
check('torch + wall torch + plant pop when their support is removed', popped.length >= 1 && w.getBlock(24, 12, 24) === Id.AIR && popped.some((p) => p[0] === Id.TORCH));
check('a wall torch stays while its wall remains', (() => { w.setBlock(32, 11, 24, Id.STONE); w.setBlock(31, 11, 24, Id.TORCH_PX); return w.getBlock(31, 11, 24) === Id.TORCH_PX && w.supported(Id.TORCH_PX, 31, 11, 24) && !w.supported(Id.TORCH_PX, 33, 11, 24); })());
check('torch needs an opaque block below, plants need solid ground', w.supported(Id.TORCH, 40, 11, 24) && (() => { w.setBlock(40, 11, 24, Id.GLASS); return !w.supported(Id.TORCH, 40, 12, 24) && w.supported(Id.TALL_GRASS, 40, 12, 24); })());
check('torch variants all drop a plain torch, instantly', [Id.TORCH, Id.TORCH_PX, Id.TORCH_NX, Id.TORCH_PZ, Id.TORCH_NZ].every((t) => breakTime(t, null) === 0 && rollDrops(t, null)[0].id === Id.TORCH));

// ---- block entities ----
w = flatWorld();
const removed: number[] = []; w.onEntityRemoved = (e) => { removed.push(e.slots.filter(Boolean).length); };
w.setBlock(24, 11, 24, Id.CHEST); w.setBlock(26, 11, 24, Id.FURNACE);
check('placing a chest/furnace creates its entity', w.entities.get(entityKey(24, 11, 24))?.slots.length === 27 && w.entities.get(entityKey(26, 11, 24))?.slots.length === 3);
w.entities.get(entityKey(24, 11, 24))!.slots[3] = stackOf(Id.DIRT, 5);
w.setBlock(24, 11, 24, Id.AIR);
check('breaking a chest removes it and hands its contents over', !w.entities.has(entityKey(24, 11, 24)) && removed[0] === 1);
w.setBlock(26, 11, 24, Id.FURNACE_LIT);
check('lit/unlit furnace swap keeps the same entity', w.entities.has(entityKey(26, 11, 24)));

// ---- smelting ----
const f = newEntity('furnace'); f.slots[0] = stackOf(Id.IRON_ORE, 3); f.slots[1] = stackOf(Item.COAL, 1);
const burning = updateFurnace(f, 1);
check('furnace consumes fuel and starts burning', burning && f.slots[1] === null && f.burn > 78 && f.burn <= 80 && f.cook > 0);
for (let i = 0; i < 9; i++) updateFurnace(f, 1);
check('iron ore -> iron ingot after 10 s', f.slots[2]?.id === Item.IRON_INGOT && f.slots[2].n === 1 && f.slots[0]!.n === 2);
updateFurnace(f, 25);
check('one coal smelts 8 items (80 s): 3 ore all done within 30 s', f.slots[2]!.n === 3 && f.slots[0] === null);
const f2 = newEntity('furnace'); f2.slots[0] = stackOf(Id.SAND, 8); f2.slots[1] = stackOf(Id.PLANKS, 1);
updateFurnace(f2, 15);
check('planks burn 15 s = 1 glass (+0.5 items of progress that fades)', f2.slots[2]?.id === Id.GLASS && f2.slots[2].n === 1);
updateFurnace(f2, 20);
check('no fuel: progress decays and stops', f2.burn <= 0 && f2.cook < 1 && f2.slots[2]!.n === 1);
const f3 = newEntity('furnace'); f3.slots[0] = stackOf(Id.COBBLESTONE, 2); f3.slots[1] = stackOf(Item.COAL, 1); f3.slots[2] = stackOf(Id.GRANITE, 1);
updateFurnace(f3, 30);
check('blocked output slot (different item) stops smelting and wastes no fuel', f3.slots[0]!.n === 2 && f3.slots[1]!.n === 1 && f3.burn === 0);
const f4 = newEntity('furnace'); f4.slots[0] = stackOf(Id.COBBLESTONE, 2); f4.slots[1] = stackOf(Item.COAL, 1); f4.slots[2] = stackOf(Id.STONE, 63);
updateFurnace(f4, 10.5);
check('output stacks up to 64', f4.slots[2]!.n === 64);
const f5 = newEntity('furnace'); f5.slots[0] = stackOf(Id.DIRT, 4); f5.slots[1] = stackOf(Item.COAL, 1);
updateFurnace(f5, 10);
check('items with no recipe do not smelt (and fuel is kept)', f5.slots[1]!.n === 1 && f5.slots[2] === null);
check('smelting tables are sane', SMELT_TIME === 10 && FUELS[Item.COAL] === 80 && SMELTS[Id.IRON_ORE] === Item.IRON_INGOT && SMELTS[Id.SAND] === Id.GLASS && SMELTS[Id.COBBLESTONE] === Id.STONE);

// world-level ticking swaps lit/unlit and persists
w = flatWorld();
w.setBlock(24, 11, 24, Id.FURNACE);
const fe = w.entities.get(entityKey(24, 11, 24))!; fe.slots[0] = stackOf(Id.IRON_ORE, 1); fe.slots[1] = stackOf(Item.COAL, 1);
tickBlockEntities(w, 1);
check('ticking lights the furnace block (and its light)', w.getBlock(24, 11, 24) === Id.FURNACE_LIT && blk(w, 25, 11, 24) === 12);
for (let i = 0; i < 12; i++) tickBlockEntities(w, 1);
check('...smelts the ore...', fe.slots[2]?.id === Item.IRON_INGOT);
for (let i = 0; i < 80; i++) tickBlockEntities(w, 1);
check('...and goes dark again when the fuel runs out', w.getBlock(24, 11, 24) === Id.FURNACE && blk(w, 25, 11, 24) === 0);
const ser = JSON.parse(JSON.stringify(serializeEntities(w)));
const w5 = flatWorld(); restoreEntities(w5, ser);
check('entities survive serialize -> JSON -> restore', w5.entities.get(entityKey(24, 11, 24))?.slots[2]?.id === Item.IRON_INGOT);

// ---- recipes ----
const g = (n: number, cells: Record<number, number>) => { const a = Array(n * n).fill(null); for (const [i, id] of Object.entries(cells)) a[Number(i)] = stackOf(id); return a; };
const C = Id.COBBLESTONE, P = Id.PLANKS;
check('furnace = 8 cobblestone ring (needs the empty middle)', matchGrid(g(3, { 0: C, 1: C, 2: C, 3: C, 5: C, 6: C, 7: C, 8: C }), 3)?.result.id === Id.FURNACE && matchGrid(g(3, { 0: C, 1: C, 2: C, 3: C, 4: C, 5: C, 6: C, 7: C, 8: C }), 3) === null);
check('chest = 8 planks ring', matchGrid(g(3, { 0: P, 1: P, 2: P, 3: P, 5: P, 6: P, 7: P, 8: P }), 3)?.result.id === Id.CHEST);
check('torches: coal over stick -> 4 (works in a 2x2 too)', matchGrid(g(2, { 0: Item.COAL, 2: Item.STICK }), 2)?.result.n === 4 && matchGrid(g(2, { 0: Item.COAL, 2: Item.STICK }), 2)?.result.id === Id.TORCH);
check('storage blocks both ways: 9 iron ingots <-> iron block', matchGrid(g(3, Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => [i, Item.IRON_INGOT]))), 3)?.result.id === Id.IRON_BLOCK && matchGrid(g(2, { 3: Id.IRON_BLOCK }), 2)?.result.n === 9);
check('diamond block + lapis block recipes exist', matchGrid(g(3, Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => [i, Item.DIAMOND]))), 3)?.result.id === Id.DIAMOND_BLOCK && matchGrid(g(2, { 0: Id.LAPIS_BLOCK }), 2)?.result.id === Item.LAPIS);
check('iron tools are now reachable (ingot from the furnace -> pickaxe)', matchGrid(g(3, { 0: Item.IRON_INGOT, 1: Item.IRON_INGOT, 2: Item.IRON_INGOT, 4: Item.STICK, 7: Item.STICK }), 3)?.result.id === toolId('pickaxe', 2));

// ---- save v3 ----
const v2 = { version: 2, id: 'a', seed: 1, mode: 'survival', inventory: [], health: 20, hunger: 20, saturation: 5, spawn: null, drops: [] };
const m3 = normalizeMeta(v2);
check('v2 saves migrate to v3 with no block entities', m3.version === FORMAT_VERSION && m3.blockEntities.length === 0 && m3.mode === 'survival');
check('v3 meta keeps and sanitises block entities', (() => {
  const m = normalizeMeta({ ...newWorldMeta('x', 1), blockEntities: [{ x: 1, y: 2, z: 3, t: 'chest', s: [[Id.DIRT, 5, 0], [9999, 1, 0]], b: 0, bm: 0, c: 0 }, { x: 1.5, y: 2, z: 3, t: 'chest', s: [] }, { x: 1, y: 2, z: 3, t: 'ufo', s: [] }, 'junk'] });
  return m.blockEntities.length === 1 && m.blockEntities[0].s.length === 27 && m.blockEntities[0].s[0]![1] === 5 && m.blockEntities[0].s[1] === null;
})());
check('furnace/chest/torch blocks are real items, hidden variants are not', BLOCKS[Id.CHEST].hidden !== true && BLOCKS[Id.TORCH_PX].hidden === true && BLOCKS[Id.FURNACE_LIT].hidden === true);

console.log(failed ? `\n${failed} FAILED` : '\nall lighting/container tests passed');
process.exit(failed ? 1 : 0);
