import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export const SPEECH_RATES = [0.8, 1, 1.2] as const;
export type SpeechRate = (typeof SPEECH_RATES)[number];

interface CoachVoiceSettings {
  /** Read the coach's replies aloud. */
  speakReplies: boolean;
  speechRate: SpeechRate;
  /** Show what was said as text on the voice screen. */
  captions: boolean;
}

interface CoachVoiceStore extends CoachVoiceSettings {
  setVoiceSettings: (changes: Partial<CoachVoiceSettings>) => void;
}

/** Device-only settings for the voice Coach; nothing here is sent to the server. */
export const useCoachVoiceStore = create<CoachVoiceStore>()(
  persist(
    (set) => ({
      speakReplies: true,
      speechRate: 1,
      captions: true,
      setVoiceSettings: (changes) => set(changes),
    }),
    {
      name: '@bassera_coach_voice',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ speakReplies, speechRate, captions }) => ({
        speakReplies,
        speechRate,
        captions,
      }),
    },
  ),
);
