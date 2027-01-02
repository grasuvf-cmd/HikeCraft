import { raycast, type Hit } from './raycast';
import { overlapsBlock } from './physics';
import { BLOCKS, Id } from '../world/blocks';
import { breakTime, rollDrops } from '../world/blockProps';
import { CHUNK_HEIGHT } from '../world/chunk';
import { getItem, Item, type ItemDef } from './items';
import { FULL_BLOCK_OF_SLAB, DIR_VEC } from '../world/shapes';
import { equip } from './armor';
import { bowShot, DRAW_TIME, MIN_CHARGE, type ProjectileManager } from './projectiles';
import type { Stack } from './inventory';
import type { Input } from './input';
import type { Player } from './player';
import type { World } from '../world/world';
import type { Inventory } from './inventory';
import type { Vitals } from './vitals';
import type { DropManager } from './drops';
import type { MobManager, Mob } from './mobs/mobs';
import type { GameMode } from '../save/types';

export const REACH = 6;
/** Right-clicking these does something else, so a bow is not drawn while aiming at them. */
const INTERACTIVE = new Set<number>([Id.CRAFTING_TABLE, Id.CHEST, Id.FURNACE, Id.FURNACE_LIT, Id.DOOR_LOWER, Id.DOOR_UPPER, Id.BED_FOOT, Id.BED_HEAD]);
export interface InteractCtx { mode: GameMode; inv: Inventory; vitals: Vitals; drops: DropManager; mobs: MobManager; projectiles: ProjectileManager; sleep(x: number, y: number, z: number): void; openContainer(kind: 'crafting' | 'chest' | 'furnace', x: number, y: number, z: number): void }

/** Hotbar selection, mining (with progress), placing, eating, dropping and opening the crafting table. */
export class Interaction {
  hit: Hit | null = null;
  selected = 0;
  mining: { x: number; y: number; z: number; progress: number } | null = null;
  eating = 0;
  targetMob: Mob | null = null;
  /** How far the bow is drawn, 0..1 (for the HUD). */
  draw = 0;
  private drawT = -1;
  private attackCd = 0;
  private cooldown = 0;

  update(dt: number, input: Input, player: Player, world: World, c: InteractCtx): void {
    const [ex, ey, ez] = player.eye();
    const [dx, dy, dz] = player.dir();
    this.hit = raycast(world, ex, ey, ez, dx, dy, dz, REACH, (id) => id === 0 || !!BLOCKS[id].liquid);

    if (input.wheel) this.selected = (((this.selected + input.wheel) % 9) + 9) % 9;
    for (let i = 0; i < 9; i++) if (input.pressed.has(`Digit${i + 1}`)) this.selected = i;
    this.cooldown -= dt;

    const held = c.inv.get(this.selected);
    const def = held ? getItem(held.id) : undefined;
    const tool = def?.tool ?? null;
    const h = this.hit;

    // drop one item (survival)
    if (input.pressed.has('KeyQ') && held && c.mode === 'survival') {
      c.inv.decrement(this.selected);
      c.drops.spawn(ex + dx * 0.4, ey - 0.3 + dy * 0.4, ez + dz * 0.4, { id: held.id, n: 1, dmg: held.dmg }, [dx * 5, dy * 5 + 1.5, dz * 5], 1.5);
    }

    // ---- left button: attack an animal if one is closer than the block, otherwise mine ----
    this.attackCd -= dt;
    const mh = c.mobs.raycast(ex, ey, ez, dx, dy, dz, REACH);
    const mobTarget = mh && mh.t < (h ? h.dist : Infinity) ? mh : null;
    this.targetMob = mobTarget ? mobTarget.mob : null;
    if (input.buttons.has(0) && mobTarget) {
      this.mining = null;
      if (this.attackCd <= 0) {
        const b = player.body, falling = b.vy < -1 && !b.onGround && !player.flying; // jumping attacks hit harder
        c.mobs.hurt(mobTarget.mob, (tool?.damage ?? 1) * (falling ? 1.5 : 1), b.x, b.z);
        if (held && tool && c.mode === 'survival') { held.dmg += tool.type === 'sword' || tool.type === 'axe' ? 1 : 2; if (held.dmg >= tool.durability) c.inv.set(this.selected, null); }
        c.vitals.addExhaustion(0.1);
        this.attackCd = 0.5;
      }
    } else if (input.buttons.has(0) && h) {
      const id = world.getBlock(h.x, h.y, h.z);
      if (c.mode === 'creative') {
        this.mining = null;
        if (this.cooldown <= 0 && id !== Id.BEDROCK) { this.breakBlock(world, h.x, h.y, h.z); this.cooldown = 0.2; }
      } else {
        const t = breakTime(id, tool);
        if (!Number.isFinite(t)) this.mining = null;
        else {
          if (!this.mining || this.mining.x !== h.x || this.mining.y !== h.y || this.mining.z !== h.z) this.mining = { x: h.x, y: h.y, z: h.z, progress: 0 };
          this.mining.progress += t === 0 ? 1 : dt / t;
          if (this.mining.progress >= 1 && this.cooldown <= 0) {
            this.breakBlock(world, h.x, h.y, h.z, (bid, bx, by, bz, bm) => {
              for (const d of rollDrops(bid, bid === id ? tool : null, Math.random, bm)) c.drops.spawn(bx + 0.5, by + 0.4, bz + 0.5, { id: d.id, n: d.n, dmg: 0 });
            });
            if (held && tool) {
              held.dmg += tool.type === 'sword' ? 2 : 1;
              if (held.dmg >= tool.durability) c.inv.set(this.selected, null);
            }
            c.vitals.addExhaustion(0.005);
            this.mining = null;
            this.cooldown = 0.18;
          }
        }
      }
    } else this.mining = null;

    // ---- bow: hold the right button to draw, release to shoot ----
    const isBow = !!def?.ranged, hasArrow = c.mode === 'creative' || c.inv.total(Item.ARROW) > 0;
    if (isBow && input.buttons.has(2) && hasArrow && !(h && INTERACTIVE.has(world.getBlock(h.x, h.y, h.z)))) this.drawT = Math.max(0, this.drawT) + dt;
    else if (this.drawT >= 0) {
      const charge = this.drawT / DRAW_TIME;
      if (isBow && held && def && hasArrow && charge >= MIN_CHARGE) this.shoot(player, c, held, def, charge);
      this.drawT = -1;
    }
    this.draw = this.drawT < 0 ? 0 : Math.min(1, this.drawT / DRAW_TIME);

    // ---- right button with armor in hand: put it on (swapping what you wear) ----
    const equipped = !!(input.buttons.has(2) && held && def?.armor && c.mode === 'survival' && this.cooldown <= 0 && (() => {
      const old = equip(c.inv, held);
      if (old === undefined) return false;
      c.inv.decrement(this.selected);
      if (old) { const left = c.inv.add(old); if (left) c.drops.spawn(player.body.x, player.body.y + 1, player.body.z, left); }
      return true;
    })());
    if (equipped) this.cooldown = 0.3;

    // ---- right button on an animal: feed it or shear it ----
    const usedOnMob = !equipped && !!(input.buttons.has(2) && mobTarget && held && def && this.cooldown <= 0 && this.useOnMob(c, mobTarget.mob, held, def));
    if (usedOnMob) this.cooldown = 0.35;

    // ---- right button: crafting table / bed / door / eat / place ----
    if (!equipped && !usedOnMob && input.buttons.has(2)) {
      const hb = h ? world.getBlock(h.x, h.y, h.z) : 0;
      if (h && (hb === Id.BED_FOOT || hb === Id.BED_HEAD)) {
        if (this.cooldown <= 0) { this.cooldown = 0.6; c.sleep(h.x, h.y, h.z); }
      } else if (h && (hb === Id.DOOR_LOWER || hb === Id.DOOR_UPPER)) {
        if (this.cooldown <= 0) { // open / close both halves
          const ly = hb === Id.DOOR_LOWER ? h.y : h.y - 1, m = world.getMeta(h.x, ly, h.z) ^ 4;
          world.setMeta(h.x, ly, h.z, m); world.setMeta(h.x, ly + 1, h.z, m);
          this.cooldown = 0.3;
        }
      } else if (h && (hb === Id.CRAFTING_TABLE || hb === Id.CHEST || hb === Id.FURNACE || hb === Id.FURNACE_LIT)) {
        if (this.cooldown <= 0) { this.cooldown = 0.4; c.openContainer(hb === Id.CRAFTING_TABLE ? 'crafting' : hb === Id.CHEST ? 'chest' : 'furnace', h.x, h.y, h.z); }
      } else if (def?.food && c.mode === 'survival' && c.vitals.hunger < 20) {
        this.eating += dt;
        if (this.eating >= 1.2) { c.inv.decrement(this.selected); c.vitals.eat(def.food.hunger, def.food.sat); this.eating = 0; this.cooldown = 0.3; }
      } else {
        this.eating = 0;
        if (held && def && h && this.cooldown <= 0 && this.use(world, player, c, held, def, h)) this.cooldown = 0.2;
      }
    } else this.eating = 0;
  }

  private shoot(player: Player, c: InteractCtx, bow: Stack, def: ItemDef, charge: number): void {
    const [ex, ey, ez] = player.eye(), [dx, dy, dz] = player.dir(), shot = bowShot(charge);
    c.projectiles.fire('player', ex + dx * 0.4, ey - 0.12 + dy * 0.4, ez + dz * 0.4, dx, dy, dz, shot.speed, shot.dmg);
    if (c.mode === 'survival') {
      c.inv.take(Item.ARROW, 1);
      bow.dmg += 1;
      if (bow.dmg >= def.ranged!.durability) c.inv.set(this.selected, null);
    }
  }

  /** Right-click on an animal: shears take a sheep's wool, the right food puts adults in love / speeds up babies. */
  private useOnMob(c: InteractCtx, mob: Mob, held: Stack, def: ItemDef): boolean {
    const survival = c.mode === 'survival';
    if (def.tool?.type === 'shears') {
      const n = c.mobs.shear(mob);
      if (n <= 0) return false;
      if (survival) {
        c.drops.spawn(mob.x, mob.y + 0.6, mob.z, { id: Id.WOOL, n, dmg: 0 });
        held.dmg += 1; if (held.dmg >= def.tool.durability) c.inv.set(this.selected, null);
      }
      return true;
    }
    if (!c.mobs.feed(mob, held.id)) return false;
    if (survival) c.inv.decrement(this.selected);
    return true;
  }

  /** Right-click with an item on a block face: places blocks (with orientation), doors, seeds, or tills soil with a hoe. */
  private use(world: World, player: Player, c: InteractCtx, held: Stack, def: ItemDef, h: Hit): boolean {
    const survival = c.mode === 'survival';
    const consume = () => { if (survival) c.inv.decrement(this.selected); };
    const free = (x: number, y: number, z: number) => !BLOCKS[world.getBlock(x, y, z)].solid;
    const hid = world.getBlock(h.x, h.y, h.z);
    const px = h.x + h.nx, py = h.y + h.ny, pz = h.z + h.nz;

    if (def.tool?.type === 'hoe') {
      if (h.ny !== 1 || (hid !== Id.GRASS && hid !== Id.DIRT) || !free(h.x, h.y + 1, h.z)) return false;
      world.setBlock(h.x, h.y, h.z, Id.FARMLAND);
      if (survival) { held.dmg += 1; if (held.dmg >= def.tool.durability) c.inv.set(this.selected, null); }
      return true;
    }
    if (held.id === Item.SEEDS) {
      if (h.ny !== 1 || (hid !== Id.FARMLAND && hid !== Id.FARMLAND_WET) || world.getBlock(px, py, pz) !== Id.AIR) return false;
      world.setBlock(px, py, pz, Id.WHEAT, 0); consume(); return true;
    }
    if (!(h.nx || h.ny || h.nz) || py < 0 || py >= CHUNK_HEIGHT) return false;
    const d = player.dir();
    const dir = Math.abs(d[0]) > Math.abs(d[2]) ? (d[0] > 0 ? 0 : 1) : (d[2] > 0 ? 2 : 3); // the way the player faces: 0:+x 1:-x 2:+z 3:-z

    if (held.id === Item.DOOR) {
      if (py + 1 >= CHUNK_HEIGHT || !free(px, py, pz) || !free(px, py + 1, pz) || !world.supported(Id.DOOR_LOWER, px, py, pz, dir)) return false;
      if (overlapsBlock(player.body, px, py, pz) || overlapsBlock(player.body, px, py + 1, pz)) return false;
      world.setBlock(px, py, pz, Id.DOOR_LOWER, dir); world.setBlock(px, py + 1, pz, Id.DOOR_UPPER, dir); consume(); return true;
    }
    if (held.id === Item.BED) { // two blocks: the foot where you click, the head one block further in the direction you face
      const v = DIR_VEC[dir], hx = px + v[0], hz = pz + v[2];
      if (!free(px, py, pz) || !free(hx, py, hz) || !BLOCKS[world.getBlock(px, py - 1, pz)].opaque || !BLOCKS[world.getBlock(hx, py - 1, hz)].opaque) return false;
      if (overlapsBlock(player.body, px, py, pz) || overlapsBlock(player.body, hx, py, hz)) return false;
      world.setBlock(hx, py, hz, Id.BED_HEAD, dir); world.setBlock(px, py, pz, Id.BED_FOOT, dir); consume(); return true;
    }
    if (def.block === undefined) return false;

    let id: number = def.block, meta = 0;
    const kind = BLOCKS[id].boxKind;
    if (id === Id.TORCH && !h.ny) id = h.nx > 0 ? Id.TORCH_NX : h.nx < 0 ? Id.TORCH_PX : h.nz > 0 ? Id.TORCH_NZ : Id.TORCH_PZ; // wall torch: named by where its support is
    else if (kind === 'slab') {
      if (hid === id) { // clicking the open face of a slab of the same kind completes it into a full block
        const top = (world.getMeta(h.x, h.y, h.z) & 1) === 1;
        if ((h.ny === 1 && !top) || (h.ny === -1 && top)) { world.setBlock(h.x, h.y, h.z, FULL_BLOCK_OF_SLAB[id]); consume(); return true; }
      }
      meta = h.ny > 0 ? 0 : h.ny < 0 ? 1 : h.py - h.y > 0.5 ? 1 : 0;
    } else if (kind === 'stairs') meta = dir | (h.ny < 0 || (h.ny === 0 && h.py - h.y > 0.5) ? 4 : 0);
    else if (kind === 'ladder') { if (h.ny !== 0) return false; meta = h.nx > 0 ? 1 : h.nx < 0 ? 0 : h.nz > 0 ? 3 : 2; } // direction of the wall it clings to
    else if (id === Id.LEAVES) meta = 1; // player-placed leaves never decay

    if (!free(px, py, pz) || (BLOCKS[id].solid && overlapsBlock(player.body, px, py, pz)) || !world.supported(id, px, py, pz, meta)) return false;
    world.setBlock(px, py, pz, id, meta);
    consume();
    return true;
  }

  /** Removes a block. Anything attached to it (plants, torches) pops off through World.onPop. */
  private breakBlock(world: World, x: number, y: number, z: number, onBreak?: (id: number, x: number, y: number, z: number, meta: number) => void): void {
    const id = world.getBlock(x, y, z), meta = world.getMeta(x, y, z);
    world.setBlock(x, y, z, Id.AIR);
    onBreak?.(id, x, y, z, meta);
  }
}
