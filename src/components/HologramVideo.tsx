import { useVideoPlayer, VideoView } from 'expo-video';
import { StyleSheet, View } from 'react-native';

import type { HologramClip } from '@/hologram/config';
import type { ChefScreenRect } from '@/three/VideoHologram';

/**
 * Native video hologram: expo-gl cannot draw video inside the 3D scene, so the clip plays on top
 * of it, placed where the scene's chef stands (rect) and cut off at the counter.
 * Native clips are blue on black: the screen blend turns black see-through, so Luca floats in the kitchen.
 * With no rect (a web clip that failed to key) it falls back to the middle of the screen.
 */
export function HologramVideo({ clip, rect }: { clip: HologramClip; rect?: ChefScreenRect | null }) {
  const player = useVideoPlayer(clip.source, (instance) => {
    instance.loop = true;
    instance.muted = true;
    instance.play();
  });

  return (
    <View
      pointerEvents="none"
      style={
        rect
          ? [styles.window, { left: rect.left, top: rect.top, width: rect.width, height: rect.visibleHeight }]
          : styles.centered
      }
    >
      <VideoView
        player={player}
        style={rect ? { width: rect.width, height: rect.height } : styles.centeredVideo}
        contentFit="contain"
        nativeControls={false}
        surfaceType="textureView"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  window: { position: 'absolute', overflow: 'hidden', opacity: 0.92, mixBlendMode: 'screen' },
  centered: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.92,
    mixBlendMode: 'screen',
  },
  centeredVideo: { width: '72%', height: '62%' },
});
