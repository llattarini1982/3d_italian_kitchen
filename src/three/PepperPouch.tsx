import { useLoader } from '@react-three/fiber';
import { useAssets } from 'expo-asset';
import { Suspense, useEffect, useMemo } from 'react';
import {
  BoxGeometry,
  Color,
  Float32BufferAttribute,
  MeshBasicMaterial,
  PlaneGeometry,
  SphereGeometry,
  SRGBColorSpace,
  TextureLoader,
} from 'three';
import { mergeAll } from './kitchenGeometry';
import { seededRandom } from './kitchenMaterials';

const KOMPOT_LABEL = require('../../assets/images/ingredients/kampot-pepper-label.png');

function pouchPeppercorns() {
  const random = seededRandom(307);
  return mergeAll(
    Array.from({ length: 42 }, () => {
      const radius = 0.005 + random() * 0.002;
      const corn = new SphereGeometry(radius, 7, 5);
      corn.translate((random() - 0.5) * 0.165, (random() - 0.5) * 0.088, (random() - 0.5) * 0.009);
      const color = new Color().setHSL(0.065 + random() * 0.025, 0.2 + random() * 0.15, 0.07 + random() * 0.06);
      const colors = new Float32Array(corn.attributes.position.count * 3);
      for (let index = 0; index < corn.attributes.position.count; index += 1) color.toArray(colors, index * 3);
      corn.setAttribute('color', new Float32BufferAttribute(colors, 3));
      return corn;
    }),
  );
}

function crinkledWrapper() {
  const geometry = new BoxGeometry(0.2, 0.125, 0.026, 6, 4, 1);
  const positions = geometry.attributes.position;
  for (let index = 0; index < positions.count; index += 1) {
    const x = positions.getX(index);
    const y = positions.getY(index);
    const z = positions.getZ(index);
    positions.setXYZ(
      index,
      x + Math.sin(y * 145) * 0.0014,
      y + Math.sin(x * 125 + 0.6) * 0.0012,
      z + Math.sin(x * 170 + y * 115) * 0.0018,
    );
  }
  geometry.computeVertexNormals();
  return geometry;
}

function LabelFace({ uri }: { uri: string }) {
  const texture = useLoader(TextureLoader, uri);
  const labelTexture = useMemo(() => {
    const value = texture.clone();
    value.colorSpace = SRGBColorSpace;
    value.anisotropy = 4;
    value.needsUpdate = true;
    return value;
  }, [texture]);
  const geometry = useMemo(() => new PlaneGeometry(0.158, 0.0575), []);
  const material = useMemo(() => new MeshBasicMaterial({ map: labelTexture, toneMapped: false }), [labelTexture]);
  useEffect(() => () => {
    geometry.dispose();
    material.dispose();
    labelTexture.dispose();
  }, [geometry, material, labelTexture]);
  return <mesh geometry={geometry} material={material} position={[0, -0.002, 0.017]} rotation={[0, 0, 0.045]} renderOrder={5} />;
}

/** The supplied Kompot black-pepper packet, modelled as a clear pouch in the mortar. */
export function PepperPouch() {
  const [assets] = useAssets([KOMPOT_LABEL]);
  const shapes = useMemo(() => ({
    wrapper: crinkledWrapper(),
    seal: new BoxGeometry(0.195, 0.014, 0.029, 6, 1, 1),
    peppercorns: pouchPeppercorns(),
  }), []);
  useEffect(() => () => Object.values(shapes).forEach((shape) => shape.dispose()), [shapes]);
  const uri = assets?.[0]?.localUri ?? assets?.[0]?.uri;

  return (
    <group position={[0.015, 0.178, 0.018]} rotation={[-0.42, 0.13, -0.18]}>
      <mesh geometry={shapes.peppercorns} castShadow>
        <meshStandardMaterial envMapIntensity={0.3} color="#ffffff" vertexColors roughness={0.94} />
      </mesh>
      <mesh geometry={shapes.wrapper} renderOrder={3}>
        <meshPhysicalMaterial
          color="#edf4ef"
          transparent
          opacity={0.22}
          roughness={0.12}
          metalness={0}
          clearcoat={1}
          clearcoatRoughness={0.08}
          depthWrite={false}
        />
      </mesh>
      <mesh geometry={shapes.seal} position={[0, 0.055, 0]} renderOrder={4}>
        <meshPhysicalMaterial envMapIntensity={0.3} color="#f5f7f2" transparent opacity={0.32} roughness={0.18} clearcoat={1} depthWrite={false} />
      </mesh>
      <Suspense fallback={null}>{uri ? <LabelFace uri={uri} /> : null}</Suspense>
    </group>
  );
}
