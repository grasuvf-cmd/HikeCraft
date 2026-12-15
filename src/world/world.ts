import { Chunk, CHUNK_SIZE as S, CHUNK_HEIGHT as H } from './chunk';
import { generateChunk } from './generator';
import { rleDecode, rleEncode } from '../save/codec';
import type { SavedChunk } from '../save/types';
import { LightEngine } from './lighting';
import { BLOCKS, Id } from './blocks';
import { DIR_VEC } from './shapes';
import { entityKey, entityTypeFor, newEntity, type BlockEntity } from './blockEntity';

export class World {
  readonly chunks = new Map<number, Chunk>();
  /** Edited chunks in compressed form (loaded from disk, or evicted from memory). */
  private persisted = new Map<number, SavedChunk>();
  /** Keys in `persisted` that have not been written to disk yet. */
  private pendingWrite = new Set<number>();

  readonly light = new LightEngine(this);
  /** Containers and other data-carrying blocks, keyed "x,y,z". Independent of which chunks are loaded. */
  readonly entities = new Map<string, BlockEntity>();
  /** A block popped off because its support went away (plants, torches). */
  onPop: ((id: number, x: number, y: number, z: number, meta: number) => void) | null = null;
  /** A container block was removed; its contents are handed over so they can be dropped. */
  onEntityRemoved: ((e: BlockEntity, x: number, y: number, z: number) => void) | null = null;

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
      if (rec && raw && rec.biomes.length === c.biomes.length) {
        c.blocks.set(raw); c.biomes.set(rec.biomes); c.maxY = rec.maxY;
        const m = rec.meta ? rleDecode(rec.meta, c.meta.length) : null;
        if (m) c.meta.set(m);
      }
      else generateChunk(c, this.seed);
      this.chunks.set(k, c);
      this.light.initChunk(c);
    }
    return c;
  }

  hasChunk(cx: number, cz: number): boolean { return this.chunks.has(World.key(cx, cz)); }

  /** The chunk if it is loaded (never generates). */
  chunkAt(cx: number, cz: number): Chunk | undefined { return this.chunks.get(World.key(cx, cz)); }

  biomeAt(x: number, z: number): number { return this.getChunk(x >> 4, z >> 4).biomes[(x & 15) + (z & 15) * 16]; }

  getBlock(x: number, y: number, z: number): number {
    if (y < 0 || y >= H) return 0;
    return this.getChunk(x >> 4, z >> 4).get(x & 15, y, z & 15);
  }

  /** Metadata (orientation, open/closed, crop stage...) of a block. */
  getMeta(x: number, y: number, z: number): number {
    if (y < 0 || y >= H) return 0;
    return this.getChunk(x >> 4, z >> 4).meta[(x & 15) + (z & 15) * S + y * S * S];
  }

  /** Is a block of type `id` (with metadata `meta`) allowed to exist at (x,y,z)? (attached blocks need their support) */
  supported(id: number, x: number, y: number, z: number, meta = 0): boolean {
    const def = BLOCKS[id];
    const side = def.support ?? (def.shape === 'cross' ? 'below' : null);
    if (!side && def.boxKind !== 'bed') return true;
    if (side === 'farmland') { const b = this.getBlock(x, y - 1, z); return b === Id.FARMLAND || b === Id.FARMLAND_WET; }
    if (side === 'door') return this.getBlock(x, y - 1, z) === Id.DOOR_LOWER;
    if (id === Id.BED_FOOT || id === Id.BED_HEAD) { // both halves must exist, each on solid ground
      const v = DIR_VEC[meta & 3], k = id === Id.BED_FOOT ? 1 : -1;
      return BLOCKS[this.getBlock(x, y - 1, z)].opaque && this.getBlock(x + v[0] * k, y, z + v[2] * k) === (id === Id.BED_FOOT ? Id.BED_HEAD : Id.BED_FOOT);
    }
    if (!side) return true;
    const [dx, dy, dz] = side === 'below' ? [0, -1, 0] : side === 'meta' ? DIR_VEC[meta & 3] : side === 'px' ? [1, 0, 0] : side === 'nx' ? [-1, 0, 0] : side === 'pz' ? [0, 0, 1] : [0, 0, -1];
    const n = BLOCKS[this.getBlock(x + dx, y + dy, z + dz)];
    return def.shape === 'cross' ? n.solid : n.opaque;
  }

  /** Changes only the metadata of a block (door opened, crop grew...). */
  setMeta(x: number, y: number, z: number, meta: number): void {
    if (y < 0 || y >= H) return;
    const c = this.getChunk(x >> 4, z >> 4), i = (x & 15) + (z & 15) * S + y * S * S;
    if (c.meta[i] === meta) return;
    c.meta[i] = meta; c.dirty = true; c.modified = true;
    const lx = x & 15, lz = z & 15;
    if (lx === 0) this.getChunk((x >> 4) - 1, z >> 4).dirty = true;
    if (lx === S - 1) this.getChunk((x >> 4) + 1, z >> 4).dirty = true;
    if (lz === 0) this.getChunk(x >> 4, (z >> 4) - 1).dirty = true;
    if (lz === S - 1) this.getChunk(x >> 4, (z >> 4) + 1).dirty = true;
  }

  setBlock(x: number, y: number, z: number, id: number, meta = 0): void {
    if (y < 0 || y >= H) return;
    const cx = x >> 4, cz = z >> 4, lx = x & 15, lz = z & 15;
    const c = this.getChunk(cx, cz);
    const old = c.get(lx, y, lz), li = Chunk.index(lx, y, lz);
    if (old === id && c.meta[li] === meta) return;
    c.set(lx, y, lz, id);
    c.meta[li] = meta;
    c.dirty = true;
    c.modified = true;
    if (lx === 0) this.getChunk(cx - 1, cz).dirty = true;
    if (lx === S - 1) this.getChunk(cx + 1, cz).dirty = true;
    if (lz === 0) this.getChunk(cx, cz - 1).dirty = true;
    if (lz === S - 1) this.getChunk(cx, cz + 1).dirty = true;
    if (old !== id) this.light.update(x, y, z, id);

    const key = entityKey(x, y, z), ot = entityTypeFor(old), nt = entityTypeFor(id);
    if (ot && ot !== nt) { const e = this.entities.get(key); if (e) { this.entities.delete(key); this.onEntityRemoved?.(e, x, y, z); } }
    if (nt && !this.entities.has(key)) this.entities.set(key, newEntity(nt));

    for (let d = 0; d < 6; d++) { // anything attached to this cell that lost its support pops off
      const nx = x + (d === 0 ? 1 : d === 1 ? -1 : 0), ny = y + (d === 2 ? 1 : d === 3 ? -1 : 0), nz = z + (d === 4 ? 1 : d === 5 ? -1 : 0);
      if (ny < 0 || ny >= H) continue;
      const nid = this.getBlock(nx, ny, nz);
      if (nid === 0) continue;
      const nm = this.getMeta(nx, ny, nz);
      if (!this.supported(nid, nx, ny, nz, nm)) { this.setBlock(nx, ny, nz, 0); this.onPop?.(nid, nx, ny, nz, nm); }
    }
  }

  private encode(c: Chunk): SavedChunk {
    const rec: SavedChunk = { cx: c.cx, cz: c.cz, blocks: rleEncode(c.blocks), biomes: c.biomes.slice(), maxY: c.maxY };
    if (c.meta.some((v) => v !== 0)) rec.meta = rleEncode(c.meta);
    return rec;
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
