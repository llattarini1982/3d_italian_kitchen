import { useFrame, useThree } from '@react-three/fiber';
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { PMREMGenerator, type Group, type PerspectiveCamera } from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

import { HOLOGRAM_LOOK, KITCHEN_ASIDE, KITCHEN_CHEF, KITCHEN_GREETER, KITCHEN_POT_CAMERA, LUCA_AVATAR, type ChefPose, type HologramClip } from '@/hologram/config';
import { voiceNow } from '@/voice/player';

import { EYE, frameChef, frameGreeting, greeterX } from './framing';
import { KitchenSet } from './KitchenSet';
import { LucaAvatar } from './LucaAvatar';
import { ProjectionBase } from './ProjectionBase';
import { VideoHologram, videoHologramInScene, type ChefScreenRect } from './VideoHologram';

/** Camera controls, mutated by gestures and the view controls without re-rendering React. `distance` multiplies the fitted one. */
export type Orbit = { azimuth: number; height: number; distance: number };

export const ORBIT_LIMITS = {
  azimuth: [-0.6, 0.6],
  height: [1.3, 2.4],
  distance: [0.7, 1.3],
} as const;

/** Across the counter from Luca, at a guest's eye level. */
export const DEFAULT_ORBIT: Orbit = { azimuth: 0, height: EYE, distance: 1 };

/** Free part of the screen in pixels, between the header and the card. `centre` is the middle of it, left to right. */
export type SafeFrame = { top: number; bottom: number; centre: number };

/** The camera turns around a point just in front of Luca, so he stays in the picture. */
const PIVOT_Z = -1.25;
/** The room's light while his hologram welcomes you, so that he shines. */
const HOUSE_LIGHTS_DOWN = 0.62;

export function clampOrbit(orbit: Orbit) {
  for (const key of ['azimuth', 'height', 'distance'] as const) {
    const [min, max] = ORBIT_LIMITS[key];
    orbit[key] = Math.min(max, Math.max(min, orbit[key]));
  }
}

function CameraRig({ orbitRef, frameRef, greeting, aside, wide }: { orbitRef: RefObject<Orbit>; frameRef: RefObject<SafeFrame | null>; greeting: boolean; aside: boolean; wide: boolean }) {
  const current = useRef({ ...DEFAULT_ORBIT, reach: 0, horizon: 0, centre: 0, pivot: 0, side: 0, light: 1 });

  useFrame(({ camera, size, gl }, delta) => {
    const orbit = orbitRef.current;
    const safe = frameRef.current ?? { top: size.height * 0.15, bottom: size.height * 0.68, centre: size.width / 2 };
    const room = 2 * Math.min(safe.centre, size.width - safe.centre);
    const fit = (greeting ? frameGreeting : frameChef)(room, size.height, safe.top, safe.bottom, orbit.distance);
    const c = current.current;
    const ease = c.reach ? 1 - Math.exp(-delta * 6) : 1; // Start in place: no swoop when the screen opens.
    c.azimuth += (orbit.azimuth - c.azimuth) * ease;
    c.height += (orbit.height - c.height) * ease;
    // From the point it turns around: his hologram itself, or just in front of him behind the counter.
    const pivot = greeting ? KITCHEN_GREETER.z : PIVOT_Z;
    c.reach += (fit.distance + (greeting ? 0 : KITCHEN_CHEF.z - PIVOT_Z) - c.reach) * ease;
    c.pivot += (pivot - c.pivot) * ease;
    c.side += ((aside ? KITCHEN_ASIDE.camera : wide && size.width / size.height < 0.8 ? KITCHEN_POT_CAMERA : 0) - c.side) * ease;
    c.horizon += (fit.horizon - c.horizon) * ease;
    c.centre += (safe.centre - c.centre) * ease;
    c.light += ((greeting ? HOUSE_LIGHTS_DOWN : 1) - c.light) * ease;
    gl.toneMappingExposure = c.light;
    // Keep the camera inside the side walls at the widest zoom.
    const lateral = Math.sin(c.azimuth);
    const distance = Math.min(c.reach, 3.72 / Math.max(0.01, Math.abs(lateral)));
    camera.position.set(c.side + lateral * distance, c.height, c.pivot + Math.cos(c.azimuth) * distance);
    camera.lookAt(c.side, EYE, c.pivot);
    (camera as PerspectiveCamera).setViewOffset(size.width, size.height, size.width / 2 - c.centre, size.height / 2 - c.horizon, size.width, size.height);
  });

  return null;
}

/** Nothing that casts a shadow moves, so shadows are drawn when the set changes instead of on every frame. */
function StillShadows({ recipeId, burner, fried, sauce, wide }: { recipeId?: string; burner: string; fried?: boolean; sauce?: boolean; wide?: boolean }) {
  const { size } = useThree();
  const frames = useRef(0);
  const narrow = size.width / size.height < 0.8;
  useEffect(() => {
    frames.current = 0;
  }, [recipeId, narrow, burner, fried, sauce, wide]);
  useFrame(({ gl }) => {
    gl.shadowMap.autoUpdate = false;
    // Twice: once at once, once after late arrivals have settled.
    if (frames.current === 1 || frames.current === 45) gl.shadowMap.needsUpdate = true;
    frames.current += 1;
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
  avatar: wanted,
  words = '',
  pose = 'pasta',
  silent,
  speaking,
}: Pick<KitchenSceneProps, 'hologram' | 'clip' | 'replayKey' | 'onVideoUnavailable' | 'onChefScreenRect' | 'avatar' | 'words' | 'pose' | 'silent' | 'speaking'>) {
  // The avatar has no voice of its own: his filmed clip keeps playing unseen, and is seen until the avatar has loaded.
  const avatar = !!wanted && !!LUCA_AVATAR.model;
  const [loaded, setLoaded] = useState(false);
  const onReady = useCallback(() => setLoaded(true), []);
  const [filmedVoice, setFilmedVoice] = useState(false);
  const front = !!clip.front;
  const { width, height } = useThree(({ size }) => size);
  const x = front ? greeterX(width, height) : clip.aside ? KITCHEN_ASIDE.x : KITCHEN_CHEF.x;
  const group = useRef<Group>(null);
  const was = useRef<boolean | null>(null);
  useFrame((_, delta) => {
    if (!group.current) return;
    // Behind the counter he glides to his next place. To the front of it, and back, he goes at once.
    group.current.position.x += (x - group.current.position.x) * (was.current === front ? 1 - Math.exp(-delta * 5) : 1);
    was.current = front;
  });
  return (
    <group ref={group} position-z={front ? KITCHEN_GREETER.z : KITCHEN_CHEF.z}>
      {front || hologram === 'video' ? (
        <>
          <ProjectionBase key={String(front)} radius={front ? 0.52 : 0.46} />
          <pointLight position={[0, 1.25, 0.22]} intensity={0.35} color={HOLOGRAM_LOOK.color} distance={3.2} />
        </>
      ) : null}
      {avatar ? (
        // Loads unseen during the welcome, so he is at the counter when the cooking starts.
        <group visible={!front}>
          <LucaAvatar
            words={words}
            pose={pose}
            speaking={speaking || filmedVoice}
            hologram={hologram === 'video'}
            onReady={onReady}
            fallback={videoHologramInScene ? null : undefined}
          />
        </group>
      ) : null}
      <VideoHologram
        key={front ? 'front' : 'counter'}
        clip={clip}
        replayKey={replayKey}
        onUnavailable={onVideoUnavailable}
        onScreenRect={onChefScreenRect}
        silent={silent}
        hidden={avatar && loaded && !front}
        onVoice={setFilmedVoice}
      />
    </group>
  );
}

export type KitchenSceneProps = {
  orbitRef: RefObject<Orbit>;
  frameRef: RefObject<SafeFrame | null>;
  /** His own colours on film, a blue hologram, or his own colours in 3D. */
  hologram: 'avatar' | 'video' | '3d';
  clip: HologramClip;
  /** Increment to replay Luca's audible welcome after a user gesture. */
  replayKey?: number;
  onVideoUnavailable?: () => void;
  onChefScreenRect?: (rect: ChefScreenRect) => void;
  recipeId?: string;
  /** Show his 3D avatar, whose lips and hands follow the voice, instead of his film. */
  avatar?: boolean;
  /** What he says or does in this step. */
  words?: string;
  pose?: ChefPose;
  /** Luca's separate voice recording is used, so his clip plays without its sound. */
  silent?: boolean;
  /** That recording is being heard now. */
  speaking?: boolean;
  /** The guanciale has gone into the pan in an earlier step. */
  fried?: boolean;
  /** The eggs and pecorino were mixed in an earlier step and are not in the pan yet. */
  sauce?: boolean;
};

/** Has he said this second of his recording? Once he has finished there is no voice, and everything stays as he left it. */
function usePassed(second?: number) {
  const [passed, setPassed] = useState(false);
  useFrame(() => {
    const voice = voiceNow();
    if (!second) setPassed(false);
    else if (voice || second < 0) setPassed(!voice || voice.at >= second);
  });
  return passed;
}

export function KitchenScene({
  orbitRef,
  frameRef,
  hologram,
  clip,
  replayKey = 0,
  onVideoUnavailable,
  onChefScreenRect,
  recipeId,
  avatar,
  words,
  pose = 'pasta',
  silent,
  speaking,
  fried,
  sauce: mixed,
}: KitchenSceneProps) {
  const environment = useReflectionEnvironment();
  const flameOut = usePassed(clip.flameOut);
  const flameLow = usePassed(clip.flameLow);
  const steam = usePassed(clip.steam);
  const burner = clip.aside ? 'guanciale' : clip.cut ? 'none' : clip.pan && !flameOut ? (flameLow ? 'low' : 'lit') : 'off';
  // The films in which he works at the left bring their own bowl.
  const sauce = mixed && !clip.aside;
  return (
    <>
      {/* Reflections for every material that does not carry its own copy. */}
      <primitive object={environment} attach="environment" />
      <color attach="background" args={['#dce3df']} />
      <fog attach="fog" args={['#dce3df', 11, 25]} />
      <ambientLight intensity={0.24} color="#ffe5c6" />
      <hemisphereLight args={['#ffefd7', '#96704e', 0.56]} />
      <directionalLight
        position={[-3.2, 5.2, 1.6]}
        intensity={1.85}
        color="#fff4df"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-3.6}
        shadow-camera-right={3.6}
        shadow-camera-top={3.6}
        shadow-camera-bottom={-3.6}
        shadow-camera-near={0.5}
        shadow-camera-far={18}
        shadow-bias={-0.00035}
      />
      <directionalLight position={[2, 2.6, -3]} intensity={0.42} color="#d8e9f2" />
      <CameraRig orbitRef={orbitRef} frameRef={frameRef} greeting={!!clip.front} aside={!!clip.aside} wide={!!clip.wide} />
      <KitchenSet recipeId={recipeId} environment={environment} burner={burner} steam={steam} fried={fried} sauce={sauce} wide={clip.wide} />
      <ChefHologram
        hologram={hologram}
        clip={clip}
        replayKey={replayKey}
        onVideoUnavailable={onVideoUnavailable}
        onChefScreenRect={onChefScreenRect}
        avatar={avatar}
        words={words}
        pose={pose}
        silent={silent}
        speaking={speaking}
      />
      <StillShadows recipeId={recipeId} burner={burner} fried={fried} sauce={sauce} wide={clip.wide} />
      <SceneMetrics />
    </>
  );
}
