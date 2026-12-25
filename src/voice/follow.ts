import { filmAt, type Times } from './fit';
import { voiceNow } from './player';

/** Keeps a film made for his recording with the voice: small gaps are caught up by speed, big ones by a jump. */
export function followVoice(video: HTMLVideoElement, times: Times) {
  const voice = voiceNow();
  if (!voice) {
    // He has not started: stand ready. Once he has finished, the film runs out by itself.
    if (video.currentTime < 0.15 && !video.paused) video.pause();
    video.playbackRate = 1;
    return;
  }
  if (video.paused && !video.ended) video.play().catch(() => undefined);
  const { at, speed } = filmAt(times, voice.at);
  const behind = at - video.currentTime;
  // Browsers refuse speeds near zero.
  const pace = Math.min(4, Math.max(0.1, speed));
  if (Math.abs(behind) > 0.3) {
    if (!video.seeking) video.currentTime = Math.max(0, Math.min(at, video.duration || at));
    video.playbackRate = pace;
  } else video.playbackRate = Math.abs(behind) < 0.03 ? pace : Math.max(0.1, pace + behind);
}
