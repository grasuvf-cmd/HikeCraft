// Headless tests: block shapes, collision + step-up, box picking, metadata, supports, random ticks, farming, recipes. npm run smoke
import 'fake-indexeddb/auto';
import { BLOCKS, Id } from '../src/world/blocks';
import { World } from '../src/world/world';
import { Chunk, CHUNK_SIZE as S } from '../src/world/chunk';
import { blockBoxes, boundsOf } from '../src/world/shapes';
import { stepBody, type Body } from '../src/game/physics';
import { raycast } from '../src/game/raycast';
import { Item, toolId, getItem, allItemIds } from '../src/game/items';
import { stackOf } from '../src/game/inventory';
import { matchGrid } from '../src/game/crafting';
import { rollDrops } from '../src/world/blockProps';
import { TickState, growOak, nearLog, runRandomTicks, tickCell } from '../src/world/ticks';
import { SaveStore } from '../src/save/storage';
import { exportWorld, importWorld } from '../src/save/serialize';
import { FORMAT_VERSION, newWorldMeta, normalizeMeta } from '../src/save/types';
import { rleDecode } from '../src/save/codec';
import { createMesher } from '../src/render/mesher';

let failed = 0;
const check = (name: string, ok: boolean, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) failed++; };

function flatWorld(n = 2): World {
  const w = new World(1);
  for (let cx = 0; cx < n; cx++) for (let cz = 0; cz < n; cz++) {
    const c = new Chunk(cx, cz);
    for (let y = 0; y <= 10; y++) for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) c.set(x, y, z, Id.STONE);
    w.chunks.set(World.key(cx, cz), c);
  }
  for (const c of w.chunks.values()) w.light.initChunk(c);
  return w;
}
const body = (x: number, y: number, z: number): Body => ({ x, y, z, vx: 0, vy: 0, vz: 0, onGround: false });
/** 60 Hz simulation: gravity, constant horizontal speed, optional jumping. */
function walk(w: World, b: Body, vx: number, vz: number, seconds: number, jump = false): void {
  for (let i = 0; i < seconds * 60; i++) {
    b.vy = Math.max(b.vy - 32 / 60, -60); b.vx = vx; b.vz = vz;
    if (jump && b.onGround) b.vy = 9;
    stepBody(w, b, 1 / 60);
  }
}

// ---- registry & shapes ----
check('block ids still match their array index (57-72 added)', BLOCKS.every((b, i) => b.id === i) && BLOCKS.length === 73);
const w0 = flatWorld();
check('slab: bottom and top halves', blockBoxes(w0, Id.STONE_SLAB, 0, 0, 0, 0)![0][4] === 0.5 && blockBoxes(w0, Id.STONE_SLAB, 1, 0, 0, 0)![0][1] === 0.5);
check('stairs: 2 boxes, tall back in the right direction, upside-down flips', (() => {
  const a = blockBoxes(w0, Id.STONE_STAIRS, 0, 0, 0, 0)!, b = blockBoxes(w0, Id.STONE_STAIRS, 1, 0, 0, 0)!, c = blockBoxes(w0, Id.STONE_STAIRS, 4, 0, 0, 0)!;
  return a.length === 2 && a[1][0] === 0.5 && a[1][3] === 1 && b[1][0] === 0 && b[1][3] === 0.5 && c[0][1] === 0.5 && c[1][4] === 0.5;
})());
check('door: closed panel on its side, open panel swings to the hinge side', blockBoxes(w0, Id.DOOR_LOWER, 0, 0, 0, 0)![0][0] > 0.8 && blockBoxes(w0, Id.DOOR_LOWER, 4, 0, 0, 0)![0][2] === 0 && blockBoxes(w0, Id.DOOR_LOWER, 4, 0, 0, 0)![0][5] < 0.2);
w0.setBlock(24, 11, 24, Id.FENCE);
check('fence: lone post, then connects to a fence and to a solid block', (() => {
  const lone = blockBoxes(w0, Id.FENCE, 0, 24, 11, 24)!.length; w0.setBlock(25, 11, 24, Id.FENCE); w0.setBlock(24, 11, 25, Id.STONE);
  const both = blockBoxes(w0, Id.FENCE, 0, 24, 11, 24)!.length; return lone === 1 && both === 1 + 2 + 2;
})());
check('fence collision is 1.5 high, render shape 1.0', blockBoxes(w0, Id.FENCE, 0, 24, 11, 24, true)![0][4] === 1.5 && blockBoxes(w0, Id.FENCE, 0, 24, 11, 24)![0][4] === 1);
check('boundsOf works for the outline', (() => { const bb = boundsOf(blockBoxes(w0, Id.STONE_STAIRS, 0, 0, 0, 0)!); return bb[4] === 1 && bb[3] === 1; })());
check('cubes have no boxes', blockBoxes(w0, Id.STONE, 0, 0, 0, 0) === null);

// ---- collision ----
let w = flatWorld();
w.setBlock(24, 11, 24, Id.STONE_SLAB);
let b = body(24.5, 14, 24.5); walk(w, b, 0, 0, 1);
check('standing on a bottom slab: y = 11.5', Math.abs(b.y - 11.5) < 0.02 && b.onGround, `y ${b.y.toFixed(3)}`);
w.setBlock(26, 11, 24, Id.STONE_SLAB, 1);
b = body(26.5, 14, 24.5); walk(w, b, 0, 0, 1);
check('a top slab leaves the lower half empty: you land on the floor below it? (no: lands on top, y=12)', Math.abs(b.y - 12) < 0.02, `y ${b.y.toFixed(3)}`);
w.setBlock(25, 11, 24, Id.STONE); w.setBlock(25, 12, 24, Id.STONE); w.setBlock(25, 13, 24, Id.STONE);
b = body(21.5, 11, 24.5); walk(w, b, 4.3, 0, 1.5);
check('walking into a half-block step: auto-steps up onto it, no jump needed', b.x > 24.2 && b.x < 24.71 && Math.abs(b.y - 11.5) < 0.05, `x ${b.x.toFixed(2)} y ${b.y.toFixed(3)}`);
w = flatWorld();
w.setBlock(24, 11, 24, Id.STONE_STAIRS, 0); // tall back toward +x
w.setBlock(25, 11, 24, Id.STONE); w.setBlock(25, 12, 24, Id.STONE); w.setBlock(25, 13, 24, Id.STONE);
b = body(21.5, 11, 24.5); walk(w, b, 4.3, 0, 1.5);
check('stairs: walking up them just works (two 0.5 steps, no jump) and you end on top (y = 12)', b.x > 24.5 && b.x < 24.71 && Math.abs(b.y - 12) < 0.05, `x ${b.x.toFixed(2)} y ${b.y.toFixed(3)}`);
w.setBlock(24, 11, 24, Id.STONE_STAIRS, 1); // tall back toward -x: walking in from -x means walking INTO the tall side
b = body(21.5, 11, 24.5); walk(w, b, 4.3, 0, 1.5);
check('stairs approached from the tall side are a wall (a full block high)', b.x < 24 && Math.abs(b.y - 11) < 0.02, `x ${b.x.toFixed(2)}`);
w = flatWorld();
w.setBlock(24, 11, 24, Id.STONE);
b = body(21.5, 11, 24.5); walk(w, b, 4.3, 0, 1.2);
check('a full block is NOT auto-stepped', b.x < 23.75 && Math.abs(b.y - 11) < 0.02, `x ${b.x.toFixed(2)}`);
w = flatWorld();
w.setBlock(24, 11, 24, Id.FENCE);
b = body(21.5, 11, 24.5); walk(w, b, 4.3, 0, 2, true);
check('a fence cannot be jumped over (collision is 1.5 high)', b.x < 24.4, `x ${b.x.toFixed(2)}`);
w = flatWorld();
w.setBlock(24, 11, 24, Id.DOOR_LOWER, 0); w.setBlock(24, 12, 24, Id.DOOR_UPPER, 0);
b = body(21.5, 11, 24.5); walk(w, b, 4.3, 0, 2, true);
check('a closed door blocks', b.x < 24.85, `x ${b.x.toFixed(2)}`);
w.setMeta(24, 11, 24, 4); w.setMeta(24, 12, 24, 4);
b = body(21.5, 11, 24.6); walk(w, b, 4.3, 0, 2);
check('an open door lets you through', b.x > 26, `x ${b.x.toFixed(2)}`);
w = flatWorld(); w.setBlock(24, 11, 24, Id.LADDER, 0);
b = body(21.5, 11, 24.5); walk(w, b, 4.3, 0, 1.5);
check('ladders have no collision (you walk through the cell)', b.x > 25);

// ---- picking ----
w = flatWorld();
w.setBlock(24, 11, 24, Id.STONE_SLAB); w.setBlock(26, 11, 24, Id.STONE); w.setBlock(26, 12, 24, Id.STONE);
let h = raycast(w, 22.5, 11.8, 24.5, 1, 0, 0, 8)!;
check('a ray over the empty half of a slab passes through to the block behind', h.x === 26 && h.nx === -1, `${h.x},${h.y} n ${h.nx}`);
h = raycast(w, 24.5, 14, 24.5, 0, -1, 0, 8)!;
check('a ray from above hits the slab top at y = 11.5 with normal +y', h.x === 24 && h.y === 11 && h.ny === 1 && Math.abs(h.py - 11.5) < 1e-6, `py ${h.py}`);
h = raycast(w, 22.5, 11.3, 24.5, 1, 0, 0, 8)!;
check('a ray at slab height hits the slab side', h.x === 24 && h.nx === -1);
w.setBlock(28, 11, 24, Id.STONE_STAIRS, 0);
h = raycast(w, 27.2, 11.8, 24.5, 1, 0, 0, 8)!;
check('stairs: the high ray only meets the tall back part (x = 28.5)', h.x === 28 && Math.abs(h.px - 28.5) < 1e-6 && h.nx === -1, `px ${h.px}`);
check('cube hits still carry the exact hit point', (() => { const r = raycast(w, 26.5, 20, 24.5, 0, -1, 0, 20)!; return r.y === 12 && Math.abs(r.py - 13) < 1e-9; })());

// ---- supports ----
w = flatWorld();
const pops: number[][] = []; w.onPop = (id, x, y, z, meta) => { pops.push([id, x, y, z, meta]); };
w.setBlock(25, 11, 24, Id.STONE); w.setBlock(24, 11, 24, Id.LADDER, 0);
check('ladder stays while its wall (given by metadata) exists', w.getBlock(24, 11, 24) === Id.LADDER && w.supported(Id.LADDER, 24, 11, 24, 0) && !w.supported(Id.LADDER, 24, 11, 24, 1));
w.setBlock(25, 11, 24, Id.AIR);
check('ladder pops when its wall is removed (and reports its metadata)', w.getBlock(24, 11, 24) === 0 && pops.some((p) => p[0] === Id.LADDER && p[4] === 0));
w.setBlock(30, 11, 24, Id.DOOR_LOWER, 1); w.setBlock(30, 12, 24, Id.DOOR_UPPER, 1);
check('door halves stand on solid ground / on each other', w.getBlock(30, 12, 24) === Id.DOOR_UPPER);
w.setBlock(30, 11, 24, Id.AIR);
check('removing the lower half pops the upper half', w.getBlock(30, 12, 24) === 0);
w.setBlock(32, 11, 24, Id.FARMLAND); w.setBlock(32, 12, 24, Id.WHEAT, 3);
check('wheat stands on farmland (with its growth stage)', w.getBlock(32, 12, 24) === Id.WHEAT && w.getMeta(32, 12, 24) === 3);
w.setBlock(32, 11, 24, Id.DIRT);
check('wheat pops when the farmland is turned back to dirt', w.getBlock(32, 12, 24) === 0 && pops.some((p) => p[0] === Id.WHEAT && p[4] === 3));
check('wheat is not allowed on plain ground (placement checks supported())', !w.supported(Id.WHEAT, 34, 11, 24, 0) && (() => { w.setBlock(34, 10, 24, Id.FARMLAND_WET); return w.supported(Id.WHEAT, 34, 11, 24, 0); })());

// ---- metadata persistence ----
w = flatWorld();
w.setBlock(24, 11, 24, Id.STONE_STAIRS, 6); w.setBlock(25, 11, 24, Id.STONE);
check('meta read/write', w.getMeta(24, 11, 24) === 6 && w.getMeta(25, 11, 24) === 0);
let recs = w.flush();
check('saved chunk carries metadata', recs.length >= 1 && recs.some((r) => r.meta && rleDecode(r.meta, S * S * 128)![(24 & 15) + (24 & 15) * S + 11 * S * S] === 6));
const w2 = new World(1, recs);
check('metadata survives a reload from the saved records', w2.getMeta(24, 11, 24) === 6 && w2.getBlock(24, 11, 24) === Id.STONE_STAIRS);
check('chunks with no metadata store none', (() => { const w3 = flatWorld(); w3.setBlock(24, 11, 24, Id.STONE); return w3.flush().every((r) => !r.meta); })());
check('setMeta marks the chunk modified so it is saved', (() => { const w3 = flatWorld(); w3.setBlock(24, 11, 24, Id.DOOR_LOWER, 0); w3.flush(); w3.setMeta(24, 11, 24, 4); return w3.flush().length === 1; })());
const store = await SaveStore.open(); const meta = newWorldMeta('M', 5);
await store.saveAll(meta, recs);
const back = await store.loadChunks(meta.id);
check('IndexedDB roundtrip keeps metadata', back.some((r) => r.meta && r.meta.length === recs.find((x) => x.meta)!.meta!.length));
check('export -> import keeps metadata', importWorld(exportWorld(meta, recs)).chunks.some((r) => !!r.meta));
check('v3 saves load as v4; future versions are refused', normalizeMeta({ ...newWorldMeta('x', 1), version: 3 }).version === FORMAT_VERSION && (() => { try { normalizeMeta({ ...newWorldMeta('x', 1), version: FORMAT_VERSION + 1 }); return false; } catch { return true; } })());

// ---- random ticks ----
let rs = 99; const rnd = () => { rs = (Math.imul(rs, 1103515245) + 12345) >>> 0; return rs / 4294967296; };
w = flatWorld();
w.setBlock(24, 11, 24, Id.GRASS); w.setBlock(24, 12, 24, Id.STONE);
tickCell(w, 24, 11, 24, Id.GRASS, 0, rnd);
check('grass under a solid block dies', w.getBlock(24, 11, 24) === Id.DIRT);
w.setBlock(30, 11, 30, Id.GRASS); w.setBlock(31, 11, 30, Id.DIRT);
for (let i = 0; i < 600 && w.getBlock(31, 11, 30) !== Id.GRASS; i++) tickCell(w, 30, 11, 30, Id.GRASS, 0, rnd);
check('grass spreads to nearby dirt that is open to the sky', w.getBlock(31, 11, 30) === Id.GRASS);
w.setBlock(28, 11, 30, Id.DIRT); w.setBlock(28, 12, 30, Id.STONE); w.setBlock(29, 11, 30, Id.GRASS);
for (let i = 0; i < 400; i++) tickCell(w, 29, 11, 30, Id.GRASS, 0, rnd);
check('...but not under cover', w.getBlock(28, 11, 30) === Id.DIRT);

w = flatWorld(); const dec: number[] = []; w.onPop = (id) => { dec.push(id); };
for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) w.setBlock(24 + dx, 15, 24 + dz, Id.LEAVES, 0);
tickCell(w, 24, 15, 24, Id.LEAVES, 0, rnd);
check('leaves with no log nearby decay (and report drops)', w.getBlock(24, 15, 24) === 0 && dec[0] === Id.LEAVES);
w.setBlock(24, 15, 24, Id.LEAVES, 1); tickCell(w, 24, 15, 24, Id.LEAVES, 1, rnd);
check('leaves placed by a player (metadata 1) never decay', w.getBlock(24, 15, 24) === Id.LEAVES);
w.setBlock(30, 11, 30, Id.LOG); w.setBlock(30, 12, 30, Id.LEAVES, 0); w.setBlock(31, 12, 30, Id.LEAVES, 0); w.setBlock(32, 12, 30, Id.LEAVES, 0);
check('leaves connected to a log within 4 steps stay; farther ones go', nearLog(w, 32, 12, 30) && tickCell(w, 32, 12, 30, Id.LEAVES, 0, rnd) === undefined && w.getBlock(32, 12, 30) === Id.LEAVES);
w.setBlock(30, 11, 30, Id.AIR);
tickCell(w, 31, 12, 30, Id.LEAVES, 0, rnd);
check('...and once the log is gone, they decay', w.getBlock(31, 12, 30) === 0);

w = flatWorld(); w.setBlock(24, 11, 24, Id.DIRT); w.setBlock(24, 12, 24, Id.SAPLING);
check('sapling grows into a tree when there is room', growOak(w, 24, 12, 24, () => 0) && w.getBlock(24, 12, 24) === Id.LOG && w.getBlock(24, 15, 24) === Id.LOG && w.getBlock(24, 16, 24) === Id.LEAVES);
w = flatWorld(); w.setBlock(24, 12, 24, Id.SAPLING); w.setBlock(24, 14, 24, Id.STONE);
check('...but not under a roof', !growOak(w, 24, 12, 24, () => 0) && w.getBlock(24, 12, 24) === Id.SAPLING);

w = flatWorld(); w.setBlock(24, 11, 24, Id.FARMLAND); w.setBlock(24, 12, 24, Id.WHEAT, 0);
tickCell(w, 24, 11, 24, Id.FARMLAND, 0, rnd);
check('dry farmland WITH a crop stays dry farmland', w.getBlock(24, 11, 24) === Id.FARMLAND);
w.setBlock(24, 12, 24, Id.AIR); tickCell(w, 24, 11, 24, Id.FARMLAND, 0, rnd);
check('dry farmland without a crop and without water turns back to dirt', w.getBlock(24, 11, 24) === Id.DIRT);
w.setBlock(24, 11, 24, Id.FARMLAND); w.setBlock(27, 11, 24, Id.WATER);
tickCell(w, 24, 11, 24, Id.FARMLAND, 0, rnd);
check('water within 4 blocks makes farmland wet', w.getBlock(24, 11, 24) === Id.FARMLAND_WET);
w.setBlock(27, 11, 24, Id.AIR); tickCell(w, 24, 11, 24, Id.FARMLAND_WET, 0, rnd);
check('...and it dries out when the water is gone', w.getBlock(24, 11, 24) === Id.FARMLAND);
w.setBlock(24, 11, 24, Id.FARMLAND_WET); w.setBlock(24, 12, 24, Id.WHEAT, 0);
for (let i = 0; i < 7; i++) tickCell(w, 24, 12, 24, Id.WHEAT, w.getMeta(24, 12, 24), () => 0);
check('wheat grows stage by stage and stops at 7', w.getMeta(24, 12, 24) === 7 && (() => { tickCell(w, 24, 12, 24, Id.WHEAT, 7, () => 0); return w.getMeta(24, 12, 24) === 7; })());
check('ripe wheat drops wheat (+ seeds); young wheat only gives the seed back', rollDrops(Id.WHEAT, null, () => 0.9, 7).some((d) => d.id === Item.WHEAT) && rollDrops(Id.WHEAT, null, () => 0.5, 3).length === 1 && rollDrops(Id.WHEAT, null, () => 0.5, 3)[0].id === Item.SEEDS);

// the scheduler itself: a crop in a real ticking world ripens
w = flatWorld(1); w.setBlock(8, 11, 8, Id.FARMLAND_WET); w.setBlock(8, 12, 8, Id.WHEAT, 0); w.setBlock(11, 11, 8, Id.WATER);
const ts = new TickState(); let examined = 0;
for (let i = 0; i < 4000 && w.getMeta(8, 12, 8) < 7; i++) examined += runRandomTicks(w, ts, 0.15, 0, 0, 4, rnd);
check('the random tick scheduler ripens a watered crop', w.getMeta(8, 12, 8) === 7 && examined > 1000, `${examined} cells examined`);
check('ticks respect the radius around the player', runRandomTicks(w, new TickState(), 0.15, 50, 50, 4, rnd) === 0);

// ---- items, drops, recipes ----
check('old tool ids are unchanged; hoes live at 290-294', toolId('pickaxe', 0) === 270 && toolId('sword', 4) === 289 && [0, 1, 2, 3, 4].every((m) => getItem(toolId('hoe', m))?.tool?.type === 'hoe' && toolId('hoe', m) === 290 + m));
check('door, seeds, wheat are items; hidden blocks are not', !!(getItem(Item.DOOR) && getItem(Item.SEEDS) && getItem(Item.WHEAT) && !getItem(Id.DOOR_LOWER) && !getItem(Id.WHEAT) && !getItem(Id.FARMLAND) && getItem(Id.SAPLING)) && allItemIds().includes(Id.FENCE));
const g = (n: number, cells: Record<number, number>) => { const a = Array(n * n).fill(null); for (const [i, id] of Object.entries(cells)) a[Number(i)] = stackOf(id); return a; };
const P = Id.PLANKS, St = Item.STICK;
check('recipes: 6 slabs, 4 stairs (either orientation)', matchGrid(g(3, { 0: P, 1: P, 2: P }), 3)?.result.id === Id.PLANKS_SLAB && matchGrid(g(3, { 0: P, 3: P, 4: P, 6: P, 7: P, 8: P }), 3)?.result.n === 4 && matchGrid(g(3, { 2: Id.STONE, 4: Id.STONE, 5: Id.STONE, 6: Id.STONE, 7: Id.STONE, 8: Id.STONE }), 3)?.result.id === Id.STONE_STAIRS);
check('recipes: fence x3, ladder x3, door x3', matchGrid(g(3, { 0: P, 1: St, 2: P, 3: P, 4: St, 5: P }), 3)?.result.id === Id.FENCE && matchGrid(g(3, { 0: St, 2: St, 3: St, 4: St, 5: St, 6: St, 8: St }), 3)?.result.id === Id.LADDER && matchGrid(g(3, { 0: P, 1: P, 3: P, 4: P, 6: P, 7: P }), 3)?.result.id === Item.DOOR);
check('recipes: hoe (any material), bread from 3 wheat', matchGrid(g(3, { 0: Item.IRON_INGOT, 1: Item.IRON_INGOT, 4: St, 7: St }), 3)?.result.id === toolId('hoe', 2) && matchGrid(g(3, { 0: Item.WHEAT, 1: Item.WHEAT, 2: Item.WHEAT }), 3)?.result.id === Item.BREAD);
check('tall grass drops seeds, leaves drop saplings (sometimes)', (() => { let seeds = 0, sap = 0; for (let i = 0; i < 4000; i++) { for (const d of rollDrops(Id.TALL_GRASS, null)) if (d.id === Item.SEEDS) seeds++; for (const d of rollDrops(Id.LEAVES, null)) if (d.id === Id.SAPLING) sap++; } return seeds > 300 && seeds < 700 && sap > 100 && sap < 300; })());
check('door: only the lower half drops the door item', rollDrops(Id.DOOR_LOWER, null)[0].id === Item.DOOR && rollDrops(Id.DOOR_UPPER, null).length === 0);
check('farmland drops dirt; slabs and stairs drop themselves', rollDrops(Id.FARMLAND, null)[0].id === Id.DIRT && rollDrops(Id.PLANKS_STAIRS, null)[0].id === Id.PLANKS_STAIRS);

// ---- mesher draws the real shapes ----
{
  const mesh = createMesher(() => [0, 0, 1, 1]);
  const faces = (w: World, c = w.getChunk(0, 0)) => (mesh(w, c).main?.indices.length ?? 0) / 6;
  const air = () => { const w = new World(1); const c = new Chunk(0, 0); w.chunks.set(World.key(0, 0), c); w.light.initChunk(c); return { w, c }; };
  let t = air(); t.w.setBlock(8, 20, 8, Id.STONE_STAIRS, 0);
  check('a lone stair = 2 boxes x 6 faces', faces(t.w) === 12);
  t = air(); t.w.setBlock(8, 20, 8, Id.STONE_SLAB, 0);
  check('a lone slab = 6 faces', faces(t.w) === 6);
  t = air(); t.w.setBlock(8, 19, 8, Id.STONE); t.w.setBlock(8, 20, 8, Id.STONE_SLAB, 0);
  check('a slab on stone hides its bottom face (5 faces) while the stone keeps all 6 (a slab is not opaque)', faces(t.w) === 5 + 6);
  t = air(); t.w.setBlock(8, 20, 8, Id.STONE_SLAB, 0);
  const m = mesh(t.w, t.c).main!, ys = Array.from({ length: m.positions.length / 3 }, (_, i) => m.positions[i * 3 + 1]);
  check('slab geometry is half a block high', Math.max(...ys) === 20.5 && Math.min(...ys) === 20);
  const vs: number[] = []; for (let i = 0; i < m.uvs.length / 2; i++) { const v = m.uvs[i * 2 + 1]; if (m.colors[i * 3 + 2] !== 1 && m.colors[i * 3 + 2] !== 0.5) vs.push(v); }
  check('textures are SLICED to the box: a slab side uses only half of the texture height', vs.length > 0 && Math.max(...vs) <= 0.5 + 1e-9);
  t = air(); t.w.setBlock(8, 20, 8, Id.FENCE);
  const f1 = faces(t.w); t.w.setBlock(9, 20, 8, Id.FENCE);
  check('fences grow arms toward neighbouring fences', f1 === 6 && faces(t.w) > f1 * 2);
  t = air(); t.w.setBlock(8, 19, 8, Id.FARMLAND_WET); t.w.setBlock(8, 20, 8, Id.WHEAT, 7);
  check('wheat renders (a crop cross) on farmland', faces(t.w) >= 4);
  t = air(); t.w.setBlock(8, 19, 8, Id.STONE); t.w.setBlock(8, 20, 8, Id.DOOR_LOWER, 0); t.w.setBlock(8, 21, 8, Id.DOOR_UPPER, 0);
  const d0 = mesh(t.w, t.c).main!, xs = Array.from({ length: d0.positions.length / 3 }, (_, i) => d0.positions[i * 3]);
  check('a closed door is a thin panel', Math.max(...xs.filter((x) => x > 8 && x < 9)) <= 9 && (() => { const mx = Math.max(...xs), mn = Math.min(...xs.filter((x, i) => d0.positions[i * 3 + 1] >= 20)); return mx - mn >= 0.99; })());
}

console.log(failed ? `\n${failed} FAILED` : '\nall shape/tick tests passed');
process.exit(failed ? 1 : 0);
