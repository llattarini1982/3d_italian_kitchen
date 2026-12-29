import { createVideoPlayer, type VideoPlayer } from 'expo-video';

import { API_URL } from '@/runtime/environment';

import type { VoiceNow } from './mouth';
import type { Take } from './scenes';

/**
 * Luca's recordings in the iOS and Android apps, one at a time. See player.web.ts for the browser.
 * expo-video is already in the app and plays sound files. It can only turn volume down, not up, and gives no
 * sound level, so the mouth of a GLB avatar moves by rhythm here.
 */
let playing: { player: VideoPlayer; stop: () => void } | null = null;

type Handlers = { ready?: () => Promise<unknown>; onStart?: () => void; onEnd?: () => void; onError?: () => void };

export function playTake(take: Take, { onStart, onEnd, onError }: Handlers = {}) {
  stopVoice();
  const player = createVideoPlayer(`${API_URL}/api/voice-audio?path=${encodeURIComponent(take.path)}`);
  const { edits } = take;
  const finish = (then?: () => void) => {
    if (playing?.player !== player) return;
    stopVoice();
    then?.();
  };
  const subscriptions = [
    player.addListener('playToEnd', () => finish(onEnd)),
    player.addListener('statusChange', ({ status }) => {
      if (status === 'error') finish(onError);
    }),
    player.addListener('timeUpdate', ({ currentTime }) => {
      if (edits && currentTime >= edits.end) finish(onEnd);
    }),
  ];
  playing = {
    player,
    stop: () => {
      subscriptions.forEach((subscription) => subscription.remove());
      player.pause();
      player.release();
    },
  };
  player.timeUpdateEventInterval = 0.1;
  player.volume = Math.min(1, edits?.gain ?? 1);
  if (edits) player.currentTime = edits.start;
  player.play();
  onStart?.();
}

export function stopVoice() {
  const last = playing;
  playing = null;
  last?.stop();
}
export const pauseVoice = () => playing?.player.pause();
export const resumeVoice = () => playing?.player.play();
export const unlockVoice = () => undefined;
export const preloadTake = (_take: Take | undefined) => undefined;
export const voiceNow = (): VoiceNow | null => null;
