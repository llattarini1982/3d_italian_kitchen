import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

const GOLD = '#E2B65A';

/** Small gold "PRO" label shown on recipes that need Italian Kitchen Pro. */
export function ProBadge({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.badge, style]} accessibilityLabel="Pro recipe">
      <Text style={styles.text}>PRO</Text>
    </View>
  );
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
});
