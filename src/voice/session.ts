import { Platform } from 'react-native';

import { LANGUAGES, type Language } from './scenes';

/** Small things the studio and the kitchen share, kept in the browser. Phones' apps have no studio, so they keep nothing. */
const TOKEN = 'chef-studio.token';
const LANGUAGE = 'the-sound-of-love.voice-language';

function read(key: string): string | null {
  try {
    return Platform.OS === 'web' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}
function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Private browsing: it lasts until the page closes.
  }
}

let token = read(TOKEN);
export const studioToken = () => token;
export function setStudioToken(value: string | null) {
  token = value;
  write(TOKEN, value);
}

const isLanguage = (value: string | null | undefined): value is Language => LANGUAGES.some((item) => item.id === value);
let language: Language = 'en';
const saved = read(LANGUAGE);
const device = Intl.DateTimeFormat().resolvedOptions().locale.slice(0, 2);
if (isLanguage(saved)) language = saved;
else if (isLanguage(device)) language = device;

const listeners = new Set<() => void>();
export const getLanguage = () => language;
export function setLanguage(value: Language) {
  language = value;
  if (Platform.OS === 'web') write(LANGUAGE, value);
  listeners.forEach((listener) => listener());
}
export function onLanguage(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
