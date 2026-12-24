import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { Alert, Linking, Platform, StyleSheet } from 'react-native';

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

const STUDIO_URL = 'https://3ditaliankitchen.vercel.app/studio';

// The recorder only runs in a browser, so the iOS and Android apps open it there. The studio asks for the password.
const openStudioInBrowser = {
  tabPress: (event: { preventDefault: () => void }) => {
    event.preventDefault();
    Linking.openURL(STUDIO_URL).catch(() => Alert.alert('Could not open link', STUDIO_URL));
  },
};

export default function TabLayout() {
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
          listeners={tab.name === 'studio' && Platform.OS !== 'web' ? openStudioInBrowser : undefined}
          options={{
            title: tab.title,
            tabBarIcon: ({ color, size, focused }) => (
              <Ionicons name={focused ? tab.iconActive : tab.icon} size={size} color={String(color)} />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
