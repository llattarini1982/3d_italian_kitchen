import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Chips, Group, IconButton, ListRow, SectionHeader, Tap } from '@/components/ui';
import { useRecipes } from '@/data/recipes';
import { regions } from '@/data/regions';
import type { RecipeCategory } from '@/data/types';
import { colors, fonts, gutter, radius, type } from '@/theme/colors';

const categories: ('All' | RecipeCategory)[] = ['All', 'Pasta', 'Sauce', 'Pizza', 'Dolci'];

export default function HomeScreen() {
  const [category, setCategory] = useState<(typeof categories)[number]>('All');
  const recipes = useRecipes();
  const chefsPick = recipes.find((recipe) => recipe.chefsPick) ?? recipes[0];
  const popular = useMemo(
    () =>
      recipes.filter(
        (recipe) => recipe.popular && (category === 'All' || recipe.category === category),
      ),
    [recipes, category],
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={[styles.pad, styles.topRow]}>
          <View style={styles.titleBlock}>
            <Text style={styles.title} accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit>
              Italian Kitchen <Text style={styles.titleAccent}>3D</Text>
            </Text>
            <Text style={type.subhead}>authentic recipes. immersive kitchen.</Text>
          </View>
          <IconButton name="search" label="Search recipes" onPress={() => router.push('/search')} />
        </View>

        <Chips options={categories} value={category} onChange={setCategory} />

        <View style={styles.pad}>
          <Tap
            style={styles.pick}
            hitSlop={0}
            accessibilityLabel={`Chef's Pick: ${chefsPick.name}`}
            onPress={() => router.push(`/recipe/${chefsPick.id}`)}>
            <Image source={chefsPick.image} style={styles.pickImage} contentFit="cover" />
            <LinearGradient colors={['rgba(28,18,12,0.05)', 'rgba(28,18,12,0.82)']} style={styles.pickShade}>
              <Text style={styles.pickEyebrow}>CHEF&apos;S PICK</Text>
              <Text style={styles.pickTitle}>{chefsPick.name}</Text>
              <Text style={styles.pickCopy} numberOfLines={2}>
                {chefsPick.description}
              </Text>
            </LinearGradient>
          </Tap>
        </View>

        <View style={styles.section}>
          <View style={styles.pad}>
            <SectionHeader title="Popular Recipes" action="See All" onAction={() => router.push('/recipes')} />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
            {popular.map((recipe) => (
              <Tap
                key={recipe.id}
                hitSlop={0}
                style={styles.popularCard}
                onPress={() => router.push(`/recipe/${recipe.id}`)}>
                <Image source={recipe.image} style={styles.popularImage} contentFit="cover" />
                <Text style={styles.popularName} numberOfLines={2}>
                  {recipe.name}
                </Text>
                <Text style={type.footnote}>{recipe.timeMinutes} min</Text>
              </Tap>
            ))}
          </ScrollView>
        </View>

        <View style={[styles.pad, styles.section]}>
          <SectionHeader
            title="Explore Italian Regions"
            action="See All"
            onAction={() => router.push('/region/all')}
          />
          <Group>
            {regions.map((region, index) => (
              <ListRow
                key={region.id}
                title={region.name}
                subtitle={region.blurb}
                image={region.image}
                last={index === regions.length - 1}
                onPress={() => router.push(`/region/${region.id}`)}
              />
            ))}
          </Group>
        </View>

        <Tap style={styles.askLink} onPress={() => router.push('/ask-chef')}>
          <Ionicons name="chatbubble-ellipses-outline" size={20} color={colors.terracotta} />
          <Text style={styles.askLinkLabel}>Ask the Chef</Text>
        </Tap>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.cream },
  content: { paddingTop: 8, paddingBottom: 32, gap: 20 },
  pad: { paddingHorizontal: gutter },
  section: { gap: 12 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  titleBlock: { flex: 1 },
  // Slightly under largeTitle so the app name stays on one line on a 375pt-wide phone.
  title: { ...type.largeTitle, fontSize: 28, lineHeight: 34 },
  titleAccent: { color: colors.terracotta },
  pick: { height: 220, borderRadius: radius.lg, borderCurve: 'continuous', overflow: 'hidden' },
  pickImage: { ...StyleSheet.absoluteFill },
  pickShade: { flex: 1, justifyContent: 'flex-end', padding: 16 },
  pickEyebrow: { ...type.footnote, fontFamily: fonts.sansSemi, color: colors.white, letterSpacing: 0.8 },
  pickTitle: { ...type.title, fontSize: 26, lineHeight: 32, color: colors.white, marginTop: 2 },
  pickCopy: { ...type.subhead, color: colors.cream, marginTop: 2 },
  row: { gap: 12, paddingHorizontal: gutter },
  popularCard: { width: 156 },
  popularImage: {
    width: 156,
    height: 110,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    backgroundColor: colors.creamDark,
  },
  popularName: { ...type.subhead, fontFamily: fonts.sansSemi, color: colors.ink, marginTop: 8 },
  askLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 44,
  },
  askLinkLabel: { ...type.headline, color: colors.terracotta },
});
