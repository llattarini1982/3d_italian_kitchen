import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { Vector3 } from 'three';

import type { HologramClip } from '@/hologram/config';

/**
 * Native stand-in. expo-gl cannot sample video frames as a texture, so on iOS and Android
 * the clip plays in the `HologramVideo` overlay. This component only tells that overlay where
 * on screen the chef stands, so it lines up with the web plane (VideoHologram.web.tsx).
 */
export const videoHologramInScene = false;

/** Where the chef's clip sits on screen, in points. Everything below visibleHeight is behind the counter. */
export type ChefScreenRect = { left: number; top: number; width: number; height: number; visibleHeight: number };

// Same plane as the web hologram: 1.9 m tall, standing behind the island (KitchenScene's CHEF_Z).
const HEIGHT = 1.9;
const CHEF_Z = -1.3;
// Back edge of the island top: everything below it on screen is hidden by the counter.
const COUNTER_TOP = 0.98;
const COUNTER_BACK_Z = -1.1;

export function VideoHologram({
  onScreenRect,
}: {
  clip: HologramClip;
  replayKey?: number;
  onUnavailable?: () => void;
  onScreenRect?: (rect: ChefScreenRect) => void;
}) {
  const { size } = useThree();
  const point = useMemo(() => new Vector3(), []);
  const last = useRef('');

  useFrame(({ camera }) => {
    if (!onScreenRect) return;
    const project = (y: number, z: number) => {
      point.set(0, y, z).project(camera);
      return { x: ((point.x + 1) / 2) * size.width, y: ((1 - point.y) / 2) * size.height };
    };
    const head = project(0.02 + HEIGHT, CHEF_Z);
    const feet = project(0.02, CHEF_Z);
    const height = feet.y - head.y;
    const counter = project(COUNTER_TOP, COUNTER_BACK_Z);
    const width = (height * 9) / 16;
    const rect = {
      left: Math.round((head.x + feet.x) / 2 - width / 2),
      top: Math.round(head.y),
      width: Math.round(width),
      height: Math.round(height),
      visibleHeight: Math.round(Math.max(0, Math.min(height, counter.y - head.y))),
    };
    // Only re-render the overlay when the camera actually moved it.
    const key = `${rect.left},${rect.top},${rect.width},${rect.height},${rect.visibleHeight}`;
    if (key === last.current) return;
    last.current = key;
    onScreenRect(rect);
  });

  return null;
}
