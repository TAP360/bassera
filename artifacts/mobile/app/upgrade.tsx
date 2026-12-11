import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { Redirect, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';

import {
  isPaymentRequiredError,
  localizedText,
  planColor,
  useChangePlan,
  usePlanCatalog,
} from '@/hooks/useSubscription';
import { featureFlags } from '@/constants/featureFlags';
import { useLocalization } from '@/localization';
import type { CatalogPlan } from '@/types/subscription';

const BADGES: Record<string, string> = {
  PREMIUM: 'Most Popular',
  PREMIUM_PLUS: 'All-Inclusive',
};

export default function UpgradeScreen() {
  if (!featureFlags.plans) return <Redirect href="/(tabs)/profile" />;
  return <PlansScreen />;
}

function PlansScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t, isRTL, language } = useLocalization();
  const catalog = usePlanCatalog();
  const changePlan = useChangePlan();
  const [selected, setSelected] = useState<string | null>(null);

  const topPad = Platform.OS === 'web' ? insets.top + 67 : insets.top;
  const botPad = Platform.OS === 'web' ? 24 : insets.bottom;

  const plans = [...(catalog.data?.plans ?? [])].sort(
    (a, b) => a.tier - b.tier,
  );
  const currentCode =
    catalog.data?.current?.code ??
    plans.find((p) => p.change === 'CURRENT')?.code;

  // Preselect the cheapest upgrade, or the current plan when already at the top.
  useEffect(() => {
    if (selected || plans.length === 0) return;
    const firstUpgrade = plans.find((p) => p.change === 'UPGRADE');
    setSelected(
      (firstUpgrade ?? plans.find((p) => p.code === currentCode) ?? plans[0])
        .code,
    );
  }, [plans, selected, currentCode]);

  const selectedPlan = plans.find((p) => p.code === selected);
  const nameOf = (plan: CatalogPlan) => localizedText(plan.name, language);
  const formatPrice = (plan: CatalogPlan) =>
    plan.price === 0
      ? t('profile.free')
      : `${plan.price.toLocaleString()} ${plan.currency}`;
  const periodOf = (plan: CatalogPlan) =>
    plan.period === 'MONTH' ? t('upgrade.perMonth') : '';

  const ctaLabel = (plan: CatalogPlan | undefined) => {
    if (!plan) return t('upgrade.title');
    if (plan.change === 'CURRENT') return t('upgrade.currentPlan');
    if (plan.change === 'UPGRADE')
      return t('upgrade.upgradeTo', { plan: nameOf(plan) });
    return t('upgrade.switchTo', { plan: nameOf(plan) });
  };

  const submit = (plan: CatalogPlan) => {
    changePlan.mutate(plan.code, {
      onSuccess: (result) => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        Alert.alert(
          t('upgrade.switched', {
            plan: localizedText(result.plan.name, language),
          }),
          undefined,
          [{ text: t('common.ok'), onPress: () => router.back() }],
        );
      },
      onError: (error) => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        Alert.alert(
          ctaLabel(plan),
          isPaymentRequiredError(error)
            ? t('upgrade.paymentRequired')
            : t('upgrade.changeFailed'),
        );
      },
    });
  };

  const handleSubscribe = () => {
    if (
      !selectedPlan ||
      selectedPlan.change === 'CURRENT' ||
      changePlan.isPending
    )
      return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const isDowngrade = selectedPlan.change === 'DOWNGRADE';
    Alert.alert(
      ctaLabel(selectedPlan),
      isDowngrade
        ? t('upgrade.confirmDowngrade', { plan: nameOf(selectedPlan) })
        : t('upgrade.confirmUpgrade', {
            plan: nameOf(selectedPlan),
            price: `${formatPrice(selectedPlan)}${periodOf(selectedPlan)}`,
          }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('upgrade.confirm'),
          style: isDowngrade ? 'destructive' : 'default',
          onPress: () => submit(selectedPlan),
        },
      ],
    );
  };

  const ctaDisabled =
    !selectedPlan || selectedPlan.change === 'CURRENT' || changePlan.isPending;

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: '#0B1026',
        direction: isRTL ? 'rtl' : 'ltr',
      }}
    >
      <LinearGradient
        colors={['#0B1026', '#1A0A30', '#0B1026']}
        style={[styles.header, { paddingTop: topPad + 12 }]}
      >
        <Pressable
          style={styles.closeBtn}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel={t('common.close')}
        >
          <Feather name="x" size={22} color="rgba(255,255,255,0.7)" />
        </Pressable>

        <LinearGradient
          colors={['#2E3192', '#92278F']}
          style={styles.crownCircle}
        >
          <Feather name="zap" size={28} color="#FFFFFF" />
        </LinearGradient>
        <Text style={styles.headerTitle}>{t('upgrade.title')}</Text>
        <Text style={styles.headerSub}>{t('upgrade.subtitle')}</Text>
      </LinearGradient>

      {catalog.isPending ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#F37021" />
        </View>
      ) : catalog.isError || plans.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.errorText}>{t('upgrade.loadFailed')}</Text>
          <Pressable
            onPress={() => catalog.refetch()}
            accessibilityRole="button"
          >
            <Text style={styles.retryText}>{t('common.retry')}</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={[styles.body, { paddingBottom: botPad + 100 }]}
          showsVerticalScrollIndicator={false}
        >
          {plans.map((plan) => {
            const color = planColor(plan.code);
            const isSelected = selected === plan.code;
            const isCurrent = plan.change === 'CURRENT';
            const badge = BADGES[plan.code];

            return (
              <Pressable
                key={plan.code}
                accessibilityRole="radio"
                accessibilityState={{ selected: isSelected }}
                style={[
                  styles.planCard,
                  {
                    borderColor: isSelected ? color : 'rgba(255,255,255,0.08)',
                  },
                  isSelected && { backgroundColor: color + '12' },
                ]}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setSelected(plan.code);
                }}
              >
                <View style={styles.planHeader}>
                  <View style={styles.planHeaderLeft}>
                    <View
                      style={[
                        styles.radio,
                        isSelected && { borderColor: color },
                      ]}
                    >
                      {isSelected && (
                        <View
                          style={[styles.radioDot, { backgroundColor: color }]}
                        />
                      )}
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={styles.planNameRow}>
                        <Text style={styles.planName}>{nameOf(plan)}</Text>
                        {badge && !isCurrent && (
                          <View
                            style={[
                              styles.planBadge,
                              {
                                backgroundColor: color + '25',
                                borderColor: color + '50',
                              },
                            ]}
                          >
                            <Text style={[styles.planBadgeText, { color }]}>
                              {t(badge)}
                            </Text>
                          </View>
                        )}
                        {isCurrent && (
                          <View
                            style={[
                              styles.planBadge,
                              {
                                backgroundColor: '#22C55E25',
                                borderColor: '#22C55E50',
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.planBadgeText,
                                { color: '#22C55E' },
                              ]}
                            >
                              {t('upgrade.current')}
                            </Text>
                          </View>
                        )}
                      </View>
                      <View style={styles.planPriceRow}>
                        {plan.price === 0 ? (
                          <Text style={[styles.planPrice, { color }]}>
                            {t('profile.free')}
                          </Text>
                        ) : (
                          <>
                            <Text style={[styles.planPrice, { color }]}>
                              {plan.price.toLocaleString()}
                            </Text>
                            <Text style={styles.planCurrency}>
                              {' '}
                              {plan.currency}
                            </Text>
                            <Text style={styles.planPeriod}>
                              {periodOf(plan)}
                            </Text>
                          </>
                        )}
                      </View>
                    </View>
                  </View>
                </View>

                <View style={styles.featureList}>
                  {plan.features.map((feature) => (
                    <View key={feature.en} style={styles.featureRow}>
                      <View
                        style={[
                          styles.featureCheck,
                          { backgroundColor: color + '20' },
                        ]}
                      >
                        <Feather name="check" size={11} color={color} />
                      </View>
                      <Text style={styles.featureText}>
                        {localizedText(feature, language)}
                      </Text>
                    </View>
                  ))}
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      <View
        style={[
          styles.footer,
          { paddingBottom: botPad + 12, backgroundColor: '#0B1026' },
        ]}
      >
        <Pressable
          onPress={handleSubscribe}
          disabled={ctaDisabled}
          accessibilityRole="button"
          accessibilityState={{
            disabled: ctaDisabled,
            busy: changePlan.isPending,
          }}
          style={[
            styles.ctaBtn,
            ctaDisabled && !changePlan.isPending && { opacity: 0.5 },
          ]}
        >
          <LinearGradient
            colors={['#2E3192', '#92278F', '#F37021']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.ctaGrad}
          >
            {changePlan.isPending ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <>
                <Text style={styles.ctaText}>{ctaLabel(selectedPlan)}</Text>
                {selectedPlan &&
                  selectedPlan.change !== 'CURRENT' &&
                  selectedPlan.price > 0 && (
                    <Text style={styles.ctaSub}>
                      {formatPrice(selectedPlan)}
                      {periodOf(selectedPlan)}
                    </Text>
                  )}
              </>
            )}
          </LinearGradient>
        </Pressable>
        <Text style={styles.terms}>{t('upgrade.terms')}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 20, paddingBottom: 24, alignItems: 'center' },
  closeBtn: {
    position: 'absolute',
    top: 0,
    right: 20,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  crownCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
    marginTop: 8,
    shadowColor: '#92278F',
    shadowOpacity: 0.4,
    shadowRadius: 16,
    elevation: 8,
  },
  headerTitle: {
    fontSize: 22,
    fontFamily: 'Inter_700Bold',
    color: '#FFFFFF',
    marginBottom: 8,
    textAlign: 'center',
  },
  headerSub: {
    fontSize: 14,
    fontFamily: 'Inter_400Regular',
    color: 'rgba(255,255,255,0.55)',
    textAlign: 'center',
    lineHeight: 20,
    paddingHorizontal: 16,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    padding: 32,
  },
  errorText: {
    fontSize: 15,
    fontFamily: 'Inter_500Medium',
    color: 'rgba(255,255,255,0.7)',
    textAlign: 'center',
  },
  retryText: {
    fontSize: 15,
    fontFamily: 'Inter_600SemiBold',
    color: '#F37021',
  },
  body: { padding: 16, gap: 12 },
  planCard: {
    borderRadius: 20,
    borderWidth: 1.5,
    padding: 18,
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  planHeader: { marginBottom: 14 },
  planHeaderLeft: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 3,
  },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  planNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
    flexWrap: 'wrap',
  },
  planName: { fontSize: 17, fontFamily: 'Inter_700Bold', color: '#FFFFFF' },
  planBadge: {
    borderRadius: 6,
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  planBadgeText: { fontSize: 11, fontFamily: 'Inter_600SemiBold' },
  planPriceRow: { flexDirection: 'row', alignItems: 'baseline' },
  planPrice: { fontSize: 26, fontFamily: 'Inter_700Bold' },
  planCurrency: {
    fontSize: 14,
    fontFamily: 'Inter_500Medium',
    color: 'rgba(255,255,255,0.6)',
  },
  planPeriod: {
    fontSize: 13,
    fontFamily: 'Inter_400Regular',
    color: 'rgba(255,255,255,0.4)',
  },
  featureList: { gap: 8 },
  featureRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  featureCheck: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureText: {
    fontSize: 13,
    fontFamily: 'Inter_400Regular',
    color: 'rgba(255,255,255,0.8)',
    flex: 1,
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.06)',
  },
  ctaBtn: { borderRadius: 16, overflow: 'hidden' },
  ctaGrad: {
    paddingVertical: 16,
    alignItems: 'center',
    gap: 2,
    minHeight: 56,
    justifyContent: 'center',
  },
  ctaText: { fontSize: 17, fontFamily: 'Inter_600SemiBold', color: '#FFFFFF' },
  ctaSub: {
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
    color: 'rgba(255,255,255,0.7)',
  },
  terms: {
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
    color: 'rgba(255,255,255,0.3)',
    textAlign: 'center',
  },
});
