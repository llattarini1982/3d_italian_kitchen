import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Group, ListRow } from '@/components/ui';
import { ProBadge } from '@/components/ProBadge';
import { useRecipes } from '@/data/recipes';
import { usePro } from '@/state/ProContext';
import { isRecipeLocked } from '@/state/proAccess';
import { colors, gutter, radius, type } from '@/theme/colors';

export default function SearchScreen() {
  const [query, setQuery] = useState('');
  const recipes = useRecipes();
  const { isPro } = usePro();
  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return recipes;
    return recipes.filter(
      (recipe) =>
        recipe.name.toLowerCase().includes(needle) ||
        recipe.regionName.toLowerCase().includes(needle) ||
        recipe.category.toLowerCase().includes(needle),
    );
  }, [recipes, query]);

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.content}>
      {/* ponytail: styled field so search also works on web; switch to the native
          headerSearchBarOptions if web support is dropped. */}
      <View style={styles.field}>
        <Ionicons name="search" size={18} color={colors.muted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Pasta, Tuscany, pizza…"
          placeholderTextColor={colors.muted}
          accessibilityLabel="Search recipes"
          style={styles.input}
          autoFocus
          autoCorrect={false}
          returnKeyType="search"
          clearButtonMode="while-editing"
        />
      </View>
      {results.length === 0 ? (
        <Text style={[type.subhead, styles.empty]}>No recipes match “{query.trim()}”.</Text>
      ) : (
        <Group>
          {results.map((recipe, index) => (
            <ListRow
              key={recipe.id}
              title={recipe.name}
              subtitle={`${recipe.category} · ${recipe.regionName}`}
              image={recipe.image}
              last={index === results.length - 1}
              badge={isRecipeLocked(recipe.id, isPro) ? <ProBadge /> : undefined}
              onPress={() =>
                isRecipeLocked(recipe.id, isPro) ? router.push('/paywall') : router.push(`/recipe/${recipe.id}`)
              }
            />
          ))}
        </Group>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: gutter, paddingTop: 4, paddingBottom: 32, gap: 16 },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.creamDark,
    borderRadius: radius.sm,
    borderCurve: 'continuous',
    paddingHorizontal: 10,
    minHeight: 44,
  },
  input: { ...type.body, flex: 1, lineHeight: undefined, paddingVertical: 8 },
  empty: { textAlign: 'center', paddingTop: 24 },
});
