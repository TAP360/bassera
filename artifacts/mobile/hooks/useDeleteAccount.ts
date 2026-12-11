import { useAuthStore } from '@/stores/authStore';
import { httpClient } from '@/utils/httpClient';
import { useSignOut } from './useSignOut';

/**
 * Deletes the signed-in consumer's account on the server.
 *
 * ASSUMPTION: the identity service exposes `DELETE /v1/identity/consumer/me`.
 * The OpenAPI spec in lib/api-spec has no delete operation yet, so confirm the
 * path with the backend team and change it here if it differs.
 */
export const DELETE_ACCOUNT_PATH = '/v1/identity/consumer/me';

/** Deletes the account, then clears the session and local data like sign-out does. */
export function useDeleteAccount() {
  const signOut = useSignOut();
  return async () => {
    const { tokens, sessionReady } = useAuthStore.getState();
    if (!tokens?.userId || !sessionReady) throw new Error('INVALID_SESSION');
    await httpClient.delete(DELETE_ACCOUNT_PATH);
    // The server has already removed the account, so revoking the session is best effort.
    await signOut();
  };
}
