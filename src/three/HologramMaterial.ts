import { useFrame } from '@react-three/fiber';
import { Color, DoubleSide, ShaderMaterial, type Material } from 'three';

import { HOLOGRAM_LOOK } from '@/hologram/config';

// Includes three's skinning and morph chunks so the same material deforms, and talks, with a rigged GLB.
const vertexShader = /* glsl */ `
  #include <common>
  #include <morphtarget_pars_vertex>
  #include <skinning_pars_vertex>
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying float vWorldY;
  void main() {
    #include <morphinstance_vertex>
    #include <beginnormal_vertex>
    #include <morphnormal_vertex>
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    #include <defaultnormal_vertex>
    #include <begin_vertex>
    #include <morphtarget_vertex>
    #include <skinning_vertex>
    #include <project_vertex>
    vNormal = normalize(transformedNormal);
    vViewDir = normalize(-mvPosition.xyz);
    vWorldY = (modelMatrix * vec4(transformed, 1.0)).y;
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uRim;
  uniform float uOpacity;
  uniform float uTime;
  uniform float uDensity;
  uniform float uSpeed;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying float vWorldY;
  void main() {
    float fresnel = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewDir))), 2.2);
    float scan = 0.5 + 0.5 * sin(vWorldY * uDensity - uTime * uSpeed);
    float flicker = 0.95 + 0.05 * sin(uTime * 19.0);
    vec3 color = mix(uColor * (0.7 + 0.3 * scan), uRim, fresnel * 0.8);
    float alpha = (uOpacity * (0.55 + 0.45 * scan) + fresnel * 0.6) * flicker;
    gl_FragColor = vec4(color, clamp(alpha, 0.0, 1.0));
  }
`;

// One shared clock uniform and one material for every hologram in the app.
const time = { value: 0 };

const hologramMaterial = new ShaderMaterial({
  vertexShader,
  fragmentShader,
  transparent: true,
  depthWrite: false,
  side: DoubleSide,
  uniforms: {
    uColor: { value: new Color(HOLOGRAM_LOOK.color) },
    uRim: { value: new Color(HOLOGRAM_LOOK.rim) },
    uOpacity: { value: HOLOGRAM_LOOK.opacity },
    uTime: time,
    uDensity: { value: HOLOGRAM_LOOK.scanlineDensity },
    uSpeed: { value: HOLOGRAM_LOOK.scanlineSpeed },
  },
});

/** Translucent blue hologram: Fresnel edge glow, moving scanlines, slight flicker. */
export function useHologramMaterial(): ShaderMaterial {
  useFrame(({ clock }) => {
    time.value = clock.getElapsedTime();
  });
  return hologramMaterial;
}

/**
 * Gives a model with its own colours the same hologram look as Luca's film: blue light, scanlines and a bright edge,
 * but solid, so the kitchen does not show through him. `amount` is 0 for his own colours and 1 for the hologram.
 */
export function addHologram(material: Material, amount: { value: number }) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uHologram: amount,
      uHologramTime: time,
      uTint: { value: new Color(HOLOGRAM_LOOK.color) },
      uRim: { value: new Color(HOLOGRAM_LOOK.rim) },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vHologramY;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvHologramY = (modelMatrix * vec4(transformed, 1.0)).y;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vHologramY;\nuniform float uHologram;\nuniform float uHologramTime;\nuniform vec3 uTint;\nuniform vec3 uRim;')
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        float glow = smoothstep(0.0, 0.55, dot(outgoingLight, vec3(0.299, 0.587, 0.114)));
        float edge = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.5);
        float line = 0.5 + 0.5 * sin(vHologramY * 165.0 - uHologramTime * 2.5);
        vec3 ghost = (mix(uTint, uRim, glow * 0.8) * (0.035 + 1.15 * glow) + uTint * edge * 0.7) * (0.8 + 0.2 * line);
        outgoingLight = mix(outgoingLight, ghost, uHologram);
        #include <opaque_fragment>`,
      );
  };
  // One shader for all of them.
  material.customProgramCacheKey = () => 'hologram';
  material.needsUpdate = true;
}
