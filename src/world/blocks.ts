// Data-driven block registry. Add a block = add one entry (and a texture painter in render/atlas.ts).
export interface BlockTextures { top: string; bottom: string; side: string }
export interface BlockDef {
  id: number;
  name: string;
  opaque: boolean; // hides neighbouring faces
  solid: boolean;  // collides (used from Session 2)
  tex: BlockTextures;
}
const all = (t: string): BlockTextures => ({ top: t, bottom: t, side: t });

export const BLOCKS: BlockDef[] = [
  { id: 0, name: 'air', opaque: false, solid: false, tex: all('') },
  { id: 1, name: 'stone', opaque: true, solid: true, tex: all('stone') },
  { id: 2, name: 'dirt', opaque: true, solid: true, tex: all('dirt') },
  { id: 3, name: 'grass', opaque: true, solid: true, tex: { top: 'grass_top', bottom: 'dirt', side: 'grass_side' } },
  { id: 4, name: 'sand', opaque: true, solid: true, tex: all('sand') },
  { id: 5, name: 'log', opaque: true, solid: true, tex: { top: 'log_top', bottom: 'log_top', side: 'log_side' } },
  { id: 6, name: 'leaves', opaque: false, solid: true, tex: all('leaves') },
  { id: 7, name: 'planks', opaque: true, solid: true, tex: all('planks') },
  { id: 8, name: 'cobblestone', opaque: true, solid: true, tex: all('cobblestone') },
  { id: 9, name: 'bedrock', opaque: true, solid: true, tex: all('bedrock') },
];

export const Id = { AIR: 0, STONE: 1, DIRT: 2, GRASS: 3, SAND: 4, LOG: 5, LEAVES: 6, PLANKS: 7, COBBLESTONE: 8, BEDROCK: 9 } as const;

export function textureNames(): string[] {
  const set = new Set<string>();
  for (const b of BLOCKS) for (const t of [b.tex.top, b.tex.bottom, b.tex.side]) if (t) set.add(t);
  return [...set];
}
