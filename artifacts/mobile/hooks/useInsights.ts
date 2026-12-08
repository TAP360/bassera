import { useCallback } from 'react';

import { useAnomalies } from '@/hooks/useAnomalies';
import { useFinancialProfile } from '@/hooks/useFinancialProfile';
import { useForecast } from '@/hooks/useForecast';
import { useNudges } from '@/hooks/useNudges';
import { useProfile } from '@/hooks/useProfile';

export type InsightsTabKey = 'efi' | 'forecast' | 'nudges' | 'anomalies';

/**
 * All React Query calls the Insights screen needs, in one place:
 * - financial profile (header scores + EFI tab) — always on
 * - monthly saving/spending + per-category forecast — only while the Forecast tab is open
 * - smart nudges — only while the Nudges tab is open, and only if the user wants them
 * - flagged transactions — only while the Anomalies tab is open
 */
export function useInsights(activeTab: InsightsTabKey) {
  const { profile: consumerProfile } = useProfile();
  const financialProfile = useFinancialProfile();
  const forecast = useForecast(activeTab === 'forecast');
  const smartNudgesEnabled = consumerProfile.smartNudges;
  const nudgesQuery = useNudges(activeTab === 'nudges' && smartNudgesEnabled);

  const anomaliesQuery = useAnomalies(activeTab === 'anomalies');

  const anomalies = {
    data: anomaliesQuery.data,
    isLoading: anomaliesQuery.isPending && anomaliesQuery.hasSession,
    isError: anomaliesQuery.isError,
    isFetching: anomaliesQuery.isFetching,
    retry: () => void anomaliesQuery.refetch(),
  };

  const nudges = {
    data: nudgesQuery.data ?? [],
    isLoading: nudgesQuery.isPending && nudgesQuery.hasSession && smartNudgesEnabled,
    isError: nudgesQuery.isError,
    isFetching: nudgesQuery.isFetching,
    /** False when the user turned Smart Nudges off in their profile. */
    enabled: smartNudgesEnabled,
    retry: () => void nudgesQuery.refetch(),
  };

  const profile = {
    data: financialProfile.data,
    scores: financialProfile.data?.scores ?? undefined,
    isLoading: financialProfile.isPending && financialProfile.hasSession,
    isFetching: financialProfile.isFetching,
    isError: financialProfile.isError,
    /** 404: the user hasn't completed their financial profile yet. */
    isMissing: financialProfile.isFinancialProfileMissing,
    retry: () => void financialProfile.refetch(),
  };

  const { refetch: refetchProfile } = financialProfile;
  const { refetch: refetchForecast } = forecast;
  const { refetch: refetchNudges } = nudgesQuery;
  const { refetch: refetchAnomalies } = anomaliesQuery;
  const refetch = useCallback(async () => {
    // Every refetch but the profile's is a no-op when its tab isn't active.
    await Promise.all([refetchProfile(), refetchForecast(), refetchNudges(), refetchAnomalies()]);
  }, [refetchProfile, refetchForecast, refetchNudges, refetchAnomalies]);

  return { profile, forecast, nudges, anomalies, refetch };
}

export type InsightsData = ReturnType<typeof useInsights>;
export type InsightsProfile = InsightsData['profile'];
export type InsightsNudges = InsightsData['nudges'];
export type InsightsAnomalies = InsightsData['anomalies'];
