import manifest from './manifest.json';

/**
 * The central asset registry. Sizes and triangle counts are measured by scripts/blender/build_library.py
 * and read from manifest.json, so they cannot drift from the files.
 */
export type AssetCategory = 'ingredient' | 'dish' | 'cookware' | 'tool' | 'environment';

export type StationAsset = {
  id: string;
  name: string;
  category: AssetCategory;
  /** Web build: meshopt geometry and WebP textures. */
  glb: string;
  /** For Apple Quick Look. */
  usdz: string;
  thumbnail: string;
  scale: number;
  /** Degrees. */
  rotation: [number, number, number];
  /** Metres: width, height, depth. */
  size: [number, number, number];
  triangles: number;
  /** Clips inside the file. Station movement comes from the recipe's station file, not from the models. */
  animations: string[];
  material: string;
  /** 1 loads first. */
  priority: 1 | 2 | 3;
  license: string;
};

const LICENSE = 'Made for Italian Kitchen 3D with scripts/blender. No third-party models or textures.';

const BAKED = 'PBR, baked colour, roughness, metalness and relief';
const PALETTE = 'PBR, palette texture, one draw call';
const CLEAR = 'Alpha-blended, no refraction';

// id: name, category, priority, material
const ENTRIES: Record<string, [string, AssetCategory, 1 | 2 | 3, string]> = {
  'spaghetti-dry': ['Dry spaghetti', 'ingredient', 1, PALETTE],
  'spaghetti-cooked': ['Cooked spaghetti', 'ingredient', 3, PALETTE],
  egg: ['Egg', 'ingredient', 1, BAKED],
  'egg-cracked': ['Cracked egg shells', 'ingredient', 3, BAKED],
  'egg-yolks': ['Egg yolks', 'ingredient', 3, BAKED],
  'guanciale-block': ['Guanciale', 'ingredient', 1, BAKED],
  'guanciale-diced': ['Diced guanciale', 'ingredient', 2, BAKED],
  'guanciale-crispy': ['Crispy guanciale', 'ingredient', 3, BAKED],
  'pecorino-wedge': ['Pecorino Romano', 'ingredient', 1, BAKED],
  'pecorino-grated': ['Grated Pecorino Romano', 'ingredient', 3, PALETTE],
  peppercorns: ['Black peppercorns', 'ingredient', 1, PALETTE],
  'pepper-ground': ['Ground black pepper', 'ingredient', 3, PALETTE],
  salt: ['Sea salt', 'ingredient', 2, PALETTE],
  'pasta-water': ['Pasta water', 'ingredient', 2, CLEAR],
  'egg-cheese-mix': ['Egg and cheese mixture', 'ingredient', 3, BAKED],
  'carbonara-finished': ['Spaghetti alla Carbonara', 'dish', 3, `${PALETTE}, plus baked guanciale`],
  'pasta-pot': ['Pasta pot', 'cookware', 1, BAKED],
  'pot-lid': ['Pot lid', 'cookware', 2, BAKED],
  'frying-pan': ['Frying pan', 'cookware', 1, BAKED],
  'mixing-bowl': ['Mixing bowl', 'cookware', 1, BAKED],
  colander: ['Colander', 'cookware', 2, BAKED],
  'serving-plate': ['Serving plate', 'cookware', 1, BAKED],
  'induction-cooker': ['Portable induction cooker', 'cookware', 1, BAKED],
  'chopping-board': ['Olive wood chopping board', 'tool', 1, BAKED],
  'chef-knife': ['Chef knife', 'tool', 1, BAKED],
  whisk: ['Whisk', 'tool', 2, BAKED],
  'pasta-tongs': ['Pasta tongs', 'tool', 2, BAKED],
  'wooden-spoon': ['Wooden spoon', 'tool', 2, BAKED],
  'cheese-grater': ['Cheese grater', 'tool', 1, BAKED],
  'pepper-grinder': ['Pepper grinder', 'tool', 1, BAKED],
  'salt-cellar': ['Salt cellar', 'tool', 1, BAKED],
  'measuring-cup': ['Glass measuring cup', 'tool', 2, CLEAR],
  fork: ['Fork', 'tool', 2, BAKED],
  'kitchen-towel': ['Linen kitchen towel', 'tool', 2, BAKED],
  'counter-top': ['Travertine counter', 'environment', 1, BAKED],
};

const measured = manifest as unknown as Record<string, { path: string; size: [number, number, number]; triangles: number }>;

export const ASSETS: Record<string, StationAsset> = Object.fromEntries(
  Object.entries(ENTRIES).map(([id, [name, category, priority, material]]) => [
    id,
    {
      id,
      name,
      category,
      glb: `/webar-assets/${measured[id].path}`,
      usdz: `/webar-assets/usdz/${id}.usdz`,
      thumbnail: `/webar-assets/thumbs/${id}.webp`,
      scale: 1,
      rotation: [0, 0, 0],
      size: measured[id].size,
      triangles: measured[id].triangles,
      animations: [],
      material,
      priority,
      license: LICENSE,
    },
  ]),
);

/** The states an ingredient passes through, whole to served. Recipes swap between them. */
export const ASSET_STATES: Record<string, string[]> = {
  guanciale: ['guanciale-block', 'guanciale-diced', 'guanciale-crispy', 'carbonara-finished'],
  spaghetti: ['spaghetti-dry', 'spaghetti-cooked', 'carbonara-finished'],
  eggs: ['egg', 'egg-cracked', 'egg-yolks', 'egg-cheese-mix', 'carbonara-finished'],
  pecorino: ['pecorino-wedge', 'pecorino-grated', 'egg-cheese-mix'],
  pepper: ['peppercorns', 'pepper-ground'],
};

/** Generic rigged stand-in, used only when chosen in Settings. Not a likeness of Luca. */
export const STAND_IN_CHEF = '/webar-assets/models/chef/temporary-chef.glb';
