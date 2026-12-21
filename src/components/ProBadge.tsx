import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { isComingSoon, isRecipeLocked } from '@/state/proAccess';

const GOLD = '#E2B65A';

/** Small gold "PRO" label shown on recipes that need Italian Kitchen Pro. */
export function ProBadge({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.badge, style]} accessibilityLabel="Pro recipe">
      <Text style={styles.text}>PRO</Text>
    </View>
  );
}

/** The label a recipe card shows: "COMING SOON", "PRO", or nothing. */
export function RecipeBadge({ recipeId, isPro, style }: { recipeId: string; isPro: boolean; style?: StyleProp<ViewStyle> }) {
  if (isComingSoon(recipeId)) {
    return (
      <View style={[styles.badge, styles.soon, style]} accessibilityLabel="Coming soon">
        <Text style={[styles.text, styles.soonText]}>COMING SOON</Text>
      </View>
    );
  }
  return isRecipeLocked(recipeId, isPro) ? <ProBadge style={style} /> : null;
}

const styles = StyleSheet.create({
  badge: {
    backgroundColor: GOLD,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 1,
    alignSelf: 'flex-start',
  },
  text: { fontFamily: 'SourceSans3_700Bold', fontSize: 10, letterSpacing: 0.6, color: '#1A120C' },
  soon: { backgroundColor: '#3A2A1E' },
  soonText: { color: '#F5EBDD' },
});
