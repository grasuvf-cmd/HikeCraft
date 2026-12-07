// Dev tool: biome histogram + cave/ore stats.  npm run biomes
import { surfaceInfo, SEA } from '../src/world/generator';
import { BIOMES } from '../src/world/biomes';
const seed = Number(process.argv[2] ?? 1337);
const counts = new Array(BIOMES.length).fill(0);
let n = 0, minH = 999, maxH = 0;
for (let x = -4000; x < 4000; x += 32) for (let z = -4000; z < 4000; z += 32) {
  const c = surfaceInfo(seed, x, z); counts[c.biome]++; n++; minH = Math.min(minH, c.height); maxH = Math.max(maxH, c.height);
}
console.log(`seed ${seed}  samples ${n}  height ${minH}..${maxH} (sea ${SEA})`);
BIOMES.forEach((b, i) => console.log(b.name.padEnd(14), ((counts[i] / n) * 100).toFixed(1).padStart(5) + '%'));
