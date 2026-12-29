import { useThree } from '@react-three/fiber';
import { useEffect, useMemo, type ReactNode } from 'react';
import {
  BoxGeometry,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  ExtrudeGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  Shape,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

import { KITCHEN_ASIDE, KITCHEN_BOWL } from '@/hologram/config';

import { ContactShadow } from './ContactShadow';
import { mergeAll } from './kitchenGeometry';
import { seededRandom, type KitchenMaterials } from './kitchenMaterials';
import { PepperPouch } from './PepperPouch';

type Vec3 = [number, number, number];

/** A hollow bowl standing on y = 0, open at the top. */
function bowl(radius: number, height: number, foot: number, wall: number) {
  const profile = [
    [0, 0], [foot, 0], [radius * 0.92, height * 0.4], [radius, height],
    [radius - wall, height], [radius * 0.9 - wall, height * 0.45], [foot * 0.8, wall], [0, wall],
  ];
  return new LatheGeometry(profile.map(([x, y]) => new Vector2(x, y)), 36);
}

/** The steel bowl of his films (steps 4 and 5): their outline, turned into a hollow bowl. */
function steelBowl(radius: number, height: number) {
  const wall = [
    [0, 0], [0.2, 0], [0.3, 0.027], [0.46, 0.091], [0.58, 0.156], [0.68, 0.22], [0.78, 0.285], [0.85, 0.35],
    [0.91, 0.47], [0.947, 0.6], [0.965, 0.73], [0.976, 0.955], [1, 0.965], [1, 1],
  ];
  const inside = wall.slice(1, -2).reverse().map(([x, y]) => [x - 0.02, Math.max(y, 0.02)]);
  return new LatheGeometry([...wall, ...inside, [0, 0.02]].map(([x, y]) => new Vector2(x * radius, y * height)), 48);
}

/** Black pepper on the cream of eggs and pecorino. */
function pepperSpecks(radius: number) {
  const random = seededRandom(23);
  return mergeAll(
    Array.from({ length: 70 }, () => {
      const angle = random() * Math.PI * 2;
      const reach = Math.sqrt(random()) * radius;
      return new SphereGeometry(0.0009 + random() * 0.0012, 5, 4).scale(1, 0.4, 1).translate(Math.cos(angle) * reach, 0, Math.sin(angle) * reach);
    }),
  );
}

/** A shallow, hand-thrown plate with a raised rim rather than a rectangular tray. */
function plate(radius: number) {
  const profile = [
    [0, 0], [radius * 0.55, 0], [radius * 0.62, 0.005], [radius * 0.92, 0.014],
    [radius, 0.027], [radius * 0.97, 0.032], [radius * 0.89, 0.022], [radius * 0.58, 0.012], [0, 0.012],
  ];
  return new LatheGeometry(profile.map(([x, y]) => new Vector2(x, y)), 48);
}

function tint(geometry: BufferGeometry, color: Color) {
  const colors = new Float32Array(geometry.attributes.position.count * 3);
  for (let index = 0; index < geometry.attributes.position.count; index += 1) {
    color.toArray(colors, index * 3);
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return geometry;
}

/** Dry spaghetti: individual golden strands with small bends, heights and lengths. */
function spaghetti() {
  const random = seededRandom(41);
  return mergeAll(
    Array.from({ length: 62 }, (_, index) => {
      const across = (random() + random() - 1) * 0.085;
      const heap = 0.045 * (1 - Math.abs(across) / 0.085);
      const length = 0.255 + random() * 0.035;
      const bend = (random() - 0.5) * 0.012;
      const lift = 0.018 + random() * 0.016 + heap;
      const points = Array.from({ length: 5 }, (_, pointIndex) => {
        const t = pointIndex / 4;
        return new Vector3(
          across + Math.sin(t * Math.PI) * bend,
          lift + Math.sin(t * Math.PI) * (0.002 + random() * 0.003),
          (t - 0.5) * length + Math.sin(t * Math.PI * 2 + index) * 0.0015,
        );
      });
      const strand = new TubeGeometry(new CatmullRomCurve3(points), 9, 0.0025 + random() * 0.0007, 5, false);
      const color = new Color().setHSL(0.105 + random() * 0.018, 0.62 + random() * 0.12, 0.44 + random() * 0.1);
      return tint(strand, color).rotateY(1.05 + (random() - 0.5) * 0.12);
    }),
  );
}

/** Seven subtly different ovoid eggs, nestled together in the bowl. */
function eggs() {
  const random = seededRandom(83);
  const spots: Vec3[] = [0, 1, 2, 3, 4].map((i) => [Math.cos(i * 1.257 + 0.3) * 0.061, 0.108, Math.sin(i * 1.257 + 0.3) * 0.061]);
  spots.push([-0.023, 0.153, 0.005], [0.034, 0.15, -0.016]);
  return mergeAll(
    spots.map(([x, y, z], index) => {
      const egg = new SphereGeometry(1, 18, 14);
      const positions = egg.attributes.position;
      for (let vertex = 0; vertex < positions.count; vertex += 1) {
        const py = positions.getY(vertex);
        const taper = 1 - Math.max(0, py) * 0.2 + Math.max(0, -py) * 0.035;
        positions.setXYZ(vertex, positions.getX(vertex) * taper, py, positions.getZ(vertex) * taper);
      }
      const width = 0.029 + random() * 0.004;
      const height = 0.041 + random() * 0.005;
      egg.scale(width, height, width * (0.94 + random() * 0.08));
      egg.rotateZ((random() - 0.5) * 0.32);
      egg.rotateX((random() - 0.5) * 0.24);
      egg.translate(x, y, z);
      return tint(egg, new Color().setHSL(0.095 + random() * 0.025, 0.2 + random() * 0.16, 0.8 + random() * 0.1));
    }),
  );
}

/** Irregular, dimpled peppercorns in the mortar and scattered beside it. */
function peppercorns() {
  const random = seededRandom(7);
  return mergeAll(
    Array.from({ length: 64 }, (_, index) => {
      const loose = index >= 46;
      const angle = random() * Math.PI * 2;
      const reach = Math.sqrt(random()) * (loose ? 0.052 : 0.073);
      const radius = 0.0055 + random() * 0.0018;
      const corn = new SphereGeometry(radius, 8, 6);
      const positions = corn.attributes.position;
      for (let vertex = 0; vertex < positions.count; vertex += 1) {
        const x = positions.getX(vertex);
        const y = positions.getY(vertex);
        const z = positions.getZ(vertex);
        const dimple = 1 + Math.sin(x * 710 + index) * Math.cos(y * 630 - z * 540) * 0.09;
        positions.setXYZ(vertex, x * dimple, y * dimple, z * dimple);
      }
      corn.translate(
        Math.cos(angle) * reach,
        loose ? radius : 0.121 + random() * 0.013,
        Math.sin(angle) * reach * (loose ? 0.42 : 1) + (loose ? 0.16 : 0),
      );
      return tint(corn, new Color().setHSL(0.065 + random() * 0.025, 0.2 + random() * 0.18, 0.075 + random() * 0.065));
    }),
  );
}

/** A rounded, slightly irregular cut face; caps use meat and the sides use pepper crust. */
function guancialeCut() {
  const points = Array.from({ length: 24 }, (_, index) => {
    const angle = (index / 24) * Math.PI * 2;
    const cosine = Math.cos(angle);
    const sine = Math.sin(angle);
    const organic = 1 + Math.sin(angle * 3 + 0.4) * 0.025 + Math.sin(angle * 5) * 0.015;
    return new Vector2(
      Math.sign(cosine) * Math.pow(Math.abs(cosine), 0.52) * 0.5 * organic,
      Math.sign(sine) * Math.pow(Math.abs(sine), 0.62) * 0.5 * organic,
    );
  });
  const shape = new Shape();
  shape.moveTo(points[0].x, points[0].y);
  shape.splineThru([...points.slice(1), points[0]]);
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, {
    depth: 1,
    bevelEnabled: true,
    bevelSize: 0.025,
    bevelThickness: 0.025,
    bevelSegments: 2,
    curveSegments: 4,
  });
  geometry.translate(0, 0, -0.5);
  const positions = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  for (let index = 0; index < positions.count; index += 1) {
    uv.setXY(index, positions.getX(index) + 0.5, positions.getY(index) + 0.5);
  }
  return geometry;
}

/** A camera-readable triangular cheese wedge with a separate curved rind band. */
function pecorinoWedge(rind = false) {
  const shape = new Shape();
  if (rind) {
    shape.moveTo(-0.108, -0.073);
    shape.quadraticCurveTo(0, -0.127, 0.108, -0.073);
    shape.lineTo(0.099, -0.067);
    shape.quadraticCurveTo(0, -0.109, -0.099, -0.067);
  } else {
    shape.moveTo(0, 0.105);
    shape.lineTo(-0.105, -0.07);
    shape.quadraticCurveTo(0, -0.12, 0.105, -0.07);
    shape.lineTo(0, 0.105);
  }
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, {
    depth: rind ? 0.119 : 0.115,
    bevelEnabled: true,
    bevelSize: 0.0025,
    bevelThickness: 0.0025,
    bevelSegments: 2,
    curveSegments: 16,
  });
  geometry.translate(0, 0, rind ? -0.0595 : -0.0575);
  const positions = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  for (let index = 0; index < positions.count; index += 1) {
    uv.setXY(index, positions.getX(index) / 0.22 + 0.5, positions.getY(index) / 0.23 + 0.5);
  }
  return geometry;
}

/** Fine cheese shavings and a few curls beside the wedge. */
function gratedPecorino() {
  const random = seededRandom(109);
  return mergeAll(
    Array.from({ length: 30 }, (_, index) => {
      const angle = random() * Math.PI * 2;
      const reach = Math.sqrt(random()) * 0.052;
      const x = Math.cos(angle) * reach;
      const y = 0.003 + (1 - reach / 0.052) * 0.014 + random() * 0.006;
      const z = Math.sin(angle) * reach * 0.68;
      if (index < 8) {
        return new TorusGeometry(0.006 + random() * 0.004, 0.0014, 4, 9, Math.PI * (0.9 + random() * 0.7))
          .rotateX(Math.PI / 2 + (random() - 0.5) * 0.5)
          .rotateY(angle)
          .translate(x, y, z);
      }
      return new BoxGeometry(0.005 + random() * 0.007, 0.002, 0.015 + random() * 0.022)
        .rotateX((random() - 0.5) * 0.35)
        .rotateY(angle)
        .rotateZ((random() - 0.5) * 0.25)
        .translate(x, y, z);
    }),
  );
}

function pestle() {
  const profile = [
    [0, 0], [0.018, 0], [0.027, 0.014], [0.025, 0.04], [0.015, 0.145],
    [0.017, 0.185], [0.012, 0.205], [0, 0.21],
  ];
  return new LatheGeometry(profile.map(([x, y]) => new Vector2(x, y)), 24);
}

/** One cut of guanciale: fatty marbling on the faces and cracked pepper around the edge. */
function Cut({
  geometry,
  materials,
  position,
  rotation = [0, 0, 0],
  size,
}: {
  geometry: BufferGeometry;
  materials: KitchenMaterials;
  position: Vec3;
  rotation?: Vec3;
  size: Vec3;
}) {
  return (
    <mesh
      geometry={geometry}
      position={position}
      rotation={rotation}
      scale={size}
      material={[materials.guanciale, materials.pepperCrust]}
      castShadow
      receiveShadow
    />
  );
}

function Slate({ radius }: { radius: number }) {
  return (
    <mesh position={[0, 0.006, 0]} castShadow receiveShadow>
      <cylinderGeometry args={[radius, radius, 0.012, 40]} />
      <meshStandardMaterial color="#79533a" roughness={0.72} />
    </mesh>
  );
}

type Spot = 'board' | 'pepper' | 'eggs' | 'guanciale' | 'pecorino' | 'spaghetti';

/** The flat plate of pasta lies in front of Luca, so his chopping board stays in view, and the tall things stand beside it. */
const ROW: Record<Spot, Vec3> = {
  pepper: [-0.88, 0, -0.46], eggs: [-0.61, 0, -0.44], guanciale: [-0.28, 0, -0.34],
  spaghetti: [0.13, 0, -0.32], pecorino: [0.54, 0, -0.46], board: [0.89, 0, -0.45],
};
/** Phones: the same, closer together. */
const PHONE: Record<Spot, Vec3> = {
  board: [0.035, 0, -0.29], pepper: [-0.36, 0, -0.6], eggs: [-0.17, 0, -0.58],
  guanciale: [-0.245, 0, -0.29], pecorino: [0.295, 0, -0.29], spaghetti: [0.035, 0.02, -0.28],
};
/** Phones, while he works at the left of the pan: nothing tall in front of his bowl. */
const PHONE_FRIED = { ...PHONE, pepper: [-0.5, 0, -0.32], eggs: [-0.25, 0, -0.29] } satisfies Record<Spot, Vec3>;
/** The bowl with the sauce: the size it has in his films, and where they leave it. */
const SAUCE = { radius: 0.098, height: 0.142, level: 0.12 };

/** Close to life size, and low enough to leave Luca's hands in view. */
const SCALE = { row: 0.8, phone: 0.62 };

/** The Carbonara mise en place, left to right: pepper, eggs, guanciale, spaghetti, pecorino, board. `aside`: he works at the left of the pan. `fried`: the guanciale is off the worktop. `sauce`: the bowl with the eggs and pecorino waits where he mixed them. */
export function CarbonaraCounter({ materials, aside, fried, sauce }: { materials: KitchenMaterials; aside?: boolean; fried?: boolean; sauce?: boolean }) {
  const narrow = useThree(({ size }) => size.width / size.height < 0.8);
  const shapes = useMemo(
    () => ({
      board: new RoundedBoxGeometry(0.44, 0.032, 0.36, 3, 0.016),
      mortar: bowl(0.11, 0.14, 0.075, 0.018),
      pestle: pestle(),
      eggBowl: bowl(0.115, 0.11, 0.06, 0.007),
      plate: plate(0.18),
      spaghetti: spaghetti(),
      eggs: eggs(),
      peppercorns: peppercorns(),
      cut: guancialeCut(),
      pecorino: pecorinoWedge(),
      rind: pecorinoWedge(true),
      grated: gratedPecorino(),
      steel: steelBowl(SAUCE.radius, SAUCE.height),
      specks: pepperSpecks(SAUCE.radius * 0.93),
    }),
    [],
  );
  useEffect(() => () => Object.values(shapes).forEach((shape) => shape.dispose()), [shapes]);

  const spots: Record<Spot, Vec3> = !narrow ? ROW : aside || sauce ? PHONE_FRIED : PHONE;
  const spot = (name: Spot, shadow: number, children: ReactNode) => (
    <group position={spots[name]} scale={narrow ? SCALE.phone : SCALE.row}>
      {shadow ? <ContactShadow materials={materials} position={[0, 0.002, 0]} scale={[shadow, shadow * 0.9, 1]} /> : null}
      {children}
    </group>
  );

  return (
    <group position={[0, 0.978, 0]}>
      {sauce ? (
        <group position={[KITCHEN_ASIDE.x, 0.002, KITCHEN_BOWL.z - 0.03]}>
          <ContactShadow materials={materials} position={[0, 0.001, 0.01]} scale={[0.36, 0.28, 1]} />
          <mesh geometry={shapes.steel} castShadow receiveShadow>
            <meshStandardMaterial color="#b9b7b1" roughness={0.36} metalness={1} />
          </mesh>
          <mesh position={[0, SAUCE.level, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <circleGeometry args={[SAUCE.radius * 0.955, 40]} />
            <meshPhysicalMaterial color="#ecd185" roughness={0.45} clearcoat={0.35} />
          </mesh>
          <mesh geometry={shapes.specks} position={[0, SAUCE.level + 0.0006, 0]}>
            <meshStandardMaterial color="#2b211a" roughness={0.9} />
          </mesh>
        </group>
      ) : null}

      {spot('board', 0.66, (
        <>
          <mesh geometry={shapes.board} position={[0, 0.016, 0]} rotation={[0, 0.06, 0]} material={materials.board} castShadow receiveShadow />
          {!narrow && !fried ? (
            <>
              <Cut geometry={shapes.cut} materials={materials} position={[-0.05, 0.061, 0.035]} rotation={[0, 0.2, 0]} size={[0.095, 0.057, 0.075]} />
              <Cut geometry={shapes.cut} materials={materials} position={[0.07, 0.058, -0.035]} rotation={[0, -0.22, 0.04]} size={[0.085, 0.052, 0.07]} />
            </>
          ) : null}
        </>
      ))}

      {spot('pepper', 0.34, (
        <>
          <mesh geometry={shapes.mortar} material={materials.mortar} castShadow receiveShadow />
          <mesh geometry={shapes.pestle} material={materials.mortar} position={[-0.055, 0.055, -0.01]} rotation={[0.15, 0, 0.55]} castShadow />
          <mesh geometry={shapes.peppercorns} castShadow receiveShadow>
            <meshStandardMaterial color="#ffffff" vertexColors roughness={0.8} />
          </mesh>
          <PepperPouch />
        </>
      ))}

      {spot('eggs', 0.34, (
        <>
          <mesh geometry={shapes.eggBowl} castShadow receiveShadow>
            <meshPhysicalMaterial color="#ac7948" roughness={0.4} clearcoat={0.7} clearcoatRoughness={0.15} />
          </mesh>
          <mesh geometry={shapes.eggs} material={materials.eggShell} castShadow receiveShadow />
        </>
      ))}

      {fried ? null : spot('guanciale', 0.54, (
        <>
          <Slate radius={0.2} />
          <Cut geometry={shapes.cut} materials={materials} position={[0, 0.067, -0.03]} rotation={[0, 0.05, 0]} size={[0.34, 0.11, 0.2]} />
          <Cut geometry={shapes.cut} materials={materials} position={[-0.075, 0.143, -0.02]} rotation={[-0.28, 0.15, 0.08]} size={[0.19, 0.09, 0.075]} />
          <Cut geometry={shapes.cut} materials={materials} position={[0.085, 0.137, 0.02]} rotation={[-0.3, -0.2, -0.06]} size={[0.18, 0.09, 0.07]} />
        </>
      ))}

      {spot('pecorino', 0.5, (
        <>
          <Slate radius={0.18} />
          <group position={[-0.06, 0.114, -0.025]} rotation={[0, 0, -0.08]}>
            <mesh geometry={shapes.pecorino} material={materials.pecorino} castShadow receiveShadow />
            <mesh geometry={shapes.rind} material={materials.cheeseRind} castShadow receiveShadow />
          </group>
          <mesh geometry={shapes.grated} material={materials.pecorino} position={[0.095, 0.012, 0.065]} castShadow receiveShadow />
        </>
      ))}

      {/* On a phone the plate sits on the board. */}
      {spot('spaghetti', narrow ? 0 : 0.56, (
        <group rotation={[0, narrow ? 0.06 : -0.12, 0]}>
          <mesh geometry={shapes.plate} material={materials.ceramic} scale={[1.15, 1, 0.78]} castShadow receiveShadow />
          <mesh geometry={shapes.spaghetti} castShadow receiveShadow>
            <meshPhysicalMaterial color="#d8b67c" vertexColors roughness={0.5} clearcoat={0.15} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
