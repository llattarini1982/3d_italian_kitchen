import { useFrame, useThree } from '@react-three/fiber';
import { useRef, type RefObject } from 'react';
import type { Group } from 'three';

import { HOLOGRAM_LOOK, LUCA_AVATAR, type ChefPose, type HologramClip } from '@/hologram/config';

import { LucaAvatar } from './LucaAvatar';
import { ProjectionBase } from './ProjectionBase';
import { VideoHologram, type ChefScreenRect } from './VideoHologram';

/**
 * Camera target, held in a ref and mutated in place by touch gestures and the Rotate / Zoom buttons.
 * The rig eases toward it every frame, so changing it never re-renders React.
 */
export type Orbit = { azimuth: number; height: number; distance: number };

export const ORBIT_LIMITS = {
  azimuth: [-1.25, 1.25],
  height: [1.0, 2.5],
  distance: [1.9, 4.2],
} as const;

export const DEFAULT_ORBIT: Orbit = { azimuth: 0.35, height: 1.55, distance: 3.2 };

export function clampOrbit(orbit: Orbit) {
  for (const key of ['azimuth', 'height', 'distance'] as const) {
    const [min, max] = ORBIT_LIMITS[key];
    orbit[key] = Math.min(max, Math.max(min, orbit[key]));
  }
}

function CameraRig({ orbitRef }: { orbitRef: RefObject<Orbit> }) {
  const { camera } = useThree();
  const current = useRef({ ...DEFAULT_ORBIT });

  useFrame((_, delta) => {
    const orbit = orbitRef.current;
    // Frame-rate independent easing toward the target.
    const ease = 1 - Math.exp(-delta * 7);
    const c = current.current;
    c.azimuth += (orbit.azimuth - c.azimuth) * ease;
    c.height += (orbit.height - c.height) * ease;
    c.distance += (orbit.distance - c.distance) * ease;
    camera.position.set(Math.sin(c.azimuth) * c.distance, c.height, Math.cos(c.azimuth) * c.distance);
    camera.lookAt(0, 1.2, 0);
  });

  return null;
}

const WOOD = '#6b422c';
const WOOD_DARK = '#4f3021';
const MARBLE = '#f1ede7';
const COPPER = '#b87333';

function Marble(props: { position: [number, number, number]; size: [number, number, number] }) {
  return (
    <mesh position={props.position}>
      <boxGeometry args={props.size} />
      <meshStandardMaterial color={MARBLE} roughness={0.18} metalness={0.05} />
    </mesh>
  );
}

function Steam() {
  const group = useRef<Group>(null);
  useFrame(({ clock }) => {
    group.current?.children.forEach((puff, index) => {
      const phase = (clock.getElapsedTime() * 0.35 + index / 3) % 1;
      puff.position.set(Math.sin(phase * 6 + index) * 0.04, phase * 0.5, 0);
      puff.scale.setScalar(0.5 + phase);
      (puff as unknown as { material: { opacity: number } }).material.opacity = 0.22 * (1 - phase);
    });
  });
  return (
    <group ref={group}>
      {[0, 1, 2].map((index) => (
        <mesh key={index}>
          <sphereGeometry args={[0.06, 10, 8]} />
          <meshBasicMaterial color="#ffffff" transparent depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

function Pendant({ x }: { x: number }) {
  return (
    <group position={[x, 0, 0.6]}>
      <mesh position={[0, 2.75, 0]}>
        <cylinderGeometry args={[0.006, 0.006, 0.7, 6]} />
        <meshStandardMaterial color="#1c1512" />
      </mesh>
      <mesh position={[0, 2.34, 0]}>
        <coneGeometry args={[0.17, 0.16, 20, 1, true]} />
        <meshStandardMaterial color={COPPER} metalness={0.7} roughness={0.35} side={2} />
      </mesh>
      <mesh position={[0, 2.28, 0]}>
        <sphereGeometry args={[0.04, 12, 10]} />
        <meshBasicMaterial color="#ffd9a0" />
      </mesh>
      <pointLight position={[0, 2.2, 0]} intensity={5} distance={6} color="#ffb872" />
    </group>
  );
}

function KitchenSet() {
  return (
    <group>
      {/* Terracotta floor with tile joints. */}
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[10, 10]} />
        <meshStandardMaterial color="#a4573a" roughness={0.85} />
      </mesh>
      <gridHelper args={[10, 20, '#7d4029', '#7d4029']} position={[0, 0.003, 0]} />

      {/* Plaster walls and a ceiling beam. */}
      <mesh position={[0, 1.5, -2.2]}>
        <boxGeometry args={[7, 3, 0.12]} />
        <meshStandardMaterial color="#d9c3a3" roughness={0.95} />
      </mesh>
      {[-3.5, 3.5].map((x) => (
        <mesh key={x} position={[x, 1.5, 0.6]}>
          <boxGeometry args={[0.12, 3, 5.6]} />
          <meshStandardMaterial color="#cfb896" roughness={0.95} />
        </mesh>
      ))}
      <mesh position={[0, 2.92, 0.2]}>
        <boxGeometry args={[7, 0.16, 0.2]} />
        <meshStandardMaterial color={WOOD_DARK} roughness={0.8} />
      </mesh>

      {/* Back run: cabinets, marble top, tiled backsplash. */}
      <mesh position={[0, 0.45, -1.75]}>
        <boxGeometry args={[4.6, 0.9, 0.7]} />
        <meshStandardMaterial color={WOOD} roughness={0.7} />
      </mesh>
      <Marble position={[0, 0.93, -1.75]} size={[4.7, 0.06, 0.76]} />
      <mesh position={[0, 1.32, -2.13]}>
        <boxGeometry args={[4.7, 0.7, 0.02]} />
        <meshStandardMaterial color="#f6efe2" roughness={0.25} />
      </mesh>

      {/* Stove, simmering copper pot and hood. */}
      <group position={[-1.1, 0, -1.75]}>
        <mesh position={[0, 0.47, 0.02]}>
          <boxGeometry args={[0.9, 0.94, 0.74]} />
          <meshStandardMaterial color="#2b2623" metalness={0.5} roughness={0.45} />
        </mesh>
        {[-0.2, 0.2].map((x) => (
          <mesh key={x} position={[x, 0.965, 0.05]} rotation={[-Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.12, 0.012, 8, 24]} />
            <meshStandardMaterial color="#141110" />
          </mesh>
        ))}
        <mesh position={[-0.2, 0.965, 0.05]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.09, 20]} />
          <meshBasicMaterial color="#ff7a2e" />
        </mesh>
        <mesh position={[-0.2, 1.08, 0.05]}>
          <cylinderGeometry args={[0.17, 0.15, 0.22, 24]} />
          <meshStandardMaterial color={COPPER} metalness={0.75} roughness={0.3} />
        </mesh>
        {[-0.19, 0.19].map((x) => (
          <mesh key={x} position={[-0.2 + x, 1.15, 0.05]} rotation={[0, 0, Math.PI / 2]}>
            <torusGeometry args={[0.035, 0.009, 6, 12]} />
            <meshStandardMaterial color="#8a5626" metalness={0.7} roughness={0.4} />
          </mesh>
        ))}
        <group position={[-0.2, 1.22, 0.05]}>
          <Steam />
        </group>
        <mesh position={[0, 2.05, -0.1]}>
          <boxGeometry args={[0.95, 0.5, 0.5]} />
          <meshStandardMaterial color={COPPER} metalness={0.7} roughness={0.4} />
        </mesh>
      </group>

      {/* Shelf with jars and an olive oil bottle. */}
      <mesh position={[1.3, 1.75, -2.02]}>
        <boxGeometry args={[1.6, 0.05, 0.26]} />
        <meshStandardMaterial color={WOOD_DARK} roughness={0.8} />
      </mesh>
      {[
        [0.75, '#cfc6b8', 0.2],
        [1.05, '#b9442f', 0.24],
        [1.35, '#e8c36a', 0.18],
      ].map(([x, color, height]) => (
        <mesh key={x} position={[x as number, 1.775 + (height as number) / 2, -2.02]}>
          <cylinderGeometry args={[0.07, 0.07, height as number, 14]} />
          <meshStandardMaterial color={color as string} roughness={0.4} />
        </mesh>
      ))}
      <mesh position={[1.75, 1.93, -2.02]}>
        <cylinderGeometry args={[0.035, 0.05, 0.32, 12]} />
        <meshStandardMaterial color="#6f8a3a" roughness={0.2} transparent opacity={0.85} />
      </mesh>

      {/* Island with a marble top: the chef stands behind it. */}
      <mesh position={[0, 0.44, 0.75]}>
        <boxGeometry args={[2.3, 0.88, 0.85]} />
        <meshStandardMaterial color={WOOD_DARK} roughness={0.7} />
      </mesh>
      <Marble position={[0, 0.92, 0.75]} size={[2.5, 0.08, 1.0]} />
      {/* Board, dough, rolling pin, tomatoes. */}
      <mesh position={[0.1, 0.975, 0.7]}>
        <boxGeometry args={[0.7, 0.025, 0.45]} />
        <meshStandardMaterial color="#b98a55" roughness={0.75} />
      </mesh>
      <mesh position={[0, 1.02, 0.68]} scale={[1.3, 0.45, 1]}>
        <sphereGeometry args={[0.13, 18, 12]} />
        <meshStandardMaterial color="#f0d48a" roughness={0.9} />
      </mesh>
      <mesh position={[0.3, 1.015, 0.82]} rotation={[0, 0.5, Math.PI / 2]}>
        <cylinderGeometry args={[0.028, 0.028, 0.42, 12]} />
        <meshStandardMaterial color="#c9a26b" roughness={0.6} />
      </mesh>
      <mesh position={[-0.8, 0.99, 0.8]}>
        <cylinderGeometry args={[0.16, 0.1, 0.07, 20]} />
        <meshStandardMaterial color="#e9e2d6" roughness={0.4} />
      </mesh>
      {[
        [-0.85, 0.8],
        [-0.76, 0.84],
        [-0.8, 0.74],
      ].map(([x, z]) => (
        <mesh key={x} position={[x, 1.05, z]}>
          <sphereGeometry args={[0.05, 12, 10]} />
          <meshStandardMaterial color="#c8321f" roughness={0.35} />
        </mesh>
      ))}

      <Pendant x={-0.7} />
      <Pendant x={0.7} />
    </group>
  );
}

export function KitchenScene({
  orbitRef,
  hologram,
  clip,
  onVideoUnavailable,
  onChefScreenRect,
  recipeId,
  stepNumber,
  pose = 'pasta',
}: {
  /** Camera target, see Orbit. */
  orbitRef: RefObject<Orbit>;
  /** Which hologram stands in the kitchen. */
  hologram: 'avatar' | 'video';
  /** Green-screen clip for the video hologram. */
  clip: HologramClip;
  /** The clip could not be keyed in the scene (web only); show the overlay fallback instead. */
  onVideoUnavailable?: () => void;
  /** Native only: where the chef stands on screen, for the video overlay. */
  onChefScreenRect?: (rect: ChefScreenRect) => void;
  recipeId?: string;
  /** 1-based recipe step, drives the avatar animation. */
  stepNumber: number;
  pose?: ChefPose;
}) {
  return (
    <>
      <color attach="background" args={['#1d130d']} />
      <ambientLight intensity={0.4} color="#ffe9d1" />
      <directionalLight position={[2.5, 4, 3]} intensity={0.6} color="#ffe1c2" />
      <CameraRig orbitRef={orbitRef} />
      <KitchenSet />
      <group position={[0, 0, 0.05]}>
        <ProjectionBase />
        <pointLight position={[0, 1.3, 0.3]} intensity={2} color={HOLOGRAM_LOOK.color} distance={4} />
        {hologram === 'avatar' && LUCA_AVATAR.model ? (
          <LucaAvatar recipeId={recipeId} stepNumber={stepNumber} pose={pose} />
        ) : (
          <VideoHologram clip={clip} onUnavailable={onVideoUnavailable} onScreenRect={onChefScreenRect} />
        )}
      </group>
    </>
  );
}
