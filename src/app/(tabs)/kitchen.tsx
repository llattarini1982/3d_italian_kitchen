import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CloseUp } from '@/components/CloseUp';
import { HologramVideo } from '@/components/HologramVideo';
import { StepTimer } from '@/components/StepTimer';
import { Segmented, Tap } from '@/components/ui';
import { useRecipe } from '@/data/recipes';
import { getCloseUps, getHologramClip, getKitchenClip, getNaturalClip, getVoiceFilm, getGreeting, GREETING_STILL, KITCHEN_HERO, LUCA_AVATAR } from '@/hologram/config';
import { API_URL } from '@/runtime/environment';
import { usePro } from '@/state/ProContext';
import { isComingSoon, isRecipeLocked } from '@/state/proAccess';
import { colors, fonts } from '@/theme/colors';
import { KitchenCanvas } from '@/three/KitchenCanvas';
import { clampOrbit, DEFAULT_ORBIT, ORBIT_LIMITS, type SafeFrame } from '@/three/KitchenScene';
import { videoHologramInScene, type ChefScreenRect } from '@/three/VideoHologram';
import { greeterShift } from '@/three/framing';
import { unlockVoice } from '@/voice/player';
import { cardOfStep, cookingScenes, LANGUAGES, scenesOfStep } from '@/voice/scenes';
import { filmedStep } from '@/webar/stations';
import { getLanguage, onLanguage, setLanguage } from '@/voice/session';
import { useNarration, useRecordings } from '@/voice/useNarration';

type KitchenMode = 'avatar' | 'video' | '3d';
const MODES: { id: KitchenMode; label: string }[] = [
  { id: 'video', label: 'Hologram' },
  { id: 'avatar', label: 'Natural' },
  ...(LUCA_AVATAR.model ? [{ id: '3d' as const, label: '3D' }] : []),
];
/** On phones the clip lies over the scene. With the 3D avatar only its sound is wanted. */
const VOICE_ONLY: ChefScreenRect = { left: 0, top: 0, width: 1, height: 1, visibleHeight: 0 };

/** The scenes in which the guanciale goes into the pan: after them there is no raw piece on the counter. */
const FRYING = ['crisp-guanciale', 'step-1f7877c9-353e'];

/** The scene in which the eggs and pecorino are mixed, and the one in which they go into the pan: in between the bowl waits on the counter. */
const SAUCE = { mixed: 'mix-eggs', used: 'step-10ee97e2-c61e' };

/** Space around the header and the card, and between them. */
const EDGE = { side: 14, bottom: 12 };

/** "1. Trim it" gets its number in a column of its own, so every step starts, and goes on, at the same edge. */
function StepCopy({ text }: { text: string }) {
  return text.split('\n').map((line, index) => {
    const [, number, words] = /^(\d+\.)\s+(.*)$/.exec(line) ?? [];
    if (!number) return <Text key={index} style={styles.stepCopy}>{line || ' '}</Text>;
    return (
      <View key={index} style={styles.stepLine}>
        <Text style={[styles.stepCopy, styles.stepLineNumber]}>{number}</Text>
        <Text style={[styles.stepCopy, styles.stepLineWords]}>{words}</Text>
      </View>
    );
  });
}

export default function KitchenScreen() {
  const params = useLocalSearchParams<{ recipeId?: string; step?: string; mode?: string; preview?: string }>();
  const requested = useRecipe(params.recipeId, 'spaghetti-alla-carbonara');
  const { isPro, isLoading: proLoading } = usePro();
  const freeFallback = useRecipe('spaghetti-alla-carbonara', 'spaghetti-alla-carbonara');
  // Chef Studio's preview opens any recipe, once the server has confirmed that it is Luca who is asking.
  const studio = useRecordings(params.preview ? requested.id : undefined, true);
  const lockedProRecipe = !!params.recipeId && !studio.preview && isRecipeLocked(requested.id, isPro);
  useEffect(() => {
    if (lockedProRecipe && !proLoading && !studio.loading) router.replace('/paywall');
  }, [lockedProRecipe, proLoading, studio.loading]);
  const recipe = lockedProRecipe || (isComingSoon(requested.id) && !studio.preview) ? freeFallback : requested;
  const initialStep = Math.min(Math.max(Number(params.step ?? 3) - 1, 0), requested.steps.length - 1);
  const [wantedStep, setStepIndex] = useState(Number.isFinite(initialStep) ? initialStep : 2);
  const stepIndex = Math.min(wantedStep, recipe.steps.length - 1);
  const orbitRef = useRef({ ...DEFAULT_ORBIT });
  // The camera fits Luca and the worktop between the header and the card, whatever their size.
  const frameRef = useRef<SafeFrame | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [welcomeOpen, setWelcomeOpen] = useState(!(params.preview && params.step));
  const [replayKey, setReplayKey] = useState(0);
  const [chosen, setMode] = useState<KitchenMode | undefined>(MODES.find((item) => item.id === params.mode)?.id);
  const [chefRect, setChefRect] = useState<ChefScreenRect | null>(null);
  // His hologram welcomes visitors in front of the counter. Chef Studio's preview plays the recorded welcome behind it.
  const welcome = getGreeting(recipe.id);
  const greeting = welcomeOpen && !!welcome && !params.preview;
  const { width, height } = useWindowDimensions();
  const isCompact = width < 480;
  /** The smallest phones have no room for these two buttons: dragging and pinching do the same. */
  const isTiny = width < 360;
  /** A phone on its side: every row counts. */
  const isShort = height < 520;
  // On computers, and phones on their side, the card stands beside Luca instead of under him.
  const beside = !greeting && (width >= 900 || (isShort && width > height));
  const cardWidth = Math.min(410, Math.round(width * 0.44));
  const sizes = useRef({ top: 0, card: 0, width: 0, height: 0 });
  const measure = useCallback(
    (part: Partial<typeof sizes.current>) => {
      const now = Object.assign(sizes.current, part);
      if (!now.top || !now.card || !now.height) return;
      frameRef.current = {
        // On its side the title is gone, and he stands between the two round buttons.
        top: greeting && isShort ? 10 : now.top,
        bottom: now.height - EDGE.bottom - (beside ? 0 : now.card + 8),
        centre: (now.width - (beside ? cardWidth + EDGE.side : 0)) / 2,
      };
    },
    [beside, cardWidth, greeting, isShort],
  );
  useEffect(() => measure({}), [measure]);

  const step = recipe.steps[stepIndex] ?? recipe.steps[0];
  // Steps added in Chef Studio have no film: Luca waits at the counter while he talks.
  const filmed = filmedStep(recipe, stepIndex);
  const stepOf = (id: string) => cookingScenes(recipe).find((scene) => scene.id === id)?.recipeStep ?? 99;
  const fried = !welcomeOpen && FRYING.some((id) => stepOf(id) < stepIndex);
  const sauce = !welcomeOpen && stepOf(SAUCE.mixed) < stepIndex && stepIndex <= stepOf(SAUCE.used);
  const pose = welcomeOpen && !greeting ? 'idle' : stepIndex % 2 === 0 ? 'stir' : 'pasta';
  // Luca's studio recording wins over the sound of his filmed clip. Nobody speaks while we find out which it is.
  const recordings = useRecordings(recipe.id, studio.preview);
  const card = cardOfStep(recipe, stepIndex, recordings.find);
  const focused = useIsFocused();
  const language = useSyncExternalStore(onLanguage, getLanguage, getLanguage);
  const mode = chosen ?? 'video';
  const narration = useNarration({
    recordings,
    // During the hologram's welcome, which has its own voice, the first step gets ready.
    scenes: welcomeOpen && !greeting ? ['welcome'] : scenesOfStep(recipe, stepIndex),
    next: welcomeOpen && !greeting ? scenesOfStep(recipe, stepIndex)[0] : scenesOfStep(recipe, stepIndex + 1)[0],
    on: focused && !studio.loading && !greeting,
    take: replayKey,
    filmOf: (take) => (videoHologramInScene && mode !== '3d' ? getVoiceFilm(take.path, mode !== 'video', take.film) : undefined),
  });
  const recorded = narration.takes > 0 && !narration.failed;
  const silent = greeting ? !focused : studio.loading || recordings.loading || recorded;

  // Shown inside another page (LogoLap's /b/chef-luca/room), the kitchen says which step is open, so that page can count recipes.
  // Any page may hear it: a step number is no secret.
  useEffect(() => {
    if (Platform.OS !== 'web' || welcomeOpen || window.parent === window) return;
    window.parent.postMessage({ source: 'italian-kitchen', type: 'step', recipeId: recipe.id, step: stepIndex + 1, steps: recipe.steps.length }, '*');
  }, [welcomeOpen, recipe.id, recipe.steps.length, stepIndex]);

  // A film made for the very recording he is saying has the right lips, and wins over his other films.
  const voiceFilm = recorded && mode !== '3d' ? getVoiceFilm(narration.path, mode !== 'video', narration.film) : undefined;
  // He has said it all: after a moment he stops, and the way on says what comes next.
  const wayOn = narration.finished ? voiceFilm?.then : undefined;
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!wayOn) return;
    const timer = setTimeout(() => setAsking(true), 5000);
    return () => {
      clearTimeout(timer);
      setAsking(false);
    };
  }, [wayOn]);
  const avatar = !!LUCA_AVATAR.model && mode === '3d';
  // Real food in a window beside him while he works. A phone on its side has no room for it.
  const closeUps = (narration.speaking || narration.finished) && !asking && !welcomeOpen && !isShort ? getCloseUps(narration.path) : undefined;
  const clip = (greeting && welcome) || (voiceFilm ?? getKitchenClip(recipe.id, welcomeOpen ? 0 : filmed, mode !== 'video'));
  // The overlay cannot read the kitchen's packed clips.
  const overlayClip = clip.packed ? (mode === 'video' ? getHologramClip : getNaturalClip)(recipe.id, filmed) : clip;
  const [keyingFailed, setKeyingFailed] = useState(false);
  const onVideoUnavailable = useCallback(() => setKeyingFailed(true), []);
  const overlayVideo = !videoHologramInScene || (keyingFailed && !avatar);
  const hearAgain = () => {
    unlockVoice();
    setReplayKey((key) => key + 1);
  };

  const resetView = () => {
    Object.assign(orbitRef.current, DEFAULT_ORBIT);
  };

  const hearButton = (
    <Tap
      key="hear"
      style={[styles.replayButton, greeting && styles.greetingReplay, greeting && !isShort && styles.stacked]}
      onPress={hearAgain}
      accessibilityLabel="Replay Chef Luca's welcome with sound">
      <Ionicons name="volume-high-outline" size={19} color={colors.white} />
      <Text style={styles.replayLabel}>Hear Luca</Text>
    </Tap>
  );
  const startButton = (
    <Tap
      key="start"
      style={[styles.startButton, greeting && !isShort && styles.stacked]}
      onPress={() => {
        unlockVoice();
        setWelcomeOpen(false);
      }}
      accessibilityLabel="Start cooking with Chef Luca">
      <Text style={styles.startLabel}>Start cooking</Text>
      <Ionicons name="arrow-forward" size={19} color={colors.ink} />
    </Tap>
  );

  return (
    <View style={styles.screen}>
      <Image source={greeting ? GREETING_STILL : KITCHEN_HERO} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition={greeting ? { left: '21%', top: '50%' } : 'center'} />
      <KitchenCanvas
        orbitRef={orbitRef}
        frameRef={frameRef}
        hologram={mode}
        clip={clip}
        replayKey={replayKey}
        onVideoUnavailable={onVideoUnavailable}
        onChefScreenRect={videoHologramInScene ? undefined : setChefRect}
        recipeId={recipe.id}
        avatar={avatar}
        words={narration.script ?? (welcomeOpen && !greeting ? '' : step.instruction)}
        pose={pose}
        silent={silent}
        speaking={narration.speaking}
        fried={fried}
        sauce={sauce}
      />
      {overlayVideo ? (
        <HologramVideo key={`${mode}-${replayKey}-${overlayClip.source}-${silent}`} clip={overlayClip} rect={videoHologramInScene ? null : avatar ? VOICE_ONLY : chefRect} silent={silent} />
      ) : null}

      <SafeAreaView
        style={[styles.overlay, beside && styles.overlayBeside]}
        edges={['top']}
        pointerEvents="box-none"
        onLayout={({ nativeEvent: { layout } }) => measure({ width: layout.width, height: layout.height })}>
        <View
          style={[styles.topSection, beside && styles.topSectionBeside]}
          pointerEvents="box-none"
          onLayout={({ nativeEvent: { layout } }) => measure({ top: layout.y + layout.height + 10 })}>
          <View style={styles.header} pointerEvents="box-none">
            <Tap style={styles.round} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} accessibilityLabel="Go back">
              <Ionicons name="chevron-back" size={20} color={colors.white} />
            </Tap>
            {isShort ? null : (
            <View style={styles.headerCopy}>
              <Text style={[styles.headerTitle, isCompact && styles.headerTitleCompact, isTiny && styles.headerTitleSmall]} numberOfLines={1} adjustsFontSizeToFit>
                {isCompact ? 'Italian Kitchen 3D' : '3D AI Italian Kitchen'}
              </Text>
              <Text style={styles.headerSub}>{isCompact ? 'Benvenuti • Chef Luca is here' : 'Benvenuti • Chef Luca is here to guide you'}</Text>
            </View>
            )}
            <Tap
              style={styles.round}
              onPress={() => setInfoOpen((open) => !open)}
              accessibilityLabel="Kitchen menu"
              accessibilityState={{ expanded: infoOpen }}>
              <Ionicons name={infoOpen ? 'close' : 'menu'} size={20} color={colors.white} />
            </Tap>
          </View>

          {greeting ? null : (
          <View style={styles.modeRow}>
            <View style={styles.modes}>
              <Segmented
                onDark
                options={MODES.map((item) => item.label)}
                value={MODES.find((item) => item.id === mode)!.label}
                onChange={(label) => setMode(MODES.find((item) => item.label === label)!.id)}
              />
            </View>
            {isTiny ? null : (
            <>
            <Tap
              style={styles.control}
              accessibilityLabel="Rotate the kitchen"
              onPress={() => {
                const orbit = orbitRef.current;
                const next = orbit.azimuth + 0.42;
                orbit.azimuth = next > ORBIT_LIMITS.azimuth[1] ? ORBIT_LIMITS.azimuth[0] : next;
                clampOrbit(orbit);
              }}>
              <Ionicons name="sync-outline" size={19} color={colors.white} />
            </Tap>
            <Tap
              style={styles.control}
              accessibilityLabel="Zoom the kitchen"
              onPress={() => {
                const orbit = orbitRef.current;
                orbit.distance = orbit.distance > ORBIT_LIMITS.distance[0] + 0.01 ? orbit.distance - 0.15 : ORBIT_LIMITS.distance[1];
                clampOrbit(orbit);
              }}>
              <Ionicons name="search-outline" size={19} color={colors.white} />
            </Tap>
            </>
            )}
            <Tap style={styles.control} onPress={resetView} accessibilityLabel="Reset kitchen view">
              <Ionicons name="scan-outline" size={19} color={colors.white} />
            </Tap>
          </View>
          )}
          {closeUps?.map(({ source, label, at }) => (
            <View key={`${replayKey}-${source}`} style={[styles.closeUp, clip.aside && (!beside || width < 1440) && styles.closeUpAside]} pointerEvents="none">
              <CloseUp source={source} label={label} at={at} width={Math.min(210, Math.round(width * 0.31))} />
            </View>
          ))}
        </View>

        <View
          style={[styles.bottomSection, greeting && !isShort && styles.bottomSectionGreeting, greeting && { transform: [{ translateX: greeterShift(width, height, isShort ? 560 : 420) }] }, beside && [styles.bottomSectionBeside, { width: cardWidth }]]}
          // The information card covers the kitchen for a moment: the camera does not move for it.
          onLayout={({ nativeEvent: { layout } }) => {
            if (!infoOpen) measure({ card: layout.height });
          }}>
          {infoOpen ? (
            <View style={styles.infoCard}>
              <View style={styles.infoHeading}>
                <Text style={styles.infoTitle}>{recipe.name}</Text>
                <Tap onPress={() => setInfoOpen(false)} accessibilityLabel="Close kitchen information" style={styles.infoClose}>
                  <Ionicons name="close" size={18} color={colors.ink} />
                </Tap>
              </View>
              <Text style={styles.infoCopy}>{recipe.description}</Text>
              <Tap onPress={() => router.push(`/ar/${recipe.id}`)} style={styles.infoAction}>
                <Ionicons name="cube-outline" size={18} color={colors.terracotta} />
                <Text style={styles.infoLink}>Place hologram on your counter</Text>
              </Tap>
              <Tap
                onPress={() => router.push({ pathname: '/ask-chef', params: { recipeId: recipe.id, step: String(stepIndex + 1) } })}
                style={styles.infoAction}>
                <Ionicons name="chatbubble-ellipses-outline" size={18} color={colors.terracotta} />
                <Text style={styles.infoLink}>Ask the Chef</Text>
              </Tap>
              {API_URL ? (
                <Segmented
                  options={LANGUAGES.map((item) => item.name)}
                  value={LANGUAGES.find((item) => item.id === language)!.name}
                  onChange={(name) => setLanguage(LANGUAGES.find((item) => item.name === name)!.id)}
                />
              ) : null}
            </View>
          ) : greeting ? (
            <View style={[styles.greetingActions, isShort && styles.greetingActionsShort]}>
              {startButton}
              {hearButton}
            </View>
          ) : welcomeOpen ? (
            <View style={styles.welcomeCard}>
              <View style={styles.liveRow}>
                <View style={styles.liveDot} />
                <Text style={styles.liveLabel}>{recordings.preview ? 'STUDIO PREVIEW, WITH UNPUBLISHED RECORDINGS' : mode === 'video' ? 'CHEF LUCA • HOLOGRAM WELCOME' : 'COOKING WITH LUCA'}</Text>
              </View>
              <Text style={styles.welcomeTitle}>Benvenuti in cucina.</Text>
              <Text style={styles.welcomeCopy}>I’m Luca. Let’s cook something beautiful together, one simple step at a time.</Text>
              <View style={styles.welcomeActions}>
                {hearButton}
                {startButton}
              </View>
            </View>
          ) : (
            <View style={styles.stepCard}>
              <View style={styles.stepHeading}>
                <View style={styles.stepHeadingCopy}>
                  <Text style={styles.stepCount}>Step {stepIndex + 1} of {recipe.steps.length}{recordings.preview ? ' • Studio preview' : ''}</Text>
                  <Text style={styles.stepTitle}>{card.title}</Text>
                </View>
                {narration.takes > 0 ? (
                  <Tap onPress={hearAgain} style={styles.chefButton} accessibilityLabel="Hear Chef Luca again">
                    <Ionicons name="volume-high-outline" size={18} color={colors.hologramDeep} />
                  </Tap>
                ) : null}
                <Tap onPress={() => setWelcomeOpen(true)} style={styles.chefButton} accessibilityLabel="Return to Chef Luca's welcome">
                  <Ionicons name="person-outline" size={18} color={colors.hologramDeep} />
                </Tap>
              </View>
              <ScrollView style={[styles.stepScroll, height < 700 && !beside && styles.stepScrollSmall, beside && !isShort && styles.stepScrollTall]}>
                <StepCopy text={card.words} />
              </ScrollView>
              <StepTimer recipeId={recipe.id} stepIndex={stepIndex} step={step} />
              <View style={styles.stepActions}>
                <Tap
                  disabled={stepIndex === 0}
                  onPress={() => setStepIndex((value) => Math.max(0, value - 1))}
                  accessibilityLabel="Previous recipe step">
                  <Text style={[styles.stepNav, stepIndex === 0 && styles.stepNavDisabled]}>Previous</Text>
                </Tap>
                <Tap
                  style={[styles.next, asking && styles.nextAsking, stepIndex === recipe.steps.length - 1 && styles.nextDisabled]}
                  disabled={stepIndex === recipe.steps.length - 1}
                  accessibilityLabel={asking && wayOn ? `${wayOn}. Next recipe step` : 'Next recipe step'}
                  onPress={() => setStepIndex((value) => Math.min(recipe.steps.length - 1, value + 1))}>
                  {asking && wayOn ? <Text style={styles.nextLabel}>{wayOn}</Text> : null}
                  <Ionicons name="chevron-forward" size={20} color={colors.ink} />
                </Tap>
              </View>
            </View>
          )}
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.kitchen },
  overlay: { ...StyleSheet.absoluteFill, justifyContent: 'space-between', paddingHorizontal: EDGE.side, paddingBottom: EDGE.bottom },
  overlayBeside: { flexDirection: 'row', gap: EDGE.side },
  // Space under the edge for screens without a notch, where the safe area adds none.
  topSection: { paddingTop: 10, width: '100%', maxWidth: 780, alignSelf: 'center' },
  topSectionBeside: { flex: 1, maxWidth: 'auto', alignSelf: 'flex-start' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(25, 19, 14, 0.76)',
    borderWidth: 1,
    borderColor: 'rgba(255, 239, 214, 0.24)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Same dark plate as the round buttons, so the title stays readable over the bright window.
  headerCopy: {
    flexShrink: 1,
    alignItems: 'center',
    backgroundColor: 'rgba(25, 19, 14, 0.76)',
    borderRadius: 18,
    borderCurve: 'continuous',
    paddingHorizontal: 14,
    paddingVertical: 5,
  },
  headerTitle: { color: colors.white, fontFamily: fonts.serif, fontSize: 22 },
  headerTitleCompact: { fontSize: 18 },
  headerTitleSmall: { fontSize: 15 },
  headerSub: { color: '#f0e2d2', fontFamily: fonts.sans, fontSize: 13 },
  // Mode and view controls share one row, so nothing sits over Luca or his hands.
  modeRow: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', width: '100%', maxWidth: 420, gap: 8, marginTop: 8 },
  modes: { flex: 1 },
  // Hangs under the controls without taking room, so the camera does not move for it.
  closeUp: { position: 'absolute', top: '100%', left: 0, marginTop: 12 },
  // Except on a wide screen he stands at the left in these films: the window leaves his face free.
  closeUpAside: { left: 'auto', right: 0 },
  control: {
    width: 44,
    height: 44,
    backgroundColor: 'rgba(25, 19, 14, 0.76)',
    borderRadius: 22,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: 'rgba(255, 239, 214, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomSection: { width: '100%', maxWidth: 560, alignSelf: 'center' },
  bottomSectionGreeting: { maxWidth: 420 },
  bottomSectionBeside: { alignSelf: 'flex-end', maxHeight: '100%', paddingTop: 10 },
  // Under his feet: the way in first, as in his welcome film.
  greetingActions: { gap: 10 },
  greetingActionsShort: { flexDirection: 'row' },
  stacked: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  greetingReplay: { backgroundColor: 'rgba(23, 27, 25, 0.8)' },
  welcomeCard: {
    backgroundColor: 'rgba(23, 27, 25, 0.91)',
    borderRadius: 20,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: 'rgba(122, 215, 255, 0.35)',
    padding: 18,
    gap: 8,
  },
  liveRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.hologram },
  liveLabel: { color: colors.hologram, fontFamily: fonts.sansSemi, fontSize: 11, letterSpacing: 0.9 },
  welcomeTitle: { fontFamily: fonts.serif, fontSize: 25, lineHeight: 31, color: colors.white },
  welcomeCopy: { fontFamily: fonts.sans, fontSize: 16, lineHeight: 22, color: '#f0e7db', maxWidth: 340 },
  welcomeActions: { flexDirection: 'row', gap: 10, marginTop: 6 },
  replayButton: {
    minHeight: 46,
    flex: 1,
    borderRadius: 23,
    borderWidth: 1,
    borderColor: 'rgba(122, 215, 255, 0.55)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  replayLabel: { color: colors.white, fontFamily: fonts.sansSemi, fontSize: 15 },
  startButton: {
    minHeight: 46,
    flex: 1.2,
    borderRadius: 23,
    backgroundColor: '#e7b44e',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  startLabel: { color: colors.ink, fontFamily: fonts.sansBold, fontSize: 15 },
  infoCard: { backgroundColor: colors.card, borderRadius: 16, padding: 14, gap: 8 },
  infoHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  infoTitle: { flex: 1, fontFamily: fonts.serif, fontSize: 18, color: colors.ink },
  infoClose: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  infoCopy: { fontFamily: fonts.sans, fontSize: 15, lineHeight: 20, color: colors.muted },
  infoAction: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36 },
  infoLink: { fontFamily: fonts.sansSemi, fontSize: 16, color: colors.terracotta },
  stepCard: { backgroundColor: '#fffdf9', borderRadius: 20, borderCurve: 'continuous', padding: 16, flexShrink: 1 },
  stepHeading: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepHeadingCopy: { flex: 1 },
  chefButton: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#dff4fa', alignItems: 'center', justifyContent: 'center' },
  stepCount: { fontFamily: fonts.sans, fontSize: 13, color: colors.muted },
  stepTitle: { fontFamily: fonts.serif, color: colors.terracotta, fontSize: 22, marginTop: 2 },
  // Long instructions scroll instead of pushing the card up over the worktop.
  stepScroll: { maxHeight: 92, flexGrow: 0, flexShrink: 1, marginTop: 5 },
  stepScrollSmall: { maxHeight: 48 },
  // Beside Luca there is room for all of it.
  stepScrollTall: { maxHeight: 220 },
  stepLine: { flexDirection: 'row' },
  stepLineNumber: { width: 24, fontVariant: ['tabular-nums'] },
  stepLineWords: { flex: 1 },
  stepCopy: { fontFamily: fonts.sans, color: colors.ink, fontSize: 16, lineHeight: 22 },
  stepActions: { marginTop: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, minHeight: 44 },
  stepNav: { fontFamily: fonts.sansSemi, fontSize: 17, color: colors.terracotta },
  stepNavDisabled: { color: colors.line },
  next: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#e7b44e', alignItems: 'center', justifyContent: 'center' },
  nextAsking: { width: 'auto', flexShrink: 1, flexDirection: 'row', gap: 6, paddingLeft: 16, paddingRight: 10 },
  nextLabel: { flexShrink: 1, fontFamily: fonts.sansSemi, fontSize: 15, color: colors.ink },
  nextDisabled: { opacity: 0.35 },
});
