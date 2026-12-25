import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { IngredientHologramExplainer } from '@/components/IngredientHologramExplainer';
import { IconButton, PrimaryButton, Segmented, TintedButton } from '@/components/ui';
import { useRecipe } from '@/data/recipes';
import { ingredientAmount } from '@/data/scaleAmount';
import { EXPLAINER_WELCOMES } from '@/hologram/config';
import { useFavorites } from '@/state/FavoritesProvider';
import { useProRecipeGate } from '@/state/useProRecipeGate';
import { colors, fonts, gutter, radius, type } from '@/theme/colors';
import { ingredientScene, RECIPE_PAGE } from '@/voice/scenes';
import { useRecordings } from '@/voice/useNarration';
import { findStation } from '@/webar/stations';

const tabs = ['Ingredients', 'Steps', 'Notes'] as const;
type Tab = (typeof tabs)[number];
const MAX_PEOPLE = 12;

export default function RecipeScreen() {
  // Chef Studio opens this page with preview=1 to hear a recording before it is published.
  const { id, preview } = useLocalSearchParams<{ id: string; preview?: string }>();
  const recipe = useRecipe(id);
  const { isFavorite, toggleFavorite } = useFavorites();
  const [tab, setTab] = useState<Tab>('Ingredients');
  // null until changed: the recipe is shown for the number of people it was written for.
  const [chosenPeople, setPeople] = useState<number | null>(null);
  const blocked = useProRecipeGate(recipe?.id);
  // A phone on its side: a lower photo and one row of buttons, so the recipe itself is in view.
  const { width, height } = useWindowDimensions();
  const isShort = width > height && height < 520;
  const recordings = useRecordings(recipe?.id, preview === '1');

  if (blocked) {
    return <View style={styles.safe} />;
  }

  if (!recipe) {
    return (
      <SafeAreaView style={styles.safe}>
        <Text style={styles.missing}>Recipe not found.</Text>
      </SafeAreaView>
    );
  }

  const saved = isFavorite(recipe.id);
  const people = chosenPeople ?? recipe.servings;
  const peopleLabel = `${people} ${people === 1 ? 'person' : 'people'}`;

  return (
    <View style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <View>
          <Image source={recipe.image} style={[styles.hero, isShort && styles.heroShort]} contentFit="cover" />
          <SafeAreaView style={styles.heroBar} edges={['top']}>
            <IconButton name="chevron-back" label="Go back" onPress={() => router.back()} />
            <IconButton
              name={saved ? 'heart' : 'heart-outline'}
              label={saved ? 'Remove from favorites' : 'Save recipe'}
              color={colors.terracotta}
              onPress={() => toggleFavorite(recipe.id)}
            />
          </SafeAreaView>
        </View>

        <View style={styles.sheet}>
          <Text style={styles.name} accessibilityRole="header">
            {recipe.name}
          </Text>
          <Text style={styles.description}>{recipe.description}</Text>
          <Text style={styles.meta}>
            {recipe.timeMinutes} min · {recipe.difficulty} · {peopleLabel} · {recipe.regionName}
          </Text>

          <View style={styles.tabs}>
            <Segmented options={tabs} value={tab} onChange={setTab} />
          </View>

          {tab === 'Ingredients' ? (
            <View style={styles.people}>
              <Text style={type.headline}>How many people?</Text>
              <View style={styles.stepper}>
                <IconButton
                  name="remove"
                  label="Fewer people"
                  color={people > 1 ? colors.terracotta : colors.line}
                  onPress={() => setPeople(Math.max(1, people - 1))}
                />
                <Text style={styles.peopleCount} accessibilityLabel={peopleLabel} accessibilityLiveRegion="polite">
                  {people}
                </Text>
                <IconButton
                  name="add"
                  label="More people"
                  color={people < MAX_PEOPLE ? colors.terracotta : colors.line}
                  onPress={() => setPeople(Math.max(people, Math.min(MAX_PEOPLE, people + 1)))}
                />
              </View>
            </View>
          ) : null}

          {tab === 'Ingredients' ? (
            <IngredientHologramExplainer
              key={recipe.id}
              ingredients={recipe.ingredients.map((item) => ({
                ...item,
                amount: ingredientAmount(recipe, item, people),
              }))}
              recipeName={recipe.name}
              talkingClip={EXPLAINER_WELCOMES[recipe.id]?.clip}
              talkingSpeech={EXPLAINER_WELCOMES[recipe.id]?.speech}
              welcomeText={EXPLAINER_WELCOMES[recipe.id]?.line}
              welcomeTake={recordings.find(RECIPE_PAGE)}
              welcomeLoading={recordings.loading}
              recordingFor={(name) => recordings.find(ingredientScene(name))}
              onStartStep1={() => router.push(`/steps/${recipe.id}`)}
              onAskChef={(ingredient) =>
                router.push({
                  pathname: '/ask-chef',
                  params: { recipeId: recipe.id, step: '1', ingredient: ingredient.name },
                })
              }
            />
          ) : null}

          {tab === 'Steps'
            ? recipe.steps.map((step, index) => (
                <View key={step.title} style={styles.step}>
                  <Text style={styles.stepNumber}>{index + 1}</Text>
                  <View style={styles.stepBody}>
                    <Text style={type.headline}>{step.title}</Text>
                    <Text style={type.subhead}>{step.instruction}</Text>
                  </View>
                </View>
              ))
            : null}

          {tab === 'Notes'
            ? recipe.notes.map((note) => (
                <Text key={note} style={styles.note}>
                  {note}
                </Text>
              ))
            : null}
        </View>
      </ScrollView>

      <SafeAreaView style={[styles.actions, isShort && styles.actionsShort]} edges={['bottom']}>
        <PrimaryButton
          label="Launch 3D Kitchen"
          icon="cube-outline"
          onPress={() =>
            router.push({
              pathname: '/kitchen',
              params: { recipeId: recipe.id, step: '1' },
            })
          }
        />
        <View style={[styles.secondaryRow, isShort && styles.secondaryRowShort]}>
          <TintedButton stacked disabled label="Step-by-Step" icon="list-outline" onPress={() => router.push(`/steps/${recipe.id}`)} />
          <TintedButton
            stacked
            label="AR Chef"
            icon="scan-outline"
            onPress={() =>
              // Browsers have their own AR kitchen; the apps keep the native one.
              Platform.OS === 'web' && findStation(recipe.id)
                ? router.push({ pathname: '/webar/recipe/[id]', params: { id: recipe.id, people } })
                : router.push({ pathname: '/ar/[id]', params: { id: recipe.id, people } })
            }
          />
          <TintedButton
            stacked
            label="Ask the Chef"
            icon="chatbubble-ellipses-outline"
            onPress={() => router.push({ pathname: '/ask-chef', params: { recipeId: recipe.id, step: '1' } })}
          />
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.cream },
  content: { paddingBottom: 16 },
  hero: { width: '100%', height: 300, backgroundColor: colors.creamDark },
  heroShort: { height: 150 },
  heroBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 16,
    paddingTop: 4,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  sheet: {
    marginTop: -24,
    backgroundColor: colors.cream,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    borderCurve: 'continuous',
    paddingHorizontal: gutter,
    paddingTop: 24,
  },
  name: { ...type.largeTitle, textAlign: 'center' },
  description: { ...type.body, color: colors.muted, textAlign: 'center', marginTop: 6 },
  meta: { ...type.footnote, fontFamily: fonts.sansSemi, textAlign: 'center', marginTop: 10 },
  tabs: { marginTop: 20, marginBottom: 8 },
  people: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  peopleCount: { ...type.title, minWidth: 36, textAlign: 'center' },
  ingredient: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 44,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  ingredientName: { ...type.body, flex: 1, paddingRight: 12 },
  step: { flexDirection: 'row', gap: 12, paddingVertical: 12 },
  stepNumber: { ...type.title, color: colors.terracotta, width: 24 },
  stepBody: { flex: 1, gap: 2 },
  note: { ...type.body, marginTop: 12 },
  actions: {
    gap: 10,
    paddingHorizontal: gutter,
    paddingTop: 12,
    paddingBottom: 8,
    backgroundColor: colors.cream,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  actionsShort: { flexDirection: 'row', paddingTop: 8 },
  secondaryRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  secondaryRowShort: { flex: 1 },
  missing: { ...type.body, padding: 24 },
});
