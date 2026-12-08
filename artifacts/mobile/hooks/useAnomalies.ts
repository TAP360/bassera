import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';

import { useLocalization } from '@/localization';
import { useAuthStore } from '@/stores/authStore';
import { getCategoryDisplay } from '@/utils/categoryDisplay';
import { httpClient } from '@/utils/httpClient';
import type { AnomalousTransaction } from '@/types/transaction';

const ANOMALIES_PATH = '/v1/profile/consumer-apis/consumers/me/transactions/anomalies';
const ANOMALY_LIMIT = 10;

export type AnomalyRisk = 'high' | 'medium' | 'low';

/** `anomalyScore` is a 0–1 distance from the user's usual pattern. */
const riskOf = (score: number): AnomalyRisk =>
  score >= 0.8 ? 'high' : score >= 0.5 ? 'medium' : 'low';

export const ANOMALY_RISK_COLORS: Record<AnomalyRisk, string> = {
  high: '#EF4444',
  medium: '#F59E0B',
  low: '#22C55E',
};

/** One flagged transaction, ready to render. */
export interface Anomaly {
  id: string;
  /** Merchant, or the category when the feed has no merchant. */
  title: string;
  categoryLabel: string;
  /** Feather icon for the transaction's category. */
  icon: string;
  risk: AnomalyRisk;
  riskColor: string;
  /** 0–100, for the "x% unusual" line. */
  scorePct: number;
  amount: number;
  currency: string;
  /** Localized "10 Sep" style date. */
  date: string;
  note?: string;
  feeling?: string;
}

export const anomaliesQueryKey = (userId?: string, language?: string) =>
  ['profile', 'transactions', 'anomalies', userId ?? null, language ?? null] as const;

/** GET .../me/transactions/anomalies: transactions that stand out from the user's pattern. */
export function useAnomalies(enabled = true) {
  const userId = useAuthStore((state) => state.tokens?.userId);
  const sessionReady = useAuthStore((state) => state.sessionReady);
  const { t, isRTL, language } = useLocalization();
  const hasSession = !!userId && sessionReady;

  const query = useQuery({
    queryKey: anomaliesQueryKey(userId, language),
    enabled: enabled && hasSession,
    staleTime: 60_000,
    retry: 1,
    queryFn: async ({ signal }) => {
      const response = await httpClient.get<AnomalousTransaction[]>(ANOMALIES_PATH, {
        params: { limit: ANOMALY_LIMIT },
        signal,
      });
      return Array.isArray(response.data) ? response.data : [];
    },
  });

  const data = useMemo<Anomaly[]>(() => {
    const transactions = query.data ?? [];
    return transactions
      // `isAnomaly: false` would mean the detector cleared it since it was stored.
      .filter((transaction) => transaction?.id && transaction.isAnomaly !== false)
      .map((transaction, index) => {
        const display = getCategoryDisplay(transaction.category ?? 'other', index);
        const categoryLabel = t(display.label);
        const score = Math.min(Math.max(transaction.anomalyScore ?? 0, 0), 1);
        const risk = riskOf(score);
        const date = new Date(transaction.transactionDate);
        return {
          id: transaction.id,
          title:
            transaction.merchantName?.trim() ||
            transaction.description?.trim() ||
            categoryLabel ||
            t('Transaction'),
          categoryLabel,
          icon: display.icon,
          risk,
          riskColor: ANOMALY_RISK_COLORS[risk],
          scorePct: Math.round(score * 100),
          amount: transaction.amount,
          currency: transaction.currency,
          date: Number.isNaN(date.getTime())
            ? transaction.transactionDate
            : date.toLocaleDateString(isRTL ? 'ar-EG' : 'en-EG', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              }),
          note: transaction.note?.trim() || undefined,
          feeling: transaction.feeling?.trim() || undefined,
        };
      })
      // Most unusual first.
      .sort((a, b) => b.scorePct - a.scorePct);
  }, [query.data, t, isRTL]);

  return { ...query, data, hasSession };
}
