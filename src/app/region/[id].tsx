import { router, Stack, useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, Text } from 'react-native';

import { Group, ListRow } from '@/components/ui';
import { ProBadge } from '@/components/ProBadge';
import { useRecipes } from '@/data/recipes';
import { usePro } from '@/state/ProContext';
import { isRecipeLocked } from '@/state/proAccess';
import { getRegion, regions } from '@/data/regions';
import { gutter, type } from '@/theme/colors';

export default function RegionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const region = getRegion(id ?? '');
  const recipes = useRecipes();
  const { isPro } = usePro();
  const localRecipes = recipes.filter((recipe) => recipe.regionId === id);

  return (
    // contentInsetAdjustmentBehavior lets the native large title collapse on scroll.
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: region?.name ?? 'Italian Regions' }} />
      <Text style={type.subhead}>{region?.blurb ?? 'Browse recipes by region.'}</Text>
      {!region ? (
        <Group>
          {regions.map((item, index) => (
            <ListRow
              key={item.id}
              title={item.name}
              subtitle={item.blurb}
              image={item.image}
              last={index === regions.length - 1}
              onPress={() => router.push(`/region/${item.id}`)}
            />
          ))}
        </Group>
      ) : null}
      {localRecipes.length > 0 ? (
        <Group>
          {localRecipes.map((recipe, index) => (
            <ListRow
              key={recipe.id}
              title={recipe.name}
              subtitle={`${recipe.timeMinutes} min`}
              image={recipe.image}
              last={index === localRecipes.length - 1}
              badge={isRecipeLocked(recipe.id, isPro) ? <ProBadge /> : undefined}
              onPress={() =>
                isRecipeLocked(recipe.id, isPro) ? router.push('/paywall') : router.push(`/recipe/${recipe.id}`)
              }
            />
          ))}
        </Group>
      ) : null}
      {region && localRecipes.length === 0 ? (
        <Text style={type.subhead}>No recipes from this region yet.</Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: gutter, paddingTop: 4, paddingBottom: 32, gap: 16 },
});
