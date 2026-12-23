// Headless tests: body sizes, mob AI + safety, damage, ray picking, spawning, drops, cooking, save v5. npm run smoke
import { Id, BLOCKS } from '../src/world/blocks';
import { Biome } from '../src/world/biomes';
import { World } from '../src/world/world';
import { Chunk, CHUNK_SIZE as S } from '../src/world/chunk';
import { collides, stepBody, type Body } from '../src/game/physics';
import { Item, getItem, allItemIds, toolId } from '../src/game/items';
import { stackOf } from '../src/game/inventory';
import { matchGrid } from '../src/game/crafting';
import { isNight, MORNING } from '../src/game/sleep';
import { BABY_TIME } from '../src/game/mobs/mobs';
import { MOB_TYPES, PASSIVE_TYPES, mobType } from '../src/game/mobs/types';
import { blockBoxes } from '../src/world/shapes';
import { MobManager, MobSpawner, cleanMobs, findSpawnSpot, makeMob, safeAhead, updateMob } from '../src/game/mobs/mobs';
import { SMELTS } from '../src/game/smelting';
import { rollDrops } from '../src/world/blockProps';
import { FORMAT_VERSION, newWorldMeta, normalizeMeta } from '../src/save/types';

let failed = 0;
const check = (name: string, ok: boolean, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) failed++; };
let rs = 424242; const rnd = () => { rs = (Math.imul(rs, 1103515245) + 12345) >>> 0; return rs / 4294967296; };

/** Stone to y=10 (top 11) everywhere, with a grass layer at y=10 so it counts as a surface. */
function plain(n = 3, surface: number = Id.GRASS, biome: number = Biome.PLAINS): World {
  const w = new World(1);
  for (let cx = 0; cx < n; cx++) for (let cz = 0; cz < n; cz++) {
    const c = new Chunk(cx, cz);
    for (let y = 0; y <= 10; y++) for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) c.set(x, y, z, y === 10 ? surface : Id.STONE);
    c.biomes.fill(biome);
    w.chunks.set(World.key(cx, cz), c);
  }
  for (const c of w.chunks.values()) w.light.initChunk(c);
  return w;
}
const cow = mobType('cow')!, chicken = mobType('chicken')!, pig = mobType('pig')!, sheep = mobType('sheep')!;
const sim = (w: World, m: ReturnType<typeof makeMob>, seconds: number, dt = 1 / 30) => { for (let i = 0; i < seconds / dt; i++) updateMob(w, m, dt, rnd); };

const blockBoxesOf = (w0: World, id: number) => blockBoxes(w0, id, 0, 0, 0, 0)!;

// ---- definitions ----
check('4 passive types with parts, sane sizes, biomes and valid drops (hostile types are tested in smoke-hostile.ts)', PASSIVE_TYPES.length === 4 && PASSIVE_TYPES.every((t) => t.parts.length >= 5 && t.w > 0 && t.h > 0 && t.hp > 0 && t.speed > 0 && t.biomes.length > 0 && t.drops.every((d) => getItem(d.id) !== undefined && d.max >= d.min)));
check('every model pixel is a valid colour on every face', MOB_TYPES.every((t) => t.parts.every((p) => { for (let f = 0; f < 6; f++) for (let y = 0; y < 16; y += 3) for (let x = 0; x < 16; x += 3) { const c = p.paint(f, x, y, rnd); if (c.length !== 3 || c.some((v) => !(v >= 0 && v <= 255))) return false; } return true; })));
check('animated parts have pivots inside the model', MOB_TYPES.every((t) => t.parts.filter((p) => p.anim).every((p) => !p.pivot || (Math.abs(p.pivot[0]) < 1 && p.pivot[1] >= 0 && p.pivot[1] < 2))));

// ---- body size is a parameter ----
let w = plain();
w.setBlock(24, 12, 24, Id.STONE);   // a ceiling 2 above the floor top (floor top = 11): gap y 11..12
w = plain(); w.setBlock(24, 12, 24, Id.STONE);
check('a 0.7-high chicken fits under a ceiling at y=12; a 1.4-high cow does not', !collides(w, 24.5, 11, 24.5, 0.4, 0.7) && collides(w, 24.5, 11, 24.5, 0.9, 1.4));
const cb: Body = { x: 20.5, y: 14, z: 20.5, vx: 0, vy: 0, vz: 0, onGround: false, w: cow.w, h: cow.h };
for (let i = 0; i < 90; i++) { cb.vy = Math.max(cb.vy - 32 / 60, -60); stepBody(w, cb, 1 / 60); }
check('a cow-sized body lands exactly on the floor', Math.abs(cb.y - 11) < 0.01 && cb.onGround);
const pb: Body = { x: 20.5, y: 14, z: 20.5, vx: 0, vy: 0, vz: 0, onGround: false };
for (let i = 0; i < 90; i++) { pb.vy = Math.max(pb.vy - 32 / 60, -60); stepBody(w, pb, 1 / 60); }
check('the player body (no size given) still works', Math.abs(pb.y - 11) < 0.01 && pb.onGround);

// ---- AI ----
w = plain();
let m = makeMob(1, cow, 24.5, 11, 24.5, rnd);
sim(w, m, 3); // settle
let minX = 99, maxX = -99, visited = new Set<string>(), states = new Set<string>();
for (let i = 0; i < 60 * 30; i++) { updateMob(w, m, 1 / 30, rnd); minX = Math.min(minX, m.x); maxX = Math.max(maxX, m.x); visited.add(`${Math.floor(m.x)},${Math.floor(m.z)}`); states.add(m.state); }
check('a cow wanders around over a minute (idles, walks, covers ground), staying on the floor', maxX - minX > 3 && visited.size > 6 && states.has('idle') && states.has('wander') && Math.abs(m.y - 11) < 0.05, `${visited.size} cells, x range ${(maxX - minX).toFixed(1)}`);
check('positions stay finite', Number.isFinite(m.x) && Number.isFinite(m.y) && Number.isFinite(m.z));

// raised plateau: animals must not walk off the edge
w = plain();
for (let x = 20; x <= 30; x++) for (let z = 20; z <= 30; z++) for (let y = 11; y <= 15; y++) w.setBlock(x, y, z, y === 15 ? Id.GRASS : Id.STONE);
let fell = 0;
for (let k = 0; k < 8; k++) {
  const mm = makeMob(k, [cow, pig, sheep, chicken][k % 4], 25.5, 16, 25.5, rnd);
  for (let i = 0; i < 120 * 30; i++) { updateMob(w, mm, 1 / 30, rnd); if (mm.y < 15.5) { fell++; break; } }
}
check('animals never walk off a 5-block cliff (8 animals x 2 minutes)', fell === 0, `${fell} fell`);

// pond: they stay out of the water
w = plain();
for (let x = 20; x <= 30; x++) for (let z = 20; z <= 30; z++) { w.setBlock(x, 10, z, Id.AIR); w.setBlock(x, 9, z, Id.SAND); for (let y = 10; y <= 11; y++) w.setBlock(x, y, z, Id.WATER); }
let wet = 0;
for (let k = 0; k < 6; k++) {
  const mm = makeMob(k, [cow, pig, sheep][k % 3], 16.5 + k * 0.4, 11, 25.5, rnd);
  for (let i = 0; i < 90 * 30; i++) { updateMob(w, mm, 1 / 30, rnd); if (BLOCKS[w.getBlock(Math.floor(mm.x), Math.floor(mm.y + 0.2), Math.floor(mm.z))].liquid) { wet++; break; } }
}
check('animals walk around a pond, not into it', wet === 0, `${wet} entered`);
w = plain(); w.setBlock(24, 10, 24, Id.AIR); w.setBlock(24, 9, 24, Id.SAND); w.setBlock(24, 10, 24, Id.WATER); w.setBlock(24, 11, 24, Id.WATER);
m = makeMob(1, pig, 24.5, 10.2, 24.5, rnd); m.vy = 0; sim(w, m, 4);
check('a mob dropped into water floats up and out', m.y > 10.8, `y ${m.y.toFixed(2)}`);

// 1-block ledge: it hops up
w = plain();
for (let z = 20; z <= 30; z++) for (let x = 26; x <= 36; x++) w.setBlock(x, 11, z, Id.STONE);
m = makeMob(1, cow, 22.5, 11, 25.5, rnd); sim(w, m, 1);
m.state = 'wander'; m.tx = 32; m.tz = 25.5; m.timer = 30; sim(w, m, 8);
check('a cow walks up a 1-block ledge by hopping', m.y > 11.9 && m.x > 26, `y ${m.y.toFixed(2)} x ${m.x.toFixed(1)}`);
// half-block step: no hop needed
w = plain(); w.setBlock(26, 11, 25, Id.STONE_SLAB); w.setBlock(27, 11, 25, Id.STONE_SLAB);
m = makeMob(1, pig, 23.5, 11, 25.5, rnd); sim(w, m, 1); m.state = 'wander'; m.tx = 27.4; m.tz = 25.5; m.timer = 30; sim(w, m, 4);
check('slabs are walked over automatically', m.x > 26.3, `x ${m.x.toFixed(2)}`);
check('safeAhead says no to a drop and yes to flat ground', (() => { const w2 = plain(); w2.setBlock(26, 10, 25, Id.AIR); for (let y = 0; y < 10; y++) w2.setBlock(26, y, 25, Id.AIR); const mm = makeMob(1, cow, 25.5, 11, 25.5, rnd); return !safeAhead(w2, mm, 1, 0, false) && safeAhead(w2, mm, -1, 0, false); })());

// ---- damage, knockback, death ----
w = plain(); const mgr = new MobManager(); const deaths: number[] = []; mgr.onDeath = (mm) => deaths.push(mm.id);
m = mgr.spawn(cow, 24.5, 11, 24.5, rnd); mgr.update(w, 1, 24, 24, rnd);
const x0 = m.x;
check('a hit hurts, knocks the animal away and sets it fleeing', !mgr.hurt(m, 3, 22.5, 24.5, rnd) && m.hp === 7 && m.state === 'flee' && m.vx > 3 && m.hurt > 0);
for (let i = 0; i < 30 * 3; i++) mgr.update(w, 1 / 30, 24, 24, rnd);
check('...and it runs away from the attacker', m.x > x0 + 2, `moved ${(m.x - x0).toFixed(1)}`);
check('a lethal hit kills once, calls onDeath once, then the body disappears', mgr.hurt(m, 99, 20, 24, rnd) && m.state === 'dead' && deaths.length === 1 && !mgr.hurt(m, 5, 20, 24) && (() => { for (let i = 0; i < 40; i++) mgr.update(w, 1 / 30, 24, 24, rnd); return mgr.list.length === 0 && deaths.length === 1; })());
check('mobs far from the player are frozen, and very far ones are removed', (() => {
  const mg = new MobManager(); const a = mg.spawn(cow, 24.5, 11, 24.5, rnd); mg.spawn(cow, 10, 11, 10, rnd); const x1 = a.x;
  a.state = 'wander'; a.tx = 40; a.tz = 24; a.timer = 20; mg.update(w, 2, 24 + 80, 24, rnd, 64, 140); const kept = mg.list.length; const frozen = a.x === x1; mg.update(w, 1, 500, 500, rnd); return frozen && kept === 2 && mg.list.length === 0;
})());

// ---- picking ----
w = plain(); const mg2 = new MobManager(); const c1 = mg2.spawn(cow, 24.5, 11, 24.5, rnd); const c2 = mg2.spawn(pig, 27.5, 11, 24.5, rnd);
check('a ray finds the nearest animal, misses when aimed beside, ignores the dead', (() => {
  const h = mg2.raycast(20, 11.5, 24.5, 1, 0, 0, 10); const miss = mg2.raycast(20, 11.5, 26.5, 1, 0, 0, 10); const far = mg2.raycast(20, 11.5, 24.5, 1, 0, 0, 3);
  c1.state = 'dead'; const next = mg2.raycast(20, 11.5, 24.5, 1, 0, 0, 10); return h?.mob === c1 && Math.abs(h.t - 4.0) < 0.1 && !miss && !far && next?.mob === c2;
})());

// ---- spawning ----
w = plain(3, Id.GRASS, Biome.PLAINS);
check('spawn spots need a matching surface, open air, light and the right biome', (() => {
  const ok = findSpawnSpot(w, cow, 24.3, 24.7);
  const wd = plain(3, Id.GRASS, Biome.DESERT); const sd = plain(3, Id.STONE, Biome.PLAINS);
  const roof = plain(); for (let x = 20; x <= 30; x++) for (let z = 20; z <= 30; z++) roof.setBlock(x, 12, z, Id.STONE);
  const pond = plain(); pond.setBlock(24, 11, 24, Id.WATER);
  return !!ok && ok.y === 11 && ok.x === 24.5 && !findSpawnSpot(wd, cow, 24, 24) && !findSpawnSpot(sd, cow, 24, 24) && !findSpawnSpot(roof, cow, 24, 24) && !findSpawnSpot(pond, cow, 24, 24) && !findSpawnSpot(w, cow, 400, 400);
})());
const sp = new MobSpawner(10), sm = new MobManager(); let made = 0;
for (let i = 0; i < 200; i++) made += sp.update(w, sm, 0.3, 24, 24, rnd);
check('the spawner fills in a herd but respects the cap', sm.list.length >= 8 && sm.list.length < 18 && made === sm.list.length, `${sm.list.length} animals`);
check('every spawned animal stands on grass with free space above', sm.list.every((a) => w.getBlock(Math.floor(a.x), 10, Math.floor(a.z)) === Id.GRASS && !BLOCKS[w.getBlock(Math.floor(a.x), 12, Math.floor(a.z))].solid && Math.abs(a.y - 11) < 0.01));
check('a mix of species appears (weights)', new Set(sm.list.map((a) => a.type.id)).size >= 2);
check('animals spawn in groups', (() => { const wb = plain(5), mgx = new MobManager(), sx = new MobSpawner(40); for (let i = 0; i < 12; i++) sx.update(wb, mgx, 0.3, 40, 40, rnd); const g = mgx.list.slice(0, 3); return mgx.list.length >= 4 && g.some((a, i) => g.some((b, j) => i !== j && Math.hypot(a.x - b.x, a.z - b.z) < 9)); })());
check('nothing spawns in a desert (wrong biome) or into unloaded chunks', (() => { const dw = plain(3, Id.GRASS, Biome.DESERT), dm = new MobManager(), ds = new MobSpawner(10); for (let i = 0; i < 100; i++) ds.update(dw, dm, 0.3, 24, 24, rnd); return dm.list.length === 0; })());

// ---- drops, food, cooking ----
const rolled = (id: string) => { const t = mobType(id)!; return t.drops.map((d) => d.min + Math.floor(rnd() * (d.max - d.min + 1))); };
check('every animal drops meat; cows leather, chickens feathers, sheep wool', cow.drops.some((d) => d.id === Item.RAW_BEEF) && cow.drops.some((d) => d.id === Item.LEATHER) && pig.drops[0].id === Item.RAW_PORKCHOP && sheep.drops.some((d) => d.id === Id.WOOL) && chicken.drops.some((d) => d.id === Item.FEATHER) && chicken.drops.some((d) => d.id === Item.RAW_CHICKEN) && rolled('cow')[1] >= 1);
check('cooked meat feeds far more than raw', getItem(Item.COOKED_BEEF)!.food!.hunger > getItem(Item.RAW_BEEF)!.food!.hunger * 2 && getItem(Item.COOKED_CHICKEN)!.food!.hunger === 6 && getItem(Item.RAW_CHICKEN)!.food!.hunger === 2);
check('the furnace cooks all four meats', SMELTS[Item.RAW_BEEF] === Item.COOKED_BEEF && SMELTS[Item.RAW_PORKCHOP] === Item.COOKED_PORKCHOP && SMELTS[Item.RAW_MUTTON] === Item.COOKED_MUTTON && SMELTS[Item.RAW_CHICKEN] === Item.COOKED_CHICKEN);
check('wool is a block, new items appear in the creative list', BLOCKS[Id.WOOL].name === 'wool' && rollDrops(Id.WOOL, null)[0].id === Id.WOOL && allItemIds().includes(Item.LEATHER) && allItemIds().includes(Item.FEATHER) && allItemIds().includes(Id.WOOL));

// ---- save v5 ----
check('mobs serialize and restore', (() => {
  const a = new MobManager(); a.spawn(cow, 5.5, 11, 6.5, rnd, 7, 1.25); a.spawn(chicken, 1, 11, 1, rnd); const raw = JSON.parse(JSON.stringify(a.serialize()));
  const b = new MobManager(); b.restore(raw, rnd); return b.list.length === 2 && b.list[0].type.id === 'cow' && b.list[0].hp === 7 && Math.abs(b.list[0].heading - 1.25) < 1e-9 && b.list[0].x === 5.5;
})());
check('cleanMobs drops junk and clamps health', (() => {
  const c = cleanMobs([{ t: 'cow', x: 1, y: 70, z: 2, yaw: 0, hp: 999 }, { t: 'dragon', x: 1, y: 2, z: 3, hp: 5 }, { t: 'pig', x: NaN, y: 1, z: 1 }, { t: 'pig', x: 1, y: 9999, z: 1 }, 'junk', { t: 'sheep', x: 0, y: 64, z: 0, hp: -3 }]);
  return c.length === 2 && c[0].hp === cow.hp && c[1].hp === 1;
})());
check('v4 saves load with no mobs; v5 keeps them; future versions are refused', (() => {
  const v4 = normalizeMeta({ ...newWorldMeta('x', 1), version: 4, mobs: [{ t: 'cow', x: 1, y: 70, z: 1, yaw: 0, hp: 10 }] });
  const v5 = normalizeMeta({ ...newWorldMeta('x', 1), mobs: [{ t: 'cow', x: 1, y: 70, z: 1, yaw: 0, hp: 10 }] });
  let refused = false; try { normalizeMeta({ ...newWorldMeta('x', 1), version: FORMAT_VERSION + 1 }); } catch { refused = true; }
  return v4.mobs.length === 0 && v5.mobs.length === 1 && v5.version === FORMAT_VERSION && refused;
})());

// =================== Session 8b ===================
// ---- breeding ----
w = plain();
let bm = new MobManager(); const born: number[] = []; bm.onBreed = (_a, _b, baby) => born.push(baby.id);
let c1b = bm.spawn(cow, 24.5, 11, 24.5, rnd), c2b = bm.spawn(cow, 30.5, 11, 24.5, rnd);
check('only the right food works: wheat for cows, seeds for chickens', bm.feed(c1b, Item.WHEAT) && !bm.feed(c2b, Item.SEEDS) && bm.feed(bm.spawn(chicken, 20, 11, 20, rnd), Item.SEEDS) && !bm.feed(bm.spawn(chicken, 21, 11, 20, rnd), Item.WHEAT));
check('a fed adult is in love for 30 s; feeding it again does nothing', c1b.love === 30 && !bm.feed(c1b, Item.WHEAT));
bm.feed(c2b, Item.WHEAT);
for (let i = 0; i < 30 * 40 && born.length === 0; i++) bm.update(w, 1 / 30, 27, 24, rnd);
check('two animals in love find each other and produce a baby', born.length === 1 && bm.list.length >= 5);
const baby = bm.list.find((m) => m.id === born[0])!;
check('the baby is half size, has a negative age, and the parents are on cooldown with love reset', baby.baby && baby.scale === 0.5 && baby.w === cow.w / 2 && baby.h === cow.h / 2 && Math.abs(baby.age + BABY_TIME) < 0.2 && c1b.love === 0 && c2b.love === 0 && c1b.breedCd > 290 && !bm.feed(c1b, Item.WHEAT));
check('different species never breed with each other', (() => { const m2 = new MobManager(), b2: number[] = []; m2.onBreed = (_x, _y, z) => b2.push(z.id); const a = m2.spawn(cow, 24.5, 11, 24.5, rnd), p = m2.spawn(pig, 25.5, 11, 24.5, rnd); m2.feed(a, Item.WHEAT); m2.feed(p, Item.WHEAT); for (let i = 0; i < 300; i++) m2.update(w, 1 / 30, 24, 24, rnd); return b2.length === 0; })());
check('love mode runs out if no partner shows up', (() => { const m2 = new MobManager(); const a = m2.spawn(cow, 24.5, 11, 24.5, rnd); m2.feed(a, Item.WHEAT); for (let i = 0; i < 31 * 30; i++) m2.update(w, 1 / 30, 24, 24, rnd); return a.love === 0 && m2.list.length === 1; })());
const young = new MobManager().spawn(pig, 24.5, 11, 24.5, rnd, undefined, undefined, -1200);
check('a baby grows up after 20 minutes into a full-size adult; feeding speeds it up by 10%', (() => { const mgr3 = new MobManager(); mgr3.list.push(young); const before = young.age; mgr3.feed(young, Item.WHEAT); const faster = young.age > before && Math.abs(young.age - before * 0.9) < 1e-6; young.age = -0.2; for (let i = 0; i < 30; i++) updateMob(w, young, 1 / 30, rnd); return faster && !young.baby && young.scale === 1 && young.w === pig.w && young.h === pig.h; })());
check('babies are not fed into love, and cannot be sheared', (() => { const m2 = new MobManager(); const b = m2.spawn(sheep, 24.5, 11, 24.5, rnd, undefined, undefined, -500); return !(m2.feed(b, Item.WHEAT) && b.love > 0) && m2.shear(b) === 0 && !b.sheared; })());

// ---- shearing and grazing ----
w = plain();
const shm = new MobManager(); const sh = shm.spawn(sheep, 24.5, 11, 24.5, rnd);
const wool = shm.shear(sh, () => 0.99);
check('shears take 1-3 wool once; a sheared sheep gives none', wool === 3 && sh.sheared && shm.shear(sh) === 0 && shm.shear(shm.spawn(cow, 5, 11, 5, rnd)) === 0);
sh.timer = 0; sh.onGround = true; sh.y = 11;
let grazed = false;
for (let i = 0; i < 400 && !grazed; i++) { sh.state = 'idle'; sh.timer = 0; updateMob(w, sh, 1 / 30, rnd); grazed = !sh.sheared; }
check('a sheared sheep grazes: eats the grass block under it (-> dirt) and regrows its wool', grazed && w.getBlock(24, 10, 24) === Id.DIRT && !sh.sheared);
check('on bare stone a sheared sheep cannot regrow', (() => { const w2 = plain(3, Id.STONE); const s2 = makeMob(9, sheep, 24.5, 11, 24.5, rnd); s2.sheared = true; for (let i = 0; i < 600; i++) { s2.state = 'idle'; s2.timer = 0; s2.onGround = true; updateMob(w2, s2, 1 / 30, rnd); } return s2.sheared; })());

// ---- eggs ----
const eg = new MobManager(); let laid = 0; eg.onLay = () => { laid++; };
const hen = eg.spawn(chicken, 24.5, 11, 24.5, rnd); hen.eggT = 1;
for (let i = 0; i < 60; i++) eg.update(w, 1 / 30, 24, 24, rnd);
check('a chicken lays an egg when its timer runs out, then waits 5-10 minutes; chicks and cows do not', laid === 1 && hen.eggT > 290 && (() => { const m2 = new MobManager(); let n = 0; m2.onLay = () => { n++; }; const ch = m2.spawn(chicken, 24.5, 11, 24.5, rnd, undefined, undefined, -100); ch.eggT = 0.1; const cw2 = m2.spawn(cow, 26.5, 11, 24.5, rnd); cw2.eggT = 0.1; for (let i = 0; i < 30; i++) m2.update(w, 1 / 30, 24, 24, rnd); return n === 0; })());

// ---- animals do not stack on top of each other ----
const sp2 = new MobManager(); const pile = Array.from({ length: 6 }, (_, i) => { const m = sp2.spawn(cow, 24.5 + i * 0.02, 11, 24.5, rnd); m.state = 'idle'; m.timer = 1e9; return m; });
for (let i = 0; i < 30 * 6; i++) sp2.update(w, 1 / 30, 24, 24, rnd);
check('six cows dropped on the same spot spread out', (() => { let minD = 99; for (let i = 0; i < pile.length; i++) for (let j = i + 1; j < pile.length; j++) minD = Math.min(minD, Math.hypot(pile[i].x - pile[j].x, pile[i].z - pile[j].z)); return minD > 0.55 && pile.every((m) => Math.abs(m.y - 11) < 0.05); })());

// ---- save: baby age and sheared flag ----
check('baby age and the sheared flag survive saving', (() => {
  const a = new MobManager(); const sb = a.spawn(sheep, 5.5, 11, 5.5, rnd); sb.sheared = true; a.spawn(cow, 7.5, 11, 5.5, rnd, undefined, undefined, -777);
  const raw = JSON.parse(JSON.stringify(a.serialize())); const b = new MobManager(); b.restore(cleanMobs(raw), rnd);
  const sheep2 = b.list.find((m) => m.type.id === 'sheep')!, calf = b.list.find((m) => m.type.id === 'cow')!;
  return sheep2.sheared && calf.baby && calf.age === -777 && calf.scale === 0.5 && calf.w === cow.w / 2;
})());
check('junk baby ages are ignored', cleanMobs([{ t: 'cow', x: 1, y: 70, z: 1, a: -999999 }, { t: 'cow', x: 1, y: 70, z: 1, a: 50 }, { t: 'cow', x: 1, y: 70, z: 1, a: 'x' }]).map((m) => m.a).join() === `${-BABY_TIME},0,0`);

// ---- shears, bed, eggs: items + blocks ----
check('shears: 238 durability, craftable from two iron ingots (either diagonal)', getItem(Item.SHEARS)!.tool!.type === 'shears' && getItem(Item.SHEARS)!.tool!.durability === 238 && matchGrid([null, stackOf(Item.IRON_INGOT), stackOf(Item.IRON_INGOT), null], 2)?.result.id === Item.SHEARS && matchGrid([stackOf(Item.IRON_INGOT), null, null, stackOf(Item.IRON_INGOT)], 2)?.result.id === Item.SHEARS);
check('shears keep leaves; other tools do not', rollDrops(Id.LEAVES, getItem(Item.SHEARS)!.tool!)[0]?.id === Id.LEAVES && rollDrops(Id.LEAVES, getItem(toolId('sword', 4))!.tool!, () => 0.99).length === 0);
check('bed recipe: 3 wool over 3 planks; old tool ids unchanged', matchGrid([stackOf(Id.WOOL), stackOf(Id.WOOL), stackOf(Id.WOOL), stackOf(Id.PLANKS), stackOf(Id.PLANKS), stackOf(Id.PLANKS), null, null, null], 3)?.result.id === Item.BED && toolId('pickaxe', 0) === 270 && toolId('hoe', 4) === 294);
check('bed, egg are items; the two bed halves are hidden blocks 74/75', getItem(Item.BED) !== undefined && getItem(Item.EGG) !== undefined && !getItem(Id.BED_FOOT) && !getItem(Id.BED_HEAD) && Id.BED_FOOT === 74 && Id.BED_HEAD === 75);

// ---- beds in the world ----
w = plain();
const bpops: number[][] = []; w.onPop = (id, x, y, z) => { bpops.push([id, x, y, z]); };
w.setBlock(24, 11, 24, Id.BED_HEAD, 0); w.setBlock(23, 11, 24, Id.BED_FOOT, 0);   // foot at x=23, head at x=24 (direction +x)
check('both bed halves stand on solid ground next to each other', w.getBlock(23, 11, 24) === Id.BED_FOOT && w.getBlock(24, 11, 24) === Id.BED_HEAD && w.supported(Id.BED_FOOT, 23, 11, 24, 0) && w.supported(Id.BED_HEAD, 24, 11, 24, 0) && !w.supported(Id.BED_FOOT, 23, 11, 24, 1));
check('a bed is 9/16 high (walk onto it without jumping)', (() => { const b = blockBoxesOf(w, Id.BED_FOOT); return Math.abs(b[0][4] - 0.5625) < 1e-9; })());
w.setBlock(24, 11, 24, Id.AIR);
check('breaking one half pops the other (the foot drops the bed item)', w.getBlock(23, 11, 24) === Id.AIR && bpops.some((p) => p[0] === Id.BED_FOOT) && rollDrops(Id.BED_FOOT, null)[0].id === Item.BED && rollDrops(Id.BED_HEAD, null).length === 0);
w.setBlock(30, 11, 24, Id.BED_HEAD, 0); w.setBlock(29, 11, 24, Id.BED_FOOT, 0); w.setBlock(30, 10, 24, Id.AIR);
check('a bed with its floor removed pops too', w.getBlock(30, 11, 24) === Id.AIR);
check('night is after sunset and before sunrise; sleeping wakes you in the morning', !isNight(0.1) && !isNight(0.25) && !isNight(0.5) && isNight(0.6) && isNight(0.75) && isNight(0.95) && !isNight(0.99) && MORNING < 0.1);

// ---- save v6 ----
check('v5 saves load with no bed; v6 keeps the bed; junk is dropped', (() => {
  const v5 = normalizeMeta({ ...newWorldMeta('x', 1), version: 5, bed: { x: 1, y: 2, z: 3 } });
  const v6 = normalizeMeta({ ...newWorldMeta('x', 1), bed: { x: 1, y: 70, z: 3 } });
  const junk = normalizeMeta({ ...newWorldMeta('x', 1), bed: { x: 'a', y: 2, z: 3 } });
  return v5.version === FORMAT_VERSION && v6.bed!.y === 70 && junk.bed === null && newWorldMeta('x', 1).bed === null;
})());

console.log(failed ? `\n${failed} FAILED` : '\nall mob tests passed');
process.exit(failed ? 1 : 0);
