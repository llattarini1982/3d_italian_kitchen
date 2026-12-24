import {
  LibreBaskerville_400Regular,
  LibreBaskerville_700Bold,
} from '@expo-google-fonts/libre-baskerville';
import {
  SourceSans3_400Regular,
  SourceSans3_600SemiBold,
  SourceSans3_700Bold,
} from '@expo-google-fonts/source-sans-3';
import { useFonts } from 'expo-font';
import { Stack, useGlobalSearchParams, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { WelcomeIntro } from '@/components/WelcomeIntro';
import { FavoritesProvider } from '@/state/FavoritesProvider';
import { ProProvider } from '@/state/ProContext';
import { colors, fonts } from '@/theme/colors';
import { unlockVoice } from '@/voice/player';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  // Chef Luca's hologram welcome covers the app each time it opens, until Start Cooking or Skip.
  const [introDone, setIntroDone] = useState(false);
  // A shared WebAR link goes straight to the counter, where Luca does his own welcome.
  const path = usePathname();
  // So does Chef Studio, where Luca himself is at work.
  // And so do the pages it opens to hear a recording.
  const { preview } = useGlobalSearchParams();
  const skipsIntro = path.startsWith('/webar') || path.startsWith('/studio') || preview === '1';
  const [loaded] = useFonts({
    LibreBaskerville_400Regular,
    LibreBaskerville_700Bold,
    SourceSans3_400Regular,
    SourceSans3_600SemiBold,
    SourceSans3_700Bold,
  });

  useEffect(() => {
    if (loaded) {
      SplashScreen.hideAsync();
    }
  }, [loaded]);

  if (!loaded) {
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.cream }}>
      <FavoritesProvider>
        <ProProvider>
        <StatusBar style="dark" />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.cream },
            // Native header styling, used by the screens that opt in with headerShown.
            headerStyle: { backgroundColor: colors.cream },
            headerShadowVisible: false,
            headerTintColor: colors.terracotta,
            headerTitleStyle: { fontFamily: fonts.serif, color: colors.ink },
            headerLargeTitleStyle: { fontFamily: fonts.serif, color: colors.ink },
            headerBackButtonDisplayMode: 'minimal',
          }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="recipe/[id]" />
          <Stack.Screen name="steps/[id]" options={{ headerShown: true, title: '' }} />
          <Stack.Screen name="ar/[id]" />
          <Stack.Screen name="ask-chef" />
          <Stack.Screen name="region/[id]" options={{ headerShown: true, headerLargeTitleEnabled: true, title: '' }} />
          <Stack.Screen name="search" options={{ headerShown: true, headerLargeTitleEnabled: true, title: 'Search' }} />
          <Stack.Screen name="paywall" options={{ presentation: 'modal' }} />
          <Stack.Screen name="privacy-policy" options={{ presentation: 'modal' }} />
        </Stack>
        {!introDone && !skipsIntro && <WelcomeIntro onDone={() => { unlockVoice(); setIntroDone(true); }} />}
        </ProProvider>
      </FavoritesProvider>
    </GestureHandlerRootView>
  );
}
