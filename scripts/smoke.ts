// Headless sanity checks for world + mesher (no browser needed): npm run smoke
import { World } from '../src/world/world';
import { createMesher } from '../src/render/mesher';
import { Id } from '../src/world/blocks';
import { CHUNK_SIZE as S } from '../src/world/chunk';

let failed = 0;
const check = (name: string, ok: boolean) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) failed++; };

const world = new World(1337);
const mesh = createMesher(() => [0, 0, 1, 1]);
const c = world.getChunk(0, 0);
const m = mesh(world, c)!;
check('chunk meshes', !!m && m.indices.length > 0);
check('4 verts + 6 indices per face', m.positions.length / 3 / 4 === m.indices.length / 6);
check('no NaN positions', m.positions.every(Number.isFinite));
check('indices in range', m.indices.every((i) => i < m.positions.length / 3));
check('bedrock bottom faces culled', Array.from({ length: m.positions.length / 3 }, (_, i) => m.positions[i * 3 + 1]).every((y) => y >= 0));

// Buried blocks emit no faces: a solid 3x3x3 cube has exactly 54 faces.
const w2 = new World(1);
const e = w2.getChunk(5, 5);
e.blocks.fill(0);
for (let y = 10; y < 13; y++) for (let z = 4; z < 7; z++) for (let x = 4; x < 7; x++) e.set(x, y, z, Id.STONE);
const cube = mesh(w2, e)!;
check('3x3x3 cube = 54 faces', cube.indices.length / 6 === 54);

// Editing a chunk border dirties the neighbour.
const w3 = new World(1);
const a = w3.getChunk(0, 0), b = w3.getChunk(-1, 0);
a.dirty = false; b.dirty = false;
w3.setBlock(0, 40, 3, Id.PLANKS);
check('border edit dirties neighbour', a.dirty && b.dirty);
check('getBlock reads setBlock', w3.getBlock(0, 40, 3) === Id.PLANKS);
check('negative coords map correctly', w3.getBlock(-1, 5, -1) === w3.getChunk(-1, -1).get(S - 1, 5, S - 1));

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
