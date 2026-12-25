import { useFrame, useLoader } from '@react-three/fiber';
import { Asset } from 'expo-asset';
import { Component, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AnimationMixer, Mesh, type AnimationAction, type MeshStandardMaterial, type Object3D } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

import { LUCA_AVATAR, type ChefPose } from '@/hologram/config';
import { cuesOf, moveAt } from '@/voice/cues';
import { createFace } from '@/voice/face';
import { voiceNow } from '@/voice/player';

import { createCookware, type Cookware } from './Cookware';
import { addHologram, useHologramMaterial } from './HologramMaterial';
import { PlaceholderChef } from './PlaceholderChef';

/** Turns a bundled asset (require) or URL into something GLTFLoader can fetch on web and native. */
function useModelUri(model: number | string | null): string | null {
  const [uri, setUri] = useState<string | null>(typeof model === 'string' ? model : null);
  useEffect(() => {
    if (typeof model !== 'number') return;
    let cancelled = false;
    Asset.fromModule(model)
      .downloadAsync()
      .then((asset) => {
        if (!cancelled) setUri(asset.localUri ?? asset.uri);
      })
      .catch(() => undefined); // Stay on the placeholder chef.
    return () => {
      cancelled = true;
    };
  }, [model]);
  return uri;
}

/** Seconds to go from one movement into the next. */
const BLEND = 0.35;

function GlbAvatar({ uri, words, speaking, hologram, onReady }: { uri: string; words: string; speaking: boolean; hologram: boolean; onReady?: () => void }) {
  const gltf = useLoader(GLTFLoader, uri);
  const material = useHologramMaterial();
  const face = useMemo(() => createFace(gltf.scene), [gltf]);
  const { mixer, actions } = useMemo(() => {
    const player = new AnimationMixer(gltf.scene);
    return { mixer: player, actions: new Map<string, AnimationAction>(gltf.animations.map((clip) => [clip.name.toLowerCase(), player.clipAction(clip)])) };
  }, [gltf]);
  const amount = useRef({ value: 0 });
  useEffect(() => {
    amount.current.value = hologram ? 1 : 0;
  }, [hologram]);

  useEffect(() => {
    gltf.scene.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      object.frustumCulled = false; // Posed outside its rest bounds.
      // His own colours. A model without pictures on it gets the hologram look.
      const own = object.material as MeshStandardMaterial;
      if (own.map) {
        // The kitchen's sun is strong for a scan that already has light in it: matched by eye to his film.
        own.color.setScalar(0.62);
        own.envMapIntensity = 0.5;
        addHologram(own, amount.current);
      } else object.material = material;
    });
    onReady?.();
  }, [gltf, material, onReady]);

  // His movements and tools come from the words of the step.
  const cues = useMemo(() => cuesOf(words), [words]);
  const cookware = useRef<Cookware | null>(null);
  useEffect(() => {
    const before = new Set<Object3D>();
    gltf.scene.traverse((object) => void before.add(object));
    cookware.current = createCookware(gltf.scene, words);
    return () => {
      cookware.current = null;
      const added: Object3D[] = [];
      gltf.scene.traverse((object) => {
        if (!before.has(object) && object.parent && before.has(object.parent)) added.push(object);
      });
      added.forEach((object) => object.removeFromParent());
    };
  }, [gltf, words]);

  const current = useRef('');
  useEffect(
    () => () => {
      mixer.stopAllAction();
      current.current = '';
    },
    [mixer],
  );
  useFrame(({ clock }, delta) => {
    const voice = speaking ? voiceNow() : null;
    const move = moveAt(cues, voice?.said ?? null);
    const wanted = [move, speaking ? 'talk' : 'idle', 'idle'].find((name) => actions.has(name));
    if (wanted && wanted !== current.current) {
      actions.get(current.current)?.fadeOut(BLEND);
      actions.get(wanted)!.reset().fadeIn(current.current ? BLEND : 0).play();
      current.current = wanted;
    }
    cookware.current?.(move);
    mixer.update(Math.min(delta, 0.1));
    face(clock.getElapsedTime(), Math.min(delta, 0.1), speaking, voice?.mouth ?? null);
  });

  return <primitive object={gltf.scene} scale={LUCA_AVATAR.scale} rotation-y={LUCA_AVATAR.rotationY} />;
}

/** A model that fails to load or parse must never take the kitchen down with it. */
class AvatarBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.warn('Luca avatar failed to load, showing the fallback.', error);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** Luca's GLB avatar. `fallback` is shown while it loads, or if it cannot. */
export function LucaAvatar({
  words,
  pose,
  speaking = false,
  hologram = false,
  onReady,
  fallback = <PlaceholderChef pose={pose} />,
}: {
  /** What he says in this step, or its instruction: his movements and tools are read from it. */
  words: string;
  /** For the placeholder. */
  pose: ChefPose;
  /** Luca's voice is playing: his lips form its sounds and his hands follow its words. */
  speaking?: boolean;
  /** Blue light instead of his own colours. */
  hologram?: boolean;
  /** He is loaded and on screen. */
  onReady?: () => void;
  fallback?: ReactNode;
}) {
  const uri = useModelUri(LUCA_AVATAR.model);
  if (!uri) return fallback;
  return (
    <AvatarBoundary fallback={fallback}>
      <Suspense fallback={fallback}>
        <GlbAvatar uri={uri} words={words} speaking={speaking} hologram={hologram} onReady={onReady} />
      </Suspense>
    </AvatarBoundary>
  );
}
