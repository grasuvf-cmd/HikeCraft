import { Chunk, CHUNK_SIZE as S, CHUNK_HEIGHT as H } from './chunk';
import { generateChunk } from './generator';

export class World {
  readonly chunks = new Map<number, Chunk>();
  constructor(readonly seed = 1337) {}

  static key(cx: number, cz: number): number { return (cx + 32768) * 65536 + (cz + 32768); }

  /** Returns the chunk, generating it on first access. */
  getChunk(cx: number, cz: number): Chunk {
    const k = World.key(cx, cz);
    let c = this.chunks.get(k);
    if (!c) {
      c = new Chunk(cx, cz);
      generateChunk(c, this.seed);
      this.chunks.set(k, c);
    }
    return c;
  }

  hasChunk(cx: number, cz: number): boolean { return this.chunks.has(World.key(cx, cz)); }

  biomeAt(x: number, z: number): number { return this.getChunk(x >> 4, z >> 4).biomes[(x & 15) + (z & 15) * 16]; }

  getBlock(x: number, y: number, z: number): number {
    if (y < 0 || y >= H) return 0;
    return this.getChunk(x >> 4, z >> 4).get(x & 15, y, z & 15);
  }

  setBlock(x: number, y: number, z: number, id: number): void {
    if (y < 0 || y >= H) return;
    const cx = x >> 4, cz = z >> 4, lx = x & 15, lz = z & 15;
    const c = this.getChunk(cx, cz);
    c.set(lx, y, lz, id);
    c.dirty = true;
    if (lx === 0) this.getChunk(cx - 1, cz).dirty = true;
    if (lx === S - 1) this.getChunk(cx + 1, cz).dirty = true;
    if (lz === 0) this.getChunk(cx, cz - 1).dirty = true;
    if (lz === S - 1) this.getChunk(cx, cz + 1).dirty = true;
  }
}
