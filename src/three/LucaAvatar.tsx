import { useFrame, useLoader } from '@react-three/fiber';
import { Asset } from 'expo-asset';
import { Component, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AnimationMixer, type Mesh } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

import { avatarClipNames, LUCA_AVATAR, type ChefPose } from '@/hologram/config';
import { createFace } from '@/voice/face';
import { voiceLevel } from '@/voice/player';

import { useHologramMaterial } from './HologramMaterial';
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

function GlbAvatar({ uri, clipNames, speaking }: { uri: string; clipNames: string[]; speaking: boolean }) {
  const gltf = useLoader(GLTFLoader, uri);
  const material = useHologramMaterial();
  const mixer = useMemo(() => new AnimationMixer(gltf.scene), [gltf]);
  const face = useMemo(() => createFace(gltf.scene), [gltf]);

  useEffect(() => {
    gltf.scene.traverse((object) => {
      if ((object as Mesh).isMesh) (object as Mesh).material = material;
    });
  }, [gltf, material]);

  // Cross-fade to the first clip that exists for this step.
  const clipKey = clipNames.join('|');
  useEffect(() => {
    const clip =
      clipKey
        .split('|')
        .map((name) => gltf.animations.find((item) => item.name.toLowerCase() === name.toLowerCase()))
        .find(Boolean) ?? gltf.animations[0];
    if (!clip) return;
    const action = mixer.clipAction(clip);
    action.reset().fadeIn(0.35).play();
    return () => {
      action.fadeOut(0.35);
    };
  }, [gltf, mixer, clipKey]);

  useEffect(() => () => void mixer.stopAllAction(), [mixer]);
  useFrame(({ clock }, delta) => {
    mixer.update(delta);
    face(clock.getElapsedTime(), Math.min(delta, 0.1), speaking, voiceLevel());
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
    console.warn('Luca avatar failed to load, showing the placeholder chef.', error);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** Luca's GLB avatar when configured, otherwise the procedural hologram chef. */
export function LucaAvatar({
  recipeId,
  stepNumber,
  pose,
  speaking = false,
}: {
  recipeId?: string;
  /** 1-based step, used to pick the animation clip. */
  stepNumber: number;
  pose: ChefPose;
  /** Luca's voice is playing: he moves his mouth and head, and gestures when his step has no movement of its own. */
  speaking?: boolean;
}) {
  const uri = useModelUri(LUCA_AVATAR.model);
  const placeholder = <PlaceholderChef pose={pose} />;
  if (!uri) return placeholder;
  const names = avatarClipNames(recipeId, stepNumber, pose);
  return (
    <AvatarBoundary fallback={placeholder}>
      <Suspense fallback={placeholder}>
        <GlbAvatar uri={uri} clipNames={speaking ? names.flatMap((name) => (name === 'idle' ? ['talk', name] : name)) : names} speaking={speaking} />
      </Suspense>
    </AvatarBoundary>
  );
}
