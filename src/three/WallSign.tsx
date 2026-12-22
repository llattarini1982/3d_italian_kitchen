import { useAssets } from 'expo-asset';
import { useEffect, useState } from 'react';
import { SRGBColorSpace, TextureLoader, type Texture } from 'three';

// Drawn by scripts/make-sign.py, 1024x768 each.
const GLOW = require('../../assets/images/kitchen/sign-glow.png');
const LETTERS = require('../../assets/images/kitchen/sign-letters.png');

function useTexture(uri: string | null | undefined) {
  const [texture, setTexture] = useState<Texture | null>(null);
  useEffect(() => {
    if (!uri) return;
    let active = true;
    const loading = new TextureLoader().load(uri, (map) => {
      if (!active) return;
      map.colorSpace = SRGBColorSpace;
      map.anisotropy = 8;
      setTexture(map);
    });
    return () => {
      active = false;
      loading.dispose();
    };
  }, [uri]);
  return texture;
}

/** "The Sound of Love, Cooking with Luca": lit letters standing off the brick, with their halo and shadow on it. */
export function WallSign({ position, width }: { position: [number, number, number]; width: number }) {
  const [assets] = useAssets([GLOW, LETTERS]);
  const glow = useTexture(assets?.[0]?.localUri ?? assets?.[0]?.uri);
  const letters = useTexture(assets?.[1]?.localUri ?? assets?.[1]?.uri);
  return (
    <group position={position}>
      {[glow, letters].map((map, index) =>
        map ? (
          <mesh key={index} position={[0, 0, index * 0.018]} renderOrder={index}>
            <planeGeometry args={[width, width * 0.75]} />
            <meshBasicMaterial map={map} transparent depthWrite={false} toneMapped={false} />
          </mesh>
        ) : null,
      )}
    </group>
  );
}
