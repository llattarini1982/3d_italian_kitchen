import {
  BoxGeometry,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  PlaneGeometry,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { seededRandom } from './kitchenMaterials';

export function mergeAll(geometries: BufferGeometry[]) {
  const geometry = mergeGeometries(geometries, false);
  geometries.forEach((item) => item.dispose());
  if (!geometry) throw new Error('Unable to build kitchen geometry');
  geometry.computeVertexNormals();
  return geometry;
}

function box(size: [number, number, number], position: [number, number, number], rotationZ = 0) {
  const geometry = new BoxGeometry(...size);
  if (rotationZ) geometry.rotateZ(rotationZ);
  geometry.translate(...position);
  return geometry;
}

/** A single draw-call cabinet door with frame, inset and raised centre panel. */
export function createRaisedPanelGeometry(width: number, height: number, depth = 0.055) {
  const rail = Math.min(width, height) * 0.14;
  const stile = width * 0.14;
  const front = depth * 0.65;
  const geometries = [
    box([width, height, depth], [0, 0, 0]),
    box([stile, height * 0.94, depth * 0.7], [-width / 2 + stile / 2, 0, front]),
    box([stile, height * 0.94, depth * 0.7], [width / 2 - stile / 2, 0, front]),
    box([width - stile * 2, rail, depth * 0.7], [0, height / 2 - rail / 2, front]),
    box([width - stile * 2, rail, depth * 0.7], [0, -height / 2 + rail / 2, front]),
    box(
      [width - stile * 2.55, height - rail * 2.65, depth * 0.62],
      [0, 0, front + depth * 0.36],
    ),
  ];
  return mergeAll(geometries);
}

export function createHandleGeometry(width = 0.13) {
  const bar = new CylinderGeometry(0.009, 0.009, width, 8);
  bar.rotateZ(Math.PI / 2);
  const left = new CylinderGeometry(0.007, 0.007, 0.028, 8);
  left.rotateX(Math.PI / 2);
  left.translate(-width * 0.36, 0, -0.012);
  const right = left.clone();
  right.translate(width * 0.72, 0, 0);
  return mergeAll([bar, left, right]);
}

export function createCageGeometry(radius: number, height: number, bars = 10) {
  const pieces: BufferGeometry[] = [];
  for (const y of [-height * 0.42, -height * 0.12, height * 0.3]) {
    const ringRadius = y < -height * 0.3 ? radius * 0.62 : y > 0 ? radius * 0.65 : radius;
    const ring = new TorusGeometry(ringRadius, 0.009, 5, 32);
    ring.rotateX(Math.PI / 2);
    ring.translate(0, y, 0);
    pieces.push(ring);
  }
  for (let index = 0; index < bars; index += 1) {
    const angle = (index / bars) * Math.PI * 2;
    const point = (r: number, y: number) => new Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r);
    const curve = new CatmullRomCurve3([
      point(radius * 0.28, height * 0.5),
      point(radius * 0.68, height * 0.28),
      point(radius, -height * 0.08),
      point(radius * 0.62, -height * 0.46),
    ]);
    pieces.push(new TubeGeometry(curve, 12, 0.007, 5, false));
  }
  return mergeAll(pieces);
}

export function createArchGeometry(width: number, straightHeight: number) {
  const radius = width / 2;
  const shape = new Shape();
  shape.moveTo(-radius, 0);
  shape.lineTo(radius, 0);
  shape.lineTo(radius, straightHeight);
  shape.absarc(0, straightHeight, radius, 0, Math.PI, false);
  shape.lineTo(-radius, 0);
  return new ShapeGeometry(shape, 24);
}

export function createArchFrameGeometry(width: number, straightHeight: number, depth: number) {
  const radius = width / 2;
  const block = Math.max(0.12, width * 0.13);
  const pieces: BufferGeometry[] = [];
  const archBlocks = 13;
  for (let index = 0; index < archBlocks; index += 1) {
    const angle = (index / (archBlocks - 1)) * Math.PI;
    const x = Math.cos(angle) * (radius + block * 0.4);
    const y = straightHeight + Math.sin(angle) * (radius + block * 0.4);
    pieces.push(box([block * 0.88, block * 1.3, depth], [x, y, 0], angle - Math.PI / 2));
  }
  const rows = Math.ceil(straightHeight / block);
  for (let row = 0; row < rows; row += 1) {
    const y = (row + 0.5) * (straightHeight / rows);
    for (const side of [-1, 1]) {
      pieces.push(box([block, straightHeight / rows - 0.012, depth], [side * (radius + block * 0.4), y, 0]));
    }
  }
  return mergeAll(pieces);
}

export function createHoodGeometry() {
  const hood = new CylinderGeometry(0.5, 0.92, 0.9, 4, 1, false);
  hood.rotateY(Math.PI / 4);
  hood.scale(1, 1, 0.68);
  return hood;
}

export function createStarGeometry(radius = 0.055) {
  const shape = new Shape();
  for (let index = 0; index < 10; index += 1) {
    const angle = Math.PI / 2 + (index / 10) * Math.PI * 2;
    const r = index % 2 === 0 ? radius : radius * 0.42;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (index === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return new ShapeGeometry(shape);
}

export function createBottleGeometry(height = 0.32, radius = 0.047) {
  const profile = [
    [0, 0],
    [radius * 0.85, 0],
    [radius, height * 0.05],
    [radius, height * 0.6],
    [radius * 0.72, height * 0.69],
    [radius * 0.35, height * 0.75],
    [radius * 0.34, height * 0.96],
    [radius * 0.4, height * 0.97],
    [radius * 0.4, height],
    [0, height],
  ].map(([x, y]) => new Vector2(x, y));
  return new LatheGeometry(profile, 16);
}

export function createPlantGeometry(seed = 19) {
  const random = seededRandom(seed);
  const pieces: BufferGeometry[] = [];
  for (let index = 0; index < 52; index += 1) {
    const angle = random() * Math.PI * 2;
    const radius = 0.04 + random() * 0.2;
    const height = 0.04 + random() * 0.22;
    const leaf = new SphereGeometry(0.055 + random() * 0.035, 7, 5);
    leaf.scale(1, 0.38, 0.72);
    leaf.rotateZ((random() - 0.5) * 1.2);
    leaf.rotateY(angle);
    leaf.translate(Math.cos(angle) * radius, height, Math.sin(angle) * radius);
    pieces.push(leaf);
  }
  return mergeAll(pieces);
}

export function createFruitGeometry(count: number, seed: number, spread: number) {
  const random = seededRandom(seed);
  const pieces: BufferGeometry[] = [];
  for (let index = 0; index < count; index += 1) {
    const angle = random() * Math.PI * 2;
    const radius = random() * spread;
    const fruit = new SphereGeometry(0.045 + random() * 0.012, 10, 8);
    fruit.scale(1, 0.92, 1);
    fruit.translate(Math.cos(angle) * radius, random() * 0.035, Math.sin(angle) * radius);
    pieces.push(fruit);
  }
  return mergeAll(pieces);
}

/** A bushy basil plant: cupped, pointed leaves in fresh greens, each on its own tilt. Base at y = 0. */
export function createBasilGeometry(seed = 23) {
  const random = seededRandom(seed);
  const pieces = Array.from({ length: 72 }, (_, index) => {
    const length = 0.052 + random() * 0.026;
    const leaf = new PlaneGeometry(1, 1, 4, 5);
    const positions = leaf.attributes.position;
    const colors: number[] = [];
    const green = new Color().setHSL(0.27 + random() * 0.035, 0.62 + random() * 0.14, 0.1 + random() * 0.08);
    for (let vertex = 0; vertex < positions.count; vertex += 1) {
      const along = positions.getY(vertex) + 0.5;
      const across = positions.getX(vertex) * 2;
      const width = Math.pow(Math.sin(Math.PI * Math.pow(along, 0.85)), 0.55) * 0.4;
      positions.setXYZ(
        vertex,
        across * width * length,
        (-Math.pow(across, 2) * 0.45 * width + along * along * 0.3) * length,
        along * length,
      );
      const vein = across === 0 ? 1.35 : 1;
      colors.push(green.r * vein, green.g * vein, green.b * vein);
    }
    leaf.setAttribute('color', new Float32BufferAttribute(colors, 3));
    const level = index / 72;
    const angle = index * 2.4 + random() * 0.6;
    const reach = (1 - level * 0.7) * (0.02 + random() * 0.045);
    leaf.rotateX(1.2 - level * 0.75 + (random() - 0.5) * 0.6); // Leaves open outwards, showing their faces.
    leaf.rotateY(angle);
    leaf.translate(Math.sin(angle) * reach, 0.03 + level * 0.12 + random() * 0.015, Math.cos(angle) * reach);
    return leaf;
  });
  return mergeAll(pieces);
}

/** The brick pier beside the window. Texture runs in metres, so bricks keep their size on every face. */
export function createPierGeometry(width: number, height: number, depth: number) {
  const geometry = new BoxGeometry(width, height, depth);
  const { position, normal, uv } = geometry.attributes;
  for (let index = 0; index < position.count; index += 1) {
    const along = Math.abs(normal.getX(index)) > 0.5 ? position.getZ(index) : position.getX(index);
    uv.setXY(index, along / 0.74, position.getY(index) / 0.5);
  }
  return geometry;
}
