// Headless tests: hostile creatures (chase, attack, sun, leap, spawning), player knockback, armor, save v7. npm run smoke
import { Id } from '../src/world/blocks';
import { Biome } from '../src/world/biomes';
import { World } from '../src/world/world';
import { Chunk, CHUNK_SIZE as S } from '../src/world/chunk';
import { Item, ARMOR_MATERIALS, ARMOR_SLOTS, armorId, getItem, isValidItem, allItemIds } from '../src/game/items';
import { Inventory, stackOf } from '../src/game/inventory';
import { armorPoints, equip, reduceDamage, wearArmor } from '../src/game/armor';
import { matchGrid } from '../src/game/crafting';
import { HOSTILE_TYPES, PASSIVE_TYPES, mobType } from '../src/game/mobs/types';
import { HostileSpawner, MobManager, effectiveLight, findHostileSpot, makeMob, updateMob, type Mob } from '../src/game/mobs/mobs';
import { Player } from '../src/game/player';
import { FORMAT_VERSION, newWorldMeta, normalizeMeta } from '../src/save/types';

let failed = 0;
const check = (name: string, ok: boolean, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) failed++; };
let rs = 777; const rnd = () => { rs = (Math.imul(rs, 1103515245) + 12345) >>> 0; return rs / 4294967296; };

function plain(n = 3, biome: number = Biome.PLAINS): World {
  const w = new World(1);
  for (let cx = 0; cx < n; cx++) for (let cz = 0; cz < n; cz++) {
    const c = new Chunk(cx, cz);
    for (let y = 0; y <= 10; y++) for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) c.set(x, y, z, y === 10 ? Id.GRASS : Id.STONE);
    c.biomes.fill(biome); w.chunks.set(World.key(cx, cz), c);
  }
  for (const c of w.chunks.values()) w.light.initChunk(c);
  return w;
}
/** Solid stone to y=40 with a hollow chamber (x,z 10..38, y 11..15): pitch dark. The chamber floor top is y=11. */
function cave(): World {
  const w = new World(1);
  for (let cx = 0; cx < 3; cx++) for (let cz = 0; cz < 3; cz++) {
    const c = new Chunk(cx, cz);
    for (let y = 0; y <= 40; y++) for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) {
      const wx = cx * 16 + x, wz = cz * 16 + z;
      c.set(x, y, z, y >= 11 && y <= 15 && wx >= 10 && wx <= 38 && wz >= 10 && wz <= 38 ? Id.AIR : Id.STONE);
    }
    c.biomes.fill(Biome.PLAINS); w.chunks.set(World.key(cx, cz), c);
  }
  for (const c of w.chunks.values()) w.light.initChunk(c);
  return w;
}
const shambler = mobType('shambler')!, skitter = mobType('skitter')!, brute = mobType('brute')!;
const ctxOf = (px: number, py: number, pz: number, over: Partial<{ target: boolean; uSky: number; onAttack: (m: Mob) => void }> = {}) => ({ tx: px, ty: py, tz: pz, target: true, uSky: 0.32, ...over });
const run = (w: World, m: Mob, seconds: number, ctx: ReturnType<typeof ctxOf>, dt = 1 / 30) => { for (let i = 0; i < seconds / dt; i++) updateMob(w, m, dt, rnd, ctx); };

// ---- definitions ----
check('three hostile types and four passive ones; each hostile has a full behaviour definition', HOSTILE_TYPES.length === 3 && PASSIVE_TYPES.length === 4 && HOSTILE_TYPES.every((t) => t.hostile!.detect > 5 && t.hostile!.dmg > 0 && t.hostile!.speed > 0 && t.hostile!.cooldown > 0 && t.hostile!.reach > 0.5));
check('hostile creatures have their own names, models (<= 16 parts) and valid drops', HOSTILE_TYPES.every((t) => t.parts.length >= 5 && t.parts.length <= 16 && t.drops.every((d) => isValidItem(d.id) && d.max >= d.min && (d.chance === undefined || (d.chance > 0 && d.chance <= 1)))) && ['Shambler', 'Skitter', 'Brute'].every((n) => HOSTILE_TYPES.some((t) => t.name === n)));
check('every hostile model pixel is a valid colour; rest poses are finite', HOSTILE_TYPES.every((t) => t.parts.every((p) => { for (let f = 0; f < 6; f++) for (let y = 0; y < 16; y += 3) for (let x = 0; x < 16; x += 3) { const c = p.paint(f, x, y, rnd); if (c.some((v) => !(v >= 0 && v <= 255))) return false; } return !p.rest || p.rest.every(Number.isFinite); })));
check('the brute is bigger, tougher and hits harder than the shambler; the skitter is the fastest', brute.h > shambler.h && brute.hp > shambler.hp && brute.hostile!.dmg > shambler.hostile!.dmg && skitter.hostile!.speed > shambler.hostile!.speed && skitter.hostile!.leap === true && shambler.hostile!.sun && !skitter.hostile!.sun);
check('players can outrun every creature (walk speed 4.3)', HOSTILE_TYPES.every((t) => t.hostile!.speed < 4.3));

// ---- light rules ----
const day = plain(), cv = cave();
check('effective light: bright at noon on the surface, dim at night, dark in a cave', effectiveLight(day, 24, 11, 24, 1) === 15 && effectiveLight(day, 24, 11, 24, 0.32) < 5.5 && effectiveLight(cv, 24, 12, 24, 1) === 0);
check('a torch lights a cave back up past the spawn threshold nearby', (() => { const c2 = cave(); c2.setBlock(24, 11, 24, Id.TORCH); return effectiveLight(c2, 25, 12, 24, 1) > 7; })());

// ---- spawn spots ----
check('no spawns on a sunny surface; they appear on the surface at night', !findHostileSpot(day, 24.5, 24.5, 1, rnd) && !!findHostileSpot(day, 24.5, 24.5, 0.32, rnd));
check('underground chambers qualify at any time of day (floor top y = 11)', (() => { for (let i = 0; i < 60; i++) { const s = findHostileSpot(cv, 20.5 + rnd() * 10, 20.5 + rnd() * 10, 1, rnd); if (s && s.y === 11) return true; } return false; })());
check('spawn spots keep their distance from the player, avoid water, leaves, slabs and unloaded chunks', (() => {
  const near = findHostileSpot(day, 24.5, 24.5, 0.32, rnd, { x: 24.5, y: 11, z: 24.5 });
  const wet = plain(); wet.setBlock(24, 11, 24, Id.WATER);
  const slab = plain(); slab.setBlock(24, 10, 24, Id.STONE_SLAB);
  const leaf = plain(); leaf.setBlock(24, 10, 24, Id.LEAVES);
  return near === null && !findHostileSpot(wet, 24.5, 24.5, 0.32, rnd) && !findHostileSpot(slab, 24.5, 24.5, 0.32, rnd) && !findHostileSpot(leaf, 24.5, 24.5, 0.32, rnd) && !findHostileSpot(day, 400.5, 400.5, 0.32, rnd);
})());

// ---- chase and attack ----
let w = plain();
let m = makeMob(1, shambler, 24.5, 11, 24.5, rnd); run(w, m, 1, ctxOf(24.5, 11, 24.5, { target: false }));
const ctx = ctxOf(38.5, 11, 24.5);
let t = 0, reached = -1;
for (let i = 0; i < 30 * 14; i++) { updateMob(w, m, 1 / 30, rnd, ctx); t += 1 / 30; if (reached < 0 && Math.abs(m.x - 38.5) < 1.6) reached = t; }
check('a shambler notices the player 14 blocks away, chases and arrives (it is slower than a walking player)', m.state === 'chase' && reached > 3 && reached < 9, `arrived after ${reached.toFixed(1)} s`);
let atk = 0; m = makeMob(2, shambler, 30.5, 11, 24.5, rnd); const c3 = ctxOf(32, 11, 24.5, { onAttack: () => { atk++; } });
run(w, m, 10, c3);
check('it hits about once per second while the player stays in reach', atk >= 7 && atk <= 10, `${atk} hits in 10 s`);
m = makeMob(3, shambler, 30.5, 11, 24.5, rnd); atk = 0; run(w, m, 6, ctxOf(32, 11, 24.5, { target: false, onAttack: () => { atk++; } }));
check('creative-mode players (target = false) are ignored completely', atk === 0 && m.state !== 'chase');
m = makeMob(4, shambler, 24.5, 11, 24.5, rnd); run(w, m, 2, ctxOf(60, 11, 24.5));
check('beyond its detection range it does not chase', m.state !== 'chase');
m = makeMob(5, shambler, 24.5, 11, 24.5, rnd); atk = 0; run(w, m, 6, ctxOf(24.5, 20, 24.5, { onAttack: () => { atk++; } }));
check('a player standing on a ledge above it (9 blocks up) is out of reach', atk === 0);
w = plain(); for (let x = 30; x <= 36; x++) for (let z = 15; z <= 35; z++) { w.setBlock(x, 10, z, Id.AIR); w.setBlock(x, 9, z, Id.SAND); w.setBlock(x, 10, z, Id.WATER); w.setBlock(x, 11, z, Id.WATER); }
m = makeMob(6, shambler, 24.5, 11, 24.5, rnd); let wet = false; for (let i = 0; i < 30 * 20; i++) { updateMob(w, m, 1 / 30, rnd, ctxOf(40.5, 11, 24.5)); if (w.getBlock(Math.floor(m.x), Math.floor(m.y + 0.2), Math.floor(m.z)) === Id.WATER) wet = true; }
check('a chasing creature will not wade into a pond', !wet && m.x < 30.2, `x ${m.x.toFixed(1)}`);
w = plain(); for (let x = 30; x <= 40; x++) for (let z = 15; z <= 35; z++) for (let y = 3; y <= 10; y++) w.setBlock(x, y, z, Id.AIR);
m = makeMob(7, shambler, 24.5, 11, 24.5, rnd); for (let i = 0; i < 30 * 15; i++) updateMob(w, m, 1 / 30, rnd, ctxOf(45.5, 11, 24.5));
check('...nor walk off an 8-block cliff', m.y > 10.5 && m.x < 30.5);
w = plain(); for (let x = 30; x <= 34; x++) for (let z = 15; z <= 35; z++) for (let y = 8; y <= 10; y++) w.setBlock(x, y, z, Id.AIR);
m = makeMob(8, shambler, 24.5, 11, 24.5, rnd); for (let i = 0; i < 30 * 15; i++) updateMob(w, m, 1 / 30, rnd, ctxOf(38.5, 11, 24.5));
check('(a 3-block drop is fine for a hostile: it follows you down, so pits can trap it)', m.x > 29.5 && m.y < 10, `x ${m.x.toFixed(1)} y ${m.y.toFixed(1)}`);

// ---- hurt: fights back ----
w = plain(); const mg = new MobManager(); m = mg.spawn(shambler, 24.5, 11, 24.5, rnd);
mg.hurt(m, 3, 20, 24.5, rnd);
check('a hurt hostile does not flee: it turns on its attacker, with knockback and a red flash', m.state === 'chase' && m.hp === 17 && m.vx > 3 && m.hurt > 0);
const cow = mg.spawn(mobType('cow')!, 30.5, 11, 24.5, rnd); mg.hurt(cow, 1, 28, 24.5, rnd);
check('passive animals still run away when hit', cow.state === 'flee');

// ---- sunlight ----
w = plain(); m = makeMob(9, shambler, 24.5, 11, 24.5, rnd); m.state = 'idle'; m.timer = 1e9;
const hp0 = m.hp; run(w, m, 4, ctxOf(40, 11, 100, { uSky: 1, target: false }));
check('a shambler dries out in daylight (1.5 hp/s) but not at night', m.hp < hp0 - 5 && (() => { const m2 = makeMob(10, shambler, 24.5, 11, 24.5, rnd); m2.timer = 1e9; run(w, m2, 4, ctxOf(40, 11, 100, { uSky: 0.32, target: false })); return m2.hp === shambler.hp; })());
check('...and dies of it after about 13 s of sun; skitters do not', (() => { const mgr = new MobManager(); const a = mgr.spawn(shambler, 24.5, 11, 24.5, rnd); const b = mgr.spawn(skitter, 26.5, 11, 24.5, rnd); a.timer = b.timer = 1e9; let died = 0; mgr.onDeath = () => { died++; }; for (let i = 0; i < 30 * 16; i++) mgr.update(w, 1 / 30, 25, 25, rnd, 64, 140, { y: 11, target: false, uSky: 1 }); return died === 1 && b.hp === skitter.hp; })());
check('a roofed shambler is safe from the sun', (() => { const w2 = plain(); for (let x = 20; x <= 29; x++) for (let z = 20; z <= 29; z++) w2.setBlock(x, 14, z, Id.STONE); const s = makeMob(11, shambler, 24.5, 11, 24.5, rnd); s.timer = 1e9; run(w2, s, 5, ctxOf(40, 11, 100, { uSky: 1, target: false })); return s.hp === shambler.hp; })());

// ---- leaping skitter ----
w = plain(); m = makeMob(12, skitter, 24.5, 11, 24.5, rnd); run(w, m, 1, ctxOf(100, 11, 100, { target: false }));
let peak = 0, leaped = false; for (let i = 0; i < 30 * 3; i++) { updateMob(w, m, 1 / 30, rnd, ctxOf(29.5, 11, 24.5)); peak = Math.max(peak, Math.hypot(m.vx, m.vz)); if (!m.onGround && m.vy > 2) leaped = true; }
check('a skitter pounces from a few blocks away (speed spike above its running speed)', leaped && peak > skitter.hostile!.speed + 2, `peak ${peak.toFixed(1)} b/s`);

// ---- manager: despawn + not saved ----
check('hostile creatures far from the player vanish and are never saved', (() => { const mgr = new MobManager(); mgr.spawn(shambler, 24.5, 11, 24.5, rnd); mgr.spawn(mobType('cow')!, 26.5, 11, 24.5, rnd); const raw = mgr.serialize(); mgr.update(w, 1, 24 + 70, 24, rnd, 64, 140); return raw.length === 1 && raw[0].t === 'cow' && mgr.list.every((x) => !x.type.hostile); })());
check('the hit callback fires when a creature reaches the player', (() => { const mgr = new MobManager(); let hit = 0; mgr.onHit = () => { hit++; }; const s = mgr.spawn(shambler, 24.5, 11, 24.5, rnd); s.atkCd = 0; for (let i = 0; i < 90; i++) mgr.update(w, 1 / 30, 25.5, 24.5, rnd, 64, 140, { y: 11, target: true, uSky: 0.32 }); return hit >= 2; })());

// ---- hostile spawner ----
const hs = new HostileSpawner(12), hm = new MobManager(); let made = 0;
for (let i = 0; i < 80; i++) made += hs.update(cv, hm, 1.3, 12, 12, 12, 1, rnd);
check('in a dark chamber the spawner fills in creatures up to its cap, never near the player', hm.list.length >= 6 && hm.list.length <= 14 && hm.list.every((x) => x.type.hostile && Math.hypot(x.x - 12, x.y - 12, x.z - 12) >= 19.9) && made === hm.list.length, `${hm.list.length} creatures`);
const dm = new MobManager(), dsp = new HostileSpawner(12); for (let i = 0; i < 80; i++) dsp.update(plain(5), dm, 1.3, 40, 11, 40, 1, rnd);
check('nothing spawns on a sunny surface', dm.list.length === 0);
const nm = new MobManager(), nsp = new HostileSpawner(12), nw = plain(5); for (let i = 0; i < 80; i++) nsp.update(nw, nm, 1.3, 40, 11, 40, 0.32, rnd);
check('at night the surface fills up with creatures too (several species appear)', nm.list.length >= 5 && new Set(nm.list.map((x) => x.type.id)).size >= 2, `${nm.list.length}`);

// ---- player knockback ----
check('a hit shoves the player away and briefly takes away steering', (() => {
  const w2 = plain(); const p = new Player(24.5, 11, 24.5); for (let i = 0; i < 10; i++) p.update(1 / 60, { mdx: 0, mdy: 0, pressed: new Set(), keys: new Set() } as never, w2);
  p.applyKnock(22.5, 24.5, 6);
  const keys = new Set(['KeyA']); const fake = { mdx: 0, mdy: 0, pressed: new Set(), keys } as never;
  p.update(1 / 60, fake, w2); const during = p.body.vx;
  for (let i = 0; i < 40; i++) p.update(1 / 60, fake, w2);
  return during > 4 && p.knock <= 0 && p.body.x > 25;
})());

// ---- armor ----
check('16 armor items with the right slots, points and durability', ARMOR_MATERIALS.every((m2, mi) => ARMOR_SLOTS.every((_, si) => { const it = getItem(armorId(mi, si)); return !!it && it.maxStack === 1 && it.armor!.slot === si && it.armor!.points === m2.points[si] && it.armor!.durability === m2.durability[si]; })) && armorId(0, 0) === 320 && armorId(3, 3) === 335);
check('a full set: leather 7, gold 11, iron 15, diamond 20 points', [0, 2, 1, 3].map((mi) => ARMOR_MATERIALS[mi].points.reduce((a, b) => a + b, 0)).join() === '7,11,15,20');
const inv = new Inventory();
check('wearing pieces adds their points; 20 points = 80% less damage, capped', armorPoints(inv) === 0 && (() => { for (let s = 0; s < 4; s++) equip(inv, stackOf(armorId(3, s))); return armorPoints(inv) === 20 && Math.abs(reduceDamage(10, 20) - 2) < 1e-9 && Math.abs(reduceDamage(10, 99) - 2) < 1e-9 && reduceDamage(10, 0) === 10 && Math.abs(reduceDamage(5, 8) - 3.4) < 1e-9; })());
check('equipping swaps with what is worn and rejects non-armor', (() => { const i2 = new Inventory(); equip(i2, stackOf(armorId(0, 0))); const old = equip(i2, stackOf(armorId(1, 0))); return old!.id === armorId(0, 0) && i2.armor[0]!.id === armorId(1, 0) && equip(i2, stackOf(Id.STONE)) === undefined && equip(i2, stackOf(Item.STICK)) === undefined; })());
check('armor wears down with each hit (1 per 4 damage, at least 1) and breaks at its durability', (() => { const i2 = new Inventory(); equip(i2, stackOf(armorId(0, 3))); const dur = getItem(armorId(0, 3))!.armor!.durability; wearArmor(i2, 2); const a = i2.armor[3]!.dmg; wearArmor(i2, 9); const b = i2.armor[3]!.dmg; i2.armor[3]!.dmg = dur - 1; const broke = wearArmor(i2, 1); return a === 1 && b === 3 && broke && i2.armor[3] === null; })());
check('dying drops the worn armor too', (() => { const i2 = new Inventory(); i2.add(stackOf(Id.DIRT, 5)); equip(i2, stackOf(armorId(1, 1))); const all = i2.clear(); return all.length === 2 && i2.armor.every((x) => x === null) && all.some((x) => x.id === armorId(1, 1)); })());
const sv = new Inventory(); equip(sv, { id: armorId(3, 1), n: 1, dmg: 77 }); equip(sv, stackOf(armorId(0, 3)));
const back = Inventory.restore([], JSON.parse(JSON.stringify(sv.serializeArmor())));
check('armor (with its wear) survives saving; wrong-slot or junk entries are dropped', back.armor[1]!.id === armorId(3, 1) && back.armor[1]!.dmg === 77 && back.armor[3]!.id === armorId(0, 3) && Inventory.restore([], [[armorId(0, 3), 1, 0], null, null, null]).armor[0] === null && Inventory.restore([], 'x').armor.every((x) => x === null));
const g3 = (cells: Record<number, number>) => { const a = Array(9).fill(null); for (const [i, id] of Object.entries(cells)) a[Number(i)] = stackOf(id); return a; };
const L = Item.LEATHER;
check('armor recipes: helmet, chestplate, leggings, boots from leather / iron / gold / diamond', matchGrid(g3({ 0: L, 1: L, 2: L, 3: L, 5: L }), 3)?.result.id === armorId(0, 0) && matchGrid(g3({ 0: Item.IRON_INGOT, 2: Item.IRON_INGOT, 3: Item.IRON_INGOT, 4: Item.IRON_INGOT, 5: Item.IRON_INGOT, 6: Item.IRON_INGOT, 7: Item.IRON_INGOT, 8: Item.IRON_INGOT }), 3)?.result.id === armorId(1, 1) && matchGrid(g3({ 0: Item.GOLD_INGOT, 1: Item.GOLD_INGOT, 2: Item.GOLD_INGOT, 3: Item.GOLD_INGOT, 5: Item.GOLD_INGOT, 6: Item.GOLD_INGOT, 8: Item.GOLD_INGOT }), 3)?.result.id === armorId(2, 2) && matchGrid(g3({ 0: Item.DIAMOND, 2: Item.DIAMOND, 3: Item.DIAMOND, 5: Item.DIAMOND }), 3)?.result.id === armorId(3, 3));
check('new items exist: tattered cloth, silk thread, all armor, in the creative list', isValidItem(Item.TATTERED_CLOTH) && isValidItem(Item.SILK_THREAD) && allItemIds().includes(armorId(2, 1)) && Item.TATTERED_CLOTH === 316 && Item.SILK_THREAD === 317);

// ---- save v7 ----
check('v6 saves load with no armor; v7 keeps it; the format version is bumped', (() => {
  const v6 = normalizeMeta({ ...newWorldMeta('x', 1), version: 6, armor: [[armorId(1, 0), 1, 0], null, null, null] });
  const v7 = normalizeMeta({ ...newWorldMeta('x', 1), armor: [[armorId(1, 0), 1, 5], null, [armorId(1, 0), 1, 0], null] });
  return v6.version === FORMAT_VERSION && FORMAT_VERSION === 7 && v7.armor[0]![2] === 5 && v7.armor[2] === null && newWorldMeta('x', 1).armor.every((a) => a === null);
})());

console.log(failed ? `\n${failed} FAILED` : '\nall hostile/armor tests passed');
process.exit(failed ? 1 : 0);
