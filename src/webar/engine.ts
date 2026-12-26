import type { Station, StationAction, StationClip, StationEffect, Vec3 } from '../data/types';

import { findStation } from './stations';

/**
 * The cooking animation engine: a pure function from (station, step, seconds) to a picture of the counter.
 * Nothing is remembered between calls, so replay, pause, jumping to any step, the tests and the USDZ
 * export (scripts/export-timeline.mjs) all see exactly the same animation.
 */
export type ObjectState = {
  position: Vec3;
  /** Degrees [pitch, yaw, roll]. */
  rotation: Vec3;
  scale: Vec3;
  /** 0 is gone, 1 is there. */
  presence: number;
  /** How presence shows: growing, or dissolving. */
  style: 'pop' | 'fade';
  tint: { color: string; amount: number } | null;
  /** 0 to 1, pulsing. */
  highlight: number;
};

export type Snapshot = {
  objects: Record<string, ObjectState>;
  effects: { effect: StationEffect; position: Vec3; size: number; strength: number }[];
  clip: StationClip;
};

export const toVec3 = (scale: number | Vec3 | undefined): Vec3 =>
  scale === undefined ? [1, 1, 1] : typeof scale === 'number' ? [scale, scale, scale] : scale;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const ease = (t: number) => t * t * (3 - 2 * t);
const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** Offset and turn of a repeating movement, fading in and out so tools never jump. */
function motion(kind: string, seconds: number, size: number, speed: number): { offset: Vec3; turn: Vec3 } {
  const a = seconds * speed * Math.PI * 2;
  switch (kind) {
    case 'chop':
      // The tip stays low while the heel of the knife comes down.
      return { offset: [0, Math.abs(Math.sin(a)) * size, 0], turn: [Math.abs(Math.sin(a)) * 9, 0, 0] };
    case 'stir':
      return { offset: [Math.cos(a) * size, 0, Math.sin(a) * size], turn: [Math.sin(a) * 7, 0, -Math.cos(a) * 7] };
    case 'grate':
      return { offset: [0, Math.sin(a) * size, 0], turn: [0, 0, 0] };
    case 'toss':
      return { offset: [Math.sin(a) * size, Math.max(0, Math.sin(a * 2)) * size * 0.7, 0], turn: [0, 0, Math.sin(a) * 4] };
    default:
      return { offset: [Math.sin(a * 2) * size, Math.abs(Math.sin(a)) * size * 0.5, 0], turn: [0, 0, Math.sin(a * 2) * 6] };
  }
}

export function initialState(station: Station): Snapshot {
  const objects: Snapshot['objects'] = {};
  for (const object of station.objects) {
    objects[object.id] = {
      position: [...object.position],
      rotation: [...(object.rotation ?? [0, 0, 0])],
      scale: [...toVec3(object.scale)],
      presence: object.hidden ? 0 : 1,
      style: 'pop',
      tint: null,
      highlight: 0,
    };
  }
  return { objects, effects: [], clip: 'idle' };
}

/** Applies a step's actions in time order. `seconds` = Infinity gives the state the step leaves behind. */
export function applyActions(start: Snapshot, actions: StationAction[], seconds: number): Snapshot {
  const objects = { ...start.objects };
  const effects: Snapshot['effects'] = [];
  let clip: StationClip = 'idle';
  const finished = seconds === Infinity;
  const edit = (id: string) => (objects[id] = { ...objects[id] });
  // Movements sit on top of where things are, so they are added after every move has been applied.
  const later: (() => void)[] = [];

  for (const action of [...actions].sort((a, b) => a.at - b.at)) {
    if (seconds < action.at) continue;
    const raw = finished || action.for <= 0 ? 1 : clamp01((seconds - action.at) / action.for);
    const t = ease(raw);
    const running = !finished && raw < 1;
    switch (action.do) {
      case 'move': {
        const object = edit(action.id);
        const from = object.position;
        if (action.to) {
          object.position = mix(from, action.to, t);
          object.position[1] += Math.sin(Math.PI * t) * (action.arc ?? 0);
          const delta: Vec3 = [object.position[0] - from[0], object.position[1] - from[1], object.position[2] - from[2]];
          for (const id of action.carry ?? []) edit(id).position = add(objects[id].position, delta);
        }
        if (action.rotate) object.rotation = mix(object.rotation, action.rotate, t);
        if (action.scale !== undefined) object.scale = mix(object.scale, toVec3(action.scale), t);
        break;
      }
      case 'show':
      case 'hide': {
        const object = edit(action.id);
        object.presence = object.presence + ((action.do === 'show' ? 1 : 0) - object.presence) * t;
        object.style = action.style ?? 'pop';
        break;
      }
      case 'swap': {
        const before = edit(action.id);
        const after = edit(action.with);
        before.style = after.style = 'fade';
        // The new state arrives before the old one leaves, so there is never a hole.
        after.presence = Math.max(after.presence, clamp01(t * 1.6));
        before.presence = Math.min(before.presence, clamp01((1 - t) * 1.6));
        break;
      }
      case 'motion': {
        if (!running) break;
        const local = seconds - action.at;
        const settle = Math.min(1, local / 0.3, (action.for - local) / 0.3);
        const { offset, turn } = motion(action.motion, local, (action.size ?? 0.02) * settle, action.speed ?? 1);
        later.push(() => {
          const object = edit(action.id);
          object.position = add(object.position, offset);
          object.rotation = add(object.rotation, [turn[0] * settle, turn[1] * settle, turn[2] * settle]);
          for (const id of action.carry ?? []) edit(id).position = add(objects[id].position, offset);
        });
        break;
      }
      case 'tint':
        edit(action.id).tint = { color: action.color, amount: t };
        break;
      case 'highlight':
        if (running) edit(action.id).highlight = Math.sin(Math.PI * raw) ** 0.5 * (0.7 + 0.3 * Math.sin((seconds - action.at) * 7));
        break;
      case 'effect':
        if (running) {
          const local = seconds - action.at;
          effects.push({ effect: action.effect, position: action.position, size: action.size ?? 0.08, strength: Math.min(1, local / 0.6, (action.for - local) / 0.6) });
        }
        break;
      case 'chef':
        if (!finished) clip = running ? action.clip : clip;
        break;
    }
  }
  later.forEach((run) => run());
  return { objects, effects, clip };
}

const starts = new WeakMap<Station, Snapshot[]>();

/** What the counter looks like when `step` begins: everything earlier has been cooked. */
export function stepStart(station: Station, step: number): Snapshot {
  let cache = starts.get(station);
  /** Scenes taken out in Chef Studio count as cooked. */
  const ready = (state: Snapshot, index: number) => (station.steps[index]?.before ?? []).reduce((now, actions) => applyActions(now, actions, Infinity), state);
  if (!cache) starts.set(station, (cache = [ready(initialState(station), 0)]));
  while (cache.length <= step) cache.push(ready(applyActions(cache[cache.length - 1], station.steps[cache.length - 1].actions, Infinity), cache.length));
  return cache[step];
}

export function sampleStation(station: Station, step: number, seconds: number): Snapshot {
  return applyActions(stepStart(station, step), station.steps[step].actions, seconds);
}

/** Every ingredient on the counter in its raw state, for Explore. */
export function exploreState(station: Station): Snapshot {
  const start = initialState(station);
  const objects = { ...start.objects };
  for (const object of station.objects) if (object.ingredient) objects[object.id] = { ...objects[object.id], presence: 1 };
  // Later states (diced, cooked) share an ingredient with the raw one: keep only what step 1 lays out.
  const laidOut = stepStart(findStation(station.recipeId) ?? station, 1).objects;
  for (const id of Object.keys(objects)) objects[id] = { ...objects[id], presence: laidOut[id].presence };
  return { objects, effects: [], clip: 'idle' };
}

/** Practice counter after `done` tasks, `seconds` into the reward of the last one. */
export function samplePractice(station: Station, done: number, seconds: number): Snapshot {
  let state = applyActions(initialState(station), station.practice.setup, Infinity);
  for (let i = 0; i < done; i += 1) {
    state = applyActions(state, station.practice.tasks[i].actions, i === done - 1 ? seconds : Infinity);
  }
  return state;
}

/** First step in which each object can be seen. Lets the page download assets step by step. */
export function firstSteps(station: Station): Record<string, number> {
  const first: Record<string, number> = {};
  for (const object of station.objects) if (!object.hidden) first[object.id] = 0;
  station.steps.forEach((step, index) => {
    for (const action of [...(step.before ?? []).flat(), ...step.actions]) {
      const id = action.do === 'show' ? action.id : action.do === 'swap' ? action.with : null;
      if (id && first[id] === undefined) first[id] = index;
    }
  });
  return first;
}

/** Problems in a station file, for the test and for authors of new recipes. Empty means fine. */
export function stationProblems(station: Station, assetIds: Set<string>, ingredientNames: string[], recipeSteps: number): string[] {
  const problems: string[] = [];
  const ids = new Set(station.objects.map((object) => object.id));
  if (ids.size !== station.objects.length) problems.push('two objects share an id');
  for (const object of station.objects) {
    if (!assetIds.has(object.asset)) problems.push(`${object.id}: no asset "${object.asset}"`);
    if (object.ingredient && !ingredientNames.includes(object.ingredient)) problems.push(`${object.id}: recipe has no ingredient "${object.ingredient}"`);
  }
  for (const name of ingredientNames) {
    if (!station.objects.some((object) => object.ingredient === name)) problems.push(`ingredient "${name}" is not on the counter`);
  }
  const check = (where: string, actions: StationAction[], duration: number) => {
    for (const action of actions) {
      const used = ['id' in action ? action.id : null, 'with' in action ? action.with : null, ...(('carry' in action && action.carry) || [])];
      for (const id of used) if (id && !ids.has(id)) problems.push(`${where}: no object "${id}"`);
      if (action.at + action.for > duration + 1e-6) problems.push(`${where}: ${action.do} at ${action.at}s runs past the end`);
    }
  };
  for (const step of station.steps) {
    check(step.id, step.actions, step.duration);
    if (!(step.recipeStep >= 0 && step.recipeStep < recipeSteps)) problems.push(`${step.id}: no recipe step ${step.recipeStep}`);
  }
  for (let i = 0; i < recipeSteps; i += 1) {
    if (!station.steps.some((step) => step.recipeStep === i)) problems.push(`recipe step ${i + 1} is never shown`);
  }
  check('practice setup', station.practice.setup, Infinity);
  station.practice.tasks.forEach((task, index) => {
    check(`practice task ${index + 1}`, task.actions, task.duration);
    if (!ids.has(task.item) || !ids.has(task.target)) problems.push(`practice task ${index + 1}: unknown item or target`);
  });
  return problems;
}
