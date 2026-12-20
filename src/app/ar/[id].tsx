import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ARChefExperience } from '@/ar/ARChefExperience';
import { StepTimer } from '@/components/StepTimer';
import { Tap } from '@/components/ui';
import { useRecipe } from '@/data/recipes';
import { useProRecipeGate } from '@/state/useProRecipeGate';
import { colors, fonts } from '@/theme/colors';

export default function ARChefScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const recipe = useRecipe(id, 'fresh-pasta');
  const [index, setIndex] = useState(Math.min(2, recipe.steps.length - 1));
  const [panel, setPanel] = useState<'place' | 'view' | 'tips'>('view');
  const [resetKey, setResetKey] = useState(0);
  const step = recipe.steps[index];
  const blocked = useProRecipeGate(recipe.id);

  if (blocked) {
    return <View style={styles.screen} />;
  }

  return (
    <View style={styles.screen}>
      <ARChefExperience
        recipeId={recipe.id}
        stepNumber={index + 1}
        pose={index % 2 === 0 ? 'stir' : 'pasta'}
        resetKey={resetKey}
      />
      <SafeAreaView style={styles.overlay} edges={['top', 'bottom']} pointerEvents="box-none">
        <View style={styles.header}>
          <Tap style={styles.round} onPress={() => router.back()} accessibilityLabel="Go back">
            <Ionicons name="chevron-back" size={20} color={colors.white} />
          </Tap>
          <Text style={styles.headerTitle}>AR Chef: {recipe.name}</Text>
          <Tap style={styles.round} onPress={() => setPanel('tips')} accessibilityLabel="More">
            <Ionicons name="ellipsis-vertical" size={18} color={colors.white} />
          </Tap>
        </View>

        <View style={styles.bottom}>
          <View style={styles.card}>
            <View style={styles.cardTop}>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>
                  {index + 1}/{recipe.steps.length}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.stepTitle}>{step.title}</Text>
                <Text style={styles.stepCopy}>
                  {panel === 'tips' ? recipe.notes[0] ?? step.instruction : step.instruction}
                </Text>
              </View>
              <Image source={recipe.image} style={styles.thumb} contentFit="cover" />
            </View>
            <StepTimer recipeId={recipe.id} stepIndex={index} step={step} onDark />
            <View style={styles.cardNav}>
              <Tap disabled={index === 0} onPress={() => setIndex((value) => Math.max(0, value - 1))}>
                <Text style={[styles.nav, index === 0 && styles.navDisabled]}>Previous</Text>
              </Tap>
              <Tap
                disabled={index === recipe.steps.length - 1}
                onPress={() => setIndex((value) => Math.min(recipe.steps.length - 1, value + 1))}>
                <Text style={[styles.nav, index === recipe.steps.length - 1 && styles.navDisabled]}>Next</Text>
              </Tap>
            </View>
          </View>

          <View style={styles.tools}>
            <Tap
              style={styles.tool}
              accessibilityLabel="Place the hologram again"
              onPress={() => {
                setPanel('place');
                setResetKey((value) => value + 1);
              }}>
              <Ionicons name="cube-outline" size={20} color={panel === 'place' ? colors.hologram : colors.white} />
              <Text style={styles.toolLabel}>Place</Text>
            </Tap>
            <Tap style={styles.tool} onPress={() => setPanel('view')}>
              <Ionicons name="scan-outline" size={20} color={panel === 'view' ? colors.hologram : colors.white} />
              <Text style={styles.toolLabel}>View</Text>
            </Tap>
            <Tap style={styles.tool} onPress={() => setPanel('tips')}>
              <Ionicons
                name="chatbubble-outline"
                size={20}
                color={panel === 'tips' ? colors.hologram : colors.white}
              />
              <Text style={styles.toolLabel}>Tips</Text>
            </Tap>
          </View>
          {panel === 'place' ? (
            <Text style={styles.placeHint}>Point the camera at a clear counter and tap a highlighted surface. Tap Place again to move the chef somewhere else.</Text>
          ) : null}
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000' },
  overlay: { ...StyleSheet.absoluteFill, justifyContent: 'space-between' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 10,
  },
  round: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { flex: 1, textAlign: 'center', color: colors.white, fontFamily: fonts.serif, fontSize: 18 },
  bottom: { padding: 14, gap: 10 },
  card: { backgroundColor: 'rgba(24, 18, 14, 0.88)', borderRadius: 18, padding: 14 },
  cardTop: { flexDirection: 'row', gap: 10 },
  badge: {
    backgroundColor: colors.hologramDeep,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
    alignSelf: 'flex-start',
  },
  badgeText: { color: colors.white, fontFamily: fonts.sansBold, fontSize: 12 },
  stepTitle: { color: colors.white, fontFamily: fonts.serif, fontSize: 20 },
  stepCopy: { color: '#f4ebe2', fontFamily: fonts.sans, marginTop: 4, lineHeight: 20 },
  thumb: { width: 64, height: 64, borderRadius: 12 },
  cardNav: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 },
  nav: { color: colors.white, fontFamily: fonts.sansSemi },
  navDisabled: { color: 'rgba(255,255,255,0.35)' },
  tools: { flexDirection: 'row', justifyContent: 'space-around' },
  tool: { alignItems: 'center', gap: 4 },
  toolLabel: { color: colors.white, fontFamily: fonts.sans, fontSize: 12 },
  placeHint: { color: colors.white, fontFamily: fonts.sans, textAlign: 'center', fontSize: 13 },
});
