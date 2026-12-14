// Pure AABB collision (no three.js). Body position = bottom-center of the player's box.
import { BLOCKS } from '../world/blocks';
import { blockBoxes } from '../world/shapes';
import type { World } from '../world/world';

export const PLAYER_W = 0.6;
export const PLAYER_H = 1.8;
export const EYE_HEIGHT = 1.62;
const HW = PLAYER_W / 2; // used by overlapsBlock (the player)
const EPS = 1e-4;

export interface Body { x: number; y: number; z: number; vx: number; vy: number; vz: number; onGround: boolean; w?: number; h?: number }

/** Does an upright box of width w and height h, standing at (x,y,z) (bottom centre), overlap any solid block shape? */
export function collides(world: World, x: number, y: number, z: number, w = PLAYER_W, h = PLAYER_H): boolean {
  const hw = w / 2;
  const x0 = Math.floor(x - hw), x1 = Math.floor(x + hw);
  const z0 = Math.floor(z - hw), z1 = Math.floor(z + hw);
  const y0 = Math.floor(y), y1 = Math.floor(y + h);
  const px0 = x - hw, px1 = x + hw, pz0 = z - hw, pz1 = z + hw, py1 = y + h;
  for (let by = y0 - 1; by <= y1; by++)          // the row below is only checked for tall blocks (fences reach 1.5)
    for (let bz = z0; bz <= z1; bz++)
      for (let bx = x0; bx <= x1; bx++) {
        const id = world.getBlock(bx, by, bz);
        if (id === 0) continue;
        const def = BLOCKS[id];
        if (!def.solid || (by < y0 && !def.tall)) continue;
        if (def.shape === 'boxes') {
          const boxes = blockBoxes(world, id, world.getMeta(bx, by, bz), bx, by, bz, true);
          if (boxes) for (const b of boxes) if (px1 > bx + b[0] && px0 < bx + b[3] && py1 > by + b[1] && y < by + b[4] && pz1 > bz + b[2] && pz0 < bz + b[5]) return true;
        } else if (by >= y0) return true;
      }
  return false;
}

const STEP_HEIGHT = 0.6;
/** Smallest lift (<= STEP_HEIGHT) that lets the body stand at (x, y+lift, z), or 0 if there is none. */
function stepUp(world: World, x: number, y: number, z: number, w: number, h: number): number {
  for (let dy = 0.025; dy <= STEP_HEIGHT + 1e-9; dy += 0.025) if (!collides(world, x, y + dy + EPS, z, w, h)) return dy + EPS;
  return 0;
}

export function stepBody(world: World, b: Body, dt: number): void {
  const w = b.w ?? PLAYER_W, h = b.h ?? PLAYER_H, hw = w / 2;
  const maxV = Math.max(Math.abs(b.vx), Math.abs(b.vy), Math.abs(b.vz));
  const n = Math.max(1, Math.ceil((maxV * dt) / 0.25));
  const dts = dt / n;
  const grounded = b.onGround;
  b.onGround = false;
  for (let i = 0; i < n; i++) {
    const nx = b.x + b.vx * dts;
    if (!collides(world, nx, b.y, b.z, w, h)) b.x = nx;
    else {
      const up = grounded && b.vy <= 0 && b.vx !== 0 ? stepUp(world, nx, b.y, b.z, w, h) : 0; // walk up stairs/slabs without jumping
      if (up > 0) { b.x = nx; b.y += up; }
      else { b.x = b.vx > 0 ? Math.floor(nx + hw) - hw - EPS : Math.floor(nx - hw) + 1 + hw + EPS; b.vx = 0; }
    }

    const nz = b.z + b.vz * dts;
    if (!collides(world, b.x, b.y, nz, w, h)) b.z = nz;
    else {
      const up = grounded && b.vy <= 0 && b.vz !== 0 ? stepUp(world, b.x, b.y, nz, w, h) : 0;
      if (up > 0) { b.z = nz; b.y += up; }
      else { b.z = b.vz > 0 ? Math.floor(nz + hw) - hw - EPS : Math.floor(nz - hw) + 1 + hw + EPS; b.vz = 0; }
    }

    const ny = b.y + b.vy * dts;
    if (!collides(world, b.x, ny, b.z, w, h)) b.y = ny;
    else {
      if (b.vy > 0) b.y = Math.floor(ny + h) - h - EPS;
      else { b.y = snapDown(world, b, ny, w, h); b.onGround = true; }
      b.vy = 0;
    }
  }
}

/** Lowest standable y at or above `ny`: on top of a full block, or on top of a slab/stair/farmland box (e.g. +0.5). */
function snapDown(world: World, b: Body, ny: number, w: number, h: number): number {
  let best = Math.floor(ny) + 1;
  const top = best;
  for (let k = 1; k <= 40; k++) {
    const cand = Math.round((top - k * 0.025) * 1000) / 1000; // exact multiples of 0.025 (no float drift)
    if (cand < ny - 1e-9) break;
    if (!collides(world, b.x, cand, b.z, w, h)) best = cand; else break;
  }
  return best + EPS;
}

/** Does the unit block at (bx,by,bz) overlap the player's box? (forbids placing blocks inside yourself) */
export function overlapsBlock(b: Body, bx: number, by: number, bz: number): boolean {
  return bx + 1 > b.x - HW && bx < b.x + HW && by + 1 > b.y && by < b.y + PLAYER_H && bz + 1 > b.z - HW && bz < b.z + HW;
}
