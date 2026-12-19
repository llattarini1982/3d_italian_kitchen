import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import { AdditiveBlending, DoubleSide, type Mesh } from 'three';

import { HOLOGRAM_LOOK } from '@/hologram/config';

/** Projector ring on the floor with a faint light cone, drawn under any hologram. */
export function ProjectionBase({ radius = 0.42 }: { radius?: number }) {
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
        <ringGeometry args={[radius * 0.86, radius, 48]} />
        <meshBasicMaterial color={HOLOGRAM_LOOK.rim} transparent opacity={0.85} blending={AdditiveBlending} />
      </mesh>
      <mesh ref={pulse} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[radius * 0.9, radius * 0.96, 48]} />
        <meshBasicMaterial color={HOLOGRAM_LOOK.color} transparent blending={AdditiveBlending} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[radius * 0.86, 48]} />
        <meshBasicMaterial color={HOLOGRAM_LOOK.color} transparent opacity={0.12} blending={AdditiveBlending} />
      </mesh>
      {/* Light cone from the ring up to shoulder height. */}
      <mesh position={[0, 0.8, 0]}>
        <cylinderGeometry args={[radius * 0.55, radius * 0.86, 1.6, 32, 1, true]} />
        <meshBasicMaterial
          color={HOLOGRAM_LOOK.color}
          transparent
          opacity={0.03}
          side={DoubleSide}
          depthWrite={false}
          blending={AdditiveBlending}
        />
      </mesh>
    </group>
  );
}
