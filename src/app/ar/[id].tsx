import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ARChefExperience } from '@/ar/ARChefExperience';
import { StepTimer } from '@/components/StepTimer';
import { Tap } from '@/components/ui';
import { INGREDIENT_PHOTOS } from '@/data/ingredientPhotos';
import { useRecipe } from '@/data/recipes';
import { scaleAmount } from '@/data/scaleAmount';
import { useProRecipeGate } from '@/state/useProRecipeGate';
import { colors, fonts } from '@/theme/colors';

export default function ARChefScreen() {
  const { id, people } = useLocalSearchParams<{ id: string; people?: string }>();
  const recipe = useRecipe(id, 'fresh-pasta');
  // -1 is setting out the ingredients, before the first step.
  const [index, setIndex] = useState(-1);
  const [placed, setPlaced] = useState<ReadonlySet<number>>(new Set());
  const [panel, setPanel] = useState<'place' | 'view' | 'tips'>('view');
  const [resetKey, setResetKey] = useState(0);
  const step = index >= 0 ? recipe.steps[index] : undefined;
  const ingredients = recipe.ingredients.map((item, i) => ({
    name: item.name,
    amount: scaleAmount(item.amount, recipe.servings, Number(people) || recipe.servings),
    photo: INGREDIENT_PHOTOS[item.name]?.source,
    placed: placed.has(i),
  }));
  const nextIndex = ingredients.findIndex((item) => !item.placed);
  const next = nextIndex >= 0 ? ingredients[nextIndex] : undefined;
  const credits = recipe.ingredients.flatMap((item) => INGREDIENT_PHOTOS[item.name]?.credit ?? []);
  const tip = step ? recipe.notes[0] : recipe.ingredients[nextIndex]?.chefTip;
  const copy = step
    ? step.instruction
    : next
      ? `Next: ${next.name}, ${next.amount}. Put it on the counter, then tap “It’s there”.`
      : 'Everything is on the counter. Tap Next to start cooking!';
  const toggleIngredient = (i: number) =>
    setPlaced((current) => {
      const changed = new Set(current);
      if (!changed.delete(i)) changed.add(i);
      return changed;
    });
  const blocked = useProRecipeGate(recipe.id);

  if (blocked) {
    return <View style={styles.screen} />;
  }

  return (
    <View style={styles.screen}>
      <ARChefExperience
        recipeId={recipe.id}
        stepNumber={index + 1}
        pose={!step ? 'talk' : index % 2 === 0 ? 'stir' : 'pasta'}
        ingredients={ingredients}
        onToggleIngredient={toggleIngredient}
        resetKey={resetKey}
      />
      <SafeAreaView style={styles.overlay} edges={['top', 'bottom']} pointerEvents="box-none">
        <View style={styles.header}>
          <Tap style={styles.round} onPress={() => router.back()} accessibilityLabel="Go back">
            <Ionicons name="chevron-back" size={20} color={colors.white} />
          </Tap>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {recipe.name}
          </Text>
          <Tap style={styles.round} onPress={() => setPanel('tips')} accessibilityLabel="More">
            <Ionicons name="ellipsis-vertical" size={18} color={colors.white} />
          </Tap>
        </View>

        <View style={styles.bottom}>
          <View style={styles.card}>
            <View style={styles.cardTop}>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>
                  {step ? `${index + 1}/${recipe.steps.length}` : `${placed.size}/${ingredients.length}`}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.stepTitle}>{step ? step.title : 'Set out the ingredients'}</Text>
                <Text style={styles.stepCopy}>
                  {(panel === 'tips' && tip) || copy}
                </Text>
                {!step && credits.length ? <Text style={styles.credit}>Photos: {credits.join(', ')}</Text> : null}
              </View>
              <Image source={(!step && next?.photo) || recipe.image} style={styles.thumb} contentFit="cover" />
            </View>
            {step ? <StepTimer recipeId={recipe.id} stepIndex={index} step={step} onDark /> : null}
            {!step && next ? (
              <Tap style={styles.there} onPress={() => toggleIngredient(nextIndex)} accessibilityLabel={`${next.name} is on the counter`}>
                <Ionicons name="checkmark" size={18} color={colors.white} />
                <Text style={styles.thereLabel}>It’s there</Text>
              </Tap>
            ) : null}
            <View style={styles.cardNav}>
              <Tap disabled={!step} onPress={() => setIndex((value) => Math.max(-1, value - 1))}>
                <Text style={[styles.nav, !step && styles.navDisabled]}>Previous</Text>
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
  credit: { color: 'rgba(255,255,255,0.6)', fontFamily: fonts.sans, fontSize: 11, marginTop: 4 },
  there: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    marginTop: 12,
    borderRadius: 12,
    backgroundColor: colors.terracotta,
  },
  thereLabel: { color: colors.white, fontFamily: fonts.sansBold, fontSize: 16 },
  thumb: { width: 64, height: 64, borderRadius: 12 },
  cardNav: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 },
  nav: { color: colors.white, fontFamily: fonts.sansSemi },
  navDisabled: { color: 'rgba(255,255,255,0.35)' },
  tools: { flexDirection: 'row', justifyContent: 'space-around' },
  tool: { alignItems: 'center', gap: 4 },
  toolLabel: { color: colors.white, fontFamily: fonts.sans, fontSize: 12 },
  placeHint: { color: colors.white, fontFamily: fonts.sans, textAlign: 'center', fontSize: 13 },
});
