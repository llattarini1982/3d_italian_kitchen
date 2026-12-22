import {
  Color,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Texture,
  type AnimationClip,
  type BufferGeometry,
  type Material,
} from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map<string, Promise<GLTF>>();

/** Each file is fetched and parsed once; every copy on the counter shares its geometry and textures. */
export function loadModel(url: string): Promise<GLTF> {
  let model = cache.get(url);
  if (!model) {
    model = loader.loadAsync(url);
    // A failed download may work next time.
    model.catch(() => cache.delete(url));
    cache.set(url, model);
  }
  return model;
}

function disposeMaterial(material: Material) {
  for (const value of Object.values(material)) if (value instanceof Texture) value.dispose();
  material.dispose();
}

/** Frees every model on the graphics card. Called when the cook leaves the kitchen. */
export function disposeModels() {
  for (const pending of cache.values()) {
    pending
      .then((gltf) =>
        gltf.scene.traverse((object) => {
          if (!(object instanceof Mesh)) return;
          (object.geometry as BufferGeometry).dispose();
          [object.material].flat().forEach(disposeMaterial);
        }),
      )
      .catch(() => undefined);
  }
  cache.clear();
}

type Skin = { material: MeshStandardMaterial; base: Color; opacity: number; transparent: boolean };

/** One object on the counter: its own materials, so it can glow, brown or dissolve alone. */
export type Prop = { root: Object3D; skins: Skin[]; animations: AnimationClip[] };

const WHITE = new Color('#ffffff');
const GLOW = new Color('#ff9d3c');
const scratch = new Color();

export function createProp(gltf: GLTF): Prop {
  const root = gltf.scene.clone(true);
  const skins: Skin[] = [];
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const material = (object.material as MeshStandardMaterial).clone();
    object.material = material;
    // Water and glass let light through; their hard shadows would look wrong.
    object.castShadow = !material.transparent;
    object.receiveShadow = !material.transparent;
    skins.push({ material, base: material.color.clone(), opacity: material.opacity, transparent: material.transparent });
  });
  return { root, skins, animations: gltf.animations };
}

/** Applies fade, browning and highlight for this frame. */
export function dressProp(prop: Prop, look: { fade: number; tint: { color: string; amount: number } | null; highlight: number }) {
  for (const { material, base, opacity, transparent } of prop.skins) {
    material.opacity = opacity * look.fade;
    // Dissolve by dithering: solid objects keep correct depth and need no sorting.
    const dither = !transparent && look.fade < 0.999;
    if (material.alphaHash !== dither) {
      material.alphaHash = dither;
      material.needsUpdate = true;
    }
    if (look.tint) material.color.copy(WHITE).lerp(scratch.set(look.tint.color), look.tint.amount);
    else material.color.copy(base);
    material.emissive.copy(GLOW);
    material.emissiveIntensity = look.highlight * 0.3;
  }
}

export function disposeProp(prop: Prop) {
  // Geometry and textures belong to the cache.
  prop.skins.forEach(({ material }) => material.dispose());
}
