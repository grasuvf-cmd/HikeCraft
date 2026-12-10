// Random block ticks: slow world processes (grass spreading, leaf decay, saplings growing, crops, farmland moisture).
// Like the original, a few random cells per chunk are picked every tick; the block there decides what to do.
import { BLOCKS, Id } from './blocks';
import { CHUNK_SIZE as S } from './chunk';
import type { World } from './world';

export class TickState { acc = 0 }
export const TICK_SECONDS = 0.05;
const SAMPLES_PER_BAND = 12; // per 16-block band of height, per chunk, per tick
const LOGS = new Set<number>([Id.LOG, Id.BIRCH_LOG, Id.SPRUCE_LOG, Id.JUNGLE_LOG, Id.ACACIA_LOG]);

/** Runs due random ticks near the player (max 3 per call). Returns how many cells were examined. */
export function runRandomTicks(world: World, st: TickState, dt: number, pcx: number, pcz: number, radius = 4, rnd: () => number = Math.random): number {
  st.acc = Math.min(st.acc + dt, 0.5);
  let examined = 0, steps = 0;
  while (st.acc >= TICK_SECONDS && steps < 3) {
    st.acc -= TICK_SECONDS; steps++;
    for (const c of world.chunks.values()) {
      const dx = c.cx - pcx, dz = c.cz - pcz;
      if (dx * dx + dz * dz > radius * radius) continue;
      const n = SAMPLES_PER_BAND * Math.ceil((c.maxY + 1) / 16);
      for (let k = 0; k < n; k++) {
        const lx = (rnd() * S) | 0, lz = (rnd() * S) | 0, y = (rnd() * (c.maxY + 1)) | 0, i = lx + lz * S + y * S * S;
        const id = c.blocks[i];
        examined++;
        if (BLOCKS[id].tick) tickCell(world, c.cx * S + lx, y, c.cz * S + lz, id, c.meta[i], rnd);
      }
    }
  }
  return examined;
}

export function waterNear(world: World, x: number, y: number, z: number): boolean {
  for (let dy = 0; dy <= 1; dy++) for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) if (world.getBlock(x + dx, y + dy, z + dz) === Id.WATER) return true;
  return false;
}

/** Is there a log within 4 leaf-steps? (a leaf with no log nearby is dying) */
export function nearLog(world: World, x: number, y: number, z: number, maxDist = 4): boolean {
  const seen = new Set<number>(), q: number[] = [x, y, z, 0];
  const key = (a: number, b: number, c: number) => (a + 4096) * 16777216 + (b + 64) * 4096 + (c + 4096);
  seen.add(key(x, y, z));
  for (let i = 0; i < q.length; i += 4) {
    const cx = q[i], cy = q[i + 1], cz = q[i + 2], d = q[i + 3];
    for (const [ox, oy, oz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const nx = cx + ox, ny = cy + oy, nz = cz + oz, k = key(nx, ny, nz);
      if (seen.has(k)) continue;
      seen.add(k);
      const id = world.getBlock(nx, ny, nz);
      if (LOGS.has(id)) return true;
      if (id === Id.LEAVES && d + 1 < maxDist) q.push(nx, ny, nz, d + 1);
    }
  }
  return false;
}

/** Grows an oak where a sapling stands. Returns false (and changes nothing) if there is no room. */
export function growOak(world: World, x: number, y: number, z: number, rnd: () => number = Math.random): boolean {
  const th = 4 + Math.floor(rnd() * 2), top = y + th - 1; // trunk occupies y .. top
  const free = (id: number) => id === Id.AIR || id === Id.LEAVES || id === Id.SAPLING || id === Id.TALL_GRASS;
  for (let k = 0; k <= th + 1; k++) if (!free(world.getBlock(x, y + k, z))) return false;
  for (let ly = top - 2; ly <= top + 1; ly++) {
    const r = ly >= top ? 1 : 2;
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (Math.abs(dx) + Math.abs(dz) > r * (r === 2 ? 1.5 : 2)) continue;
      if (world.getBlock(x + dx, ly, z + dz) === Id.AIR) world.setBlock(x + dx, ly, z + dz, Id.LEAVES, 0);
    }
  }
  for (let ly = y; ly <= top; ly++) world.setBlock(x, ly, z, Id.LOG);
  return true;
}

export function tickCell(world: World, x: number, y: number, z: number, id: number, meta: number, rnd: () => number): void {
  switch (id) {
    case Id.GRASS: {
      if (BLOCKS[world.getBlock(x, y + 1, z)].opaque) { world.setBlock(x, y, z, Id.DIRT); return; }
      const tx = x + Math.floor(rnd() * 3) - 1, ty = y + Math.floor(rnd() * 3) - 1, tz = z + Math.floor(rnd() * 3) - 1;
      if (world.getBlock(tx, ty, tz) === Id.DIRT && !BLOCKS[world.getBlock(tx, ty + 1, tz)].opaque && world.light.get(tx, ty + 1, tz, true) >= 9) world.setBlock(tx, ty, tz, Id.GRASS);
      return;
    }
    case Id.LEAVES:
      if ((meta & 1) === 0 && !nearLog(world, x, y, z)) { world.setBlock(x, y, z, Id.AIR); world.onPop?.(id, x, y, z, meta); }
      return;
    case Id.SAPLING:
      if (rnd() < 0.15 && world.light.get(x, y, z, true) >= 9) growOak(world, x, y, z, rnd);
      return;
    case Id.FARMLAND: case Id.FARMLAND_WET: {
      const wet = waterNear(world, x, y, z);
      if (wet && id === Id.FARMLAND) world.setBlock(x, y, z, Id.FARMLAND_WET);
      else if (!wet && id === Id.FARMLAND_WET) world.setBlock(x, y, z, Id.FARMLAND);
      else if (!wet && world.getBlock(x, y + 1, z) !== Id.WHEAT) world.setBlock(x, y, z, Id.DIRT);
      return;
    }
    case Id.WHEAT:
      if (meta < 7 && rnd() < (world.getBlock(x, y - 1, z) === Id.FARMLAND_WET ? 0.3 : 0.15)) world.setMeta(x, y, z, meta + 1);
      return;
  }
}
