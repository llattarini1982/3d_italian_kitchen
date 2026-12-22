let active: SpeechSynthesisUtterance | null = null;

export const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;

/** Reads a line aloud with the browser's own voice. Used where Luca has not recorded one. */
export function speak(text: string, onSpeaking: (speaking: boolean) => void) {
  if (!canSpeak || !text) return;
  const line = new SpeechSynthesisUtterance(text.replace(/\n/g, '. '));
  line.lang = 'en-US';
  line.rate = 0.98;
  const done = () => {
    if (active === line) {
      active = null;
      onSpeaking(false);
    }
  };
  line.onstart = () => active === line && onSpeaking(true);
  line.onend = done;
  line.onerror = done;
  active = line;
  speechSynthesis.cancel();
  speechSynthesis.speak(line);
}

export function hush() {
  active = null;
  if (canSpeak) speechSynthesis.cancel();
}

/** Two soft bells when a timer ends. */
export function chime() {
  try {
    const audio = new AudioContext();
    [0, 0.45].forEach((at, index) => {
      const tone = audio.createOscillator();
      const gain = audio.createGain();
      tone.frequency.value = index ? 1175 : 880;
      gain.gain.setValueAtTime(0.25, audio.currentTime + at);
      gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + at + 0.9);
      tone.connect(gain).connect(audio.destination);
      tone.start(audio.currentTime + at);
      tone.stop(audio.currentTime + at + 1);
    });
    setTimeout(() => void audio.close(), 2000);
  } catch {
    // No sound here: the timer still shows and vibrates.
  }
}
