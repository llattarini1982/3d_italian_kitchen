import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { StyleSheet } from 'react-native';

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
  // Visitors never see Luca's studio: its tab appears once this device has signed in at /studio.
  const { signedIn } = useStudio();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.terracotta,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: {
          backgroundColor: colors.card,
          borderTopColor: colors.line,
          borderTopWidth: StyleSheet.hairlineWidth,
        },
        tabBarLabelStyle: {
          fontFamily: fonts.sansSemi,
          fontSize: 11,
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
