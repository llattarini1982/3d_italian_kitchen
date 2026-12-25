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
import { router, Stack, useGlobalSearchParams, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { WelcomeIntro } from '@/components/WelcomeIntro';
import { FavoritesProvider } from '@/state/FavoritesProvider';
import { ProProvider } from '@/state/ProContext';
import { colors, fonts } from '@/theme/colors';
import { PHONE_WIDTH, usePhoneFrame } from '@/theme/frame';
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
  // On the website the kitchen has this same welcome in front of its counter. Who enters there has been welcomed.
  if (Platform.OS === 'web' && path === '/kitchen' && !introDone) setIntroDone(true);
  // So the website's front door opens into that kitchen. Afterwards Home is the home page.
  const opensKitchen = Platform.OS === 'web' && path === '/' && !introDone;
  // On a computer the website looks like the phone app. WebAR and the 3D Kitchen have their own wide layout.
  const framed = usePhoneFrame() && !path.startsWith('/webar') && path !== '/kitchen' && !opensKitchen;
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

  useEffect(() => {
    // Step 1: without it the kitchen starts cooking at step 3.
    if (loaded && opensKitchen) router.replace({ pathname: '/kitchen', params: { step: '1' } });
  }, [loaded, opensKitchen]);

  if (!loaded) {
    return null;
  }

  return (
    <GestureHandlerRootView style={[styles.root, framed && styles.backdrop]}>
      <View style={[styles.root, framed && styles.phone]}>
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
        {opensKitchen && <View style={styles.entrance} />}
        {!introDone && !skipsIntro && !opensKitchen && <WelcomeIntro onDone={() => { unlockVoice(); setIntroDone(true); }} />}
        </ProProvider>
      </FavoritesProvider>
      </View>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.cream },
  // Hides the home page for the moment before the kitchen opens.
  entrance: { ...StyleSheet.absoluteFill, backgroundColor: colors.kitchen },
  backdrop: { backgroundColor: colors.creamDark },
  phone: {
    width: '100%',
    maxWidth: PHONE_WIDTH,
    alignSelf: 'center',
    overflow: 'hidden',
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
});
