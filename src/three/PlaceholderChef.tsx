import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { Group } from 'three';

import type { ChefPose } from '@/hologram/config';

import { useHologramMaterial } from './HologramMaterial';

/**
 * Procedural hologram chef, shown until Luca's GLB is configured in `LUCA_AVATAR`
 * (and while it loads, or if it fails to load).
 * A generic stand-in, not Luca's likeness. Stands about 1.8 units tall at the origin.
 */
export function PlaceholderChef({ pose = 'pasta' }: { pose?: ChefPose }) {
  const material = useHologramMaterial();
  const body = useRef<Group>(null);
  const head = useRef<Group>(null);
  const rightArm = useRef<Group>(null);
  const rightForearm = useRef<Group>(null);
  const leftArm = useRef<Group>(null);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (body.current) body.current.position.y = Math.sin(t * 1.4) * 0.012;
    if (head.current) {
      head.current.rotation.y = Math.sin(t * 0.6) * 0.18;
      head.current.rotation.x = pose === 'talk' ? Math.sin(t * 3.1) * 0.05 : 0.08;
    }
    if (rightArm.current && rightForearm.current && leftArm.current) {
      if (pose === 'stir') {
        // Small circles with the hand, as if stirring a pot.
        rightArm.current.rotation.set(-0.75 + Math.sin(t * 2.4) * 0.12, 0, -0.1 + Math.cos(t * 2.4) * 0.12);
        rightForearm.current.rotation.x = -0.9;
        leftArm.current.rotation.set(-0.25, 0, 0.18);
      } else if (pose === 'talk') {
        rightArm.current.rotation.set(-0.5 + Math.sin(t * 1.8) * 0.2, 0, -0.35);
        rightForearm.current.rotation.x = -1.1 + Math.sin(t * 2.6) * 0.2;
        leftArm.current.rotation.set(-0.4 + Math.sin(t * 1.8 + 1.5) * 0.15, 0, 0.3);
      } else {
        // Rolling dough: both arms push forward and back.
        const push = Math.sin(t * 1.6) * 0.18;
        rightArm.current.rotation.set(-0.85 + push, 0, -0.12);
        rightForearm.current.rotation.x = -0.55;
        leftArm.current.rotation.set(-0.85 + push, 0, 0.12);
      }
    }
  });

  return (
    <group ref={body}>
      <group ref={head} position={[0, 1.58, 0]}>
        <mesh material={material}>
          <sphereGeometry args={[0.115, 28, 24]} />
        </mesh>
        {/* Toque: band plus a puffed crown. */}
        <mesh material={material} position={[0, 0.13, 0]}>
          <cylinderGeometry args={[0.105, 0.11, 0.1, 24]} />
        </mesh>
        <mesh material={material} position={[0, 0.24, 0]} scale={[1, 0.8, 1]}>
          <sphereGeometry args={[0.15, 24, 18]} />
        </mesh>
      </group>
      <mesh material={material} position={[0, 1.43, 0]}>
        <cylinderGeometry args={[0.045, 0.055, 0.08, 14]} />
      </mesh>
      {/* Torso and hips. */}
      <mesh material={material} position={[0, 1.2, 0]} scale={[1, 1, 0.62]}>
        <capsuleGeometry args={[0.17, 0.22, 6, 18]} />
      </mesh>
      <mesh material={material} position={[0, 0.96, 0]} scale={[1, 1, 0.66]}>
        <cylinderGeometry args={[0.16, 0.17, 0.16, 18]} />
      </mesh>
      {/* Apron. */}
      <mesh material={material} position={[0, 0.98, 0.115]}>
        <boxGeometry args={[0.3, 0.52, 0.012]} />
      </mesh>

      <group ref={leftArm} position={[-0.21, 1.34, 0]}>
        <mesh material={material} position={[0, -0.15, 0]}>
          <capsuleGeometry args={[0.042, 0.22, 4, 10]} />
        </mesh>
        <mesh material={material} position={[0, -0.42, 0.04]} rotation={[-0.3, 0, 0]}>
          <capsuleGeometry args={[0.036, 0.2, 4, 10]} />
        </mesh>
      </group>
      <group ref={rightArm} position={[0.21, 1.34, 0]}>
        <mesh material={material} position={[0, -0.15, 0]}>
          <capsuleGeometry args={[0.042, 0.22, 4, 10]} />
        </mesh>
        <group ref={rightForearm} position={[0, -0.3, 0]}>
          <mesh material={material} position={[0, -0.13, 0]}>
            <capsuleGeometry args={[0.036, 0.2, 4, 10]} />
          </mesh>
          {pose === 'stir' ? (
            // Wooden spoon.
            <mesh material={material} position={[0, -0.36, 0]}>
              <cylinderGeometry args={[0.012, 0.012, 0.3, 8]} />
            </mesh>
          ) : null}
        </group>
      </group>

      {[-0.085, 0.085].map((x) => (
        <group key={x} position={[x, 0.86, 0]}>
          <mesh material={material} position={[0, -0.22, 0]}>
            <capsuleGeometry args={[0.058, 0.32, 4, 10]} />
          </mesh>
          <mesh material={material} position={[0, -0.62, 0]}>
            <capsuleGeometry args={[0.048, 0.3, 4, 10]} />
          </mesh>
          <mesh material={material} position={[0, -0.83, 0.04]} scale={[1, 0.5, 1.6]}>
            <sphereGeometry args={[0.06, 12, 10]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
