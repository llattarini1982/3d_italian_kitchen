import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, type RefObject } from 'react';
import { AdditiveBlending, BufferGeometry, Float32BufferAttribute, NormalBlending, ShaderMaterial, type Points } from 'three';

import type { StationEffect } from '@/data/types';

import type { Snapshot } from './engine';

/**
 * Steam, sizzle, bubbles, falling grains and poured sauce. Each is one draw call of points whose
 * motion is worked out on the graphics card from the time, so nothing is simulated or allocated.
 */
type Look = { count: number; color: [number, number, number]; alpha: number; size: number; life: number; move: string; glow?: boolean };

// `p` is the start inside a unit disc, `age` runs 0 to 1, `r` is random per point. Units: effect sizes, metres for y.
const LOOKS: Record<StationEffect, Look> = {
  steam: { count: 26, color: [1, 0.98, 0.95], alpha: 0.14, size: 0.12, life: 3.4, move: 'pos.xz *= 0.6 + age * 0.9; pos.x += sin(age * 5.0 + r * 40.0) * 0.018; pos.y += age * 0.3; grow = 0.5 + age * 1.6;' },
  sizzle: { count: 60, color: [1, 0.86, 0.5], alpha: 0.75, size: 0.006, life: 0.55, move: 'pos.y += sin(age * 3.1416) * (0.012 + 0.045 * r * r);', glow: true },
  bubbles: { count: 70, color: [1, 1, 0.97], alpha: 0.5, size: 0.02, life: 0.8, move: 'pos.y += sin(age * 3.1416) * 0.006; grow = 0.3 + age;' },
  salt: { count: 90, color: [1, 1, 1], alpha: 0.95, size: 0.005, life: 0.45, move: 'pos.y -= age * age * 0.13;' },
  pepper: { count: 80, color: [0.13, 0.08, 0.05], alpha: 0.95, size: 0.005, life: 0.55, move: 'pos.y -= age * age * 0.15;' },
  cheese: { count: 80, color: [0.98, 0.93, 0.78], alpha: 0.95, size: 0.009, life: 0.7, move: 'pos.y -= age * age * 0.15; pos.x += sin(age * 9.0 + r * 20.0) * 0.006;' },
  pour: { count: 150, color: [0.97, 0.8, 0.38], alpha: 0.95, size: 0.017, life: 0.42, move: 'pos.xz *= 1.0 - age * 0.45; pos.y -= age * age * 0.15; pos.x -= age * 0.015;' },
};

function createPoints(look: Look) {
  const seeds: number[] = [];
  const positions: number[] = [];
  for (let i = 0; i < look.count; i += 1) {
    // Golden-angle spiral: even cover of the disc, the same every time.
    const radius = Math.sqrt((i + 0.5) / look.count);
    positions.push(Math.cos(i * 2.39996) * radius, 0, Math.sin(i * 2.39996) * radius);
    seeds.push((i * 0.61803) % 1, ((i * 0.7548) % 1));
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('seed', new Float32BufferAttribute(seeds, 2));
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: look.glow ? AdditiveBlending : NormalBlending,
    uniforms: { time: { value: 0 }, strength: { value: 0 }, radius: { value: 0.1 }, pixels: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec2 seed;
      uniform float time, radius, pixels;
      varying float vAge;
      void main() {
        float r = seed.y;
        float age = fract(time / ${look.life.toFixed(2)} * (0.8 + 0.4 * r) + seed.x);
        float grow = 1.0;
        vec3 pos = position * radius;
        ${look.move}
        vAge = age;
        vec4 view = modelViewMatrix * vec4(pos, 1.0);
        gl_Position = projectionMatrix * view;
        float unit = length(modelMatrix[0].xyz);
        gl_PointSize = clamp(${look.size.toFixed(4)} * grow * unit * pixels * projectionMatrix[1][1] / gl_Position.w, 1.0, 420.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float strength;
      varying float vAge;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float soft = ${look.size > 0.05 ? 'pow(max(0.0, 1.0 - d), 1.6)' : 'smoothstep(1.0, 0.7, d)'};
        float fade = smoothstep(0.0, 0.18, vAge) * smoothstep(1.0, 0.55, vAge);
        gl_FragColor = vec4(${look.color.map((c) => c.toFixed(2)).join(', ')}, soft * fade * strength * ${look.alpha.toFixed(2)});
      }`,
  });
  return { geometry, material };
}

const KINDS = Object.keys(LOOKS) as StationEffect[];

export function Effects({ snapshot }: { snapshot: RefObject<Snapshot> }) {
  const refs = useRef<Partial<Record<StationEffect, Points | null>>>({});
  const systems = useMemo(() => Object.fromEntries(KINDS.map((kind) => [kind, createPoints(LOOKS[kind])])) as Record<StationEffect, ReturnType<typeof createPoints>>, []);

  useFrame(({ clock, gl, size, viewport }) => {
    for (const kind of KINDS) {
      const points = refs.current[kind];
      if (!points) continue;
      // ponytail: one emitter per kind at a time; draw a second <points> if a recipe ever needs two pots steaming.
      const active = snapshot.current.effects.find((item) => item.effect === kind);
      points.visible = !!active;
      if (!active) continue;
      points.position.set(...active.position);
      const { uniforms } = systems[kind].material;
      uniforms.time.value = clock.getElapsedTime();
      uniforms.strength.value = active.strength;
      uniforms.radius.value = active.size;
      const xr = gl.xr.isPresenting ? gl.xr.getBaseLayer() : null;
      uniforms.pixels.value = (xr && 'framebufferHeight' in xr ? xr.framebufferHeight : size.height * viewport.dpr) / 2;
    }
  });

  return KINDS.map((kind) => (
    <points
      key={kind}
      ref={(points) => {
        refs.current[kind] = points as Points | null;
      }}
      geometry={systems[kind].geometry}
      material={systems[kind].material}
      visible={false}
      frustumCulled={false}
      renderOrder={3}
    />
  ));
}
