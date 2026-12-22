import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshBasicMaterial,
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

export function createKitchenTextures() {
  const walnut = woodTexture([91, 51, 29], [1.5, 1.5], 3);
  const darkWood = woodTexture([56, 32, 20], [2, 1], 7);
  const tealWood = woodTexture([31, 78, 70], [1, 1], 11);

  const brick = textureFrom(256, [6, 3.2], (x, y) => {
    const row = Math.floor(y / 32);
    const offset = row % 2 ? 32 : 0;
    const brickX = (x + offset) % 64;
    const brickY = y % 32;
    const mortar = brickX < 2 || brickY < 2;
    const index = Math.floor((x + offset) / 64) + row * 9;
    const tone = ((index * 29) % 21) - 10;
    const grain = ((x * 13 + y * 19) % 17) - 8;
    const color = mortar ? vary([134, 112, 84], grain * 0.22) : vary([157, 116, 79], tone + grain * 0.32);
    return [...color, 255];
  });

  const floor = textureFrom(256, [8, 9], (x, y) => {
    const tileX = Math.floor(x / 64);
    const tileY = Math.floor(y / 64);
    const index = tileX + tileY * 5;
    const grout = x % 64 < 1 || y % 64 < 1;
    const edge = Math.min(x % 64, y % 64, 63 - (x % 64), 63 - (y % 64));
    const wear = edge < 4 ? -6 : 0;
    const grain = ((x * 23 + y * 7 + index * 31) % 21) - 10;
    const color: Rgb = grout ? [130, 99, 73] : vary([151, 91, 60], ((index * 19) % 15) - 7 + grain * 0.28 + wear);
    return [...color, 255];
  });

  const stone = textureFrom(256, [2.4, 1.4], (x, y) => {
    const broad = Math.sin(x * 0.034 + y * 0.048 + Math.sin(y * 0.021) * 3);
    const vein = Math.pow(Math.max(0, 1 - Math.abs(broad) * 5), 3) * -25;
    const grain = ((x * 7 + y * 11) % 13) - 6;
    return [...vary([198, 185, 158], vein + grain * 0.7), 255];
  });

  const plaster = textureFrom(128, [3, 2], (x, y) => {
    const cloud = Math.sin(x * 0.09) * Math.cos(y * 0.07) * 4;
    const grain = ((x * 11 + y * 17) % 15) - 7;
    return [...vary([207, 190, 160], cloud + grain * 0.32), 255];
  });

  const backsplash = textureFrom(256, [3.4, 1], (x, y) => {
    const grout = x % 32 < 2 || y % 32 < 2;
    const tile = Math.floor(x / 32) + Math.floor(y / 32) * 7;
    const crackle = Math.abs(Math.sin(x * 0.41 + y * 0.27 + tile)) > 0.994 ? -15 : 0;
    const grain = ((x * 5 + y * 13) % 9) - 4;
    const color: Rgb = grout ? [153, 139, 113] : vary([218, 204, 175], ((tile * 11) % 8) - 4 + grain * 0.3 + crackle);
    return [...color, 255];
  });

  const sky = textureFrom(128, [1, 1], (x, y, size) => {
    const t = y / size;
    const glow = Math.exp(-((x - size * 0.68) ** 2 + (y - size * 0.28) ** 2) / 950) * 25;
    const horizon = size * 0.61 + Math.sin(x * 0.075) * 5 + Math.sin(x * 0.023) * 8;
    const oliveHill = size * 0.73 + Math.sin(x * 0.04 + 1.8) * 7;
    let color: Rgb = [151 + t * 52 + glow, 190 + t * 30 + glow, 199 + t * 19 + glow];
    if (y > horizon) color = [134, 153, 128];
    if (y > oliveHill) color = [103, 127, 91];
    if (y > size * 0.9) color = [157, 151, 105];
    return [...color, 255];
  });

  const shadow = textureFrom(128, [1, 1], (x, y, size) => {
    const distance = Math.hypot((x - size / 2) / (size / 2), (y - size / 2) / (size / 2));
    const alpha = Math.round(Math.max(0, 1 - distance) ** 2 * 105);
    return [25, 13, 7, alpha];
  });
  shadow.wrapS = shadow.wrapT = RepeatWrapping;

  // Guanciale: white fat with one marbled pink streak on the cut face...
  const guanciale = textureFrom(128, [1, 1], (x, y, size, random) => {
    const v = y / size;
    const middle = 0.48 + Math.sin(x * 0.049) * 0.06;
    const half = 0.2 + Math.sin(x * 0.147 + 1) * 0.03 + Math.sin(x * 0.39) * 0.02;
    // Waves of unrelated lengths, so the fat veins never line up into a pattern.
    const vein =
      Math.sin(x * 0.21 + y * 0.13 + Math.sin(y * 0.17) * 2.3) +
      Math.sin(y * 0.37 - x * 0.09 + Math.sin(x * 0.11) * 1.9) +
      Math.sin(x * 0.053 + y * 0.29) * 0.7;
    // 0 = fat, 1 = lean, with soft edges between them.
    const edge = Math.max(0, Math.min(1, (half - Math.abs(v - middle)) * 16));
    const lean = edge * Math.max(0.15, Math.min(1, 1.25 - vein * 0.6));
    const mix = (fat: number, meat: number) => fat + (meat - fat) * lean;
    return [...vary([mix(246, 208), mix(229, 118), mix(215, 116)], (random() - 0.5) * 10), 255];
  });
  // ...and a crust of cracked black pepper outside.
  const pepperCrust = textureFrom(64, [2, 1], (_x, _y, _size, random) => {
    const speck = random();
    return [...vary(speck > 0.85 ? [168, 132, 92] : speck > 0.4 ? [74, 52, 36] : [38, 27, 20], (random() - 0.5) * 16), 255];
  });

  return { walnut, darkWood, tealWood, brick, floor, stone, plaster, backsplash, sky, shadow, guanciale, pepperCrust };
}

export type KitchenTextures = ReturnType<typeof createKitchenTextures>;

export function createKitchenMaterials(textures: KitchenTextures) {
  const standard = (map: Texture, roughness: number, bumpScale: number) =>
    new MeshStandardMaterial({ map, bumpMap: map, bumpScale, roughness, metalness: 0.02 });
  return {
    walnut: standard(textures.walnut, 0.57, 0.016),
    darkWood: standard(textures.darkWood, 0.66, 0.02),
    tealWood: standard(textures.tealWood, 0.58, 0.015),
    brick: standard(textures.brick, 0.92, 0.055),
    floor: standard(textures.floor, 0.84, 0.028),
    stone: standard(textures.stone, 0.3, 0.012),
    plaster: standard(textures.plaster, 0.96, 0.035),
    backsplash: standard(textures.backsplash, 0.38, 0.025),
    iron: new MeshStandardMaterial({ color: '#282723', roughness: 0.38, metalness: 0.78 }),
    brass: new MeshStandardMaterial({ color: '#a47b3f', roughness: 0.3, metalness: 0.82 }),
    copper: new MeshStandardMaterial({ color: '#a65f32', roughness: 0.3, metalness: 0.72 }),
    ceramic: new MeshStandardMaterial({ color: '#d9d0b9', roughness: 0.28, metalness: 0.01 }),
    terracotta: new MeshStandardMaterial({ color: '#9c4f31', roughness: 0.88 }),
    glass: new MeshStandardMaterial({ color: '#b8d3c8', roughness: 0.12, metalness: 0.08, transparent: true, opacity: 0.48 }),
    bottle: new MeshStandardMaterial({ color: '#243b25', roughness: 0.22, metalness: 0.06 }),
    leaves: new MeshStandardMaterial({ color: '#315d36', roughness: 0.78 }),
    leavesLight: new MeshStandardMaterial({ color: '#567849', roughness: 0.76 }),
    linen: new MeshStandardMaterial({ color: '#c5b18b', roughness: 0.96 }),
    foodRed: new MeshStandardMaterial({ color: '#a92f20', roughness: 0.42 }),
    foodYellow: new MeshStandardMaterial({ color: '#d5ad35', roughness: 0.5 }),
    dough: new MeshStandardMaterial({ color: '#d7b779', roughness: 0.9 }),
    guanciale: new MeshStandardMaterial({ map: textures.guanciale, roughness: 0.45 }),
    pepperCrust: standard(textures.pepperCrust, 0.95, 0.05),
    sky: new MeshBasicMaterial({ map: textures.sky, color: '#fff5df' }),
    shadow: new MeshBasicMaterial({ map: textures.shadow, transparent: true, depthWrite: false, opacity: 0.75 }),
    bulb: new MeshBasicMaterial({ color: '#ffd18a' }),
  };
}

export type KitchenMaterials = ReturnType<typeof createKitchenMaterials>;

export function disposeKitchenResources(textures: KitchenTextures, materials: KitchenMaterials) {
  Object.values(textures).forEach((texture) => texture.dispose());
  Object.values(materials).forEach((material) => material.dispose());
}
