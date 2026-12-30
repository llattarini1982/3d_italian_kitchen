import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Color, DoubleSide, type Mesh, ShaderMaterial, SRGBColorSpace, Vector2, Vector4, VideoTexture } from 'three';

import { CHROMA_KEY, HOLOGRAM_LOOK, KITCHEN_BOWL, KITCHEN_BURNER, KITCHEN_CHEF, KITCHEN_FRAME, type HologramClip } from '@/hologram/config';
import { FRAME } from '@/studio/film';
import { dropFilm, takeFilm, uriOf } from '@/voice/films.web';
import { followVoice } from '@/voice/follow';

export const videoHologramInScene = true;

/** Metres between his points of light. The welcome film has 200 from cap to feet; close by, finer ones keep his face clear. */
const DOT = { whole: 0.00985, close: 0.007 };

/** Seconds to melt from one clip into the next. */
const FADE = 0.4;

/** Columns of a film that also shows the pot beside him, for each of the usual 496. */
const WIDE = 640 / 496;

const vertexShader = /* glsl */ `
  uniform float uPlane;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    // A wider plane grows to the right only: he stays where he is.
    vec3 place = position;
    place.x += uv.x * (uPlane - 1.0) * 2.0 * abs(position.x);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(place, 1.0);
  }
`;

// Keys in chroma (CbCr) space so shadows and highlights on the screen are removed too.
const fragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform sampler2D uFrom;
  uniform vec4 uCut;
  uniform vec4 uFromCut;
  uniform float uCounter;
  // What stands in front of the edge that hides him, in the new film and in the old one: 1 a pan, 2 a bowl, 3 a pan with a bowl beside it, 4 the same with tongs before them.
  uniform vec2 uStands;
  // How many usual frames wide the plane is, and the new film and the old one.
  uniform float uPlane;
  uniform vec2 uSpan;
  uniform float uFade;
  uniform float uPacked;
  // Points of light across and down the frame, or 0 for none.
  uniform vec2 uDots;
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
  // Or a film on flat magenta, of which "cut" is the part to show: red and blue both above green is background.
  vec4 packedClip(sampler2D map, vec4 cut, float stands, float span, vec2 at) {
    if (at.x > span) return vec4(0.0);
    float column = at.x * 496.0;
    at.x /= span;
    if (cut.z > 0.0) {
      at = cut.xy + at * cut.zw;
      if (min(at.x, at.y) < 0.01 || max(at.x, at.y) > 0.99) return vec4(0.0);
      vec3 seen = texture2D(map, at).rgb;
      float pink = max(0.0, min(seen.r, seen.b) - seen.g);
      // The films' magenta leans to red, so a shadow on it loses more red than blue.
      return vec4(max(seen.r - 1.4 * pink, min(seen.r, seen.g)), seen.g, seen.b - pink, 1.0 - smoothstep(0.1, 0.3, pink));
    }
    if (at.y < uCounter) {
      // The worktop hides him from here down, but not his bowl, the hand that holds it, or a pan beside it: their own mask is 140 rows lower, or 120 with tongs, which lie further forward.
      if (stands > 1.5) return vec4(texture2D(map, vec2(at.x, at.y * 0.5 + 0.5)).rgb, smoothstep(0.1, 0.9, texture2D(map, vec2(at.x, max(at.y - (stands > 3.5 ? 120.0 : 140.0) / 624.0, 0.004) * 0.5)).g));
      // The hob hides him from here down, but his pan stands on it: PAN's rim to its base, round at the corners.
      float side = (column - 250.5) / 81.0;
      if (stands < 0.5 || abs(side) > 1.0 || (1.0 - at.y) * 624.0 > 432.0 + 30.0 * sqrt(1.0 - side * side * side * side)) return vec4(0.0);
    }
    float y = clamp(at.y, 0.004, 0.996) * 0.5;
    return vec4(texture2D(map, vec2(at.x, y + 0.5)).rgb, smoothstep(0.1, 0.9, texture2D(map, vec2(at.x, y)).g));
  }

  // How bright he is at a place, and whether he is there at all.
  vec2 figure(vec2 at) {
    vec4 to = packedClip(uMap, uCut, uStands.x, uSpan.x, at);
    vec4 from = packedClip(uFrom, uFromCut, uStands.y, uSpan.y, at);
    float there = mix(from.a, to.a, uFade);
    vec3 body = mix(from.rgb * from.a, to.rgb * to.a, uFade) / max(there, 0.01);
    return vec2(clamp((dot(body, vec3(0.299, 0.587, 0.114)) - 0.12) / 0.68, 0.0, 1.0), there);
  }


  // From the deep blue of his shadows to nearly white, as in the welcome film.
  vec3 glow(float light) {
    vec3 low = mix(vec3(0.0, 0.17, 0.34), vec3(0.1, 0.76, 0.98), min(1.0, light * 2.0));
    return mix(low, vec3(0.92, 1.0, 1.0), max(0.0, light * 2.0 - 1.0));
  }

  void main() {
    // In usual frames from the left edge.
    vec2 at = vec2(vUv.x * uPlane, vUv.y);
    if (uDots.x > 0.5) {
      vec2 grid = at * uDots;
      vec2 cell = floor(grid);
      vec2 soft = figure(at);
      vec2 point = figure((cell + 0.5) / uDots);
      soft.x = pow(soft.x, 0.62);
      point.x = pow(point.x, 0.62);
      if (soft.y + point.y < 0.02) discard;
      float light = point.x - 0.2 * step(2.0, mod(cell.y + floor(uTime * 3.0), 3.0));
      light = clamp(light + 0.18 * step(abs(cell.y - fract(-uTime / 5.0) * uDots.y * 1.3), 3.0), 0.0, 1.0);
      // Points smaller than a few pixels would shimmer: they melt into an even glow.
      float dots = mix(1.0 - smoothstep(0.28, 0.44, length(fract(grid) - 0.5)), 0.41, smoothstep(0.3, 0.6, fwidth(grid.y)));
      dots *= step(0.4, point.y);
      vec3 colour = glow(light);
      // The kitchen is brighter than the dark room of the film, so he brings his own shade.
      vec3 body = glow(soft.x) * 0.7;
      gl_FragColor = vec4(mix(body, colour, dots), max(soft.y * 0.95, dots) * (0.97 + 0.03 * sin(uTime * 8.2)));
      return;
    }

    if (uPacked > 0.5) {
      vec4 to = packedClip(uMap, uCut, uStands.x, uSpan.x, at);
      vec4 from = packedClip(uFrom, uFromCut, uStands.y, uSpan.y, at);
      float shown = mix(from.a, to.a, uFade);
      if (shown < 0.01) discard;
      // Weight by the masks: a hidden pixel has no colour to give.
      vec3 body = mix(from.rgb * from.a, to.rgb * to.a, uFade) / shown;
      // Late sun from the window side, and shade where he stands close behind the worktop.
      body *= mix(vec3(1.07, 1.02, 0.95), vec3(0.99, 0.98, 0.98), min(at.x, 1.0)) * mix(0.72, 1.0, smoothstep(0.26, 0.42, vUv.y));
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

type Playing = { video: HTMLVideoElement; texture: VideoTexture; uri: string; cut?: HologramClip['cut']; stands: number; span: number };

function release({ video, texture }: Playing) {
  video.oncanplay = video.onloadeddata = video.onended = video.onerror = null;
  dropFilm(video);
  texture.dispose();
}

/** Just above the top of the island, in metres. */
const WORKTOP = 0.982;
/** The pan in a film with one: the lowest row of its base (of 624), and how far its base reaches towards the camera, in metres. */
const PAN = { base: 462, reach: 0.125 };
/** How far in front of the pan his tongs reach, in metres. */
const TONGS = { reach: 0.32 };
/** The back edge of the hob, in metres. */
const HOB = { back: -1.245, top: 1.003 };
/** The bowl in a film with one: the row of its base. And the back edge of the worktop it stands on, in metres. */
const BOWL = { base: 416, reach: 0 };
const ISLAND = { back: -1.25, top: 0.978 };
const NO_CUT: NonNullable<HologramClip['cut']> = [0, 0, 0, 0];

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
  /** Made for his recording: loaded ahead, and started by his voice. */
  const follows = !!clip.follow;
  const { packed = false, repeat = false, front = false } = clip;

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
          uCut: { value: new Vector4() },
          uFromCut: { value: new Vector4() },
          uCounter: { value: 0 },
          uStands: { value: new Vector2() },
          uPlane: { value: 1 },
          uSpan: { value: new Vector2(1, 1) },
          uFade: { value: 1 },
          uPacked: { value: 0 },
          uDots: { value: new Vector2() },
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

  // The cut and what stands in it belong to the film: they never change while the same one plays.
  const cut = useRef(clip.cut);
  const stands = useRef(0);
  const span = useRef(1);
  useEffect(() => {
    cut.current = clip.cut;
    stands.current = clip.cut ? 0 : clip.pan ? (clip.tongs ? 4 : clip.bowl ? 3 : 1) : clip.bowl ? 2 : 0;
    span.current = clip.wide ? WIDE : 1;
  });

  useEffect(() => {
    let loading: Playing | null = null;
    const start = (uri: string, muted: boolean) => {
      const early = follows && uri === take;
      const video = early ? takeFilm(uri) : document.createElement('video');
      if (!early) video.crossOrigin = 'anonymous'; // Remote clips must be served with CORS headers to be read by WebGL.
      video.playsInline = true;
      video.muted = muted;
      const texture = new VideoTexture(video);
      texture.colorSpace = SRGBColorSpace;
      const next = { video, texture, uri, cut: uri === take ? cut.current : undefined, stands: stands.current, span: span.current };
      loading = next;
      video.onerror = () => onUnavailable?.();
      const show = () => {
        video.oncanplay = video.onloadeddata = null;
        loading = null;
        // A film that stands still sends no new picture by itself.
        texture.needsUpdate = true;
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
      if (early) {
        // Loaded ahead, `loadeddata` may be over already. `canplay` comes again when it has moved to where his voice begins.
        if (video.readyState > 2) show();
        else video.oncanplay = show;
        return;
      }
      video.onloadeddata = show;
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
  }, [take, rest, repeat, follows, onUnavailable, replayKey, silent]);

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

  const frame = KITCHEN_FRAME[front ? 'front' : packed ? 'packed' : 'full'];
  const plane = packed && !front ? WIDE : 1;
  const base = frame.top - (front ? 0 : KITCHEN_CHEF.drop) - frame.height / 2;
  const height = useRef(base);

  useFrame(({ camera, clock }, delta) => {
    if (!mesh.current?.parent || !shown.current) return;
    // Where he stands: ChefHologram moves him.
    const place = mesh.current.parent.position;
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
    if (clip.follow && shown.current.uri === take) followVoice(video, clip.follow);
    const lift = shown.current.uri === take ? (clip.lift ?? 0) : 0;
    // A pan stands on the burner, a bowl on the worktop: the picture moves there from behind the worktop, smaller by as much, so he looks the same.
    const standing = shown.current.stands > 0;
    const spot = shown.current.stands === 2 ? { x: place.x, z: KITCHEN_BOWL.z, top: WORKTOP, ...BOWL, edge: ISLAND } : { ...KITCHEN_BURNER, ...PAN, edge: HOB };
    const away = Math.hypot(camera.position.x - spot.x, camera.position.z - spot.z);
    const closer = away / Math.hypot(camera.position.x - place.x, camera.position.z - place.z);
    const foot = camera.position.y - ((camera.position.y - spot.top) * away) / (away - spot.reach);
    const stand = camera.position.y + (foot - camera.position.y) / closer - frame.height * (0.5 - spot.base / 624);
    height.current += ((standing ? stand : base + lift) - height.current) * (1 - Math.exp(-delta * 9));
    // He stands behind the worktop, but the board of a studio film lies on it: bring the picture towards the camera
    // until the front of the board rests there. Smaller by as much, it looks the same, only in front of the worktop.
    const onTop = !!(shown.current.cut ?? leaving.current?.cut);
    const board = height.current + frame.height * (0.5 - FRAME.front / FRAME.height);
    const near = standing ? closer : onTop ? Math.min(1, (camera.position.y - WORKTOP) / (camera.position.y - board)) : 1;
    mesh.current.position.set((camera.position.x - place.x) * (1 - near), camera.position.y + (height.current - camera.position.y) * near, (camera.position.z - place.z) * (1 - near));
    if (standing) mesh.current.position.setX(spot.x - place.x).setZ(spot.z - place.z);
    mesh.current.scale.setScalar(near);
    // Then the worktop no longer hides the legs of his other films while they melt into each other.
    const edge = camera.position.y - ((camera.position.y - spot.edge.top) * away) / (away + spot.z - spot.edge.back);
    uniforms.uCounter.value = standing ? 0.5 + (edge - mesh.current.position.y) / (frame.height * near) : onTop ? 1 - FRAME.counter / FRAME.height : 0;
    // His tongs lie further forward than the pan: the whole picture comes towards the camera, smaller by as much, or the worktop would cut them off.
    if (shown.current.stands === 4) {
      const nearer = 1 - TONGS.reach / away;
      mesh.current.position.set(
        (mesh.current.position.x + place.x - camera.position.x) * nearer + camera.position.x - place.x,
        (mesh.current.position.y - camera.position.y) * nearer + camera.position.y,
        (mesh.current.position.z + place.z - camera.position.z) * nearer + camera.position.z - place.z,
      );
      mesh.current.scale.setScalar(near * nearer);
    }
    uniforms.uStands.value.set(shown.current.stands, (leaving.current ?? shown.current).stands);
    uniforms.uPlane.value = plane;
    uniforms.uSpan.value.set(shown.current.span, (leaving.current ?? shown.current).span);
    uniforms.uMap.value = shown.current.texture;
    uniforms.uFrom.value = (leaving.current ?? shown.current).texture;
    uniforms.uCut.value.set(...(shown.current.cut ?? NO_CUT));
    uniforms.uFromCut.value.set(...((leaving.current ?? shown.current).cut ?? NO_CUT));
    uniforms.uFade.value = fade.current;
    uniforms.uPacked.value = packed ? 1 : 0;
    // His hologram is drawn like his welcome film. In his own colours he has no points.
    const dot = front ? DOT.whole : packed && key.hologramTint > 0 ? DOT.close : Infinity;
    uniforms.uDots.value.set(frame.width / dot, frame.height / dot);
    uniforms.uKey.value.set(key.color);
    uniforms.uSimilarity.value = key.similarity;
    uniforms.uSmoothness.value = key.smoothness;
    uniforms.uSpill.value = key.spill;
    uniforms.uHologram.value = key.hologramTint;
    uniforms.uBlackKey.value = key.blackKey;
    uniforms.uTime.value = clock.getElapsedTime();
    // Turn around the vertical axis so the flat clip always faces the viewer. But what he puts into the pot has to stay over it.
    mesh.current.rotation.y = shown.current.span > 1 ? 0 : Math.atan2(camera.position.x - place.x, camera.position.z - place.z);
  });

  if (!ready) return null;
  return (
    // Drawn after the see-through things behind him (the wall sign, and the steam when he is in front), whatever the angle.
    <mesh ref={mesh} position-y={base} material={material} renderOrder={front ? 4 : 2} visible={!hidden}>
      <planeGeometry args={[frame.width, frame.height]} />
    </mesh>
  );
}
