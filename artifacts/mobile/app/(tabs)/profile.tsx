import Constants from 'expo-constants';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';

import { OptionPicker } from '@/components/OptionPicker';
import { useColors } from '@/hooks/useColors';
import { useLocalization, type Language } from '@/localization';
import { usePreferences, useSavePreferences } from '@/hooks/usePreferences';
import { useAvatar } from '@/hooks/useAvatar';
import {
  useHalalModeToggle,
  useProfile,
  useSmartNudgesToggle,
} from '@/hooks/useProfile';
import { useSignOut } from '@/hooks/useSignOut';
import { useDeleteAccount } from '@/hooks/useDeleteAccount';
import { featureFlags } from '@/constants/featureFlags';
import {
  localizedText,
  planColor,
  usePlanCatalog,
  useSubscription,
} from '@/hooks/useSubscription';
import { useAccountStatus } from '@/hooks/useAccountStatus';
import {
  CURRENCIES,
  THEMES,
  type Preferences,
} from '@/stores/preferencesStore';
import { authErrorMessage } from '@/utils/authErrors';
import {
  authenticateWithBiometrics,
  isBiometricAvailable,
} from '@/utils/biometrics';
import { localize } from '@/utils/questionnaireScoring';
import { isMpinSupported, useMpinStore } from '@/stores/mpinStore';

const personalityColors: Record<string, string> = {
  'Money Vigilance': '#2E3192',
  'Money Worship': '#F37021',
  'Money Status': '#92278F',
  'Money Avoidance': '#22C55E',
  'Money Obligation': '#F59E0B',
};

// Local tier used only until the subscription API answers.
const LOCAL_PLAN_CODES: Record<string, string> = {
  free: 'FREE',
  premium: 'PREMIUM',
  premium_plus: 'PREMIUM_PLUS',
};

interface SettingsItem {
  icon: string;
  label: string;
  value?: string | boolean;
  arrow?: boolean;
  toggle?: boolean;
  disabled?: boolean;
  onPress?: () => void;
  onToggle?: (value: boolean) => void;
}

export default function ProfileScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { profile } = useProfile();
  const avatar = useAvatar();
  const halalMode = useHalalModeToggle();
  const smartNudges = useSmartNudgesToggle();
  const preferences = usePreferences();
  const savePreferences = useSavePreferences();
  const { language, t, isRTL } = useLocalization();
  const textAlign = isRTL ? 'right' : 'left';
  const signOut = useSignOut();
  const mpinEnabled = useMpinStore((state) => state.enabled);
  const displayName = profile.name;
  const [picker, setPicker] = useState<
    'currency' | 'theme' | 'language' | null
  >(null);
  const [signingOut, setSigningOut] = useState(false);
  const deleteAccount = useDeleteAccount();
  const [deletingAccount, setDeletingAccount] = useState(false);
  const router = useRouter();
  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle('light');
      return () => setStatusBarStyle('auto');
    }, []),
  );
  const topPad = Platform.OS === 'android' ? insets.top + 20 : insets.top;
  // The fixed tab bar overlays the scroll view on web and native platforms.
  // Keep the final actions above it at the bottom of the scroll range.
  const bottomPad = insets.bottom + (Platform.OS === 'web' ? 104 : 96);
  const attitude = profile.moneyAttitude?.dimensions.find(
    (d) => d.key === profile.moneyAttitude?.dominantKey,
  );
  const personalityLabel = attitude
    ? localize(attitude.profileName ?? attitude.label, language)
    : profile.personalityType
      ? t(profile.personalityType)
      : '';
  const pColor =
    personalityColors[profile.personalityType ?? 'Money Vigilance'] ??
    '#2E3192';
  const subscription = useSubscription(featureFlags.plans);
  const planCatalog = usePlanCatalog(featureFlags.plans);
  const statusQuery = useAccountStatus();
  const currentPlan = subscription.data?.plan;
  const planCode =
    currentPlan?.code ?? LOCAL_PLAN_CODES[profile.subscription] ?? 'FREE';
  const subInfo = {
    color: planColor(planCode),
    label: currentPlan
      ? localizedText(currentPlan.name, language)
      : planCode === 'PREMIUM_PLUS'
        ? t('profile.premiumPlus')
        : planCode === 'PREMIUM'
          ? t('profile.premium')
          : t('profile.free'),
  };
  const planFeatures = (currentPlan?.features ?? []).map((f) =>
    localizedText(f, language),
  );
  const upgradePlans = (planCatalog.data?.plans ?? [])
    .filter((p) => p.change === 'UPGRADE')
    .sort((x, y) => x.tier - y.tier);
  const isTopPlan = planCatalog.data
    ? upgradePlans.length === 0
    : planCode === 'PREMIUM_PLUS';
  const memberSince = profile.createdAt
    ? profile.memberSince
    : t(
        ({ 'Jan 2025': 'data.jan2025' } as Record<string, string>)[
          profile.memberSince
        ] ?? profile.memberSince,
      );
  // /me/status is the dedicated source; the consumer record's field covers it while loading or on error.
  const rawStatus = statusQuery.data?.status ?? profile.accountStatus;
  const statusKey = `profile.status.${rawStatus?.toUpperCase() ?? ''}`;
  const accountStatus = !rawStatus
    ? ''
    : t(statusKey) === statusKey
      ? rawStatus
      : t(statusKey);
  const showError = (title: string, error: unknown) => {
    const message = authErrorMessage(error, language);
    if (Platform.OS === 'web') window.alert(message);
    else Alert.alert(title, message);
  };
  const toggleHalalMode = async (value: boolean) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      await halalMode.setHalalMode(value);
    } catch (error) {
      showError(t('profile.halalMode'), error);
    }
  };
  const toggleSmartNudges = async (value: boolean) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      await smartNudges.setSmartNudges(value);
    } catch (error) {
      showError(t('profile.smartNudges'), error);
    }
  };
  const updatePreferences = async (
    title: string,
    changes: Partial<Preferences> & { language?: Language },
  ) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      await savePreferences.save(changes);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      showError(title, error);
    }
  };
  const toggleBiometric = async (enable: boolean) => {
    if (enable && !(await isBiometricAvailable())) {
      Alert.alert(t('profile.biometric'), t('biometric.unavailable'));
      return;
    }
    const result = await authenticateWithBiometrics(
      t(enable ? 'biometric.enablePrompt' : 'biometric.disablePrompt'),
      t('common.cancel'),
    );
    if (result === 'cancelled') return;
    if (enable && result === 'unavailable') {
      Alert.alert(t('profile.biometric'), t('biometric.unavailable'));
      return;
    }
    await updatePreferences(t('profile.biometric'), { biometric: enable });
  };
  const performSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOut();
      router.replace('/login');
    } catch (error) {
      showError(t('profile.signOut'), error);
    } finally {
      setSigningOut(false);
    }
  };
  const performDeleteAccount = async () => {
    if (deletingAccount || signingOut) return;
    setDeletingAccount(true);
    try {
      await deleteAccount();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.replace('/login');
    } catch (error) {
      showError(t('profile.deleteAccount'), error);
    } finally {
      setDeletingAccount(false);
    }
  };
  const confirmDeleteAccount = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    if (Platform.OS === 'web') {
      if (window.confirm(t('profile.deleteAccountQuestion')))
        void performDeleteAccount();
      return;
    }
    Alert.alert(
      t('profile.deleteAccount'),
      t('profile.deleteAccountQuestion'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('profile.deleteAccountConfirm'),
          style: 'destructive',
          onPress: () => void performDeleteAccount(),
        },
      ],
    );
  };

  const settingsSections: { title: string; items: SettingsItem[] }[] = [
    {
      title: t('profile.account'),
      items: [
        {
          icon: 'user',
          label: t('profile.personalInfo'),
          arrow: true,
          onPress: () => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            router.push('/personal-info');
          },
        },
        {
          icon: 'link',
          label: t('profile.linkedAccounts'),
          arrow: true,
          onPress: () => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            router.push('/linked-accounts');
          },
        },
        // {
        //   icon: 'credit-card',
        //   label: t('profile.paymentMethods'),
        //   arrow: true,
        //   onPress: () => {
        //     Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        //     router.push('/payment-methods');
        //   },
        // },
        ...(accountStatus
          ? [
              {
                icon: 'activity',
                label: t('profile.accountStatus'),
                value: accountStatus,
              },
            ]
          : []),
      ],
    },
    {
      title: t('profile.preferences'),
      items: [
        {
          icon: 'bell',
          label: t('profile.notifications'),
          toggle: true,
          value: preferences.notifications,
          disabled: savePreferences.isPending,
          onToggle: (value) =>
            void updatePreferences(t('profile.notifications'), {
              notifications: value,
            }),
        },
        {
          icon: 'check-circle',
          label: t('profile.halalMode'),
          toggle: true,
          value: profile.halalMode,
          disabled: !profile.id || halalMode.isPending,
          onToggle: toggleHalalMode,
        },
        {
          icon: 'dollar-sign',
          label: t('profile.currency'),
          value: preferences.currency,
          onPress: () => setPicker('currency'),
        },
        {
          icon: 'zap',
          label: t('profile.smartNudges'),
          toggle: true,
          value: profile.smartNudges,
          disabled: !profile.id || smartNudges.isPending,
          onToggle: toggleSmartNudges,
        },
        {
          icon: 'moon',
          label: t('profile.appearance'),
          value: t(`profile.theme.${preferences.theme}`),
          onPress: () => setPicker('theme'),
        },
        {
          icon: 'globe',
          label: t('profile.language'),
          value:
            language === 'ar' ? t('language.arabic') : t('language.english'),
          onPress: () => setPicker('language'),
        },
      ],
    },
    {
      title: t('profile.security'),
      items: [
        ...(isMpinSupported()
          ? [
              {
                icon: 'hash',
                label: t('profile.mpin'),
                toggle: true,
                value: mpinEnabled,
                onToggle: (value: boolean) => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  router.push({
                    pathname: '/mpin-setup',
                    params: { mode: value ? 'create' : 'disable' },
                  });
                },
              },
              ...(mpinEnabled
                ? [
                    {
                      icon: 'lock',
                      label: t('profile.changeMpin'),
                      arrow: true,
                      onPress: () => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        router.push({
                          pathname: '/mpin-setup',
                          params: { mode: 'change' },
                        });
                      },
                    },
                  ]
                : []),
            ]
          : []),
        ...(Platform.OS === 'web'
          ? []
          : [
              {
                icon: 'shield',
                label: t('profile.biometric'),
                toggle: true,
                value: preferences.biometric,
                disabled: savePreferences.isPending,
                onToggle: (value: boolean) => void toggleBiometric(value),
              },
            ]),
        {
          icon: 'eye-off',
          label: t('profile.privacy'),
          arrow: true,
          onPress: () => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            Alert.alert(t('profile.privacy'), t('profile.privacyMessage'), [
              { text: t('common.ok') },
            ]);
          },
        },
      ],
    },
    {
      title: t('profile.support'),
      items: [
        {
          icon: 'help-circle',
          label: t('profile.help'),
          arrow: true,
          onPress: () => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            router.push('/help-center');
          },
        },
        {
          icon: 'message-square',
          label: t('profile.contact'),
          arrow: true,
          onPress: () => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            router.push('/help-center');
          },
        },
        {
          icon: 'star',
          label: t('profile.rate'),
          arrow: true,
          onPress: () => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            Alert.alert(`${t('profile.rate')} ⭐`, t('profile.rateMessage'), [
              { text: t('profile.notNow'), style: 'cancel' },
              { text: t('profile.rateNow'), onPress: () => {} },
            ]);
          },
        },
      ],
    },
  ];

  return (
    <>
      <ScrollView
        style={{
          flex: 1,
          backgroundColor: colors.background,
          direction: isRTL ? 'rtl' : 'ltr',
        }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: bottomPad }}
      >
        <LinearGradient
          colors={['#0B1026', '#1A1040', '#2E3192']}
          style={[styles.header, { paddingTop: topPad + 16 }]}
        >
          <View style={styles.avatarWrap}>
            <LinearGradient
              colors={[pColor, pColor + 'AA']}
              style={styles.avatarCircle}
            >
              {avatar?.uri ? (
                <Image
                  source={{ uri: avatar?.uri }}
                  style={styles.avatarPhoto}
                />
              ) : (
                <Text style={styles.avatarLetter}>
                  {displayName[0]?.toUpperCase() ?? '?'}
                </Text>
              )}
              {avatar?.isUploading ? (
                <View style={styles.avatarBusy}>
                  <ActivityIndicator color="#FFFFFF" />
                </View>
              ) : null}
            </LinearGradient>
            <Pressable
              style={styles.editAvatarBtn}
              accessibilityRole="button"
              accessibilityLabel={t('personal.changePhoto')}
              disabled={avatar?.isUploading}
              onPress={avatar?.choosePhoto}
            >
              <Feather name="camera" size={14} color="#FFFFFF" />
            </Pressable>
          </View>
          <Pressable
            style={styles.nameEdit}
            accessibilityRole="button"
            accessibilityLabel={t('personal.editName')}
            onPress={() => router.push('/personal-info')}
          >
            <Text style={[styles.profileName, { textAlign: 'center' }]}>
              {displayName}
            </Text>
            <Feather name="edit-2" size={15} color="rgba(255,255,255,0.75)" />
          </Pressable>
          {profile.email ? (
            <Text style={[styles.profileEmail, { textAlign: 'center' }]}>
              {profile.email}
            </Text>
          ) : null}
          <View style={styles.headerBadges}>
            {featureFlags.plans && (
              <View
                style={[
                  styles.subBadge,
                  {
                    backgroundColor: subInfo.color + '30',
                    borderColor: subInfo.color + '60',
                  },
                ]}
              >
                <Feather name="star" size={12} color={subInfo.color} />
                <Text style={[styles.subBadgeText, { color: subInfo.color }]}>
                  {subInfo.label}
                </Text>
              </View>
            )}
            <Text style={[styles.joinText, { textAlign: 'center' }]}>
              {t('profile.memberSince', { date: memberSince })}
            </Text>
          </View>
        </LinearGradient>

        <View style={styles.body}>
          {!!personalityLabel && (
            <View
              style={[styles.personalityCard, { backgroundColor: colors.card }]}
            >
              <View
                style={[
                  styles.personalityIcon,
                  { backgroundColor: pColor + '20' },
                ]}
              >
                <Feather name="user-check" size={22} color={pColor} />
              </View>
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.personalityLabel,
                    { color: colors.mutedForeground, textAlign },
                  ]}
                >
                  {t('profile.moneyPersonality')}
                </Text>
                <Text
                  style={[styles.personalityName, { color: pColor, textAlign }]}
                >
                  {personalityLabel}
                </Text>
              </View>
              <Pressable
                style={[styles.viewBtn, { borderColor: colors.border }]}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  Alert.alert(
                    t('profile.retakeTitle'),
                    t('profile.retakeMessage'),
                    [
                      { text: t('common.cancel'), style: 'cancel' },
                      {
                        text: t('profile.retake'),
                        onPress: () => router.push('/onboarding'),
                      },
                    ],
                  );
                }}
              >
                <Text
                  style={[
                    styles.viewBtnText,
                    { color: colors.mutedForeground },
                  ]}
                >
                  {t('profile.retake')}
                </Text>
              </Pressable>
            </View>
          )}

          {featureFlags.plans && (
          <View
            style={[styles.subscriptionCard, { backgroundColor: colors.card }]}
          >
            <View style={styles.subHeader}>
              <View>
                <Text
                  style={[
                    styles.subTitle,
                    { color: colors.foreground, textAlign },
                  ]}
                >
                  {t('profile.yourPlan')}
                </Text>
                <Text
                  style={[
                    styles.subCurrent,
                    { color: subInfo.color, textAlign },
                  ]}
                >
                  {subInfo.label}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                  router.push('/upgrade');
                }}
              >
                <LinearGradient
                  colors={['#2E3192', '#92278F', '#F37021']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.upgradeBtn}
                >
                  <Text style={styles.upgradeBtnText}>
                    {isTopPlan ? t('profile.changePlan') : t('profile.upgrade')}
                  </Text>
                </LinearGradient>
              </Pressable>
            </View>

            <View style={styles.featuresGrid}>
              {subscription.isPending && !currentPlan ? (
                <ActivityIndicator color={subInfo.color} />
              ) : (
                planFeatures.map((f) => (
                  <View key={f} style={styles.featureRow}>
                    <Feather
                      name="check-circle"
                      size={14}
                      color={subInfo.color}
                    />
                    <Text
                      style={[
                        styles.featureText,
                        { color: colors.foreground, textAlign },
                      ]}
                    >
                      {f}
                    </Text>
                  </View>
                ))
              )}
            </View>

            {upgradePlans.length > 0 && (
              <View style={styles.premiumPriceRow}>
                {upgradePlans.map((plan) => (
                  <Pressable
                    key={plan.code}
                    style={styles.priceCard}
                    accessibilityRole="button"
                    onPress={() => router.push('/upgrade')}
                  >
                    <Text
                      style={[
                        styles.priceLabel,
                        { color: colors.mutedForeground, textAlign },
                      ]}
                    >
                      {localizedText(plan.name, language)}
                    </Text>
                    <Text
                      style={[
                        styles.priceValue,
                        { color: planColor(plan.code), textAlign: 'center' },
                      ]}
                    >
                      {plan.price.toLocaleString()} {plan.currency}
                    </Text>
                    <Text
                      style={[
                        styles.pricePeriod,
                        { color: colors.mutedForeground, textAlign: 'center' },
                      ]}
                    >
                      {plan.period === 'MONTH' ? t('profile.perMonth') : ''}
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
          )}

          {settingsSections.map((section) => (
            <View key={section.title} style={styles.settingsSection}>
              <Text
                style={[
                  styles.settingsSectionTitle,
                  { color: colors.mutedForeground, textAlign: 'left' },
                ]}
              >
                {section.title.toUpperCase()}
              </Text>
              <View
                style={[styles.settingsCard, { backgroundColor: colors.card }]}
              >
                {section?.items.map((item, idx) => (
                  <View key={item.label}>
                    <Pressable
                      style={({ pressed }) => [
                        styles.settingsRow,
                        pressed && !item.toggle && { opacity: 0.7 },
                      ]}
                      onPress={item.toggle ? undefined : item.onPress}
                    >
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'flex-end',
                          flex: 1,
                          gap: 8,
                        }}
                      >
                        <View
                          style={[
                            styles.settingsIcon,
                            { backgroundColor: colors.secondary },
                          ]}
                        >
                          <Feather
                            name={item.icon as any}
                            size={16}
                            color={colors.foreground}
                          />
                        </View>
                        <Text
                          style={[
                            styles.settingsLabel,
                            { color: colors.foreground, textAlign: 'left' },
                          ]}
                        >
                          {item.label}
                        </Text>
                      </View>
                      {item.toggle ? (
                        <Switch
                          value={item.value as boolean}
                          disabled={item.disabled}
                          onValueChange={item.onToggle as (v: boolean) => void}
                          trackColor={{ true: '#2E3192', false: colors.border }}
                          thumbColor="#FFFFFF"
                        />
                      ) : item.value && typeof item.value === 'string' ? (
                        <Text
                          style={[
                            styles.settingsValue,
                            { color: colors.mutedForeground, textAlign },
                          ]}
                        >
                          {item.value}
                        </Text>
                      ) : (
                        <Feather
                          name={isRTL ? 'chevron-left' : 'chevron-right'}
                          size={18}
                          color={colors.mutedForeground}
                        />
                      )}
                    </Pressable>
                    {idx < section.items.length - 1 && (
                      <View
                        style={[
                          styles.divider,
                          { backgroundColor: colors.border },
                        ]}
                      />
                    )}
                  </View>
                ))}
              </View>
            </View>
          ))}

          <Pressable
            style={[styles.signOutBtn, signingOut && { opacity: 0.6 }]}
            testID="sign-out"
            disabled={signingOut}
            accessibilityRole="button"
            accessibilityState={{ busy: signingOut, disabled: signingOut }}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              if (Platform.OS === 'web') {
                if (window.confirm(t('profile.signOutQuestion')))
                  void performSignOut();
                return;
              }
              Alert.alert(t('profile.signOut'), t('profile.signOutQuestion'), [
                { text: t('common.cancel'), style: 'cancel' },
                {
                  text: t('profile.signOut'),
                  style: 'destructive',
                  onPress: performSignOut,
                },
              ]);
            }}
          >
            <View
              style={[styles.signOutInner, { borderColor: '#EF4444' + '40' }]}
            >
              {signingOut ? (
                <ActivityIndicator size="small" color="#EF4444" />
              ) : (
                <Feather name="log-out" size={18} color="#EF4444" />
              )}
              <Text style={styles.signOutText}>{t('profile.signOut')}</Text>
            </View>
          </Pressable>
          {featureFlags.accountDeletion && (
            <Pressable
              style={[
                styles.deleteAccountBtn,
                (deletingAccount || signingOut) && { opacity: 0.6 },
              ]}
              testID="delete-account"
              disabled={deletingAccount || signingOut}
              accessibilityRole="button"
              accessibilityState={{
                busy: deletingAccount,
                disabled: deletingAccount || signingOut,
              }}
              onPress={confirmDeleteAccount}
            >
              {deletingAccount ? (
                <ActivityIndicator size="small" color="#EF4444" />
              ) : (
                <Feather name="trash-2" size={16} color="#EF4444" />
              )}
              <Text style={styles.deleteAccountText}>
                {t('profile.deleteAccount')}
              </Text>
            </Pressable>
          )}
          <Text style={[styles.version, { color: colors.mutedForeground }]}>
            Bassera بصيرة v{Constants.expoConfig?.version}
          </Text>
        </View>
      </ScrollView>
      <OptionPicker
        visible={picker === 'currency'}
        title={t('profile.currencyTitle')}
        options={CURRENCIES.map((code) => ({
          value: code,
          label: code,
          description: t(`currency.${code}`),
        }))}
        selected={preferences.currency}
        onSelect={(currency) =>
          void updatePreferences(t('profile.currency'), { currency })
        }
        onClose={() => setPicker(null)}
      />
      <OptionPicker
        visible={picker === 'theme'}
        title={t('profile.appearanceTitle')}
        options={THEMES.map((theme) => ({
          value: theme,
          label: t(`profile.theme.${theme}`),
        }))}
        selected={preferences.theme}
        onSelect={(theme) =>
          void updatePreferences(t('profile.appearance'), { theme })
        }
        onClose={() => setPicker(null)}
      />
      <OptionPicker<Language>
        visible={picker === 'language'}
        title={t('profile.languageTitle')}
        options={[
          { value: 'en', label: t('language.english') },
          { value: 'ar', label: t('language.arabic') },
        ]}
        selected={language}
        onSelect={(next) =>
          void updatePreferences(t('profile.language'), { language: next })
        }
        onClose={() => setPicker(null)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 20, paddingBottom: 28, alignItems: 'center' },
  avatarWrap: { position: 'relative', marginBottom: 12 },
  avatarCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarPhoto: {
    ...StyleSheet.absoluteFill,
    width: 80,
    height: 80,
    borderRadius: 40,
  },
  avatarLetter: { fontSize: 36, fontFamily: 'Inter_700Bold', color: '#FFFFFF' },
  avatarBusy: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(11,16,38,0.55)',
  },
  editAvatarBtn: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(255,255,255,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#0B1026',
  },
  profileName: {
    fontSize: 22,
    fontFamily: 'Inter_700Bold',
    color: '#FFFFFF',
    marginBottom: 4,
  },
  nameEdit: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  profileEmail: {
    fontSize: 14,
    fontFamily: 'Inter_400Regular',
    color: 'rgba(255,255,255,0.55)',
    marginBottom: 12,
  },
  headerBadges: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  subBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  subBadgeText: { fontSize: 12, fontFamily: 'Inter_600SemiBold' },
  joinText: {
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
    color: 'rgba(255,255,255,0.45)',
  },
  body: { padding: 16, gap: 8 },
  personalityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderRadius: 18,
    padding: 16,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  personalityIcon: {
    width: 44,
    height: 44,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  personalityLabel: {
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
    marginBottom: 3,
  },
  personalityName: { fontSize: 15, fontFamily: 'Inter_600SemiBold' },
  viewBtn: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  viewBtnText: { fontSize: 12, fontFamily: 'Inter_400Regular' },
  subscriptionCard: {
    borderRadius: 20,
    padding: 18,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  subHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  subTitle: { fontSize: 13, fontFamily: 'Inter_500Medium', marginBottom: 3 },
  subCurrent: { fontSize: 18, fontFamily: 'Inter_700Bold' },
  upgradeBtn: { borderRadius: 12, paddingHorizontal: 16, paddingVertical: 8 },
  upgradeBtnText: {
    fontSize: 13,
    fontFamily: 'Inter_600SemiBold',
    color: '#FFFFFF',
  },
  featuresGrid: { gap: 8, marginBottom: 14 },
  featureRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  featureText: { fontSize: 13, fontFamily: 'Inter_400Regular' },
  premiumPriceRow: { flexDirection: 'row', gap: 10 },
  priceCard: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    alignItems: 'center',
  },
  priceLabel: {
    fontSize: 11,
    fontFamily: 'Inter_500Medium',
    marginBottom: 4,
    textTransform: 'uppercase',
  },
  priceValue: { fontSize: 18, fontFamily: 'Inter_700Bold' },
  pricePeriod: { fontSize: 11, fontFamily: 'Inter_400Regular' },
  settingsSection: { gap: 6 },
  settingsSectionTitle: {
    fontSize: 11,
    fontFamily: 'Inter_600SemiBold',
    letterSpacing: 0.8,
    paddingHorizontal: 4,
  },
  settingsCard: {
    borderRadius: 18,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
  },
  settingsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    gap: 12,
  },
  settingsIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  settingsLabel: { flex: 1, fontSize: 15, fontFamily: 'Inter_400Regular' },
  settingsValue: { fontSize: 14, fontFamily: 'Inter_400Regular' },
  divider: { height: 1, marginLeft: 62 },
  signOutBtn: { marginTop: 8, borderRadius: 16, overflow: 'hidden' },
  signOutInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 14,
  },
  signOutText: {
    fontSize: 15,
    fontFamily: 'Inter_500Medium',
    color: '#EF4444',
  },
  deleteAccountBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
  },
  deleteAccountText: {
    fontSize: 14,
    fontFamily: 'Inter_500Medium',
    color: '#EF4444',
  },
  version: {
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
    textAlign: 'center',
    marginTop: 4,
  },
});
