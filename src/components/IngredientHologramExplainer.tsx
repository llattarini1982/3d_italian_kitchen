import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView, type VideoPlayer, type VideoSource } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { INGREDIENT_PHOTOS } from '@/data/ingredientPhotos';
import type { Ingredient } from '@/data/types';
import { EXPLAINER_CLIPS, HOLOGRAM_STILL, READY_VOICE, TALKING_SPEECH } from '@/hologram/config';
import { colors, fonts, gutter, radius } from '@/theme/colors';
import { playTake, stopVoice, unlockVoice } from '@/voice/player';
import { recipePageLine, voiceSource, type Take } from '@/voice/scenes';

// Warm dark-and-gold hologram palette, shared with the Italian Kitchen Pro paywall.
const GOLD = '#E2B65A';
const GOLD_SOFT = '#F3DCA3';
const DARK = colors.kitchen;
const DARK_CARD = '#2A1E15';
const DARK_CARD_ACTIVE = '#33251A';
const CREAM_TEXT = '#F6EBDD';
const MUTED_TEXT = '#BFA98F';

/** A clip for the stage: a bundled file (require('...mp4')) or a remote https URL. */
export type ExplainerClip = VideoSource;

type Props = {
  ingredients: Ingredient[];
  recipeName: string;
  /** Called by the "Start Step 1" button. */
  onStartStep1: () => void;
  /**
   * Optional looping clip of Chef Luca standing (chef-idle.mp4). When set, it replaces the still.
   * On phones use a clip that is already keyed (black background), because the green screen is not removed here.
   */
  idleClip?: ExplainerClip;
  /** Optional looping clip of Chef Luca talking (chef-talking.mp4), shown while he explains. */
  talkingClip?: ExplainerClip;
  /** When his lips start and stop moving in `talkingClip`, in seconds. */
  talkingSpeech?: [number, number];
  /** What Luca says in his welcome clip, shown in the speech bubble. Defaults to a generic greeting. */
  welcomeText?: string;
  /** Luca's Chef Studio recording of the welcome. It replaces the welcome clip's own sound and words. */
  welcomeTake?: Take;
  /** Still finding out whether there is a `welcomeTake`: nobody speaks yet. */
  welcomeLoading?: boolean;
  /** Luca's Chef Studio recording for an ingredient. It wins over the ingredient's own `audioUrl`. */
  recordingFor?: (ingredientName: string) => Take | undefined;
  /** "Ask Chef Luca" on the active card: open Ask the Chef about this ingredient. */
  onAskChef?: (ingredient: Ingredient) => void;
};

const READY_LINE = "Perfetto! You selected all our ingredients. Let's start!";
const CARD_GAP = 12;

/** What Chef Luca says about an ingredient: its chef tip, or a simple line when none is written yet. */
function explanationFor(ingredient: Ingredient) {
  const tip = typeof ingredient.chefTip === 'string' ? ingredient.chefTip.trim() : '';
  // No amount here: the bubble would keep an old one after the number of people changes.
  return tip || ingredient.name + '. Put it on your counter when you have it ready.';
}

function useReduceMotion() {
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(enabled);
      })
      .catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);
  return reduceMotion;
}

/** After the welcome: the talking clip keeps looping, silently. */
function loopSilently(player: VideoPlayer) {
  player.muted = true;
  player.loop = true;
  player.playbackRate = 1;
}

/**
 * His lips start with the recording and stop with it: the filmed speech is stretched to the recording's length.
 * ponytail: start, end and pace only. Matching every word needs a clip made for that recording.
 */
function mouthAlong(player: VideoPlayer, [from, to]: [number, number], seconds: number) {
  player.muted = true;
  player.loop = true;
  player.playbackRate = Math.min(1.4, Math.max(0.7, (to - from) / seconds));
  player.currentTime = from;
  player.play();
}

/** The welcome in the clip's own sound, once, from the start. */
function playWithSound(player: VideoPlayer) {
  player.loop = false;
  player.muted = false;
  player.playbackRate = 1;
  player.currentTime = 0;
  player.play();
}

/**
 * Stacked looping players so the idle and talking clips switch without reloading.
 * The talking clip is Luca's welcome take: while `welcoming` it plays once with sound,
 * then it loops muted under the spoken ingredient explanations.
 */
function ClipStage({
  idleClip,
  talkingClip,
  talking,
  welcoming,
  voice,
  speech: [speechFrom, speechTo],
  recordingSeconds,
  round,
  onWelcomeDone,
}: {
  idleClip?: ExplainerClip;
  talkingClip?: ExplainerClip;
  talking: boolean;
  welcoming: boolean;
  /** Whose sound the welcome has: this clip's, or a recording played elsewhere. `wait` holds it back. */
  voice: ReturnType<typeof voiceSource>;
  speech: [number, number];
  /** How long the recording is, once it can be heard. */
  recordingSeconds: number | null;
  /** Goes up to play the welcome again. */
  round: number;
  onWelcomeDone: () => void;
}) {
  const idlePlayer = useVideoPlayer(idleClip ?? null, (player) => {
    player.loop = true;
    player.muted = true;
  });
  const talkingPlayer = useVideoPlayer(talkingClip ?? null);
  const doneRef = useRef(onWelcomeDone);
  useEffect(() => {
    doneRef.current = onWelcomeDone;
  }, [onWelcomeDone]);

  // Web: play() inside the player setup runs before the <video> is on the page, so start after mount.
  useEffect(() => {
    idlePlayer.play();
  }, [idlePlayer]);

  const ownSound = welcoming && voice === 'clip';
  // Mouth closed until somebody can be heard.
  const held = welcoming && (voice === 'wait' || (voice === 'mine' && recordingSeconds === null));
  const along = welcoming && voice === 'mine' ? recordingSeconds : null;
  useEffect(() => {
    if (held) return;
    if (along !== null) return mouthAlong(talkingPlayer, [speechFrom, speechTo], along);
    if (!ownSound) {
      // The welcome is over or was cut short: he keeps moving, silently.
      loopSilently(talkingPlayer);
      talkingPlayer.play();
      return;
    }
    playWithSound(talkingPlayer);
    const end = talkingPlayer.addListener('playToEnd', () => {
      doneRef.current();
    });
    return () => end.remove();
  }, [ownSound, held, along, speechFrom, speechTo, round, talkingPlayer]);

  const showTalking = (talking || (welcoming && !held)) && !!talkingClip;
  return (
    <View style={styles.clipStage} pointerEvents="none">
      {idleClip ? (
        <VideoView
          player={idlePlayer}
          style={[styles.clip, showTalking && styles.clipHidden]}
          contentFit="contain"
          nativeControls={false}
          surfaceType="textureView"
        />
      ) : null}
      {talkingClip ? (
        <VideoView
          player={talkingPlayer}
          style={[styles.clip, !showTalking && styles.clipHidden]}
          contentFit="contain"
          nativeControls={false}
          surfaceType="textureView"
        />
      ) : null}
      <View style={styles.figureTint} />
    </View>
  );
}

/**
 * Hidden player for an ingredient's pre-generated voice clip (audioUrl, e.g. an ElevenLabs MP3).
 * Mounted only while that clip plays; calls onDone when it ends or cannot play.
 */
function ClipAudio({ uri, onDone, onError }: { uri: string | number; onDone: () => void; onError: () => void }) {
  const doneRef = useRef(onDone);
  const errorRef = useRef(onError);
  useEffect(() => {
    doneRef.current = onDone;
    errorRef.current = onError;
  }, [onDone, onError]);
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = false;
    instance.muted = false;
  });
  useEffect(() => {
    // Play after mount: on web the <video> element must exist first.
    player.play();
    const end = player.addListener('playToEnd', () => doneRef.current());
    const status = player.addListener('statusChange', ({ status: next }) => {
      if (next === 'error') errorRef.current();
    });
    return () => {
      end.remove();
      status.remove();
    };
  }, [player]);
  return <VideoView player={player} style={styles.hiddenAudio} nativeControls={false} />;
}

export function IngredientHologramExplainer({
  ingredients,
  recipeName,
  onStartStep1,
  idleClip = EXPLAINER_CLIPS.idle ?? undefined,
  talkingClip = EXPLAINER_CLIPS.talking ?? undefined,
  talkingSpeech = TALKING_SPEECH,
  welcomeText,
  welcomeTake,
  welcomeLoading = false,
  recordingFor,
  onAskChef,
}: Props) {
  const reduceMotion = useReduceMotion();
  // Size to the phone: ~68% of the width shows the next card peeking in, from iPhone SE to Pro Max.
  const { width: screenWidth } = useWindowDimensions();
  const cardWidth = Math.round(Math.min(280, Math.max(216, screenWidth * 0.68)));
  const snap = cardWidth + CARD_GAP;
  const photoCredits = ingredients.flatMap(({ name }) => INGREDIENT_PHOTOS[name]?.credit ?? []).join(', ');
  const compact = screenWidth < 380;
  const total = ingredients.length;

  const [selected, setSelected] = useState<number | null>(null);
  const [line, setLine] = useState<string | null>(null); // null: the welcome
  const [explaining, setExplaining] = useState(false);
  const [voiceOn, setVoiceOn] = useState(true);
  const [prepped, setPrepped] = useState<boolean[]>(() => ingredients.map(() => false));
  const [celebrated, setCelebrated] = useState(false);
  const [audioUri, setAudioUri] = useState<string | number | null>(null);
  // Luca opens the stage with his recorded welcome, once, with sound.
  const [welcoming, setWelcoming] = useState(true);
  const [welcomeRound, setWelcomeRound] = useState(0);
  const [takeFailed, setTakeFailed] = useState(false);
  const [heardFor, setHeardFor] = useState<number | null>(null);
  const welcomeVoice = voiceSource({ loading: welcomeLoading, takes: welcomeTake ? 1 : 0, failed: takeFailed, recorded: true });

  // Refs mirror state that timers and speech callbacks read later.
  const voiceOnRef = useRef(true);
  const speechId = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingDone = useRef<(() => void) | null>(null);
  const audioFallback = useRef<(() => void) | null>(null);
  const celebratedRef = useRef(false);
  const strip = useRef<ScrollViewInstance>(null);
  const [pulse] = useState(() => new Animated.Value(0));
  const [ctaGlow] = useState(() => new Animated.Value(0));

  const preppedCount = prepped.filter(Boolean).length;
  const allPrepped = total > 0 && preppedCount === total;

  function clearTimer() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }

  // No cleanup: whatever ends the welcome early has already stopped the voice, and may have started another line.
  useEffect(() => {
    if (!welcoming || welcomeVoice !== 'mine' || !welcomeTake) return;
    const { edits, duration } = welcomeTake;
    playTake(welcomeTake, {
      onStart: () => setHeardFor(edits ? edits.end - edits.start : duration),
      onEnd: () => setWelcoming(false),
      onError: () => setTakeFailed(true),
    });
  }, [welcoming, welcomeVoice, welcomeTake, welcomeRound]);

  /** Browsers block sound until a tap, so on a page opened from a link this is how his welcome is heard. */
  function replayWelcome() {
    halt();
    unlockVoice();
    voiceOnRef.current = true;
    setVoiceOn(true);
    setSelected(null);
    setLine(null);
    setTakeFailed(false);
    setHeardFor(null);
    setWelcoming(true);
    setWelcomeRound((round) => round + 1);
  }

  /** Stops any voice, clip or pending advance. */
  function halt() {
    setWelcoming(false);
    stopVoice();
    speechId.current += 1;
    clearTimer();
    pendingDone.current = null;
    setAudioUri(null);
    setExplaining(false);
  }

  /**
   * Shows a line in the speech bubble and, when voice is on, plays Luca's recorded clip (audioUrl).
   * Lines without a recording are shown silently: no synthetic phone voice stands in for Luca.
   * onDone runs when the line has finished (played, or read silently).
   */
  function say(text: string, onDone?: () => void, audioUrl?: string | number | Take) {
    halt();
    const id = speechId.current;
    setLine(text);
    setExplaining(true);
    const finish = () => {
      if (id !== speechId.current) return;
      speechId.current += 1;
      clearTimer();
      pendingDone.current = null;
      setAudioUri(null);
      setExplaining(false);
      onDone?.();
    };
    pendingDone.current = finish;
    const readingMs = Math.min(9000, Math.max(2800, text.length * 55));
    const readSilently = () => {
      if (id !== speechId.current) return;
      clearTimer();
      timer.current = setTimeout(finish, readingMs);
    };
    if (typeof audioUrl === 'object') {
      if (!voiceOnRef.current) return readSilently();
      playTake(audioUrl, { onEnd: finish, onError: readSilently });
      return;
    }
    if (audioUrl && voiceOnRef.current) {
      // A missing or broken clip falls back to silent reading.
      audioFallback.current = () => {
        setAudioUri(null);
        readSilently();
      };
      setAudioUri(audioUrl);
      // Safety net if the clip never reports that it ended.
      timer.current = setTimeout(finish, 30000);
      return;
    }
    readSilently();
  }

  function scrollToCard(index: number) {
    strip.current?.scrollTo({ x: index * snap, animated: !reduceMotion });
  }

  function explain(index: number, onDone?: () => void) {
    const ingredient = ingredients[index];
    if (!ingredient) return;
    setSelected(index);
    scrollToCard(index);
    say(explanationFor(ingredient), onDone, recordingFor?.(ingredient.name) ?? ingredient.audioUrl);
  }

  function onCardPress(index: number) {
    explain(index);
  }

  function togglePrepped(index: number) {
    setPrepped((current) => current.map((value, i) => (i === index ? !value : value)));
  }

  // Celebrate once, when the last ingredient is checked off.
  useEffect(() => {
    if (allPrepped && !celebratedRef.current) {
      celebratedRef.current = true;
      setCelebrated(true);
        say(READY_LINE, undefined, READY_VOICE);
    } else if (!allPrepped && celebratedRef.current) {
      celebratedRef.current = false;
      setCelebrated(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs only when the prep state flips
  }, [allPrepped]);

  // The projector glow breathes slowly while Chef Luca explains (well under three pulses a second).
  useEffect(() => {
    if (!explaining || reduceMotion) {
      pulse.stopAnimation();
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 1100, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [explaining, reduceMotion, pulse]);

  useEffect(() => {
    if (!celebrated || reduceMotion) {
      ctaGlow.stopAnimation();
      ctaGlow.setValue(celebrated ? 1 : 0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(ctaGlow, { toValue: 1, duration: 1200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(ctaGlow, { toValue: 0.35, duration: 1200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [celebrated, reduceMotion, ctaGlow]);

  // Leaving the screen stops the chef's voice.
  useEffect(
    () => () => {
      speechId.current += 1;
      stopVoice();
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  function toggleVoice() {
    const next = !voiceOn;
    voiceOnRef.current = next;
    setVoiceOn(next);
    if (!next) {
      setWelcoming(false);
      stopVoice();
      setAudioUri(null);
      // Let a walk-through carry on silently instead of waiting for a voice that stopped.
      const pending = pendingDone.current;
      if (pending) {
        clearTimer();
        timer.current = setTimeout(pending, 1500);
      }
    }
  }

  function onAudioDone() {
    pendingDone.current?.();
  }

  function onAudioError() {
    (audioFallback.current ?? pendingDone.current)?.();
  }

  function askChef(ingredient: Ingredient) {
    halt();
    onAskChef?.(ingredient);
  }

  const hasClips = !!idleClip || !!talkingClip;
  const progressWidth = (((total ? preppedCount / total : 0) * 100).toFixed(1) + '%') as `${number}%`;

  return (
    <View style={styles.wrap}>
      {/* Top stage: Chef Luca hologram presenter */}
      <View style={styles.stage}>
        {!reduceMotion ? (
          <View pointerEvents="none" style={styles.scanlines}>
            {Array.from({ length: 26 }).map((_, index) => (
              <View key={index} style={styles.scanline} />
            ))}
          </View>
        ) : null}

        <View style={styles.presenterRow}>
          <View style={[styles.figure, compact && styles.figureCompact]}>
            {hasClips ? (
              <ClipStage
                idleClip={idleClip ?? talkingClip}
                talkingClip={talkingClip}
                talking={explaining}
                welcoming={welcoming}
                voice={welcomeVoice}
                speech={talkingSpeech}
                recordingSeconds={heardFor}
                round={welcomeRound}
                onWelcomeDone={() => setWelcoming(false)}
              />
            ) : (
              <>
                <Image
                  source={HOLOGRAM_STILL}
                  style={styles.still}
                  contentFit="cover"
                  accessibilityLabel="Chef Luca hologram"
                />
                <View pointerEvents="none" style={styles.figureTint} />
              </>
            )}
          </View>

          <View style={styles.bubble} accessibilityLiveRegion="polite">
            <Text style={styles.bubbleName}>
              {selected !== null && ingredients[selected] ? ingredients[selected].name.toUpperCase() : 'CHEF LUCA'}
            </Text>
            <Text style={styles.bubbleText}>{line ?? (welcomeTake?.script || welcomeText || recipePageLine(recipeName))}</Text>
          </View>
        </View>

        {/* Glowing projector disc under Chef Luca */}
        <View pointerEvents="none" style={styles.discArea}>
          <Animated.View
            style={[
              styles.discGlow,
              {
                opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.8] }),
                transform: [{ scaleX: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] }) }],
              },
            ]}
          />
          <View style={[styles.disc, explaining && styles.discActive]} />
          <View style={styles.discCore} />
        </View>

        <View style={styles.controls}>
          <Pressable
            onPress={toggleVoice}
            style={({ pressed }) => [styles.control, pressed && styles.pressed]}
            accessibilityRole="switch"
            accessibilityState={{ checked: voiceOn }}
            accessibilityLabel={voiceOn ? 'Turn Chef Luca voice off' : 'Turn Chef Luca voice on'}
          >
            <Ionicons name={voiceOn ? 'volume-high' : 'volume-mute'} size={17} color={GOLD_SOFT} />
            <Text style={styles.controlText}>{voiceOn ? 'Voice' : 'Muted'}</Text>
          </Pressable>
          <Pressable
            onPress={replayWelcome}
            style={({ pressed }) => [styles.control, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Hear the introduction again"
          >
            <Ionicons name="refresh" size={17} color={GOLD_SOFT} />
            <Text style={styles.controlText}>Introduction</Text>
          </Pressable>
        </View>
      </View>

      {/* Bottom stage: ingredient cards and mise en place */}
      <View style={styles.prepHeader}>
        <Text style={styles.prepTitle}>Mise en place</Text>
        <Text style={styles.prepCount} accessibilityLiveRegion="polite">
          {preppedCount} / {total} prepped
        </Text>
      </View>
      <Text style={styles.prepHint}>Tap an ingredient to hear Chef Luca. Tick it when it is on your counter.</Text>

      <ScrollView
        ref={strip}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.strip}
        style={styles.stripWrap}
        snapToInterval={snap}
        snapToAlignment="start"
        decelerationRate="fast"
        disableIntervalMomentum
      >
        {ingredients.map((ingredient, index) => {
          const active = selected === index;
          const checked = prepped[index];
          const photo = INGREDIENT_PHOTOS[ingredient.name];
          return (
            <Pressable
              key={ingredient.name + index}
              onPress={() => onCardPress(index)}
              style={({ pressed }) => [
                styles.card,
                { width: cardWidth },
                active && styles.cardActive,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel={'Hear Chef Luca explain ' + ingredient.name + ', ' + ingredient.amount}
              accessibilityState={{ selected: active }}
            >
              {/* Decorative: the card's own label already names the ingredient. */}
              {photo ? <Image source={photo.source} style={styles.cardPhoto} contentFit="cover" accessible={false} /> : null}
              <View style={styles.cardTop}>
                <Text style={styles.cardIndex}>{index + 1}</Text>
                <Ionicons
                  name={active && explaining ? 'volume-high' : 'volume-medium-outline'}
                  size={18}
                  color={active ? GOLD : GOLD_SOFT}
                />
              </View>
              <Text style={[styles.cardName, active && styles.cardNameActive]} numberOfLines={2}>
                {ingredient.name}
              </Text>
              <Text style={styles.cardAmount}>{ingredient.amount}</Text>
              <Text style={styles.cardTip} numberOfLines={3}>
                {explanationFor(ingredient)}
              </Text>
              <Pressable
                onPress={() => togglePrepped(index)}
                hitSlop={8}
                style={styles.checkRow}
                accessibilityRole="checkbox"
                accessibilityState={{ checked }}
                accessibilityLabel={ingredient.name + ' on counter'}
              >
                <Ionicons name={checked ? 'checkbox' : 'square-outline'} size={22} color={checked ? GOLD : MUTED_TEXT} />
                <Text style={[styles.checkLabel, checked && styles.checkLabelDone]}>
                  {checked ? 'On counter' : 'Mark on counter'}
                </Text>
              </Pressable>
              {active && onAskChef ? (
                <Pressable
                  onPress={() => askChef(ingredient)}
                  style={({ pressed }) => [styles.askButton, pressed && styles.pressed]}
                  // It opens another screen; "button" would also nest a <button> inside the card's on web.
                  accessibilityRole="link"
                  accessibilityLabel={'Ask Chef Luca about ' + ingredient.name}
                >
                  <Ionicons name="chatbubble-ellipses-outline" size={16} color={DARK} />
                  <Text style={styles.askText}>Ask Chef Luca</Text>
                </Pressable>
              ) : null}
            </Pressable>
          );
        })}
      </ScrollView>
      {photoCredits ? (
        <Text style={styles.photoCredits}>Photos: {photoCredits}. CC BY 2.0 (creativecommons.org/licenses/by/2.0), cropped.</Text>
      ) : null}

      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: progressWidth }]} />
      </View>

      {celebrated ? <Text style={styles.readyText}>{READY_LINE}</Text> : null}

      <View style={styles.ctaWrap}>
        {celebrated ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.ctaHalo,
              {
                opacity: ctaGlow,
                transform: [{ scale: ctaGlow.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] }) }],
              },
            ]}
          />
        ) : null}
        <Pressable
          onPress={onStartStep1}
          style={({ pressed }) => [styles.cta, celebrated && styles.ctaReady, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Start Step 1"
        >
          <Ionicons name="restaurant-outline" size={18} color={celebrated ? DARK : GOLD_SOFT} />
          <Text style={[styles.ctaText, celebrated && styles.ctaTextReady]}>Start Step 1</Text>
        </Pressable>
      </View>

      {audioUri ? <ClipAudio uri={audioUri} onDone={onAudioDone} onError={onAudioError} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 8, marginBottom: 8 },
  stage: {
    backgroundColor: DARK,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: 'rgba(226,182,90,0.35)',
    padding: 14,
    overflow: 'hidden',
  },
  scanlines: { ...StyleSheet.absoluteFill, justifyContent: 'space-evenly', opacity: 0.07 },
  scanline: { height: 1, backgroundColor: colors.hologram },
  presenterRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-end' },
  figure: {
    width: 118,
    height: 168,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: '#0E1A22',
  },
  figureCompact: { width: 100, height: 148 },
  still: { width: '100%', height: '100%', opacity: 0.9 },
  clipStage: { ...StyleSheet.absoluteFill, backgroundColor: '#000000' },
  // Explicit size: on web a <video> with only inset 0 keeps its 540 px width and shows its empty edge.
  clip: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  clipHidden: { opacity: 0 },
  figureTint: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(70, 180, 230, 0.14)' },
  bubble: {
    flex: 1,
    minHeight: 120,
    backgroundColor: DARK_CARD,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: 'rgba(226,182,90,0.3)',
    padding: 12,
    gap: 6,
    marginBottom: 6,
  },
  bubbleName: { fontFamily: fonts.sansBold, fontSize: 11, letterSpacing: 1, color: GOLD },
  bubbleText: { fontFamily: fonts.sans, fontSize: 15, lineHeight: 21, color: CREAM_TEXT },
  discArea: { height: 34, marginTop: -6, justifyContent: 'center' },
  discGlow: {
    position: 'absolute',
    left: 4,
    width: 150,
    height: 30,
    borderRadius: 75,
    backgroundColor: 'rgba(226,182,90,0.28)',
    shadowColor: colors.hologram,
    shadowOpacity: 0.8,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
  },
  disc: {
    position: 'absolute',
    left: 14,
    width: 130,
    height: 20,
    borderRadius: 65,
    borderWidth: 2,
    borderColor: GOLD,
  },
  discActive: { borderColor: GOLD_SOFT },
  discCore: {
    position: 'absolute',
    left: 40,
    width: 78,
    height: 8,
    borderRadius: 39,
    backgroundColor: 'rgba(122,215,255,0.55)',
  },
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  control: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(226,182,90,0.45)',
  },
  controlText: { fontFamily: fonts.sansSemi, fontSize: 14, color: GOLD_SOFT },
  pressed: { opacity: 0.75 },
  prepHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 18 },
  prepTitle: { fontFamily: fonts.serif, fontSize: 20, color: colors.ink },
  prepCount: { fontFamily: fonts.sansSemi, fontSize: 14, color: colors.terracotta },
  prepHint: { fontFamily: fonts.sans, fontSize: 13, lineHeight: 18, color: colors.muted, marginTop: 2 },
  stripWrap: { marginHorizontal: -gutter, marginTop: 10 },
  strip: { paddingHorizontal: gutter, gap: CARD_GAP },
  card: {
    backgroundColor: DARK_CARD,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    borderWidth: 1.5,
    borderColor: 'rgba(226,182,90,0.22)',
    padding: 14,
    gap: 4,
  },
  cardActive: {
    borderColor: GOLD,
    backgroundColor: DARK_CARD_ACTIVE,
    shadowColor: GOLD,
    shadowOpacity: 0.6,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
  },
  // Reaches the card's edges, past its 14 padding.
  cardPhoto: {
    height: 130,
    marginTop: -14,
    marginHorizontal: -14,
    marginBottom: 8,
    borderTopLeftRadius: radius.md - 1.5,
    borderTopRightRadius: radius.md - 1.5,
    backgroundColor: DARK_CARD_ACTIVE,
  },
  photoCredits: { fontFamily: fonts.sans, fontSize: 11, lineHeight: 15, color: colors.muted, marginTop: 6 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardIndex: { fontFamily: fonts.sansBold, fontSize: 12, color: MUTED_TEXT },
  cardName: { fontFamily: fonts.serif, fontSize: 17, lineHeight: 22, color: CREAM_TEXT, marginTop: 4 },
  cardNameActive: { color: GOLD_SOFT },
  cardAmount: { fontFamily: fonts.sansSemi, fontSize: 14, color: GOLD },
  cardTip: { fontFamily: fonts.sans, fontSize: 13, lineHeight: 18, color: '#D8C4AE', marginTop: 4, minHeight: 54 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40, marginTop: 6 },
  checkLabel: { fontFamily: fonts.sansSemi, fontSize: 14, color: MUTED_TEXT },
  checkLabelDone: { color: GOLD_SOFT },
  askButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 40,
    marginTop: 6,
    borderRadius: 20,
    backgroundColor: GOLD,
  },
  askText: { fontFamily: fonts.sansSemi, fontSize: 14, color: DARK },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.creamDark,
    marginTop: 14,
    overflow: 'hidden',
  },
  progressFill: { height: 6, borderRadius: 3, backgroundColor: GOLD },
  readyText: {
    fontFamily: fonts.serifRegular,
    fontSize: 15,
    lineHeight: 21,
    color: colors.ink,
    textAlign: 'center',
    marginTop: 12,
  },
  ctaWrap: { marginTop: 12 },
  ctaHalo: {
    position: 'absolute',
    top: -5,
    bottom: -5,
    left: -5,
    right: -5,
    borderRadius: radius.md + 5,
    backgroundColor: 'rgba(226,182,90,0.45)',
    shadowColor: GOLD,
    shadowOpacity: 0.9,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 0 },
  },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 50,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    borderWidth: 1.5,
    borderColor: GOLD,
    backgroundColor: DARK,
  },
  ctaReady: { backgroundColor: GOLD },
  ctaText: { fontFamily: fonts.sansBold, fontSize: 17, color: GOLD_SOFT },
  ctaTextReady: { color: DARK },
  hiddenAudio: { position: 'absolute', width: 1, height: 1, opacity: 0 },
});
