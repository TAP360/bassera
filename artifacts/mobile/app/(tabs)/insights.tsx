import React, { useState } from 'react';
import { Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { ForecastCoachWidget } from '@/components/ForecastCoachWidget';
import { AnomaliesTab } from '@/components/insights/AnomaliesTab';
import { EfiTab } from '@/components/insights/EfiTab';
import { ForecastTab } from '@/components/insights/ForecastTab';
import { InsightsHeader } from '@/components/insights/InsightsHeader';
import { NudgesTab } from '@/components/insights/NudgesTab';
import { useColors } from '@/hooks/useColors';
import { useInsights, type InsightsTabKey } from '@/hooks/useInsights';
import { useLocalization } from '@/localization';

const initialTab = (section?: string): InsightsTabKey =>
  section === 'forecast' || section === 'nudges' || section === 'anomalies' ? section : 'efi';

export default function InsightsScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t, isRTL } = useLocalization();
  const { section, coach } = useLocalSearchParams<{ section?: string; coach?: string }>();

  const [activeTab, setActiveTab] = useState<InsightsTabKey>(() => initialTab(section));
  const [refreshing, setRefreshing] = useState(false);
  const insights = useInsights(activeTab);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await insights.refetch();
    } finally {
      setRefreshing(false);
    }
  };

  const topPad = Platform.OS === 'web' ? insets.top + 67 : insets.top;
  const bottomPad = insets.bottom + (Platform.OS === 'android' ? 96 : 60);
  const direction = isRTL ? 'rtl' : 'ltr';

  const tabs: { key: InsightsTabKey; label: string }[] = [
    { key: 'efi', label: 'EFI' },
    { key: 'forecast', label: t('insights.forecast') },
    { key: 'nudges', label: t('insights.nudges') },
    { key: 'anomalies', label: t('insights.anomalies') },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, direction }}>
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.background, direction }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: bottomPad }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            tintColor={colors.primary}
          />
        }
      >
                <InsightsHeader profile={insights.profile} topPad={topPad} />
        <View style={styles.tabBar}>
          {tabs.map((tab) => (
            <Pressable
              key={tab.key}
              testID={`insights-tab-${tab.key}`}
              style={[styles.tab, activeTab === tab.key && styles.tabActive]}
              onPress={() => setActiveTab(tab.key)}
            >
              <Text
                style={[
                  styles.tabText,
                  { color: activeTab === tab.key ? '#2E3192' : colors.mutedForeground },
                ]}
              >
                {tab.label}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.body}>
          {activeTab === 'efi' && <EfiTab profile={insights.profile} />}
          {activeTab === 'forecast' && <ForecastTab forecast={insights.forecast} />}
          {activeTab === 'nudges' && <NudgesTab nudges={insights.nudges} />}
          {activeTab === 'anomalies' && <AnomaliesTab anomalies={insights.anomalies} />}
        </View>
      </ScrollView>

      {activeTab === 'forecast' ? (
        <ForecastCoachWidget
          initialOpen={coach === 'open'}
          onContinue={(question) =>
            router.navigate({
              pathname: '/(tabs)/coach',
              params: {
                forecastQuestion: question ?? 'intro',
                forecastRequest: `${Date.now()}-${Math.random()}`,
              },
            })
          }
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 4,
    gap: 4,
  },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 10 },
  tabActive: { backgroundColor: '#2E319215' },
  tabText: { fontSize: 13, fontFamily: 'Inter_500Medium' },
  body: { padding: 16, gap: 12 },
});
