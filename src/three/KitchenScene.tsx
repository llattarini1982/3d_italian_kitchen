import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { PMREMGenerator, type Group } from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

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

// Look slightly down into the ingredient table while keeping Luca and the rear hob in frame.
export const DEFAULT_ORBIT: Orbit = { azimuth: 0.06, height: 1.85, distance: 2.5 };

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
    camera.lookAt(0, 1.16, -0.72);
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

function useReflectionEnvironment() {
  const { gl } = useThree();
  const resources = useMemo(() => {
    const generator = new PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const target = generator.fromScene(room, 0.04);
    return { generator, room, target };
  }, [gl]);
  useEffect(() => () => {
    resources.target.dispose();
    resources.room.dispose();
    resources.generator.dispose();
  }, [resources]);
  return resources.target.texture;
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
  const environment = useReflectionEnvironment();
  return (
    <>
      <color attach="background" args={['#dce3df']} />
      <fog attach="fog" args={['#dce3df', 11, 25]} />
      <ambientLight intensity={0.5} color="#f7faf5" />
      <hemisphereLight args={['#f5faf7', '#858c82', 0.75]} />
      <directionalLight
        position={[3.6, 5.8, 3.4]}
        intensity={1.65}
        color="#fff4df"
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
      <directionalLight position={[-3, 2.6, 2]} intensity={0.55} color="#d8e9f2" />
      <CameraRig orbitRef={orbitRef} />
      <KitchenSet recipeId={recipeId} environment={environment} />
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
