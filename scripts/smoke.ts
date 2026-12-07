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

// ---- Session 2: physics + raycast ----
import { stepBody, PLAYER_H, overlapsBlock, type Body } from '../src/game/physics';
import { raycast } from '../src/game/raycast';
const fw = new World(2);
const fc = fw.getChunk(0, 0);
fc.blocks.fill(0);
for (let y = 0; y <= 10; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) fc.set(x, y, z, Id.STONE);
const body: Body = { x: 8.5, y: 20, z: 8.5, vx: 0, vy: 0, vz: 0, onGround: false };
for (let i = 0; i < 120; i++) { body.vy = Math.max(body.vy - 32 / 60, -60); stepBody(fw, body, 1 / 60); }
check('player lands on floor (y~11)', Math.abs(body.y - 11) < 0.01 && body.onGround);
// wall at x=11 (y 11..13): walking +x must stop at 11 - 0.3
for (let y = 11; y <= 13; y++) for (let z = 0; z < 16; z++) fc.set(11, y, z, Id.STONE);
body.vx = 5;
for (let i = 0; i < 120; i++) { body.vy = Math.max(body.vy - 32 / 60, -60); stepBody(fw, body, 1 / 60); body.vx = 5; }
check('wall stops player (x~10.7)', body.x < 10.71 && body.x > 10.6);
check('fast fall does not tunnel', (() => { const b: Body = { x: 4.5, y: 40, z: 4.5, vx: 0, vy: -60, vz: 0, onGround: false }; for (let i = 0; i < 30; i++) stepBody(fw, b, 1 / 20); return b.y >= 10.99; })());
check('headroom: PLAYER_H sane', PLAYER_H === 1.8);
const hit = raycast(fw, 5.5, 20.5, 5.5, 0, -1, 0, 20);
check('raycast down hits floor top, normal +y', !!hit && hit.y === 10 && hit.ny === 1 && hit.x === 5 && hit.z === 5);
check('raycast out of reach = null', raycast(fw, 5.5, 20.5, 5.5, 0, -1, 0, 5) === null);
const hx = raycast(fw, 9.5, 12.5, 8.5, 1, 0, 0, 6);
check('raycast sideways hits wall, normal -x', !!hx && hx.x === 11 && hx.nx === -1);
check('overlapsBlock detects own cell', overlapsBlock({ ...body, x: 5.5, y: 11, z: 5.5 }, 5, 11, 5) && !overlapsBlock({ ...body, x: 5.5, y: 11, z: 5.5 }, 7, 11, 5));

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
