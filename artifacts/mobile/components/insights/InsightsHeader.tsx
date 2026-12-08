import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { CircularProgress } from '@/components/CircularProgress';
import { useColors } from '@/hooks/useColors';
import type { InsightsProfile } from '@/hooks/useInsights';
import { useLocalization } from '@/localization';
import { finiteScore, formatDelta } from '@/utils/scores';
import { insightsStyles } from './styles';

function HeaderScore({
  score,
  delta,
  label,
  size,
  gradient,
  loading,
  deltaLabel,
}: {
  score?: number | null;
  delta?: number | null;
  label: string;
  size: number;
  gradient: string[];
  loading: boolean;
  deltaLabel: (value: string) => string;
}) {
  // The API omits scores it has not computed, so only real numbers reach the gauges.
  const value = finiteScore(score);
  const change = finiteScore(delta);

  return (
    <View style={styles.headerScoreCard}>
      {value !== undefined ? (
        <CircularProgress
          value={value}
          size={size}
          strokeWidth={7}
          colors={gradient}
          valueColor="#FFFFFF"
          trackColor="rgba(255,255,255,0.15)"
        />
      ) : (
        <View
          style={[
            styles.headerScorePlaceholder,
            { width: size, height: size, borderRadius: size / 2 },
          ]}
        >
          {loading ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.headerScorePlaceholderText}>—</Text>
          )}
        </View>
      )}
      <Text style={styles.headerScoreLabel}>{label}</Text>
      {change !== undefined ? (
        <Text
          style={[
            styles.headerScoreDelta,
            { color: change > 0 ? '#4ADE80' : change < 0 ? '#F87171' : 'rgba(255,255,255,0.55)' },
          ]}
        >
          {deltaLabel(formatDelta(change))}
        </Text>
      ) : null}
    </View>
  );
}

/** Gradient header with the three headline scores, plus the scores error banner. */
export function InsightsHeader({ profile, topPad }: { profile: InsightsProfile; topPad: number }) {
  const colors = useColors();
  const { t, isRTL } = useLocalization();
  const { width } = useWindowDimensions();
  const textAlign = isRTL ? 'right' : 'left';
  const summarySize = width < 360 ? 66 : 80;
  const { scores } = profile;
  const deltaLabel = (value: string) => t('insights.scoreChange', { value });

  return (
    <>
      <LinearGradient
        colors={['#0B1026', '#1A1040', '#2E3192']}
        style={[styles.header, { paddingTop: topPad + 16 }]}
      >
        <Text style={[styles.headerTitle, { textAlign }]}>{t('insights.title')}</Text>
        <Text style={[styles.headerSub, { textAlign }]}>{t('insights.subtitle')}</Text>

        <View style={styles.scoreRow}>
          <HeaderScore
            score={scores?.efi?.score}
            delta={scores?.efi?.delta30d}
            label={t('insights.efi')}
            size={summarySize}
            gradient={['#92278F', '#F37021', '#F37021']}
            loading={profile.isLoading}
            deltaLabel={deltaLabel}
          />
          <HeaderScore
            score={scores?.wellness?.score}
            delta={scores?.wellness?.delta30d}
            label={t('home.wellnessScore')}
            size={summarySize}
            gradient={['#2E3192', '#92278F', '#92278F']}
            loading={profile.isLoading}
            deltaLabel={deltaLabel}
          />
          <HeaderScore
            score={scores?.confidence?.score}
            delta={scores?.confidence?.delta30d}
            label={t('insights.confidence')}
            size={summarySize}
            gradient={['#22C55E', '#2E3192', '#2E3192']}
            loading={profile.isLoading}
            deltaLabel={deltaLabel}
          />
        </View>
      </LinearGradient>

      {profile.isError && !scores ? (
        <View style={[insightsStyles.card, styles.errorCard, { backgroundColor: colors.card }]}>
          <Feather name="alert-circle" size={18} color={colors.destructive} />
          <Text style={[insightsStyles.cardSub, { flex: 1, marginBottom: 0, color: colors.foreground, textAlign }]}>
            {profile.isMissing ? t('insights.profileMissing') : t('insights.loadError')}
          </Text>
          {!profile.isMissing ? (
            <Pressable
              accessibilityRole="button"
              testID="insights-scores-retry"
              disabled={profile.isFetching}
              onPress={profile.retry}
              style={({ pressed }) => [
                insightsStyles.smallBtn,
                { backgroundColor: colors.secondary, opacity: pressed || profile.isFetching ? 0.7 : 1 },
              ]}
            >
              <Text style={[insightsStyles.smallBtnText, { color: colors.primary }]}>
                {t('common.retry')}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 20, paddingBottom: 24 },
  headerTitle: { fontSize: 24, fontFamily: 'Inter_700Bold', color: '#FFFFFF' },
  headerSub: {
    fontSize: 13,
    fontFamily: 'Inter_400Regular',
    color: 'rgba(255,255,255,0.55)',
    marginTop: 4,
    marginBottom: 20,
  },
  scoreRow: { flexDirection: 'row', justifyContent: 'space-between' },
  headerScoreCard: { alignItems: 'center', gap: 8, width: '32%' },
  headerScoreLabel: {
    fontSize: 12,
    fontFamily: 'Inter_500Medium',
    color: 'rgba(255,255,255,0.65)',
    textAlign: 'center',
  },
  headerScoreDelta: {
    fontSize: 11,
    fontFamily: 'Inter_500Medium',
    textAlign: 'center',
    marginTop: -4,
  },
  headerScorePlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 7,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  headerScorePlaceholderText: {
    fontSize: 18,
    fontFamily: 'Inter_700Bold',
    color: 'rgba(255,255,255,0.65)',
  },
  errorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 16,
    marginTop: 12,
  },
});
