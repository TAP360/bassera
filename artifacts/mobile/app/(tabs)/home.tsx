import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';

import { CircularProgress } from '@/components/CircularProgress';
import { AddExpenseModal } from '@/components/AddExpenseModal';
import { AddReceiptModal } from '@/components/AddReceiptModal';
import { AddVoiceExpenseModal } from '@/components/AddVoiceExpenseModal';
import { TransactionRow } from '@/components/TransactionRow';
import { useAvatar } from '@/hooks/useAvatar';
import { useProfile } from '@/hooks/useProfile';
import { useAppStore, type MoodType } from '@/stores/appStore';
import { useColors } from '@/hooks/useColors';
import { useLocalization } from '@/localization';
import { useConsumerSession } from '@/hooks/useConsumerSession';
import { useRecentTransactions } from '@/hooks/useRecentTransactions';
import { useAuthStore } from '@/stores/authStore';
import { useFinancialProfile } from '@/hooks/useFinancialProfile';
import { useUpdateMood } from '@/hooks/useUpdateMood';
import { useUnreadNotificationCount } from '@/hooks/useNotifications';
import { useNudges } from '@/hooks/useNudges';
import { finiteScore, formatDelta } from '@/utils/scores';

const MOODS: { type: MoodType; icon: string; label: string }[] = [
  { type: 'great', icon: '😄', label: 'Great' },
  { type: 'good', icon: '🙂', label: 'Good' },
  { type: 'neutral', icon: '😐', label: 'Okay' },
  { type: 'stressed', icon: '😰', label: 'Stressed' },
  { type: 'anxious', icon: '😟', label: 'Anxious' },
];

const API_MOOD_TO_APP: Partial<Record<string, MoodType>> = {
  GREAT: 'great',
  GOOD: 'good',
  NEUTRAL: 'neutral',
  OKAY: 'neutral',
  STRESSED: 'stressed',
  ANXIOUS: 'anxious',
};

/** A score gauge that falls back to a spinner or a dash when the API has no number yet. */
function ScoreGauge({
  value,
  loading,
  size,
  strokeWidth,
  label,
  gradient,
  valueColor,
  trackColor,
  mutedColor,
}: {
  value?: number;
  loading: boolean;
  size: number;
  strokeWidth: number;
  label?: string;
  gradient?: string[];
  valueColor: string;
  trackColor: string;
  mutedColor: string;
}) {
  if (value !== undefined) {
    return (
      <CircularProgress
        value={value}
        size={size}
        strokeWidth={strokeWidth}
        label={label}
        colors={gradient}
        valueColor={valueColor}
        trackColor={trackColor}
      />
    );
  }
  return (
    <View
      style={[
        styles.scorePlaceholder,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderColor: trackColor,
          borderWidth: strokeWidth / 2,
        },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={mutedColor} />
      ) : (
        <Text style={[styles.scorePlaceholderText, { color: mutedColor }]}>
          —
        </Text>
      )}
    </View>
  );
}

export default function HomeScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const router = useRouter();
  const { profile } = useProfile();
  const avatar = useAvatar();
  const storedMood = useAppStore((state) => state.mood);
  const setMood = useAppStore((state) => state.setMood);
  const hasOnboarded = useAppStore((state) => state.hasOnboarded);
  const { isAuthenticated } = useConsumerSession();
  const recentTransactionsQuery = useRecentTransactions(isAuthenticated);
  const financialProfileQuery = useFinancialProfile();
  const nudgesQuery = useNudges(isAuthenticated && profile.smartNudges);
  const moodMutation = useUpdateMood();
  const serverMood = financialProfileQuery.data?.engagement?.moodToday?.mood;
  const mood =
    (serverMood ? API_MOOD_TO_APP[serverMood.toUpperCase()] : undefined) ??
    storedMood;
  const surveyPending = useAuthStore((state) => state.surveyPending);
  const { t, isRTL } = useLocalization();
  const unreadNotifications = useUnreadNotificationCount();
  const textAlign = isRTL ? 'right' : 'left';
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const [showAddExpense, setShowAddExpense] = useState(false);
  const [showAddReceipt, setShowAddReceipt] = useState(false);
  const [showAddVoice, setShowAddVoice] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle('light');
      return () => setStatusBarStyle('auto');
    }, []),
  );

  const updateMood = (nextMood: MoodType) => {
    if (mood === nextMood || moodMutation.isPending) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (!moodMutation.hasSession) {
      setMood(nextMood);
      return;
    }

    moodMutation.mutate(nextMood, {
      onSuccess: () => setMood(nextMood),
    });
  };

  useEffect(() => {
    if (
      (!hasOnboarded && !isAuthenticated) ||
      (isAuthenticated && surveyPending)
    ) {
      router.replace('/onboarding');
      return;
    }
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 500,
      useNativeDriver: true,
    }).start();
  }, [hasOnboarded, isAuthenticated, surveyPending]);

  const topPad = Platform.OS === 'web' ? insets.top + 67 : insets.top;

  const hour = new Date().getHours();
  const greeting =
    hour < 12
      ? t('home.goodMorning')
      : hour < 17
        ? t('home.goodAfternoon')
        : t('home.goodEvening');
  // Full names run to four words here, which wrapped the greeting and pushed the
  // bell and avatar off screen. Longer names are greeted by their first name;
  // one- and two-word names stay whole, so the "Bassera member" placeholder reads right.
  const nameParts = profile.name.trim().split(/\s+/).filter(Boolean);
  const greetingName =
    nameParts.length > 2
      ? nameParts[0]
      : profile?.name?.trim() || profile?.name;
  const recentTransactions = recentTransactionsQuery.data ?? [];

  // Every number in the Wellness Overview comes from the financial profile; the API
  // omits what it has not computed, so each one is rendered only when it is there.
  const scores = financialProfileQuery.data?.scores;
  const scoresLoading =
    financialProfileQuery.isPending && financialProfileQuery.hasSession;
  const wellnessScore = finiteScore(scores?.wellness?.score);
  const wellnessDelta = finiteScore(scores?.wellness?.delta30d);
  const efiScore = finiteScore(scores?.efi?.score);
  const efiDelta = finiteScore(scores?.efi?.delta30d);
  const confidenceScore = finiteScore(scores?.confidence?.score);
  const confidenceDelta = finiteScore(scores?.confidence?.delta30d);
  const todayInsight = financialProfileQuery.data?.todayInsight?.text?.trim();

  const deltaColor = (value: number) =>
    value > 0 ? '#22C55E' : value < 0 ? '#EF4444' : colors.mutedForeground;
  const deltaIcon = (value: number) =>
    value > 0 ? 'trending-up' : value < 0 ? 'trending-down' : 'minus';

  /** LOW/GOOD/… ratings, localized when known and shown as the server worded them otherwise. */
  const ratingLabel = (value: string | null | undefined) => {
    const raw = value?.trim();
    if (!raw) return undefined;
    const key = `home.rating.${raw.toUpperCase()}`;
    const translated = t(key);
    return translated === key ? raw.replace(/_/g, ' ') : translated;
  };

  const savingsRate = finiteScore(scores?.wellness?.components?.savingsRate);
  const wellnessDetails = [
    // The API sends the savings rate as a fraction of income (0.18 = 18%).
    {
      label: t('Savings Rate'),
      value:
        savingsRate === undefined
          ? undefined
          : `${Math.round(savingsRate * 100)}%`,
    },
    {
      label: t('Debt Ratio'),
      value: ratingLabel(scores?.wellness?.components?.debtRatio),
    },
    {
      label: t('Habit Score'),
      value: ratingLabel(scores?.wellness?.components?.habitScore),
    },
  ].filter(
    (detail): detail is { label: string; value: string } => !!detail.value,
  );

  const quickActions = [
    {
      icon: 'message-circle',
      label: t('home.coach'),
      onPress: () => router.push('/(tabs)/coach'),
    },
    {
      icon: 'plus-circle',
      label: t('home.expense'),
      onPress: () => setShowAddExpense(true),
    },
    {
      icon: 'camera',
      label: t('home.receipt'),
      onPress: () => setShowAddReceipt(true),
    },
    {
      icon: 'mic',
      label: t('home.voice'),
      onPress: () => setShowAddVoice(true),
    },
    {
      icon: 'target',
      label: t('home.goals'),
      onPress: () => router.push('/(tabs)/goals'),
    },
    {
      icon: 'bar-chart-2',
      label: t('home.insights'),
      onPress: () => router.push('/(tabs)/insights'),
    },
  ];

  // The row holds every action on one line, so the tiles shrink on narrow screens.
  const actionIconSize = Math.min(
    52,
    Math.floor(
      (windowWidth - 40 - (quickActions.length - 1) * 8) / quickActions.length,
    ),
  );

  return (
    <Animated.View
      style={[
        {
          flex: 1,
          backgroundColor: colors.background,
          opacity: fadeAnim,
          direction: isRTL ? 'rtl' : 'ltr',
        },
      ]}
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{
          paddingBottom: insets.bottom + (Platform.OS === 'web' ? 0 : 96),
        }}
      >
        <LinearGradient
          colors={['#0B1026', '#1A1040', '#2E3192']}
          style={[styles.header, { paddingTop: topPad + 16 }]}
        >
          <View style={styles.headerRow}>
            <Pressable
              style={styles.greetingBlock}
              accessibilityRole="button"
              accessibilityLabel={t('personal.title')}
              onPress={() => router.push('/personal-info')}
            >
              <Text
                style={[styles.greetingSmall, { textAlign }]}
                numberOfLines={1}
              >
                {greeting},
              </Text>
              <Text
                style={[styles.greetingName, { textAlign }]}
                numberOfLines={1}
              >
                {greetingName} 👋
              </Text>
            </Pressable>
            <View style={styles.headerRight}>
              <Pressable
                style={styles.iconBtn}
                accessibilityRole="button"
                accessibilityLabel={
                  unreadNotifications > 0
                    ? t('notifications.bellUnread', {
                        count: unreadNotifications,
                      })
                    : t('notifications.title')
                }
                testID="home-notifications"
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  router.push('/notifications');
                }}
              >
                <Feather name="bell" size={22} color="rgba(255,255,255,0.8)" />
                {unreadNotifications > 0 && <View style={styles.notifBadge} />}
              </Pressable>
              <Pressable
                style={styles.avatar}
                accessibilityRole="button"
                accessibilityLabel={t('personal.title')}
                onPress={() => router.push('/personal-info')}
              >
                {avatar?.uri ? (
                  <Image
                    source={{ uri: avatar.uri }}
                    style={styles.avatarPhoto}
                  />
                ) : (
                  <Text style={styles.avatarText}>
                    {profile.name.trim()[0]?.toUpperCase() ?? '?'}
                  </Text>
                )}
              </Pressable>
            </View>
          </View>

          <View style={styles.moodRow}>
            <Text style={[styles.moodLabel, { textAlign }]}>
              {t('home.feeling')}
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.moodScroll}
            >
              {MOODS.map((m) => (
                <Pressable
                  key={m.type}
                  accessibilityRole="button"
                  accessibilityState={{
                    selected:
                      (moodMutation.isPending
                        ? moodMutation.variables
                        : mood) === m.type,
                    disabled: moodMutation.isPending,
                  }}
                  testID={`home-mood-${m.type}`}
                  disabled={moodMutation.isPending}
                  style={[
                    styles.moodChip,
                    (moodMutation.isPending ? moodMutation.variables : mood) ===
                      m.type && styles.moodChipActive,
                    moodMutation.isPending && styles.moodChipDisabled,
                  ]}
                  onPress={() => updateMood(m.type)}
                >
                  <Text style={styles.moodEmoji}>{m.icon}</Text>
                  <Text
                    style={[
                      styles.moodText,
                      (moodMutation.isPending
                        ? moodMutation.variables
                        : mood) === m.type && styles.moodTextActive,
                    ]}
                  >
                    {t(`home.${m.type === 'neutral' ? 'okay' : m.type}`)}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
            {moodMutation.isError ? (
              <Text style={styles.moodError} accessibilityRole="alert">
                {t('home.moodSaveError')}
              </Text>
            ) : null}
          </View>
        </LinearGradient>

        <View style={styles.body}>
          <Text
            style={[
              styles.sectionTitle,
              { color: colors.foreground, textAlign },
            ]}
          >
            {t('Your Wellness Overview')}
          </Text>

          <View style={[styles.mainCard, { backgroundColor: colors.card }]}>
            <LinearGradient
              colors={['#2E3192', '#92278F', '#F37021']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.mainCardHeader}
            >
              <Text style={[styles.mainCardTitle, { textAlign }]}>
                {t('home.wellnessScore')}
              </Text>
              {wellnessDelta !== undefined ? (
                <View style={styles.trendBadge}>
                  <Feather
                    name={deltaIcon(wellnessDelta)}
                    size={12}
                    color={deltaColor(wellnessDelta)}
                  />
                  <Text
                    style={[
                      styles.trendText,
                      { color: deltaColor(wellnessDelta) },
                    ]}
                  >
                    {t('home.thisMonth', { value: formatDelta(wellnessDelta) })}
                  </Text>
                </View>
              ) : null}
            </LinearGradient>
            <View style={styles.mainCardBody}>
              <ScoreGauge
                value={wellnessScore}
                loading={scoresLoading}
                size={140}
                strokeWidth={12}
                label="/ 100"
                valueColor={colors.foreground}
                trackColor={colors.border}
                mutedColor={colors.mutedForeground}
              />
              <View style={styles.wellnessDetails}>
                {wellnessDetails.map((detail) => (
                  <Text
                    key={detail.label}
                    style={[
                      styles.detailItem,
                      { color: colors.mutedForeground, textAlign },
                    ]}
                  >
                    <Text
                      style={[
                        styles.detailBold,
                        { color: colors.foreground, textAlign },
                      ]}
                    >
                      {detail.label}{' '}
                    </Text>
                    {detail.value}
                  </Text>
                ))}
              </View>
            </View>
          </View>

          <View style={styles.scoreRow}>
            <View style={[styles.scoreCard, { backgroundColor: colors.card }]}>
              <Text
                style={[styles.scoreLabel, { color: colors.mutedForeground }]}
              >
                EFI Score
              </Text>
              <ScoreGauge
                value={efiScore}
                loading={scoresLoading}
                size={84}
                strokeWidth={8}
                gradient={['#92278F', '#F37021', '#F37021']}
                valueColor={colors.foreground}
                trackColor={colors.border}
                mutedColor={colors.mutedForeground}
              />
              {efiDelta !== undefined ? (
                <View style={styles.trendRow}>
                  <Feather
                    name={deltaIcon(efiDelta)}
                    size={12}
                    color={deltaColor(efiDelta)}
                  />
                  <Text
                    style={[styles.trendSmall, { color: deltaColor(efiDelta) }]}
                  >
                    {formatDelta(efiDelta)}
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={[styles.scoreCard, { backgroundColor: colors.card }]}>
              <Text
                style={[styles.scoreLabel, { color: colors.mutedForeground }]}
              >
                Confidence
              </Text>
              <ScoreGauge
                value={confidenceScore}
                loading={scoresLoading}
                size={84}
                strokeWidth={8}
                gradient={['#22C55E', '#2E3192', '#2E3192']}
                valueColor={colors.foreground}
                trackColor={colors.border}
                mutedColor={colors.mutedForeground}
              />
              {confidenceDelta !== undefined ? (
                <View style={styles.trendRow}>
                  <Feather
                    name={deltaIcon(confidenceDelta)}
                    size={12}
                    color={deltaColor(confidenceDelta)}
                  />
                  <Text
                    style={[
                      styles.trendSmall,
                      { color: deltaColor(confidenceDelta) },
                    ]}
                  >
                    {formatDelta(confidenceDelta)}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>

          {/* The API returns the insight already localized, so it is shown verbatim. */}
          {todayInsight || scoresLoading ? (
            <LinearGradient
              colors={['#2E3192', '#92278F', '#F37021']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.insightCard}
            >
              <View style={styles.insightCardInner}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.insightCardTitle, { textAlign }]}>
                    {t('home.todaysInsight')}
                  </Text>
                  {todayInsight ? (
                    <Text style={[styles.insightCardText, { textAlign }]}>
                      {todayInsight}
                    </Text>
                  ) : (
                    <ActivityIndicator
                      color="#FFFFFF"
                      style={styles.insightLoader}
                    />
                  )}
                </View>
                <Feather name="zap" size={28} color="rgba(255,255,255,0.7)" />
              </View>
            </LinearGradient>
          ) : null}

          <Text
            style={[
              styles.sectionTitle,
              { color: colors.foreground, textAlign },
            ]}
          >
            {t('Quick Actions')}
          </Text>
          <View style={styles.actionsRow}>
            {quickActions.map((a) => (
              <Pressable
                key={a.label}
                style={({ pressed }) => [
                  styles.actionItem,
                  pressed && { opacity: 0.7 },
                ]}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  a.onPress();
                }}
              >
                <LinearGradient
                  colors={['#2E3192', '#92278F']}
                  style={[
                    styles.actionIcon,
                    {
                      width: actionIconSize,
                      height: actionIconSize,
                      borderRadius: Math.round(actionIconSize * 0.31),
                    },
                  ]}
                >
                  <Feather
                    name={a.icon as any}
                    size={Math.round(actionIconSize * 0.38)}
                    color="#FFFFFF"
                  />
                </LinearGradient>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.actionLabel,
                    { color: colors.mutedForeground },
                  ]}
                >
                  {a.label}
                </Text>
              </Pressable>
            ))}
          </View>

          {profile.smartNudges && (
            <>
              <Text
                style={[
                  styles.sectionTitle,
                  { color: colors.foreground, textAlign },
                ]}
              >
                {t('Smart Nudges')}
              </Text>
              {isAuthenticated && nudgesQuery.isPending ? (
                <ActivityIndicator
                  color={colors.foreground}
                  style={styles.nudgeLoading}
                />
              ) : nudgesQuery.isError && !nudgesQuery.data ? (
                <View
                  style={[styles.nudgeCard, { backgroundColor: colors.card }]}
                >
                  <View style={styles.txInfo}>
                    <Text
                      style={[
                        styles.txCategory,
                        { color: colors.mutedForeground, textAlign },
                      ]}
                    >
                      {t('home.nudgesLoadError')}
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      disabled={nudgesQuery.isFetching}
                      onPress={() => void nudgesQuery.refetch()}
                    >
                      <Text
                        style={[
                          styles.txTitle,
                          { color: colors.foreground, textAlign },
                        ]}
                      >
                        {t('common.retry')}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              ) : !nudgesQuery.data?.length ? (
                <Text
                  style={[
                    styles.txCategory,
                    styles.nudgeEmpty,
                    { color: colors.mutedForeground, textAlign },
                  ]}
                >
                  {t('home.noNudges')}
                </Text>
              ) : (
                nudgesQuery.data.map((n) => {
                  // Each nudge is coloured by the section it came from.
                  const color = colors[n.colorToken];
                  return (
                    <View
                      key={n.id}
                      style={[
                        styles.nudgeCard,
                        { backgroundColor: colors.card },
                      ]}
                    >
                      <View
                        style={[
                          styles.nudgeIcon,
                          { backgroundColor: color + '20' },
                        ]}
                      >
                        <Feather name={n.icon} size={18} color={color} />
                      </View>
                      <Text
                        style={[
                          styles.nudgeText,
                          { color: colors.foreground, textAlign },
                        ]}
                      >
                        {n.message}
                      </Text>
                    </View>
                  );
                })
              )}
            </>
          )}

          <View
            style={[
              styles.sectionHeader,
              { flexDirection: isRTL ? 'row-reverse' : 'row' },
            ]}
          >
            <Text
              style={[
                styles.sectionTitle,
                styles.sectionHeaderTitle,
                { color: colors.foreground, textAlign },
              ]}
            >
              {t('home.recentTransactions')}
            </Text>
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              testID="home-transactions-see-all"
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                router.push('/transactions');
              }}
            >
              <Text style={[styles.seeAll, { color: colors.primary }]}>
                {t('home.seeAll')}
              </Text>
            </Pressable>
          </View>
          {isAuthenticated && recentTransactionsQuery.isPending ? (
            <ActivityIndicator color={colors.foreground} />
          ) : recentTransactionsQuery.isError ? (
            <View style={[styles.txRow, { backgroundColor: colors.card }]}>
              <View style={styles.txInfo}>
                <Text
                  style={[
                    styles.txCategory,
                    { color: colors.mutedForeground, textAlign },
                  ]}
                >
                  {t('home.transactionsLoadError')}
                </Text>
                <Pressable
                  onPress={() => void recentTransactionsQuery.refetch()}
                >
                  <Text
                    style={[
                      styles.txTitle,
                      { color: colors.foreground, textAlign },
                    ]}
                  >
                    {t('common.retry')}
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : recentTransactions.length === 0 ? (
            <Text
              style={[
                styles.txCategory,
                { color: colors.mutedForeground, textAlign },
              ]}
            >
              {t('home.noTransactions')}
            </Text>
          ) : (
            recentTransactions.map((tx) => (
              <TransactionRow key={tx.id} transaction={tx} />
            ))
          )}
        </View>
      </ScrollView>

      <AddExpenseModal
        visible={showAddExpense}
        onClose={() => setShowAddExpense(false)}
        initialType="expense"
      />
      <AddReceiptModal
        visible={showAddReceipt}
        onClose={() => setShowAddReceipt(false)}
      />
      <AddVoiceExpenseModal
        visible={showAddVoice}
        onClose={() => setShowAddVoice(false)}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 20, paddingBottom: 24 },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 20,
  },
  greetingBlock: { flex: 1 },
  greetingSmall: {
    fontSize: 14,
    fontFamily: 'Inter_400Regular',
    color: 'rgba(255,255,255,0.6)',
    marginBottom: 2,
  },
  greetingName: { fontSize: 22, fontFamily: 'Inter_700Bold', color: '#FFFFFF' },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flexShrink: 0,
  },
  iconBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#F37021',
    borderWidth: 1.5,
    borderColor: '#0B1026',
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(243,112,33,0.3)',
    borderWidth: 2,
    borderColor: 'rgba(243,112,33,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 16, fontFamily: 'Inter_700Bold', color: '#F37021' },
  avatarPhoto: { width: '100%', height: '100%', borderRadius: 20 },
  moodRow: { marginTop: 4 },
  moodLabel: {
    fontSize: 13,
    fontFamily: 'Inter_400Regular',
    color: 'rgba(255,255,255,0.6)',
    marginBottom: 10,
  },
  moodScroll: { gap: 8, paddingRight: 8 },
  moodChip: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    borderRadius: 14,
    paddingVertical: 8,
    paddingHorizontal: 12,
    gap: 4,
  },
  moodChipActive: {
    backgroundColor: 'rgba(243,112,33,0.25)',
    borderColor: '#F37021',
  },
  moodEmoji: { fontSize: 20 },
  moodText: {
    fontSize: 11,
    fontFamily: 'Inter_400Regular',
    color: 'rgba(255,255,255,0.5)',
  },
  moodTextActive: { color: '#F37021' },
  moodChipDisabled: { opacity: 0.65 },
  moodError: {
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
    color: '#FCA5A5',
    marginTop: 8,
    textAlign: 'left',
  },

  body: { padding: 20, gap: 6 },
  sectionHeader: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  sectionHeaderTitle: { flex: 1 },
  seeAll: {
    fontSize: 13,
    fontFamily: 'Inter_600SemiBold',
    marginTop: 12,
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 17,
    fontFamily: 'Inter_700Bold',
    marginTop: 12,
    marginBottom: 8,
  },
  mainCard: {
    borderRadius: 20,
    overflow: 'hidden',
    marginBottom: 12,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 3,
  },
  mainCardHeader: {
    padding: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  mainCardTitle: {
    fontSize: 15,
    fontFamily: 'Inter_600SemiBold',
    color: '#FFFFFF',
  },
  trendBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(34,197,94,0.2)',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
    gap: 4,
  },
  trendText: { fontSize: 11, fontFamily: 'Inter_500Medium', color: '#22C55E' },
  mainCardBody: {
    padding: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 20,
  },
  wellnessDetails: { flex: 1, gap: 10 },
  detailItem: { fontSize: 13, fontFamily: 'Inter_400Regular', lineHeight: 18 },
  detailBold: { fontFamily: 'Inter_600SemiBold' },
  scoreRow: { flexDirection: 'row', gap: 12, marginBottom: 12 },
  scoreCard: {
    flex: 1,
    borderRadius: 20,
    padding: 16,
    alignItems: 'center',
    gap: 8,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  scoreLabel: {
    fontSize: 12,
    fontFamily: 'Inter_500Medium',
    textAlign: 'center',
  },
  trendRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  trendSmall: { fontSize: 11, fontFamily: 'Inter_500Medium', color: '#22C55E' },
  scorePlaceholder: { alignItems: 'center', justifyContent: 'center' },
  scorePlaceholderText: { fontSize: 24, fontFamily: 'Inter_700Bold' },
  insightLoader: { alignSelf: 'flex-start', marginTop: 8 },
  insightCard: { borderRadius: 20, marginBottom: 12 },
  insightCardInner: {
    padding: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  insightCardTitle: {
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
    color: 'rgba(255,255,255,0.7)',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 6,
  },
  insightCardText: {
    fontSize: 14,
    fontFamily: 'Inter_400Regular',
    color: '#FFFFFF',
    lineHeight: 20,
    flex: 1,
  },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  actionItem: { flex: 1, alignItems: 'center', gap: 6 },
  actionIcon: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: { fontSize: 11, fontFamily: 'Inter_400Regular' },
  nudgeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    padding: 14,
    gap: 12,
    marginBottom: 8,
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
  nudgeLoading: { marginBottom: 8 },
  nudgeEmpty: { marginBottom: 8 },
  nudgeText: {
    flex: 1,
    fontSize: 13,
    fontFamily: 'Inter_400Regular',
    lineHeight: 18,
  },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    padding: 14,
    gap: 12,
    marginBottom: 8,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
  },
  txInfo: { flex: 1 },
  txTitle: { fontSize: 14, fontFamily: 'Inter_500Medium', marginBottom: 2 },
  txCategory: { fontSize: 12, fontFamily: 'Inter_400Regular' },
});
