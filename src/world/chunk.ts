export const CHUNK_SIZE = 16;
export const CHUNK_HEIGHT = 64;

export class Chunk {
  readonly blocks = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE * CHUNK_HEIGHT);
  dirty = true; // needs (re)meshing
  constructor(readonly cx: number, readonly cz: number) {}
  static index(x: number, y: number, z: number): number { return x + z * CHUNK_SIZE + y * CHUNK_SIZE * CHUNK_SIZE; }
  get(x: number, y: number, z: number): number { return this.blocks[Chunk.index(x, y, z)]; }
  set(x: number, y: number, z: number, id: number): void { this.blocks[Chunk.index(x, y, z)] = id; }
}
