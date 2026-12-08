import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";

import { getCategoryById, type CategoryCode } from "@/constants/categories";
import { useLocalization } from "@/localization";
import { useAuthStore } from "@/stores/authStore";
import { httpClient } from "@/utils/httpClient";
import type { ConsumerTransaction } from "@/types/transaction";

export interface RecentTransaction {
  id: string;
  title: string;
  category: string;
  /** Known API category code, when the stored category matches one. */
  categoryCode?: CategoryCode;
  amount: number;
  currency: string;
  date: string;
  /** Raw ISO date, for sorting and grouping. */
  transactionDate: string;
  type: "income" | "expense";
}

const RECENT_COUNT = 4;

export const recentTransactionsQueryKey = (userId?: string) =>
  ["identity", "consumer", "transactions", userId ?? null] as const;

function sortTime(transaction: ConsumerTransaction) {
  const time = new Date(transaction.transactionDate).getTime();
  return Number.isNaN(time) ? 0 : time;
}

/** Every transaction, newest first, mapped for display. Shares one cached request. */
export function useTransactions(enabled = true, limit?: number) {
  const tokens = useAuthStore((state) => state.tokens);
  const sessionReady = useAuthStore((state) => state.sessionReady);
  const { isRTL, t } = useLocalization();

  const toItem = useCallback(
    (transaction: ConsumerTransaction): RecentTransaction => {
      const transactionDate = new Date(transaction.transactionDate);
      // The API stores category codes (e.g. FOOD_DRINK); show the localized label instead.
      const knownCategory = transaction.category ? getCategoryById(transaction.category) : undefined;
      const categoryLabel = knownCategory ? t(knownCategory.label) : transaction.category;
      return {
        id: transaction.id,
        title:
          transaction.merchantName ||
          transaction.description ||
          categoryLabel ||
          t("Transaction"),
        category: categoryLabel || t("Other"),
        categoryCode: knownCategory?.code,
        amount: transaction.amount,
        currency: transaction.currency,
        date: Number.isNaN(transactionDate.getTime())
          ? transaction.transactionDate
          : transactionDate.toLocaleDateString(isRTL ? "ar-EG" : "en-EG", {
              day: "numeric",
              month: "short",
            }),
        transactionDate: transaction.transactionDate,
        type: transaction.amount >= 0 ? "income" : "expense",
      };
    },
    [isRTL, t],
  );

  const query = useQuery({
    queryKey: recentTransactionsQueryKey(tokens?.userId),
    enabled: enabled && !!tokens && sessionReady,
    staleTime: 30_000,
    retry: 1,
    queryFn: async ({ signal }) => {
      const response = await httpClient.get<ConsumerTransaction[]>(
        "/v1/profile/consumer-apis/consumers/me/transactions",
        { signal },
      );
      return response.data;
    },
  });

  const sorted = query.data
    ? [...query.data].sort((a, b) => sortTime(b) - sortTime(a))
    : undefined;
  const data = sorted?.slice(0, limit ?? sorted.length).map(toItem);

  return { ...query, data };
}

/** The latest few transactions for the Home screen. */
export function useRecentTransactions(enabled = true) {
  return useTransactions(enabled, RECENT_COUNT);
}
