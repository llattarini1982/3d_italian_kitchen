import * as Speech from 'expo-speech';

import { isExpoGo } from '@/runtime/environment';

type Recognizer = typeof import('expo-speech-recognition').ExpoSpeechRecognitionModule;

/**
 * expo-speech-recognition is a native module that Expo Go does not include,
 * so it is required lazily and only outside Expo Go. Null means "no voice input here".
 */
function loadRecognizer(): Recognizer | null {
  if (isExpoGo()) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy on purpose, see above
    const recognizer: Recognizer = require('expo-speech-recognition').ExpoSpeechRecognitionModule;
    return recognizer.isRecognitionAvailable() ? recognizer : null;
  } catch {
    return null;
  }
}

const recognizer = loadRecognizer();

export const canListen = recognizer !== null;

type ListenHandlers = {
  /** Live transcript; `final` is true for the finished utterance. */
  onResult: (text: string, final: boolean) => void;
  /** Always called once when listening stops. `problem` is set when it failed. */
  onEnd: (problem?: string) => void;
};

/**
 * Ask for permission (first use only) and listen for one utterance.
 * Resolves to a stop function, or null when voice input is unavailable or denied.
 */
export async function listen({ onResult, onEnd }: ListenHandlers): Promise<(() => void) | null> {
  if (!recognizer) return null;
  const permission = await recognizer.requestPermissionsAsync();
  if (!permission.granted) {
    onEnd('Microphone and speech recognition access is off. Turn it on in Settings.');
    return null;
  }

  Speech.stop(); // do not transcribe the chef's own voice
  let problem: string | undefined;
  const subscriptions = [
    recognizer.addListener('result', (event) => {
      const text = event.results[0]?.transcript ?? '';
      if (text) onResult(text, event.isFinal);
    }),
    recognizer.addListener('error', (event) => {
      if (event.error !== 'no-speech' && event.error !== 'aborted') problem = 'I could not hear that. Try again.';
    }),
    recognizer.addListener('end', () => {
      subscriptions.forEach((subscription) => subscription.remove());
      onEnd(problem);
    }),
  ];
  recognizer.start({ lang: 'en-US', interimResults: true, continuous: false });
  return () => recognizer.stop();
}

export function speak(text: string) {
  Speech.stop();
  Speech.speak(text, { language: 'en-US', rate: 0.95 });
}

export function stopSpeaking() {
  Speech.stop();
}
