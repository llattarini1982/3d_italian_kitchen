import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { Group } from 'three';

import { ASSETS } from '@/webar/assets';
import { createProp, disposeProp, loadModel, type Prop } from '@/webar/models';

/** Seen from the visitor's height the rim hides a single layer, so the strips are heaped: turn, height and size of each layer. */
const HEAP = [[0, 0, 1.15], [1.3, 0.012, 1.1], [2.9, 0.024, 0.95], [4.4, 0.036, 0.72]] as const;

/** The AR kitchen's frying pan with its guanciale, sizzling. Stands on y = 0; the files load when it is first needed. */
export function GuancialePan() {
  const pan = useRef<Group>(null);
  const food = useRef<Group>(null);
  useEffect(() => {
    const props: Prop[] = [];
    let gone = false;
    for (const [id, holder] of [['frying-pan', pan], ['guanciale-crispy', food]] as const) {
      loadModel(ASSETS[id].glb)
        .then((gltf) => {
          if (gone || !holder.current) return;
          for (const [turn, height, size] of holder === food ? HEAP : [[0, 0, 1]]) {
            const prop = createProp(gltf);
            props.push(prop);
            // The model keeps its own scale inside a layer.
            const layer = new Group().add(prop.root);
            layer.rotation.y = turn;
            layer.position.y = height;
            layer.scale.setScalar(size);
            holder.current.add(layer);
          }
        })
        .catch(() => undefined);
    }
    return () => {
      gone = true;
      for (const prop of props) {
        prop.root.removeFromParent();
        disposeProp(prop);
      }
    };
  }, []);
  useFrame(({ clock }) => {
    if (!food.current) return;
    const time = clock.getElapsedTime();
    // Small hops and turns: it fries, nobody stirs it.
    food.current.position.y = 0.0045 + 0.0012 * Math.abs(Math.sin(time * 23) * Math.sin(time * 5.3));
    food.current.rotation.y = 0.02 * Math.sin(time * 9) * Math.sin(time * 1.7);
  });
  // The handle points to the visitor, away from Luca and from the pot.
  return (
    <group rotation={[0, -0.95, 0]}>
      <group ref={pan} />
      <group ref={food} />
    </group>
  );
}
