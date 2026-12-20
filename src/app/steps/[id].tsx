import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { StepTimer } from '@/components/StepTimer';
import { Tap, TintedButton } from '@/components/ui';
import { useRecipe } from '@/data/recipes';
import { useProRecipeGate } from '@/state/useProRecipeGate';
import { colors, fonts, gutter, type } from '@/theme/colors';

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
  const isFirst = index === 0;
  const isLast = index === recipe.steps.length - 1;

  return (
    <SafeAreaView style={styles.safe} edges={['bottom']}>
      <Stack.Screen options={{ title: recipe.name }} />
      <View style={styles.body}>
        <Text style={styles.count}>
          STEP {index + 1} OF {recipe.steps.length}
        </Text>
        <Text style={type.largeTitle}>{step.title}</Text>
        <Text style={styles.copy}>{step.instruction}</Text>
        <StepTimer recipeId={recipe.id} stepIndex={index} step={step} />
      </View>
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
  // Centered on purpose: this is a one-step-at-a-time reader, not a growing data screen.
  body: { flex: 1, justifyContent: 'center', gap: 10 },
  count: { ...type.footnote, fontFamily: fonts.sansSemi, color: colors.terracotta, letterSpacing: 0.8 },
  copy: { ...type.body, fontSize: 20, lineHeight: 28 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  nav: { minWidth: 76, minHeight: 44, justifyContent: 'center' },
  navEnd: { alignItems: 'flex-end' },
  navLabel: { ...type.headline, color: colors.terracotta },
  navDisabled: { color: colors.line },
});
