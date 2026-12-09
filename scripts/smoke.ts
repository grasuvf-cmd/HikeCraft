// Headless sanity checks (no browser needed): npm run smoke
import { World } from '../src/world/world';
import { createMesher } from '../src/render/mesher';
import { BLOCKS, Id } from '../src/world/blocks';
import { BIOMES } from '../src/world/biomes';
import { CHUNK_SIZE as S, CHUNK_HEIGHT as H } from '../src/world/chunk';
import { SEA, surfaceInfo } from '../src/world/generator';
import { stepBody, overlapsBlock, type Body } from '../src/game/physics';
import { raycast } from '../src/game/raycast';
import { Player } from '../src/game/player';
import 'fake-indexeddb/auto';
import { rleDecode, rleEncode } from '../src/save/codec';
import { SaveStore } from '../src/save/storage';
import { exportWorld, importWorld } from '../src/save/serialize';
import { newWorldMeta, normalizeMeta, seedFromString, FORMAT_VERSION } from '../src/save/types';

let failed = 0;
const check = (name: string, ok: boolean, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) failed++; };

// ---- registry ----
check('block ids match array index', BLOCKS.every((b, i) => b.id === i));
check('every Id constant exists', Object.values(Id).every((v) => BLOCKS[v] !== undefined));

// ---- world + mesher ----
const world = new World(1337);
const mesh = createMesher(() => [0, 0, 1, 1]);
const c = world.getChunk(0, 0);
const m = mesh(world, c).main!;
check('chunk meshes', !!m && m.indices.length > 0);
check('4 verts + 6 indices per face', m.positions.length / 3 / 4 === m.indices.length / 6);
check('no NaN positions', m.positions.every(Number.isFinite));
check('indices in range', m.indices.every((i) => i < m.positions.length / 3));

const w2 = new World(1);
const e = w2.getChunk(5, 5);
e.blocks.fill(0);
for (let y = 10; y < 13; y++) for (let z = 4; z < 7; z++) for (let x = 4; x < 7; x++) e.set(x, y, z, Id.STONE);
check('3x3x3 cube = 54 faces', mesh(w2, e).main!.indices.length / 6 === 54);
e.set(8, 10, 8, Id.TALL_GRASS);
check('plant = 4 quads (cross, double sided)', mesh(w2, e).main!.indices.length / 6 === 54 + 4);
e.blocks.fill(0); e.set(3, 5, 3, Id.WATER); e.set(4, 5, 3, Id.WATER); e.set(3, 4, 3, Id.STONE);
const wm = mesh(w2, e);
check('water goes to its own buffer', !!wm.water && !!wm.main);
check('water-water faces culled (2 blocks: 10 faces minus stone-contact)', wm.water!.indices.length / 6 === 9);
check('water surface is lowered', Math.max(...Array.from(wm.water!.positions).filter((_, i) => i % 3 === 1)) < 6);

const w3 = new World(1);
const a = w3.getChunk(0, 0), b = w3.getChunk(-1, 0);
a.dirty = false; b.dirty = false;
w3.setBlock(0, 40, 3, Id.PLANKS);
check('border edit dirties neighbour', a.dirty && b.dirty);
check('getBlock reads setBlock', w3.getBlock(0, 40, 3) === Id.PLANKS);
check('negative coords map correctly', w3.getBlock(-1, 5, -1) === w3.getChunk(-1, -1).get(S - 1, 5, S - 1));

// ---- physics + raycast ----
const fw = new World(2);
const fc = fw.getChunk(0, 0);
fc.blocks.fill(0);
for (let y = 0; y <= 10; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) fc.set(x, y, z, Id.STONE);
const body: Body = { x: 8.5, y: 20, z: 8.5, vx: 0, vy: 0, vz: 0, onGround: false };
for (let i = 0; i < 120; i++) { body.vy = Math.max(body.vy - 32 / 60, -60); stepBody(fw, body, 1 / 60); }
check('player lands on floor (y~11)', Math.abs(body.y - 11) < 0.01 && body.onGround);
for (let y = 11; y <= 13; y++) for (let z = 0; z < 16; z++) fc.set(11, y, z, Id.STONE);
body.vx = 5;
for (let i = 0; i < 120; i++) { body.vy = Math.max(body.vy - 32 / 60, -60); stepBody(fw, body, 1 / 60); body.vx = 5; }
check('wall stops player (x~10.7)', body.x < 10.71 && body.x > 10.6);
check('fast fall does not tunnel', (() => { const q: Body = { x: 4.5, y: 40, z: 4.5, vx: 0, vy: -60, vz: 0, onGround: false }; for (let i = 0; i < 30; i++) stepBody(fw, q, 1 / 20); return q.y >= 10.99; })());
const hit = raycast(fw, 5.5, 20.5, 5.5, 0, -1, 0, 20);
check('raycast down hits floor top, normal +y', !!hit && hit.y === 10 && hit.ny === 1);
check('raycast out of reach = null', raycast(fw, 5.5, 20.5, 5.5, 0, -1, 0, 5) === null);
fc.set(5, 15, 5, Id.WATER);
check('raycast can skip liquids', raycast(fw, 5.5, 20.5, 5.5, 0, -1, 0, 20, (id) => id === 0 || !!BLOCKS[id].liquid)!.y === 10 && raycast(fw, 5.5, 20.5, 5.5, 0, -1, 0, 20)!.y === 15);
check('overlapsBlock', overlapsBlock({ ...body, x: 5.5, y: 11, z: 5.5 }, 5, 11, 5) && !overlapsBlock({ ...body, x: 5.5, y: 11, z: 5.5 }, 7, 11, 5));

// ---- Session 3: terrain ----
const tw = new World(1337);
const t0 = performance.now();
const N = 100;
let carved = 0, stoneish = 0, water = 0, lava = 0, trees = 0, plants = 0, bedrock = 0;
const ores: Record<number, number> = {};
const biomesSeen = new Set<number>();
let aboveSea = 0;
for (let i = 0; i < N; i++) {
  const ch = tw.getChunk((i % 10) * 7 - 35, Math.floor(i / 10) * 7 - 35);
  for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) {
    biomesSeen.add(ch.biomes[x + z * S]);
    if (ch.get(x, 0, z) === Id.BEDROCK) bedrock++;
    for (let y = 1; y < H; y++) {
      const id = ch.get(x, y, z);
      if (id === Id.WATER) { water++; if (y > SEA) aboveSea++; }
      else if (id === Id.LAVA) lava++;
      else if (id === Id.LOG || id === Id.SPRUCE_LOG || id === Id.BIRCH_LOG || id === Id.JUNGLE_LOG || id === Id.ACACIA_LOG) trees++;
      else if (id === Id.TALL_GRASS || id === Id.DANDELION || id === Id.POPPY || id === Id.CACTUS) plants++;
      else if (id >= Id.COAL_ORE && id <= Id.LAPIS_ORE) ores[id] = (ores[id] ?? 0) + 1;
      if (y >= 5 && y <= 30) { stoneish++; if (id === Id.AIR || id === Id.LAVA) carved++; }
    }
  }
}
const ms = (performance.now() - t0) / N;
check('generation is fast', ms < 25, `${ms.toFixed(1)} ms/chunk`);
check('bedrock floor everywhere', bedrock === N * 256);
check('water only up to sea level', water > 0 && aboveSea === 0, `${water} water blocks`);
check('caves exist but are not swiss cheese', carved / stoneish > 0.01 && carved / stoneish < 0.25, `${((carved / stoneish) * 100).toFixed(1)}% of y5-30 is open`);
check('lava appears deep down', lava > 0, `${lava}`);
check('trees + plants generate', trees > 50 && plants > 50, `logs ${trees}, plants ${plants}`);
check('all 6 ore types appear', [Id.COAL_ORE, Id.IRON_ORE, Id.GOLD_ORE, Id.DIAMOND_ORE, Id.REDSTONE_ORE, Id.LAPIS_ORE].every((o) => (ores[o] ?? 0) > 0), JSON.stringify(ores));
console.log('     biomes in 100 chunks:', [...biomesSeen].map((b) => BIOMES[b].name).join(', '));

const tw2 = new World(1337);
const c1 = tw.getChunk(3, -4), c2 = tw2.getChunk(3, -4);
check('generation is deterministic per seed', c1.blocks.every((v, i) => v === c2.blocks[i]));
check('different seed = different world', new World(99).getChunk(3, -4).blocks.some((v, i) => v !== c1.blocks[i]));
check('chunk heights stay within bounds', [...tw.chunks.values()].every((k) => k.maxY < H));

// biome variety over the world
const seen = new Set<number>();
for (let x = -4000; x < 4000; x += 64) for (let z = -4000; z < 4000; z += 64) seen.add(surfaceInfo(1337, x, z).biome);
check('all 12 biome types occur', seen.size === BIOMES.length, `${seen.size}/${BIOMES.length}`);

// spawn lands on dry ground with room to stand
const sp = Player.spawn(tw);
check('spawn is on dry land with headroom', sp.body.y > SEA + 1 && !BLOCKS[tw.getBlock(Math.floor(sp.body.x), Math.floor(sp.body.y), Math.floor(sp.body.z))].solid, `at ${sp.body.x | 0},${sp.body.y | 0},${sp.body.z | 0}`);

// ---- Session 4: saving ----
const gc = tw.getChunk(3, -4);
const enc = rleEncode(gc.blocks);
check('RLE roundtrip is lossless', (rleDecode(enc, gc.blocks.length) ?? new Uint8Array(0)).every((v, i) => v === gc.blocks[i]), `${gc.blocks.length} -> ${enc.length} bytes (${((enc.length / gc.blocks.length) * 100).toFixed(1)}%)`);
check('RLE rejects corrupt data', rleDecode(new Uint8Array([1, 0xff]), 100) === null && rleDecode(new Uint8Array([1, 5, 0]), 100) === null);

const sw = new World(555);
const sc = sw.getChunk(2, 2); sw.getChunk(9, 9);
check('fresh chunks are not flagged modified', !sc.modified && sw.flush().length === 0);
sw.setBlock(2 * 16 + 5, 100, 2 * 16 + 5, Id.PLANKS);
const recs = sw.flush();
check('only edited chunks are saved', recs.length === 1 && recs[0].cx === 2 && recs[0].cz === 2);
check('flush clears modified; records stay pending until written', !sc.modified && sw.flush().length === 1);
sw.markWritten(recs);
check('markWritten clears pending', sw.flush().length === 0);
const sw2 = new World(555, recs);
check('edit survives reload', sw2.getBlock(2 * 16 + 5, 100, 2 * 16 + 5) === Id.PLANKS && sw2.getChunk(2, 2).biomes.every((v, i) => v === sc.biomes[i]));
check('untouched blocks identical after reload', (() => { const a2 = sw.getChunk(2, 2), b2 = sw2.getChunk(2, 2); return a2.blocks.every((v, i) => v === b2.blocks[i]); })());
sw2.setBlock(2 * 16 + 6, 100, 2 * 16 + 5, Id.LOG);
sw2.pruneFar(100, 100, 3);
check('prune evicts far chunks but keeps edits', sw2.chunks.size === 0 && sw2.getBlock(2 * 16 + 5, 100, 2 * 16 + 5) === Id.PLANKS && sw2.getBlock(2 * 16 + 6, 100, 2 * 16 + 5) === Id.LOG);

check('seedFromString', seedFromString('123') === 123 && seedFromString('hello') === seedFromString('hello') && seedFromString('hello') !== seedFromString('world'));
check('normalizeMeta fills defaults + rejects junk', (() => { const m = normalizeMeta({ id: 'x', seed: 5 }); let bad = 0; for (const j of [null, {}, { id: 1, seed: 2 }, { id: 'a', seed: 1, version: FORMAT_VERSION + 1 }]) { try { normalizeMeta(j); } catch { bad++; } } return m.inventory.length === 36 && m.mode === 'creative' && m.player === null && bad === 4; })());

const store = await SaveStore.open();
const meta = newWorldMeta('Test World', 777);
await store.saveAll(meta, recs);
const other = newWorldMeta('Other', 1);
await store.saveAll(other, recs);
check('store: list/get world', (await store.listWorlds()).length === 2 && (await store.getWorld(meta.id))?.name === 'Test World');
const loaded = await store.loadChunks(meta.id);
check('store: chunks roundtrip', loaded.length === 1 && loaded[0].blocks.length === recs[0].blocks.length && loaded[0].blocks.every((v, i) => v === recs[0].blocks[i]));
await store.saveAll({ ...meta, lastPlayed: meta.lastPlayed + 1000, player: { x: 1.5, y: 70, z: 2.5, yaw: 1, pitch: 0.2, flying: true } }, []);
check('store: meta update + player state', (await store.getWorld(meta.id))?.player?.flying === true && (await store.listWorlds())[0].id === meta.id);
await store.deleteWorld(meta.id);
check('store: delete removes only that world', (await store.getWorld(meta.id)) === null && (await store.loadChunks(meta.id)).length === 0 && (await store.loadChunks(other.id)).length === 1);

const text = exportWorld(meta, recs);
const imp = importWorld(text);
check('export/import roundtrip', imp.meta.id === meta.id && imp.meta.seed === 777 && imp.chunks.length === 1 && imp.chunks[0].blocks.every((v, i) => v === recs[0].blocks[i]));
check('import rejects bad files', ['', 'nope', '{}', JSON.stringify({ format: 'hikecraft-world', chunks: [{ cx: 0, cz: 0, blocks: 'AAAA', biomes: 'AAAA' }], meta }), JSON.stringify({ format: 'x' })].every((t) => { try { importWorld(t); return false; } catch { return true; } }));

// player restore: stuck-in-rock positions are lifted out
const rp = Player.restore(tw, { x: 40.5, y: 20, z: 40.5, yaw: 1, pitch: 0, flying: false });
check('restore never leaves player inside blocks', !BLOCKS[tw.getBlock(40, Math.floor(rp.body.y), 40)].solid && rp.body.y >= 20);

// ---- water exit regression (reported: could not climb out of water onto land) ----
function ledgeTest(landTop: number): { x: number; y: number; ground: boolean } {
  const lw = new World(3), lc = lw.getChunk(0, 0);
  lc.blocks.fill(0);
  for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
    for (let y = 0; y <= 10; y++) lc.set(x, y, z, Id.STONE);
    if (x < 8) for (let y = 11; y <= 13; y++) lc.set(x, y, z, Id.WATER);
    else for (let y = 11; y <= landTop; y++) lc.set(x, y, z, Id.GRASS);
  }
  const pl = new Player(5.5, 11, 8.5);
  pl.yaw = -Math.PI / 2; // facing +x, toward the land
  const fake = { mdx: 0, mdy: 0, pressed: new Set<string>(), keys: new Set(['KeyW', 'Space']) } as unknown as import('../src/game/input').Input;
  for (let i = 0; i < 60 * 4; i++) pl.update(1 / 60, fake, lw);
  (fake.keys as Set<string>).delete('Space'); // let go and settle
  for (let i = 0; i < 60; i++) pl.update(1 / 60, fake, lw);
  return { x: pl.body.x, y: pl.body.y, ground: pl.body.onGround };
}
const flush = ledgeTest(13), step1 = ledgeTest(14), wall2 = ledgeTest(15);
check('swim out onto land flush with water', flush.x > 9 && flush.ground, JSON.stringify(flush));
check('swim out onto a 1-block ledge', step1.x > 9 && step1.ground && step1.y >= 15, JSON.stringify(step1));
check('cannot climb a 2-block bank', wall2.x < 8, JSON.stringify(wall2));

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
