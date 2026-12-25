import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import { AdditiveBlending, DoubleSide, NormalBlending, type Mesh } from 'three';

import { HOLOGRAM_LOOK } from '@/hologram/config';

/** Projector ring on the floor with a light beam that opens upwards, drawn under any hologram, as in his welcome film. */
export function ProjectionBase({ radius }: { radius: number }) {
  const pulse = useRef<Mesh>(null);

  useFrame(({ clock }) => {
    if (!pulse.current) return;
    const phase = (clock.getElapsedTime() * 0.5) % 1;
    pulse.current.scale.setScalar(0.4 + phase * 0.6);
    (pulse.current.material as { opacity: number }).opacity = 0.5 * (1 - phase);
  });

  return (
    <group position={[0, 0.01, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[radius * 0.965, radius, 96]} />
        {/* On the bright floor added light would turn white. */}
        <meshBasicMaterial color="#7fe6ff" transparent opacity={0.85} toneMapped={false} blending={NormalBlending} />
      </mesh>
      <mesh ref={pulse} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[radius * 0.9, radius * 0.96, 48]} />
        <meshBasicMaterial color={HOLOGRAM_LOOK.color} transparent toneMapped={false} blending={NormalBlending} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[radius * 0.965, 48]} />
        <meshBasicMaterial color={HOLOGRAM_LOOK.color} transparent opacity={0.2} toneMapped={false} blending={AdditiveBlending} />
      </mesh>
      {/* Light cone from the ring up to shoulder height. */}
      <mesh position={[0, 1, 0]}>
        <cylinderGeometry args={[radius * 1.2, radius * 0.86, 2, 48, 1, true]} />
        <meshBasicMaterial
          color={HOLOGRAM_LOOK.color}
          transparent
          opacity={0.09}
          toneMapped={false}
          side={DoubleSide}
          depthWrite={false}
          blending={AdditiveBlending}
        />
      </mesh>
    </group>
  );
}
