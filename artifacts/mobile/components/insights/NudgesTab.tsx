import { Feather } from '@expo/vector-icons';
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { InsightAssistant } from '@/components/InsightAssistant';
import { useColors } from '@/hooks/useColors';
import type { InsightsNudges } from '@/hooks/useInsights';
import { useLocalization } from '@/localization';
import { insightsStyles } from './styles';

/** Smart Nudges from GET /v1/ai/transactions/nudges, coloured by the section each one came from. */
export function NudgesTab({ nudges }: { nudges: InsightsNudges }) {
  const colors = useColors();
  const { t, isRTL } = useLocalization();
  const textAlign = isRTL ? 'right' : 'left';

  const header = (
    <View style={[insightsStyles.card, { backgroundColor: colors.card }]}>
      <Text style={[insightsStyles.cardTitle, { color: colors.foreground, textAlign }]}>
        {t('profile.smartNudges')}
      </Text>
      <Text style={[insightsStyles.cardSub, { color: colors.mutedForeground, textAlign }]}>
        {t(nudges.enabled ? 'insights.nudgesSubtitle' : 'insights.nudgesDisabled')}
      </Text>
    </View>
  );

  if (!nudges.enabled) return header;

  return (
    <>
      {header}
      {nudges.isLoading ? (
        <ActivityIndicator color={colors.primary} style={insightsStyles.cardLoader} />
      ) : nudges.isError && nudges.data.length === 0 ? (
        <View style={[insightsStyles.card, { backgroundColor: colors.card }]}>
          <Text style={[insightsStyles.cardSub, { color: colors.foreground, textAlign }]}>
            {t('home.nudgesLoadError')}
          </Text>
          <Pressable
            accessibilityRole="button"
            disabled={nudges.isFetching}
            onPress={nudges.retry}
          >
            <Text style={[styles.retry, { color: colors.primary, textAlign }]}>
              {t('common.retry')}
            </Text>
          </Pressable>
        </View>
      ) : nudges.data.length === 0 ? (
        <View style={[insightsStyles.card, { backgroundColor: colors.card }]}>
          <Text style={[insightsStyles.cardSub, { color: colors.mutedForeground, textAlign }]}>
            {t('home.noNudges')}
          </Text>
        </View>
      ) : (
        nudges.data.map((nudge) => {
          const color = colors[nudge.colorToken];
          const title = t(nudge.titleKey);
          return (
            <View
              key={nudge.id}
              style={[
                styles.nudgeCard,
                { backgroundColor: colors.card, borderLeftColor: color },
              ]}
            >
              <View style={[styles.nudgeIcon, { backgroundColor: color + '20' }]}>
                <Feather name={nudge.icon} size={18} color={color} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.nudgeTitle, { color, textAlign }]}>{title}</Text>
                <Text style={[styles.nudgeText, { color: colors.foreground, textAlign }]}>
                  {nudge.message}
                </Text>
                <InsightAssistant
                  kind="nudge"
                  id={nudge.id}
                  title={title}
                  description={nudge.message}
                />
              </View>
            </View>
          );
        })
      )}
    </>
  );
}

const styles = StyleSheet.create({
  nudgeCard: {
    borderRadius: 16,
    padding: 16,
    flexDirection: 'row',
    gap: 12,
    borderLeftWidth: 3,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
  },
  nudgeIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nudgeTitle: { fontSize: 14, fontFamily: 'Inter_600SemiBold', marginBottom: 4 },
  nudgeText: { fontSize: 13, fontFamily: 'Inter_400Regular', lineHeight: 18 },
  retry: { fontSize: 13, fontFamily: 'Inter_600SemiBold', marginTop: 8 },
});
