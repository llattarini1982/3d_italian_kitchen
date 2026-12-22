import { Euler, Mesh, Quaternion, type Object3D } from 'three';

/**
 * Speaking movement for a rigged avatar, added on top of whatever animation is playing, so he can stir and talk.
 * The mouth follows the loudness of the voice. It is not lip-sync: it does not know which sounds are being said.
 */
export function createFace(root: Object3D) {
  const morphs: { values: number[]; blink: number[]; mouth: number[]; smile: number[] }[] = [];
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
    morphs.push({ values: object.morphTargetInfluences, blink: find(/blink/i), mouth: find(/mouthOpen|jawOpen|viseme_aa/i), smile: find(/^(mouth)?smile/i) });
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
  let mouth = 0;
  let talk = 0;

  /** Call after the animation mixer. `level` is 0 to 1, or null when the voice playing cannot be measured. */
  return (seconds: number, delta: number, speaking: boolean, level: number | null) => {
    const wanted = !speaking ? 0 : (level ?? Math.max(0, 0.35 + 0.35 * Math.sin(seconds * 17) + 0.3 * Math.sin(seconds * 7.3)));
    // Opens fast, closes slower: without this it trembles.
    mouth += (wanted - mouth) * (1 - Math.exp(-delta * (wanted > mouth ? 28 : 14)));
    talk += ((speaking ? 1 : 0) - talk) * (1 - Math.exp(-delta * 5));
    const blink = Math.max(0, 1 - Math.abs((seconds % 3.7) - 0.12) / 0.09);
    for (const { values, blink: b, mouth: m, smile } of morphs) {
      b.forEach((index) => (values[index] = blink));
      m.forEach((index) => (values[index] = mouth));
      smile.forEach((index) => (values[index] = 0.45));
    }
    nod(talk * (0.035 * Math.sin(seconds * 2.3) + 0.05 * mouth), talk * 0.05 * Math.sin(seconds * 1.1), talk * 0.025 * Math.sin(seconds * 1.7));
    chew(mouth * 0.22, 0, 0);
  };
}
