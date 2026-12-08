import { isAxiosError } from 'axios';
import { useQuery } from '@tanstack/react-query';

import { useLocalization } from '@/localization';
import { useAuthStore } from '@/stores/authStore';
import { httpClient } from '@/utils/httpClient';
import type { FinancialProfile } from '@/types/financialProfile';

const FINANCIAL_PROFILE_PATH =
  '/v1/profile/consumer-apis/consumers/me/financial-profile';

// Language is part of the key because narratives/labels are localized via Accept-Language.
export const financialProfileQueryKey = (userId?: string, language?: string) =>
  ['profile', 'financial-profile', userId ?? null, language ?? null] as const;

/** GET .../consumers/me/financial-profile: country, currency, scores, money personality and engagement. */
export function useFinancialProfile(enabled = true) {
  const userId = useAuthStore((state) => state.tokens?.userId);
  const sessionReady = useAuthStore((state) => state.sessionReady);
  const { language } = useLocalization();
  const hasSession = !!userId && sessionReady;

  const query = useQuery<FinancialProfile>({
    queryKey: financialProfileQueryKey(userId, language),
    enabled: enabled && hasSession,
    staleTime: 30_000,
    retry: 1,
    // Keep the previous language's numbers on screen while the localized copy loads.
    placeholderData: (previous) =>
      previous?.userId === userId ? previous : undefined,
    queryFn: async ({ signal }) => {
      const response = await httpClient.get<FinancialProfile>(
        FINANCIAL_PROFILE_PATH,
      );
      return response.data;
    },
  });

  return {
    ...query,
    hasSession,
    isFinancialProfileMissing:
      isAxiosError(query.error) && query.error.response?.status === 404,
  };
}
