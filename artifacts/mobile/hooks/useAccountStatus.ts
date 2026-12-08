import { useQuery } from '@tanstack/react-query';

import { useAuthStore } from '@/stores/authStore';
import { httpClient } from '@/utils/httpClient';
import { IDENTITY_QUERY_ROOT } from './useConsumerSession';

const STATUS_PATH = '/v1/identity/consumer/me/status';

export interface AccountStatus {
  /** ACTIVE, INACTIVE, PENDING, SUSPENDED, LOCKED or DELETED. */
  status: string;
  active: boolean;
  phoneVerified: boolean;
  emailVerified: boolean;
  mfaEnabled: boolean;
  plan: string;
  /** When the account entered its current status (ISO-8601). */
  since: string;
  /** Only present for a DELETED account. */
  deletedAt?: string;
}

export const accountStatusQueryKey = (userId?: string) =>
  [...IDENTITY_QUERY_ROOT, 'status', userId ?? null] as const;

/** GET /v1/identity/consumer/me/status: the account's lifecycle status and verification flags. */
export function useAccountStatus(enabled = true) {
  const userId = useAuthStore((state) => state.tokens?.userId);
  const sessionReady = useAuthStore((state) => state.sessionReady);
  return useQuery({
    queryKey: accountStatusQueryKey(userId),
    enabled: enabled && !!userId && sessionReady,
    staleTime: 60_000,
    retry: 1,
    queryFn: async ({ signal }) => {
      const response = await httpClient.get<AccountStatus>(STATUS_PATH, { signal });
      return response.data;
    },
  });
}
