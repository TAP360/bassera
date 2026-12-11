import { useMutation } from '@tanstack/react-query';
import { Platform } from 'react-native';

import { useAuthStore } from '@/stores/authStore';
import { httpClient } from '@/utils/httpClient';

/**
 * POST /v1/ai/transactions/extract/voice — the backend transcribes the audio and
 * returns the expenses it heard. The user comes from the bearer token, so no
 * customer_id is sent, and `save=false` only extracts: the user reviews the
 * result and the confirmed expenses are created through the transactions API.
 */
const VOICE_EXTRACT_PATH = '/v1/ai/transactions/extract/voice';

export interface VoiceExpense {
  amount: number;
  currency: string;
  category: string;
}

export interface VoiceExtractionResponse {
  input_type: string;
  transcript: string;
  expenses: VoiceExpense[];
  has_expense: boolean;
  confidence: string;
  saved_path: string | null;
  user_id?: string;
}

/** A finished recording from expo-audio, ready to upload. */
export interface VoiceRecording {
  uri: string;
  /** File extension without the dot, e.g. "m4a". */
  extension: string;
  mimeType: string;
}

export interface ExtractVoiceInput {
  recording: VoiceRecording;
  /** Currency the amounts are assumed to be in when the speaker does not say one. */
  currency: string;
}

/** The backend accepts any audio container; these are the ones the recorder produces. */
const AUDIO_MIME_TYPES: Record<string, string> = {
  m4a: 'audio/m4a',
  mp4: 'audio/mp4',
  caf: 'audio/x-caf',
  wav: 'audio/wav',
  webm: 'audio/webm',
  ogg: 'audio/ogg',
  mp3: 'audio/mpeg',
  aac: 'audio/aac',
  '3gp': 'audio/3gpp',
};

/**
 * Extension and matching MIME type for a recorder URI. A web recording is a
 * `blob:` URL with no extension, so the recorder's MIME type names the container
 * there; everything else falls back to the m4a the presets record.
 */
export function describeRecording(
  uri: string,
  mimeTypeHint?: string,
): VoiceRecording {
  const uriExtension = uri.split(/[?#]/, 1)[0].split('.').pop()?.toLowerCase();
  const hint = mimeTypeHint?.split(';')[0]?.trim().toLowerCase();
  const extension =
    (uriExtension && AUDIO_MIME_TYPES[uriExtension]
      ? uriExtension
      : undefined) ??
    (hint
      ? Object.keys(AUDIO_MIME_TYPES).find(
          (key) => AUDIO_MIME_TYPES[key] === hint,
        )
      : undefined) ??
    'm4a';
  return { uri, extension, mimeType: AUDIO_MIME_TYPES[extension] };
}

/** React Native sends a file descriptor; the web build has to read the blob first. */
export async function buildUpload(
  recording: VoiceRecording,
  name: string,
): Promise<Blob | { uri: string; name: string; type: string }> {
  if (Platform.OS === 'web') {
    const response = await fetch(recording.uri);
    return await response.blob();
  }
  return { uri: recording.uri, name, type: recording.mimeType };
}

export function useExtractVoice() {
  const userId = useAuthStore((state) => state.tokens?.userId);
  const sessionReady = useAuthStore((state) => state.sessionReady);

  return useMutation({
    mutationFn: async ({ recording, currency }: ExtractVoiceInput) => {
      if (!sessionReady || !userId) {
        throw new Error('INVALID_SESSION');
      }
      if (!recording.uri) {
        throw new Error('EMPTY_RECORDING');
      }

      const name = `voice-note.${recording.extension}`;
      const formData = new FormData();
      formData.append(
        'file',
        (await buildUpload(recording, name)) as Blob,
        name,
      );
      formData.append('currency', currency);
      formData.append('type', 'EXPENSE');
      // Extract only: the user reviews the expenses before anything is saved.
      formData.append('save', 'false');

      const response = await httpClient.post<VoiceExtractionResponse>(
        VOICE_EXTRACT_PATH,
        formData,
      );
      if (
        !response.data ||
        !Array.isArray(response.data.expenses) ||
        !response.data.expenses.every(
          (expense) =>
            expense !== null &&
            typeof expense === 'object' &&
            Number.isFinite(expense.amount) &&
            typeof expense.currency === 'string' &&
            expense.currency.trim().length > 0 &&
            typeof expense.category === 'string' &&
            expense.category.trim().length > 0,
        )
      ) {
        throw new Error('INVALID_VOICE_RESPONSE');
      }
      return response.data;
    },
  });
}
