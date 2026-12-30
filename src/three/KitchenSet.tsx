import { useEffect, useMemo, useRef, useState } from 'react';

import { useAssets } from 'expo-asset';
import { bundledRecipes, useRecipe } from '@/data/recipes';
import { useFrame, useThree } from '@react-three/fiber';
import {
  AdditiveBlending,
  BoxGeometry,
  ConeGeometry,
  DataTexture,
  LatheGeometry,
  LinearFilter,
  SRGBColorSpace,
  TextureLoader,
  Vector2,
  type Group,
  type Material,
  type Mesh,
  type Texture,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

import { KITCHEN_ASIDE, KITCHEN_BOWL, KITCHEN_BURNER } from '@/hologram/config';

import { CarbonaraCounter } from './CarbonaraCounter';
import { ContactShadow } from './ContactShadow';
import { GuancialePan } from './GuancialePan';
import { WallSign } from './WallSign';
import {
  createBasilGeometry,
  createBottleGeometry,
  createHandleGeometry,
  createPierGeometry,
  createPlantGeometry,
  createRaisedPanelGeometry,
  mergeAll,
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
            <mesh geometry={handleGeometry} material={materials.brass} position={[0, 0.245, 0.06]} castShadow />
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

const TUSCANY = require('../../assets/images/tuscany.jpg');

const PHOTO = { width: ROOM.width - 0.18, bottom: 0.97 };
/** Left edge of the photographed window frame, as a fraction of the photo. */
const WINDOW_EDGE = 575 / 1970;
/** The brick pier carries the sign. Phones see about 0.85 m either side of centre at this depth. */
const PIER = { left: -1.3, right: -0.2, front: ROOM.back + 0.32 };

// The photograph is parted at the window's left edge to make room for the pier, and ends at the worktop.
// Real cabinets project forward so the countertop and cupboard fronts retain depth when the camera orbits.
function TuscanWall() {
  const [assets] = useAssets([TUSCANY]);
  const uri = assets?.[0]?.localUri ?? assets?.[0]?.uri;
  const [parts, setParts] = useState<{ map: Texture; x: number; width: number }[] | null>(null);
  useEffect(() => {
    if (!uri) return;
    let active = true;
    const texture = new TextureLoader().load(uri, (map) => {
      if (!active) return;
      const part = (from: number, to: number, x: number) => {
        const piece = map.clone();
        piece.colorSpace = SRGBColorSpace;
        piece.repeat.set(to - from, 0.71);
        piece.offset.set(from, 0.29);
        piece.needsUpdate = true;
        return { map: piece, x, width: (to - from) * PHOTO.width };
      };
      const shelf = part(0.023, WINDOW_EDGE, 0);
      shelf.x = PIER.left - shelf.width / 2;
      const view = part(WINDOW_EDGE, WINDOW_EDGE + (PHOTO.width / 2 - PIER.right) / PHOTO.width, (PHOTO.width / 2 + PIER.right) / 2);
      setParts([shelf, view]);
    }, undefined, () => {
      if (active) setParts(null);
    });
    return () => {
      active = false;
      texture.dispose();
    };
  }, [uri]);
  useEffect(() => () => parts?.forEach(({ map }) => map.dispose()), [parts]);

  const height = ROOM.height - PHOTO.bottom;
  return parts?.map(({ map, x, width }) => (
    <mesh key={x} position={[x, PHOTO.bottom + height / 2, ROOM.back + 0.1]}>
      <planeGeometry args={[width, height]} />
      <meshBasicMaterial map={map} toneMapped={false} />
    </mesh>
  ));
}

function SignPier({ materials }: { materials: KitchenMaterials }) {
  const narrow = useNarrow();
  const width = PIER.right - PIER.left;
  const depth = PIER.front - ROOM.back;
  const height = ROOM.height - PHOTO.bottom;
  const geometry = useMemo(() => createPierGeometry(width, height, depth), [width, height, depth]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <>
      <mesh geometry={geometry} material={materials.brick} position={[(PIER.left + PIER.right) / 2, PHOTO.bottom + height / 2, PIER.front - depth / 2]} castShadow receiveShadow />
      <WallSign position={[narrow ? -0.5 : (PIER.left + PIER.right) / 2, narrow ? 1.66 : 1.52, PIER.front + 0.004]} width={narrow ? 0.66 : 0.8} />
    </>
  );
}

function Room({ materials }: { materials: KitchenMaterials }) {
  const bottle = useMemo(() => createBottleGeometry(0.38, 0.056), []);
  useEffect(() => () => bottle.dispose(), [bottle]);
  return (
    <group>
      <Box size={[ROOM.width + 4, 0.08, ROOM.depth + 5]} position={[0, -0.055, 1]} material={materials.floor} castShadow={false} />
      <Box size={[ROOM.width, ROOM.height + 0.6, 0.18]} position={[0, (ROOM.height + 0.6) / 2, ROOM.back]} material={materials.plaster} castShadow={false} receiveShadow />
      <Box size={[0.18, ROOM.height + 0.5, ROOM.depth]} position={[-ROOM.width / 2, (ROOM.height + 0.5) / 2, 1.35]} material={materials.plaster} castShadow={false} receiveShadow />
      <Box size={[0.18, ROOM.height + 0.5, ROOM.depth]} position={[ROOM.width / 2, (ROOM.height + 0.5) / 2, 1.35]} material={materials.plaster} castShadow={false} receiveShadow />
      <Box size={[ROOM.width, 0.12, ROOM.depth]} position={[0, ROOM.height + 0.05, 1.35]} material={materials.walnut} castShadow={false} receiveShadow />
      <Box size={[ROOM.width, 0.12, 0.1]} position={[0, 0.08, ROOM.back + 0.15]} material={materials.cabinet} />
      <TuscanWall />
      <SignPier materials={materials} />
      {[-1, 1].map((side) => (
        <group key={side}>
          <Box size={[0.14, ROOM.height, 0.17]} position={[3.93 * side, ROOM.height / 2, -2.84]} material={materials.walnut} />
          <Box size={[0.09, 0.18, ROOM.depth]} position={[3.98 * side, 0.09, 1.35]} material={materials.darkWood} />
          <Box size={[0.28, 0.06, 2.2]} position={[3.87 * side, 1.56, -1.05]} material={materials.walnut} />
          {[-1.8, -1.61, -1.42, -0.68, -0.49].map((z) => (
            <group key={z} position={[3.87 * side, 1.59, z]}>
              <mesh geometry={bottle} material={materials.bottle} castShadow />
              <mesh material={materials.linen} position={[0, 0.12, 0]}>
                <cylinderGeometry args={[0.057, 0.057, 0.1, 12]} />
              </mesh>
            </group>
          ))}
        </group>
      ))}
    </group>
  );
}

/** A puff of steam: white, thinning out towards its edge. */
const PUFF = 32;
function puffTexture() {
  const data = new Uint8Array(PUFF * PUFF * 4).fill(255);
  for (let i = 0; i < PUFF * PUFF; i += 1) {
    const reach = Math.hypot((i % PUFF) - PUFF / 2 + 0.5, Math.floor(i / PUFF) - PUFF / 2 + 0.5) / (PUFF / 2);
    data[i * 4 + 3] = 255 * Math.max(0, 1 - reach) ** 1.5;
  }
  const texture = new DataTexture(data, PUFF, PUFF);
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** `strong` is the cloud of wine poured into a hot pan. */
function Steam({ strong }: { strong?: boolean }) {
  const puffs = strong ? 6 : 3;
  const group = useRef<Group>(null);
  const puff = useMemo(() => puffTexture(), []);
  useEffect(() => () => puff.dispose(), [puff]);
  useFrame(({ clock }) => {
    group.current?.children.forEach((puff, index) => {
      const phase = (clock.getElapsedTime() * 0.28 + index / puffs) % 1;
      puff.position.set(Math.sin(phase * 6 + index) * 0.045, phase * 0.52, 0);
      puff.scale.setScalar(0.26 * (0.5 + phase));
      const material = (puff as unknown as { material: { opacity: number } }).material;
      material.opacity = (strong ? 0.75 : 0.34) * Math.min(1, phase * 6) * (1 - phase);
    });
  });
  return (
    <group ref={group}>
      {Array.from({ length: puffs }, (_, index) => (
        <sprite key={index} renderOrder={3}>
          <spriteMaterial map={puff} color="#f5ead7" transparent opacity={0} depthWrite={false} />
        </sprite>
      ))}
    </group>
  );
}

/** Phones held upright see a much narrower stretch of counter. */
function useNarrow() {
  return useThree(({ size }) => size.width / size.height < 0.8);
}

function lathe(profile: [number, number][], segments = 40) {
  return new LatheGeometry(profile.map(([x, y]) => new Vector2(x, y)), segments);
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

/** Gas flames under a pan or a pot, and the iron bars that carry it. */
const BARS = 0.036;
function Burner({ materials, lit = true, low }: { materials: KitchenMaterials; lit?: boolean; low?: boolean }) {
  const fire = useRef<Mesh>(null);
  const shapes = useMemo(() => ({
    flames: mergeAll(Array.from({ length: 22 }, (_, index) =>
      new ConeGeometry(0.0095, 0.036, 6).translate(0, 0.019, 0).rotateZ(-0.5).translate(0.128, 0, 0).rotateY((index / 22) * Math.PI * 2),
    )),
    bars: mergeAll([0, 1, 2].map((index) => new BoxGeometry(0.43, 0.009, 0.011).translate(0, BARS - 0.005, 0).rotateY((index * Math.PI) / 3))),
  }), []);
  useEffect(() => () => {
    shapes.flames.dispose();
    shapes.bars.dispose();
  }, [shapes]);
  useFrame(({ clock }) => {
    const time = clock.getElapsedTime();
    fire.current?.scale.set(1, (low ? 0.4 : 1) * (0.95 + 0.1 * Math.sin(time * 17) + 0.07 * Math.sin(time * 29)), 1);
  });
  return (
    <>
      <mesh geometry={shapes.bars} material={materials.iron} />
      <mesh ref={fire} geometry={shapes.flames} visible={lit}>
        <meshBasicMaterial color="#3f9bff" transparent opacity={0.9} depthWrite={false} blending={AdditiveBlending} toneMapped={false} />
      </mesh>
    </>
  );
}

/** `burner` is the one in front of Luca, where the pan of his film stands, or the guanciale fries. A film with a chopping board needs the bare worktop there. */
type FrontBurner = 'lit' | 'low' | 'guanciale' | 'off' | 'none';

function CookingStation({ materials, burner, wide }: { materials: KitchenMaterials; burner: FrontBurner; wide?: boolean }) {
  const small = useNarrow();
  // Phones see 1.1 m of the hob: bring the pot in, kept low so Luca's hands stay in view. A film in which he uses the pot needs it in its own place.
  const narrow = small && !wide;
  const pot = narrow ? 0.52 : 0.78;
  const front = KITCHEN_BURNER.x / 0.85;
  const bare = burner === 'none';
  const hob = useMemo(() => {
    // Its left edge leaves room for the bowl beside the pan.
    const [width, x] = bare ? [0.76, 0.76] : [1.24, 0.52];
    return new RoundedBoxGeometry(width, 0.026, 0.46, 3, 0.022).translate(x, 0, 0);
  }, [bare]);
  useEffect(() => () => hob.dispose(), [hob]);
  return (
    <group>
      <mesh geometry={hob} material={materials.blackGlass} position={[0, 0.99, -1]} castShadow receiveShadow />
      {(bare ? [pot] : [front, pot]).map((x) => (
        <mesh key={x} position={[x, 1.005, -1]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.215, 0.218, 48]} />
          <meshStandardMaterial envMapIntensity={0.3} color="#53605f" roughness={0.32} metalness={0.5} />
        </mesh>
      ))}
      {bare ? null : <group position={[front, 1.004, -1]}><Burner materials={materials} lit={burner !== 'off'} low={burner === 'low'} /></group>}
      <group position={[pot, 1.004, -1.01]} scale={narrow ? 0.56 : 0.84}>
        <Burner materials={materials} />
        <group position={[0, BARS, 0]}><Stockpot materials={materials} /></group>
      </group>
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
  [/white wine/i, 'bottle', '#c9b458'],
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
          {/* Heaped a little over the rim, so it shows from across the counter. */}
          <mesh position={[0, r * 0.55, 0]} scale={[1, 0.3, 1]}>
            <sphereGeometry args={[r * 0.93, 24, 12]} />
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
  // The bundled list first: the island is arranged for it. Recipes from Chef Studio are only on the server, and twelve things fit.
  const known = useRecipe(recipeId);
  const recipe = bundledRecipes.find((item) => item.id === recipeId) ?? known;
  const names = recipe?.ingredients.slice(0, 12).map((item) => item.name) ?? [];
  const narrow = useNarrow();
  const rows = narrow ? Math.ceil(names.length / 4) : names.length > 6 ? 2 : 1;
  const perRow = Math.ceil(names.length / rows);
  const spread = narrow ? 0.62 : 1.7;
  return (
    <group>
      {names.map((name, index) => {
        const row = Math.floor(index / perRow);
        const inRow = row === 0 ? perRow : Math.min(perRow, names.length - row * perRow);
        const column = index - row * perRow;
        const x = inRow > 1 ? -spread / 2 + (spread * column) / (inRow - 1) : 0;
        const [kind, color] = propFor(name);
        return (
          // ponytail: props are drawn larger than life on wide screens so they read from across the room.
          <group key={name} position={[x, 0.978, narrow ? -0.27 - row * 0.2 : -0.32 - row * 0.35]} scale={narrow ? 0.95 : 1.7}>
            <ContactShadow materials={materials} position={[0, 0.002, 0]} scale={[0.34, 0.3, 1]} />
            <IngredientProp kind={kind} color={color} materials={materials} />
          </group>
        );
      })}
    </group>
  );
}

const TRICOLOUR = ['#2f7d43', '#f3efe4', '#b9322b'];

/** Fresh basil, olive oil, lemons and a tricolour cloth at the end of the island. */
function ItalianTouches({ materials }: { materials: KitchenMaterials }) {
  const narrow = useNarrow();
  const shapes = useMemo(() => ({
    basil: createBasilGeometry(),
    pot: lathe([[0, 0], [0.043, 0], [0.056, 0.082], [0.063, 0.082], [0.064, 0.102], [0.055, 0.102], [0.052, 0.088], [0, 0.088]], 32),
    glass: createBottleGeometry(0.27, 0.034),
    cork: lathe([[0, 0], [0.011, 0], [0.012, 0.022], [0, 0.022]], 14),
    lemon: lathe([[0, 0], [0.006, 0.002], [0.012, 0.009], [0.027, 0.025], [0.03, 0.04], [0.026, 0.056], [0.011, 0.071], [0.005, 0.078], [0, 0.079]], 24),
  }), []);
  useEffect(() => () => Object.values(shapes).forEach((shape) => shape.dispose()), [shapes]);
  return (
    <group position={narrow ? [0.42, 0.978, -0.68] : [1.12, 0.978, -0.7]} scale={narrow ? 0.9 : 1.15}>
      <group rotation={[0, -0.25, 0]}>
        {TRICOLOUR.map((color, index) => (
          <mesh key={color} position={[(index - 1) * 0.075, 0.004, 0]} receiveShadow>
            <boxGeometry args={[0.075, 0.008, 0.2]} />
            <meshStandardMaterial color={color} roughness={0.95} />
          </mesh>
        ))}
      </group>
      <group position={[0.03, 0.008, -0.01]}>
        <ContactShadow materials={materials} position={[0, 0.002, 0]} scale={[0.24, 0.22, 1]} />
        <mesh geometry={shapes.pot} material={materials.terracotta} castShadow receiveShadow />
        <mesh geometry={shapes.basil} material={materials.basil} position={[0, 0.075, 0]} castShadow receiveShadow />
      </group>
      <group position={[-0.125, 0, -0.02]}>
        <ContactShadow materials={materials} position={[0, 0.002, 0]} scale={[0.15, 0.14, 1]} />
        <mesh geometry={shapes.glass} material={materials.oliveOil} castShadow />
        <mesh geometry={shapes.cork} material={materials.board} position={[0, 0.268, 0]} />
        <mesh material={materials.linen} position={[0, 0.09, 0]}>
          <cylinderGeometry args={[0.0345, 0.0345, 0.06, 24, 1, true]} />
        </mesh>
      </group>
      {[[-0.05, 0.09, 0.4], [-0.115, 0.075, 2.2]].map(([x, z, turn]) => (
        <group key={x} position={[x, 0, z]}>
          <ContactShadow materials={materials} position={[0, 0.0095, 0]} scale={[0.13, 0.1, 1]} />
          <mesh geometry={shapes.lemon} position={[0, 0.038, 0]} rotation={[Math.PI / 2, 0, turn]} castShadow>
            <meshPhysicalMaterial color="#efc22d" roughness={0.48} clearcoat={0.3} clearcoatRoughness={0.4} />
          </mesh>
        </group>
      ))}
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

export function KitchenSet({ recipeId, environment, burner, steam, fried, sauce, wide }: { recipeId?: string; environment: Texture; burner: FrontBurner; steam?: boolean; fried?: boolean; sauce?: boolean; wide?: boolean }) {
  const textures = useMemo(() => createKitchenTextures(), []);
  const materials = useMemo(() => createKitchenMaterials(textures, environment), [textures, environment]);
  useEffect(() => () => disposeKitchenResources(textures, materials), [textures, materials]);

  return (
    <group>
      <Room materials={materials} />
      <CabinetRun materials={materials} width={7.9} doors={9} position={[0, 0, -2.59]} />
      <ContactShadow materials={materials} position={[0, 0.006, -2.25]} scale={[7.2, 1.5, 1]} />

      <group position={[0, 0, -0.2]} scale={[0.85, 1, 0.85]}>
        <CookingStation materials={materials} burner={burner} wide={wide} />
      </group>
      {burner === 'guanciale' ? (
        <group position={[KITCHEN_BURNER.x, KITCHEN_BURNER.top, KITCHEN_BURNER.z]}>
          <GuancialePan />
          <group position={[0, 0.05, 0]} scale={0.55}><Steam /></group>
        </group>
      ) : null}
      {/* From the pan of his film. */}
      {steam ? <group position={[KITCHEN_BURNER.x, KITCHEN_BURNER.top + 0.07, KITCHEN_BURNER.z + 0.05]} scale={1.2}><Steam strong /></group> : null}
      {burner === 'guanciale' ? (
        <>
          {/* Under the bowl of his film. */}
          <ContactShadow materials={materials} position={[KITCHEN_ASIDE.x - 0.012, 0.98, KITCHEN_BOWL.z - 0.04]} scale={[0.42, 0.3, 1]} />
          <ContactShadow materials={materials} position={[KITCHEN_ASIDE.x - 0.012, 0.981, KITCHEN_BOWL.z - 0.02]} scale={[0.2, 0.14, 1]} />
        </>
      ) : null}

      <CabinetRun materials={materials} width={2.68} doors={3} depth={1.05} position={[0, 0, -0.68]} />
      {recipeId === 'spaghetti-alla-carbonara' ? (
        <CarbonaraCounter materials={materials} aside={burner === 'guanciale'} fried={fried || burner === 'guanciale'} sauce={sauce} />
      ) : (
        <IslandIngredients materials={materials} recipeId={recipeId} />
      )}
      <ItalianTouches materials={materials} />
      <ContactShadow materials={materials} position={[0, 0.008, -0.68]} scale={[3.2, 2.1, 1]} />

      <group position={[-2.7, 0, 1.35]} rotation={[0, 0.08, 0]}>
        <CabinetRun materials={materials} width={1.6} doors={2} position={[0, 0, 0]} />
        <ContactShadow materials={materials} position={[0, 0.008, 0]} scale={[2.3, 1.65, 1]} />
      </group>
      <PreparationDetails materials={materials} />
      <SinkAndTable materials={materials} />
    </group>
  );
}
