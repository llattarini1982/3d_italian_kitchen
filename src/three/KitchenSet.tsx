import { useEffect, useMemo, useRef } from 'react';

import { bundledRecipes } from '@/data/recipes';
import { useFrame } from '@react-three/fiber';
import type { Group, Material } from 'three';
import { AdditiveBlending } from 'three';

import { CarbonaraCounter } from './CarbonaraCounter';
import {
  createArchFrameGeometry,
  createArchGeometry,
  createBottleGeometry,
  createCageGeometry,
  createHandleGeometry,
  createHoodGeometry,
  createPlantGeometry,
  createRaisedPanelGeometry,
  createStarGeometry,
} from './kitchenGeometry';
import {
  createKitchenMaterials,
  createKitchenTextures,
  disposeKitchenResources,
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
  teal = false,
  countertop = true,
}: {
  materials: KitchenMaterials;
  width: number;
  doors: number;
  position: Vec3;
  teal?: boolean;
  countertop?: boolean;
}) {
  const doorWidth = width / doors - 0.045;
  const doorGeometry = useMemo(() => createRaisedPanelGeometry(doorWidth, 0.72), [doorWidth]);
  const handleGeometry = useMemo(() => createHandleGeometry(Math.min(0.15, doorWidth * 0.3)), [doorWidth]);
  useEffect(() => () => {
    doorGeometry.dispose();
    handleGeometry.dispose();
  }, [doorGeometry, handleGeometry]);
  const wood = teal ? materials.tealWood : materials.walnut;

  return (
    <group position={position}>
      <Box size={[width, CABINET.height, CABINET.depth]} position={[0, CABINET.height / 2, 0]} material={materials.darkWood} />
      <Box size={[width * 0.97, 0.1, CABINET.depth * 0.9]} position={[0, 0.07, 0.025]} material={materials.darkWood} />
      {Array.from({ length: doors }, (_, index) => {
        const x = -width / 2 + (index + 0.5) * (width / doors);
        return (
          <group key={index} position={[x, 0.49, CABINET.depth / 2 + 0.022]}>
            <mesh geometry={doorGeometry} material={wood} castShadow receiveShadow />
            <mesh geometry={handleGeometry} material={materials.brass} position={[0, 0.22, 0.065]} castShadow />
          </group>
        );
      })}
      {countertop ? (
        <>
          <Box size={[width + 0.14, 0.075, CABINET.depth + 0.12]} position={[0, 0.94, 0.015]} material={materials.stone} />
          <Box size={[width + 0.08, 0.025, 0.035]} position={[0, 0.91, CABINET.depth / 2 + 0.075]} material={materials.stone} />
        </>
      ) : null}
    </group>
  );
}

function ArchedWindow({ materials }: { materials: KitchenMaterials }) {
  const width = 1.3;
  const straightHeight = 1.25;
  const arch = useMemo(() => createArchGeometry(width, straightHeight), []);
  const recess = useMemo(() => createArchGeometry(width * 1.13, straightHeight * 1.04), []);
  const frame = useMemo(() => createArchFrameGeometry(width, straightHeight, 0.16), []);
  useEffect(() => () => {
    arch.dispose();
    recess.dispose();
    frame.dispose();
  }, [arch, recess, frame]);

  return (
    <group position={[2.62, 0.88, ROOM.back + 0.105]}>
      <mesh geometry={recess} material={materials.darkWood} position={[0, -0.04, 0]} />
      <mesh geometry={arch} material={materials.sky} position={[0, 0, 0.012]} />
      <mesh geometry={frame} material={materials.stone} position={[0, 0, 0.035]} castShadow receiveShadow />
      <Box size={[0.045, straightHeight + width / 2, 0.045]} position={[0, (straightHeight + width / 2) / 2, 0.055]} material={materials.darkWood} />
      <Box size={[width, 0.045, 0.045]} position={[0, straightHeight * 0.58, 0.055]} material={materials.darkWood} />
      <Box size={[width + 0.42, 0.12, 0.34]} position={[0, -0.06, 0.09]} material={materials.stone} />
      <rectAreaLight position={[0, 1.1, 0.45]} rotation={[0, Math.PI, 0]} width={1.3} height={1.9} intensity={3.5} color="#ffe4b5" />
    </group>
  );
}

function Ceiling({ materials }: { materials: KitchenMaterials }) {
  const beams = Array.from({ length: 5 }, (_, index) => ROOM.back + 0.6 + index * 1.65);
  const rafters = Array.from({ length: 7 }, (_, index) => -3.6 + index * 1.2);
  return (
    <group>
      <Box size={[ROOM.width * 0.56, 0.12, ROOM.depth]} position={[-2.05, 3.88, 0.65]} rotation={[0, 0, -0.19]} material={materials.walnut} receiveShadow />
      <Box size={[ROOM.width * 0.56, 0.12, ROOM.depth]} position={[2.05, 3.88, 0.65]} rotation={[0, 0, 0.19]} material={materials.walnut} receiveShadow />
      {beams.map((z, index) => (
        <group key={z}>
          <Box size={[ROOM.width + 0.15, 0.22, 0.25]} position={[0, ROOM.height, z]} material={materials.darkWood} />
          {index < beams.length - 1 ? (
            <Box size={[0.16, 0.55, 0.16]} position={[-3.65, ROOM.height + 0.22, z]} rotation={[0, 0, -0.42]} material={materials.darkWood} />
          ) : null}
        </group>
      ))}
      {rafters.map((x) => (
        <Box key={x} size={[0.13, 0.18, ROOM.depth]} position={[x, ROOM.height + 0.42 + (1 - Math.abs(x) / 4) * 0.35, 0.65]} material={materials.darkWood} />
      ))}
    </group>
  );
}

function Room({ materials }: { materials: KitchenMaterials }) {
  return (
    <group>
      <Box size={[ROOM.width + 4, 0.08, ROOM.depth + 5]} position={[0, -0.055, 1]} material={materials.floor} castShadow={false} />
      <Box size={[ROOM.width, ROOM.height + 0.6, 0.18]} position={[0, (ROOM.height + 0.6) / 2, ROOM.back]} material={materials.brick} receiveShadow />
      <Box size={[0.18, ROOM.height + 0.5, ROOM.depth]} position={[-ROOM.width / 2, (ROOM.height + 0.5) / 2, 1.35]} material={materials.plaster} receiveShadow />
      <Box size={[0.18, ROOM.height + 0.5, ROOM.depth]} position={[ROOM.width / 2, (ROOM.height + 0.5) / 2, 1.35]} material={materials.plaster} receiveShadow />
      <Box size={[6.9, 0.72, 0.035]} position={[0, 1.3, ROOM.back + 0.105]} material={materials.backsplash} receiveShadow />
      <Box size={[ROOM.width, 0.13, 0.14]} position={[0, 0.08, ROOM.back + 0.15]} material={materials.darkWood} />
      <ArchedWindow materials={materials} />
      <Ceiling materials={materials} />
    </group>
  );
}

function CagePendant({ materials, position }: { materials: KitchenMaterials; position: Vec3 }) {
  const cage = useMemo(() => createCageGeometry(0.25, 0.52), []);
  useEffect(() => () => cage.dispose(), [cage]);
  return (
    <group position={position}>
      <Box size={[0.018, 0.65, 0.018]} position={[0, 0.56, 0]} material={materials.iron} />
      <mesh geometry={cage} material={materials.iron} castShadow />
      <mesh material={materials.bulb} position={[0, -0.04, 0]}>
        <sphereGeometry args={[0.065, 14, 10]} />
      </mesh>
      <pointLight position={[0, -0.08, 0]} intensity={16} distance={5} decay={2} color="#ffb66d" />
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

function RangeAndHood({ materials }: { materials: KitchenMaterials }) {
  const hood = useMemo(() => createHoodGeometry(), []);
  const stars = useMemo(() => createStarGeometry(), []);
  useEffect(() => () => {
    hood.dispose();
    stars.dispose();
  }, [hood, stars]);
  return (
    <group position={[-0.45, 0, -2.47]}>
      <Box size={[0.92, 0.86, 0.67]} position={[0, 0.46, 0.08]} material={materials.iron} />
      <Box size={[0.72, 0.47, 0.025]} position={[0, 0.43, 0.43]} material={materials.iron} />
      <Box size={[0.54, 0.025, 0.035]} position={[0, 0.72, 0.47]} material={materials.brass} />
      <Box size={[1.02, 0.06, 0.76]} position={[0, 0.95, 0.06]} material={materials.iron} />
      {[-0.23, 0.23].flatMap((x) => [-0.15, 0.21].map((z) => [x, z] as const)).map(([x, z], index) => (
        <mesh key={index} position={[x, 0.992, z]} rotation={[-Math.PI / 2, 0, 0]} material={materials.iron}>
          <torusGeometry args={[0.11, 0.012, 7, 24]} />
        </mesh>
      ))}
      <mesh position={[-0.2, 1.11, 0.03]} material={materials.copper} castShadow>
        <cylinderGeometry args={[0.17, 0.145, 0.23, 24]} />
      </mesh>
      <mesh position={[-0.2, 1.235, 0.03]} material={materials.iron}>
        <cylinderGeometry args={[0.175, 0.175, 0.018, 24]} />
      </mesh>
      <group position={[-0.2, 1.25, 0.03]}><Steam /></group>
      <mesh geometry={hood} material={materials.plaster} position={[0, 2.13, -0.14]} castShadow receiveShadow />
      <Box size={[0.65, 0.85, 0.48]} position={[0, 2.93, -0.18]} material={materials.plaster} />
      <Box size={[1.65, 0.14, 0.75]} position={[0, 1.66, -0.06]} material={materials.darkWood} />
      <mesh position={[0.23, 2.12, 0.36]} rotation={[0, 0, -0.12]} material={materials.brass}>
        <torusGeometry args={[0.17, 0.015, 7, 32]} />
      </mesh>
      <mesh position={[0.23, 2.12, 0.355]} material={materials.ceramic}>
        <circleGeometry args={[0.155, 32]} />
      </mesh>
      {[[-0.42, 2.25], [-0.25, 2.39], [0.44, 2.39], [0.53, 2.22], [-0.51, 2.04]].map(([x, y], index) => (
        <mesh key={index} geometry={stars} material={materials.brass} position={[x, y, 0.36]} rotation={[0, 0, index * 0.7]} />
      ))}
    </group>
  );
}

function ShelfAndBottles({ materials }: { materials: KitchenMaterials }) {
  const bottle = useMemo(() => createBottleGeometry(), []);
  useEffect(() => () => bottle.dispose(), [bottle]);
  return (
    <group position={[-2.55, 0, -2.82]}>
      <Box size={[1.6, 0.09, 0.34]} position={[0, 1.67, 0]} material={materials.darkWood} />
      {[-0.55, 0.55].map((x) => (
        <Box key={x} size={[0.06, 0.34, 0.24]} position={[x, 1.48, -0.03]} material={materials.iron} />
      ))}
      {Array.from({ length: 6 }, (_, index) => (
        <group key={index} position={[-0.58 + index * 0.23, 1.72, 0]} scale={[1, 0.82 + (index % 3) * 0.1, 1]}>
          <mesh geometry={bottle} material={materials.bottle} castShadow />
          <mesh position={[0, 0.13, 0.048]} material={materials.linen}>
            <planeGeometry args={[0.055, 0.085]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function PantryDetails({ materials }: { materials: KitchenMaterials }) {
  return (
    <group position={[1.38, 0.99, -2.42]}>
      {[0, 0.25, 0.51].map((x, index) => (
        <group key={x} position={[x, 0, 0]}>
          <mesh position={[0, 0.13 + index * 0.02, 0]} material={index === 1 ? materials.copper : materials.ceramic} castShadow>
            <cylinderGeometry args={[0.09, 0.085, 0.26 + index * 0.04, 18]} />
          </mesh>
          <mesh position={[0, 0.275 + index * 0.04, 0]} material={materials.darkWood}>
            <cylinderGeometry args={[0.095, 0.095, 0.025, 18]} />
          </mesh>
        </group>
      ))}
      <mesh position={[-0.4, 0.22, -0.08]} rotation={[0.08, 0, 0]} material={materials.iron}>
        <circleGeometry args={[0.22, 32]} />
      </mesh>
      <mesh position={[-0.4, 0.22, -0.07]} material={materials.brass}>
        <torusGeometry args={[0.22, 0.012, 8, 32]} />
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
  return <meshStandardMaterial color={color} roughness={roughness} />;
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
      <mesh position={[0.2, 1.19, -0.17]} material={materials.brass}>
        <torusGeometry args={[0.16, 0.018, 8, 24, Math.PI]} />
      </mesh>
      <Box size={[0.035, 0.25, 0.035]} position={[0.04, 1.08, -0.17]} material={materials.brass} />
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

export function KitchenSet({ recipeId }: { recipeId?: string }) {
  const textures = useMemo(() => createKitchenTextures(), []);
  const materials = useMemo(() => createKitchenMaterials(textures), [textures]);
  useEffect(() => () => disposeKitchenResources(textures, materials), [textures, materials]);

  return (
    <group>
      <Room materials={materials} />
      <CabinetRun materials={materials} width={6.75} doors={7} position={[0, 0, -2.47]} />
      <RangeAndHood materials={materials} />
      <ShelfAndBottles materials={materials} />
      <PantryDetails materials={materials} />
      <ContactShadow materials={materials} position={[0, 0.006, -2.25]} scale={[7.2, 1.5, 1]} />

      <CabinetRun materials={materials} width={2.35} doors={3} position={[0, 0, -0.68]} />
      {recipeId === 'spaghetti-alla-carbonara' ? (
        <CarbonaraCounter materials={materials} />
      ) : (
        <IslandIngredients materials={materials} recipeId={recipeId} />
      )}
      <ContactShadow materials={materials} position={[0, 0.008, -0.68]} scale={[3.2, 1.9, 1]} />

      <group position={[-2.7, 0, 1.35]} rotation={[0, 0.08, 0]}>
        <CabinetRun materials={materials} width={1.6} doors={2} position={[0, 0, 0]} teal />
        <Plant materials={materials} position={[-0.27, 0.985, 0]} />
        <Box size={[0.45, 0.035, 0.32]} position={[0.42, 1.01, 0.12]} material={materials.linen} />
        <ContactShadow materials={materials} position={[0, 0.008, 0]} scale={[2.3, 1.65, 1]} />
      </group>
      <SinkAndTable materials={materials} />

      <CagePendant materials={materials} position={[-1.35, 2.72, -0.72]} />
      <CagePendant materials={materials} position={[1.45, 2.72, -0.45]} />
    </group>
  );
}
