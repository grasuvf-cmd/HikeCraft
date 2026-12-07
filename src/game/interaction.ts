import { raycast, type Hit } from './raycast';
import { overlapsBlock } from './physics';
import { Id } from '../world/blocks';
import { CHUNK_HEIGHT } from '../world/chunk';
import type { Input } from './input';
import type { Player } from './player';
import type { World } from '../world/world';

export const REACH = 6;
/** Session 2 creative hotbar (infinite blocks). Replaced by a real inventory in Session 5. */
export const HOTBAR_BLOCKS: number[] = [Id.GRASS, Id.DIRT, Id.STONE, Id.COBBLESTONE, Id.PLANKS, Id.LOG, Id.SAND, Id.LEAVES, Id.BEDROCK];

export class Interaction {
  hit: Hit | null = null;
  selected = 0;
  private cooldown = 0;

  update(dt: number, input: Input, player: Player, world: World): void {
    const [ex, ey, ez] = player.eye();
    const [dx, dy, dz] = player.dir();
    this.hit = raycast(world, ex, ey, ez, dx, dy, dz, REACH);

    const n = HOTBAR_BLOCKS.length;
    if (input.wheel) this.selected = (((this.selected + input.wheel) % n) + n) % n;
    for (let i = 0; i < n; i++) if (input.pressed.has(`Digit${i + 1}`)) this.selected = i;

    this.cooldown -= dt;
    const h = this.hit;
    if (!h || this.cooldown > 0) return;
    if (input.buttons.has(0) && world.getBlock(h.x, h.y, h.z) !== Id.BEDROCK) {
      world.setBlock(h.x, h.y, h.z, Id.AIR);
      this.cooldown = 0.2;
    } else if (input.buttons.has(2) && (h.nx || h.ny || h.nz)) {
      const px = h.x + h.nx, py = h.y + h.ny, pz = h.z + h.nz;
      if (py >= 0 && py < CHUNK_HEIGHT && world.getBlock(px, py, pz) === Id.AIR && !overlapsBlock(player.body, px, py, pz)) {
        world.setBlock(px, py, pz, HOTBAR_BLOCKS[this.selected]);
        this.cooldown = 0.2;
      }
    }
  }
}
