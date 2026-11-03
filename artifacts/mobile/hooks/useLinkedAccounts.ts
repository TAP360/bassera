import { isAxiosError } from "axios";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useAuthStore } from "@/stores/authStore";
import { httpClient } from "@/utils/httpClient";

const ACCOUNTS_PATH = "/v1/profile/consumer-apis/consumers/me/accounts";

export interface BankAccount {
  id: string;
  accountId: string;
  bankName: string;
  iban: string;
  currency: string;
  country: string;
  primary: boolean;
  linkedAt: string;
}

export type NewBankAccount = Pick<BankAccount, "accountId" | "bankName" | "iban" | "currency" | "country">;

export const linkedAccountsQueryKey = (userId?: string) =>
  ["profile", "accounts", userId ?? null] as const;

/** Normalizes an IBAN for storage/comparison: uppercase with all whitespace removed. */
export function normalizeIban(value: string): string {
  return value.replace(/\s+/g, "").toUpperCase();
}

/**
 * Structural IBAN check (country code, check digits, 11–30 alphanumerics). The checksum is left to
 * the backend so sample/test IBANs from the API docs can still be submitted.
 */
export function isValidIban(value: string): boolean {
  return /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(normalizeIban(value));
}

export function isAccountAlreadyLinked(error: unknown): boolean {
  return isAxiosError(error) && error.response?.status === 409;
}

export function useLinkedAccounts(enabled = true) {
  const queryClient = useQueryClient();
  const userId = useAuthStore((state) => state.tokens?.userId);
  const sessionReady = useAuthStore((state) => state.sessionReady);
  const hasSession = !!userId && sessionReady;
  const queryKey = linkedAccountsQueryKey(userId);

  const query = useQuery({
    queryKey,
    enabled: enabled && hasSession,
    staleTime: 30_000,
    retry: 1,
    queryFn: async ({ signal }) => {
      const response = await httpClient.get<BankAccount[]>(ACCOUNTS_PATH, { signal });
      return Array.isArray(response.data) ? response.data : [];
    },
    // Primary account first, then most recently linked.
    select: (accounts) =>
      [...accounts].sort(
        (a, b) => Number(b.primary) - Number(a.primary) || (b.linkedAt ?? "").localeCompare(a.linkedAt ?? ""),
      ),
  });

  const requireSession = () => {
    if (!hasSession) throw new Error("INVALID_SESSION");
  };

  const addAccount = useMutation({
    mutationFn: async (account: NewBankAccount) => {
      requireSession();
      const response = await httpClient.post<BankAccount>(ACCOUNTS_PATH, {
        accountId: account.accountId.trim(),
        bankName: account.bankName.trim(),
        iban: normalizeIban(account.iban),
        currency: account.currency.toUpperCase(),
        country: account.country.toUpperCase(),
      });
      return response.data;
    },
    onSuccess: async (created) => {
      queryClient.setQueryData<BankAccount[]>(queryKey, (current) => [
        ...(current ?? []).filter((account) => account.accountId !== created.accountId),
        created,
      ]);
      await queryClient.invalidateQueries({ queryKey });
    },
  });

  // The DELETE path takes the external accountId (e.g. NBE-2003948812), not the UUID `id`.
  const removeAccount = useMutation({
    mutationFn: async (accountId: string) => {
      requireSession();
      await httpClient.delete(`${ACCOUNTS_PATH}/${encodeURIComponent(accountId)}`);
      return accountId;
    },
    onSuccess: async (accountId) => {
      queryClient.setQueryData<BankAccount[]>(queryKey, (current) =>
        (current ?? []).filter((account) => account.accountId !== accountId),
      );
      // Removing the primary promotes another account server-side, so refetch.
      await queryClient.invalidateQueries({ queryKey });
    },
  });

  return { ...query, addAccount, removeAccount, hasSession };
}
