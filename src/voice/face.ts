import { Euler, Mesh, Quaternion, type Object3D } from 'three';

import type { Mouth } from './mouth';

/** He is seen from across the counter: small lip movements are played larger, full ones as they are. 1 is exactly as spoken. */
const ACT = 0.7;

/**
 * Speaking movement for a rigged avatar, added on top of whatever animation is playing, so he can stir and talk.
 * The mouth takes the shape of each sound (see mouth.ts). Where the sound cannot be read, it moves by rhythm.
 */
export function createFace(root: Object3D) {
  const morphs: { values: number[]; blink: number[]; mouth: number[]; round: number[]; wide: number[]; smile: number[] }[] = [];
  let head: Object3D | null = null;
  let jaw: Object3D | null = null;
  root.traverse((object) => {
    // "Head", "mixamorigHead", "head_01", but not "HeadTop_End".
    if (!head && /head(_?\d+)?$/i.test(object.name) && !(object instanceof Mesh)) head = object;
    if (!jaw && /jaw(_?\d+)?$/i.test(object.name) && !(object instanceof Mesh)) jaw = object;
    if (!(object instanceof Mesh) || !object.morphTargetInfluences) return;
    const names = Object.entries(object.morphTargetDictionary ?? {}) as [string, number][];
    // Matches this project's stand-in, ARKit (eyeBlinkLeft, jawOpen) and Oculus/Ready Player Me (viseme_aa) names.
    const find = (pattern: RegExp) => names.filter(([name]) => pattern.test(name)).map(([, index]) => index);
    morphs.push({ values: object.morphTargetInfluences, blink: find(/blink/i), mouth: find(/mouthOpen|jawOpen|viseme_aa/i), round: find(/^mouthRound$/), wide: find(/^mouthWide$/), smile: find(/^(mouth)?smile/i) });
  });

  /** Turns a bone a little from where its animation left it. Remembers its own work, for clips that do not move the bone. */
  const nudger = (bone: Object3D | null) => {
    const base = new Quaternion();
    const last = new Quaternion(NaN, 0, 0, 0);
    const turn = new Quaternion();
    const euler = new Euler();
    return (x: number, y: number, z: number) => {
      if (!bone) return;
      if (!bone.quaternion.equals(last)) base.copy(bone.quaternion);
      bone.quaternion.copy(base).multiply(turn.setFromEuler(euler.set(x, y, z)));
      last.copy(bone.quaternion);
    };
  };
  const nod = nudger(head);
  const chew = nudger(jaw);
  const mouth: Mouth = { open: 0, round: 0, wide: 0 };
  let talk = 0;

  /** Call after the animation mixer. `shape` is null when the voice playing cannot be read. */
  return (seconds: number, delta: number, speaking: boolean, shape: Mouth | null) => {
    const rhythm = Math.max(0, 0.35 + 0.35 * Math.sin(seconds * 17) + 0.3 * Math.sin(seconds * 7.3));
    const wanted = !speaking ? { open: 0, round: 0, wide: 0 } : (shape ?? { open: rhythm, round: 0, wide: 0 });
    // A shape read from the recording is already smooth and on time: follow it closely.
    const ease = 1 - Math.exp(-delta * (speaking && shape ? 60 : 18));
    for (const part of ['open', 'round', 'wide'] as const) mouth[part] += (wanted[part] ** ACT - mouth[part]) * ease;
    talk += ((speaking ? 1 : 0) - talk) * (1 - Math.exp(-delta * 5));
    const blink = Math.max(0, 1 - Math.abs((seconds % 3.7) - 0.12) / 0.09);
    for (const { values, blink: b, mouth: m, round, wide, smile } of morphs) {
      b.forEach((index) => (values[index] = blink));
      m.forEach((index) => (values[index] = mouth.open));
      round.forEach((index) => (values[index] = mouth.round));
      wide.forEach((index) => (values[index] = mouth.wide));
      // A smile pulls the corners out: less of it while the lips are round.
      smile.forEach((index) => (values[index] = 0.45 * (1 - mouth.round)));
    }
    nod(talk * (0.035 * Math.sin(seconds * 2.3) + 0.05 * mouth.open), talk * 0.05 * Math.sin(seconds * 1.1), talk * 0.025 * Math.sin(seconds * 1.7));
    chew(mouth.open * 0.22, 0, 0);
  };
}
