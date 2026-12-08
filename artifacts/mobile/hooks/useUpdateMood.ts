import { useMutation, useQueryClient } from '@tanstack/react-query';

import { useAuthStore } from '@/stores/authStore';
import type { MoodType } from '@/stores/appStore';
import { httpClient } from '@/utils/httpClient';

type ApiMood = 'GREAT' | 'GOOD' | 'OKAY' | 'STRESSED' | 'ANXIOUS';

const API_MOOD: Record<MoodType, ApiMood> = {
  great: 'GREAT',
  good: 'GOOD',
  neutral: 'OKAY',
  stressed: 'STRESSED',
  anxious: 'ANXIOUS',
};

const FINANCIAL_PROFILE_QUERY_PREFIX = ['profile', 'financial-profile'] as const;
const MOODS_PATH = '/v1/profile/consumer-apis/consumers/me/moods';

export function useUpdateMood() {
  const queryClient = useQueryClient();
  const userId = useAuthStore((state) => state.tokens?.userId);
  const sessionReady = useAuthStore((state) => state.sessionReady);
  const hasSession = !!userId && sessionReady;

  const mutation = useMutation({
    mutationFn: async (mood: MoodType) => {
      if (!hasSession) {
        throw new Error('INVALID_SESSION');
      }

      await httpClient.post(MOODS_PATH, { mood: API_MOOD[mood] });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: [...FINANCIAL_PROFILE_QUERY_PREFIX, userId ?? null],
      });
    },
  });

  return { ...mutation, hasSession };
}
