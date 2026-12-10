import { raycast, type Hit } from './raycast';
import { overlapsBlock } from './physics';
import { BLOCKS, Id } from '../world/blocks';
import { breakTime, rollDrops } from '../world/blockProps';
import { CHUNK_HEIGHT } from '../world/chunk';
import { getItem } from './items';
import type { Input } from './input';
import type { Player } from './player';
import type { World } from '../world/world';
import type { Inventory } from './inventory';
import type { Vitals } from './vitals';
import type { DropManager } from './drops';
import type { GameMode } from '../save/types';

export const REACH = 6;
export interface InteractCtx { mode: GameMode; inv: Inventory; vitals: Vitals; drops: DropManager; openContainer(kind: 'crafting' | 'chest' | 'furnace', x: number, y: number, z: number): void }

/** Hotbar selection, mining (with progress), placing, eating, dropping and opening the crafting table. */
export class Interaction {
  hit: Hit | null = null;
  selected = 0;
  mining: { x: number; y: number; z: number; progress: number } | null = null;
  eating = 0;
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

    // ---- left button: mine ----
    if (input.buttons.has(0) && h) {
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
            this.breakBlock(world, h.x, h.y, h.z, (bid, bx, by, bz) => {
              for (const d of rollDrops(bid, bid === id ? tool : null)) c.drops.spawn(bx + 0.5, by + 0.4, bz + 0.5, { id: d.id, n: d.n, dmg: 0 });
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

    // ---- right button: crafting table / eat / place ----
    if (input.buttons.has(2)) {
      const hb = h ? world.getBlock(h.x, h.y, h.z) : 0;
      if (h && (hb === Id.CRAFTING_TABLE || hb === Id.CHEST || hb === Id.FURNACE || hb === Id.FURNACE_LIT)) {
        if (this.cooldown <= 0) { this.cooldown = 0.4; c.openContainer(hb === Id.CRAFTING_TABLE ? 'crafting' : hb === Id.CHEST ? 'chest' : 'furnace', h.x, h.y, h.z); }
      } else if (def?.food && c.mode === 'survival' && c.vitals.hunger < 20) {
        this.eating += dt;
        if (this.eating >= 1.2) { c.inv.decrement(this.selected); c.vitals.eat(def.food.hunger, def.food.sat); this.eating = 0; this.cooldown = 0.3; }
      } else {
        this.eating = 0;
        if (def?.block !== undefined && h && (h.nx || h.ny || h.nz) && this.cooldown <= 0) {
          const px = h.x + h.nx, py = h.y + h.ny, pz = h.z + h.nz;
          let placeId: number = def.block;
          if (placeId === Id.TORCH && !h.ny) placeId = h.nx > 0 ? Id.TORCH_NX : h.nx < 0 ? Id.TORCH_PX : h.nz > 0 ? Id.TORCH_NZ : Id.TORCH_PZ; // wall torch: named by where its support is
          const solidBody = BLOCKS[placeId].solid && overlapsBlock(player.body, px, py, pz);
          if (py >= 0 && py < CHUNK_HEIGHT && !BLOCKS[world.getBlock(px, py, pz)].solid && !solidBody && world.supported(placeId, px, py, pz)) {
            world.setBlock(px, py, pz, placeId);
            if (c.mode === 'survival') c.inv.decrement(this.selected);
            this.cooldown = 0.2;
          }
        }
      }
    } else this.eating = 0;
  }

  /** Removes a block. Anything attached to it (plants, torches) pops off through World.onPop. */
  private breakBlock(world: World, x: number, y: number, z: number, onBreak?: (id: number, x: number, y: number, z: number) => void): void {
    const id = world.getBlock(x, y, z);
    world.setBlock(x, y, z, Id.AIR);
    onBreak?.(id, x, y, z);
  }
}
