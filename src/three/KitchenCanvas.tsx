// '@react-three/fiber' resolves to its native build on iOS/Android and the DOM build on web.
import { Canvas } from '@react-three/fiber';
import type { ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';
import { ACESFilmicToneMapping, PCFSoftShadowMap } from 'three';
import {
  GestureDetector,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
} from 'react-native-gesture-handler';

import { EYE, FOV } from './framing';
import { clampOrbit, KitchenScene } from './KitchenScene';

/** The 3D kitchen. Drag to orbit, drag up/down to change height, pinch to zoom. */
export function KitchenCanvas(props: ComponentProps<typeof KitchenScene>) {
  const { orbitRef } = props;

  // runOnJS: these mutate a ref read by the render loop, no worklets needed.
  const pan = usePanGesture({
    runOnJS: true,
    maxPointers: 1,
    onUpdate: (event) => {
      const orbit = orbitRef.current;
      orbit.azimuth -= event.changeX * 0.006;
      orbit.height += event.changeY * 0.004;
      clampOrbit(orbit);
    },
  });
  const pinch = usePinchGesture({
    runOnJS: true,
    onUpdate: (event) => {
      const orbit = orbitRef.current;
      orbit.distance /= event.scaleChange;
      clampOrbit(orbit);
    },
  });
  const gesture = useSimultaneousGestures(pan, pinch);

  return (
    <GestureDetector gesture={gesture}>
      <View style={styles.fill}>
        <Canvas
          camera={{ position: [0, EYE, 2], fov: FOV, near: 0.1, far: 60 }}
          dpr={[1, 1.75]}
          shadows
          gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
          onCreated={({ gl }) => {
            gl.toneMapping = ACESFilmicToneMapping;
            gl.toneMappingExposure = 1;
            gl.shadowMap.type = PCFSoftShadowMap;
          }}
          style={styles.fill}>
          <KitchenScene {...props} />
        </Canvas>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
