import Constants from 'expo-constants';
import { Platform } from 'react-native';

/** Base URL of the Vercel backend, without a trailing slash. Undefined means local-only mode. */
export const API_URL = process.env.EXPO_PUBLIC_API_URL?.replace(/\/+$/, '') || undefined;

/** True when the JS bundle is running inside the Expo Go app. */
export function isExpoGo(): boolean {
  return Constants.appOwnership === 'expo';
}

/** ViroReact needs native AR modules that Expo Go does not include. */
export function canUseViroAR(): boolean {
  return Platform.OS !== 'web' && !isExpoGo();
}
