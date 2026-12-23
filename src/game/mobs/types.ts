// Mob definitions: stats, spawn rules, drops and a procedural box model. All art is original and generated in code.
import { Biome } from '../../world/biomes';
import { Id } from '../../world/blocks';
import { Item } from '../items';

export type RGB = [number, number, number];
export type Anim = 'legA' | 'legB' | 'head' | 'wingL' | 'wingR' | 'armA' | 'armB';
/** One box of a model. Sizes/positions are in blocks, relative to the mob's feet (bottom centre), facing +z. */
export interface PartDef {
  name: string;
  size: [number, number, number];
  pos: [number, number, number];     // centre of the box at rest
  pivot?: [number, number, number];  // joint the part swings around (defaults to its centre)
  anim?: Anim;
  rest?: [number, number, number];    // rotation (radians) around the pivot when standing still, e.g. arms held forward
  only?: 'woolly' | 'sheared'; // drawn only while the sheep has / lacks its wool
  /** Colour of pixel (x, y) in 0..15 of face 0..5 (+x, -x, +y, -y, +z front, -z back). */
  paint: (face: number, x: number, y: number, r: () => number) => RGB;
}
export interface DropDef { id: number; min: number; max: number; chance?: number }
/** Hostile behaviour: notices the player within `detect` blocks, chases at `speed`, hits for `dmg` every `cooldown` s when within `reach`. */
export interface HostileDef { detect: number; dmg: number; reach: number; cooldown: number; speed: number; sun: boolean; leap?: boolean }
export interface MobType {
  id: string; name: string;
  w: number; h: number; hp: number; speed: number;
  weight: number; group: [number, number];
  biomes: number[]; surfaces: number[];
  drops: DropDef[];
  breed: number;   // item that puts adults in love / speeds up babies (passive animals)
  hostile?: HostileDef;
  parts: PartDef[];
}

const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
const jit = (c: RGB, amt: number, r: () => number): RGB => { const n = (r() - 0.5) * 2 * amt; return [clamp(c[0] + n), clamp(c[1] + n), clamp(c[2] + n)]; };
const hash = (a: number, b: number, c: number): number => { let h = Math.imul(a + 17, 374761393) ^ Math.imul(b + 31, 668265263) ^ Math.imul(c + 7, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const solid = (c: RGB, amt = 8) => (_f: number, _x: number, _y: number, r: () => number): RGB => jit(c, amt, r);

// ---- cow: rust-and-cream patches, pale muzzle ----
const RUST: RGB = [148, 88, 54], CREAM: RGB = [232, 222, 198], HOOF: RGB = [58, 44, 38], MUZZLE: RGB = [214, 176, 160], DARK: RGB = [44, 32, 30];
const cowBody = (f: number, x: number, y: number, r: () => number): RGB => (hash(x >> 2, (y >> 2) + f * 5, 11) < 0.4 ? jit(CREAM, 8, r) : jit(RUST, 10, r));
const COW_PARTS: PartDef[] = [
  { name: 'body', size: [0.8, 0.7, 1.2], pos: [0, 0.95, 0], paint: cowBody },
  { name: 'head', size: [0.55, 0.55, 0.5], pos: [0, 1.12, 0.82], pivot: [0, 1.0, 0.6], anim: 'head', paint: (f, x, y, r) => f === 4 ? ((y >= 9) ? (y === 12 && (x === 5 || x === 10) ? DARK : jit(MUZZLE, 6, r)) : (y === 5 && (x === 3 || x === 12) ? DARK : jit(CREAM, 6, r))) : cowBody(f, x, y, r) },
  { name: 'hornL', size: [0.08, 0.16, 0.08], pos: [0.3, 1.46, 0.78], paint: solid([226, 214, 186]) },
  { name: 'hornR', size: [0.08, 0.16, 0.08], pos: [-0.3, 1.46, 0.78], paint: solid([226, 214, 186]) },
  { name: 'udder', size: [0.26, 0.1, 0.3], pos: [0, 0.55, -0.35], paint: solid([226, 150, 150]) },
  ...([[0.27, 0.42, 'legA'], [-0.27, 0.42, 'legB'], [0.27, -0.42, 'legB'], [-0.27, -0.42, 'legA']] as [number, number, Anim][]).map(([x, z, a], i): PartDef => ({
    name: `leg${i}`, size: [0.24, 0.55, 0.24], pos: [x, 0.275, z], pivot: [x, 0.55, z], anim: a, paint: (f, _x, y, r) => (f === 3 || y > 12 ? jit(HOOF, 6, r) : jit(RUST, 10, r)),
  })),
];

// ---- pig: pink, darker snout ----
const PINK: RGB = [236, 156, 166], SNOUT: RGB = [214, 120, 134];
const pigPaint = (f: number, x: number, y: number, r: () => number): RGB => (hash(x >> 1, y >> 1, f) < 0.08 ? jit([222, 134, 146], 6, r) : jit(PINK, 8, r));
const PIG_PARTS: PartDef[] = [
  { name: 'body', size: [0.7, 0.55, 0.95], pos: [0, 0.58, 0], paint: pigPaint },
  { name: 'head', size: [0.5, 0.45, 0.45], pos: [0, 0.72, 0.68], pivot: [0, 0.62, 0.5], anim: 'head', paint: (f, x, y, r) => f === 4 ? ((y === 6 && (x === 3 || x === 12)) ? DARK : jit(PINK, 6, r)) : pigPaint(f, x, y, r) },
  { name: 'snout', size: [0.26, 0.18, 0.1], pos: [0, 0.64, 0.96], pivot: [0, 0.62, 0.5], anim: 'head', paint: (f, x, y, r) => (f === 4 && y >= 6 && y <= 9 && (x === 5 || x === 10) ? DARK : jit(SNOUT, 6, r)) },
  ...([[0.22, 0.32, 'legA'], [-0.22, 0.32, 'legB'], [0.22, -0.32, 'legB'], [-0.22, -0.32, 'legA']] as [number, number, Anim][]).map(([x, z, a], i): PartDef => ({
    name: `leg${i}`, size: [0.2, 0.3, 0.2], pos: [x, 0.15, z], pivot: [x, 0.3, z], anim: a, paint: (f, _x, y, r) => (f === 3 || y > 12 ? jit([120, 70, 76], 5, r) : jit([226, 142, 152], 8, r)),
  })),
];

// ---- sheep: cream wool, tan face ----
const WOOL: RGB = [238, 232, 216], FACE: RGB = [196, 164, 138];
const sheepWool = (_f: number, x: number, y: number, r: () => number): RGB => (hash(x >> 1, y >> 1, 3) < 0.25 ? jit([222, 216, 198], 6, r) : jit(WOOL, 9, r));
const SHEEP_PARTS: PartDef[] = [
  { name: 'wool', size: [0.82, 0.76, 1.0], pos: [0, 0.98, 0], only: 'woolly', paint: sheepWool },
  { name: 'skin', size: [0.66, 0.6, 0.88], pos: [0, 0.94, 0], only: 'sheared', paint: (f, x, y, r) => (hash(x >> 2, y >> 2, f) < 0.2 ? jit([204, 160, 138], 6, r) : jit([222, 182, 160], 8, r)) },
  { name: 'head', size: [0.44, 0.46, 0.46], pos: [0, 1.12, 0.72], pivot: [0, 1.0, 0.5], anim: 'head', paint: (f, x, y, r) => (f === 4 ? ((y === 5 && (x === 3 || x === 12)) ? DARK : jit(FACE, 6, r)) : f === 2 ? jit(WOOL, 6, r) : jit(FACE, 8, r)) },
  ...([[0.24, 0.32, 'legA'], [-0.24, 0.32, 'legB'], [0.24, -0.32, 'legB'], [-0.24, -0.32, 'legA']] as [number, number, Anim][]).map(([x, z, a], i): PartDef => ({
    name: `leg${i}`, size: [0.2, 0.55, 0.2], pos: [x, 0.275, z], pivot: [x, 0.55, z], anim: a, paint: solid([178, 150, 128], 8),
  })),
];

// ---- chicken: white, yellow beak and legs, red comb ----
const FEATHER_W: RGB = [244, 242, 236], BEAK: RGB = [240, 190, 52], COMB: RGB = [200, 42, 42], LEG: RGB = [234, 188, 64];
const CHICKEN_PARTS: PartDef[] = [
  { name: 'body', size: [0.34, 0.3, 0.5], pos: [0, 0.4, 0], paint: (_f, _x, _y, r) => jit(FEATHER_W, 6, r) },
  { name: 'head', size: [0.2, 0.24, 0.2], pos: [0, 0.68, 0.3], pivot: [0, 0.58, 0.2], anim: 'head', paint: (f, x, y, r) => (f === 4 && y === 6 && (x === 3 || x === 12) ? DARK : jit(FEATHER_W, 5, r)) },
  { name: 'beak', size: [0.1, 0.06, 0.1], pos: [0, 0.66, 0.45], pivot: [0, 0.58, 0.2], anim: 'head', paint: solid(BEAK, 4) },
  { name: 'comb', size: [0.05, 0.08, 0.12], pos: [0, 0.83, 0.3], pivot: [0, 0.58, 0.2], anim: 'head', paint: solid(COMB, 6) },
  { name: 'wingL', size: [0.05, 0.2, 0.3], pos: [0.2, 0.43, 0], pivot: [0.18, 0.52, 0], anim: 'wingL', paint: (_f, _x, _y, r) => jit([232, 230, 222], 7, r) },
  { name: 'wingR', size: [0.05, 0.2, 0.3], pos: [-0.2, 0.43, 0], pivot: [-0.18, 0.52, 0], anim: 'wingR', paint: (_f, _x, _y, r) => jit([232, 230, 222], 7, r) },
  { name: 'legL', size: [0.05, 0.22, 0.05], pos: [0.08, 0.11, 0], pivot: [0.08, 0.22, 0], anim: 'legA', paint: solid(LEG, 4) },
  { name: 'legR', size: [0.05, 0.22, 0.05], pos: [-0.08, 0.11, 0], pivot: [-0.08, 0.22, 0], anim: 'legB', paint: solid(LEG, 4) },
];

// ---- hostile creatures: original designs ----
/** A tall, stooped humanoid shape used by the shambler and the brute (scaled). */
function humanoid(skin: RGB, cloth: RGB, eye: RGB, s: number): PartDef[] {
  const skinP = (f: number, x: number, y: number, r: () => number): RGB => (hash(x >> 1, y >> 1, f + 3) < 0.12 ? jit([skin[0] - 22, skin[1] - 22, skin[2] - 22], 5, r) : jit(skin, 8, r));
  const clothP = (f: number, x: number, y: number, r: () => number): RGB => (hash(x >> 2, y >> 1, f) < 0.22 ? jit(skin, 8, r) : jit(cloth, 9, r)); // torn cloth with skin showing through
  const arm = (sx: number, anim: Anim): PartDef => ({ name: `arm${sx}`, size: [0.2 * s, 0.68 * s, 0.2 * s], pos: [sx * 0.37 * s, 1.04 * s, 0], pivot: [sx * 0.37 * s, 1.38 * s, 0], anim, rest: [-1.38, 0, 0], paint: (f, x, y, r) => (y > 9 ? skinP(f, x, y, r) : clothP(f, x, y, r)) });
  const leg = (sx: number, anim: Anim): PartDef => ({ name: `leg${sx}`, size: [0.22 * s, 0.7 * s, 0.22 * s], pos: [sx * 0.13 * s, 0.35 * s, 0], pivot: [sx * 0.13 * s, 0.7 * s, 0], anim, paint: (f, x, y, r) => (y > 11 ? clothP(f, x, y, r) : jit([cloth[0] - 30, cloth[1] - 30, cloth[2] - 30], 6, r)) });
  return [
    { name: 'torso', size: [0.52 * s, 0.72 * s, 0.3 * s], pos: [0, 1.06 * s, 0], paint: clothP },
    { name: 'head', size: [0.46 * s, 0.46 * s, 0.46 * s], pos: [0, 1.66 * s, 0.04 * s], pivot: [0, 1.42 * s, 0], anim: 'head', paint: (f, x, y, r) => {
      if (f === 4) { // face: hollow dark sockets with a glowing pupil, a rough mouth line
        if (y >= 5 && y <= 7 && ((x >= 3 && x <= 5) || (x >= 10 && x <= 12))) return y === 6 && (x === 4 || x === 11) ? eye : [26, 30, 28];
        if (y === 11 && x >= 4 && x <= 11) return [34, 30, 28];
      }
      return skinP(f, x, y, r);
    } },
    arm(1, 'armA'), arm(-1, 'armB'), leg(1, 'legA'), leg(-1, 'legB'),
  ];
}

/** Low, wide six-legged creature: dark shell, pale markings, four amber eyes. */
function skitterParts(): PartDef[] {
  const SHELL: RGB = [40, 46, 72], MARK: RGB = [150, 160, 192], EYE: RGB = [236, 192, 62];
  const shell = (f: number, x: number, y: number, r: () => number): RGB => ((x % 5 === 2 && y > 3) ? jit(MARK, 8, r) : jit(SHELL, 8, r));
  const parts: PartDef[] = [
    { name: 'body', size: [0.8, 0.36, 1.0], pos: [0, 0.42, 0.05], paint: shell },
    { name: 'abdomen', size: [0.6, 0.32, 0.55], pos: [0, 0.46, -0.65], paint: (f, x, y, r) => (hash(x >> 1, y >> 1, f) < 0.25 ? jit(MARK, 8, r) : jit([54, 60, 90], 8, r)) },
    { name: 'head', size: [0.46, 0.32, 0.4], pos: [0, 0.42, 0.66], pivot: [0, 0.4, 0.52], anim: 'head', paint: (f, x, y, r) => (f === 4 && y === 5 && (x === 2 || x === 5 || x === 10 || x === 13) ? EYE : jit([30, 34, 56], 6, r)) },
  ];
  for (const sx of [1, -1]) for (let i = 0; i < 3; i++) {
    const z = -0.3 + i * 0.35;
    parts.push({ name: `leg${sx}${i}`, size: [0.5, 0.07, 0.07], pos: [sx * 0.65, 0.3, z], pivot: [sx * 0.4, 0.4, z], anim: (i + (sx > 0 ? 0 : 1)) % 2 ? 'legA' : 'legB', rest: [0, 0, -0.5 * sx], paint: solid([28, 32, 52], 6) });
  }
  return parts;
}

const B = Biome;
export const MOB_TYPES: MobType[] = [
  { id: 'cow', name: 'Cow', w: 0.9, h: 1.4, hp: 10, speed: 1.0, weight: 8, group: [2, 4], biomes: [B.PLAINS, B.FOREST, B.TAIGA, B.SAVANNA, B.SNOWY, B.MOUNTAINS], surfaces: [Id.GRASS, Id.SNOW],
    drops: [{ id: Item.LEATHER, min: 0, max: 2 }, { id: Item.RAW_BEEF, min: 1, max: 3 }], breed: Item.WHEAT, parts: COW_PARTS },
  { id: 'pig', name: 'Pig', w: 0.85, h: 0.9, hp: 10, speed: 1.2, weight: 10, group: [2, 3], biomes: [B.PLAINS, B.FOREST, B.JUNGLE, B.SWAMP], surfaces: [Id.GRASS],
    drops: [{ id: Item.RAW_PORKCHOP, min: 1, max: 3 }], breed: Item.WHEAT, parts: PIG_PARTS },
  { id: 'sheep', name: 'Sheep', w: 0.9, h: 1.3, hp: 8, speed: 1.1, weight: 12, group: [2, 4], biomes: [B.PLAINS, B.FOREST, B.TAIGA, B.MOUNTAINS, B.SNOWY], surfaces: [Id.GRASS, Id.SNOW],
    drops: [{ id: Id.WOOL, min: 1, max: 1 }, { id: Item.RAW_MUTTON, min: 1, max: 2 }], breed: Item.WHEAT, parts: SHEEP_PARTS },
  { id: 'chicken', name: 'Chicken', w: 0.4, h: 0.7, hp: 4, speed: 1.4, weight: 10, group: [2, 4], biomes: [B.PLAINS, B.FOREST, B.JUNGLE, B.SAVANNA, B.TAIGA], surfaces: [Id.GRASS],
    drops: [{ id: Item.FEATHER, min: 0, max: 2 }, { id: Item.RAW_CHICKEN, min: 1, max: 1 }], breed: Item.SEEDS, parts: CHICKEN_PARTS },
];
MOB_TYPES.push(
  { id: 'shambler', name: 'Shambler', w: 0.6, h: 1.9, hp: 20, speed: 1.0, weight: 10, group: [1, 3], biomes: [], surfaces: [], breed: 0,
    hostile: { detect: 16, dmg: 3, reach: 1.25, cooldown: 1.0, speed: 2.5, sun: true },
    drops: [{ id: Item.TATTERED_CLOTH, min: 0, max: 2 }, { id: Item.IRON_INGOT, min: 1, max: 1, chance: 0.05 }], parts: humanoid([112, 138, 104], [96, 74, 56], [200, 58, 44], 1) },
  { id: 'skitter', name: 'Skitter', w: 0.9, h: 0.6, hp: 14, speed: 1.0, weight: 8, group: [1, 2], biomes: [], surfaces: [], breed: 0,
    hostile: { detect: 18, dmg: 2, reach: 1.1, cooldown: 0.8, speed: 3.6, sun: false, leap: true },
    drops: [{ id: Item.SILK_THREAD, min: 0, max: 2 }], parts: skitterParts() },
  { id: 'brute', name: 'Brute', w: 0.8, h: 2.55, hp: 30, speed: 1.0, weight: 3, group: [1, 1], biomes: [], surfaces: [], breed: 0,
    hostile: { detect: 14, dmg: 5, reach: 1.6, cooldown: 1.3, speed: 2.0, sun: true },
    drops: [{ id: Item.TATTERED_CLOTH, min: 1, max: 3 }, { id: Item.IRON_INGOT, min: 1, max: 2, chance: 0.3 }], parts: humanoid([150, 120, 98], [70, 60, 66], [236, 190, 60], 1.35) },
);
export const PASSIVE_TYPES = MOB_TYPES.filter((t) => !t.hostile);
export const HOSTILE_TYPES = MOB_TYPES.filter((t) => !!t.hostile);
export const mobType = (id: string): MobType | undefined => MOB_TYPES.find((t) => t.id === id);
