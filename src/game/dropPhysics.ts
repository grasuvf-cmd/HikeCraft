// Physics for dropped item entities. Pure (no three.js) so it can be tested headlessly.
import { BLOCKS } from '../world/blocks';
import type { World } from '../world/world';

export interface DropState { x: number; y: number; z: number; vx: number; vy: number; vz: number }

export function stepDrop(world: World, d: DropState, dt: number): void {
  const at = (x: number, y: number, z: number) => BLOCKS[world.getBlock(Math.floor(x), Math.floor(y), Math.floor(z))];
  if (at(d.x, d.y + 0.1, d.z).solid) { d.y += 3 * dt; d.vy = 0; return; } // squeezed into a block: push up
  if (at(d.x, d.y + 0.1, d.z).liquid) { d.vy += (1.5 - d.vy) * Math.min(1, dt * 4); d.vx *= 0.92; d.vz *= 0.92; }
  else d.vy = Math.max(d.vy - 20 * dt, -40);

  const nx = d.x + d.vx * dt;
  if (at(nx, d.y + 0.1, d.z).solid) d.vx = 0; else d.x = nx;
  const nz = d.z + d.vz * dt;
  if (at(d.x, d.y + 0.1, nz).solid) d.vz = 0; else d.z = nz;
  const ny = d.y + d.vy * dt;
  if (at(d.x, ny, d.z).solid) { if (d.vy < 0) d.y = Math.floor(ny) + 1; d.vy = 0; } else d.y = ny;
  if (at(d.x, d.y - 0.05, d.z).solid) { const f = Math.pow(0.02, dt); d.vx *= f; d.vz *= f; } // ground friction
}
