import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ComponentProps } from 'react';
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
import { filmedStep } from '@/webar/stations';

/** -1 is setting out the ingredients, before the first step. */
const INGREDIENTS = -1;

export default function ARChefScreen() {
  const { id, people } = useLocalSearchParams<{ id: string; people?: string }>();
  const recipe = useRecipe(id, 'fresh-pasta');
  const [index, setIndex] = useState(INGREDIENTS);
  /** The step to come back to from the ingredients. */
  const [lastStep, setLastStep] = useState(0);
  const [placed, setPlaced] = useState<ReadonlySet<number>>(new Set());
  const [open, setOpen] = useState(true);
  const [settings, setSettings] = useState(false);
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
  const title = settings ? 'Settings' : step ? step.title : next ? `${next.name}, ${next.amount}` : 'Everything is ready';
  const copy = step ? step.instruction : next ? 'Put it on the counter.' : 'Tap Start to cook with Luca.';
  const toggleIngredient = (i: number) =>
    setPlaced((current) => {
      const changed = new Set(current);
      if (!changed.delete(i)) changed.add(i);
      return changed;
    });
  const goTo = (value: number) => {
    const target = Math.min(recipe.steps.length - 1, Math.max(INGREDIENTS, value));
    setIndex(target);
    if (target >= 0) setLastStep(target);
    setSettings(false);
    setOpen(true);
  };
  const placeAgain = () => {
    setSettings(false);
    setOpen(false);
    setResetKey((value) => value + 1);
  };
  const blocked = useProRecipeGate(recipe.id);

  if (blocked) {
    return <View style={styles.screen} />;
  }

  return (
    <View style={styles.screen}>
      <ARChefExperience
        recipeId={recipe.id}
        stepNumber={index < 0 ? 0 : filmedStep(recipe, index)}
        pose={!step ? 'talk' : index % 2 === 0 ? 'stir' : 'pasta'}
        ingredients={ingredients}
        onToggleIngredient={toggleIngredient}
        resetKey={resetKey}
      />
      <SafeAreaView style={styles.overlay} edges={['top', 'bottom']} pointerEvents="box-none">
        <View style={styles.header} pointerEvents="box-none">
          <Tap style={styles.round} onPress={() => router.back()} accessibilityLabel="Go back">
            <Ionicons name="chevron-back" size={22} color={colors.white} />
          </Tap>
          <Text style={styles.headerTitle} numberOfLines={1} accessibilityRole="header">
            {recipe.name}
          </Text>
          <Tap
            style={styles.round}
            onPress={() => {
              setSettings(!settings);
              setOpen(true);
            }}
            accessibilityLabel="Settings">
            <Ionicons name="options-outline" size={22} color={colors.white} />
          </Tap>
        </View>

        <View style={styles.bottom} pointerEvents="box-none">
          <View style={styles.card}>
            <Tap style={styles.cardTop} onPress={() => setOpen(!open)} accessibilityLabel={`${title}. ${open ? 'Hide' : 'Show'} the details`}>
              {settings ? null : (
                <Text style={styles.badge}>{step ? `${index + 1}/${recipe.steps.length}` : `${placed.size}/${ingredients.length}`}</Text>
              )}
              <Text style={styles.stepTitle} numberOfLines={open ? 2 : 1}>
                {title}
              </Text>
              {!step && !settings && next?.photo ? <Image source={next.photo} style={styles.thumb} contentFit="cover" /> : null}
              <Ionicons name={open ? 'chevron-down' : 'chevron-up'} size={20} color={colors.white} />
            </Tap>

            {open && settings ? (
              <View style={styles.settings}>
                {tip ? <Text style={styles.stepCopy}>Luca’s tip: {tip}</Text> : null}
                <Tap style={styles.main} onPress={placeAgain} accessibilityLabel="Place Luca somewhere else">
                  <Text style={styles.mainLabel}>Place Luca somewhere else</Text>
                </Tap>
                {credits.length ? <Text style={styles.credit}>Photos: {credits.join(', ')}</Text> : null}
              </View>
            ) : null}

            {open && !settings ? (
              <>
                <Text style={styles.stepCopy}>{copy}</Text>
                {step ? <StepTimer recipeId={recipe.id} stepIndex={index} step={step} onDark /> : null}
                <View style={styles.cardNav}>
                  {step ? (
                    <Tap style={styles.side} onPress={() => goTo(index - 1)} accessibilityLabel="Previous">
                      <Ionicons name="chevron-back" size={22} color={colors.white} />
                    </Tap>
                  ) : null}
                  {!step && next ? (
                    <>
                      <Tap style={styles.main} onPress={() => toggleIngredient(nextIndex)} accessibilityLabel={`${next.name} is on the counter`}>
                        <Ionicons name="checkmark" size={18} color={colors.white} />
                        <Text style={styles.mainLabel}>It’s there</Text>
                      </Tap>
                      <Tap style={styles.skip} onPress={() => goTo(0)} accessibilityLabel="Skip to cooking">
                        <Text style={styles.skipLabel}>Skip</Text>
                      </Tap>
                    </>
                  ) : index < recipe.steps.length - 1 ? (
                    <Tap style={styles.main} onPress={() => goTo(index + 1)} accessibilityLabel={step ? 'Next step' : 'Start cooking'}>
                      <Text style={styles.mainLabel}>{step ? 'Next' : 'Start'}</Text>
                    </Tap>
                  ) : null}
                </View>
              </>
            ) : null}
          </View>

          <View style={styles.tools}>
            <Tool label="Place" icon="scan-outline" on={false} onPress={placeAgain} />
            <Tool label="Ingredients" icon="basket-outline" on={!step && !settings} onPress={() => goTo(INGREDIENTS)} />
            <Tool label="Cook" icon="flame-outline" on={!!step && !settings} onPress={() => goTo(lastStep)} />
            <Tool
              label="Ask Luca"
              icon="chatbubble-ellipses-outline"
              on={false}
              onPress={() => router.push({ pathname: '/ask-chef', params: { recipeId: recipe.id, step: String(Math.max(1, index + 1)) } })}
            />
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}

function Tool({ label, icon, on, onPress }: { label: string; icon: ComponentProps<typeof Ionicons>['name']; on: boolean; onPress: () => void }) {
  return (
    <Tap style={styles.tool} onPress={onPress} accessibilityLabel={label}>
      <Ionicons name={icon} size={22} color={on ? colors.hologram : colors.white} />
      <Text style={[styles.toolLabel, on && { color: colors.hologram }]}>{label}</Text>
    </Tap>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000' },
  overlay: { ...StyleSheet.absoluteFill, justifyContent: 'space-between' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingTop: 4, gap: 10 },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(20, 14, 10, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    color: colors.white,
    fontFamily: fonts.serif,
    fontSize: 17,
    textShadowColor: 'rgba(0,0,0,0.7)',
    textShadowRadius: 6,
  },
  bottom: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 10, gap: 6 },
  card: { backgroundColor: 'rgba(24, 18, 14, 0.86)', borderRadius: 16, paddingHorizontal: 14, paddingBottom: 4 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  badge: {
    overflow: 'hidden',
    backgroundColor: colors.hologramDeep,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    color: colors.white,
    fontFamily: fonts.sansBold,
    fontSize: 13,
  },
  stepTitle: { flex: 1, color: colors.white, fontFamily: fonts.serif, fontSize: 17 },
  stepCopy: { color: '#f4ebe2', fontFamily: fonts.sans, fontSize: 16, lineHeight: 22 },
  credit: { color: 'rgba(255,255,255,0.65)', fontFamily: fonts.sans, fontSize: 12 },
  settings: { gap: 10, paddingBottom: 10 },
  thumb: { width: 40, height: 40, borderRadius: 10 },
  cardNav: { flexDirection: 'row', gap: 8, marginTop: 10, marginBottom: 10 },
  side: { width: 48, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.14)' },
  main: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: colors.terracotta,
  },
  mainLabel: { color: colors.white, fontFamily: fonts.sansBold, fontSize: 16 },
  skip: { minHeight: 48, paddingHorizontal: 16, justifyContent: 'center' },
  skipLabel: { color: colors.white, fontFamily: fonts.sansSemi, fontSize: 16 },
  tools: { flexDirection: 'row', backgroundColor: 'rgba(24, 18, 14, 0.86)', borderRadius: 16 },
  tool: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, minHeight: 54 },
  toolLabel: { color: colors.white, fontFamily: fonts.sansSemi, fontSize: 13 },
});
