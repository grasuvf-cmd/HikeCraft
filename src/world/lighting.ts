// Voxel light engine: sky light + block light (0-15), flood fill across chunks, incremental updates on block edits.
// Light is derived data: never saved, recomputed whenever a chunk is generated/restored.
import { BLOCKS } from './blocks';
import { CHUNK_SIZE as S, CHUNK_HEIGHT as H, type Chunk } from './chunk';
import type { World } from './world';

export const OPACITY = new Uint8Array(256);
export const EMIT = new Uint8Array(256);
for (const b of BLOCKS) { OPACITY[b.id] = b.lightOpacity ?? (b.opaque ? 15 : 0); EMIT[b.id] = b.emit ?? 0; }

const DX = [1, -1, 0, 0, 0, 0], DY = [0, 0, 1, -1, 0, 0], DZ = [0, 0, 0, 0, 1, -1]; // d=2 up, d=3 down

export class LightEngine {
  constructor(private world: World) {}

  /** Light at a world position (0 where no chunk is loaded; open sky above the world). */
  get(x: number, y: number, z: number, sky: boolean): number {
    if (y >= H) return sky ? 15 : 0;
    if (y < 0) return 0;
    const c = this.world.chunkAt(x >> 4, z >> 4);
    return c ? (sky ? c.sky : c.blk)[(x & 15) + (z & 15) * S + y * S * S] : 0;
  }

  /** Breadth-first spread from the queued cells (x,y,z triples). Marks every chunk whose light changed. */
  private spread(q: number[], sky: boolean, touched: Set<Chunk>): void {
    for (let i = 0; i < q.length; i += 3) {
      const x = q[i], y = q[i + 1], z = q[i + 2];
      const cur = this.get(x, y, z, sky);
      if (cur <= 1) continue;
      for (let d = 0; d < 6; d++) {
        const nx = x + DX[d], ny = y + DY[d], nz = z + DZ[d];
        if (ny < 0 || ny >= H) continue;
        const c = this.world.chunkAt(nx >> 4, nz >> 4);
        if (!c) continue;
        const li = (nx & 15) + (nz & 15) * S + ny * S * S;
        const op = OPACITY[c.blocks[li]];
        if (op >= 15) continue;
        const nl = sky && d === 3 && cur === 15 ? 15 - op : cur - 1 - op; // full sky light falls straight down undimmed
        const arr = sky ? c.sky : c.blk;
        if (nl > arr[li]) { arr[li] = nl; touched.add(c); q.push(nx, ny, nz); }
      }
    }
  }

  /** Clears light that was supplied through (x,y,z); cells still lit by other sources are collected as `seeds`. */
  private unlight(x: number, y: number, z: number, old: number, sky: boolean, touched: Set<Chunk>, seeds: number[]): void {
    const q = [x, y, z, old];
    for (let i = 0; i < q.length; i += 4) {
      const cx = q[i], cy = q[i + 1], cz = q[i + 2], val = q[i + 3];
      for (let d = 0; d < 6; d++) {
        const nx = cx + DX[d], ny = cy + DY[d], nz = cz + DZ[d];
        if (ny < 0 || ny >= H) continue;
        const c = this.world.chunkAt(nx >> 4, nz >> 4);
        if (!c) continue;
        const li = (nx & 15) + (nz & 15) * S + ny * S * S;
        const arr = sky ? c.sky : c.blk;
        const nv = arr[li];
        if (nv === 0) continue;
        if (nv < val || (sky && d === 3 && val === 15 && nv === 15)) {
          const em = sky ? 0 : EMIT[c.blocks[li]];
          arr[li] = em; touched.add(c);
          if (em > 0) seeds.push(nx, ny, nz);
          q.push(nx, ny, nz, nv);
        } else seeds.push(nx, ny, nz);
      }
    }
  }

  /** Call after the block at (x,y,z) changed to `newId`. */
  update(x: number, y: number, z: number, newId: number): void {
    const c0 = this.world.chunkAt(x >> 4, z >> 4);
    if (!c0) return;
    const li = (x & 15) + (z & 15) * S + y * S * S;
    const touched = new Set<Chunk>([c0]);
    for (const sky of [true, false]) {
      const arr = sky ? c0.sky : c0.blk;
      const old = arr[li];
      arr[li] = 0;
      const seeds: number[] = [];
      if (old > 0) this.unlight(x, y, z, old, sky, touched, seeds);
      let v = sky ? 0 : EMIT[newId];
      const op = OPACITY[newId];
      if (op < 15) {
        for (let d = 0; d < 6; d++) {
          const nl = this.get(x + DX[d], y + DY[d], z + DZ[d], sky);
          if (nl <= 0) continue;
          v = Math.max(v, sky && d === 2 && nl === 15 ? 15 - op : nl - 1 - op); // neighbour above + full sky: straight down
        }
      }
      if (v > 0) { arr[li] = v; seeds.push(x, y, z); }
      this.spread(seeds, sky, touched);
    }
    for (const c of touched) c.dirty = true;
  }

  /** Computes light for a freshly generated/restored chunk and exchanges light with already-loaded neighbours. */
  initChunk(c: Chunk): void {
    c.sky.fill(0); c.blk.fill(0);
    const bx = c.cx * S, bz = c.cz * S;
    const top = new Int16Array(S * S);
    const skySeeds: number[] = [], blkSeeds: number[] = [];

    for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) {
      // same vertical rule as the flood fill: 15 falls undimmed, anything else loses 1 per block plus the block's opacity
      let val = 15, tp = -1;
      for (let y = H - 1; y >= 0; y--) {
        const i = x + z * S + y * S * S, op = OPACITY[c.blocks[i]];
        if (op > 0 && tp < 0) tp = y;
        val = op >= 15 ? 0 : val === 15 ? 15 - op : Math.max(0, val - 1 - op);
        c.sky[i] = val;
      }
      top[x + z * S] = tp;
    }
    // seed every sky-lit cell that has an in-chunk neighbour darker than it should be (the flood fill does the rest)
    let maxTop = 0;
    for (let i = 0; i < S * S; i++) if (top[i] > maxTop) maxTop = top[i];
    const NB = [1, -1, S, -S, S * S, -S * S]; // +x -x +z -z +y -y
    for (let y = 0; y <= Math.min(H - 1, maxTop + 1); y++) for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) {
      const i = x + z * S + y * S * S, v = c.sky[i];
      if (v <= 1) continue;
      for (let d = 0; d < 6; d++) {
        if ((d === 0 && x === S - 1) || (d === 1 && x === 0) || (d === 2 && z === S - 1) || (d === 3 && z === 0) || (d === 4 && y === H - 1) || (d === 5 && y === 0)) continue;
        const ni = i + NB[d], opn = OPACITY[c.blocks[ni]];
        if (opn >= 15) continue;
        const exp = d === 5 && v === 15 ? 15 - opn : v - 1 - opn;
        if (exp > c.sky[ni]) { skySeeds.push(bx + x, y, bz + z); break; }
      }
    }
    const yMax = Math.min(H - 1, c.maxY);
    for (let y = 0; y <= yMax; y++) for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) {
      const e = EMIT[c.blocks[x + z * S + y * S * S]];
      if (e > 0) { c.blk[x + z * S + y * S * S] = e; blkSeeds.push(bx + x, y, bz + z); }
    }
    // chunk border: push our edge light outwards, and pull in light from loaded neighbours' edges
    for (let y = 0; y < H; y++) for (let k = 0; k < S; k++) {
      for (const [x, z] of [[0, k], [S - 1, k], [k, 0], [k, S - 1]]) {
        const i = x + z * S + y * S * S;
        if (c.sky[i] > 1) skySeeds.push(bx + x, y, bz + z);
        if (y <= yMax + 15 && c.blk[i] > 1) blkSeeds.push(bx + x, y, bz + z);
      }
    }
    for (const [ncx, ncz, ex, ez] of [[c.cx - 1, c.cz, S - 1, -1], [c.cx + 1, c.cz, 0, -1], [c.cx, c.cz - 1, -1, S - 1], [c.cx, c.cz + 1, -1, 0]] as const) {
      const n = this.world.chunkAt(ncx, ncz);
      if (!n) continue;
      for (let y = 0; y < H; y++) for (let k = 0; k < S; k++) {
        const x = ex >= 0 ? ex : k, z = ez >= 0 ? ez : k, i = x + z * S + y * S * S;
        if (n.sky[i] > 1) skySeeds.push(n.cx * S + x, y, n.cz * S + z);
        if (n.blk[i] > 1) blkSeeds.push(n.cx * S + x, y, n.cz * S + z);
      }
    }
    const touched = new Set<Chunk>();
    this.spread(skySeeds, true, touched);
    this.spread(blkSeeds, false, touched);
    for (const t of touched) if (t !== c) t.dirty = true;
  }
}
