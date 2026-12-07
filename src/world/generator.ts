// Seeded terrain: continents/mountains from layered noise, climate-based biomes, caves, ores, trees, plants.
import { Chunk, CHUNK_SIZE as S, CHUNK_HEIGHT as H } from './chunk';
import { Id } from './blocks';
import { Noise, fbm2 } from './noise';
import { Biome } from './biomes';

export const SEA = 40;

export function hash2(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function mulberry(seed: number): () => number {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---- tunables ----
const MT0 = 0.30, MT1 = 0.62;          // continentalness range where mountains ramp up
const TUNNEL = 0.016, CHEESE = 0.58;   // cave thresholds

export class Terrain {
  cont: Noise; eros: Noise; peak: Noise; det: Noise; temp: Noise; humid: Noise; caveA: Noise; caveB: Noise; caveC: Noise;
  constructor(seed: number) {
    const n = (k: number) => new Noise(seed * 31 + k * 7919);
    this.cont = n(1); this.eros = n(2); this.peak = n(3); this.det = n(4); this.temp = n(5); this.humid = n(6);
    this.caveA = n(7); this.caveB = n(8); this.caveC = n(9);
  }
}
const cache = new Map<number, Terrain>();
export const terrainFor = (seed: number): Terrain => { let t = cache.get(seed); if (!t) { t = new Terrain(seed); cache.set(seed, t); } return t; };

export interface Column { height: number; biome: number; temp: number; humid: number }

function pickBiome(h: number, t: number, u: number): number {
  if (h < SEA - 1) return Biome.OCEAN;
  if (h > SEA + 36) return Biome.MOUNTAINS;
  if (u > 0.22 && Math.abs(t) < 0.3 && h <= SEA + 6) return Biome.SWAMP;
  if (h <= SEA) return Biome.BEACH;
  if (t < -0.25) return u > 0.0 ? Biome.TAIGA : Biome.SNOWY;
  if (t > 0.3 && u < -0.2) return Biome.MESA;
  if (t > 0.18) return u < -0.05 ? Biome.DESERT : u < 0.2 ? Biome.SAVANNA : Biome.JUNGLE;
  return u > 0.05 ? Biome.FOREST : Biome.PLAINS;
}

export function columnInfo(T: Terrain, x: number, z: number): Column {
  const cont = fbm2(T.cont, x / 700, z / 700, 5);
  const eros = fbm2(T.eros, x / 400, z / 400, 3);
  const peak = fbm2(T.peak, x / 220, z / 220, 4);
  const detail = fbm2(T.det, x / 48, z / 48, 3);
  const temp = fbm2(T.temp, x / 600, z / 600, 3);
  const humid = fbm2(T.humid, x / 600, z / 600, 3);
  const mt = smooth(MT0, MT1, cont) * (26 + 44 * Math.max(0, peak + 0.2));
  const raw = SEA + 4 + cont * 30 + mt + detail * (2 + 7 * smooth(-0.3, 0.5, eros));
  const height = Math.max(3, Math.min(H - 6, Math.round(raw)));
  return { height, biome: pickBiome(height, temp, humid), temp, humid };
}
export const surfaceInfo = (seed: number, x: number, z: number): Column => columnInfo(terrainFor(seed), x, z);

// ---- caves: coarse 4-block noise grids, trilinearly interpolated ----
const GX = 5, GY = 33;
function makeGrid(fn: (x: number, y: number, z: number) => number, bx: number, bz: number): Float32Array {
  const g = new Float32Array(GX * GX * GY);
  for (let gx = 0; gx < GX; gx++) for (let gz = 0; gz < GX; gz++) for (let gy = 0; gy < GY; gy++) g[(gx * GX + gz) * GY + gy] = fn(bx + gx * 4, gy * 4, bz + gz * 4);
  return g;
}
function sampleGrid(g: Float32Array, x: number, y: number, z: number): number {
  const gx = x >> 2, gz = z >> 2, gy = y >> 2, fx = (x & 3) / 4, fz = (z & 3) / 4, fy = (y & 3) / 4;
  const at = (a: number, b: number) => { const i = (a * GX + b) * GY + gy; return g[i] + (g[i + 1] - g[i]) * fy; };
  const x0 = at(gx, gz) + (at(gx, gz + 1) - at(gx, gz)) * fz;
  const x1 = at(gx + 1, gz) + (at(gx + 1, gz + 1) - at(gx + 1, gz)) * fz;
  return x0 + (x1 - x0) * fx;
}

const ORES = [
  { id: Id.COAL_ORE, tries: 16, min: 5, max: 100, size: 8 }, { id: Id.IRON_ORE, tries: 9, min: 5, max: 64, size: 6 },
  { id: Id.GOLD_ORE, tries: 3, min: 5, max: 30, size: 5 }, { id: Id.REDSTONE_ORE, tries: 5, min: 5, max: 16, size: 6 },
  { id: Id.LAPIS_ORE, tries: 2, min: 5, max: 30, size: 4 }, { id: Id.DIAMOND_ORE, tries: 2, min: 5, max: 16, size: 4 },
  { id: Id.ANDESITE, tries: 3, min: 5, max: 90, size: 14 }, { id: Id.DIORITE, tries: 3, min: 5, max: 90, size: 14 },
  { id: Id.GRANITE, tries: 3, min: 5, max: 90, size: 14 }, { id: Id.GRAVEL, tries: 3, min: 5, max: 70, size: 10 },
];
const BANDS = [Id.TERRACOTTA, Id.ORANGE_TERRACOTTA, Id.TERRACOTTA, Id.WHITE_TERRACOTTA, Id.RED_TERRACOTTA, Id.TERRACOTTA, Id.ORANGE_TERRACOTTA, Id.YELLOW_TERRACOTTA];

type Tree = 'oak' | 'birch' | 'spruce' | 'jungle' | 'acacia';
// Probabilities are per ELIGIBLE column (trees only grow in x,z 4..11 so they never cross chunk borders).
const TREES: Record<number, [Tree, number][]> = {
  [Biome.PLAINS]: [['oak', 0.008]], [Biome.FOREST]: [['oak', 0.09], ['birch', 0.03]], [Biome.TAIGA]: [['spruce', 0.1]],
  [Biome.SNOWY]: [['spruce', 0.012]], [Biome.JUNGLE]: [['jungle', 0.12]], [Biome.SWAMP]: [['oak', 0.05]],
  [Biome.SAVANNA]: [['acacia', 0.02]], [Biome.MOUNTAINS]: [['spruce', 0.03]],
};
const PLANTS: Record<number, [number, number][]> = {
  [Biome.PLAINS]: [[Id.TALL_GRASS, 0.12], [Id.DANDELION, 0.015], [Id.POPPY, 0.015]],
  [Biome.FOREST]: [[Id.TALL_GRASS, 0.06], [Id.DANDELION, 0.01], [Id.POPPY, 0.01]],
  [Biome.SAVANNA]: [[Id.TALL_GRASS, 0.1]], [Biome.JUNGLE]: [[Id.TALL_GRASS, 0.25]], [Biome.SWAMP]: [[Id.TALL_GRASS, 0.1]],
  [Biome.TAIGA]: [[Id.TALL_GRASS, 0.05]], [Biome.MOUNTAINS]: [[Id.TALL_GRASS, 0.04]],
};

function setIfAir(c: Chunk, x: number, y: number, z: number, id: number): void {
  if (y >= 0 && y < H && x >= 0 && x < S && z >= 0 && z < S && c.get(x, y, z) === Id.AIR) c.set(x, y, z, id);
}
function leafDisc(c: Chunk, x: number, y: number, z: number, r: number, round: number): void {
  for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) if (Math.abs(dx) + Math.abs(dz) <= r * round) setIfAir(c, x + dx, y, z + dz, Id.LEAVES);
}
function trunk(c: Chunk, x: number, z: number, y0: number, y1: number, id: number): void {
  for (let y = y0; y <= Math.min(y1, H - 1); y++) { const b = c.get(x, y, z); if (b === Id.AIR || b === Id.LEAVES || b === Id.TALL_GRASS) c.set(x, y, z, id); }
}
function growTree(c: Chunk, kind: Tree, x: number, z: number, h: number, r: number): void {
  const y0 = h + 1;
  if (kind === 'oak' || kind === 'birch') {
    const th = (kind === 'oak' ? 4 : 5) + Math.floor(r * (kind === 'oak' ? 2 : 3)), top = h + th;
    for (let ly = top - 2; ly <= top + 1; ly++) leafDisc(c, x, ly, z, ly >= top ? 1 : 2, ly >= top ? 2 : 1.5);
    trunk(c, x, z, y0, top, kind === 'oak' ? Id.LOG : Id.BIRCH_LOG);
  } else if (kind === 'spruce') {
    const th = 6 + Math.floor(r * 4), top = h + th, radii = [0, 1, 2, 1, 2, 3, 2, 3];
    for (let i = 0; i <= th - 2; i++) leafDisc(c, x, top + 1 - i, z, radii[Math.min(i, 7)], 1.5);
    trunk(c, x, z, y0, top, Id.SPRUCE_LOG);
  } else if (kind === 'jungle') {
    const th = 9 + Math.floor(r * 6), top = h + th;
    for (let ly = top - 2; ly <= top + 1; ly++) leafDisc(c, x, ly, z, ly >= top ? 2 : 3, 1.5);
    trunk(c, x, z, y0, top, Id.JUNGLE_LOG);
  } else {
    const th = 5 + Math.floor(r * 2), top = h + th;
    leafDisc(c, x, top, z, 3, 1.5); leafDisc(c, x, top + 1, z, 2, 1.5);
    trunk(c, x, z, y0, top, Id.ACACIA_LOG);
  }
}

function blob(c: Chunk, rng: () => number, id: number, size: number, ox: number, oy: number, oz: number): void {
  let x = ox, y = oy, z = oz;
  for (let i = 0; i < size; i++) {
    if (x >= 0 && x < S && z >= 0 && z < S && y > 0 && y < H && c.get(x, y, z) === Id.STONE) c.set(x, y, z, id);
    const d = Math.floor(rng() * 6);
    if (d === 0) x++; else if (d === 1) x--; else if (d === 2) y++; else if (d === 3) y--; else if (d === 4) z++; else z--;
  }
}

export function generateChunk(chunk: Chunk, seed: number): void {
  const T = terrainFor(seed);
  const bx = chunk.cx * S, bz = chunk.cz * S;
  const heights = new Int16Array(S * S);

  for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) {
    const wx = bx + x, wz = bz + z, i = x + z * S;
    const col = columnInfo(T, wx, wz), h = col.height, biome = col.biome;
    heights[i] = h; chunk.biomes[i] = biome;

    let top: number = Id.GRASS, fill: number = Id.DIRT, deep = 0;
    switch (biome) {
      case Biome.SNOWY: top = Id.SNOW; break;
      case Biome.DESERT: top = Id.SAND; fill = Id.SAND; deep = Id.SANDSTONE; break;
      case Biome.BEACH: top = Id.SAND; fill = Id.SAND; deep = Id.SANDSTONE; break;
      case Biome.MESA: top = Id.RED_SAND; break;
      case Biome.OCEAN: { const n = T.det.n2(wx / 20, wz / 20); top = n > 0.3 ? Id.GRAVEL : n < -0.3 ? Id.CLAY : Id.SAND; fill = top === Id.GRAVEL ? Id.GRAVEL : Id.SAND; break; }
      case Biome.MOUNTAINS: if (h >= SEA + 62) { top = Id.SNOW; fill = Id.STONE; } else if (h >= SEA + 38) { top = Id.STONE; fill = Id.STONE; } break;
    }
    if (h < SEA && (top === Id.GRASS || top === Id.SNOW)) top = Id.DIRT;
    const bandOff = Math.floor(T.det.n2(wx / 50 + 7, wz / 50) * 4 + 4);

    for (let y = 1; y <= h; y++) {
      const d = h - y;
      let id: number = Id.STONE;
      if (d === 0) id = top; else if (d <= 3) id = fill; else if (d <= 6 && deep) id = deep;
      if (biome === Biome.MESA && d > 0 && d <= 16) id = BANDS[(y + bandOff) % BANDS.length];
      chunk.set(x, y, z, id);
    }
    chunk.set(x, 0, z, Id.BEDROCK);
    for (let y = 1; y <= 3; y++) if (hash2(wx * 7 + y, wz, seed + 3) < (4 - y) / 4 * 0.6) chunk.set(x, y, z, Id.BEDROCK);
    if (h < SEA) {
      for (let y = h + 1; y <= SEA; y++) chunk.set(x, y, z, Id.WATER);
      if (col.temp < -0.35) chunk.set(x, SEA, z, Id.ICE);
    }
  }

  // caves
  const gA = makeGrid((x, y, z) => T.caveA.n3(x / 30, y / 20, z / 30), bx, bz);
  const gB = makeGrid((x, y, z) => T.caveB.n3(x / 30 + 100, y / 20, z / 30 + 100), bx, bz);
  const gC = makeGrid((x, y, z) => T.caveC.n3(x / 50, y / 30, z / 50), bx, bz);
  for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) {
    const maxY = Math.min(heights[x + z * S] - 3, 100);
    for (let y = 5; y <= maxY; y++) {
      const id = chunk.get(x, y, z);
      if (id === Id.AIR || id === Id.BEDROCK || id === Id.WATER || id === Id.ICE) continue;
      const a = sampleGrid(gA, x, y, z);
      let carve = false;
      if (a * a < TUNNEL) { const b = sampleGrid(gB, x, y, z); carve = a * a + b * b < TUNNEL; }
      if (!carve && y < 48) carve = sampleGrid(gC, x, y, z) > CHEESE;
      if (carve) chunk.set(x, y, z, y <= 9 ? Id.LAVA : Id.AIR);
    }
  }

  // ores & stone variants
  const rng = mulberry(hash2(chunk.cx, chunk.cz, seed) * 4294967296);
  for (const o of ORES) for (let t = 0; t < o.tries; t++)
    blob(chunk, rng, o.id, o.size, Math.floor(rng() * S), o.min + Math.floor(rng() * (o.max - o.min)), Math.floor(rng() * S));

  // trees, cacti, plants
  for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) {
    const i = x + z * S, h = heights[i], biome = chunk.biomes[i], wx = bx + x, wz = bz + z;
    if (h < SEA || chunk.get(x, h, z) === Id.AIR || chunk.get(x, h + 1, z) !== Id.AIR) continue;
    const surf = chunk.get(x, h, z);
    let used = false;
    const trees = TREES[biome];
    if (trees && x >= 4 && x <= 11 && z >= 4 && z <= 11 && (surf === Id.GRASS || surf === Id.SNOW || surf === Id.DIRT)) {
      const r = hash2(wx, wz, seed + 7);
      let acc = 0;
      for (const [kind, p] of trees) { acc += p; if (r < acc) { growTree(chunk, kind, x, z, h, hash2(wx, wz, seed + 8)); used = true; break; } }
    }
    if (used) continue;
    const r2 = hash2(wx, wz, seed + 13);
    if (surf === Id.GRASS && PLANTS[biome]) {
      let acc = 0;
      for (const [id, p] of PLANTS[biome]) { acc += p; if (r2 < acc) { chunk.set(x, h + 1, z, id); break; } }
    } else if (surf === Id.SAND && biome === Biome.DESERT) {
      if (r2 < 0.006) { const ch = 1 + Math.floor(hash2(wx, wz, seed + 14) * 3); for (let k = 1; k <= ch; k++) chunk.set(x, h + k, z, Id.CACTUS); }
      else if (r2 < 0.016) chunk.set(x, h + 1, z, Id.DEAD_BUSH);
    } else if (surf === Id.RED_SAND && r2 < 0.01) chunk.set(x, h + 1, z, Id.DEAD_BUSH);
  }
}
