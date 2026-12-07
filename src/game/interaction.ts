import { raycast, type Hit } from './raycast';
import { overlapsBlock } from './physics';
import { BLOCKS, Id } from '../world/blocks';
import { CHUNK_HEIGHT } from '../world/chunk';
import type { Input } from './input';
import type { Player } from './player';
import type { World } from '../world/world';

export const REACH = 6;
/** Creative palette (infinite blocks). Replaced by a real inventory in Session 5. */
export const PALETTE: number[] = BLOCKS.filter((b) => b.id !== 0 && !b.liquid).map((b) => b.id);
export const DEFAULT_HOTBAR: number[] = [Id.GRASS, Id.DIRT, Id.STONE, Id.COBBLESTONE, Id.PLANKS, Id.LOG, Id.SAND, Id.LEAVES, Id.BEDROCK];

export class Interaction {
  hit: Hit | null = null;
  selected = 0;
  slots: number[] = [...DEFAULT_HOTBAR];
  private cooldown = 0;

  update(dt: number, input: Input, player: Player, world: World): void {
    const [ex, ey, ez] = player.eye();
    const [dx, dy, dz] = player.dir();
    this.hit = raycast(world, ex, ey, ez, dx, dy, dz, REACH, (id) => id === 0 || !!BLOCKS[id].liquid);

    const n = this.slots.length;
    if (input.wheel) this.selected = (((this.selected + input.wheel) % n) + n) % n;
    for (let i = 0; i < n; i++) if (input.pressed.has(`Digit${i + 1}`)) this.selected = i;

    const cyc = (input.pressed.has('KeyE') ? 1 : 0) - (input.pressed.has('KeyQ') ? 1 : 0);
    if (cyc) { const i = PALETTE.indexOf(this.slots[this.selected]); this.slots[this.selected] = PALETTE[(((i + cyc) % PALETTE.length) + PALETTE.length) % PALETTE.length]; }

    this.cooldown -= dt;
    const h = this.hit;
    if (!h || this.cooldown > 0) return;
    if (input.buttons.has(0) && world.getBlock(h.x, h.y, h.z) !== Id.BEDROCK) {
      world.setBlock(h.x, h.y, h.z, Id.AIR);
      this.cooldown = 0.2;
    } else if (input.buttons.has(2) && (h.nx || h.ny || h.nz)) {
      const px = h.x + h.nx, py = h.y + h.ny, pz = h.z + h.nz;
      if (py >= 0 && py < CHUNK_HEIGHT && !BLOCKS[world.getBlock(px, py, pz)].solid && !overlapsBlock(player.body, px, py, pz)) {
        world.setBlock(px, py, pz, this.slots[this.selected]);
        this.cooldown = 0.2;
      }
    }
  }
}
