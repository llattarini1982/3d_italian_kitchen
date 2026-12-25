import { useVideoPlayer, VideoView, type VideoPlayer } from 'expo-video';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fonts, gutter, radius } from '@/theme/colors';
import { PHONE_WIDTH, usePhoneFrame } from '@/theme/frame';

/**
 * One baked clip (810x1440): Luca's hologram welcome with his voice, then his silent idle loop.
 * Rebuild it with intro.py from the italian-kitchen-hologram project if the welcome changes,
 * and update the two timings below to match.
 */
const INTRO = require('../../assets/hologram/intro-welcome.mp4');
/** Second where the silent idle loop starts inside the clip. */
const LOOP_START = 11.875;
/** Seconds where Luca points down at the Start Cooking button. */
const POINT = [8.8, 10.5];
const CLIP_ASPECT = 810 / 1440;
// Browsers refuse sound before the first tap, so web opens silent with a button to hear Luca.
const OPENS_SILENT = Platform.OS === 'web';

/** Plays the welcome from the start with Luca's voice. */
function sayWelcome(player: VideoPlayer) {
  player.muted = false;
  player.currentTime = 0;
  player.play();
}

/** Full-screen welcome shown over the app when it opens. Start Cooking and Skip both close it. */
export function WelcomeIntro({ onDone }: { onDone: () => void }) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height } = useWindowDimensions();
  const width = usePhoneFrame() ? PHONE_WIDTH : windowWidth;
  const [pointing, setPointing] = useState(false);
  // Buttons stay under Luca: centred, never wider than 420.
  const side = Math.max(gutter, (width - 420) / 2);
  const [silent, setSilent] = useState(OPENS_SILENT);

  const player = useVideoPlayer(INTRO, (instance) => {
    instance.loop = false;
    instance.muted = OPENS_SILENT;
    instance.timeUpdateEventInterval = 0.2;
    instance.play();
  });

  useEffect(() => {
    // On web, play() does nothing until the video is on screen, so start it again here.
    player.play();
    const ended = player.addListener('playToEnd', () => {
      // Welcome said once: keep Luca standing in his silent idle loop.
      player.muted = true;
      player.currentTime = LOOP_START;
      player.play();
      setSilent(true);
    });
    const tick = player.addListener('timeUpdate', ({ currentTime }) =>
      setPointing(currentTime >= POINT[0] && currentTime <= POINT[1]),
    );
    return () => {
      ended.remove();
      tick.remove();
    };
  }, [player]);

  const hear = () => {
    sayWelcome(player);
    setSilent(false);
  };

  return (
    <View style={styles.root} accessibilityViewIsModal>
      <StatusBar style="light" />
      <VideoView
        player={player}
        style={styles.video}
        // Phones fill the screen; wider windows (tablets, web) show the whole clip instead of cutting Luca's head.
        contentFit={width / height > CLIP_ASPECT ? 'contain' : 'cover'}
        nativeControls={false}
        accessibilityLabel="Hologram of Chef Luca welcoming you to his kitchen"
      />
      <View style={[styles.header, { top: insets.top + 10 }]} pointerEvents="none">
        <Text style={styles.title} maxFontSizeMultiplier={1.3} accessibilityRole="header">
          3D AI Italian Kitchen
        </Text>
        <Text style={styles.subtitle} maxFontSizeMultiplier={1.3}>
          by @soundoflovewithluca
        </Text>
      </View>
      <View style={[styles.controls, { bottom: insets.bottom + 12, left: side, right: side }]}>
        <Pressable
          onPress={onDone}
          accessibilityRole="button"
          style={({ pressed }) => [styles.cook, pointing && styles.cookPointing, pressed && styles.pressed]}>
          <Text style={styles.cookLabel} maxFontSizeMultiplier={1.3}>
            Start Cooking
          </Text>
        </Pressable>
        <View style={styles.row}>
          {silent && (
            <Pressable
              onPress={hear}
              accessibilityRole="button"
              style={({ pressed }) => [styles.secondary, styles.hear, pressed && styles.pressed]}>
              <Text style={styles.secondaryLabel} maxFontSizeMultiplier={1.3} numberOfLines={1}>
                Hear Chef Luca
              </Text>
            </Pressable>
          )}
          <Pressable
            onPress={onDone}
            accessibilityRole="button"
            accessibilityLabel="Skip the introduction"
            style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}>
            <Text style={styles.secondaryLabel} maxFontSizeMultiplier={1.3} numberOfLines={1}>
              Skip intro
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, backgroundColor: colors.night },
  header: { position: 'absolute', left: gutter, right: gutter, alignItems: 'center' },
  title: { fontFamily: fonts.serif, fontSize: 24, lineHeight: 30, color: colors.white, textAlign: 'center' },
  subtitle: { fontFamily: fonts.sans, fontSize: 14, lineHeight: 18, color: colors.creamDark, marginTop: 2 },
  // A web <video> ignores inset and keeps its own 810x1440 size, so it needs a real width and height.
  video: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  controls: { position: 'absolute', gap: 10 },
  cook: {
    minHeight: 50,
    borderRadius: 25,
    borderWidth: 3,
    borderColor: colors.gold,
    backgroundColor: colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Lights up while Luca points at it. One steady change, no flashing.
  cookPointing: { backgroundColor: colors.goldBright, borderColor: colors.white, transform: [{ scale: 1.04 }] },
  cookLabel: { fontFamily: fonts.sansBold, fontSize: 17, color: colors.goldInk },
  row: { flexDirection: 'row', gap: 10 },
  secondary: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.lg + 2,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: colors.creamDark,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  hear: { borderColor: colors.hologram },
  secondaryLabel: { fontFamily: fonts.sansSemi, fontSize: 15, color: colors.white },
  pressed: { opacity: 0.7 },
});
