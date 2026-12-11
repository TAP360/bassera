import * as Speech from 'expo-speech';

const ARABIC = /[؀-ۿ]/;

/** Arabic replies are read in Arabic, anything else in English. */
export function speechLanguage(text: string): 'ar' | 'en' {
  return ARABIC.test(text) ? 'ar' : 'en';
}

let voicesPromise: Promise<Speech.Voice[]> | null = null;

function loadVoices() {
  voicesPromise ??= Speech.getAvailableVoicesAsync().catch(() => []);
  return voicesPromise;
}

/**
 * The best installed voice: Egyptian Arabic first (the users are in Egypt),
 * then any Arabic voice; enhanced voices win within each group.
 */
async function pickVoice(language: 'ar' | 'en') {
  const voices = await loadVoices();
  const preferred = language === 'ar' ? ['ar-EG', 'ar'] : ['en-US', 'en'];
  for (const prefix of preferred) {
    const matches = voices.filter((voice) =>
      voice.language.replace('_', '-').startsWith(prefix),
    );
    if (matches.length) {
      return (
        matches.find((voice) => voice.quality === Speech.VoiceQuality.Enhanced) ??
        matches[0]
      );
    }
  }
  return undefined;
}

/** Rough reading time, used to draw playback progress (expo-speech has none). */
export function estimateSpeechMs(text: string, rate: number) {
  const charsPerSecond = (speechLanguage(text) === 'ar' ? 13 : 15) * rate;
  return Math.max(1500, (text.length / charsPerSecond) * 1000);
}

export async function speakReply(
  text: string,
  rate: number,
  callbacks: { onStart?: () => void; onDone?: () => void; onError?: () => void },
) {
  await Speech.stop();
  const language = speechLanguage(text);
  const voice = await pickVoice(language);
  Speech.speak(text, {
    language: voice?.language ?? (language === 'ar' ? 'ar-EG' : 'en-US'),
    voice: voice?.identifier,
    rate,
    onStart: callbacks.onStart,
    onDone: callbacks.onDone,
    onStopped: callbacks.onDone,
    onError: callbacks.onError,
  });
}

export function stopSpeaking() {
  return Speech.stop().catch(() => {});
}
