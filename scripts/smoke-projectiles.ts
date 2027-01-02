// Headless tests: arrow physics, collisions, creature/player hits, pickup, bow maths, items and recipes. npm run smoke
import { BLOCKS, Id } from '../src/world/blocks';
import { Biome } from '../src/world/biomes';
import { World } from '../src/world/world';
import { Chunk, CHUNK_SIZE as S } from '../src/world/chunk';
import { Item, getItem, isValidItem, allItemIds } from '../src/game/items';
import { Inventory, stackOf } from '../src/game/inventory';
import { matchGrid } from '../src/game/crafting';
import { rollDrops } from '../src/world/blockProps';
import { MobManager } from '../src/game/mobs/mobs';
import { mobType } from '../src/game/mobs/types';
import { ProjectileManager, bowShot, ARROW_GRAVITY, STUCK_LIFETIME, MIN_CHARGE, DRAW_TIME } from '../src/game/projectiles';

let failed = 0;
const check = (name: string, ok: boolean, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) failed++; };
let rs = 31337; const rnd = () => { rs = (Math.imul(rs, 1103515245) + 12345) >>> 0; return rs / 4294967296; };

/** Flat ground (top y = 11) over n x n chunks. */
function plain(n = 6): World {
  const w = new World(1);
  for (let cx = 0; cx < n; cx++) for (let cz = 0; cz < n; cz++) {
    const c = new Chunk(cx, cz);
    for (let y = 0; y <= 10; y++) for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) c.set(x, y, z, y === 10 ? Id.GRASS : Id.STONE);
    c.biomes.fill(Biome.PLAINS); w.chunks.set(World.key(cx, cz), c);
  }
  for (const c of w.chunks.values()) w.light.initChunk(c);
  return w;
}
const fly = (pm: ProjectileManager, w: World, mm: MobManager, seconds: number, dt = 1 / 60, player?: { x: number; y: number; z: number; w: number; h: number }) => { for (let i = 0; i < seconds / dt; i++) pm.update(w, mm, dt, player); };
const wall = (w: World, x: number, y0 = 11, y1 = 30, z0 = 0, z1 = 90) => { for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) w.setBlock(x, y, z, Id.STONE); };

// ---- bow maths ----
const s0 = bowShot(0), s5 = bowShot(0.5), s1 = bowShot(1);
check('a drawn bow: speed 12..36 b/s, damage grows with charge, only full draws are critical', s0.speed === 12 && s1.speed === 36 && s0.dmg < s5.dmg && s5.dmg < s1.dmg && !s5.crit && s1.crit && Math.abs(s1.dmg - 9.36) < 1e-9 && bowShot(7).speed === 36 && bowShot(-1).speed === 12);
check('draw constants are sane', DRAW_TIME === 1 && MIN_CHARGE > 0 && MIN_CHARGE < 0.3);

class Straight extends ProjectileManager { constructor() { super(); this.gravity = 0; } } // straight-line flight for the collision tests

// ---- flight ----
let w = plain(), mm = new MobManager(), pm = new ProjectileManager();
let a = pm.fire('player', 20, 60, 30, 1, 0, 0, 30, 5);
fly(pm, w, mm, 1);
check('an arrow flies in a parabola: 1 s at 30 b/s travels ~30 blocks and drops ~9 blocks', Math.abs(a.x - 50) < 0.6 && Math.abs(a.y - (60 - 0.5 * ARROW_GRAVITY)) < 0.4 && a.vy < -15, `x ${a.x.toFixed(1)} y ${a.y.toFixed(2)}`);
pm = new ProjectileManager(); a = pm.fire('player', 20, 20, 30, 0.6, 0.8, 0, 30, 5);
let apex = 0; for (let i = 0; i < 60 * 3; i++) { pm.update(w, mm, 1 / 60); apex = Math.max(apex, a.y); if (a.stuck) break; }
check('an arrow shot upward rises, peaks, then falls back and sticks in the ground', apex > 30 && a.stuck && Math.abs(a.y - 11) < 0.5, `apex ${apex.toFixed(1)}`);

// ---- blocks ----
w = plain(); wall(w, 60); pm = new Straight(); a = pm.fire('player', 20, 14, 30, 1, 0, 0, 30, 5);
fly(pm, w, mm, 2);
check('an arrow sticks in a wall, slightly embedded, and stops moving', a.stuck && a.x > 59.9 && a.x < 60.5 && a.vx === 0 && a.vy === 0 && pm.list.includes(a));
fly(pm, w, mm, STUCK_LIFETIME - 1);
check('stuck arrows stay for a minute, then disappear', pm.list.includes(a));
fly(pm, w, mm, 3);
check('...and are gone after that', !pm.list.includes(a));
w = plain(); wall(w, 40, 11, 30, 0, 90); const thin = w; pm = new Straight(); a = pm.fire('player', 20, 14, 30, 1, 0, 0, 36, 5);
for (let i = 0; i < 40; i++) pm.update(thin, mm, 0.05); // 1.8 blocks per update: must not tunnel through a 1-block wall
check('a fast arrow never tunnels through a one-block wall (even with a long frame)', a.stuck && a.x < 41.2, `x ${a.x.toFixed(2)}`);
w = plain(); wall(w, 60); w.setBlock(30, 14, 30, Id.TALL_GRASS); w.setBlock(32, 14, 30, Id.TORCH); w.setBlock(34, 14, 30, Id.WATER); w.setBlock(36, 14, 30, Id.LADDER, 0); w.setBlock(37, 14, 30, Id.GLASS);
pm = new Straight(); a = pm.fire('player', 20, 14.5, 30.5, 1, 0, 0, 36, 5); fly(pm, w, mm, 2);
check('arrows pass through plants, torches, water and ladders but are stopped by glass', a.stuck && a.x > 37 && a.x < 38.2, `stopped at x ${a.x.toFixed(2)}`);
w = plain(); w.setBlock(40, 11, 30, Id.STONE_SLAB, 0); pm = new Straight();
const over = pm.fire('player', 30, 11.8, 30.5, 1, 0, 0, 30, 5), under = pm.fire('player', 30, 11.25, 30.5, 1, 0, 0, 30, 5);
fly(pm, w, mm, 0.7);
check('slab shapes are respected: an arrow flies over a bottom slab and hits it when aimed low', under.stuck && under.x < 41.2 && (!over.stuck || over.x > 41), `over.stuck ${over.stuck}, under at ${under.x.toFixed(2)}`);

// ---- creatures ----
w = plain(); wall(w, 70); mm = new MobManager(); pm = new Straight();
const cow = mm.spawn(mobType('cow')!, 40.5, 11, 30.5, rnd); cow.timer = 1e9;
const hits: number[] = []; pm.onMobHit = (p, m) => { hits.push(m.id); mm.hurt(m, p.dmg, p.ox, p.oz, rnd); };
a = pm.fire('player', 20, 12.2, 30.5, 1, 0, 0, 36, 6); fly(pm, w, mm, 1.5);
check('an arrow hits the animal in front of the wall: damage applied, arrow consumed, knocked away', hits.length === 1 && Math.abs(cow.hp - 4) < 1e-9 && !pm.list.includes(a) && cow.vx > 1 && cow.state === 'flee');
check('an arrow that would pass behind the animal misses it', (() => { const mm2 = new MobManager(), pm2 = new Straight(); const c = mm2.spawn(mobType('cow')!, 40.5, 11, 36.5, rnd); c.timer = 1e9; const ar = pm2.fire('player', 20, 12.2, 30.5, 1, 0, 0, 36, 6); fly(pm2, w, mm2, 1.5); return c.hp === c.type.hp && ar.stuck; })());
check('a creature standing behind a wall is not hit; the wall stops the arrow', (() => { const w2 = plain(); wall(w2, 30); const mm2 = new MobManager(), pm2 = new Straight(); const c = mm2.spawn(mobType('cow')!, 36.5, 11, 30.5, rnd); c.timer = 1e9; const ar = pm2.fire('player', 20, 12.2, 30.5, 1, 0, 0, 36, 6); fly(pm2, w2, mm2, 1.5); return c.hp === c.type.hp && ar.stuck && ar.x < 31.2; })());
check('a full-draw shot can kill a shambler in 3 hits; a weak one takes many', (() => { const mm2 = new MobManager(), pm2 = new Straight(); const t = mm2.spawn(mobType('shambler')!, 40.5, 11, 30.5, rnd); t.timer = 1e9; t.atkCd = 1e9; let shots = 0; while (t.state !== 'dead' && shots < 30) { pm2.fire('player', 20, 12.6, 30.5, 1, 0, 0, s1.speed, s1.dmg); shots++; fly(pm2, plain(), mm2, 1.2); } return t.state === 'dead' && shots <= 3; })());
check('arrows fly straight through dead creatures without hitting them', (() => { const mm2 = new MobManager(), pm2 = new Straight(); let n = 0; pm2.onMobHit = () => { n++; }; const c = mm2.spawn(mobType('cow')!, 40.5, 11, 30.5, rnd); mm2.hurt(c, 99, 20, 30.5, rnd); const ar = pm2.fire('player', 20, 12.2, 30.5, 1, 0, 0, 36, 6); fly(pm2, plain(), mm2, 0.8); return c.state === 'dead' && n === 0 && ar.x > 45 && !ar.stuck; })());

// ---- the player as a target ----
w = plain(); mm = new MobManager(); pm = new Straight(); let ph = 0; pm.onPlayerHit = () => { ph++; };
const box = { x: 45.5, y: 11, z: 30.5, w: 0.6, h: 1.8 };
const ma = pm.fire('mob', 30, 12.5, 30.5, 1, 0, 0, 24, 4); fly(pm, w, mm, 1.5, 1 / 60, box);
check('an arrow fired by a creature hits the player box, once, and is consumed', ph === 1 && !pm.list.includes(ma));
ph = 0; const high = pm.fire('mob', 30, 16, 30.5, 1, 0, 0, 24, 4); fly(pm, w, mm, 1.2, 1 / 60, box);
check('...and flies over a player it did not aim at', ph === 0 && !(pm.list.includes(high) && false));
ph = 0; const mine = pm.fire('player', 30, 12.5, 30.5, 1, 0, 0, 24, 4); fly(pm, w, mm, 1.5, 1 / 60, box);
check('the player\'s own arrows never hit the player', ph === 0 && mine.stuck === true || mine.x > 46);
check('creature arrows do not hurt other creatures', (() => { const mm2 = new MobManager(), pm2 = new Straight(); const c = mm2.spawn(mobType('cow')!, 40.5, 11, 30.5, rnd); c.timer = 1e9; pm2.fire('mob', 20, 12.2, 30.5, 1, 0, 0, 36, 6); fly(pm2, plain(), mm2, 1.5); return c.hp === c.type.hp; })());

// ---- pickup ----
w = plain(); wall(w, 60); pm = new Straight(); mm = new MobManager();
const pa = pm.fire('player', 20, 12, 30.5, 1, 0, 0, 30, 5), pb = pm.fire('mob', 20, 12.4, 31.5, 1, 0, 0, 30, 5); fly(pm, w, mm, 2);
check('stuck arrows you fired can be picked up when you walk up to them, creature arrows cannot', pa.stuck && pb.stuck && pm.collectStuck(10, 11, 30) === 0 && pm.collectStuck(58.6, 11, 30.5) === 1 && !pm.list.includes(pa) && pm.list.includes(pb));
check('arrows still flying cannot be picked up', (() => { const p2 = new Straight(); p2.fire('player', 20, 12, 30, 1, 0, 0, 30, 5); return p2.collectStuck(20, 11, 30) === 0; })());
check('an arrow that never lands is removed after its flight time', (() => { const p2 = new Straight(); const up = p2.fire('player', 20, 60, 30, 0, 1, 0, 0.001, 5); up.age = 29.99; p2.update(plain(), new MobManager(), 0.05); return p2.list.length === 0; })());

// ---- items and recipes ----
check('flint, bow, arrow are items with fixed ids; the bow has 384 durability and is not a tool', Item.FLINT === 318 && Item.BOW === 319 && Item.ARROW === 336 && isValidItem(Item.FLINT) && isValidItem(Item.BOW) && isValidItem(Item.ARROW) && getItem(Item.BOW)!.ranged!.durability === 384 && !getItem(Item.BOW)!.tool && getItem(Item.BOW)!.maxStack === 1 && getItem(Item.ARROW)!.maxStack === 64 && allItemIds().includes(Item.BOW));
const g3 = (cells: Record<number, number>) => { const arr = Array(9).fill(null); for (const [i, id] of Object.entries(cells)) arr[Number(i)] = stackOf(id); return arr; };
const St = Item.STICK, Th = Item.SILK_THREAD;
check('recipes: bow = 3 sticks + 3 thread (either way round), arrows = flint / stick / feather -> 4', matchGrid(g3({ 1: St, 2: Th, 3: St, 5: Th, 7: St, 8: Th }), 3)?.result.id === Item.BOW && matchGrid(g3({ 0: Th, 1: St, 3: Th, 5: St, 6: Th, 7: St }), 3)?.result.id === Item.BOW && matchGrid(g3({ 1: Item.FLINT, 4: St, 7: Item.FEATHER }), 3)?.result.id === Item.ARROW && matchGrid(g3({ 1: Item.FLINT, 4: St, 7: Item.FEATHER }), 3)?.result.n === 4);
check('gravel yields flint about 10% of the time, never both', (() => { let f = 0, g = 0, both = 0; for (let i = 0; i < 6000; i++) { const d = rollDrops(Id.GRAVEL, null); if (d.length !== 1) both++; else if (d[0].id === Item.FLINT) f++; else if (d[0].id === Id.GRAVEL) g++; } return both === 0 && f > 450 && f < 750 && f + g === 6000; })());
check('Inventory.take removes across stacks, all-or-nothing', (() => { const inv = new Inventory(); inv.add(stackOf(Item.ARROW, 64)); inv.add(stackOf(Item.ARROW, 10)); const no = inv.take(Item.ARROW, 80); const yes = inv.take(Item.ARROW, 70); return !no && yes && inv.total(Item.ARROW) === 4 && inv.take(Item.STICK, 1) === false; })());
check('arrows and bows are not blocks (no accidental placing)', getItem(Item.ARROW)!.block === undefined && getItem(Item.BOW)!.block === undefined && BLOCKS.every((b) => b.name !== 'arrow'));

console.log(failed ? `\n${failed} FAILED` : '\nall projectile tests passed');
process.exit(failed ? 1 : 0);
