import { API_URL } from '@/runtime/environment';
import { hush } from '@/webar/speech.web';

import { mouthAt, mouthTrack, saidBy, type MouthTrack, type VoiceNow } from './mouth';
import type { Edits, Take } from './scenes';
import { studioToken } from './session';

/**
 * Plays Luca's recordings, one at a time for the whole site: starting one stops the last, and the browser's
 * reading voice. Web Audio rather than an <audio> element, because phones then need a single tap for
 * the whole visit, and because trimming, volume and mouth movement all come from the same place.
 */
let context: AudioContext | null = null;
let analyser: AnalyserNode | null = null;
let playing: { source: AudioBufferSourceNode; fader: GainNode; track?: MouthTrack; begins: number; from: number; length: number } | null = null;
/** Goes up with every start and stop, so whatever was still loading knows it is no longer wanted. */
let turn = 0;
/** Paused by the visitor, also while the next recording is still loading. */
let held = false;

const wake = () => {
  if (document.visibilityState === 'visible' && !held) resumeVoice();
};

function engine() {
  if (!context || context.state === 'closed') {
    // Without this an iPhone with its ring switch off plays no Web Audio at all.
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'playback';
    context = new AudioContext();
    analyser = context.createAnalyser();
    analyser.fftSize = 512;
    analyser.connect(context.destination);
    // A phone call silences the page. Carry on when the visitor is back.
    document.addEventListener('visibilitychange', wake);
  }
  return { context, analyser: analyser! };
}

/** Call inside a tap: from then on recordings may start by themselves. */
export function unlockVoice() {
  try {
    void engine().context.resume();
  } catch {
    // No Web Audio: the kitchen falls back to its other voices.
  }
}

/** The microphone and the loudspeaker disagree about sample rates on iPhones, so the studio starts each from new. */
export function closeVoice() {
  stopVoice();
  void context?.close().catch(() => undefined);
  context = analyser = null;
}

// ---------------------------------------------------------------- loading
/** iPhones save one microphone as stereo with an empty side. Only the side with his voice is kept, so both loudspeakers play it. */
function centred(buffer: AudioBuffer): AudioBuffer {
  if (buffer.numberOfChannels !== 2) return buffer;
  const [left, right] = [0, 1].map((side) => buffer.getChannelData(side).reduce((top, value) => Math.max(top, Math.abs(value)), 0));
  if (Math.min(left, right) > Math.max(left, right) * 0.05) return buffer;
  const mono = engine().context.createBuffer(1, buffer.length, buffer.sampleRate);
  mono.getChannelData(0).set(buffer.getChannelData(left >= right ? 0 : 1));
  return mono;
}

const loaded = new Map<string, Promise<AudioBuffer>>();
/** What his mouth does in each recording, worked out as it arrives. */
const mouths = new WeakMap<AudioBuffer, MouthTrack>();
const KEEP = 4;

export function load(take: Take): Promise<AudioBuffer> {
  const known = loaded.get(take.path);
  if (known) return known;
  const request = (async () => {
    const headers = take.preview && studioToken() ? { Authorization: `Bearer ${studioToken()}` } : undefined;
    const response = await fetch(`${API_URL}/api/voice-audio?path=${encodeURIComponent(take.path)}`, { headers });
    if (!response.ok) throw new Error(`recording: ${response.status}`);
    const buffer = centred(await engine().context.decodeAudioData(await response.arrayBuffer()));
    mouths.set(buffer, mouthTrack(buffer.getChannelData(0), buffer.sampleRate));
    return buffer;
  })();
  loaded.set(take.path, request);
  request.catch(() => loaded.delete(take.path));
  for (const path of loaded.keys()) if (loaded.size > KEEP) loaded.delete(path);
  return request;
}

/** Gets the next scene's recording ready. Failing is fine: it is tried again when it is needed. */
export function preloadTake(take: Take | undefined) {
  if (take) load(take).catch(() => undefined);
}

export const decode = (blob: Blob) => blob.arrayBuffer().then((bytes) => engine().context.decodeAudioData(bytes)).then(centred);

// ---------------------------------------------------------------- playing
/** `ready`: what has to be there before he speaks, besides the recording. */
type Handlers = { ready?: () => Promise<unknown>; onStart?: () => void; onEnd?: () => void; onError?: () => void };

export function playTake(take: Take, handlers: Handlers = {}) {
  void begin(() => load(take), take.edits, handlers);
}

/** Plays a recording that is already in memory, for the studio. */
export function playBuffer(buffer: AudioBuffer, edits: Edits | null, handlers: Handlers = {}) {
  void begin(async () => buffer, edits, handlers);
}

async function begin(get: () => Promise<AudioBuffer>, edits: Edits | null, { ready, onStart, onEnd, onError }: Handlers) {
  stopVoice();
  hush();
  held = false;
  const mine = turn;
  try {
    const { context: audio, analyser: meter } = engine();
    const [buffer] = await Promise.all([get(), ready?.()]);
    if (mine !== turn) return;
    if (audio.state !== 'running') {
      // Before the first tap a browser leaves this waiting for ever.
      await Promise.race([audio.resume(), new Promise((resolve) => setTimeout(resolve, 500))]);
      if (mine !== turn) return;
      if ((audio.state as string) !== 'running') throw new Error('sound is blocked until a tap');
    }
    const source = audio.createBufferSource();
    source.buffer = buffer;
    const fader = audio.createGain();
    const from = edits ? Math.min(edits.start, buffer.duration) : 0;
    const length = Math.max(0.05, (edits ? Math.min(edits.end, buffer.duration) : buffer.duration) - from);
    const now = audio.currentTime + 0.02;
    const level = edits?.gain ?? 1;
    if (edits) {
      fader.gain.setValueAtTime(0, now);
      fader.gain.linearRampToValueAtTime(level, now + 0.04);
      fader.gain.setValueAtTime(level, now + Math.max(0.04, length - 0.15));
      fader.gain.linearRampToValueAtTime(0, now + length);
    }
    if (edits?.clean) {
      // Takes away rumble, traffic and table knocks below the voice. Nothing that touches how he sounds.
      const rumble = audio.createBiquadFilter();
      rumble.type = 'highpass';
      rumble.frequency.value = 80;
      source.connect(rumble).connect(fader);
    } else source.connect(fader);
    fader.connect(meter);
    playing = { source, fader, track: mouths.get(buffer), begins: now, from, length };
    source.onended = () => {
      if (mine !== turn) return;
      playing = null;
      onEnd?.();
    };
    source.start(now, from, length);
    if (held) void audio.suspend();
    onStart?.();
  } catch (error) {
    if (mine !== turn) return;
    console.warn('Luca’s recording could not play.', error);
    onError?.();
  }
}

export function stopVoice() {
  turn += 1;
  const last = playing;
  playing = null;
  if (!last || !context) return;
  last.source.onended = null;
  if (context.state !== 'running') {
    // Stopped while paused: nothing may slip out when the next one resumes the sound.
    last.fader.disconnect();
    last.source.stop();
    return;
  }
  // A cut in the middle of a word clicks: fade it in a few milliseconds.
  last.fader.gain.cancelScheduledValues(context.currentTime);
  last.fader.gain.setTargetAtTime(0, context.currentTime, 0.012);
  last.source.stop(context.currentTime + 0.06);
}

export function pauseVoice() {
  held = true;
  if (playing) void context?.suspend();
}
export function resumeVoice() {
  held = false;
  if (playing) void context?.resume();
}

/** The mouth is a little ahead of the sound when people speak. */
const LEAD = 0.04;
/** His mouth at this moment, and how much of the recording has been said. `null` when nothing plays. */
export function voiceNow(): VoiceNow | null {
  if (!playing?.track || !context) return null;
  const { track, begins, from, length } = playing;
  // What is heard now left the page a moment ago, on Bluetooth quite a long one.
  const heard = from + Math.max(0, context.currentTime - (context.outputLatency || context.baseLatency || 0) - begins);
  return { mouth: mouthAt(track, heard + LEAD), said: saidBy(track, from, from + length, heard), at: heard };
}
