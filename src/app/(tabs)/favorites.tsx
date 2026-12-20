import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Group, ListRow, TintedButton } from '@/components/ui';
import { ProBadge } from '@/components/ProBadge';
import { useRecipes } from '@/data/recipes';
import { usePro } from '@/state/ProContext';
import { isRecipeLocked } from '@/state/proAccess';
import { useFavorites } from '@/state/FavoritesProvider';
import { colors, gutter, type } from '@/theme/colors';

export default function FavoritesScreen() {
  const { ids } = useFavorites();
  const { isPro } = usePro();
  const recipes = useRecipes();
  const saved = recipes.filter((recipe) => ids.includes(recipe.id));

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <Text style={[type.largeTitle, styles.title]} accessibilityRole="header">
        Favorites
      </Text>
      {saved.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="heart-outline" size={44} color={colors.line} />
          <Text style={type.title}>No favorites yet</Text>
          <Text style={[type.subhead, styles.emptyCopy]}>
            Save a recipe with the heart on its page. It will show up here.
          </Text>
          <View style={styles.emptyAction}>
            <TintedButton label="Browse Recipes" onPress={() => router.push('/recipes')} />
          </View>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.list}>
          <Group>
            {saved.map((recipe, index) => (
              <ListRow
                key={recipe.id}
                title={recipe.name}
                subtitle={recipe.regionName}
                image={recipe.image}
                last={index === saved.length - 1}
                badge={isRecipeLocked(recipe.id, isPro) ? <ProBadge /> : undefined}
              onPress={() =>
                isRecipeLocked(recipe.id, isPro) ? router.push('/paywall') : router.push(`/recipe/${recipe.id}`)
              }
              />
            ))}
          </Group>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.cream },
  title: { paddingHorizontal: gutter, paddingTop: 8, paddingBottom: 16 },
  list: { paddingHorizontal: gutter, paddingBottom: 32 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 40, paddingBottom: 60 },
  emptyCopy: { textAlign: 'center' },
  emptyAction: { flexDirection: 'row', marginTop: 12, width: 200 },
});
