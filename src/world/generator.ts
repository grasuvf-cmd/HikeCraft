// Placeholder terrain (rolling hills + trees). Replaced by seeded noise + biomes in Session 3.
import { Chunk, CHUNK_SIZE as S } from './chunk';
import { Id } from './blocks';

export function hash2(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function heightAt(wx: number, wz: number): number {
  return Math.round(24 + Math.sin(wx * 0.07) * 4 + Math.cos(wz * 0.05) * 4 + Math.sin((wx + wz) * 0.13) * 2);
}

export function generateChunk(chunk: Chunk, seed: number): void {
  const bx = chunk.cx * S, bz = chunk.cz * S;
  for (let z = 0; z < S; z++) {
    for (let x = 0; x < S; x++) {
      const h = heightAt(bx + x, bz + z);
      for (let y = 0; y <= h; y++) {
        let id: number = Id.STONE;
        if (y === 0) id = Id.BEDROCK;
        else if (y === h) id = h <= 21 ? Id.SAND : Id.GRASS;
        else if (y >= h - 3) id = h <= 21 ? Id.SAND : Id.DIRT;
        chunk.set(x, y, z, id);
      }
      // Trees stay inside the chunk (x,z in 3..12) so generation never touches neighbours.
      if (x >= 3 && x <= 12 && z >= 3 && z <= 12 && h > 21 && hash2(bx + x, bz + z, seed) < 0.012) {
        const th = 4 + Math.floor(hash2(bx + x, bz + z, seed + 1) * 2);
        const top = h + th;
        for (let ly = top - 2; ly <= top + 1; ly++) {
          const r = ly >= top ? 1 : 2;
          for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
            if (r === 2 && Math.abs(dx) === 2 && Math.abs(dz) === 2) continue;
            if (chunk.get(x + dx, ly, z + dz) === Id.AIR) chunk.set(x + dx, ly, z + dz, Id.LEAVES);
          }
        }
        for (let ly = h + 1; ly <= top; ly++) chunk.set(x, ly, z, Id.LOG);
      }
    }
  }
}
