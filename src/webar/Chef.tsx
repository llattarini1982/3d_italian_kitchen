import { useFrame } from '@react-three/fiber';
import { Asset } from 'expo-asset';
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import {
  AnimationMixer,
  DoubleSide,
  LinearFilter,
  Mesh,
  ShaderMaterial,
  Vector3,
  VideoTexture,
  type AnimationAction,
  type Group,
} from 'three';

import type { StationClip } from '@/data/types';
import { AR_AVATAR_MODEL, AR_CLIP, getARClip, LUCA_AVATAR } from '@/hologram/config';
import { createFace } from '@/voice/face';
import { voiceNow } from '@/voice/player';

import { STAND_IN_CHEF } from './assets';
import { loadModel } from './models';

/** Luca's footage frame, and how much of its height he fills (scripts/make-ar-clips.py: 652 of 688 px). */
const FRAME_ASPECT = AR_CLIP.width / AR_CLIP.height;
const PERSON = 652 / 688;

export type ChefCue = {
  recipeId: string;
  /** 0 is the welcome, then 1-based recipe steps, as in src/hologram/config.ts. */
  clip: number;
  /** Changes to make him say it again. */
  take: number;
  /** False shows the gesture without the words. */
  voice: boolean;
  playing: boolean;
};

/** Keys Luca's cyan background out in chroma space and pulls leftover cyan off his outline. */
const keyShader = {
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D map;
    uniform vec2 texel;
    varying vec2 vUv;
    float key(vec2 uv) {
      vec3 c = texture2D(map, uv).rgb;
      return smoothstep(0.12, 0.42, min(c.g, c.b) - c.r);
    }
    void main() {
      vec3 color = texture2D(map, vUv).rgb;
      // Shrinks the mask by about a pixel: video compression smears the key colour that far.
      float k = max(key(vUv), 0.5 * (max(key(vUv + vec2(texel.x, 0.0)), key(vUv - vec2(texel.x, 0.0))) + max(key(vUv + vec2(0.0, texel.y)), key(vUv - vec2(0.0, texel.y)))));
      float alpha = 1.0 - k;
      if (alpha < 0.08) discard;
      float limit = max(color.r, 0.0) + 0.06;
      float spill = max(0.0, min(color.g, color.b) - limit) * step(0.02, k);
      color -= vec3(0.0, spill, spill);
      gl_FragColor = vec4(color, alpha);
    }
  `,
};

/**
 * One video element for the whole visit. Phones only allow sound from an element that first played
 * during a tap, so `unlockLuca()` runs in the Start button and every later clip reuses it.
 */
let player: HTMLVideoElement | null = null;
function lucaPlayer(): HTMLVideoElement {
  if (!player) {
    player = document.createElement('video');
    player.playsInline = true;
    player.preload = 'auto';
    player.crossOrigin = 'anonymous';
  }
  return player;
}

export function unlockLuca(recipeId: string, clip: number) {
  const video = lucaPlayer();
  video.src = Asset.fromModule(getARClip(recipeId, clip)).uri;
  video.muted = false;
  video.play().catch(() => undefined);
}

/** Lets his clip go on without its sound, because another voice is about to speak. */
export function muteLuca() {
  if (player) player.muted = true;
}

export function silenceLuca() {
  if (!player) return;
  player.pause();
  player.onended = null;
}

/** The real Luca: his own cut-out footage and voice, standing on the counter and facing the viewer. */
function LucaFootage({ height, cue, onSpeaking }: { height: number; cue: ChefCue; onSpeaking: (speaking: boolean) => void }) {
  const mesh = useRef<Mesh>(null);
  const eye = useMemo(() => new Vector3(), []);
  const { recipeId, clip, take, voice, playing } = cue;
  const [ready, setReady] = useState(false);

  const { material, texture } = useMemo(() => {
    const map = new VideoTexture(lucaPlayer());
    map.minFilter = map.magFilter = LinearFilter;
    map.generateMipmaps = false;
    return {
      texture: map,
      material: new ShaderMaterial({
        ...keyShader,
        uniforms: { map: { value: map }, texel: { value: [1 / 496, 1 / 688] } },
        transparent: true,
        side: DoubleSide,
        toneMapped: false,
      }),
    };
  }, []);
  useEffect(
    () => () => {
      silenceLuca();
      texture.dispose();
      material.dispose();
    },
    [texture, material],
  );

  useEffect(() => {
    const video = lucaPlayer();
    const speaking = getARClip(recipeId, clip);
    const idle = getARClip(undefined, 0);
    const show = (source: number, loud: boolean) => {
      const uri = Asset.fromModule(source).uri;
      const absolute = new URL(uri, location.href).href;
      if (video.src !== absolute) video.src = uri;
      else video.currentTime = 0;
      video.loop = !loud;
      video.muted = !loud;
      onSpeaking(loud);
      video.play().catch((error: Error) => {
        // Sound blocked until a tap: still show him.
        if (error.name !== 'NotAllowedError') return;
        video.muted = true;
        onSpeaking(false);
        video.play().catch(() => undefined);
      });
    };
    video.onloadeddata = () => setReady(true);
    video.onended = () => show(idle, false);
    // Steps without their own footage show him waiting beside the counter.
    show(speaking, voice && speaking !== idle);
    return () => {
      video.onended = null;
    };
    // `voice` only matters when a clip starts; muting later is handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recipeId, clip, take, onSpeaking]);

  useEffect(() => {
    if (!voice) lucaPlayer().muted = true;
  }, [voice]);
  useEffect(() => {
    const video = lucaPlayer();
    if (playing) video.play().catch(() => undefined);
    else video.pause();
  }, [playing]);

  useFrame(({ camera }) => {
    if (!mesh.current?.parent) return;
    // Turns round his own feet, in the station's space, so it also works on a rotated real counter.
    mesh.current.parent.worldToLocal(camera.getWorldPosition(eye));
    mesh.current.rotation.y = Math.atan2(eye.x, eye.z);
  });

  const frame = height / PERSON;
  return (
    <mesh ref={mesh} name="luca" position={[0, frame / 2 - 0.004, 0]} material={material} visible={ready} renderOrder={1}>
      <planeGeometry args={[frame * FRAME_ASPECT, frame]} />
    </mesh>
  );
}

/** A rigged GLB: Luca's own avatar when it is set in src/hologram/config.ts, otherwise the generic stand-in. */
function RiggedChef({ url, height, clip, speaking }: { url: string; height: number; clip: RefObject<StationClip>; speaking: RefObject<boolean> }) {
  const group = useRef<Group>(null);
  const [rig, setRig] = useState<Awaited<ReturnType<typeof loadModel>> | null>(null);
  useEffect(() => {
    let alive = true;
    loadModel(url)
      .then((gltf) => alive && setRig(gltf))
      .catch((error) => console.warn('The 3D chef could not be loaded.', error));
    return () => {
      alive = false;
    };
  }, [url]);

  const parts = useMemo(() => {
    if (!rig) return null;
    const mixer = new AnimationMixer(rig.scene);
    const actions = new Map<string, AnimationAction>(rig.animations.map((item) => [item.name.toLowerCase(), mixer.clipAction(item)]));
    rig.scene.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      object.castShadow = true;
      object.frustumCulled = false; // Posed outside its rest bounds.
    });
    return { mixer, actions, face: createFace(rig.scene) };
  }, [rig]);
  useEffect(() => () => void parts?.mixer.stopAllAction(), [parts]);

  const current = useRef('');
  useFrame(({ clock }, delta) => {
    if (!parts) return;
    // Cooking movements go on while he talks. Only when his hands are free does he gesture.
    const cooking = clip.current === 'idle' && speaking.current ? 'talk' : clip.current;
    const wanted = [cooking, speaking.current ? 'talk' : 'idle', 'idle'].find((name) => parts.actions.has(name));
    if (wanted && wanted !== current.current) {
      parts.actions.get(current.current)?.fadeOut(0.4);
      parts.actions.get(wanted)!.reset().fadeIn(current.current ? 0.4 : 0).play();
      current.current = wanted;
    }
    parts.mixer.update(Math.min(delta, 0.1));
    parts.face(clock.getElapsedTime(), Math.min(delta, 0.1), speaking.current, voiceNow()?.mouth ?? null);
  });

  if (!rig) return null;
  const isLuca = url !== STAND_IN_CHEF;
  // Both are built life-size, about 1.8 m tall.
  return (
    <group ref={group} scale={(height / 1.8) * (isLuca ? LUCA_AVATAR.scale : 1)} rotation-y={isLuca ? LUCA_AVATAR.rotationY : 0}>
      <primitive object={rig.scene} />
    </group>
  );
}

export type ChefChoice = 'luca' | 'stand-in';

export function Chef({
  choice,
  height,
  cue,
  clip,
  speaking,
  onSpeaking,
}: {
  choice: ChefChoice;
  height: number;
  cue: ChefCue;
  clip: RefObject<StationClip>;
  speaking: RefObject<boolean>;
  onSpeaking: (speaking: boolean) => void;
}) {
  const avatar = AR_AVATAR_MODEL;
  const avatarUrl = typeof avatar === 'number' ? Asset.fromModule(avatar).uri : avatar;
  return (
    <>
      {choice === 'luca' && !avatarUrl ? (
        <LucaFootage height={height} cue={cue} onSpeaking={onSpeaking} />
      ) : (
        <RiggedChef key={choice} url={choice === 'luca' ? avatarUrl! : STAND_IN_CHEF} height={height} clip={clip} speaking={speaking} />
      )}
      {/* Soft contact shadow under his feet. */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.002, 0]} scale={[height * 0.2, height * 0.12, 1]}>
        <circleGeometry args={[1, 32]} />
        <shaderMaterial
          transparent
          depthWrite={false}
          vertexShader="varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}"
          fragmentShader="varying vec2 vUv; void main(){float d=length(vUv-0.5)*2.0;gl_FragColor=vec4(0.12,0.07,0.03,0.5*pow(max(0.0,1.0-d),1.4));}"
        />
      </mesh>
    </>
  );
}
