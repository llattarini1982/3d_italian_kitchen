import { ViroARSceneNavigator } from '@reactvision/react-viro';
import { StyleSheet } from 'react-native';

import { ViroChefScene, type ARChefProps } from './ViroChefScene';

export type { ARChefProps };

/** Native AR view. Import this lazily: the module needs ViroReact's native code. */
export function ViroARView(props: ARChefProps) {
  return (
    <ViroARSceneNavigator
      style={styles.fill}
      autofocus
      // Flat clips and photos: HDR tone mapping would only wash out their colours.
      hdrEnabled={false}
      // Scenes read these from `sceneNavigator.viroAppProps`, so step changes flow into AR.
      viroAppProps={props}
      initialScene={{
        // Viro types the scene as a bare component; ours also takes the navigator prop.
        scene: ViroChefScene as unknown as () => React.JSX.Element,
      }}
    />
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
