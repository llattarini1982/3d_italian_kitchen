import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';

import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { HologramVideo } from '@/components/HologramVideo';
import { StepTimer } from '@/components/StepTimer';
import { Segmented, Tap } from '@/components/ui';
import { useRecipe } from '@/data/recipes';
import { usePro } from '@/state/ProContext';
import { isRecipeLocked } from '@/state/proAccess';
import { AVATAR_CLIP, getHologramClip, LUCA_AVATAR } from '@/hologram/config';
import { colors, fonts } from '@/theme/colors';
import { KitchenCanvas } from '@/three/KitchenCanvas';
import { clampOrbit, DEFAULT_ORBIT, ORBIT_LIMITS } from '@/three/KitchenScene';
import { videoHologramInScene, type ChefScreenRect } from '@/three/VideoHologram';

type KitchenMode = 'avatar' | 'video';
const modeLabels = ['3D avatar', 'Video hologram'] as const;

export default function KitchenScreen() {
  const params = useLocalSearchParams<{ recipeId?: string; step?: string; mode?: string }>();
  const requested = useRecipe(params.recipeId, 'tagliatelle-al-ragu');
  const { isPro, isLoading: proLoading } = usePro();
  const freeFallback = useRecipe('tagliatelle-al-ragu', 'tagliatelle-al-ragu');
  const lockedProRecipe = !!params.recipeId && isRecipeLocked(requested.id, isPro);
  useEffect(() => {
    // A Pro recipe opened in the 3D Kitchen by a free user goes to the paywall.
    if (lockedProRecipe && !proLoading) router.replace('/paywall');
  }, [lockedProRecipe, proLoading]);
  const recipe = lockedProRecipe ? freeFallback : requested;
  const initialStep = Math.min(Math.max(Number(params.step ?? 3) - 1, 0), recipe.steps.length - 1);
  const [stepIndex, setStepIndex] = useState(Number.isFinite(initialStep) ? initialStep : 2);
  // Camera target shared with the 3D scene. Mutated in place, see Orbit in KitchenScene.
  const orbitRef = useRef({ ...DEFAULT_ORBIT });
  const [infoOpen, setInfoOpen] = useState(false);
  // Luca's own welcome clip greets every cook: video is the default, the 3D avatar is one tap away.
  const [mode, setMode] = useState<KitchenMode>(params.mode === 'avatar' ? 'avatar' : 'video');
  const [chefRect, setChefRect] = useState<ChefScreenRect | null>(null);

  const step = recipe.steps[stepIndex] ?? recipe.steps[0];
  const pose = stepIndex % 2 === 0 ? 'stir' : 'pasta';
  // Until a GLB avatar exists, the 3D avatar tab plays Luca's clip in his own colours.
  const clip = mode === 'avatar' ? AVATAR_CLIP : getHologramClip(recipe.id, stepIndex + 1);
  const showsClip = mode === 'video' || !LUCA_AVATAR.model;
  // Web keys the clip inside the 3D scene. Native, or a clip that fails to load, uses the overlay.
  const [keyingFailed, setKeyingFailed] = useState(false);
  const onVideoUnavailable = useCallback(() => setKeyingFailed(true), []);
  const overlayVideo = showsClip && (!videoHologramInScene || keyingFailed);

  return (
    <View style={styles.screen}>
      <KitchenCanvas
        orbitRef={orbitRef}
        hologram={mode}
        clip={clip}
        onVideoUnavailable={onVideoUnavailable}
        onChefScreenRect={videoHologramInScene ? undefined : setChefRect}
        recipeId={recipe.id}
        stepNumber={stepIndex + 1}
        pose={pose}
      />
      {overlayVideo ? <HologramVideo key={mode} clip={clip} rect={videoHologramInScene ? null : chefRect} /> : null}

      <SafeAreaView style={styles.overlay} edges={['top']} pointerEvents="box-none">
        <View>
          <View style={styles.header}>
            <Tap style={styles.round} onPress={() => router.back()} accessibilityLabel="Go back">
              <Ionicons name="chevron-back" size={20} color={colors.ink} />
            </Tap>
            <View style={styles.headerCopy}>
              <Text style={styles.headerTitle}>3D Kitchen</Text>
              <Text style={styles.headerSub}>Step into an Italian kitchen</Text>
            </View>
            <Tap style={styles.round} onPress={() => setInfoOpen((open) => !open)} accessibilityLabel="Kitchen menu">
              <Ionicons name="menu" size={20} color={colors.ink} />
            </Tap>
          </View>

          <View style={styles.modeRow}>
            <Segmented
              onDark
              options={modeLabels}
              value={mode === 'avatar' ? modeLabels[0] : modeLabels[1]}
              onChange={(label) => setMode(label === modeLabels[0] ? 'avatar' : 'video')}
            />
          </View>
        </View>

        <View style={styles.controls}>
          <Tap
            style={styles.control}
            accessibilityLabel="Rotate the kitchen"
            onPress={() => {
              const orbit = orbitRef.current;
              // Step around the kitchen, swinging back to the other side at the wall.
              const next = orbit.azimuth + 0.5;
              orbit.azimuth = next > ORBIT_LIMITS.azimuth[1] ? ORBIT_LIMITS.azimuth[0] : next;
              clampOrbit(orbit);
            }}>
            <Ionicons name="sync-outline" size={18} color={colors.white} />
            <Text style={styles.controlLabel}>Rotate</Text>
          </Tap>
          <Tap
            style={styles.control}
            accessibilityLabel="Zoom"
            onPress={() => {
              const orbit = orbitRef.current;
              orbit.distance = orbit.distance > 2.3 ? orbit.distance - 0.5 : ORBIT_LIMITS.distance[1];
            }}>
            <Ionicons name="search-outline" size={18} color={colors.white} />
            <Text style={styles.controlLabel}>Zoom</Text>
          </Tap>
          <Tap style={styles.control} onPress={() => setInfoOpen((open) => !open)}>
            <Ionicons name="information-circle-outline" size={18} color={colors.white} />
            <Text style={styles.controlLabel}>Info</Text>
          </Tap>
        </View>

        {infoOpen ? (
          <View style={styles.infoCard}>
            <Text style={styles.infoTitle}>{recipe.name}</Text>
            <Text style={styles.infoCopy}>{recipe.description}</Text>
            <Tap onPress={() => router.push(`/ar/${recipe.id}`)}>
              <Text style={styles.infoLink}>Place hologram on your counter</Text>
            </Tap>
            <Tap onPress={() => router.push({ pathname: '/ask-chef', params: { recipeId: recipe.id, step: String(stepIndex + 1) } })}>
              <Text style={styles.infoLink}>Ask the Chef</Text>
            </Tap>
          </View>
        ) : null}

        <View style={styles.stepCard}>
          <Text style={styles.stepCount}>
            Step {stepIndex + 1} of {recipe.steps.length}
          </Text>
          <Text style={styles.stepTitle}>{step.title}</Text>
          <Text style={styles.stepCopy}>{step.instruction}</Text>
          <StepTimer recipeId={recipe.id} stepIndex={stepIndex} step={step} />
          <View style={styles.stepActions}>
            <Tap
              disabled={stepIndex === 0}
              onPress={() => setStepIndex((value) => Math.max(0, value - 1))}>
              <Text style={[styles.stepNav, stepIndex === 0 && styles.stepNavDisabled]}>Previous</Text>
            </Tap>
            <Tap
              style={styles.next}
              onPress={() => setStepIndex((value) => Math.min(recipe.steps.length - 1, value + 1))}>
              <Ionicons name="chevron-forward" size={20} color={colors.ink} />
            </Tap>
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.kitchen },
  overlay: { ...StyleSheet.absoluteFill, justifyContent: 'space-between', paddingHorizontal: 14, paddingBottom: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCopy: { flex: 1, alignItems: 'center' },
  headerTitle: { color: colors.white, fontFamily: fonts.serif, fontSize: 22 },
  headerSub: { color: '#f0e2d2', fontFamily: fonts.sans, fontSize: 13 },
  modeRow: { alignSelf: 'center', width: 260, marginTop: 12 },
  controls: { position: 'absolute', right: 14, top: '42%', gap: 8 },
  control: {
    width: 64,
    backgroundColor: 'rgba(28, 20, 16, 0.72)',
    borderRadius: 14,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
    paddingVertical: 8,
    gap: 2,
  },
  controlLabel: { color: colors.white, fontFamily: fonts.sans, fontSize: 11 },
  infoCard: {
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 14,
    gap: 6,
    marginBottom: 8,
  },
  infoTitle: { fontFamily: fonts.serif, fontSize: 18, color: colors.ink },
  infoCopy: { fontFamily: fonts.sans, fontSize: 15, color: colors.muted },
  infoLink: { fontFamily: fonts.sansSemi, fontSize: 17, color: colors.terracotta, marginTop: 6 },
  stepCard: {
    backgroundColor: colors.card,
    borderRadius: 20,
    borderCurve: 'continuous',
    padding: 16,
  },
  stepCount: { fontFamily: fonts.sans, fontSize: 13, color: colors.muted },
  stepTitle: { fontFamily: fonts.serif, color: colors.terracotta, fontSize: 22, marginTop: 2 },
  stepCopy: { fontFamily: fonts.sans, color: colors.ink, fontSize: 17, marginTop: 4, lineHeight: 22 },
  stepActions: { marginTop: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  stepNav: { fontFamily: fonts.sansSemi, fontSize: 17, color: colors.terracotta },
  stepNavDisabled: { color: colors.line },
  next: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.creamDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
