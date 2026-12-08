import { Chunk, CHUNK_SIZE as S, CHUNK_HEIGHT as H } from './chunk';
import { generateChunk } from './generator';
import { rleDecode, rleEncode } from '../save/codec';
import type { SavedChunk } from '../save/types';

export class World {
  readonly chunks = new Map<number, Chunk>();
  /** Edited chunks in compressed form (loaded from disk, or evicted from memory). */
  private persisted = new Map<number, SavedChunk>();
  /** Keys in `persisted` that have not been written to disk yet. */
  private pendingWrite = new Set<number>();

  constructor(readonly seed = 1337, saved: SavedChunk[] = []) {
    for (const s of saved) this.persisted.set(World.key(s.cx, s.cz), s);
  }

  static key(cx: number, cz: number): number { return (cx + 32768) * 65536 + (cz + 32768); }

  /** Returns the chunk, generating it on first access. */
  getChunk(cx: number, cz: number): Chunk {
    const k = World.key(cx, cz);
    let c = this.chunks.get(k);
    if (!c) {
      c = new Chunk(cx, cz);
      const rec = this.persisted.get(k);
      const raw = rec ? rleDecode(rec.blocks, c.blocks.length) : null;
      if (rec && raw && rec.biomes.length === c.biomes.length) { c.blocks.set(raw); c.biomes.set(rec.biomes); c.maxY = rec.maxY; }
      else generateChunk(c, this.seed);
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
    c.modified = true;
    if (lx === 0) this.getChunk(cx - 1, cz).dirty = true;
    if (lx === S - 1) this.getChunk(cx + 1, cz).dirty = true;
    if (lz === 0) this.getChunk(cx, cz - 1).dirty = true;
    if (lz === S - 1) this.getChunk(cx, cz + 1).dirty = true;
  }

  private encode(c: Chunk): SavedChunk {
    return { cx: c.cx, cz: c.cz, blocks: rleEncode(c.blocks), biomes: c.biomes.slice(), maxY: c.maxY };
  }

  /** Compresses every edited chunk and returns all records still waiting to be written to disk. */
  flush(): SavedChunk[] {
    for (const [k, c] of this.chunks) {
      if (!c.modified) continue;
      this.persisted.set(k, this.encode(c));
      this.pendingWrite.add(k);
      c.modified = false;
    }
    return [...this.pendingWrite].map((k) => this.persisted.get(k)!);
  }

  /** Call after the records returned by flush() were safely written. */
  markWritten(recs: SavedChunk[]): void {
    for (const r of recs) { const k = World.key(r.cx, r.cz); if (this.persisted.get(k) === r) this.pendingWrite.delete(k); }
  }

  /** Frees chunk data far from the player. Edited chunks are kept in compressed form so nothing is lost. */
  pruneFar(pcx: number, pcz: number, keep: number): void {
    for (const [k, c] of this.chunks) {
      const dx = c.cx - pcx, dz = c.cz - pcz;
      if (dx * dx + dz * dz <= keep * keep) continue;
      if (c.modified) { this.persisted.set(k, this.encode(c)); this.pendingWrite.add(k); }
      this.chunks.delete(k);
    }
  }
}
