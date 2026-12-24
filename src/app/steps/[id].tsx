import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView, type VideoPlayer } from 'expo-video';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { StepTimer } from '@/components/StepTimer';
import { Tap, TintedButton } from '@/components/ui';
import { useRecipe } from '@/data/recipes';
import { STEP_VIDEOS } from '@/hologram/config';
import { useProRecipeGate } from '@/state/useProRecipeGate';
import { colors, fonts, gutter, radius, type } from '@/theme/colors';
import { filmedStep } from '@/webar/stations';

/** Zooming hides the play controls, so the clip plays and repeats until you zoom out. */
function setZoomPlayback(player: VideoPlayer, zoomed: boolean) {
  player.loop = zoomed;
  if (zoomed) player.play();
}

/** Close-up how-to clip. It waits for a tap on play, so a wet-handed cook is never surprised by sound. */
function StepVideo({ source, label }: { source: number; label: string }) {
  const { height } = useWindowDimensions();
  const player = useVideoPlayer(source);
  const [zoomed, setZoomed] = useState(false);
  return (
    <>
      <View style={[styles.video, { height: Math.min(520, height * 0.48) }]}>
        {/* The zoom sits on a View because expo-video ignores transforms on web. */}
        <View style={[styles.videoFill, zoomed && styles.videoZoomed]}>
          <VideoView
            player={player}
            style={styles.videoFill}
            contentFit="cover"
            nativeControls={!zoomed}
            accessibilityLabel={label}
          />
        </View>
      </View>
      <Tap
        style={styles.zoom}
        onPress={() => {
          setZoomPlayback(player, !zoomed);
          setZoomed(!zoomed);
        }}>
        <Ionicons name={zoomed ? 'remove-circle-outline' : 'add-circle-outline'} size={20} color={colors.terracotta} />
        <Text style={styles.navLabel}>{zoomed ? 'Zoom out' : 'Zoom in on the board'}</Text>
      </Tap>
    </>
  );
}

export default function StepsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const recipe = useRecipe(id);
  const [index, setIndex] = useState(0);
  const blocked = useProRecipeGate(recipe?.id);

  if (blocked) {
    return <View style={styles.safe} />;
  }

  if (!recipe) {
    return (
      <View style={styles.safe}>
        <Text style={type.body}>Recipe not found.</Text>
      </View>
    );
  }

  const step = recipe.steps[index];
  const video = STEP_VIDEOS[recipe.id]?.[filmedStep(recipe, index)];
  const isFirst = index === 0;
  const isLast = index === recipe.steps.length - 1;

  return (
    <SafeAreaView style={styles.safe} edges={['bottom']}>
      <Stack.Screen options={{ title: recipe.name }} />
      <ScrollView key={index} style={styles.scroll} contentContainerStyle={styles.body}>
        {video ? <StepVideo source={video.source} label={video.label} /> : null}
        <Text style={styles.count}>
          STEP {index + 1} OF {recipe.steps.length}
        </Text>
        <Text style={type.largeTitle}>{step.title}</Text>
        <Text style={styles.copy}>{step.instruction}</Text>
        <StepTimer recipeId={recipe.id} stepIndex={index} step={step} />
      </ScrollView>
      <View style={styles.footer}>
        <Tap style={styles.nav} disabled={isFirst} onPress={() => setIndex((value) => value - 1)}>
          <Text style={[styles.navLabel, isFirst && styles.navDisabled]}>Previous</Text>
        </Tap>
        <TintedButton
          label="Show in 3D"
          icon="cube-outline"
          onPress={() =>
            router.push({ pathname: '/kitchen', params: { recipeId: recipe.id, step: String(index + 1) } })
          }
        />
        <Tap style={[styles.nav, styles.navEnd]} disabled={isLast} onPress={() => setIndex((value) => value + 1)}>
          <Text style={[styles.navLabel, isLast && styles.navDisabled]}>Next</Text>
        </Tap>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.cream, paddingHorizontal: gutter },
  scroll: { flex: 1 },
  // Centered on purpose: this is a one-step-at-a-time reader. It scrolls when a video makes it taller than the screen.
  body: { flexGrow: 1, justifyContent: 'center', gap: 10, paddingVertical: 12 },
  video: {
    aspectRatio: 1,
    maxWidth: '100%',
    alignSelf: 'center',
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: '#000000',
  },
  videoFill: { width: '100%', height: '100%' },
  // Enlarges around the meat, which sits a little above the middle of the picture.
  videoZoomed: { transform: [{ scale: 1.8 }], transformOrigin: '45% 32%' },
  zoom: { minHeight: 44, flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: 6 },
  count: { ...type.footnote, fontFamily: fonts.sansSemi, color: colors.terracotta, letterSpacing: 0.8 },
  copy: { ...type.body, fontSize: 20, lineHeight: 28 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  nav: { minWidth: 76, minHeight: 44, justifyContent: 'center' },
  navEnd: { alignItems: 'flex-end' },
  navLabel: { ...type.headline, color: colors.terracotta },
  navDisabled: { color: colors.line },
});
