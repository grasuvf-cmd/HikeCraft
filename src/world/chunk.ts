export const CHUNK_SIZE = 16;
export const CHUNK_HEIGHT = 128;

export class Chunk {
  readonly blocks = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE * CHUNK_HEIGHT);
  readonly biomes = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE); // per column, index x + z*16
  maxY = 0;      // highest y that has ever held a non-air block (meshing upper bound)
  dirty = true;  // needs (re)meshing
  modified = false; // edited by the player since last save
  constructor(readonly cx: number, readonly cz: number) {}
  static index(x: number, y: number, z: number): number { return x + z * CHUNK_SIZE + y * CHUNK_SIZE * CHUNK_SIZE; }
  get(x: number, y: number, z: number): number { return this.blocks[Chunk.index(x, y, z)]; }
  set(x: number, y: number, z: number, id: number): void {
    this.blocks[Chunk.index(x, y, z)] = id;
    if (id !== 0 && y > this.maxY) this.maxY = y;
  }
}
