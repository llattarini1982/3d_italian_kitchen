import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { PurchasesPackage } from 'react-native-purchases';

import { usePro } from '@/state/ProContext';
import { fonts, gutter, radius } from '@/theme/colors';

// Privacy Policy is an in-app page (src/app/privacy-policy.tsx) so the link always works.
// Apple's standard EULA, used when no custom Terms of Use (EULA) is set in App Store Connect.
const TERMS_URL = 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/';

const GOLD = '#E2B65A';
const GOLD_SOFT = '#F3DCA3';
const DARK = '#1A120C';
const DARK_CARD = '#2A1E15';

type Plan = 'annual' | 'monthly';

function PlanCard({
  plan,
  onSelect,
  value,
  title,
  price,
  note,
  badge,
}: {
  plan: Plan;
  onSelect: (value: Plan) => void;
  value: Plan;
  title: string;
  price: string;
  note: string;
  badge?: string;
}) {
  const selected = plan === value;
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={() => onSelect(value)}
      style={[styles.plan, selected && styles.planSelected]}>
      {badge ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge}</Text>
        </View>
      ) : null}
      <View style={[styles.radio, selected && styles.radioSelected]}>
        {selected ? <Ionicons name="checkmark" size={14} color={DARK} /> : null}
      </View>
      <View style={styles.planText}>
        <Text style={styles.planTitle}>{title}</Text>
        <Text style={styles.planNote}>{note}</Text>
      </View>
      <Text style={styles.planPrice}>
        {price}
        <Text style={styles.planPeriod}>/{periodLabel(value)}</Text>
      </Text>
    </Pressable>
  );
}

const BENEFITS: { icon: keyof typeof Ionicons.glyphMap; text: string }[] = [
  { icon: 'book-outline', text: 'Every authentic Italian recipe, from every region' },
  { icon: 'map-outline', text: 'Regional Italian journeys: Rome, Sicily, Naples and more' },
  { icon: 'sparkles-outline', text: 'New dishes added every week' },
  { icon: 'chatbubble-ellipses-outline', text: 'Unlimited Ask the Chef voice Q&A' },
  { icon: 'cube-outline', text: 'Full 3D and AR Chef Luca on your counter' },
];

function periodLabel(plan: Plan) {
  return plan === 'annual' ? 'year' : 'month';
}

export default function PaywallScreen() {
  const insets = useSafeAreaInsets();
  const {
    isPro,
    isLoading,
    isStoreAvailable,
    monthlyPackage,
    annualPackage,
    purchasePackage,
    restorePurchases,
  } = usePro();
  const [plan, setPlan] = useState<Plan>('annual');
  const [busy, setBusy] = useState<'purchase' | 'restore' | null>(null);

  const selectedPackage: PurchasesPackage | null = plan === 'annual' ? annualPackage : monthlyPackage;
  const annualPrice = annualPackage?.product.priceString ?? '$29.99';
  const monthlyPrice = monthlyPackage?.product.priceString ?? '$4.99';
  const selectedPrice = plan === 'annual' ? annualPrice : monthlyPrice;

  function close() {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  async function buy() {
    if (!selectedPackage) {
      Alert.alert(
        'Not available yet',
        isStoreAvailable
          ? 'This subscription is not available right now. Please try again later.'
          : 'Purchases are only available in the Italian Kitchen 3D iPhone app.',
      );
      return;
    }
    setBusy('purchase');
    const outcome = await purchasePackage(selectedPackage);
    setBusy(null);
    if (outcome === 'purchased') {
      Alert.alert('Welcome to Italian Kitchen Pro', 'Your 7-day free trial is active. Buon appetito!', [
        { text: 'Start cooking', onPress: close },
      ]);
    } else if (outcome === 'failed') {
      Alert.alert('Purchase not completed', 'Something went wrong and you were not charged. Please try again.');
    } else if (outcome === 'unavailable') {
      Alert.alert('Not available', 'Purchases are only available in the Italian Kitchen 3D iPhone app.');
    }
  }

  async function restore() {
    setBusy('restore');
    const outcome = await restorePurchases();
    setBusy(null);
    if (outcome === 'restored') {
      Alert.alert('Purchases restored', 'Italian Kitchen Pro is active again on this device.', [
        { text: 'OK', onPress: close },
      ]);
    } else if (outcome === 'none') {
      Alert.alert('No active subscription found', 'We could not find an active Italian Kitchen Pro subscription for this Apple ID.');
    } else if (outcome === 'unavailable') {
      Alert.alert('Not available', 'Restore is only available in the Italian Kitchen 3D iPhone app.');
    } else {
      Alert.alert('Restore failed', 'We could not restore your purchases. Please check your connection and try again.');
    }
  }

  function openLink(url: string) {
    Linking.openURL(url).catch(() => Alert.alert('Could not open link', url));
  }

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }]}>
        <View style={styles.topBar}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={close} hitSlop={10} style={styles.close}>
            <Ionicons name="close" size={22} color={GOLD_SOFT} />
          </Pressable>
        </View>

        <View style={styles.heroIcon}>
          <Ionicons name="restaurant" size={30} color={DARK} />
        </View>
        <Text style={styles.title}>Italian Kitchen Pro</Text>
        <Text style={styles.subtitle}>Cook every Italian classic with Chef Luca in 3D.</Text>

        {isPro ? (
          <View style={styles.proActive}>
            <Ionicons name="checkmark-circle" size={20} color={GOLD} />
            <Text style={styles.proActiveText}>Italian Kitchen Pro is active. Grazie!</Text>
          </View>
        ) : null}

        <View style={styles.benefits}>
          {BENEFITS.map((b) => (
            <View key={b.text} style={styles.benefit}>
              <Ionicons name={b.icon} size={20} color={GOLD} />
              <Text style={styles.benefitText}>{b.text}</Text>
            </View>
          ))}
        </View>

        <View accessibilityRole="radiogroup" style={styles.plans}>
          <PlanCard
            plan={plan}
            onSelect={setPlan}
            value="annual"
            title="Yearly"
            price={annualPrice}
            note="7-Day Free Trial · Best Value · Save 50%"
            badge="BEST VALUE"
          />
          <PlanCard plan={plan} onSelect={setPlan} value="monthly" title="Monthly" price={monthlyPrice} note="7-Day Free Trial" />
        </View>

        {isLoading ? <ActivityIndicator color={GOLD} style={styles.loader} /> : null}

        {isPro ? (
          <Pressable accessibilityRole="button" onPress={close} style={styles.cta}>
            <Text style={styles.ctaText}>Continue cooking</Text>
          </Pressable>
        ) : (
          <Pressable
            accessibilityRole="button"
            disabled={busy !== null}
            onPress={buy}
            style={[styles.cta, busy !== null && styles.ctaBusy]}>
            {busy === 'purchase' ? (
              <ActivityIndicator color={DARK} />
            ) : (
              <Text style={styles.ctaText}>
                Start 7-Day Free Trial — then {selectedPrice}/{periodLabel(plan)}
              </Text>
            )}
          </Pressable>
        )}

        <Text style={styles.disclosure}>
          Your 7-day free trial starts today. Unless you cancel at least 24 hours before the trial ends, it
          automatically renews as a paid subscription at {selectedPrice} per {periodLabel(plan)}. Payment is charged
          to your Apple ID account at confirmation of purchase. The subscription renews automatically at the same
          price and period unless cancelled at least 24 hours before the end of the current period. You can manage
          or cancel anytime in your App Store account settings.
        </Text>

        <View style={styles.links}>
          <Pressable accessibilityRole="button" disabled={busy !== null} onPress={restore} hitSlop={8}>
            {busy === 'restore' ? (
              <ActivityIndicator color={GOLD_SOFT} />
            ) : (
              <Text style={styles.link}>Restore Purchases</Text>
            )}
          </Pressable>
          <Text style={styles.dot}>·</Text>
          <Pressable accessibilityRole="link" onPress={() => router.push('/privacy-policy')} hitSlop={8}>
            <Text style={styles.link}>Privacy Policy</Text>
          </Pressable>
          <Text style={styles.dot}>·</Text>
          <Pressable accessibilityRole="link" onPress={() => openLink(TERMS_URL)} hitSlop={8}>
            <Text style={styles.link}>Terms of Use</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: DARK },
  content: { paddingHorizontal: gutter, gap: 14 },
  topBar: { flexDirection: 'row', justifyContent: 'flex-end' },
  close: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  heroIcon: {
    alignSelf: 'center',
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: GOLD,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontFamily: fonts.serif, fontSize: 30, lineHeight: 36, color: GOLD_SOFT, textAlign: 'center' },
  subtitle: { fontFamily: fonts.sans, fontSize: 16, lineHeight: 22, color: '#E8D8C4', textAlign: 'center', marginTop: -6 },
  proActive: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 10,
    borderRadius: radius.md,
    backgroundColor: DARK_CARD,
  },
  proActiveText: { fontFamily: fonts.sansSemi, fontSize: 15, color: GOLD_SOFT },
  benefits: { gap: 10, marginTop: 6 },
  benefit: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  benefitText: { flex: 1, fontFamily: fonts.sans, fontSize: 16, lineHeight: 21, color: '#F6EBDD' },
  plans: { gap: 12, marginTop: 8 },
  plan: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    borderWidth: 1.5,
    borderColor: 'rgba(226,182,90,0.35)',
    backgroundColor: DARK_CARD,
  },
  planSelected: { borderColor: GOLD, backgroundColor: '#33251A' },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: GOLD,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: { backgroundColor: GOLD },
  planText: { flex: 1, gap: 2 },
  planTitle: { fontFamily: fonts.serif, fontSize: 18, color: '#FFF6E6' },
  planNote: { fontFamily: fonts.sans, fontSize: 12, color: GOLD_SOFT },
  planPrice: { fontFamily: fonts.sansBold, fontSize: 18, color: '#FFF6E6' },
  planPeriod: { fontFamily: fonts.sans, fontSize: 13, color: '#D8C4AE' },
  badge: {
    position: 'absolute',
    top: -10,
    right: 14,
    backgroundColor: GOLD,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  badgeText: { fontFamily: fonts.sansBold, fontSize: 10, color: DARK, letterSpacing: 0.6 },
  loader: { marginTop: 4 },
  cta: {
    minHeight: 54,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    backgroundColor: GOLD,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    marginTop: 4,
  },
  ctaBusy: { opacity: 0.7 },
  ctaText: { fontFamily: fonts.sansBold, fontSize: 16, color: DARK, textAlign: 'center' },
  disclosure: { fontFamily: fonts.sans, fontSize: 12, lineHeight: 17, color: '#BFA98F', textAlign: 'center' },
  links: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  link: { fontFamily: fonts.sansSemi, fontSize: 13, color: GOLD_SOFT, textDecorationLine: 'underline' },
  dot: { color: '#BFA98F' },
});
