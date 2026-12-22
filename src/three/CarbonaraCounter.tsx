import { useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { CylinderGeometry, ExtrudeGeometry, LatheGeometry, Shape, SphereGeometry, Vector2 } from 'three';

import { mergeAll } from './kitchenGeometry';
import { seededRandom, type KitchenMaterials } from './kitchenMaterials';

type Vec3 = [number, number, number];

/** A hollow bowl standing on y = 0, open at the top. */
function bowl(radius: number, height: number, foot: number, wall: number) {
  const profile = [
    [0, 0], [foot, 0], [radius * 0.92, height * 0.4], [radius, height],
    [radius - wall, height], [radius * 0.9 - wall, height * 0.45], [foot * 0.8, wall], [0, wall],
  ];
  return new LatheGeometry(profile.map(([x, y]) => new Vector2(x, y)), 28);
}

/** Dry spaghetti: a loose heap of sticks lying across the plate, fanned a little. */
function spaghetti() {
  const random = seededRandom(41);
  return mergeAll(
    Array.from({ length: 70 }, () => {
      const across = (random() + random() - 1) * 0.09;
      const heap = 0.065 * (1 - Math.abs(across) / 0.09);
      return new CylinderGeometry(0.004, 0.004, 0.27, 5)
        .rotateX(Math.PI / 2)
        .rotateY(across * 1.6 + (random() - 0.5) * 0.16)
        .translate(across, 0.02 + random() * heap, (random() - 0.5) * 0.03)
        .rotateY(1.05);
    }),
  );
}

/** Eggs heaped in the bowl: a ring of five with two on top. */
function eggs() {
  const spots: Vec3[] = [0, 1, 2, 3, 4].map((i) => [Math.cos(i * 1.257 + 0.3) * 0.062, 0.115, Math.sin(i * 1.257 + 0.3) * 0.062]);
  spots.push([-0.022, 0.165, 0.005], [0.036, 0.16, -0.015]);
  return mergeAll(
    spots.map(([x, y, z], i) => new SphereGeometry(0.036, 16, 12).scale(1.25, 1, 1).rotateY(i * 1.1).translate(x, y, z)),
  );
}

/** Peppercorns: a pile in the mortar and a few loose ones in front of it. */
function peppercorns() {
  const random = seededRandom(7);
  return mergeAll(
    Array.from({ length: 60 }, (_, i) => {
      const loose = i >= 45;
      const angle = random() * Math.PI * 2;
      const reach = Math.sqrt(random()) * (loose ? 0.05 : 0.075);
      const y = loose ? 0.006 : 0.1 + random() * 0.012;
      return new SphereGeometry(0.0065, 6, 5).translate(Math.cos(angle) * reach, y, Math.sin(angle) * reach * (loose ? 0.4 : 1) + (loose ? 0.16 : 0));
    }),
  );
}

/** The tall pecorino wedge, standing on its short side. */
function pecorino() {
  const side = new Shape();
  side.moveTo(-0.07, 0);
  side.lineTo(0.065, 0);
  side.lineTo(0.05, 0.25);
  side.lineTo(0.035, 0.25);
  return new ExtrudeGeometry(side, { depth: 0.07, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2 });
}

/** One cut of guanciale: cured crust around, marbled face towards the camera. */
function Cut({ materials, position, rotation, size }: { materials: KitchenMaterials; position: Vec3; rotation: Vec3; size: Vec3 }) {
  return (
    <group position={position} rotation={rotation} scale={size}>
      {/* The crust is a touch wider, so it shows as a dark rim. The quarter turn lays the pink streak flat. */}
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, -0.03]} material={materials.pepperCrust} castShadow receiveShadow>
        <cylinderGeometry args={[0.55, 0.55, 1, 28]} />
      </mesh>
      <mesh rotation={[Math.PI / 2, Math.PI / 2, 0]} material={materials.guanciale} receiveShadow>
        <cylinderGeometry args={[0.5, 0.5, 1, 28]} />
      </mesh>
    </group>
  );
}

function Slate({ x, radius }: { x: number; radius: number }) {
  return (
    <mesh position={[x, 0.006, 0]} castShadow receiveShadow>
      <cylinderGeometry args={[radius, radius, 0.012, 36]} />
      <meshStandardMaterial color="#2b2c2f" roughness={0.85} />
    </mesh>
  );
}

/** The Carbonara mise en place, left to right: board, pepper, eggs, guanciale, pecorino, spaghetti. */
export function CarbonaraCounter({ materials }: { materials: KitchenMaterials }) {
  // Phones see a narrower stretch of counter, with the Rotate/Zoom buttons over its right end.
  const narrow = useThree(({ size }) => size.width / size.height < 0.8);
  const shapes = useMemo(
    () => ({
      mortar: bowl(0.11, 0.14, 0.075, 0.018),
      eggBowl: bowl(0.115, 0.11, 0.06, 0.007),
      spaghetti: spaghetti(),
      eggs: eggs(),
      peppercorns: peppercorns(),
      pecorino: pecorino(),
    }),
    [],
  );
  useEffect(() => () => Object.values(shapes).forEach((shape) => shape.dispose()), [shapes]);

  return (
    <group position={[narrow ? -0.05 : 0, 0.978, -0.55]} scale={narrow ? 0.8 : 1}>
      <mesh position={[-0.86, 0.016, 0]} rotation={[0, 0.06, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.44, 0.032, 0.36]} />
        <meshStandardMaterial color="#d3a566" roughness={0.7} />
      </mesh>

      <group position={[-0.5, 0, 0]}>
        <mesh geometry={shapes.mortar} castShadow receiveShadow>
          <meshStandardMaterial color="#55575b" roughness={0.9} />
        </mesh>
        <mesh position={[-0.035, 0.165, -0.01]} rotation={[0.15, 0, 0.6]} castShadow>
          <cylinderGeometry args={[0.016, 0.027, 0.2, 14]} />
          <meshStandardMaterial color="#6b6d72" roughness={0.85} />
        </mesh>
        <mesh geometry={shapes.peppercorns}>
          <meshStandardMaterial color="#1f1712" roughness={0.8} />
        </mesh>
      </group>

      <group position={[-0.23, 0, 0.02]}>
        <mesh geometry={shapes.eggBowl} castShadow receiveShadow>
          <meshStandardMaterial color="#1c1c1e" roughness={0.45} />
        </mesh>
        <mesh geometry={shapes.eggs} castShadow receiveShadow>
          <meshStandardMaterial color="#f4efe6" roughness={0.5} />
        </mesh>
      </group>

      <Slate x={0.13} radius={0.2} />
      <Cut materials={materials} position={[0.13, 0.055, -0.03]} rotation={[0, 0.05, 0]} size={[0.36, 0.085, 0.2]} />
      <Cut materials={materials} position={[0.06, 0.135, -0.02]} rotation={[-0.35, 0.15, 0.08]} size={[0.19, 0.095, 0.1]} />
      <Cut materials={materials} position={[0.215, 0.125, 0.02]} rotation={[-0.35, -0.2, -0.06]} size={[0.18, 0.1, 0.09]} />

      <Slate x={0.54} radius={0.18} />
      <mesh geometry={shapes.pecorino} position={[0.5, 0.012, -0.04]} rotation={[0, 0.2, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#efdfa6" roughness={0.7} />
      </mesh>
      <mesh position={[0.62, 0.055, -0.03]} rotation={[0, -0.3, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.1, 0.085, 0.09]} />
        <meshStandardMaterial color="#f1e4b4" roughness={0.7} />
      </mesh>

      {/* On a phone the plate sits on the board. */}
      <group position={narrow ? [-0.86, 0.032, 0.01] : [0.89, 0, 0.01]} rotation={[0, narrow ? 0.06 : -0.12, 0]}>
        <mesh position={[0, 0.008, 0]} material={materials.ceramic} castShadow receiveShadow>
          <boxGeometry args={[0.32, 0.016, 0.21]} />
        </mesh>
        <mesh geometry={shapes.spaghetti} castShadow receiveShadow>
          <meshStandardMaterial color="#dba94a" roughness={0.55} />
        </mesh>
      </group>
    </group>
  );
}
