// Pure AABB collision (no three.js). Body position = bottom-center of the player's box.
import { BLOCKS } from '../world/blocks';
import type { World } from '../world/world';

export const PLAYER_W = 0.6;
export const PLAYER_H = 1.8;
export const EYE_HEIGHT = 1.62;
const HW = PLAYER_W / 2;
const EPS = 1e-4;

export interface Body { x: number; y: number; z: number; vx: number; vy: number; vz: number; onGround: boolean }

export function collides(world: World, x: number, y: number, z: number): boolean {
  const x0 = Math.floor(x - HW), x1 = Math.floor(x + HW);
  const z0 = Math.floor(z - HW), z1 = Math.floor(z + HW);
  const y0 = Math.floor(y), y1 = Math.floor(y + PLAYER_H);
  for (let by = y0; by <= y1; by++)
    for (let bz = z0; bz <= z1; bz++)
      for (let bx = x0; bx <= x1; bx++)
        if (BLOCKS[world.getBlock(bx, by, bz)].solid) return true;
  return false;
}

export function stepBody(world: World, b: Body, dt: number): void {
  const maxV = Math.max(Math.abs(b.vx), Math.abs(b.vy), Math.abs(b.vz));
  const n = Math.max(1, Math.ceil((maxV * dt) / 0.25));
  const h = dt / n;
  b.onGround = false;
  for (let i = 0; i < n; i++) {
    const nx = b.x + b.vx * h;
    if (!collides(world, nx, b.y, b.z)) b.x = nx;
    else { b.x = b.vx > 0 ? Math.floor(nx + HW) - HW - EPS : Math.floor(nx - HW) + 1 + HW + EPS; b.vx = 0; }

    const nz = b.z + b.vz * h;
    if (!collides(world, b.x, b.y, nz)) b.z = nz;
    else { b.z = b.vz > 0 ? Math.floor(nz + HW) - HW - EPS : Math.floor(nz - HW) + 1 + HW + EPS; b.vz = 0; }

    const ny = b.y + b.vy * h;
    if (!collides(world, b.x, ny, b.z)) b.y = ny;
    else {
      if (b.vy > 0) b.y = Math.floor(ny + PLAYER_H) - PLAYER_H - EPS;
      else { b.y = Math.floor(ny) + 1 + EPS; b.onGround = true; }
      b.vy = 0;
    }
  }
}

/** Does the unit block at (bx,by,bz) overlap the player's box? (forbids placing blocks inside yourself) */
export function overlapsBlock(b: Body, bx: number, by: number, bz: number): boolean {
  return bx + 1 > b.x - HW && bx < b.x + HW && by + 1 > b.y && by < b.y + PLAYER_H && bz + 1 > b.z - HW && bz < b.z + HW;
}
