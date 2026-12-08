import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import type { ForecastData, ForecastSource, MonthlyOverviewPoint } from '@/hooks/useForecast';
import { useLocalization } from '@/localization';
import { getCategoryDisplay } from '@/utils/categoryDisplay';
import { insightsStyles as shared } from './styles';

function SpendingBar({
  item,
  maxVal,
  monthLabel,
}: {
  item: MonthlyOverviewPoint;
  maxVal: number;
  monthLabel: string;
}) {
  const barH = 80;
  // A deficit has no bar to draw, so it reads as nothing saved that month.
  const savH = Math.round((Math.max(0, item.savings) / maxVal) * barH);
  const spH = Math.round((Math.max(0, item.spending) / maxVal) * barH);
  return (
    <View style={{ alignItems: 'center', gap: 4, opacity: item.forecast ? 0.55 : 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: barH }}>
        <View style={{ width: 8, height: savH, backgroundColor: '#22C55E', borderRadius: 2 }} />
        <View
          style={{ width: 8, height: spH, backgroundColor: '#2E3192', borderRadius: 2, opacity: 0.5 }}
        />
      </View>
      <Text style={{ fontSize: 10, color: '#64748B', fontFamily: 'Inter_400Regular' }}>
        {monthLabel}
      </Text>
    </View>
  );
}

/** Loading spinner / error + retry / empty text shown inside a card while its data isn't ready. */
function CardStatus({
  source,
  emptyText,
  errorText,
}: {
  source: ForecastSource<unknown>;
  emptyText: string;
  errorText: string;
}) {
  const colors = useColors();
  const { t, isRTL } = useLocalization();
  const textAlign = isRTL ? 'right' : 'left';

  if (source.isLoading) return <ActivityIndicator color={colors.primary} style={shared.cardLoader} />;
  if (source.isMissing) {
    return <Text style={[shared.cardSub, { color: colors.mutedForeground, textAlign }]}>{emptyText}</Text>;
  }
  return (
    <View style={styles.statusRow}>
      <Text style={[shared.cardSub, { flex: 1, marginBottom: 0, color: colors.mutedForeground, textAlign }]}>
        {errorText}
      </Text>
      <Pressable
        accessibilityRole="button"
        disabled={source.isFetching}
        onPress={source.retry}
        style={({ pressed }) => [
          shared.smallBtn,
          { backgroundColor: colors.secondary, opacity: pressed || source.isFetching ? 0.7 : 1 },
        ]}
      >
        <Text style={[shared.smallBtnText, { color: colors.primary }]}>{t('common.retry')}</Text>
      </Pressable>
    </View>
  );
}

export function ForecastTab({ forecast }: { forecast: ForecastData }) {
  const colors = useColors();
  const { t, isRTL } = useLocalization();
  const textAlign = isRTL ? 'right' : 'left';
  const locale = isRTL ? 'ar-EG' : 'en-EG';

  const overview = forecast.monthlyOverview.data;
  const estimates = forecast.categoryForecast.data;
  const maxBarVal = Math.max(
    1,
    ...(overview?.points ?? []).flatMap((d) => [Math.max(0, d.savings), Math.max(0, d.spending)]),
  );
  const hasForecastBar = (overview?.points ?? []).some((point) => point.forecast);
  const currency = overview?.currency ?? estimates?.currency ?? 'EGP';

  return (
    <>
      <View style={[shared.card, { backgroundColor: colors.card }]}>
        <Text style={[shared.cardTitle, { color: colors.foreground, textAlign }]}>
          {t('insights.monthlyOverview')}
        </Text>
        <Text style={[shared.cardSub, { color: colors.mutedForeground, textAlign }]}>
          {t('insights.savingsVsSpending', { currency })}
        </Text>
        {overview ? (
          <>
            <View style={styles.chartRow}>
              {overview.points.map((d) => (
                <SpendingBar
                  key={d.month.getTime()}
                  item={d}
                  maxVal={maxBarVal}
                  monthLabel={d.month.toLocaleDateString(locale, { month: 'short' })}
                />
              ))}
            </View>
            <View style={styles.legendRow}>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: '#22C55E' }]} />
                <Text style={[styles.legendText, { color: colors.mutedForeground, textAlign }]}>
                  {t('insights.savings')}
                </Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: '#2E3192', opacity: 0.5 }]} />
                <Text style={[styles.legendText, { color: colors.mutedForeground, textAlign }]}>
                  {t('insights.spending')}
                </Text>
              </View>
            </View>
            {hasForecastBar ? (
              <Text style={[styles.legendNote, { color: colors.mutedForeground }]}>
                {t('insights.forecastBarsNote')}
              </Text>
            ) : null}
          </>
        ) : (
          <CardStatus
            source={forecast.monthlyOverview}
            emptyText={t('insights.monthlyReview.empty')}
            errorText={t('insights.monthlyReview.loadError')}
          />
        )}
      </View>

      <View style={[shared.card, { backgroundColor: colors.card }]}>
        <Text style={[shared.cardTitle, { color: colors.foreground, textAlign }]}>
          {t('insights.categoryForecast.title')}
        </Text>
        <Text style={[shared.cardSub, { color: colors.mutedForeground, textAlign }]}>
          {t('insights.categoryForecast.note')}
        </Text>
        {estimates ? (
          estimates.rows.length > 0 ? (
            estimates.rows.map((row, index) => {
              const { label, icon, color } = getCategoryDisplay(row.category, index);
              return (
                <View key={row.category} style={styles.predRow}>
                  <View style={[styles.predIcon, { backgroundColor: color + '20' }]}>
                    <Feather name={icon as any} size={16} color={color} />
                  </View>
                  <Text style={[styles.predCat, { color: colors.foreground, textAlign }]}>{t(label)}</Text>
                  <Text style={[styles.predVal, { color: colors.mutedForeground, textAlign }]}>
                    {Math.round(row.predicted).toLocaleString()} {estimates.currency}
                  </Text>
                </View>
              );
            })
          ) : (
            <Text style={[shared.cardSub, { color: colors.mutedForeground, textAlign }]}>
              {t('insights.categoryForecast.pending')}
            </Text>
          )
        ) : (
          <CardStatus
            source={forecast.categoryForecast}
            emptyText={t('insights.categoryForecast.pending')}
            errorText={t('insights.categoryForecast.loadError')}
          />
        )}
      </View>

      <LinearGradient colors={['#2E3192', '#92278F']} style={styles.savingOpCard}>
        <Feather name="dollar-sign" size={24} color="rgba(255,255,255,0.8)" style={{ marginBottom: 8 }} />
        <Text style={[styles.savingOpTitle, { textAlign }]}>{t('insights.savingsOpportunity')}</Text>
        <Text style={[styles.savingOpText, { textAlign }]}>{t('insights.forecastTip')}</Text>
      </LinearGradient>
    </>
  );
}

const styles = StyleSheet.create({
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 8 },
  chartRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginTop: 16,
    marginBottom: 12,
  },
  legendRow: { flexDirection: 'row', gap: 16, justifyContent: 'center' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { fontSize: 12, fontFamily: 'Inter_400Regular' },
  legendNote: { fontSize: 11, fontFamily: 'Inter_400Regular', textAlign: 'center', marginTop: 8 },
  predRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    gap: 12,
  },
  predIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  predCat: { flex: 1, fontSize: 14, fontFamily: 'Inter_400Regular' },
  predVal: { fontSize: 13, fontFamily: 'Inter_500Medium' },
  savingOpCard: { borderRadius: 20, padding: 20 },
  savingOpTitle: {
    fontSize: 16,
    fontFamily: 'Inter_600SemiBold',
    color: '#FFFFFF',
    marginBottom: 8,
  },
  savingOpText: {
    fontSize: 14,
    fontFamily: 'Inter_400Regular',
    color: 'rgba(255,255,255,0.8)',
    lineHeight: 21,
  },
});
