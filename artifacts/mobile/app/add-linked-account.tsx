import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { OptionPicker } from '@/components/OptionPicker';
import { useColors } from '@/hooks/useColors';
import {
  isAccountAlreadyLinked,
  isValidIban,
  normalizeIban,
  useLinkedAccounts,
} from '@/hooks/useLinkedAccounts';
import { useLocalization } from '@/localization';
import { CURRENCIES, type CurrencyCode } from '@/stores/preferencesStore';
import { usePreferences } from '@/hooks/usePreferences';

type AddMode = 'manual' | 'openBanking';

export default function AddLinkedAccountScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const { addAccount } = useLinkedAccounts(false);
  const preferredCurrency = usePreferences().currency;
  const { t, isRTL } = useLocalization();
  const textAlign = isRTL ? 'right' : 'left';
  const [mode, setMode] = useState<AddMode>('manual');
  const [bankName, setBankName] = useState('');
  const [accountId, setAccountId] = useState('');
  const [iban, setIban] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>(preferredCurrency);
  const [currencyPickerOpen, setCurrencyPickerOpen] = useState(false);
  const saving = addAccount.isPending;
  const topPad = Platform.OS === 'web' ? insets.top + 67 : insets.top;
  const bottomPad = Platform.OS === 'web' ? 34 : insets.bottom;

  const saveAccount = async () => {
    const showMessage = (title: string, message: string) => {
      if (Platform.OS === 'web') window.alert(message);
      else Alert.alert(title, message);
    };
    const showValidation = (message: string) => showMessage(t('accounts.validationTitle'), message);
    if (!bankName.trim()) {
      showValidation(t('accounts.bankNameRequired'));
      return;
    }
    if (!accountId.trim()) {
      showValidation(t('accounts.accountIdRequired'));
      return;
    }
    if (!isValidIban(iban)) {
      showValidation(t('accounts.ibanInvalid'));
      return;
    }
    const normalizedIban = normalizeIban(iban);
    try {
      await addAccount.mutateAsync({
        bankName,
        accountId,
        iban: normalizedIban,
        currency,
        country: normalizedIban.slice(0, 2),
      });
      router.back();
    } catch (error) {
      showMessage(
        t('accounts.errorTitle'),
        isAccountAlreadyLinked(error) ? t('accounts.alreadyLinked') : t('accounts.saveError'),
      );
    }
  };

  const formatIban = (value: string) =>
    normalizeIban(value).replace(/[^A-Z0-9]/g, '').slice(0, 34).replace(/(.{4})(?=.)/g, '$1 ');

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: colors.background, direction: isRTL ? 'rtl' : 'ltr' }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <View style={[styles.header, { backgroundColor: colors.darkBg, paddingTop: topPad + 12, flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
        <Pressable
          style={styles.backButton}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          testID="add-linked-account-back"
        >
          <Feather name={isRTL ? 'arrow-right' : 'arrow-left'} size={21} color={colors.primaryForeground} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: colors.primaryForeground, textAlign: 'center' }]}>{t('accounts.addTitle')}</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: bottomPad + 28 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Text style={[styles.heading, { color: colors.foreground, textAlign }]}>{t('accounts.addHeading')}</Text>
        <Text style={[styles.subtitle, { color: colors.mutedForeground, textAlign }]}>{t('accounts.addSubtitle')}</Text>

        <View style={[styles.modeSwitch, { backgroundColor: colors.secondary }]}>
          <Pressable
            style={[styles.modeButton, mode === 'manual' && { backgroundColor: colors.card }]}
            onPress={() => setMode('manual')}
            accessibilityRole="tab"
            accessibilityState={{ selected: mode === 'manual' }}
            testID="account-mode-manual"
          >
            <Feather name="edit-3" size={15} color={mode === 'manual' ? colors.primary : colors.mutedForeground} />
            <Text style={[styles.modeText, { color: mode === 'manual' ? colors.foreground : colors.mutedForeground }]}>
              {t('accounts.manualEntry')}
            </Text>
          </Pressable>
          <Pressable
            style={[styles.modeButton, mode === 'openBanking' && { backgroundColor: colors.card }]}
            onPress={() => setMode('openBanking')}
            accessibilityRole="tab"
            accessibilityState={{ selected: mode === 'openBanking' }}
            testID="account-mode-open-banking"
          >
            <Feather name="shield" size={15} color={mode === 'openBanking' ? colors.primary : colors.mutedForeground} />
            <Text style={[styles.modeText, { color: mode === 'openBanking' ? colors.foreground : colors.mutedForeground }]}>
              {t('accounts.openBanking')}
            </Text>
          </Pressable>
        </View>

        {mode === 'manual' ? (
          <>
            <View style={[styles.formCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={styles.field}>
                <Text style={[styles.fieldLabel, { color: colors.foreground, textAlign }]}>{t('accounts.bankName')}</Text>
                <TextInput
                  style={[styles.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background, textAlign, writingDirection: isRTL ? 'rtl' : 'ltr' }]}
                  value={bankName}
                  onChangeText={setBankName}
                  placeholder={t('accounts.bankNamePlaceholder')}
                  placeholderTextColor={colors.mutedForeground}
                  autoCapitalize="words"
                  returnKeyType="next"
                  accessibilityLabel={t('accounts.bankName')}
                  testID="linked-account-bank-name"
                />
              </View>
              <View style={styles.field}>
                <Text style={[styles.fieldLabel, { color: colors.foreground, textAlign }]}>{t('accounts.accountId')}</Text>
                <TextInput
                  style={[styles.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background, textAlign: isRTL ? 'right' : 'left', writingDirection: 'ltr' }]}
                  value={accountId}
                  onChangeText={setAccountId}
                  placeholder="NBE-2003948812"
                  placeholderTextColor={colors.mutedForeground}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  returnKeyType="next"
                  accessibilityLabel={t('accounts.accountId')}
                  testID="linked-account-account-id"
                />
              </View>
              <View style={styles.field}>
                <Text style={[styles.fieldLabel, { color: colors.foreground, textAlign }]}>{t('accounts.iban')}</Text>
                <TextInput
                  style={[styles.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background, textAlign: isRTL ? 'right' : 'left', writingDirection: 'ltr' }]}
                  value={iban}
                  onChangeText={(value) => setIban(formatIban(value))}
                  placeholder="EG80 0003 0001 0000 0002 0039 4881 2"
                  placeholderTextColor={colors.mutedForeground}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  maxLength={42}
                  accessibilityLabel={t('accounts.iban')}
                  testID="linked-account-iban"
                />
                <Text style={[styles.helperText, { color: colors.mutedForeground, textAlign }]}>{t('accounts.ibanHelp')}</Text>
              </View>
              <View style={styles.field}>
                <Text style={[styles.fieldLabel, { color: colors.foreground, textAlign }]}>{t('accounts.currency')}</Text>
                <Pressable
                  style={[styles.input, styles.selectInput, { borderColor: colors.border, backgroundColor: colors.background }]}
                  onPress={() => setCurrencyPickerOpen(true)}
                  accessibilityRole="button"
                  accessibilityLabel={t('accounts.currency')}
                  testID="linked-account-currency"
                >
                  <Text style={[styles.selectText, { color: colors.foreground, textAlign }]}>{currency}</Text>
                  <Feather name="chevron-down" size={18} color={colors.mutedForeground} />
                </Pressable>
              </View>
            </View>
            <View style={[styles.safetyNote, { backgroundColor: colors.secondary }]}>
              <Feather name="lock" size={16} color={colors.primary} />
              <Text style={[styles.safetyText, { color: colors.secondaryForeground, textAlign }]}>{t('accounts.manualSafety')}</Text>
            </View>
            <Pressable
              style={[styles.saveButton, { backgroundColor: colors.primary }, saving && styles.disabled]}
              onPress={() => void saveAccount()}
              disabled={saving}
              accessibilityRole="button"
              testID="save-linked-account"
            >
              <Text style={[styles.saveText, { color: colors.primaryForeground }]}>{saving ? t('common.loading') : t('accounts.saveAccount')}</Text>
              <Feather name={isRTL ? 'arrow-left' : 'arrow-right'} size={18} color={colors.primaryForeground} />
            </Pressable>
          </>
        ) : (
          <View style={styles.openBankingContent}>
            <View style={[styles.unavailableBanner, { backgroundColor: colors.secondary, borderColor: colors.border }]}>
              <View style={[styles.statusIcon, { backgroundColor: colors.card }]}>
                <Feather name="clock" size={18} color={colors.primary} />
              </View>
              <View style={styles.bannerCopy}>
                <Text style={[styles.bannerTitle, { color: colors.foreground, textAlign }]}>{t('accounts.openBankingUnavailableTitle')}</Text>
                <Text style={[styles.bannerBody, { color: colors.mutedForeground, textAlign }]}>{t('accounts.openBankingUnavailable')}</Text>
              </View>
            </View>
            <Text style={[styles.sectionTitle, { color: colors.foreground }]}>{t('accounts.openBankingStepsTitle')}</Text>
            <View style={styles.stepsList}>
              {[
                ['accounts.openStep1Title', 'accounts.openStep1Body'],
                ['accounts.openStep2Title', 'accounts.openStep2Body'],
                ['accounts.openStep3Title', 'accounts.openStep3Body'],
                ['accounts.openStep4Title', 'accounts.openStep4Body'],
              ].map(([titleKey, bodyKey], index) => (
                <View key={titleKey} style={[styles.stepCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <View style={[styles.stepNumber, { backgroundColor: colors.primary }]}>
                    <Text style={[styles.stepNumberText, { color: colors.primaryForeground }]}>{index + 1}</Text>
                  </View>
                  <View style={styles.stepCopy}>
                    <Text style={[styles.stepTitle, { color: colors.foreground }]}>{t(titleKey)}</Text>
                    <Text style={[styles.stepBody, { color: colors.mutedForeground }]}>{t(bodyKey)}</Text>
                  </View>
                </View>
              ))}
            </View>
            <View style={[styles.consentNote, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Feather name="eye" size={17} color={colors.primary} />
              <Text style={[styles.consentText, { color: colors.foreground }]}>{t('accounts.readOnlyConsent')}</Text>
            </View>
            <View style={[styles.credentialWarning, { backgroundColor: colors.secondary }]}>
              <Feather name="shield" size={17} color={colors.primary} />
              <Text style={[styles.safetyText, { color: colors.secondaryForeground }]}>{t('accounts.credentialsWarning')}</Text>
            </View>
            <Pressable
              style={[styles.saveButton, { backgroundColor: colors.muted }]}
              disabled
              accessibilityRole="button"
              accessibilityState={{ disabled: true }}
              testID="open-banking-unavailable"
            >
              <Text style={[styles.saveText, { color: colors.mutedForeground }]}>{t('accounts.openBankingUnavailableButton')}</Text>
              <Feather name="lock" size={16} color={colors.mutedForeground} />
            </Pressable>
          </View>
        )}
      </ScrollView>
      <OptionPicker
        visible={currencyPickerOpen}
        title={t('accounts.currency')}
        options={CURRENCIES.map((code) => ({ value: code, label: code }))}
        selected={currency}
        onSelect={setCurrency}
        onClose={() => setCurrencyPickerOpen(false)}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    paddingHorizontal: 20,
    paddingBottom: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: '#FFFFFF', fontSize: 18, fontFamily: 'Inter_600SemiBold' },
  headerSpacer: { width: 40 },
  scroll: { flex: 1 },
  content: { padding: 20, paddingTop: 24, gap: 13 },
  heading: { fontSize: 24, lineHeight: 30, fontFamily: 'Inter_700Bold' },
  subtitle: { fontSize: 14, lineHeight: 21, fontFamily: 'Inter_400Regular', marginTop: -7 },
  modeSwitch: { flexDirection: 'row', padding: 4, borderRadius: 14, marginTop: 7 },
  modeButton: {
    minHeight: 42,
    flex: 1,
    borderRadius: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 5,
  },
  modeText: { fontSize: 12, fontFamily: 'Inter_600SemiBold' },
  formCard: { borderWidth: 1, borderRadius: 20, padding: 16, gap: 18, marginTop: 5 },
  field: { gap: 8 },
  fieldLabel: { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 13, fontSize: 14, fontFamily: 'Inter_400Regular' },
  selectInput: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  selectText: { flex: 1, fontSize: 14, fontFamily: 'Inter_500Medium' },
  helperText: { fontSize: 11, lineHeight: 16, fontFamily: 'Inter_400Regular' },
  safetyNote: { borderRadius: 14, padding: 13, flexDirection: 'row', alignItems: 'flex-start', gap: 9 },
  safetyText: { flex: 1, fontSize: 12, lineHeight: 18, fontFamily: 'Inter_400Regular' },
  saveButton: {
    minHeight: 52,
    borderRadius: 15,
    marginTop: 3,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
  },
  saveText: { fontSize: 15, fontFamily: 'Inter_600SemiBold' },
  disabled: { opacity: 0.65 },
  openBankingContent: { gap: 14, marginTop: 5 },
  unavailableBanner: { borderWidth: 1, borderRadius: 16, padding: 14, flexDirection: 'row', gap: 11 },
  statusIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  bannerCopy: { flex: 1, gap: 4 },
  bannerTitle: { fontSize: 14, fontFamily: 'Inter_600SemiBold' },
  bannerBody: { fontSize: 12, lineHeight: 18, fontFamily: 'Inter_400Regular' },
  sectionTitle: { fontSize: 16, fontFamily: 'Inter_600SemiBold', marginTop: 4 },
  stepsList: { gap: 9 },
  stepCard: { borderWidth: 1, borderRadius: 15, padding: 13, flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  stepNumber: { width: 28, height: 28, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  stepNumberText: { fontSize: 13, fontFamily: 'Inter_700Bold' },
  stepCopy: { flex: 1, gap: 3 },
  stepTitle: { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  stepBody: { fontSize: 12, lineHeight: 17, fontFamily: 'Inter_400Regular' },
  consentNote: { borderWidth: 1, borderRadius: 14, padding: 13, flexDirection: 'row', alignItems: 'flex-start', gap: 9 },
  consentText: { flex: 1, fontSize: 12, lineHeight: 18, fontFamily: 'Inter_500Medium' },
  credentialWarning: { borderRadius: 14, padding: 13, flexDirection: 'row', alignItems: 'flex-start', gap: 9 },
});