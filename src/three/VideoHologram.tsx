import type { HologramClip } from '@/hologram/config';

/**
 * Native stand-in. expo-gl cannot sample video frames as a texture, so on iOS and Android
 * the kitchen falls back to the `HologramVideo` overlay. The real keyer is VideoHologram.web.tsx.
 */
export const videoHologramInScene = false;

export function VideoHologram(_props: { clip: HologramClip; onUnavailable?: () => void }) {
  return null;
}
