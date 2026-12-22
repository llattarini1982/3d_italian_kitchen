import { CameraView, useCameraPermissions } from 'expo-camera';
import { useEffect, useState, type ComponentType } from 'react';
import { Image, Linking, Platform, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Tap } from '@/components/ui';
import { HOLOGRAM_STILL } from '@/hologram/config';
import { canUseViroAR, isExpoGo } from '@/runtime/environment';
import { colors, fonts } from '@/theme/colors';

import type { ARChefProps } from './ViroARView';

/**
 * AR chef. In a development or EAS build this is real counter placement with ViroReact.
 * In Expo Go and on web it falls back to the hologram still over the camera preview.
 */
export function ARChefExperience({
  recipeId,
  stepNumber,
  pose,
  ingredients,
  onToggleIngredient,
  resetKey,
}: Omit<ARChefProps, 'onPlacedChange'>) {
  const [permission, requestPermission] = useCameraPermissions();
  const [ViroView, setViroView] = useState<ComponentType<ARChefProps> | null>(null);
  const [placed, setPlaced] = useState(false);
  const [viroError, setViroError] = useState<string | null>(null);
  const [cameraFailed, setCameraFailed] = useState(false);
  const useNativeAR = canUseViroAR();
  // Below the screen's title (44 pt buttons), whatever the size of the notch or Dynamic Island.
  const bannerTop = { top: useSafeAreaInsets().top + 60 };
  // The gestures are explained once, then the camera view is left clear.
  const hint = !placed ? 'place' : stepNumber === 0 ? 'ingredients' : 'cook';
  const [seen, setSeen] = useState<string | null>(null);
  useEffect(() => {
    if (hint === 'place') return;
    const timer = setTimeout(() => setSeen(hint), 6000);
    return () => clearTimeout(timer);
  }, [hint]);

  useEffect(() => {
    if (!useNativeAR) return;
    let cancelled = false;
    import('./ViroARView')
      .then((module) => {
        if (!cancelled) setViroView(() => module.ViroARView);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setViroError(error instanceof Error ? error.message : 'ViroReact could not start.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [useNativeAR]);

  if (!permission) {
    return <View style={styles.fill} />;
  }

  if (!permission.granted && permission.canAskAgain) {
    return (
      <View style={styles.fill}>
        <View style={styles.fallback} />
        <Image source={HOLOGRAM_STILL} style={styles.hologram} resizeMode="contain" />
        <View style={styles.permission}>
          <Text style={styles.permissionTitle}>Camera access</Text>
          <Text style={styles.permissionCopy}>
            The AR chef needs the camera to place the hologram on your counter.
          </Text>
          <Tap style={styles.permissionButton} onPress={requestPermission}>
            <Text style={styles.permissionButtonLabel}>Allow camera</Text>
          </Tap>
        </View>
      </View>
    );
  }

  if (permission.granted && useNativeAR && ViroView && !viroError) {
    return (
      <View style={styles.fill}>
        <ViroView
          recipeId={recipeId}
          stepNumber={stepNumber}
          pose={pose}
          ingredients={ingredients}
          onToggleIngredient={onToggleIngredient}
          resetKey={resetKey}
          onPlacedChange={setPlaced}
        />
        {hint === seen ? null : (
          <View style={[styles.banner, bannerTop]} pointerEvents="none">
            <Text style={styles.bannerText}>
              {hint === 'place'
                ? 'Move slowly over your counter, then tap a highlighted spot.'
                : hint === 'ingredients'
                  ? 'Tap a spot when its ingredient is there. Drag to move, twist to turn.'
                  : 'Pinch to resize Luca, drag to move him.'}
            </Text>
          </View>
        )}
      </View>
    );
  }

  const showFallback = !permission.granted || cameraFailed;

  return (
    <View style={styles.fill}>
      {showFallback ? (
        <View style={styles.fallback} />
      ) : (
        <CameraView
          style={styles.fill}
          facing="back"
          onMountError={() => setCameraFailed(true)}
        />
      )}
      <Image source={HOLOGRAM_STILL} style={styles.hologram} resizeMode="contain" />
      <View style={[styles.banner, bannerTop]}>
        <Text style={styles.bannerText}>
          {showFallback
            ? 'The camera is off, so Luca stands on a plain background. You can still cook every step.'
            : isExpoGo()
              ? 'Expo Go preview: Luca floats over the camera. Placing him on the counter needs the full app.'
              : Platform.OS === 'web'
                ? 'In a browser, Luca floats over the camera. Placing him on the counter needs the phone app.'
                : viroError ?? 'Starting the AR session…'}
        </Text>
        {!permission.granted && Platform.OS !== 'web' ? (
          <Tap style={styles.settingsLink} onPress={() => void Linking.openSettings()}>
            <Text style={styles.settingsLabel}>Turn on the camera in Settings</Text>
          </Tap>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: '#000' },
  hologram: {
    position: 'absolute',
    alignSelf: 'center',
    bottom: '22%',
    width: '78%',
    height: '52%',
    opacity: 0.82,
  },
  fallback: {
    flex: 1,
    backgroundColor: '#3a2a22',
  },
  banner: {
    position: 'absolute',
    alignSelf: 'center',
    maxWidth: '88%',
    backgroundColor: 'rgba(20, 14, 10, 0.72)',
    borderRadius: 12,
    padding: 10,
  },
  bannerText: {
    color: colors.white,
    fontFamily: fonts.sans,
    fontSize: 14,
    lineHeight: 19,
    textAlign: 'center',
  },
  settingsLink: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  settingsLabel: { color: colors.white, fontFamily: fonts.sansBold, textDecorationLine: 'underline' },
  permission: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
    backgroundColor: 'rgba(20, 14, 10, 0.45)',
  },
  permissionTitle: {
    color: colors.white,
    fontFamily: fonts.serif,
    fontSize: 24,
  },
  permissionCopy: {
    color: '#f3e6d4',
    fontFamily: fonts.sans,
    textAlign: 'center',
    fontSize: 16,
  },
  permissionButton: {
    backgroundColor: colors.terracotta,
    borderRadius: 14,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  permissionButtonLabel: {
    color: colors.white,
    fontFamily: fonts.sansBold,
  },
});
