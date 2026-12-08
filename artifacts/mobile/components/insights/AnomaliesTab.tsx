import AsyncStorage from '@react-native-async-storage/async-storage';
import { Feather } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { InsightAssistant } from '@/components/InsightAssistant';
import { useColors } from '@/hooks/useColors';
import type { Anomaly } from '@/hooks/useAnomalies';
import type { InsightsAnomalies } from '@/hooks/useInsights';
import { useLocalization } from '@/localization';
import { insightsStyles } from './styles';

/** Transactions the user marked as expected. Device-only: the API is not told. */
const TRUSTED_ANOMALIES_KEY = '@bassera_trusted_anomalies_v1';

async function readTrustedIds(): Promise<string[]> {
  const raw = await AsyncStorage.getItem(TRUSTED_ANOMALIES_KEY);
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
}

export function AnomaliesTab({ anomalies }: { anomalies: InsightsAnomalies }) {
  const colors = useColors();
  const { t, isRTL } = useLocalization();
  const textAlign = isRTL ? 'right' : 'left';

  const [trustedIds, setTrustedIds] = useState<string[]>([]);
  const [pendingTrustedIds, setPendingTrustedIds] = useState<string[]>([]);
  const [trustLoaded, setTrustLoaded] = useState(false);
  const [trustError, setTrustError] = useState(false);
  const [savingTrustId, setSavingTrustId] = useState<string | null>(null);
  const trustTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    let active = true;
    const timers = trustTimers.current;
    readTrustedIds()
      .then((ids) => {
        if (active) setTrustedIds(ids);
      })
      .catch(() => {
        if (active) setTrustError(true);
      })
      .finally(() => {
        if (active) setTrustLoaded(true);
      });
    return () => {
      active = false;
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const saveTrustedIds = async (ids: string[]) => {
    await AsyncStorage.setItem(TRUSTED_ANOMALIES_KEY, JSON.stringify(ids));
  };

  const trustAnomaly = async (id: string) => {
    if (savingTrustId || trustError || trustedIds.includes(id)) return;
    setSavingTrustId(id);
    try {
      const next = [...trustedIds, id];
      await saveTrustedIds(next);
      setTrustedIds(next);
      setPendingTrustedIds((previous) => [...previous, id]);
      // The card stays visible briefly so the choice can be undone.
      const timer = setTimeout(() => {
        setPendingTrustedIds((previous) => previous.filter((value) => value !== id));
        trustTimers.current.delete(id);
      }, 5000);
      trustTimers.current.set(id, timer);
    } catch {
      setTrustError(true);
    } finally {
      setSavingTrustId(null);
    }
  };

  const undoTrust = async (id: string) => {
    if (savingTrustId) return;
    setSavingTrustId(id);
    try {
      const next = trustedIds.filter((value) => value !== id);
      await saveTrustedIds(next);
      const timer = trustTimers.current.get(id);
      if (timer) clearTimeout(timer);
      trustTimers.current.delete(id);
      setTrustedIds(next);
      setPendingTrustedIds((previous) => previous.filter((value) => value !== id));
    } catch {
      setTrustError(true);
    } finally {
      setSavingTrustId(null);
    }
  };

  const visible = anomalies.data.filter(
    (anomaly) => !trustedIds.includes(anomaly.id) || pendingTrustedIds.includes(anomaly.id),
  );
  const describe = (anomaly: Anomaly) =>
    [
      t('insights.anomalyScoreLine', {
        percent: anomaly.scorePct,
        risk: t(`insights.anomalyRisk.${anomaly.risk}`),
      }),
      anomaly.note,
    ]
      .filter(Boolean)
      .join(' · ');

  return (
    <>
      <View style={[insightsStyles.card, { backgroundColor: colors.card }]}>
        <Text style={[insightsStyles.cardTitle, { color: colors.foreground, textAlign }]}>
          {t('insights.anomalies')}
        </Text>
        <Text style={[insightsStyles.cardSub, { color: colors.mutedForeground, textAlign }]}>
          {t('insights.anomaliesSubtitle')}
        </Text>
        {trustError ? (
          <Text style={[insightsStyles.cardSub, { color: colors.destructive, textAlign }]}>
            {t('insights.trustStorageError')}
          </Text>
        ) : null}
      </View>

      {anomalies.isLoading || !trustLoaded ? (
        <ActivityIndicator color={colors.primary} style={insightsStyles.cardLoader} />
      ) : anomalies.isError && anomalies.data.length === 0 ? (
        <View style={[insightsStyles.card, { backgroundColor: colors.card }]}>
          <Text style={[insightsStyles.cardSub, { color: colors.foreground, textAlign }]}>
            {t('insights.anomaliesLoadError')}
          </Text>
          <Pressable
            accessibilityRole="button"
            testID="insights-anomalies-retry"
            disabled={anomalies.isFetching}
            onPress={anomalies.retry}
          >
            <Text style={[styles.retry, { color: colors.primary, textAlign }]}>
              {t('common.retry')}
            </Text>
          </Pressable>
        </View>
      ) : visible.length === 0 ? (
        <View style={[insightsStyles.card, { backgroundColor: colors.card }]}>
          <Text style={[insightsStyles.cardSub, { color: colors.mutedForeground, textAlign }]}>
            {t('insights.noAnomalies')}
          </Text>
        </View>
      ) : (
        visible.map((anomaly) => {
          const isPending = pendingTrustedIds.includes(anomaly.id);
          const description = describe(anomaly);
          return (
            <View key={anomaly.id} style={[styles.anomalyCard, { backgroundColor: colors.card }]}>
              <View style={styles.anomalyHeader}>
                <View style={[styles.anomalyIcon, { backgroundColor: anomaly.riskColor + '20' }]}>
                  <Feather name={anomaly.icon as never} size={18} color={anomaly.riskColor} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text
                    style={[styles.anomalyTitle, { color: colors.foreground, textAlign }]}
                    numberOfLines={1}
                  >
                    {anomaly.title}
                  </Text>
                  <Text style={[styles.anomalyDesc, { color: colors.mutedForeground, textAlign }]}>
                    {anomaly.categoryLabel} · {anomaly.date}
                  </Text>
                </View>
                <View style={styles.anomalyAmountBlock}>
                  <Text style={[styles.anomalyAmount, { color: colors.foreground, textAlign }]}>
                    {anomaly.amount.toLocaleString(isRTL ? 'ar-EG' : 'en-EG')} {anomaly.currency}
                  </Text>
                  <Text style={[styles.anomalyRisk, { color: anomaly.riskColor, textAlign }]}>
                    {t(`insights.anomalyRisk.${anomaly.risk}`)}
                  </Text>
                </View>
              </View>
              <Text style={[styles.anomalyDesc, { color: colors.mutedForeground, textAlign }]}>
                {description}
              </Text>
              <InsightAssistant
                kind="anomaly"
                id={anomaly.id}
                title={anomaly.title}
                description={description}
              />
              <View style={styles.anomalyFooter}>
                {isPending ? (
                  <Text style={[styles.pendingText, { color: colors.mutedForeground, textAlign }]}>
                    {t('insights.hidingSoon')}
                  </Text>
                ) : (
                  <View style={{ flex: 1 }} />
                )}
                <Pressable
                  accessibilityRole="button"
                  testID={`trust-anomaly-${anomaly.id}`}
                  disabled={!!savingTrustId || trustError}
                  onPress={() => {
                    if (isPending) void undoTrust(anomaly.id);
                    else void trustAnomaly(anomaly.id);
                  }}
                  style={({ pressed }) => [
                    insightsStyles.smallBtn,
                    { backgroundColor: colors.secondary, opacity: pressed ? 0.7 : 1 },
                  ]}
                >
                  <Feather
                    name={isPending ? 'rotate-ccw' : 'check-circle'}
                    size={14}
                    color={colors.primary}
                  />
                  <Text style={[insightsStyles.smallBtnText, { color: colors.primary, textAlign }]}>
                    {isPending ? t('insights.undo') : t('insights.trustThis')}
                  </Text>
                </Pressable>
              </View>
            </View>
          );
        })
      )}
    </>
  );
}

const styles = StyleSheet.create({
  anomalyCard: {
    borderRadius: 16,
    padding: 16,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
  },
  anomalyHeader: { flexDirection: 'row', gap: 12, marginBottom: 12 },
  anomalyIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  anomalyTitle: { fontSize: 14, fontFamily: 'Inter_600SemiBold', marginBottom: 4 },
  anomalyDesc: { fontSize: 13, fontFamily: 'Inter_400Regular', lineHeight: 18 },
  anomalyAmountBlock: { alignItems: 'flex-end' },
  anomalyAmount: { fontSize: 14, fontFamily: 'Inter_600SemiBold' },
  anomalyRisk: { fontSize: 11, fontFamily: 'Inter_500Medium', marginTop: 2 },
  anomalyFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
  },
  pendingText: { fontSize: 11, fontFamily: 'Inter_400Regular', flex: 1 },
  retry: { fontSize: 13, fontFamily: 'Inter_600SemiBold', marginTop: 8 },
});
