import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fonts, gutter } from '@/theme/colors';

// In-app privacy notice so the paywall always has a working Privacy Policy link.
// Replace or extend it once a hosted privacy policy page exists.
const SECTIONS: { title: string; body: string }[] = [
  {
    title: 'What we collect',
    body: 'Italian Kitchen 3D does not require an account. Your saved recipes and favourites stay on your device.',
  },
  {
    title: 'Purchases',
    body: 'Subscriptions are handled by Apple through the App Store. We use RevenueCat to check whether Italian Kitchen Pro is active. We never see or store your payment card details.',
  },
  {
    title: 'Ask the Chef',
    body: 'Questions you ask the chef may be processed to generate an answer. Please do not include personal information in your questions.',
  },
  {
    title: 'Camera and microphone',
    body: 'The camera is used only to place Chef Luca on your counter in AR, and the microphone only when you ask the chef by voice. They are used on your device.',
  },
  {
    title: 'Contact',
    body: 'Questions about privacy? Contact us through the App Store page of Italian Kitchen 3D.',
  },
];

export default function PrivacyPolicyScreen() {
  const insets = useSafeAreaInsets();
  function close() {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }
  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={close} hitSlop={10} style={styles.close}>
          <Ionicons name="close" size={22} color={colors.ink} />
        </Pressable>
        <Text style={styles.title}>Privacy Policy</Text>
        <Text style={styles.meta}>Italian Kitchen 3D · Sound of Love with Luca</Text>
        {SECTIONS.map((s) => (
          <View key={s.title} style={styles.section}>
            <Text style={styles.heading}>{s.title}</Text>
            <Text style={styles.body}>{s.body}</Text>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cream },
  content: { paddingHorizontal: gutter, gap: 10 },
  close: {
    alignSelf: 'flex-end',
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.creamDark,
  },
  title: { fontFamily: fonts.serif, fontSize: 28, color: colors.ink },
  meta: { fontFamily: fonts.sans, fontSize: 13, color: colors.muted },
  section: { gap: 4, marginTop: 8 },
  heading: { fontFamily: fonts.sansSemi, fontSize: 17, color: colors.ink },
  body: { fontFamily: fonts.sans, fontSize: 15, lineHeight: 21, color: colors.ink },
});
