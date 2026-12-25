import { Group, Matrix4, Vector3, type Object3D } from 'three';

import type { Move } from '@/voice/cues';
import { ASSETS } from '@/webar/assets';
import { createProp, loadModel } from '@/webar/models';

export type Cookware = (move: Move | 'idle') => void;

type Vec3 = [number, number, number];
/** Where a model goes: which way its own X and (roughly) Y point, then its place in metres. */
type Place = { x?: Vec3; y?: Vec3; at: Vec3; scale?: number | Vec3 };

/**
 * In his hands. The avatar's `grip` bones run through each fist: Y towards the thumb, Z where the palm faces.
 * Tuned by eye against the clips from blender-avatar/build/s7_cook.py.
 */
const HELD: Record<string, Place> = {
  'frying-pan': { x: [0, -1, 0], y: [0, 0, -1], at: [0, 0.27, 0.07] },
  'wooden-spoon': { x: [-0.07, -0.145, 0.165], y: [0, 0, 1], at: [-0.021, -0.044, 0.05] },
  'pasta-tongs': { x: [-0.15, -0.21, 0.1], y: [0, 0, 1], at: [-0.038, -0.054, 0.026] },
  whisk: { x: [0.15, -0.14, 0], y: [0.14, 0.15, -0.1], at: [-0.116, -0.124, 0.083] },
  'chef-knife': { x: [-0.78, 0.58, 0.19], y: [0, 0, -1], at: [-0.078, 0.058, 0.019] },
  'measuring-cup': { x: [0, 0, -1], y: [0, 1, 0], at: [0, -0.06, 0.067] },
};

/** On the hob in front of him, in the avatar's space. */
const WORKTOP = 1.02;
const SPOT: Vec3 = [0, WORKTOP, 0.4];

// Only food he names is shown: another recipe's pan stays empty rather than holding the wrong thing.
const PASTA = /\b(pasta|spaghetti|tagliatelle|bucatini|toss\w*|mantec\w+)\b/i;
const NOT_PASTA = /\b(gnocchi|risotto|rice|riso|lasagn\w+)\b/i;
const GUANCIALE = /\b(guanciale|carbonara)\b/i;
const EGGS = /\b(eggs?|yolks?|uov[ao]|tuorl[io])\b/i;
const WHISKED = /\b(mix|whisk|mescol\w+|sbatt\w+)\b/i;
const SERVED = /\b(buon appetito|look at this|finish with|to the table|a tavola|guardate che|finite con)\b/i;

function put(object: Object3D, { x = [1, 0, 0], y = [0, 1, 0], at, scale = 1 }: Place) {
  const up = new Vector3(...y).normalize();
  const side = new Vector3(...x).normalize();
  if (Math.abs(side.dot(up)) > 0.001) up.addScaledVector(side, -side.dot(up)).normalize();
  object.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(side, up, side.clone().cross(up)));
  object.position.set(...at);
  if (typeof scale === 'number') object.scale.setScalar(scale);
  else object.scale.set(...scale);
  return object;
}

/**
 * The tools and food for one step, chosen from the words he says, shown and hidden with his movements.
 * They keep their real colours, so they are easy to see in a hologram's hands. Files load when the step begins; until one arrives his hand is simply empty.
 */
export function createCookware(avatar: Object3D, words: string): Cookware {
  // GLTFLoader drops the dots from bone names.
  const hand = (side: 'L' | 'R') => avatar.getObjectByName(`grip${side}`) ?? avatar.getObjectByName(`grip.${side}`);
  const left = hand('L');
  const right = hand('R');
  if (!left || !right) return () => undefined;

  const items: { group: Group; moves: readonly (Move | 'idle')[] }[] = [];
  const add = (parent: Object3D, moves: readonly (Move | 'idle')[], models: [string, Place][], place?: Place) => {
    const group = new Group();
    group.visible = false;
    if (place) put(group, place);
    parent.add(group);
    items.push({ group, moves });
    for (const [id, where] of models) {
      loadModel(ASSETS[id].glb)
        .then((gltf) => {
          const { root } = createProp(gltf);
          // The model keeps its own scale inside a holder.
          const holder = new Group().add(root);
          group.add(put(holder, where));
        })
        .catch(() => undefined);
    }
  };

  const pasta = PASTA.test(words) && !NOT_PASTA.test(words);
  const guanciale = GUANCIALE.test(words);
  const eggs = EGGS.test(words) && WHISKED.test(words);
  const food = pasta ? 'spaghetti-cooked' : guanciale ? 'guanciale-diced' : null;
  const pan: [string, Place][] = [['frying-pan', { at: [0, 0, 0] }]];
  if (food) pan.push([food, { at: [0, 0.005, 0] }]);
  const liquid: [string, Place] = EGGS.test(words)
    ? ['egg-cheese-mix', { at: [0, 0.01, 0], scale: [0.47, 5, 0.47] }]
    : ['pasta-water', { at: [0, 0.01, 0], scale: [0.38, 11, 0.38] }];
  const bowl: [string, Place][] = [['mixing-bowl', { at: [0, 0, 0] }], ['egg-cheese-mix', { at: [0, 0.028, 0] }]];
  const dish: [string, Place][] = [['serving-plate', { at: [0, 0, 0] }], ['carbonara-finished', { at: [0, 0.008, 0] }]];

  add(left, ['stir', 'toss', 'pour'], pan, HELD['frying-pan']);
  add(right, ['stir'], [['wooden-spoon', { at: [0, 0, 0] }]], HELD['wooden-spoon']);
  // The pan comes up to meet the spoon.
  add(right, ['toss'], [['wooden-spoon', { at: [-0.06, 0, 0] }]], HELD['wooden-spoon']);
  add(right, ['pour'], [['measuring-cup', { at: [0, 0, 0] }], liquid], HELD['measuring-cup']);
  add(right, ['mix'], [['whisk', { at: [0, 0, 0] }]], HELD.whisk);
  add(right, ['chop'], [['chef-knife', { at: [0, 0, 0] }]], HELD['chef-knife']);
  const tongs: [string, Place][] = [['pasta-tongs', { at: [0, 0, 0] }]];
  if (food) tongs.push([food, { at: [0.12, -0.01, 0], x: [0, -1, 0], y: [1, 0, 0], scale: pasta ? [0.45, 1.5, 0.45] : 0.5 }]);
  add(right, ['lift'], tongs, HELD['pasta-tongs']);
  const board: [string, Place][] = [['chopping-board', { at: [0, 0, 0] }]];
  if (guanciale) board.push(['guanciale-block', { at: [0.03, 0.02, 0] }]);
  add(avatar, ['chop'], board, { at: SPOT });
  if (SERVED.test(words) && /carbonara/i.test(words)) add(avatar, ['sprinkle', 'show', 'kiss', 'talk', 'wave', 'idle'], dish, { at: SPOT });
  else if (eggs) add(avatar, ['mix', 'sprinkle', 'point', 'talk'], bowl, { at: SPOT });
  else add(avatar, ['sprinkle', 'lift'], pan, { at: SPOT });

  return (move) => {
    for (const { group, moves } of items) group.visible = moves.includes(move);
  };
}
