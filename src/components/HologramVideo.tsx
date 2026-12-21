import { useVideoPlayer, VideoView } from 'expo-video';
import { StyleSheet, Text, View } from 'react-native';

import type { HologramClip } from '@/hologram/config';
import { colors, fonts } from '@/theme/colors';

/**
 * Fallback video hologram: plays the clip as a tinted overlay with scanlines.
 * Used where the clip cannot be chroma-keyed in the 3D scene (iOS and Android, or a clip
 * that fails to load on web), so the green background stays visible here.
 * Native clips are black-background: the screen blend turns black see-through, so Luca floats over the kitchen.
 */
export function HologramVideo({ clip }: { clip: HologramClip }) {
  const player = useVideoPlayer(clip.source, (instance) => {
    instance.loop = true;
    instance.muted = true;
    instance.play();
  });

  return (
    <View pointerEvents="none" style={styles.wrap}>
      <VideoView
        player={player}
        style={styles.video}
        contentFit="contain"
        nativeControls={false}
        surfaceType="textureView"
      />
      <View style={styles.tint} />
      <View style={styles.scanlines}>
        {Array.from({ length: 18 }).map((_, index) => (
          <View key={index} style={styles.scanline} />
        ))}
      </View>
      <Text style={styles.caption}>Video hologram preview</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  video: {
    width: '72%',
    height: '62%',
    opacity: 0.9,
    mixBlendMode: 'screen',
  },
  tint: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(70, 180, 230, 0.18)',
  },
  scanlines: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'space-evenly',
    opacity: 0.18,
  },
  scanline: {
    height: 1,
    backgroundColor: colors.hologram,
  },
  caption: {
    position: 'absolute',
    top: 148,
    alignSelf: 'center',
    color: colors.hologram,
    fontFamily: fonts.sansSemi,
    fontSize: 12,
  },
});
