import {
  DataTexture,
  DoubleSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
} from 'three';

/** Deterministic PRNG: every render produces the same grain, brick and prop variation. */
export function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

type Rgb = [number, number, number];
type Painter = (x: number, y: number, size: number, random: () => number) => [number, number, number, number];

function textureFrom(size: number, repeat: [number, number], painter: Painter) {
  const data = new Uint8Array(size * size * 4);
  const random = seededRandom(size * 7919 + repeat[0] * 131 + repeat[1] * 17);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const [r, g, b, a = 255] = painter(x, y, size, random);
      const offset = (y * size + x) * 4;
      data[offset] = Math.max(0, Math.min(255, r));
      data[offset + 1] = Math.max(0, Math.min(255, g));
      data[offset + 2] = Math.max(0, Math.min(255, b));
      data[offset + 3] = a;
    }
  }
  const texture = new DataTexture(data, size, size);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.repeat.set(...repeat);
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

const vary = (color: Rgb, amount: number): Rgb => [
  color[0] + amount,
  color[1] + amount * 0.82,
  color[2] + amount * 0.62,
];

function woodTexture(base: Rgb, repeat: [number, number], seed: number) {
  return textureFrom(256, repeat, (x, y, size) => {
    const plank = Math.floor(x / 64);
    const plankTone = ((plank * 37 + seed * 13) % 17) - 8;
    const seam = x % 64 < 2 ? -24 : 0;
    const wave = Math.sin(y * 0.115 + Math.sin(x * 0.042) * 4 + plank) * 7;
    const fine = Math.sin(y * 0.72 + x * 0.03) * 1.8;
    const knotX = (plank * 53 + 29) % size;
    const knotY = (plank * 97 + 71) % size;
    const distance = Math.hypot(x - knotX, (y - knotY) * 0.42);
    const knot = distance < 17 ? Math.sin(distance * 1.7) * (17 - distance) * 0.38 : 0;
    const noise = (((x * 17 + y * 31 + seed * 7) % 11) - 5) * 0.28;
    const color = vary(base, plankTone + seam + wave + fine + knot + noise);
    return [...color, 255];
  });
}

function endGrainTexture() {
  return textureFrom(256, [1, 1], (x, y, _size, random) => {
    const blockX = Math.floor(x / 32);
    const blockY = Math.floor(y / 32);
    const seam = x % 32 < 1 || y % 32 < 1 ? -19 : 0;
    const localX = (x % 32) - 15.5;
    const localY = (y % 32) - 15.5;
    const rings = Math.sin(Math.hypot(localX, localY) * (0.65 + (blockX % 3) * 0.13) + blockY) * 10;
    const tone = ((blockX * 17 + blockY * 29) % 23) - 11;
    return [...vary([190, 145, 94], rings + tone + seam + (random() - 0.5) * 5), 255];
  });
}

export function createKitchenTextures() {
  const walnut = woodTexture([91, 51, 29], [1.5, 1.5], 3);
  const darkWood = woodTexture([56, 32, 20], [2, 1], 7);
  const tealWood = woodTexture([31, 78, 70], [1, 1], 11);
  const board = endGrainTexture();

  // Handmade Tuscan brick, coloured to match the photographed arches. The second map is its height.
  const [brick, brickHeight] = [false, true].map((height) => {
    const map = textureFrom(512, [1, 1], (x, y, size, random) => {
      const row = Math.floor(y / 64);
      const column = Math.floor(((x + (row % 2) * 64) % size) / 128);
      const wobble = Math.sin(x * 0.0982 + row * 2.1) * 1.6 + Math.sin(y * 0.1963 + column * 3.7 + row) * 1.4;
      const edge = Math.min(((x + (row % 2) * 64) % 128) + wobble, 127 - ((x + (row % 2) * 64) % 128) - wobble, (y % 64) + wobble, 63 - (y % 64) - wobble);
      const face = Math.max(0, Math.min(1, (edge - 3) / 4));
      const pits = Math.sin(x * 0.27 + Math.sin(y * 0.19 + row) * 2) * Math.sin(y * 0.33 + column) + (random() - 0.5) * 1.4;
      if (height) {
        const level = 60 + face * 150 + pits * 16;
        return [level, level, level, 255];
      }
      const kiln = ((row * 37 + column * 61) % 29) - 14;
      const mix = (mortar: number, clay: number) => mortar + (clay - mortar) * face;
      return [...vary([mix(158, 136 + kiln * 1.7), mix(132, 78 + kiln * 1.2), mix(106, 58 + kiln * 0.9)], pits * 11), 255];
    });
    if (height) map.colorSpace = NoColorSpace;
    return map;
  });

  const floor = textureFrom(256, [5, 6], (x, y) => {
    const tileX = Math.floor(x / 128);
    const tileY = Math.floor(y / 64);
    const index = tileX + tileY * 3;
    const grout = x % 128 < 1 || y % 64 < 1;
    const cloud = Math.sin(x * 0.037 + y * 0.025) * 3 + Math.cos(y * 0.061) * 2;
    const grain = Math.sin(x * 47.52 + y * 67.21) * 5;
    const color: Rgb = grout ? [112, 83, 62] : vary([164, 100, 68], cloud * 2 + grain * 0.65 + (index * 17 % 25) - 12);
    return [...color, 255];
  });

  const stone = textureFrom(512, [1, 1], (x, y) => {
    const broad = Math.sin(x * 0.025 + y * 0.036 + Math.sin(y * 0.018) * 3 + 0.25 * Math.sin(x * 0.06 + y * 0.11) + 0.09 * Math.cos(x * 0.21 - y * 0.33));
    const vein = Math.pow(Math.max(0, 1 - Math.abs(broad) * 7), 2) * -48 - 13 * Math.exp(-Math.abs(broad) * 4);
    const grain = ((x * 7 + y * 11) % 13) - 6;
    return [...vary([225, 211, 193], vein + grain * 0.35), 255];
  });

  const plaster = textureFrom(256, [3, 2], (x, y, size, random) => {
    const cloud = Math.sin(x * 0.09) * Math.cos(y * 0.07) * 1.5;
    const grain = (random() - 0.5) * 15;
    return [...vary([207, 165, 119], cloud * 3 + grain * 0.55), 255];
  });

  const backsplash = textureFrom(256, [3.4, 1], (x, y) => {
    const grout = x % 32 < 2 || y % 32 < 2;
    const tile = Math.floor(x / 32) + Math.floor(y / 32) * 7;
    const crackle = Math.abs(Math.sin(x * 0.41 + y * 0.27 + tile)) > 0.994 ? -15 : 0;
    const grain = ((x * 5 + y * 13) % 9) - 4;
    const color: Rgb = grout ? [153, 139, 113] : vary([218, 204, 175], ((tile * 11) % 8) - 4 + grain * 0.3 + crackle);
    return [...color, 255];
  });

  const shadow = textureFrom(128, [1, 1], (x, y, size) => {
    const distance = Math.hypot((x - size / 2) / (size / 2), (y - size / 2) / (size / 2));
    const alpha = Math.round(Math.max(0, 1 - distance) ** 2 * 105);
    return [25, 13, 7, alpha];
  });
  shadow.wrapS = shadow.wrapT = RepeatWrapping;

  // Guanciale: creamy fat with uneven ribbons and fine veins of cured lean meat.
  const guanciale = textureFrom(128, [1, 1], (x, y, size, random) => {
    const v = y / size;
    const primary = 0.43 + Math.sin(x * 0.045) * 0.1 + Math.sin(x * 0.13 + 0.7) * 0.035;
    const secondary = 0.76 + Math.sin(x * 0.063 + 1.4) * 0.055;
    const broad = Math.max(0, Math.min(1, (0.2 + Math.sin(x * 0.17) * 0.025 - Math.abs(v - primary)) * 12));
    const small = Math.max(0, Math.min(1, (0.075 - Math.abs(v - secondary)) * 18));
    const vein =
      Math.sin(x * 0.21 + y * 0.13 + Math.sin(y * 0.17) * 2.3) +
      Math.sin(y * 0.37 - x * 0.09 + Math.sin(x * 0.11) * 1.9) +
      Math.sin(x * 0.053 + y * 0.29) * 0.7;
    const marbling = Math.max(0, Math.min(0.38, (vein - 1.25) * 0.22));
    const lean = Math.max(broad * Math.max(0.3, Math.min(1, 1.2 - vein * 0.45)), small * 0.88, marbling);
    const mix = (fat: number, meat: number) => fat + (meat - fat) * lean;
    return [...vary([mix(240, 168), mix(218, 76), mix(196, 66)], (random() - 0.5) * 9), 255];
  });
  // ...and a crust of cracked black pepper outside.
  const pepperCrust = textureFrom(64, [2, 1], (_x, _y, _size, random) => {
    const speck = random();
    return [...vary(speck > 0.8 ? [168, 122, 82] : speck > 0.35 ? [112, 72, 48] : [58, 38, 27], (random() - 0.5) * 16), 255];
  });

  const eggShell = textureFrom(128, [2, 1], (x, y, _size, random) => {
    const pore = random() > 0.965 ? -19 : 0;
    const cloudy = Math.sin(x * 0.16 + Math.sin(y * 0.08)) * 1.8 + Math.cos(y * 0.21) * 1.2;
    return [...vary([250, 244, 228], cloudy + pore + (random() - 0.5) * 4), 255];
  });

  const pecorino = textureFrom(128, [1.4, 1.4], (x, y, _size, random) => {
    const cell = Math.sin(x * 0.39 + Math.sin(y * 0.17)) * Math.cos(y * 0.31) * 3;
    const eye = random() > 0.986 ? -32 : 0;
    return [...vary([239, 218, 161], cell + eye + (random() - 0.5) * 7), 255];
  });

  const cheeseRind = textureFrom(128, [2, 1], (x, y, _size, random) => {
    const ridges = Math.sin(x * 0.43 + Math.sin(y * 0.08) * 2) * 10;
    return [...vary([157, 116, 61], ridges + (random() - 0.5) * 18), 255];
  });

  const mortar = textureFrom(128, [1.5, 1], (x, y, _size, random) => {
    const cloudy = Math.sin(x * 0.075 + y * 0.11) * 9 + Math.cos(y * 0.19 - x * 0.06) * 5;
    const mica = random() > 0.97 ? 24 : 0;
    return [...vary([93, 94, 91], cloudy + mica + (random() - 0.5) * 12), 255];
  });

  return {
    walnut, darkWood, tealWood, board, brick, brickHeight, floor, stone, plaster, backsplash, shadow,
    guanciale, pepperCrust, eggShell, pecorino, cheeseRind, mortar,
  };
}

export type KitchenTextures = ReturnType<typeof createKitchenTextures>;

export function createKitchenMaterials(textures: KitchenTextures, environment?: Texture) {
  const standard = (map: Texture, roughness: number, bumpScale: number) =>
    new MeshStandardMaterial({ map, bumpMap: map, bumpScale, roughness, metalness: 0.02 });
  const materials = {
    walnut: standard(textures.walnut, 0.57, 0.016),
    darkWood: standard(textures.darkWood, 0.66, 0.02),
    tealWood: standard(textures.tealWood, 0.58, 0.015),
    board: standard(textures.board, 0.58, 0.009),
    cabinet: new MeshStandardMaterial({ color: '#858462', roughness: 0.34, metalness: 0.015 }),
    cabinetShadow: new MeshStandardMaterial({ color: '#58583e', roughness: 0.58 }),
    toeKick: new MeshStandardMaterial({ color: '#39362a', roughness: 0.5, metalness: 0.35 }),
    steel: new MeshStandardMaterial({ color: '#c9c4bb', roughness: 0.22, metalness: 1 }),
    blackGlass: new MeshPhysicalMaterial({ color: '#111718', roughness: 0.12, metalness: 0.38, clearcoat: 0.7, clearcoatRoughness: 0.13 }),
    clearGlass: new MeshPhysicalMaterial({ color: '#e7f0eb', roughness: 0.08, metalness: 0.02, transparent: true, opacity: 0.3, side: DoubleSide, depthWrite: false }),
    oil: new MeshPhysicalMaterial({ color: '#b59a36', roughness: 0.16, metalness: 0.05, transparent: true, opacity: 0.82, clearcoat: 0.6 }),
    water: new MeshPhysicalMaterial({ color: '#8fa9aa', roughness: 0.13, metalness: 0.18, transparent: true, opacity: 0.72, clearcoat: 0.8 }),
    brick: new MeshStandardMaterial({ map: textures.brick, bumpMap: textures.brickHeight, bumpScale: 1.6, roughness: 0.93 }),
    floor: standard(textures.floor, 0.84, 0.028),
    stone: new MeshStandardMaterial({ color: '#ddcfbd', map: textures.stone, roughness: 0.3 }),
    plaster: standard(textures.plaster, 0.96, 0.035),
    backsplash: standard(textures.backsplash, 0.38, 0.025),
    iron: new MeshStandardMaterial({ color: '#282723', roughness: 0.38, metalness: 0.78 }),
    brass: new MeshStandardMaterial({ color: '#da9b49', roughness: 0.3, metalness: 0.82 }),
    copper: new MeshStandardMaterial({ color: '#a65f32', roughness: 0.3, metalness: 0.72 }),
    ceramic: new MeshPhysicalMaterial({ color: '#efece2', roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.12 }),
    terracotta: new MeshStandardMaterial({ color: '#9c4f31', roughness: 0.88 }),
    glass: new MeshStandardMaterial({ color: '#b8d3c8', roughness: 0.12, metalness: 0.08, transparent: true, opacity: 0.48 }),
    bottle: new MeshPhysicalMaterial({ color: '#243b25', roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 }),
    oliveOil: new MeshPhysicalMaterial({ color: '#a8901c', roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.04 }),
    basil: new MeshStandardMaterial({ vertexColors: true, roughness: 0.46, side: DoubleSide }),
    leaves: new MeshStandardMaterial({ color: '#315d36', roughness: 0.78 }),
    leavesLight: new MeshStandardMaterial({ color: '#567849', roughness: 0.76 }),
    linen: new MeshStandardMaterial({ color: '#d9ddd4', roughness: 0.96 }),
    foodRed: new MeshStandardMaterial({ color: '#a92f20', roughness: 0.42 }),
    foodYellow: new MeshStandardMaterial({ color: '#d5ad35', roughness: 0.5 }),
    dough: new MeshStandardMaterial({ color: '#d7b779', roughness: 0.9 }),
    guanciale: new MeshPhysicalMaterial({
      map: textures.guanciale,
      bumpMap: textures.guanciale,
      bumpScale: 0.007,
      roughness: 0.4,
      clearcoat: 0.1,
      clearcoatRoughness: 0.65,
    }),
    pepperCrust: standard(textures.pepperCrust, 0.95, 0.05),
    eggShell: new MeshStandardMaterial({
      map: textures.eggShell,
      bumpMap: textures.eggShell,
      bumpScale: 0.003,
      roughness: 0.58,
      vertexColors: true,
    }),
    pecorino: standard(textures.pecorino, 0.8, 0.009),
    cheeseRind: standard(textures.cheeseRind, 0.92, 0.018),
    mortar: standard(textures.mortar, 0.88, 0.016),
    shadow: new MeshBasicMaterial({ map: textures.shadow, transparent: true, depthWrite: false, opacity: 0.85 }),
    bulb: new MeshBasicMaterial({ color: '#fff3d5' }),
  };
  Object.values(materials).forEach((material) => {
    if (material instanceof MeshStandardMaterial) {
      material.envMap = environment ?? null;
      material.envMapIntensity = material.metalness > 0.5 ? 0.85 : material instanceof MeshPhysicalMaterial ? 0.5 : 0.25;
    }
  });
  return materials;
}

export type KitchenMaterials = ReturnType<typeof createKitchenMaterials>;

export function disposeKitchenResources(textures: KitchenTextures, materials: KitchenMaterials) {
  Object.values(textures).forEach((texture) => texture.dispose());
  Object.values(materials).forEach((material) => material.dispose());
}
