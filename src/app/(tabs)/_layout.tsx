import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { Platform, StyleSheet, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useStudio } from '@/studio/api';
import { colors, fonts } from '@/theme/colors';

type IconName = keyof typeof Ionicons.glyphMap;

// iOS convention: the selected tab shows the filled glyph, the rest are outlined.
const tabs: { name: string; title: string; icon: IconName; iconActive: IconName }[] = [
  { name: 'index', title: 'Home', icon: 'home-outline', iconActive: 'home' },
  { name: 'recipes', title: 'Recipes', icon: 'book-outline', iconActive: 'book' },
  { name: 'kitchen', title: '3D Kitchen', icon: 'cube-outline', iconActive: 'cube' },
  { name: 'favorites', title: 'Favorites', icon: 'heart-outline', iconActive: 'heart' },
  { name: 'studio', title: 'Studio', icon: 'mic-outline', iconActive: 'mic' },
];

export default function TabLayout() {
  // Only the chef sees the studio: its tab appears once this device has signed in at /studio.
  const { signedIn } = useStudio();
  const { bottom } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.terracotta,
        tabBarInactiveTintColor: colors.muted,
        // Always the phone layout, icon above label, also in a wide browser window.
        tabBarLabelPosition: 'below-icon',
        tabBarStyle: {
          // The default 49pt leaves 10pt for the label, which cuts it off in a browser.
          ...(Platform.OS === 'web' && { height: 60 + bottom }),
          backgroundColor: colors.card,
          borderTopColor: colors.line,
          borderTopWidth: StyleSheet.hairlineWidth,
        },
        tabBarLabelStyle: {
          fontFamily: fonts.sansSemi,
          // Five names fit side by side on the smallest phones too.
          fontSize: width < 360 ? 11 : 12,
          lineHeight: 16,
        },
      }}>
      {tabs.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: tab.title,
            ...(tab.name === 'studio' && !signedIn && { href: null }),
            tabBarIcon: ({ color, size, focused }) => (
              <Ionicons name={focused ? tab.iconActive : tab.icon} size={size} color={String(color)} />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
