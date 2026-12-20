import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Chips, Group, ListRow } from '@/components/ui';
import { ProBadge } from '@/components/ProBadge';
import { useRecipes } from '@/data/recipes';
import type { RecipeCategory } from '@/data/types';
import { usePro } from '@/state/ProContext';
import { isRecipeLocked } from '@/state/proAccess';
import { colors, gutter, type } from '@/theme/colors';

const categories: ('All' | RecipeCategory)[] = ['All', 'Pasta', 'Sauce', 'Pizza', 'Dolci'];

export default function RecipesScreen() {
  const [category, setCategory] = useState<(typeof categories)[number]>('All');
  const recipes = useRecipes();
  const { isPro } = usePro();
  const visible = useMemo(
    () => recipes.filter((recipe) => category === 'All' || recipe.category === category),
    [recipes, category],
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[type.largeTitle, styles.pad]} accessibilityRole="header">
          Recipes
        </Text>
        <Chips options={categories} value={category} onChange={setCategory} />
        <View style={styles.pad}>
          {visible.length === 0 ? (
            <Text style={type.subhead}>No {category} recipes yet.</Text>
          ) : (
            <Group>
              {visible.map((recipe, index) => (
                <ListRow
                  key={recipe.id}
                  title={recipe.name}
                  subtitle={`${recipe.timeMinutes} min · ${recipe.difficulty} · ${recipe.regionName}`}
                  image={recipe.image}
                  last={index === visible.length - 1}
                  badge={isRecipeLocked(recipe.id, isPro) ? <ProBadge /> : undefined}
                  onPress={() =>
                    isRecipeLocked(recipe.id, isPro) ? router.push('/paywall') : router.push(`/recipe/${recipe.id}`)
                  }
                />
              ))}
            </Group>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.cream },
  content: { paddingTop: 8, paddingBottom: 32, gap: 16 },
  pad: { paddingHorizontal: gutter },
});
