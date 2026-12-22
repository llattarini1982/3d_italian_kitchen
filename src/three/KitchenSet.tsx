import { useEffect, useMemo, useRef } from 'react';

import { bundledRecipes } from '@/data/recipes';
import { useFrame } from '@react-three/fiber';
import {
  AdditiveBlending,
  BoxGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  type Group,
  type Material,
  type Texture,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

import { CarbonaraCounter } from './CarbonaraCounter';
import {
  createBottleGeometry,
  createHandleGeometry,
  createPlantGeometry,
  createRaisedPanelGeometry,
  mergeAll,
} from './kitchenGeometry';
import {
  createKitchenMaterials,
  createKitchenTextures,
  disposeKitchenResources,
  seededRandom,
  type KitchenMaterials,
} from './kitchenMaterials';

const ROOM = { width: 8.2, depth: 9, back: -3.05, height: 3.55 };
const CABINET = { height: 0.9, depth: 0.72 };

type Vec3 = [number, number, number];

function Box({
  size,
  position,
  material,
  rotation,
  castShadow = true,
  receiveShadow = true,
}: {
  size: Vec3;
  position: Vec3;
  material: Material;
  rotation?: Vec3;
  castShadow?: boolean;
  receiveShadow?: boolean;
}) {
  return (
    <mesh position={position} rotation={rotation} material={material} castShadow={castShadow} receiveShadow={receiveShadow}>
      <boxGeometry args={size} />
    </mesh>
  );
}

function ContactShadow({ materials, scale, position }: { materials: KitchenMaterials; scale: Vec3; position: Vec3 }) {
  return (
    <mesh position={position} rotation={[-Math.PI / 2, 0, 0]} scale={scale} material={materials.shadow} renderOrder={1}>
      <planeGeometry args={[1, 1]} />
    </mesh>
  );
}

function CabinetRun({
  materials,
  width,
  doors,
  position,
  depth = CABINET.depth,
  countertop = true,
}: {
  materials: KitchenMaterials;
  width: number;
  doors: number;
  position: Vec3;
  depth?: number;
  countertop?: boolean;
}) {
  const doorWidth = width / doors - 0.035;
  const doorGeometry = useMemo(() => createRaisedPanelGeometry(doorWidth, 0.72, 0.038), [doorWidth]);
  const handleGeometry = useMemo(() => createHandleGeometry(Math.min(0.13, doorWidth * 0.28)), [doorWidth]);
  useEffect(() => () => {
    doorGeometry.dispose();
    handleGeometry.dispose();
  }, [doorGeometry, handleGeometry]);

  return (
    <group position={position}>
      <Box size={[width, CABINET.height, depth]} position={[0, CABINET.height / 2, 0]} material={materials.cabinetShadow} />
      <Box size={[width * 0.96, 0.1, depth * 0.84]} position={[0, 0.07, -0.025]} material={materials.toeKick} />
      {Array.from({ length: doors }, (_, index) => {
        const x = -width / 2 + (index + 0.5) * (width / doors);
        return (
          <group key={index} position={[x, 0.49, depth / 2 + 0.022]}>
            <mesh geometry={doorGeometry} material={materials.cabinet} castShadow receiveShadow />
            <mesh geometry={handleGeometry} material={materials.steel} position={[0, 0.245, 0.06]} castShadow />
          </group>
        );
      })}
      {countertop ? (
        <>
          <Box size={[width + 0.14, 0.075, depth + 0.12]} position={[0, 0.94, 0.015]} material={materials.stone} />
          <Box size={[width + 0.08, 0.018, 0.025]} position={[0, 0.91, depth / 2 + 0.075]} material={materials.stone} />
        </>
      ) : null}
    </group>
  );
}

function GardenWindow({ materials }: { materials: KitchenMaterials }) {
  const width = 2.65;
  const height = 2.08;
  const bottom = 1.04;
  const frame = 0.055;
  return (
    <group position={[0.38, bottom, ROOM.back + 0.105]}>
      <Box size={[width + 0.16, height + 0.16, 0.055]} position={[0, height / 2, -0.012]} material={materials.cabinetShadow} />
      <mesh material={materials.sky} position={[0, height / 2, 0.025]}>
        <planeGeometry args={[width, height]} />
      </mesh>
      {[-width / 2, width / 2].map((x) => (
        <Box key={x} size={[frame, height + frame, 0.07]} position={[x, height / 2, 0.06]} material={materials.iron} />
      ))}
      {[0, height].map((y) => (
        <Box key={y} size={[width + frame, frame, 0.07]} position={[0, y, 0.06]} material={materials.iron} />
      ))}
      {[-width / 4, 0, width / 4].map((x) => (
        <Box key={x} size={[0.038, height, 0.055]} position={[x, height / 2, 0.065]} material={materials.iron} />
      ))}
      <Box size={[width, 0.035, 0.05]} position={[0, height * 0.35, 0.065]} material={materials.iron} />
      <Box size={[width + 0.25, 0.065, 0.3]} position={[0, -0.045, 0.1]} material={materials.stone} />
      <rectAreaLight position={[0, height * 0.55, 0.4]} rotation={[0, Math.PI, 0]} width={width} height={height} intensity={4.5} color="#eaf6ff" />
    </group>
  );
}

function Room({ materials }: { materials: KitchenMaterials }) {
  return (
    <group>
      <Box size={[ROOM.width + 4, 0.08, ROOM.depth + 5]} position={[0, -0.055, 1]} material={materials.floor} castShadow={false} />
      <Box size={[ROOM.width, ROOM.height + 0.6, 0.18]} position={[0, (ROOM.height + 0.6) / 2, ROOM.back]} material={materials.plaster} receiveShadow />
      <Box size={[0.18, ROOM.height + 0.5, ROOM.depth]} position={[-ROOM.width / 2, (ROOM.height + 0.5) / 2, 1.35]} material={materials.plaster} receiveShadow />
      <Box size={[0.18, ROOM.height + 0.5, ROOM.depth]} position={[ROOM.width / 2, (ROOM.height + 0.5) / 2, 1.35]} material={materials.plaster} receiveShadow />
      <Box size={[ROOM.width, 0.12, ROOM.depth]} position={[0, ROOM.height + 0.05, 1.35]} material={materials.cabinet} receiveShadow />
      <Box size={[ROOM.width, 0.12, 0.1]} position={[0, 0.08, ROOM.back + 0.15]} material={materials.cabinet} />
      <GardenWindow materials={materials} />
    </group>
  );
}

function ContemporaryPendant({ materials, position }: { materials: KitchenMaterials; position: Vec3 }) {
  const shade = useMemo(() => new LatheGeometry([
    new Vector2(0.17, -0.2), new Vector2(0.235, -0.15),
    new Vector2(0.245, 0.12), new Vector2(0.19, 0.19),
  ], 40), []);
  const ribs = useMemo(() => mergeAll(Array.from({ length: 24 }, (_, index) => {
    const angle = (index / 24) * Math.PI * 2;
    const rib = new CylinderGeometry(0.0035, 0.0035, 0.32, 5);
    rib.translate(Math.cos(angle) * 0.238, -0.015, Math.sin(angle) * 0.238);
    return rib;
  })), []);
  useEffect(() => () => {
    shade.dispose();
    ribs.dispose();
  }, [shade, ribs]);
  return (
    <group position={position}>
      <Box size={[0.016, 0.62, 0.016]} position={[0, 0.55, 0]} material={materials.iron} />
      <mesh material={materials.iron} position={[0, 0.87, 0]}>
        <cylinderGeometry args={[0.09, 0.09, 0.025, 24]} />
      </mesh>
      <mesh geometry={shade} material={materials.clearGlass} />
      <mesh geometry={ribs} material={materials.steel} />
      {[-0.18, 0.17].map((y) => (
        <mesh key={y} material={materials.steel} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[y < 0 ? 0.225 : 0.2, 0.009, 6, 40]} />
        </mesh>
      ))}
      <mesh material={materials.bulb} position={[0, -0.025, 0]}>
        <sphereGeometry args={[0.055, 14, 10]} />
      </mesh>
      <pointLight position={[0, -0.12, 0]} intensity={5} distance={4.5} decay={2} color="#fff0d2" />
    </group>
  );
}

function Steam() {
  const group = useRef<Group>(null);
  useFrame(({ clock }) => {
    group.current?.children.forEach((puff, index) => {
      const phase = (clock.getElapsedTime() * 0.28 + index / 3) % 1;
      puff.position.set(Math.sin(phase * 6 + index) * 0.045, phase * 0.52, 0);
      puff.scale.setScalar(0.5 + phase);
      const material = (puff as unknown as { material: { opacity: number } }).material;
      material.opacity = 0.16 * (1 - phase);
    });
  });
  return (
    <group ref={group}>
      {[0, 1, 2].map((index) => (
        <mesh key={index}>
          <sphereGeometry args={[0.055, 8, 6]} />
          <meshBasicMaterial color="#f5ead7" transparent depthWrite={false} blending={AdditiveBlending} />
        </mesh>
      ))}
    </group>
  );
}

function lathe(profile: [number, number][], segments = 40) {
  return new LatheGeometry(profile.map(([x, y]) => new Vector2(x, y)), segments);
}

function PanIngredients() {
  const shapes = useMemo(() => {
    const random = seededRandom(207);
    const garlic = Array.from({ length: 10 }, () => {
      const angle = random() * Math.PI * 2;
      const reach = Math.sqrt(random()) * 0.13;
      const slice = new SphereGeometry(0.014 + random() * 0.006, 8, 5);
      slice.scale(1, 0.22, 0.7);
      slice.rotateY(angle);
      slice.translate(Math.cos(angle) * reach, 0.067, Math.sin(angle) * reach);
      return slice;
    });
    const chili = Array.from({ length: 5 }, () => {
      const angle = random() * Math.PI * 2;
      const reach = 0.04 + random() * 0.1;
      return new TorusGeometry(0.011, 0.003, 4, 9)
        .rotateX(Math.PI / 2)
        .translate(Math.cos(angle) * reach, 0.071, Math.sin(angle) * reach);
    });
    return { garlic: mergeAll(garlic), chili: mergeAll(chili) };
  }, []);
  useEffect(() => () => {
    shapes.garlic.dispose();
    shapes.chili.dispose();
  }, [shapes]);
  return (
    <>
      <mesh geometry={shapes.garlic}><meshStandardMaterial envMapIntensity={0.3} color="#ead9ad" roughness={0.72} /></mesh>
      <mesh geometry={shapes.chili}><meshStandardMaterial envMapIntensity={0.3} color="#a83220" roughness={0.55} /></mesh>
    </>
  );
}

function FryingPan({ materials }: { materials: KitchenMaterials }) {
  const body = useMemo(() => lathe([
    [0, 0], [0.12, 0], [0.19, 0.018], [0.232, 0.075], [0.24, 0.1],
    [0.229, 0.108], [0.218, 0.087], [0.18, 0.04], [0.11, 0.018], [0, 0.018],
  ]), []);
  useEffect(() => () => body.dispose(), [body]);
  return (
    <group rotation={[0, -0.18, 0]}>
      <mesh geometry={body} material={materials.steel} castShadow receiveShadow />
      <mesh material={materials.oil} position={[0, 0.059, 0]}>
        <cylinderGeometry args={[0.192, 0.182, 0.009, 40]} />
      </mesh>
      <PanIngredients />
      <mesh material={materials.steel} position={[-0.34, 0.064, 0]} castShadow>
        <boxGeometry args={[0.29, 0.035, 0.055]} />
      </mesh>
      <mesh material={materials.iron} position={[-0.56, 0.064, 0]} castShadow>
        <boxGeometry args={[0.2, 0.045, 0.065]} />
      </mesh>
    </group>
  );
}

function Stockpot({ materials }: { materials: KitchenMaterials }) {
  const body = useMemo(() => lathe([
    [0, 0], [0.19, 0], [0.22, 0.018], [0.23, 0.34], [0.226, 0.36],
    [0.211, 0.36], [0.207, 0.335], [0.202, 0.035], [0.18, 0.022], [0, 0.022],
  ], 48), []);
  useEffect(() => () => body.dispose(), [body]);
  return (
    <group>
      <mesh geometry={body} material={materials.steel} castShadow receiveShadow />
      <mesh material={materials.steel} position={[0, 0.36, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.219, 0.011, 8, 48]} />
      </mesh>
      <mesh material={materials.water} position={[0, 0.305, 0]}>
        <cylinderGeometry args={[0.205, 0.205, 0.008, 40]} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} material={materials.steel} position={[side * 0.255, 0.255, 0]} rotation={[0, Math.PI / 2, 0]} scale={[1, 0.72, 1]} castShadow>
          <torusGeometry args={[0.068, 0.013, 8, 24]} />
        </mesh>
      ))}
      <group position={[0, 0.37, 0]}><Steam /></group>
    </group>
  );
}

function CookingStation({ materials }: { materials: KitchenMaterials }) {
  const hob = useMemo(() => new RoundedBoxGeometry(2.28, 0.026, 0.46, 3, 0.022), []);
  const grille = useMemo(() => mergeAll(Array.from({ length: 9 }, (_, index) =>
    new BoxGeometry(0.19, 0.009, 0.009).translate(0, 0, -0.16 + index * 0.04),
  )), []);
  useEffect(() => () => {
    hob.dispose();
    grille.dispose();
  }, [hob, grille]);
  return (
    <group>
      <mesh geometry={hob} material={materials.blackGlass} position={[0, 0.99, -1]} castShadow receiveShadow />
      {[-0.74, 0.74].map((x) => (
        <mesh key={x} position={[x, 1.005, -1]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.215, 0.218, 48]} />
          <meshStandardMaterial envMapIntensity={0.3} color="#53605f" roughness={0.32} metalness={0.5} />
        </mesh>
      ))}
      <Box size={[0.25, 0.014, 0.4]} position={[0, 1.007, -1]} material={materials.iron} />
      <mesh geometry={grille} material={materials.steel} position={[0, 1.017, -1]} />
      <group position={[-0.74, 1.008, -1]}><FryingPan materials={materials} /></group>
      <group position={[0.78, 1.008, -1.01]} scale={0.84}><Stockpot materials={materials} /></group>
    </group>
  );
}

function GlasswareCabinet({ materials }: { materials: KitchenMaterials }) {
  const shapes = useMemo(() => {
    const bottle = createBottleGeometry(0.34, 0.045);
    const bottles = mergeAll(Array.from({ length: 5 }, (_, index) =>
      bottle.clone().translate(-0.32 + index * 0.16, 1.02, 0),
    ));
    bottle.dispose();
    const glass = lathe([
      [0, 0], [0.032, 0], [0.035, 0.008], [0.008, 0.015], [0.006, 0.09],
      [0.038, 0.105], [0.047, 0.16], [0.043, 0.2], [0.039, 0.2], [0.041, 0.16], [0.032, 0.11], [0, 0.098],
    ], 20);
    const glasses = mergeAll([1.56, 2.12].flatMap((y) => Array.from({ length: 4 }, (_, index) =>
      glass.clone().translate(-0.27 + index * 0.18, y, 0),
    )));
    glass.dispose();
    return { bottles, glasses };
  }, []);
  useEffect(() => () => {
    shapes.bottles.dispose();
    shapes.glasses.dispose();
  }, [shapes]);
  return (
    <group position={[-2.95, 0, -2.75]}>
      <CabinetRun materials={materials} width={1.02} doors={1} depth={0.46} position={[0, 0, 0]} countertop={false} />
      <Box size={[1.02, 1.92, 0.08]} position={[0, 1.88, -0.19]} material={materials.cabinetShadow} />
      {[-0.49, 0.49].map((x) => (
        <Box key={x} size={[0.07, 1.98, 0.46]} position={[x, 1.89, 0]} material={materials.cabinet} />
      ))}
      {[0.94, 1.5, 2.06, 2.65, 2.86].map((y) => (
        <Box key={y} size={[1.02, 0.055, 0.46]} position={[0, y, 0]} material={materials.cabinet} />
      ))}
      <mesh geometry={shapes.bottles} material={materials.bottle} castShadow />
      <mesh geometry={shapes.glasses} material={materials.clearGlass} />
    </group>
  );
}

function BookRow({ materials }: { materials: KitchenMaterials }) {
  const books = useMemo(() => {
    const random = seededRandom(302);
    const palette = ['#a94835', '#d5b34e', '#446b68', '#e5dfce', '#758b9a', '#7d4738'];
    const specifications = Array.from({ length: 15 }, () => ({
      width: 0.045 + random() * 0.028,
      height: 0.25 + random() * 0.15,
    }));
    const geometries = specifications.map(({ width, height }, index) => {
      const geometry = new BoxGeometry(width, height, 0.18);
      const color = new Color(palette[index % palette.length]);
      const colors = new Float32Array(geometry.attributes.position.count * 3);
      for (let vertex = 0; vertex < geometry.attributes.position.count; vertex += 1) color.toArray(colors, vertex * 3);
      geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
      geometry.rotateZ(index > 11 ? -0.08 * (index - 11) : 0);
      const precedingWidth = specifications.slice(0, index).reduce((sum, book) => sum + book.width + 0.012, 0);
      geometry.translate(-0.52 + precedingWidth + width / 2, height / 2, 0);
      return geometry;
    });
    return mergeAll(geometries);
  }, []);
  useEffect(() => () => books.dispose(), [books]);
  return (
    <group position={[2.1, 0.99, -2.42]} rotation={[0, -0.08, 0]}>
      <mesh geometry={books} castShadow receiveShadow>
        <meshStandardMaterial envMapIntensity={0.3} vertexColors roughness={0.76} />
      </mesh>
      <Box size={[0.035, 0.32, 0.22]} position={[-0.57, 0.16, 0]} material={materials.steel} />
    </group>
  );
}

function Orchid({ materials }: { materials: KitchenMaterials }) {
  const shapes = useMemo(() => {
    const stems: TubeGeometry[] = [];
    const petals: SphereGeometry[] = [];
    const centers: SphereGeometry[] = [];
    for (const side of [-1, 1]) {
      const curve = new CatmullRomCurve3([
        new Vector3(0, 0.14, 0), new Vector3(side * 0.04, 0.4, 0),
        new Vector3(side * 0.13, 0.68, -0.02), new Vector3(side * 0.2, 0.87, 0),
      ]);
      stems.push(new TubeGeometry(curve, 18, 0.007, 5, false));
      for (let index = 0; index < 4; index += 1) {
        const t = index / 3;
        const center = new Vector3(side * (0.09 + t * 0.12), 0.53 + t * 0.32, 0.015);
        for (let petal = 0; petal < 5; petal += 1) {
          const angle = (petal / 5) * Math.PI * 2;
          const geometry = new SphereGeometry(0.047, 8, 6);
          geometry.scale(1, 0.58, 0.22);
          geometry.rotateZ(angle);
          geometry.translate(center.x + Math.cos(angle) * 0.037, center.y + Math.sin(angle) * 0.037, center.z);
          petals.push(geometry);
        }
        centers.push(new SphereGeometry(0.013, 7, 5).translate(center.x, center.y, center.z + 0.015));
      }
    }
    const leaves = mergeAll(Array.from({ length: 7 }, (_, index) => {
      const angle = (index / 7) * Math.PI * 2;
      const leaf = new SphereGeometry(0.09, 9, 6);
      leaf.scale(1, 0.2, 1.75);
      leaf.rotateY(angle);
      leaf.translate(Math.cos(angle) * 0.075, 0.2, Math.sin(angle) * 0.075);
      return leaf;
    }));
    return { stems: mergeAll(stems), petals: mergeAll(petals), centers: mergeAll(centers), leaves };
  }, []);
  useEffect(() => () => Object.values(shapes).forEach((shape) => shape.dispose()), [shapes]);
  return (
    <group position={[-1.85, 0.98, -2.42]}>
      <mesh material={materials.iron} position={[0, 0.11, 0]} castShadow>
        <cylinderGeometry args={[0.17, 0.125, 0.22, 28]} />
      </mesh>
      <mesh geometry={shapes.leaves} material={materials.leaves} castShadow />
      <mesh geometry={shapes.stems} material={materials.leavesLight} />
      <mesh geometry={shapes.petals} castShadow>
        <meshStandardMaterial envMapIntensity={0.3} color="#f7f7ef" roughness={0.48} />
      </mesh>
      <mesh geometry={shapes.centers}>
        <meshStandardMaterial envMapIntensity={0.3} color="#d7b54e" roughness={0.65} />
      </mesh>
    </group>
  );
}

function PreparationDetails({ materials }: { materials: KitchenMaterials }) {
  const bottle = useMemo(() => createBottleGeometry(0.4, 0.052), []);
  const parsley = useMemo(() => createPlantGeometry(78), []);
  const board = useMemo(() => new RoundedBoxGeometry(0.58, 0.028, 0.35, 2, 0.015), []);
  useEffect(() => () => {
    bottle.dispose();
    parsley.dispose();
    board.dispose();
  }, [bottle, parsley, board]);
  return (
    <group position={[-2.7, 0.98, 1.35]} rotation={[0, 0.08, 0]}>
      <mesh geometry={board} material={materials.board} position={[0.08, 0.014, 0]} castShadow receiveShadow />
      <mesh geometry={parsley} material={materials.leavesLight} position={[0.14, 0.035, 0]} scale={[0.65, 0.25, 0.65]} castShadow />
      <mesh geometry={bottle} material={materials.bottle} position={[-0.34, 0, 0]} castShadow />
      <mesh material={materials.linen} position={[-0.34, 0.16, 0.052]}>
        <planeGeometry args={[0.06, 0.12]} />
      </mesh>
    </group>
  );
}

function Plant({ materials, position }: { materials: KitchenMaterials; position: Vec3 }) {
  const leaves = useMemo(() => createPlantGeometry(), []);
  useEffect(() => () => leaves.dispose(), [leaves]);
  return (
    <group position={position}>
      <mesh material={materials.ceramic} position={[0, 0.07, 0]} castShadow>
        <cylinderGeometry args={[0.19, 0.13, 0.14, 24]} />
      </mesh>
      <mesh material={materials.terracotta} position={[0, 0.14, 0]}>
        <torusGeometry args={[0.185, 0.018, 8, 24]} />
      </mesh>
      <mesh geometry={leaves} material={materials.leaves} position={[0, 0.15, 0]} castShadow />
    </group>
  );
}

type PropKind =
  | 'pasta' | 'nest' | 'sheets' | 'biscuits' | 'slab' | 'wedge' | 'ball' | 'eggs'
  | 'bowl' | 'cup' | 'bottle' | 'grinder' | 'cluster' | 'leaves' | 'soffritto';

/** How each recipe ingredient looks on the island, matched by name. First match wins, so specific names come first. */
const INGREDIENT_PROPS: [RegExp, PropKind, string][] = [
  [/spaghetti/i, 'pasta', '#e8cf8a'],
  [/tagliatelle/i, 'nest', '#e6c46f'],
  [/lasagn/i, 'sheets', '#ecd38f'],
  [/savoiardi/i, 'biscuits', '#e2b871'],
  [/butter/i, 'slab', '#f1dc8e'],
  [/bread/i, 'slab', '#b07a3c'],
  [/pecorino|parmigiano/i, 'wedge', '#e9d9a4'],
  [/fior di latte/i, 'ball', '#f5f1e6'],
  [/pizza dough/i, 'ball', '#e3cb94'],
  [/yolk/i, 'bowl', '#f2a91f'],
  [/egg/i, 'eggs', '#efe3cc'],
  [/ground beef/i, 'bowl', '#8e3b2f'],
  [/ground pork/i, 'bowl', '#c27a6c'],
  [/soffritto/i, 'soffritto', '#d9c9a0'],
  [/tomato paste/i, 'bowl', '#a3241a'],
  [/passata/i, 'bowl', '#b8301f'],
  [/tomatoes/i, 'cluster', '#c0361f'],
  [/wine/i, 'bottle', '#4a0f19'],
  [/olive oil/i, 'bottle', '#7d8a2e'],
  [/milk|b[eé]chamel/i, 'bowl', '#f4efe2'],
  [/broth/i, 'bowl', '#c58a3f'],
  [/rag[uù]/i, 'bowl', '#7a2a1c'],
  [/flour/i, 'bowl', '#f7f3ea'],
  [/sugar|salt/i, 'bowl', '#ffffff'],
  [/mascarpone/i, 'bowl', '#f6eed8'],
  [/espresso/i, 'cup', '#2b170d'],
  [/cocoa/i, 'bowl', '#5a3220'],
  [/pepper/i, 'grinder', '#3a2a20'],
  [/garlic/i, 'cluster', '#efe8d8'],
  [/basil/i, 'leaves', '#2f6b2a'],
];

function propFor(name: string): [PropKind, string] {
  const match = INGREDIENT_PROPS.find(([pattern]) => pattern.test(name));
  return match ? [match[1], match[2]] : ['bowl', '#d8c7a0'];
}

function Food({ color, roughness = 0.6 }: { color: string; roughness?: number }) {
  return <meshStandardMaterial envMapIntensity={0.3} color={color} roughness={roughness} />;
}

/** One ingredient, built from primitives, sitting on the counter at its group's origin. */
function IngredientProp({ kind, color, materials }: { kind: PropKind; color: string; materials: KitchenMaterials }) {
  switch (kind) {
    case 'pasta':
      return (
        <mesh position={[0, 0.035, 0]} rotation={[0, 0.3, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.035, 0.035, 0.28, 16]} />
          <Food color={color} roughness={0.5} />
        </mesh>
      );
    case 'nest':
      return (
        <>
          {[-0.07, 0.07].map((x) => (
            <mesh key={x} position={[x, 0.025, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <torusGeometry args={[0.05, 0.025, 10, 20]} />
              <Food color={color} />
            </mesh>
          ))}
        </>
      );
    case 'sheets':
      return <Box size={[0.22, 0.03, 0.14]} position={[0, 0.015, 0]} material={materials.dough} />;
    case 'biscuits':
      return (
        <>
          {[-0.06, -0.02, 0.02, 0.06].map((z) => (
            <mesh key={z} position={[0, 0.012, z]} castShadow>
              <boxGeometry args={[0.13, 0.022, 0.032]} />
              <Food color={color} roughness={0.9} />
            </mesh>
          ))}
        </>
      );
    case 'slab':
      return (
        <mesh position={[0, 0.035, 0]} rotation={[0, 0.25, 0]} castShadow>
          <boxGeometry args={[0.18, 0.07, 0.1]} />
          <Food color={color} />
        </mesh>
      );
    case 'wedge':
      return (
        <mesh position={[0, 0.04, 0]} castShadow>
          <cylinderGeometry args={[0.1, 0.1, 0.08, 16, 1, false, 0, Math.PI / 2.5]} />
          <Food color={color} roughness={0.75} />
        </mesh>
      );
    case 'ball':
      return (
        <mesh position={[0, 0.055, 0]} scale={[1, 0.8, 1]} castShadow>
          <sphereGeometry args={[0.07, 18, 12]} />
          <Food color={color} roughness={0.8} />
        </mesh>
      );
    case 'eggs':
      return (
        <>
          {[[-0.04, 0], [0.04, 0.01], [0, -0.05]].map(([x, z]) => (
            <mesh key={`${x}${z}`} position={[x, 0.04, z]} scale={[1, 1.3, 1]} castShadow>
              <sphereGeometry args={[0.032, 14, 10]} />
              <Food color={color} roughness={0.45} />
            </mesh>
          ))}
        </>
      );
    case 'bowl':
    case 'cup': {
      const r = kind === 'cup' ? 0.04 : 0.1;
      return (
        <>
          <mesh position={[0, r * 0.3, 0]} material={materials.ceramic} castShadow>
            <cylinderGeometry args={[r, r * 0.65, r * 0.6, 24]} />
          </mesh>
          <mesh position={[0, r * 0.55, 0]}>
            <cylinderGeometry args={[r * 0.9, r * 0.9, 0.008, 24]} />
            <Food color={color} roughness={0.7} />
          </mesh>
        </>
      );
    }
    case 'bottle':
      return (
        <>
          <mesh position={[0, 0.13, 0]} castShadow>
            <cylinderGeometry args={[0.035, 0.045, 0.26, 16]} />
            <Food color={color} roughness={0.2} />
          </mesh>
          <mesh position={[0, 0.3, 0]}>
            <cylinderGeometry args={[0.014, 0.02, 0.08, 12]} />
            <Food color={color} roughness={0.2} />
          </mesh>
        </>
      );
    case 'grinder':
      return (
        <mesh position={[0, 0.1, 0]} castShadow>
          <cylinderGeometry args={[0.028, 0.034, 0.2, 14]} />
          <Food color={color} roughness={0.5} />
        </mesh>
      );
    case 'cluster':
      return (
        <>
          {[[-0.04, 0], [0.04, -0.02], [0, 0.04], [0.01, -0.05]].map(([x, z]) => (
            <mesh key={`${x}${z}`} position={[x, 0.035, z]} scale={[1, 0.9, 1]} castShadow>
              <sphereGeometry args={[0.038, 12, 10]} />
              <Food color={color} roughness={0.45} />
            </mesh>
          ))}
        </>
      );
    case 'leaves':
      return (
        <>
          {[[-0.04, 0, 0.4], [0.03, 0.02, -0.5], [0, -0.04, 1.2]].map(([x, z, turn]) => (
            <mesh key={`${x}${z}`} position={[x, 0.008, z]} rotation={[0, turn, 0]} scale={[1, 0.15, 0.55]} castShadow>
              <sphereGeometry args={[0.05, 12, 8]} />
              <Food color={color} />
            </mesh>
          ))}
        </>
      );
    case 'soffritto':
      return (
        <>
          <mesh position={[-0.07, 0.04, 0]} castShadow>
            <sphereGeometry args={[0.04, 14, 10]} />
            <Food color={color} />
          </mesh>
          <mesh position={[0.03, 0.02, 0.03]} rotation={[0, 0.4, Math.PI / 2]} castShadow>
            <coneGeometry args={[0.02, 0.16, 12]} />
            <Food color="#e0782a" />
          </mesh>
          <mesh position={[0.05, 0.015, -0.04]} rotation={[0, -0.3, 0]} castShadow>
            <boxGeometry args={[0.18, 0.025, 0.03]} />
            <Food color="#8fb35a" />
          </mesh>
        </>
      );
  }
}

/** The recipe's own ingredients laid out on the island: one row, or two for long lists. */
function IslandIngredients({ materials, recipeId }: { materials: KitchenMaterials; recipeId?: string }) {
  const names = bundledRecipes.find((recipe) => recipe.id === recipeId)?.ingredients.map((item) => item.name) ?? [];
  const perRow = names.length > 6 ? Math.ceil(names.length / 2) : names.length;
  return (
    <group>
      {names.map((name, index) => {
        const row = Math.floor(index / perRow);
        const inRow = row === 0 ? Math.min(perRow, names.length) : names.length - perRow;
        const column = index - row * perRow;
        const x = inRow > 1 ? -0.85 + (1.7 * column) / (inRow - 1) : 0;
        const [kind, color] = propFor(name);
        return (
          // ponytail: props are life size x1.7 so they read from the default camera 4.8 m away.
          <group key={name} position={[x, 0.978, row === 0 ? -0.45 : -0.82]} scale={1.7}>
            <IngredientProp kind={kind} color={color} materials={materials} />
          </group>
        );
      })}
    </group>
  );
}

function SinkAndTable({ materials }: { materials: KitchenMaterials }) {
  return (
    <group position={[2.75, 0, 1.35]} rotation={[0, -0.08, 0]}>
      <CabinetRun materials={materials} width={1.45} doors={2} position={[0, 0, 0]} />
      <Box size={[0.62, 0.025, 0.4]} position={[0.2, 0.985, 0]} material={materials.iron} />
      <mesh position={[0.2, 1.19, -0.17]} material={materials.steel}>
        <torusGeometry args={[0.16, 0.018, 8, 24, Math.PI]} />
      </mesh>
      <Box size={[0.035, 0.25, 0.035]} position={[0.04, 1.08, -0.17]} material={materials.steel} />
      {[-0.42, -0.2].map((x) => (
        <mesh key={x} position={[x, 1.08, 0.05]} material={materials.glass}>
          <cylinderGeometry args={[0.05, 0.04, 0.17, 18, 1, true]} />
        </mesh>
      ))}
      <Box size={[0.48, 0.035, 0.32]} position={[0.38, 1.02, 0.32]} material={materials.linen} />
      <ContactShadow materials={materials} position={[0, 0.008, 0]} scale={[2.2, 1.65, 1]} />
    </group>
  );
}

export function KitchenSet({ recipeId, environment }: { recipeId?: string; environment: Texture }) {
  const textures = useMemo(() => createKitchenTextures(), []);
  const materials = useMemo(() => createKitchenMaterials(textures, environment), [textures, environment]);
  useEffect(() => () => disposeKitchenResources(textures, materials), [textures, materials]);

  return (
    <group>
      <Room materials={materials} />
      <CabinetRun materials={materials} width={6.75} doors={7} position={[0, 0, -2.47]} />
      <GlasswareCabinet materials={materials} />
      <Orchid materials={materials} />
      <PreparationDetails materials={materials} />
      <BookRow materials={materials} />
      <Plant materials={materials} position={[2.95, 0.985, -2.43]} />
      <ContactShadow materials={materials} position={[0, 0.006, -2.25]} scale={[7.2, 1.5, 1]} />

      <group position={[0, 0, -1.47]} scale={[0.85, 1, 0.85]}>
        <CookingStation materials={materials} />
      </group>

      <CabinetRun materials={materials} width={2.35} doors={3} depth={1.05} position={[0, 0, -0.68]} />
      {recipeId === 'spaghetti-alla-carbonara' ? (
        <CarbonaraCounter materials={materials} />
      ) : (
        <IslandIngredients materials={materials} recipeId={recipeId} />
      )}
      <ContactShadow materials={materials} position={[0, 0.008, -0.68]} scale={[3.2, 2.1, 1]} />

      <group position={[-2.7, 0, 1.35]} rotation={[0, 0.08, 0]}>
        <CabinetRun materials={materials} width={1.6} doors={2} position={[0, 0, 0]} />
        <ContactShadow materials={materials} position={[0, 0.008, 0]} scale={[2.3, 1.65, 1]} />
      </group>
      <SinkAndTable materials={materials} />

      <ContemporaryPendant materials={materials} position={[-1.35, 2.72, -0.72]} />
      <ContemporaryPendant materials={materials} position={[1.45, 2.72, -0.45]} />
    </group>
  );
}
