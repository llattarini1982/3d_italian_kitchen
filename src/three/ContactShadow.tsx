import type { KitchenMaterials } from './kitchenMaterials';

type Vec3 = [number, number, number];

/** Soft dark patch where something meets the surface below it, so nothing looks like it floats. */
export function ContactShadow({ materials, scale, position }: { materials: KitchenMaterials; scale: Vec3; position: Vec3 }) {
  return (
    <mesh position={position} rotation={[-Math.PI / 2, 0, 0]} scale={scale} material={materials.shadow} renderOrder={1}>
      <planeGeometry args={[1, 1]} />
    </mesh>
  );
}
