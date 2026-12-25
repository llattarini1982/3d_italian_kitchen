import { Platform, useWindowDimensions } from 'react-native';

/** Width of the phone column the website runs in on tablets and computers. */
export const PHONE_WIDTH = 430;

/** True when the website has room to spare and is shown as a phone. A real phone, upright or on its side, uses its whole screen. */
export function usePhoneFrame() {
  const { width, height } = useWindowDimensions();
  return Platform.OS === 'web' && width >= 600 && height > 520;
}
