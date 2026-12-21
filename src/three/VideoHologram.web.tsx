import { useFrame } from '@react-three/fiber';
import { Asset } from 'expo-asset';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Color, DoubleSide, ShaderMaterial, SRGBColorSpace, VideoTexture, type Mesh } from 'three';

import { CHROMA_KEY, HOLOGRAM_LOOK, type HologramClip } from '@/hologram/config';

export const videoHologramInScene = true;

const HEIGHT = 1.9;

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

  void main() {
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

/**
 * Green-screen clip keyed in WebGL and stood up in the kitchen as a hologram.
 * Calls `onUnavailable` if the clip cannot be played, so the screen can show its fallback.
 */
export function VideoHologram({
  clip,
  replayKey = 0,
  onUnavailable,
}: {
  clip: HologramClip;
  replayKey?: number;
  onUnavailable?: () => void;
  /** Native only (the overlay needs it); the web plane is placed in the scene itself. */
  onScreenRect?: unknown;
}) {
  const mesh = useRef<Mesh>(null);
  const [aspect, setAspect] = useState(9 / 16);
  const [texture, setTexture] = useState<VideoTexture | null>(null);
  const uri = typeof clip.source === 'number' ? Asset.fromModule(clip.source).uri : clip.source;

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
    const video = document.createElement('video');
    video.crossOrigin = 'anonymous'; // Remote clips must be served with CORS headers to be read by WebGL.
    // Luca says his welcome once with sound, then keeps looping silently.
    video.loop = false;
    video.muted = false;
    video.playsInline = true;
    video.onended = () => {
      video.muted = true;
      video.loop = true;
      video.play().catch(() => undefined);
    };
    video.onerror = () => onUnavailable?.();
    const next = new VideoTexture(video);
    next.colorSpace = SRGBColorSpace;
    video.onloadedmetadata = () => {
      setAspect(video.videoWidth / video.videoHeight || 9 / 16);
      setTexture(next);
    };
    video.src = uri;
    // Browsers may block sound before the user has tapped the page: then play muted.
    video.play().catch(() => {
      video.muted = true;
      video.loop = true;
      video.play().catch(() => undefined);
    });
    return () => {
      setTexture(null);
      video.onloadedmetadata = null;
      video.onended = null;
      video.pause();
      video.removeAttribute('src');
      video.load();
      next.dispose();
    };
  }, [uri, onUnavailable, replayKey]);

  useFrame(({ camera, clock }) => {
    const key = { ...CHROMA_KEY, ...clip.key };
    const uniforms = mesh.current ? (mesh.current.material as ShaderMaterial).uniforms : null;
    if (!uniforms || !mesh.current) return;
    uniforms.uMap.value = texture;
    uniforms.uKey.value.set(key.color);
    uniforms.uSimilarity.value = key.similarity;
    uniforms.uSmoothness.value = key.smoothness;
    uniforms.uSpill.value = key.spill;
    uniforms.uHologram.value = key.hologramTint;
    uniforms.uBlackKey.value = key.blackKey;
    uniforms.uTime.value = clock.getElapsedTime();
    // Billboard around the vertical axis so the flat clip always faces the viewer.
    mesh.current.rotation.y = Math.atan2(camera.position.x, camera.position.z);
  });

  if (!texture) return null;
  return (
    <mesh ref={mesh} position={[0, HEIGHT / 2 + 0.02, 0]} material={material}>
      <planeGeometry args={[HEIGHT * aspect, HEIGHT]} />
    </mesh>
  );
}
