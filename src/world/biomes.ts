// Biome table + grass/leaf tint palette. Tinted textures are baked per tint into the atlas.
export const Biome = { PLAINS: 0, FOREST: 1, DESERT: 2, TAIGA: 3, SNOWY: 4, SAVANNA: 5, JUNGLE: 6, SWAMP: 7, MOUNTAINS: 8, OCEAN: 9, MESA: 10, BEACH: 11 } as const;

export const TINTS: [number, number, number][] = [
  [121, 192, 90],  // 0 plains
  [95, 160, 70],   // 1 forest
  [191, 183, 85],  // 2 dry (desert/savanna/mesa)
  [60, 190, 40],   // 3 jungle
  [106, 112, 57],  // 4 swamp
  [134, 183, 131], // 5 cold (taiga/snow)
  [138, 177, 114], // 6 mountains
];
export const TINT_COUNT = TINTS.length;
export const TINTED = new Set(['grass_top', 'grass_side', 'leaves', 'tall_grass']);
export const texFor = (name: string, tint: number): string => (TINTED.has(name) ? `${name}#${tint}` : name);

export const BIOMES: { name: string; tint: number }[] = [
  { name: 'plains', tint: 0 }, { name: 'forest', tint: 1 }, { name: 'desert', tint: 2 }, { name: 'taiga', tint: 5 },
  { name: 'snowy plains', tint: 5 }, { name: 'savanna', tint: 2 }, { name: 'jungle', tint: 3 }, { name: 'swamp', tint: 4 },
  { name: 'mountains', tint: 6 }, { name: 'ocean', tint: 0 }, { name: 'mesa', tint: 2 }, { name: 'beach', tint: 0 },
];
