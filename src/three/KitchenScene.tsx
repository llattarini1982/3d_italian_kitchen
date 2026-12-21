import { useFrame, useThree } from '@react-three/fiber';
import { useRef, type RefObject } from 'react';
import type { Group } from 'three';

import { HOLOGRAM_LOOK, LUCA_AVATAR, type ChefPose, type HologramClip } from '@/hologram/config';

import { KitchenSet } from './KitchenSet';
import { LucaAvatar } from './LucaAvatar';
import { ProjectionBase } from './ProjectionBase';
import { VideoHologram, type ChefScreenRect } from './VideoHologram';

/** Camera target, mutated by gestures and the view controls without re-rendering React. */
export type Orbit = { azimuth: number; height: number; distance: number };

export const ORBIT_LIMITS = {
  azimuth: [-0.78, 0.78],
  height: [1.05, 2.55],
  distance: [2.2, 6.2],
} as const;

/** Luca stands behind the island (its counter spans z -1.1 to -0.26). Native mirror: VideoHologram.tsx. */
const CHEF_Z = -1.3;

// Close on the island so the ingredients and Luca fill the frame; zoom out to see the room.
export const DEFAULT_ORBIT: Orbit = { azimuth: 0.06, height: 1.6, distance: 2.5 };

export function clampOrbit(orbit: Orbit) {
  for (const key of ['azimuth', 'height', 'distance'] as const) {
    const [min, max] = ORBIT_LIMITS[key];
    orbit[key] = Math.min(max, Math.max(min, orbit[key]));
  }
}

function CameraRig({ orbitRef }: { orbitRef: RefObject<Orbit> }) {
  const { camera, size } = useThree();
  const current = useRef({ ...DEFAULT_ORBIT });

  useFrame((_, delta) => {
    const orbit = orbitRef.current;
    const ease = 1 - Math.exp(-delta * 6);
    const c = current.current;
    c.azimuth += (orbit.azimuth - c.azimuth) * ease;
    c.height += (orbit.height - c.height) * ease;
    c.distance += (orbit.distance - c.distance) * ease;
    const portraitFrame = size.width / size.height < 0.82 ? 1.2 : 1;
    const distance = c.distance * portraitFrame;
    camera.position.set(Math.sin(c.azimuth) * distance, c.height, Math.cos(c.azimuth) * distance);
    camera.lookAt(0, 1.25, -0.72);
  });

  return null;
}

function SceneMetrics() {
  const { gl, camera } = useThree();
  const frames = useRef(0);
  useFrame(() => {
    frames.current += 1;
    if (frames.current !== 3 && frames.current % 3 !== 0) return;
    const target = globalThis as unknown as {
      __KITCHEN_READY__?: boolean;
      __KITCHEN_METRICS__?: { calls: number; triangles: number; geometries: number; textures: number; camera: number[] };
    };
    target.__KITCHEN_READY__ = true;
    target.__KITCHEN_METRICS__ = {
      calls: gl.info.render.calls,
      triangles: gl.info.render.triangles,
      geometries: gl.info.memory.geometries,
      textures: gl.info.memory.textures,
      camera: camera.position.toArray(),
    };
  });
  return null;
}

function ChefHologram({
  hologram,
  clip,
  replayKey,
  onVideoUnavailable,
  onChefScreenRect,
  recipeId,
  stepNumber,
  pose = 'pasta',
}: Pick<KitchenSceneProps, 'hologram' | 'clip' | 'replayKey' | 'onVideoUnavailable' | 'onChefScreenRect' | 'recipeId' | 'stepNumber' | 'pose'>) {
  const group = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (group.current) group.current.position.y = Math.sin(clock.getElapsedTime() * 1.25) * 0.006;
  });
  return (
    <group ref={group} position={[0, 0, CHEF_Z]}>
      <ProjectionBase radius={0.46} />
      <pointLight position={[0, 1.25, 0.22]} intensity={1.8} color={HOLOGRAM_LOOK.color} distance={3.2} />
      {hologram === 'avatar' && LUCA_AVATAR.model ? (
        <LucaAvatar recipeId={recipeId} stepNumber={stepNumber} pose={pose} />
      ) : (
        <VideoHologram
          clip={clip}
          replayKey={replayKey}
          onUnavailable={onVideoUnavailable}
          onScreenRect={onChefScreenRect}
        />
      )}
    </group>
  );
}

export type KitchenSceneProps = {
  orbitRef: RefObject<Orbit>;
  hologram: 'avatar' | 'video';
  clip: HologramClip;
  /** Increment to replay Luca's audible welcome after a user gesture. */
  replayKey?: number;
  onVideoUnavailable?: () => void;
  onChefScreenRect?: (rect: ChefScreenRect) => void;
  recipeId?: string;
  stepNumber: number;
  pose?: ChefPose;
};

export function KitchenScene({
  orbitRef,
  hologram,
  clip,
  replayKey = 0,
  onVideoUnavailable,
  onChefScreenRect,
  recipeId,
  stepNumber,
  pose = 'pasta',
}: KitchenSceneProps) {
  return (
    <>
      <color attach="background" args={['#2a1b11']} />
      <fog attach="fog" args={['#2a1b11', 10, 24]} />
      <ambientLight intensity={0.55} color="#ffe5c2" />
      <hemisphereLight args={['#f2d7ae', '#4a2818', 0.85]} />
      <directionalLight
        position={[3.6, 5.8, 3.4]}
        intensity={1.8}
        color="#ffdfac"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-left={-5}
        shadow-camera-right={5}
        shadow-camera-top={5}
        shadow-camera-bottom={-5}
        shadow-camera-near={0.5}
        shadow-camera-far={18}
        shadow-bias={-0.00035}
      />
      <directionalLight position={[-3, 2.6, 2]} intensity={0.55} color="#c9d7cf" />
      <CameraRig orbitRef={orbitRef} />
      <KitchenSet recipeId={recipeId} />
      <ChefHologram
        hologram={hologram}
        clip={clip}
        replayKey={replayKey}
        onVideoUnavailable={onVideoUnavailable}
        onChefScreenRect={onChefScreenRect}
        recipeId={recipeId}
        stepNumber={stepNumber}
        pose={pose}
      />
      <SceneMetrics />
    </>
  );
}
