// Voxel DDA ray traversal (Amanatides & Woo). Pure.
import type { World } from '../world/world';
import { BLOCKS } from '../world/blocks';
import { blockBoxes } from '../world/shapes';

export interface Hit { x: number; y: number; z: number; nx: number; ny: number; nz: number; dist: number; px: number; py: number; pz: number }

/** Nearest ray entry into any of the block's boxes (cell-relative), or null if the ray passes through the empty parts. */
function rayBoxes(world: World, id: number, bx: number, by: number, bz: number, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxT: number): { t: number; nx: number; ny: number; nz: number } | null {
  const boxes = blockBoxes(world, id, world.getMeta(bx, by, bz), bx, by, bz);
  if (!boxes) return null;
  let best: { t: number; nx: number; ny: number; nz: number } | null = null;
  const o = [ox - bx, oy - by, oz - bz], d = [dx, dy, dz];
  for (const b of boxes) {
    let tmin = 0, tmax = maxT, ax = -1, sg = 0, ok = true;
    for (let a = 0; a < 3; a++) {
      if (Math.abs(d[a]) < 1e-12) { if (o[a] < b[a] || o[a] > b[a + 3]) { ok = false; break; } continue; }
      let t1 = (b[a] - o[a]) / d[a], t2 = (b[a + 3] - o[a]) / d[a], s1 = -1;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; s1 = 1; }
      if (t1 > tmin) { tmin = t1; ax = a; sg = s1; }
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) { ok = false; break; }
    }
    if (ok && (!best || tmin < best.t)) best = { t: tmin, nx: ax === 0 ? sg : 0, ny: ax === 1 ? sg : 0, nz: ax === 2 ? sg : 0 };
  }
  return best;
}

export function raycast(world: World, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxDist: number, skip: (id: number) => boolean = (id) => id === 0): Hit | null {
  let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
  const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
  const tdx = dx !== 0 ? Math.abs(1 / dx) : Infinity;
  const tdy = dy !== 0 ? Math.abs(1 / dy) : Infinity;
  const tdz = dz !== 0 ? Math.abs(1 / dz) : Infinity;
  let tx = dx > 0 ? (x + 1 - ox) / dx : dx < 0 ? (ox - x) / -dx : Infinity;
  let ty = dy > 0 ? (y + 1 - oy) / dy : dy < 0 ? (oy - y) / -dy : Infinity;
  let tz = dz > 0 ? (z + 1 - oz) / dz : dz < 0 ? (oz - z) / -dz : Infinity;
  let nx = 0, ny = 0, nz = 0, t = 0;
  while (t <= maxDist) {
    const id = world.getBlock(x, y, z);
    if (!skip(id)) {
      if (BLOCKS[id].shape === 'boxes') {
        const r = rayBoxes(world, id, x, y, z, ox, oy, oz, dx, dy, dz, maxDist);
        if (r) return { x, y, z, nx: r.nx, ny: r.ny, nz: r.nz, dist: r.t, px: ox + dx * r.t, py: oy + dy * r.t, pz: oz + dz * r.t };
      } else return { x, y, z, nx, ny, nz, dist: t, px: ox + dx * t, py: oy + dy * t, pz: oz + dz * t };
    }
    if (tx < ty && tx < tz) { x += sx; t = tx; tx += tdx; nx = -sx; ny = 0; nz = 0; }
    else if (ty < tz) { y += sy; t = ty; ty += tdy; nx = 0; ny = -sy; nz = 0; }
    else { z += sz; t = tz; tz += tdz; nx = 0; ny = 0; nz = -sz; }
  }
  return null;
}
