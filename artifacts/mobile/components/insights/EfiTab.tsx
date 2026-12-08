import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { EfiBarChart } from '@/components/EfiBarChart';
import { useColors } from '@/hooks/useColors';
import type { InsightsProfile } from '@/hooks/useInsights';
import { useLocalization } from '@/localization';
import type { EfiDimensions, RiskIndicators } from '@/types/financialProfile';
import { insightsStyles } from './styles';

const EFI_DIMENSIONS: { key: string; field: keyof EfiDimensions }[] = [
  { key: 'insights.awareness', field: 'awareness' },
  { key: 'insights.confidence', field: 'confidence' },
  { key: 'insights.impulseControl', field: 'impulseControl' },
  { key: 'insights.stressManagement', field: 'stressMgmt' },
  { key: 'insights.planning', field: 'planning' },
];

type ScoreTier = 'low' | 'moderate' | 'high';

// Same bands the backend uses for questionnaire tiers: HIGH ≥70, MODERATE 45–69, LOW <45.
const scoreTier = (value: number): ScoreTier =>
  value >= 70 ? 'high' : value >= 45 ? 'moderate' : 'low';

const RISK_INDICATORS: {
  label: string;
  field: keyof RiskIndicators;
  higherIsBetter: boolean;
}[] = [
  { label: 'Anxiety Index', field: 'anxietyIndex', higherIsBetter: false },
  {
    label: 'Spending Trigger Index',
    field: 'spendingTriggerIndex',
    higherIsBetter: false,
  },
  {
    label: 'Emotional Stability',
    field: 'emotionalStability',
    higherIsBetter: true,
  },
];

export function EfiTab({ profile }: { profile: InsightsProfile }) {
  const colors = useColors();
  const { t, isRTL } = useLocalization();
  const textAlign = isRTL ? 'right' : 'left';
  const { scores } = profile;

  const computedAt = profile.data?.scoresComputedAt
    ? new Date(profile.data.scoresComputedAt)
    : null;
  const updatedLabel =
    computedAt && !Number.isNaN(computedAt.getTime())
      ? t('insights.scoresUpdated', {
          date: computedAt.toLocaleDateString(isRTL ? 'ar-EG' : 'en-EG', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          }),
        })
      : null;

  // The API sends only the scores it has computed, so each number is filtered out when absent.
  const efiDimensions = EFI_DIMENSIONS.map((dimension, index) => ({
    label: t(dimension.key).replace('\n', ' '),
    value: scores?.efi?.dimensions?.[dimension.field],
    color: [
      colors.indigo,
      colors.purple,
      colors.orange,
      colors.success,
      colors.warning,
    ][index],
  })).filter(
    (dimension): dimension is { label: string; value: number; color: string } =>
      Number.isFinite(dimension.value),
  );

  const riskIndicators = RISK_INDICATORS.map((indicator) => ({
    ...indicator,
    value: scores?.riskIndicators?.[indicator.field],
  })).filter(
    (
      indicator,
    ): indicator is (typeof RISK_INDICATORS)[number] & { value: number } =>
      Number.isFinite(indicator.value),
  );

  const placeholder = profile.isLoading ? (
    <ActivityIndicator
      color={colors.primary}
      style={insightsStyles.cardLoader}
    />
  ) : (
    <Text
      style={[
        insightsStyles.cardSub,
        { color: colors.mutedForeground, textAlign },
      ]}
    >
      {t('insights.scoresUnavailable')}
    </Text>
  );

  return (
    <>
      <View style={[insightsStyles.card, { backgroundColor: colors.card }]}>
        <Text
          style={[
            insightsStyles.cardTitle,
            { color: colors.foreground, textAlign },
          ]}
        >
          {t('insights.emotionalIntelligence')}
        </Text>
        <Text
          style={[
            insightsStyles.cardSub,
            { color: colors.mutedForeground, textAlign },
          ]}
        >
          {t('insights.dimensionsGlance')}
        </Text>
        {updatedLabel ? (
          <Text
            style={[
              insightsStyles.cardSub,
              { color: colors.mutedForeground, textAlign },
            ]}
          >
            {updatedLabel}
          </Text>
        ) : null}
        {efiDimensions?.length > 0 ? (
          <EfiBarChart
            title={t('insights.dimensionBreakdown')}
            outOfLabel={t('insights.outOf100')}
            dimensions={efiDimensions}
          />
        ) : (
          placeholder
        )}
      </View>

      <View style={[insightsStyles.card, { backgroundColor: colors.card }]}>
        <Text
          style={[
            insightsStyles.cardTitle,
            { color: colors.foreground, textAlign },
          ]}
        >
          {t('Risk Indicators')}
        </Text>
        {riskIndicators.length === 0
          ? placeholder
          : riskIndicators.map(({ value, ...indicator }) => {
              const tier = scoreTier(value);
              const isGood = indicator.higherIsBetter
                ? tier === 'high'
                : tier === 'low';
              const isBad = indicator.higherIsBetter
                ? tier === 'low'
                : tier === 'high';
              const color = isGood
                ? colors.success
                : isBad
                  ? colors.destructive
                  : colors.warning;
              return (
                <View
                  key={indicator.field}
                  style={[styles.riskRow, { borderColor: colors.border }]}
                >
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.riskLabel,
                        { color: colors.foreground, textAlign },
                      ]}
                    >
                      {t(indicator.label)}
                    </Text>
                    <Text
                      style={[
                        styles.riskDesc,
                        { color: colors.mutedForeground, textAlign },
                      ]}
                    >
                      {t(
                        `insights.risk.${indicator.higherIsBetter ? 'positive' : 'negative'}.${tier}`,
                      )}
                    </Text>
                  </View>
                  <Text style={[styles.riskValue, { color, textAlign }]}>
                    {value}
                  </Text>
                </View>
              );
            })}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  riskRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  riskLabel: { fontSize: 14, fontFamily: 'Inter_500Medium' },
  riskDesc: { fontSize: 12, fontFamily: 'Inter_400Regular', marginTop: 2 },
  riskValue: { fontSize: 22, fontFamily: 'Inter_700Bold' },
});
