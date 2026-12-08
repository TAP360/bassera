import { isAxiosError } from 'axios';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useLocalization } from '@/localization';
import { useAuthStore } from '@/stores/authStore';
import { httpClient } from '@/utils/httpClient';
import type { CategoryForecast, CategoryForecastMonth } from '@/types/categoryForecast';
import type { SavingSpendingForecast, SavingSpendingMonth } from '@/types/savingSpendingForecast';

const SAVING_SPENDING_PATH = '/v1/ai/transactions/forecaster/saving-and-spending/monthly';
const CATEGORY_FORECAST_PATH = '/v1/ai/transactions/forecaster/per-category';

// Language is part of both keys because responses are localized via Accept-Language.
export const forecastQueryKeys = {
  savingSpending: (userId: string | undefined, language?: string) =>
    ['ai', 'forecaster', 'saving-and-spending', userId ?? null, language ?? null] as const,
  categoryForecast: (userId: string | undefined, language?: string) =>
    ['ai', 'forecaster', 'per-category', userId ?? null, language ?? null] as const,
};

const is404 = (error: unknown) => isAxiosError(error) && error.response?.status === 404;

export interface CategoryForecastRow {
  category: string;
  predicted: number;
  /** Same category in the latest actual month before the forecast, when the backend includes one. */
  previous?: number;
}

/** The forecaster response reduced to what the UI renders. */
export interface CategoryForecastView {
  /** yyyy-MM */
  month: string;
  rows: CategoryForecastRow[];
  total: number;
  currency: string;
  generatedAt: string;
}

const readAmount = (row: CategoryForecastMonth | undefined, key: string) => {
  const value = row?.[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
};

/** Picks the forecast month row (and the latest actual before it) out of the free-form months[]. */
export function selectCategoryForecast(data: CategoryForecast): CategoryForecastView {
  const months = Array.isArray(data.months) ? data.months : [];
  const forecastRow =
    months.find((m) => m.month === data.forecast_month) ??
    [...months].reverse().find((m) => m.forecast === true) ??
    months[months.length - 1];
  const previousRow = forecastRow
    ? months
        .filter((m) => m.forecast !== true && m.month < forecastRow.month)
        .sort((a, b) => a.month.localeCompare(b.month))
        .pop()
    : undefined;

  const rows = (data.categories ?? [])
    .flatMap((category): CategoryForecastRow[] => {
      const predicted = readAmount(forecastRow, category);
      return predicted === undefined
        ? []
        : [{ category, predicted, previous: readAmount(previousRow, category) }];
    })
    .sort((a, b) => b.predicted - a.predicted);

  return {
    month: forecastRow?.month ?? data.forecast_month,
    rows,
    total: rows.reduce((sum, row) => sum + row.predicted, 0),
    currency: data.currency,
    generatedAt: data.generated_at,
  };
}

/** Per-source status, so each card can show its own loading / empty / error state. */
export interface ForecastSource<T> {
  data: T | undefined;
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  /** Backend answered 404: no summary for that month / forecaster hasn't run yet. */
  isMissing: boolean;
  retry: () => void;
}

const toSource = <TRaw, T>(
  query: UseQueryResult<TRaw>,
  hasSession: boolean,
  data: T | undefined,
): ForecastSource<T> => ({
  data,
  isLoading: query.isPending && hasSession && query.fetchStatus !== 'idle',
  isFetching: query.isFetching,
  isError: query.isError,
  isMissing: is404(query.error),
  retry: () => void query.refetch(),
});

export interface MonthlyOverviewPoint {
  /** First day of the month (local time). */
  month: Date;
  income: number;
  /** Can be negative: the backend reports a deficit as negative savings. */
  savings: number;
  spending: number;
  /** True for the predicted month, so the chart can mark it. */
  forecast: boolean;
}

export interface MonthlyOverview {
  points: MonthlyOverviewPoint[];
  currency?: string;
}

/** How many months the Monthly Overview chart shows (oldest → newest). */
const OVERVIEW_MONTHS = 6;

const amount = (value: number | null | undefined) =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;

/** "2026-10" → the 1st of that month in local time, so labels never shift a day. */
function monthToDate(month: string): Date | undefined {
  const match = /^(\d{4})-(\d{2})$/.exec(month ?? '');
  if (!match) return undefined;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, 1);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/** Oldest → newest, trimmed to the months the chart shows. */
export function selectMonthlyOverview(data: SavingSpendingForecast): MonthlyOverview {
  const months: SavingSpendingMonth[] = Array.isArray(data.months) ? data.months : [];
  const points = months
    .flatMap((row): MonthlyOverviewPoint[] => {
      const month = monthToDate(row?.month);
      if (!month) return [];
      const income = amount(row.income);
      const spending = amount(row.spending);
      return [
        {
          month,
          income,
          // The backend's own figure wins; it accounts for more than income − spending.
          savings:
            typeof row.savings === 'number' && Number.isFinite(row.savings)
              ? row.savings
              : income - spending,
          spending,
          forecast: row.forecast === true || row.month === data.forecast_month,
        },
      ];
    })
    .sort((a, b) => a.month.getTime() - b.month.getTime())
    .slice(-OVERVIEW_MONTHS);

  return { points, currency: data.currency };
}

/**
 * Everything the Insights → Forecast tab needs, in one call:
 * - GET /v1/ai/transactions/forecaster/saving-and-spending/monthly for the Monthly Overview chart
 * - GET /v1/ai/transactions/forecaster/per-category for next month's per-category forecast
 */
export function useForecast(enabled = true) {
  const userId = useAuthStore((state) => state.tokens?.userId);
  const sessionReady = useAuthStore((state) => state.sessionReady);
  const { language } = useLocalization();
  const hasSession = !!userId && sessionReady;
  const active = enabled && hasSession;

  const summaryQuery = useQuery<SavingSpendingForecast>({
    queryKey: forecastQueryKeys.savingSpending(userId, language),
    enabled: active,
    // The forecaster runs as a daily batch; no need to refetch often.
    staleTime: 5 * 60_000,
    retry: (failureCount, error) => !is404(error) && failureCount < 1,
    queryFn: async ({ signal }) => {
      const response = await httpClient.get<SavingSpendingForecast>(SAVING_SPENDING_PATH, { signal });
      return response.data;
    },
  });

  const forecastQuery = useQuery<CategoryForecast>({
    queryKey: forecastQueryKeys.categoryForecast(userId, language),
    enabled: active,
    // The forecaster runs as a daily batch; no need to refetch often.
    staleTime: 5 * 60_000,
    retry: (failureCount, error) => !is404(error) && failureCount < 1,
    queryFn: async ({ signal }) => {
      const response = await httpClient.get<CategoryForecast>(CATEGORY_FORECAST_PATH, { signal });
      return response.data;
    },
  });

  const forecastView = useMemo(
    () => (forecastQuery.data ? selectCategoryForecast(forecastQuery.data) : undefined),
    [forecastQuery.data],
  );

  const overviewView = useMemo(() => {
    if (!summaryQuery.data) return undefined;
    const view = selectMonthlyOverview(summaryQuery.data);
    // No months means the forecaster has nothing to show yet, same as a 404.
    return view.points.length > 0 ? { ...view, currency: view.currency ?? forecastView?.currency } : undefined;
  }, [summaryQuery.data, forecastView?.currency]);

  const monthlyOverview: ForecastSource<MonthlyOverview> = {
    ...toSource(summaryQuery, hasSession, overviewView),
    // An empty months[] is "nothing forecast yet" rather than an error.
    isMissing: is404(summaryQuery.error) || (summaryQuery.isSuccess && !overviewView),
  };

  const refetch = async () => {
    if (!active) return;
    await Promise.all([summaryQuery.refetch(), forecastQuery.refetch()]);
  };

  const categoryForecast = toSource(forecastQuery, hasSession, forecastView);

  return {
    monthlyOverview,
    categoryForecast,
    isLoading: monthlyOverview.isLoading || categoryForecast.isLoading,
    isFetching: monthlyOverview.isFetching || categoryForecast.isFetching,
    refetch,
  };
}

export type ForecastData = ReturnType<typeof useForecast>;
