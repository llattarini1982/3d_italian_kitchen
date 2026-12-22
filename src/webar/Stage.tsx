import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import {
  ACESFilmicToneMapping,
  CylinderGeometry,
  Group,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  Plane,
  PMREMGenerator,
  Raycaster,
  Vector2,
  Vector3,
  type DirectionalLight,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

import type { Station, StationCamera, StationClip } from '@/data/types';

import { ASSETS } from './assets';
import { Chef, type ChefChoice, type ChefCue } from './Chef';
import { Effects } from './Effects';
import { exploreState, firstSteps, samplePractice, sampleStation, type Snapshot } from './engine';
import { createProp, disposeModels, disposeProp, dressProp, loadModel, type Prop } from './models';

export type Mode = 'explore' | 'cook' | 'practice';

/** Moves every frame without re-rendering React. The page writes it, the stage advances `time`. */
export type Playback = { mode: Mode; step: number; time: number; playing: boolean; done: number };

export type StageHandle = { resetPlacement: () => void; resetView: () => void };

export type StageProps = {
  station: Station;
  playback: RefObject<Playback>;
  /** Same values as playback, as props, for what React must react to. */
  mode: Mode;
  step: number;
  labels: Record<string, string>;
  showLabels: boolean;
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** Practice: something was dropped on (or paired with) a container. */
  onDrop: (item: string, target: string) => void;
  onStepEnd: () => void;
  onProgress: (loaded: number, total: number) => void;
  chef: ChefChoice;
  cue: ChefCue;
  speaking: RefObject<boolean>;
  onSpeaking: (speaking: boolean) => void;
  session: XRSession | null;
  onPlaced: (placed: boolean) => void;
  onSurface: (found: boolean) => void;
  handle: RefObject<StageHandle | null>;
  /** Share of the screen height the instruction card covers. */
  inset: number;
  /** Pixels a side panel covers on the right of a wide screen. */
  insetRight: number;
};

const FOV = 34;
const CONTAINERS = ['pot', 'pan', 'bowl', 'plate'];
const TAP_PX = 9;
/** Height the title takes at the top; the picture is centred between it and the card. */
const TOP_BAR = 62;
/** Levels the page steps down through when a phone cannot keep up. */
const QUALITY = [
  { dpr: 2, shadow: 2048 },
  { dpr: 1.5, shadow: 1024 },
  { dpr: 1, shadow: 0 },
];

const metrics = {
  fps: 0,
  quality: 0,
  calls: 0,
  triangles: 0,
  geometries: 0,
  textures: 0,
  loaded: 0,
  failed: [] as string[],
  placed: false,
  snapshot: undefined as Snapshot | undefined,
  screen: undefined as ((id: string) => [number, number]) | undefined,
};
declare global {
  /** Live numbers for the performance checks in docs/webar/TESTING.md. */
  var __WEBAR__: typeof metrics;
}
globalThis.__WEBAR__ = metrics;

/** Shown if a model cannot be downloaded: a small dish. Its label still says what it is. */
function missingProp(): Prop {
  const material = new MeshStandardMaterial({ color: '#d9c7a8', roughness: 0.7, transparent: true, opacity: 0.8 });
  const mesh = new Mesh(new CylinderGeometry(0.04, 0.035, 0.014, 32), material);
  mesh.position.y = 0.007;
  const root = new Group();
  root.add(mesh);
  return { root, skins: [{ material, base: material.color.clone(), opacity: 0.8, transparent: true }], animations: [] };
}

function KitchenLight({ arScale, shadow }: { arScale: number; shadow: number }) {
  const { gl, scene } = useThree();
  const light = useRef<DirectionalLight>(null);
  useEffect(() => {
    const generator = new PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const target = generator.fromScene(room, 0.04);
    scene.environment = target.texture;
    scene.environmentIntensity = 0.62;
    return () => {
      scene.environment = null;
      target.dispose();
      room.dispose();
      generator.dispose();
    };
  }, [gl, scene]);
  useEffect(() => {
    if (!light.current || !shadow) return;
    // The shadow camera ignores the station's scale, so its box has to follow it.
    const { camera } = light.current.shadow;
    camera.left = camera.bottom = -1.05 * arScale;
    camera.right = camera.top = 1.05 * arScale;
    camera.near = 0.2 * arScale;
    camera.far = 4.5 * arScale;
    camera.updateProjectionMatrix();
  }, [arScale, shadow]);
  return (
    <>
      <hemisphereLight args={['#fff3df', '#b98f68', 0.55]} />
      {/* Late sun from the Tuscan window, behind and to the left. */}
      <directionalLight
        key={shadow}
        ref={light}
        position={[-1.1, 1.9, 0.9]}
        intensity={2.3}
        color="#ffe3b8"
        castShadow={shadow > 0}
        shadow-mapSize={[shadow || 1, shadow || 1]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.004}
      />
      <directionalLight position={[1.4, 0.9, -0.8]} intensity={0.55} color="#cfe0ff" />
    </>
  );
}

/** Lowers the resolution, then the shadows, when frames take too long. */
function useAutoQuality() {
  // `?quality=0` (best) to `2` holds one level, to compare them on a real phone.
  const [fixed] = useState(() => new URLSearchParams(location.search).get('quality'));
  const [level, setLevel] = useState(() => Math.min(QUALITY.length - 1, Math.max(0, Number(fixed) || 0)));
  const { gl, setDpr } = useThree();
  const window_ = useRef({ start: 0, frames: 0, slow: 0 });
  useEffect(() => {
    setDpr(Math.min(globalThis.devicePixelRatio || 1, QUALITY[level].dpr));
    metrics.quality = level;
  }, [level, setDpr]);
  useFrame(() => {
    const now = performance.now();
    const w = window_.current;
    // A hidden tab or a long stall is not a slow phone.
    if (document.hidden || now - w.start > 3000) {
      window_.current = { start: now, frames: 0, slow: w.slow };
      return;
    }
    w.frames += 1;
    if (now - w.start < 1000) return;
    metrics.fps = Math.round((w.frames * 1000) / (now - w.start));
    Object.assign(metrics, { calls: gl.info.render.calls, triangles: gl.info.render.triangles, geometries: gl.info.memory.geometries, textures: gl.info.memory.textures });
    const slow = metrics.fps < 34 ? w.slow + 1 : 0;
    // Three slow seconds in a row, so one busy moment while loading does not count.
    if (slow >= 3 && fixed === null && level < QUALITY.length - 1) {
      setLevel(level + 1);
      window_.current = { start: now, frames: 0, slow: 0 };
    } else window_.current = { start: now, frames: 0, slow };
  });
  return QUALITY[level];
}

function Kitchen(props: StageProps & { surface: RefObject<HTMLDivElement | null>; labelLayer: RefObject<HTMLDivElement | null> }) {
  const { station, playback, mode, step, labels, showLabels, selected, session, surface, labelLayer, inset, insetRight, handle } = props;
  const { gl, camera, size } = useThree();
  const quality = useAutoQuality();
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });

  const world = useRef<Group>(null);
  const counter = useRef<Group>(null);
  const reticle = useRef<Group>(null);
  const items = useRef(new Map<string, Prop>());
  const snapshot = useRef<Snapshot>(exploreState(station));
  const clip = useRef<StationClip>('idle');
  const placement = useRef({ placed: false, scale: 1, surface: false, anchor: null as XRAnchor | null, hit: null as XRHitTestResult | null });
  const drag = useRef<{ id: string; carried: string[]; offset: Vector3 } | null>(null);
  /** What is left of a drag after letting go; eases to zero so things never snap. */
  const residue = useRef(new Map<string, Vector3>());
  const inAR = !!session;
  const arScale = session ? station.arScale : 1;

  // ---------------------------------------------------------------- loading, step by step
  const first = useMemo(() => firstSteps(station), [station]);
  useEffect(() => {
    let alive = true;
    // Explore needs what step 1 lays out; Practice needs everything; cooking stays one step ahead.
    const horizon = mode === 'practice' ? Infinity : mode === 'explore' ? 0 : step;
    const now = station.objects.filter((object) => (first[object.id] ?? 0) <= horizon);
    const soon = station.objects.filter((object) => (first[object.id] ?? 0) === horizon + 1);
    let loaded = now.filter((object) => items.current.has(object.id)).length;
    const report = () => alive && latest.current.onProgress(loaded, now.length);
    report();
    const load = async (object: (typeof now)[number], counted: boolean) => {
      if (items.current.has(object.id)) return;
      let prop: Prop;
      try {
        prop = createProp(await loadModel(ASSETS[object.asset].glb));
      } catch (error) {
        console.warn(`${object.asset} could not be loaded, showing a stand-in dish.`, error);
        metrics.failed.push(object.asset);
        prop = missingProp();
      }
      // Another effect run may have added it while this one waited.
      if (!alive || items.current.has(object.id)) return disposeProp(prop);
      prop.root.rotation.order = 'YXZ';
      prop.root.visible = false;
      prop.root.userData.id = object.id;
      items.current.set(object.id, prop);
      counter.current?.add(prop.root);
      metrics.loaded = items.current.size;
      if (counted) {
        loaded += 1;
        report();
      }
    };
    const byPriority = [...now].sort((a, b) => ASSETS[a.asset].priority - ASSETS[b.asset].priority);
    void Promise.all(byPriority.map((object) => load(object, true))).then(() => {
      if (alive) return Promise.all(soon.map((object) => load(object, false)));
    });
    return () => {
      alive = false;
    };
  }, [station, first, mode, step]);

  useEffect(() => {
    const loaded = items.current;
    return () => {
      loaded.forEach(disposeProp);
      loaded.clear();
      disposeModels();
    };
  }, []);

  // ---------------------------------------------------------------- camera (3D mode)
  const controls = useRef<OrbitControls | null>(null);
  const flight = useRef<{ position: Vector3; target: Vector3 } | null>(null);
  const [viewKey, setViewKey] = useState(0);
  useEffect(() => {
    const orbit = new OrbitControls(camera, gl.domElement);
    orbit.enableDamping = true;
    orbit.dampingFactor = 0.08;
    orbit.enablePan = false;
    orbit.minDistance = 0.35;
    orbit.maxDistance = 7;
    orbit.minPolarAngle = 0.25;
    orbit.maxPolarAngle = 1.5;
    orbit.minAzimuthAngle = -1.25;
    orbit.maxAzimuthAngle = 1.25;
    orbit.addEventListener('start', () => (flight.current = null));
    controls.current = orbit;
    return () => orbit.dispose();
  }, [camera, gl]);

  useEffect(() => {
    if (inAR || !(camera instanceof PerspectiveCamera)) return;
    let view: StationCamera = mode === 'cook' ? station.steps[step].camera : station.overview;
    const object = selected ? station.objects.find((item) => item.id === selected) : null;
    if (object) {
      const [w, h, d] = ASSETS[object.asset].size;
      const at = snapshot.current.objects[object.id].position;
      view = { target: [at[0], at[1] + h / 2, at[2]], width: Math.max(0.24, Math.max(w, h, d) * 2.1), elevation: 32, azimuth: at[0] * 18 };
    }
    camera.fov = FOV;
    camera.aspect = size.width / size.height;
    // Centres the picture in the part of the screen the card leaves free.
    const top = TOP_BAR / size.height;
    camera.setViewOffset(size.width, size.height, insetRight / 2, ((inset - top) * size.height) / 2, size.width, size.height);
    const tan = Math.tan(MathUtils.degToRad(FOV / 2));
    const free = 1 - inset - top;
    const target = new Vector3(...view.target);
    let { width } = view;
    let height = width * 0.62;
    let elevation = view.elevation ?? 25;
    if (!object) {
      // Every view shows the work and the whole of Luca, never only his legs.
      elevation = Math.min(elevation, 27);
      if (mode === 'cook') {
        const left = Math.min(target.x - width * 0.3, -0.24);
        const right = Math.max(target.x + width * 0.3, 0.24);
        width = (right - left) * 1.16;
        target.x = (left + right) / 2;
      }
      const cos = Math.cos(MathUtils.degToRad(elevation));
      const sin = Math.sin(MathUtils.degToRad(elevation));
      const head = station.chef.height * cos - station.chef.position[2] * sin;
      const front = target.y * cos - target.z * sin - (mode === 'cook' ? 0.24 : 0.34);
      height = (head - front) * 1.02;
      target.y = ((head + front) / 2 + target.z * sin) / cos;
    }
    const wide = width / 2 / (tan * camera.aspect * (1 - insetRight / size.width));
    const tall = height / 2 / (tan * free);
    // On a tall phone the whole counter would be a thin strip: crop its ends a little instead.
    const distance = Math.max(tall, mode !== 'cook' && wide > tall * 1.35 && !object ? wide * 0.86 : wide);
    const position = new Vector3()
      .setFromSphericalCoords(distance, MathUtils.degToRad(90 - elevation), MathUtils.degToRad((view.azimuth ?? 0) * (mode === 'cook' ? 0.6 : 1)))
      .add(target);
    if (flight.current === null && viewKey === 0 && !controls.current?.target.lengthSq()) {
      camera.position.copy(position);
      controls.current?.target.copy(target);
    }
    flight.current = { position, target };
  }, [camera, size, station, mode, step, selected, inset, insetRight, inAR, viewKey]);

  // ---------------------------------------------------------------- AR session
  useEffect(() => {
    const group = world.current!;
    const place = placement.current;
    const rest = () => {
      Object.assign(place, { placed: false, scale: 1, surface: false, anchor: null, hit: null });
      metrics.placed = false;
      group.position.set(0, 0, 0);
      group.rotation.set(0, 0, 0);
    };
    if (!session) {
      rest();
      group.scale.setScalar(1);
      group.visible = true;
      return;
    }
    let source: XRHitTestSource | null = null;
    let ended = false;
    rest();
    group.visible = false;
    group.scale.setScalar(station.arScale);
    (async () => {
      gl.xr.setReferenceSpaceType('local');
      await gl.xr.setSession(session);
      const viewer = await session.requestReferenceSpace('viewer');
      source = (await session.requestHitTestSource?.({ space: viewer })) ?? null;
      if (ended) source?.cancel();
      hitSource.current = source;
    })().catch((error) => {
      console.warn('AR could not start.', error);
      session.end().catch(() => undefined);
    });
    const end = () => {
      ended = true;
      hitSource.current = null;
    };
    session.addEventListener('end', end);
    return () => {
      end();
      session.removeEventListener('end', end);
    };
  }, [session, gl, station]);
  const hitSource = useRef<XRHitTestSource | null>(null);

  const placeHere = useCallback(() => {
    const place = placement.current;
    const group = world.current;
    if (!place.surface || !group || !reticle.current) return;
    group.position.copy(reticle.current.position);
    // The cook's side of the counter faces the phone.
    const eye = camera.getWorldPosition(new Vector3());
    group.rotation.set(0, Math.atan2(eye.x - group.position.x, eye.z - group.position.z), 0);
    group.scale.setScalar(station.arScale * place.scale);
    group.visible = true;
    place.placed = true;
    metrics.placed = true;
    // An anchor lets the phone correct the spot as it learns the room.
    place.hit
      ?.createAnchor?.()
      ?.then((anchor) => (place.anchor = anchor))
      .catch(() => undefined);
    latest.current.onPlaced(true);
  }, [camera, station]);

  useEffect(() => {
    handle.current = {
      resetPlacement: () => {
        placement.current.placed = false;
        placement.current.anchor = null;
        metrics.placed = false;
        if (gl.xr.isPresenting && world.current) world.current.visible = false;
        latest.current.onPlaced(false);
      },
      resetView: () => setViewKey((value) => value + 1),
    };
  }, [handle, gl]);

  // ---------------------------------------------------------------- touch: tap, drag food, move the station
  useEffect(() => {
    const element = surface.current;
    if (!element) return;
    const ray = new Raycaster();
    const ndc = new Vector2();
    const plane = new Plane(new Vector3(0, 1, 0), 0);
    const point = new Vector3();
    const pointers = new Map<number, { x: number; y: number }>();
    let start = { x: 0, y: 0, time: 0, moved: false };
    let pinch: { distance: number; angle: number; scale: number; turn: number } | null = null;

    const aim = (event: { clientX: number; clientY: number }) => {
      const box = element.getBoundingClientRect();
      ndc.set(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2);
      ray.setFromCamera(ndc, camera);
    };
    const present = (id: string) => (snapshot.current.objects[id]?.presence ?? 0) > 0.5;
    const pick = (event: { clientX: number; clientY: number }, allowed?: (id: string) => boolean): string | null => {
      aim(event);
      const roots = [...items.current].filter(([id, prop]) => prop.root.visible && present(id) && (!allowed || allowed(id)));
      for (const hit of ray.intersectObjects(roots.map(([, prop]) => prop.root), true)) {
        let node = hit.object;
        while (node.parent && !node.userData.id) node = node.parent;
        if (node.userData.id) return node.userData.id;
      }
      // Small things are hard to hit with a finger: take the nearest one close by.
      const box = element.getBoundingClientRect();
      let best: string | null = null;
      let nearest = 34;
      for (const [id, prop] of roots) {
        prop.root.getWorldPosition(point).project(camera);
        const distance = Math.hypot(((point.x + 1) / 2) * box.width - (event.clientX - box.left), ((1 - point.y) / 2) * box.height - (event.clientY - box.top));
        if (distance < nearest) [best, nearest] = [id, distance];
      }
      return best;
    };
    /** Where the finger points on a horizontal plane at `height` (station space), in station space. */
    const onPlane = (event: { clientX: number; clientY: number }, height: number) => {
      const group = world.current!;
      aim(event);
      plane.constant = -(group.position.y + height * group.scale.y);
      const hit = ray.ray.intersectPlane(plane, point);
      return hit ? group.worldToLocal(hit.clone()) : null;
    };
    const movable = (id: string) => latest.current.station.practice.tasks.some((task) => task.item === id) || /^egg-\d/.test(id);

    const down = (event: PointerEvent) => {
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      start = { x: event.clientX, y: event.clientY, time: performance.now(), moved: pointers.size > 1 };
      if (pointers.size === 1 && playback.current.mode === 'practice' && (!gl.xr.isPresenting || placement.current.placed)) {
        const id = pick(event, movable);
        if (id) {
          const at = snapshot.current.objects[id].position;
          // Things inside a bowl travel with it.
          const carried = Object.entries(snapshot.current.objects)
            .filter(([other, state]) => other !== id && state.presence > 0.5 && state.position[1] > at[1] && Math.hypot(state.position[0] - at[0], state.position[2] - at[2]) < 0.05)
            .map(([other]) => other);
          drag.current = { id, carried, offset: new Vector3() };
          if (controls.current) controls.current.enabled = false;
        }
      }
      if (pointers.size === 2 && gl.xr.isPresenting) {
        const [a, b] = [...pointers.values()];
        pinch = { distance: Math.hypot(a.x - b.x, a.y - b.y), angle: Math.atan2(a.y - b.y, a.x - b.x), scale: placement.current.scale, turn: world.current!.rotation.y };
      }
    };
    const move = (event: PointerEvent) => {
      const before = pointers.get(event.pointerId);
      if (!before) return;
      const from = { clientX: before.x, clientY: before.y };
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > TAP_PX) start.moved = true;
      if (!start.moved) return;
      if (drag.current) {
        const lift = 0.16;
        const at = onPlane(event, lift);
        const [x, y, z] = snapshot.current.objects[drag.current.id].position;
        if (at) drag.current.offset.set(MathUtils.clamp(at.x, -0.8, 0.8) - x, lift - y, MathUtils.clamp(at.z, -0.5, 0.55) - z);
        return;
      }
      if (!gl.xr.isPresenting || !placement.current.placed) return;
      const group = world.current!;
      if (pinch && pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const place = placement.current;
        place.scale = MathUtils.clamp((pinch.scale * Math.hypot(a.x - b.x, a.y - b.y)) / Math.max(1, pinch.distance), 0.4, 2.6);
        group.scale.setScalar(station.arScale * place.scale);
        group.rotation.y = pinch.turn - (Math.atan2(a.y - b.y, a.x - b.x) - pinch.angle);
      } else if (pointers.size === 1) {
        const a = onPlane(from, 0);
        const b = onPlane(event, 0);
        if (!a || !b) return;
        const delta = group.localToWorld(b).sub(group.localToWorld(a));
        if (delta.length() > 0.5) return; // Pointing at the horizon.
        group.position.add(delta);
        placement.current.anchor = null;
      }
    };
    const up = (event: PointerEvent) => {
      if (!pointers.delete(event.pointerId)) return;
      if (pointers.size < 2) pinch = null;
      const held = drag.current;
      drag.current = null;
      if (controls.current) controls.current.enabled = true;
      if (held) {
        [held.id, ...held.carried].forEach((id) => residue.current.set(id, held.offset.clone()));
        const [x, , z] = snapshot.current.objects[held.id].position;
        const at = { x: x + held.offset.x, z: z + held.offset.z };
        const near = CONTAINERS.filter((id) => id !== held.id && present(id))
          .map((id) => ({ id, distance: Math.hypot(snapshot.current.objects[id].position[0] - at.x, snapshot.current.objects[id].position[2] - at.z) }))
          .sort((a, b) => a.distance - b.distance)[0];
        if (start.moved) {
          if (near && near.distance < 0.19) latest.current.onDrop(held.id, near.id);
          return;
        }
      }
      if (event.type === 'pointercancel' || start.moved || pointers.size || performance.now() - start.time > 500) return;
      if (gl.xr.isPresenting && !placement.current.placed) placeHere();
      else latest.current.onSelect(pick(event));
    };
    element.addEventListener('pointerdown', down, true);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      element.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [surface, camera, gl, station, playback, placeHere]);

  // ---------------------------------------------------------------- labels
  const tags = useRef(new Map<string, HTMLElement>());
  useEffect(() => {
    const layer = labelLayer.current!;
    const map = tags.current;
    map.clear();
    layer.replaceChildren(
      ...Object.entries(labels).map(([id, text]) => {
        const tag = document.createElement('span');
        tag.className = 'webar-tag';
        tag.textContent = text;
        map.set(id, tag);
        return tag;
      }),
    );
    return () => layer.replaceChildren();
  }, [labels, labelLayer]);

  // ---------------------------------------------------------------- every frame
  const ended = useRef('');
  const spot = useMemo(() => new Vector3(), []);
  useFrame((_, rawDelta, xrFrame?: XRFrame) => {
    const delta = Math.min(rawDelta, 0.1);
    const play = playback.current;

    if (xrFrame) {
      const space = gl.xr.getReferenceSpace();
      const place = placement.current;
      if (space && !place.placed && hitSource.current) {
        const hit = xrFrame.getHitTestResults(hitSource.current)[0];
        const pose = hit?.getPose(space);
        if (!!pose !== place.surface) latest.current.onSurface(!!pose);
        place.surface = !!pose;
        place.hit = hit ?? null;
        if (pose && reticle.current) {
          const { x, y, z } = pose.transform.position;
          reticle.current.position.lerp(spot.set(x, y, z), reticle.current.visible ? 0.35 : 1);
        }
      }
      if (reticle.current) reticle.current.visible = !place.placed && place.surface;
      const pose = place.anchor && space ? xrFrame.getPose(place.anchor.anchorSpace, space) : null;
      if (pose && world.current) world.current.position.set(pose.transform.position.x, pose.transform.position.y, pose.transform.position.z);
    } else {
      if (reticle.current) reticle.current.visible = false;
      if (flight.current && controls.current) {
        const ease = 1 - Math.exp(-delta * 3.6);
        camera.position.lerp(flight.current.position, ease);
        controls.current.target.lerp(flight.current.target, ease);
        if (camera.position.distanceTo(flight.current.position) < 0.002) flight.current = null;
      }
      controls.current?.update();
    }

    // Time only runs once this step's things are here (and, in AR, on the counter).
    const waiting = xrFrame && !placement.current.placed;
    if (play.playing && !waiting) play.time += delta;
    let duration = Infinity;
    if (play.mode === 'cook') {
      duration = station.steps[play.step].duration;
      snapshot.current = sampleStation(station, play.step, Math.min(play.time, duration));
    } else if (play.mode === 'practice') {
      duration = play.done ? station.practice.tasks[play.done - 1].duration : 0;
      snapshot.current = samplePractice(station, play.done, Math.min(play.time, duration));
    } else snapshot.current = exploreState(station);
    clip.current = snapshot.current.clip;
    const key = `${play.mode}:${play.step}:${play.done}`;
    if (play.time < duration) ended.current = '';
    else if (ended.current !== key) {
      ended.current = key;
      latest.current.onStepEnd();
    }

    const held = drag.current;
    for (const [id, prop] of items.current) {
      const state = snapshot.current.objects[id];
      const { root } = prop;
      root.visible = state.presence > 0.01;
      if (!root.visible) continue;
      root.position.set(...state.position);
      const extra = held && (held.id === id || held.carried.includes(id)) ? held.offset : residue.current.get(id);
      if (extra) {
        root.position.add(extra);
        if (extra !== held?.offset && extra.multiplyScalar(Math.exp(-delta * 9)).lengthSq() < 1e-6) residue.current.delete(id);
      }
      root.rotation.set(MathUtils.degToRad(state.rotation[0]), MathUtils.degToRad(state.rotation[1]), MathUtils.degToRad(state.rotation[2]));
      // A tiny overshoot as things land on the counter.
      const p = state.presence;
      const pop = state.style === 'pop' ? p + Math.sin(p * Math.PI) * 0.12 : 1;
      root.scale.set(state.scale[0] * pop, state.scale[1] * pop, state.scale[2] * pop);
      const chosen = latest.current.selected === id && play.mode !== 'explore' ? 0.8 : 0;
      dressProp(prop, { fade: state.style === 'fade' ? p : 1, tint: state.tint, highlight: Math.max(state.highlight, chosen, held?.id === id ? 0.6 : 0) });
    }
    metrics.snapshot = snapshot.current;

    // Labels follow their object on the page, so text stays sharp and readable by screen readers.
    const { width, height } = size;
    const project = (id: string): [number, number] | null => {
      const prop = items.current.get(id);
      if (!prop?.root.visible || !world.current?.visible) return null;
      prop.root.getWorldPosition(spot);
      const asset = station.objects.find((object) => object.id === id)!.asset;
      spot.y += (ASSETS[asset].size[1] + 0.02) * world.current.scale.y;
      spot.project(camera);
      return spot.z > 1 ? null : [((spot.x + 1) / 2) * width, ((1 - spot.y) / 2) * height];
    };
    metrics.screen = (id) => project(id) ?? [-1, -1];
    const taken: [number, number, number][] = [];
    for (const [id, tag] of tags.current) {
      const state = snapshot.current.objects[id];
      const raw = play.mode === 'explore' && showLabels && !selected && !!station.objects.find((object) => object.id === id)?.ingredient;
      const wanted = state.highlight > 0.2 || selected === id || raw || held?.id === id;
      const at = wanted ? project(id) : null;
      tag.style.opacity = at ? '1' : '0';
      if (at) {
        const half = tag.offsetWidth / 2 + 8;
        const x = Math.min(width - half, Math.max(half, at[0]));
        let y = Math.max(96, at[1]);
        // Labels never cover each other: a crowded one moves up to the next free line.
        while (taken.some(([tx, ty, th]) => Math.abs(tx - x) < half + th && Math.abs(ty - y) < 32)) y -= 4;
        taken.push([x, y, half - 8]);
        tag.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
      }
    }
  });

  return (
    <>
      <group ref={world}>
        <KitchenLight arScale={arScale} shadow={quality.shadow} />
        <group ref={counter} />
        {inAR ? (
          // The real counter shows through; only the shadows are drawn on it.
          <mesh rotation-x={-Math.PI / 2} position-y={0.0005} receiveShadow>
            <planeGeometry args={[2.4, 2]} />
            <shadowMaterial opacity={0.34} />
          </mesh>
        ) : (
          <CounterTop />
        )}
        <group position={station.chef.position}>
          <Chef choice={props.chef} height={station.chef.height} cue={props.cue} clip={clip} speaking={props.speaking} onSpeaking={props.onSpeaking} />
        </group>
        <Effects snapshot={snapshot} />
      </group>
      <group ref={reticle} visible={false}>
        <mesh rotation-x={-Math.PI / 2}>
          <ringGeometry args={[0.105, 0.12, 48]} />
          <meshBasicMaterial color="#f7ecd8" transparent opacity={0.95} />
        </mesh>
        <mesh rotation-x={-Math.PI / 2}>
          <circleGeometry args={[0.012, 24]} />
          <meshBasicMaterial color="#c4533a" />
        </mesh>
      </group>
    </>
  );
}

const DOORS = 4;

function CounterTop() {
  const [prop, setProp] = useState<Prop | null>(null);
  useEffect(() => {
    let alive = true;
    let made: Prop | null = null;
    loadModel(ASSETS['counter-top'].glb)
      .then((gltf) => {
        if (alive) setProp((made = createProp(gltf)));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      if (made) disposeProp(made);
    };
  }, []);
  if (!prop) return null;
  const [width, thick, depth] = ASSETS['counter-top'].size;
  const door = (width - 0.12) / DOORS;
  return (
    <>
      <primitive object={prop.root} />
      {/* The painted cabinet the marble rests on, so the counter stands in the room. */}
      <group position={[0, -thick, 0]}>
        <mesh position={[0, -0.45, -0.03]}>
          <boxGeometry args={[width - 0.08, 0.9, depth - 0.1]} />
          <meshStandardMaterial color="#5a6440" roughness={0.62} />
        </mesh>
        {Array.from({ length: DOORS }, (_, i) => (
          <group key={i} position={[(i - (DOORS - 1) / 2) * door, -0.45, depth / 2 - 0.08]}>
            {[-1, 1].map((side) => (
              <group key={side}>
                <mesh position={[side * (door / 2 - 0.035), 0, 0.01]} castShadow receiveShadow>
                  <boxGeometry args={[0.05, 0.8, 0.022]} />
                  <meshStandardMaterial color="#66714a" roughness={0.58} />
                </mesh>
                <mesh position={[0, side * 0.375, 0.01]} castShadow receiveShadow>
                  <boxGeometry args={[door - 0.12, 0.05, 0.022]} />
                  <meshStandardMaterial color="#66714a" roughness={0.58} />
                </mesh>
              </group>
            ))}
            <mesh position={[(i % 2 ? -1 : 1) * (door / 2 - 0.035), 0.2, 0.032]} castShadow>
              <sphereGeometry args={[0.011, 20, 14]} />
              <meshStandardMaterial color="#b98d4c" roughness={0.3} metalness={1} />
            </mesh>
          </group>
        ))}
      </group>
    </>
  );
}

export default function Stage(props: StageProps) {
  const surface = useRef<HTMLDivElement>(null);
  const labelLayer = useRef<HTMLDivElement>(null);
  return (
    <div ref={surface} className="webar-stage">
      <Canvas
        className="webar-canvas"
        camera={{ fov: FOV, near: 0.03, far: 30, position: [0, 1.2, 4] }}
        dpr={1}
        shadows={{ type: PCFSoftShadowMap }}
        gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
        onCreated={({ gl }) => {
          gl.toneMapping = ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.08;
        }}>
        <Kitchen {...props} surface={surface} labelLayer={labelLayer} />
      </Canvas>
      <div ref={labelLayer} className="webar-tags" aria-hidden />
    </div>
  );
}
