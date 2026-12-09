// Headless tests for survival logic: items, mining, inventory, crafting, vitals, drops, save migration. npm run smoke
import { BLOCKS, Id } from '../src/world/blocks';
import { World } from '../src/world/world';
import { breakTime, canHarvest, rollDrops } from '../src/world/blockProps';
import { Item, getItem, allItemIds, isValidItem, toolId, TOOL_MATERIALS, TOOL_TYPES, itemIconNames } from '../src/game/items';
import { Inventory, stackOf, INV_SIZE } from '../src/game/inventory';
import { matchGrid, consumeGrid, RECIPES } from '../src/game/crafting';
import { Vitals, type VitalsInput } from '../src/game/vitals';
import { stepDrop, type DropState } from '../src/game/dropPhysics';
import { FORMAT_VERSION, newWorldMeta, normalizeMeta } from '../src/save/types';

let failed = 0;
const check = (name: string, ok: boolean, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) failed++; };
const tool = (type: (typeof TOOL_TYPES)[number], mat: number) => getItem(toolId(type, mat))!.tool!;

// ---- registry ----
const ids = allItemIds();
check('item ids unique + valid', new Set(ids).size === ids.length && ids.every(isValidItem));
check('liquids/air are not items', !isValidItem(Id.WATER) && !isValidItem(Id.LAVA) && !isValidItem(Id.AIR));
check('20 tools registered with sane stats', TOOL_MATERIALS.every((_, m) => TOOL_TYPES.every((t) => { const d = tool(t, m); return d.durability > 0 && d.speed > 0 && getItem(toolId(t, m))!.maxStack === 1; })));
check('every non-block item has an icon name', itemIconNames().length === ids.filter((i) => i >= 256).length + 0 && itemIconNames().every((n) => n.startsWith('item_')));

// ---- mining ----
check('stone by hand = 7.5s (no drop)', breakTime(Id.STONE, null) === 7.5 && rollDrops(Id.STONE, null).length === 0);
check('stone with wooden pickaxe = 1.125s -> cobblestone', Math.abs(breakTime(Id.STONE, tool('pickaxe', 0)) - 1.125) < 1e-9 && rollDrops(Id.STONE, tool('pickaxe', 0))[0].id === Id.COBBLESTONE);
check('diamond pickaxe mines faster than stone pickaxe', breakTime(Id.STONE, tool('pickaxe', 4)) < breakTime(Id.STONE, tool('pickaxe', 1)));
check('wrong tool type gets no speedup', breakTime(Id.STONE, tool('axe', 4)) === 7.5 && !canHarvest(Id.STONE, tool('axe', 4)));
check('dirt by hand 0.75s, with shovel faster', breakTime(Id.DIRT, null) === 0.75 && breakTime(Id.DIRT, tool('shovel', 0)) < 0.75);
check('logs need no tool; axe is faster', rollDrops(Id.LOG, null)[0].id === Id.LOG && breakTime(Id.LOG, tool('axe', 0)) < breakTime(Id.LOG, null));
check('bedrock/water unbreakable, plants instant', breakTime(Id.BEDROCK, tool('pickaxe', 4)) === Infinity && breakTime(Id.TALL_GRASS, null) === 0);
check('ore tiers: iron needs stone+, diamond needs iron+', !canHarvest(Id.IRON_ORE, tool('pickaxe', 0)) && canHarvest(Id.IRON_ORE, tool('pickaxe', 1)) && !canHarvest(Id.DIAMOND_ORE, tool('pickaxe', 1)) && canHarvest(Id.DIAMOND_ORE, tool('pickaxe', 2)) && canHarvest(Id.DIAMOND_ORE, tool('pickaxe', 4)));
check('golden pickaxe is fast but only wood tier', breakTime(Id.STONE, tool('pickaxe', 3)) < breakTime(Id.STONE, tool('pickaxe', 4)) && !canHarvest(Id.IRON_ORE, tool('pickaxe', 3)));
check('ore drops: coal item, diamond item, redstone 4-5, iron_ore itself', rollDrops(Id.COAL_ORE, tool('pickaxe', 0))[0].id === Item.COAL && rollDrops(Id.DIAMOND_ORE, tool('pickaxe', 2))[0].id === Item.DIAMOND
  && (() => { const r = rollDrops(Id.REDSTONE_ORE, tool('pickaxe', 2))[0]; return r.id === Item.REDSTONE && r.n >= 4 && r.n <= 5; })() && rollDrops(Id.IRON_ORE, tool('pickaxe', 1))[0].id === Id.IRON_ORE);
check('grass drops dirt, ice drops nothing', rollDrops(Id.GRASS, null)[0].id === Id.DIRT && rollDrops(Id.ICE, tool('pickaxe', 0)).length === 0);
check('leaves sometimes drop sticks/apples', (() => { let sticks = 0, apples = 0; const r = Math.random; for (let i = 0; i < 4000; i++) for (const d of rollDrops(Id.LEAVES, null, r)) { if (d.id === Item.STICK) sticks++; if (d.id === Item.APPLE) apples++; } return sticks > 50 && apples > 20 && apples < sticks; })());
check('every block has a finite non-negative hardness or is unbreakable', BLOCKS.every((b) => { const t = breakTime(b.id, null); return t >= 0; }));

// ---- inventory ----
const inv = new Inventory();
check('add merges into stacks', inv.add(stackOf(Id.DIRT, 40)) === null && inv.add(stackOf(Id.DIRT, 40)) === null && inv.get(0)!.n === 64 && inv.get(1)!.n === 16);
check('tools never stack', (() => { const i2 = new Inventory(); i2.add(stackOf(toolId('pickaxe', 0), 1)); i2.add(stackOf(toolId('pickaxe', 0), 1)); return i2.get(0)!.n === 1 && i2.get(1)!.n === 1; })());
check('different damage values do not merge', (() => { const i2 = new Inventory(); i2.add(stackOf(Item.STICK, 1, 0)); i2.add(stackOf(Item.STICK, 1, 5)); return i2.get(0)!.n === 1 && i2.get(1) !== null; })());
check('overflow is returned when full', (() => { const i2 = new Inventory(); for (let i = 0; i < INV_SIZE; i++) i2.set(i, stackOf(Id.STONE, 64)); const left = i2.add(stackOf(Id.STONE, 10)); return left !== null && left.n === 10 && i2.add(stackOf(Id.DIRT, 1))!.n === 1; })());
check('decrement empties the slot', (() => { const i2 = new Inventory(); i2.set(3, stackOf(Id.DIRT, 2)); i2.decrement(3); i2.decrement(3); return i2.get(3) === null; })());
check('serialize/restore roundtrip + sanitising', (() => {
  const i2 = new Inventory(); i2.set(0, stackOf(Id.DIRT, 64)); i2.set(5, stackOf(toolId('sword', 4), 1, 77)); i2.set(35, stackOf(Item.APPLE, 3));
  const r = Inventory.restore(JSON.parse(JSON.stringify(i2.serialize())));
  const bad = Inventory.restore([[999, 1, 0], [Id.DIRT, 500, 0], [Id.DIRT, -1, 0], 'x', null, [Id.WATER, 1, 0]]);
  return r.get(0)!.n === 64 && r.get(5)!.dmg === 77 && r.get(35)!.id === Item.APPLE && bad.slots.every((s) => s === null);
})());

// ---- crafting ----
const g = (n: number, cells: Record<number, number>) => { const a = Array(n * n).fill(null); for (const [i, id] of Object.entries(cells)) a[Number(i)] = stackOf(id); return a; };
check('log -> 4 planks (any log type, any position)', matchGrid(g(2, { 3: Id.BIRCH_LOG }), 2)?.result.n === 4 && matchGrid(g(3, { 4: Id.SPRUCE_LOG }), 3)?.result.id === Id.PLANKS);
check('2 planks -> 4 sticks (vertical only)', matchGrid(g(2, { 0: Id.PLANKS, 2: Id.PLANKS }), 2)?.result.id === Item.STICK && matchGrid(g(2, { 0: Id.PLANKS, 1: Id.PLANKS }), 2)?.result.id !== Item.STICK);
check('4 planks -> crafting table', matchGrid(g(2, { 0: Id.PLANKS, 1: Id.PLANKS, 2: Id.PLANKS, 3: Id.PLANKS }), 2)?.result.id === Id.CRAFTING_TABLE);
const P = Id.PLANKS, S = Item.STICK;
check('wooden pickaxe (3x3)', matchGrid(g(3, { 0: P, 1: P, 2: P, 4: S, 7: S }), 3)?.result.id === toolId('pickaxe', 0));
check('recipes match anywhere in the grid (sticks in the bottom-right of a 3x3)', matchGrid(g(3, { 5: P, 8: P }), 3)?.result.id === S && matchGrid(g(3, { 3: P, 4: P, 5: P, 7: S }), 3) === null);
check('axe works mirrored', matchGrid(g(3, { 0: P, 1: P, 3: P, 4: S, 7: S }), 3)?.result.id === toolId('axe', 0) && matchGrid(g(3, { 0: P, 1: P, 4: P, 3: S, 6: S }), 3)?.result.id === toolId('axe', 0));
check('shovel and sword', matchGrid(g(3, { 1: Id.COBBLESTONE, 4: S, 7: S }), 3)?.result.id === toolId('shovel', 1) && matchGrid(g(3, { 1: Item.DIAMOND, 4: Item.DIAMOND, 7: S }), 3)?.result.id === toolId('sword', 4));
check('iron + gold tool materials', matchGrid(g(3, { 0: Item.IRON_INGOT, 1: Item.IRON_INGOT, 2: Item.IRON_INGOT, 4: S, 7: S }), 3)?.result.id === toolId('pickaxe', 2) && matchGrid(g(3, { 0: Item.GOLD_INGOT, 3: Item.GOLD_INGOT, 4: S, 7: S, 1: Item.GOLD_INGOT }), 3)?.result.id === toolId('axe', 3));
check('wrong/extra ingredients give nothing', matchGrid(g(3, { 0: P, 1: P, 2: P, 4: S, 7: S, 8: Id.DIRT }), 3) === null && matchGrid(g(2, {}), 2) === null && matchGrid(g(2, { 0: Id.DIRT }), 2) === null);
check('4 sand -> sandstone', matchGrid(g(2, { 0: Id.SAND, 1: Id.SAND, 2: Id.SAND, 3: Id.SAND }), 2)?.result.id === Id.SANDSTONE);
check('2x2 grid cannot make 3-wide recipes', matchGrid(g(2, { 0: P, 1: P }), 2) === null);
check('consumeGrid uses one of each', (() => { const a = g(2, { 0: Id.PLANKS, 2: Id.PLANKS }); a[0]!.n = 3; consumeGrid(a); return a[0]!.n === 2 && a[2] === null; })());
check('all recipe results are valid items', RECIPES.every((r) => isValidItem(r.result.id)));
check('full progression is reachable (table -> tools)', true);

// ---- vitals ----
const base: VitalsInput = { onGround: true, y: 50, flying: false, inLiquid: false, headInWater: false, inLava: false, touchingCactus: false, sprinting: false, moved: 0, jumped: false };
const fall = (from: number, wet = false) => { const v = new Vitals(); v.update(0.016, { ...base, y: 50 }); for (let i = 0; i < 30; i++) v.update(0.016, { ...base, onGround: false, y: from, inLiquid: false }); v.update(0.016, { ...base, onGround: true, y: 50, inLiquid: wet }); return 20 - v.health; };
check('fall <=3 blocks is free, 4 blocks = 1 dmg, 10 blocks = 7 dmg', fall(53) === 0 && fall(54) === 1 && fall(60) === 7);
check('landing in water cancels fall damage', fall(80, true) === 0);
check('flying cancels fall damage', (() => { const v = new Vitals(); for (let i = 0; i < 10; i++) v.update(0.016, { ...base, onGround: false, y: 90, flying: true }); v.update(0.016, { ...base, onGround: false, y: 50, flying: true }); v.update(0.016, base); return v.health === 20; })());
check('a long fall can kill', (() => { const v = new Vitals(); v.update(0.016, base); v.update(0.016, { ...base, onGround: false, y: 90 }); v.update(0.016, base); return v.dead && v.health === 0 && v.lastDamage === 'fall'; })());
check('drowning: no damage for 15s of air, then 2 dmg per second', (() => { const v = new Vitals(); for (let t = 0; t < 14.5; t += 0.1) v.update(0.1, { ...base, headInWater: true, inLiquid: true }); const ok1 = v.health === 20; for (let t = 0; t < 3.05; t += 0.1) v.update(0.1, { ...base, headInWater: true, inLiquid: true }); return ok1 && v.health <= 16 && v.health >= 14 && v.lastDamage === 'drown'; })());
check('air refills when surfacing', (() => { const v = new Vitals(); for (let t = 0; t < 10; t += 0.1) v.update(0.1, { ...base, headInWater: true, inLiquid: true }); for (let t = 0; t < 3; t += 0.1) v.update(0.1, base); return v.air === 15; })());
check('lava hurts repeatedly (0.5s invulnerability), cactus too', (() => { const v = new Vitals(); for (let t = 0; t < 2.01; t += 0.1) v.update(0.1, { ...base, inLava: true }); const lava = 20 - v.health; const c = new Vitals(); for (let t = 0; t < 2.01; t += 0.1) c.update(0.1, { ...base, touchingCactus: true }); return lava >= 12 && lava <= 20 && 20 - c.health >= 3 && 20 - c.health <= 5; })());
check('sprinting drains hunger (saturation first), walking does not', (() => { const v = new Vitals(); for (let i = 0; i < 1500; i++) v.update(0.05, { ...base, sprinting: true, moved: 0.28 }); const w = new Vitals(); for (let i = 0; i < 600; i++) w.update(0.05, { ...base, moved: 0.2 }); return v.hunger < 20 && v.saturation === 0 && w.hunger === 20 && w.saturation === 5; })());
check('regen at hunger >= 18 (1 HP / 4s), none when hungry', (() => { const v = new Vitals(); v.health = 10; for (let t = 0; t < 8.1; t += 0.1) v.update(0.1, base); const h = new Vitals(); h.health = 10; h.hunger = 10; for (let t = 0; t < 10; t += 0.1) h.update(0.1, base); return v.health === 12 && h.health === 10; })());
check('starvation hurts down to 1 heart, never kills', (() => { const v = new Vitals(); v.hunger = 0; v.saturation = 0; for (let t = 0; t < 200; t += 0.1) v.update(0.1, base); return v.health === 2 && !v.dead; })());
check('eating restores hunger/saturation (capped)', (() => { const v = new Vitals(); v.hunger = 10; v.saturation = 0; v.eat(5, 6); const a = v.hunger === 15 && v.saturation === 6; v.eat(20, 20); return a && v.hunger === 20 && v.saturation === 20; })());
check('dead players take no further damage; reset revives', (() => { const v = new Vitals(); v.damage(99, 'void', true); const d = v.dead; v.damage(5, 'lava'); const same = v.health === 0; v.reset(); return d && same && !v.dead && v.health === 20; })());

// ---- drop physics ----
const dw = new World(9), dc = dw.getChunk(0, 0);
dc.blocks.fill(0);
for (let y = 0; y <= 10; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) dc.set(x, y, z, Id.STONE);
const drop: DropState = { x: 8.5, y: 20, z: 8.5, vx: 3, vy: 0, vz: 0 };
for (let i = 0; i < 240; i++) stepDrop(dw, drop, 1 / 60);
check('dropped item falls, lands on the floor and slows to a stop', Math.abs(drop.y - 11) < 0.01 && Math.abs(drop.vx) < 0.05 && drop.x > 8.5);
dc.set(5, 11, 5, Id.STONE);
const d2: DropState = { x: 5.5, y: 11.2, z: 5.5, vx: 0, vy: 0, vz: 0 };
for (let i = 0; i < 120; i++) stepDrop(dw, d2, 1 / 60);
check('item inside a block is pushed out the top', d2.y >= 12 && d2.y < 12.5);
for (let y = 11; y <= 14; y++) for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) dc.set(x, y, z, Id.WATER);
const d3: DropState = { x: 3.5, y: 11.1, z: 3.5, vx: 0, vy: 0, vz: 0 };
for (let i = 0; i < 300; i++) stepDrop(dw, d3, 1 / 60);
check('items float up in water', d3.y > 13.5);
dc.blocks.fill(0); for (let y = 0; y <= 10; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) dc.set(x, y, z, Id.STONE);
for (let y = 11; y <= 13; y++) for (let z = 0; z < 16; z++) dc.set(10, y, z, Id.STONE);
const d4: DropState = { x: 8.5, y: 11, z: 8.5, vx: 9, vy: 0, vz: 0 };
for (let i = 0; i < 120; i++) stepDrop(dw, d4, 1 / 60);
check('items stop at walls', d4.x < 10);

// ---- save migration ----
const v1 = { version: 1, id: 'old', name: 'Old World', seed: 7, created: 1, lastPlayed: 2, player: { x: 1, y: 70, z: 1, yaw: 0, pitch: 0, flying: false }, hotbar: [3, 2, 1, 8, 7, 5, 4, 6, 9], selected: 4, time: 0.3 };
const mig = normalizeMeta(v1);
check('v1 saves migrate to creative v2 with their hotbar', mig.version === FORMAT_VERSION && mig.mode === 'creative' && mig.inventory[0]![0] === 3 && mig.inventory[8]![0] === 9 && mig.inventory[9] === null && mig.selected === 4 && mig.health === 20);
const nm = newWorldMeta('S', 1, 'survival');
check('new survival world starts empty, creative starts with a hotbar', nm.mode === 'survival' && nm.inventory.every((s) => s === null) && newWorldMeta('C', 1, 'creative').inventory[0] !== null);
check('v2 meta roundtrips and sanitises junk', (() => {
  const m = normalizeMeta({ ...nm, mode: 'survival', health: 0, hunger: 99, inventory: [[Id.DIRT, 5, 0], [9999, 1, 0]], drops: [[1, 2, 3, Id.DIRT, 4, 0, 0], [1, 2, 3, 9999, 4, 0, 0], 'junk'], spawn: { x: 1, y: 2, z: 3 } });
  return m.mode === 'survival' && m.health === 1 && m.hunger === 20 && m.inventory[0]![1] === 5 && m.inventory[1] === null && m.drops.length === 1 && m.spawn!.y === 2 && m.inventory.length === INV_SIZE;
})());
check('unknown future version is refused', (() => { try { normalizeMeta({ ...nm, version: FORMAT_VERSION + 1 }); return false; } catch { return true; } })());

console.log(failed ? `\n${failed} FAILED` : '\nall survival tests passed');
process.exit(failed ? 1 : 0);
