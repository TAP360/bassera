import { useMutation } from '@tanstack/react-query';

import {
  buildUpload,
  type VoiceExtractionResponse,
  type VoiceRecording,
} from '@/hooks/useExtractVoice';
import { useAuthStore } from '@/stores/authStore';
import { httpClient } from '@/utils/httpClient';

/**
 * Speech to text for the voice Coach. The backend has no transcription-only
 * endpoint yet, so this reuses the voice-expense endpoint, which transcribes
 * the clip (Arabic included) and returns the transcript next to any expenses.
 * `save=false` means nothing is stored; the expenses are ignored here.
 *
 * Keep callers on `useTranscribeSpeech` so the engine can be swapped later,
 * for example for an on-device Whisper model (whisper.rn) or a dedicated
 * transcription endpoint, without touching the screen.
 */
const TRANSCRIBE_PATH = '/v1/ai/transactions/extract/voice';
const TRANSCRIBE_TIMEOUT_MS = 60_000;

export function useTranscribeSpeech() {
  const userId = useAuthStore((state) => state.tokens?.userId);
  const sessionReady = useAuthStore((state) => state.sessionReady);

  return useMutation({
    mutationFn: async ({
      recording,
      currency,
    }: {
      recording: VoiceRecording;
      currency: string;
    }) => {
      if (!sessionReady || !userId) throw new Error('INVALID_SESSION');
      if (!recording.uri) throw new Error('EMPTY_RECORDING');

      const name = `coach-voice.${recording.extension}`;
      const formData = new FormData();
      formData.append(
        'file',
        (await buildUpload(recording, name)) as Blob,
        name,
      );
      formData.append('currency', currency);
      formData.append('type', 'EXPENSE');
      formData.append('save', 'false');

      const response = await httpClient.post<VoiceExtractionResponse>(
        TRANSCRIBE_PATH,
        formData,
        { timeout: TRANSCRIBE_TIMEOUT_MS },
      );
      const transcript = response.data?.transcript?.trim() ?? '';
      if (!transcript) throw new Error('EMPTY_TRANSCRIPT');
      return transcript;
    },
  });
}
