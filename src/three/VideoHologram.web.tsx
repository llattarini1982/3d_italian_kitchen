import { useFrame } from '@react-three/fiber';
import { Asset } from 'expo-asset';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Color, DoubleSide, ShaderMaterial, SRGBColorSpace, VideoTexture, type Mesh } from 'three';

import { CHROMA_KEY, HOLOGRAM_LOOK, KITCHEN_CHEF, KITCHEN_FRAME, type HologramClip } from '@/hologram/config';

export const videoHologramInScene = true;

/** Seconds to melt from one clip into the next. */
const FADE = 0.4;

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Keys in chroma (CbCr) space so shadows and highlights on the screen are removed too.
const fragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform sampler2D uFrom;
  uniform float uFade;
  uniform float uPacked;
  uniform vec3 uKey;
  uniform vec3 uTint;
  uniform vec3 uRim;
  uniform float uSimilarity;
  uniform float uSmoothness;
  uniform float uSpill;
  uniform float uHologram;
  uniform float uBlackKey;
  uniform float uTime;
  varying vec2 vUv;

  vec2 chroma(vec3 c) {
    float y = dot(c, vec3(0.299, 0.587, 0.114));
    return vec2((c.b - y) * 0.565, (c.r - y) * 0.713);
  }

  // Picture in the top half, mask in the bottom half. Kept a pixel apart so they never bleed together.
  vec4 packedClip(sampler2D map) {
    float y = clamp(vUv.y, 0.004, 0.996) * 0.5;
    return vec4(texture2D(map, vec2(vUv.x, y + 0.5)).rgb, smoothstep(0.1, 0.9, texture2D(map, vec2(vUv.x, y)).g));
  }

  void main() {
    if (uPacked > 0.5) {
      vec4 to = packedClip(uMap);
      vec4 from = packedClip(uFrom);
      float shown = mix(from.a, to.a, uFade);
      if (shown < 0.01) discard;
      // Weight by the masks: a hidden pixel has no colour to give.
      vec3 body = mix(from.rgb * from.a, to.rgb * to.a, uFade) / shown;
      // Late sun from the window side, and shade where he stands close behind the worktop.
      body *= mix(vec3(1.07, 1.02, 0.95), vec3(0.99, 0.98, 0.98), vUv.x) * mix(0.72, 1.0, smoothstep(0.26, 0.42, vUv.y));
      float light = dot(body, vec3(0.299, 0.587, 0.114));
      float lines = 0.5 + 0.5 * sin(vUv.y * 260.0 - uTime * 2.5);
      vec3 ghost = (mix(uTint, uRim, light * 0.45) * (0.42 + light * 1.3) + uRim * shown * (1.0 - shown) * 2.0) * (0.86 + 0.14 * lines);
      // Video pixels are already display colours, so they skip the colour-space step below.
      gl_FragColor = vec4(mix(body, ghost, uHologram), shown * mix(1.0, 0.88 + 0.08 * lines, step(0.01, uHologram)));
      return;
    }

    vec3 color = texture2D(uMap, vUv).rgb;
    float alpha = smoothstep(uSimilarity, uSimilarity + uSmoothness, distance(chroma(color), chroma(uKey)));
    // Black-background clips: brightness is the mask, like the native screen blend.
    alpha = mix(alpha, smoothstep(0.02, 0.1, max(color.r, max(color.g, color.b))), uBlackKey);

    // Spill suppression: green may not exceed the brighter of red and blue.
    color.g = mix(color.g, min(color.g, max(color.r, color.b)), uSpill);

    // Pre-tinted black-background clips are dark: lift them so they glow like the keyed ones.
    color *= 1.0 + 0.15 * uBlackKey;
    float luma = dot(color, vec3(0.299, 0.587, 0.114));
    float scan = 0.5 + 0.5 * sin(vUv.y * 260.0 - uTime * 2.5);
    vec3 hologram = uTint * (0.3 + luma * 1.3);
    color = mix(color, hologram, uHologram) * (0.86 + 0.14 * scan);
    // Glow along the keyed silhouette.
    color += uRim * alpha * (1.0 - alpha) * 2.0 * uHologram;

    gl_FragColor = vec4(color, alpha * (0.78 + 0.1 * scan + 0.04 * sin(uTime * 19.0)));
    #include <colorspace_fragment>
  }
`;

type Playing = { video: HTMLVideoElement; texture: VideoTexture; uri: string };

function release({ video, texture }: Playing) {
  video.onloadeddata = video.onended = video.onerror = null;
  video.pause();
  video.removeAttribute('src');
  video.load();
  texture.dispose();
}

const uriOf = (source: number | string) => (typeof source === 'number' ? Asset.fromModule(source).uri : source);

/**
 * Luca, cut out of his clip and stood behind the counter. He says each take once with sound, then rests
 * and repeats it silently (packed clips), or loops silently. Clips melt into each other, so he never blinks out.
 * Calls `onUnavailable` if the clip cannot be played, so the screen can show its fallback.
 */
export function VideoHologram({
  clip,
  replayKey = 0,
  onUnavailable,
  silent = false,
  hidden = false,
  onVoice,
}: {
  clip: HologramClip;
  replayKey?: number;
  onUnavailable?: () => void;
  /** Native only (the overlay needs it); the web plane is placed in the scene itself. */
  onScreenRect?: unknown;
  /** Never play the clip's own sound: Luca's separate recording is used instead. */
  silent?: boolean;
  /** Only his voice: the 3D avatar stands in his place. */
  hidden?: boolean;
  /** The clip's own sound starts or stops being heard. */
  onVoice?: (speaking: boolean) => void;
}) {
  const voiced = useRef(false);
  const mesh = useRef<Mesh>(null);
  const shown = useRef<Playing | null>(null);
  const leaving = useRef<Playing | null>(null);
  const fade = useRef(1);
  const [ready, setReady] = useState(false);
  const take = uriOf(clip.source);
  const rest = clip.rest === undefined ? null : uriOf(clip.rest);
  const { packed = false, repeat = false } = clip;

  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        uniforms: {
          uMap: { value: null },
          uFrom: { value: null },
          uFade: { value: 1 },
          uPacked: { value: 0 },
          uKey: { value: new Color() },
          uTint: { value: new Color(HOLOGRAM_LOOK.color) },
          uRim: { value: new Color(HOLOGRAM_LOOK.rim) },
          uSimilarity: { value: 0 },
          uSmoothness: { value: 0 },
          uSpill: { value: 0 },
          uHologram: { value: 0 },
          uBlackKey: { value: 0 },
          uTime: { value: 0 },
        },
      }),
    [],
  );

  useEffect(() => {
    let loading: Playing | null = null;
    const start = (uri: string, muted: boolean) => {
      const video = document.createElement('video');
      video.crossOrigin = 'anonymous'; // Remote clips must be served with CORS headers to be read by WebGL.
      video.playsInline = true;
      video.muted = muted;
      const texture = new VideoTexture(video);
      texture.colorSpace = SRGBColorSpace;
      const next = { video, texture, uri };
      loading = next;
      video.onerror = () => onUnavailable?.();
      video.onloadeddata = () => {
        loading = null;
        if (leaving.current) release(leaving.current);
        leaving.current = shown.current;
        shown.current = next;
        fade.current = leaving.current ? 0 : 1;
        setReady(true);
      };
      video.onended = () => {
        if (rest && (uri === take || repeat)) {
          start(uri === take ? rest : take, true);
          return;
        }
        // Nothing else to do: keep going silently.
        video.muted = true;
        video.loop = true;
        video.play().catch(() => undefined);
      };
      video.src = uri;
      // Browsers may block sound before the user has tapped the page: then play muted.
      video.play().catch(() => {
        video.muted = true;
        video.play().catch(() => undefined);
      });
    };
    start(take, silent);
    return () => {
      if (loading) release(loading);
      // The clip on screen stays, without its voice or its follow-ups, until the next one is ready.
      if (shown.current) {
        shown.current.video.muted = true;
        shown.current.video.onended = null;
      }
    };
  }, [take, rest, repeat, onUnavailable, replayKey, silent]);

  // A new kind of clip has another frame shape, so it cannot melt from the old one.
  useEffect(
    () => () => {
      for (const playing of [shown, leaving]) {
        if (playing.current) release(playing.current);
        playing.current = null;
      }
      setReady(false);
    },
    [packed],
  );

  const frame = KITCHEN_FRAME[packed ? 'packed' : 'full'];
  const base = frame.top - KITCHEN_CHEF.drop - frame.height / 2;

  useFrame(({ camera, clock }, delta) => {
    if (!mesh.current || !shown.current) return;
    const { video } = shown.current;
    const heard = !video.muted && !video.paused;
    if (heard !== voiced.current) onVoice?.((voiced.current = heard));
    const key = { ...CHROMA_KEY, ...clip.key };
    const uniforms = (mesh.current.material as ShaderMaterial).uniforms;
    fade.current = Math.min(1, fade.current + delta / FADE);
    if (fade.current === 1 && leaving.current) {
      release(leaving.current);
      leaving.current = null;
    }
    // Eased with the melt, so it reads as him shifting his weight.
    const lift = shown.current.uri === take ? (clip.lift ?? 0) : 0;
    mesh.current.position.y += (base + lift - mesh.current.position.y) * (1 - Math.exp(-delta * 9));
    uniforms.uMap.value = shown.current.texture;
    uniforms.uFrom.value = (leaving.current ?? shown.current).texture;
    uniforms.uFade.value = fade.current;
    uniforms.uPacked.value = packed ? 1 : 0;
    uniforms.uKey.value.set(key.color);
    uniforms.uSimilarity.value = key.similarity;
    uniforms.uSmoothness.value = key.smoothness;
    uniforms.uSpill.value = key.spill;
    uniforms.uHologram.value = key.hologramTint;
    uniforms.uBlackKey.value = key.blackKey;
    uniforms.uTime.value = clock.getElapsedTime();
    // Turn around the vertical axis so the flat clip always faces the viewer.
    mesh.current.rotation.y = Math.atan2(camera.position.x - KITCHEN_CHEF.x, camera.position.z - KITCHEN_CHEF.z);
  });

  if (!ready) return null;
  return (
    // Drawn after the see-through things behind him (the wall sign), whatever the angle.
    <mesh ref={mesh} position-y={base} material={material} renderOrder={2} visible={!hidden}>
      <planeGeometry args={[frame.width, frame.height]} />
    </mesh>
  );
}
