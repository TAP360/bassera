import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';

import { CountryPicker } from '@/components/CountryPicker';
import { OptionPicker } from '@/components/OptionPicker';
import {
  useCountries,
  useUpdateCountry,
  type Country,
} from '@/hooks/useCountries';
import { useColors } from '@/hooks/useColors';
import { useLocalization } from '@/localization';
import { useConsumerProfileUpdate } from '@/hooks/useConsumerProfileUpdate';
import { useAvatar } from '@/hooks/useAvatar';
import { useProfile } from '@/hooks/useProfile';
import { useFinancialProfile } from '@/hooks/useFinancialProfile';
import { useSavePreferences } from '@/hooks/usePreferences';
import { authErrorMessage } from '@/utils/authErrors';
import {
  getCountryAlpha2,
  getCountryName,
  getCurrencyCountryCode,
} from '@/utils/countries';
import {
  CURRENCIES,
  usePreferencesStore,
  type Preferences,
} from '@/stores/preferencesStore';
import { useAuthStore } from '@/stores/authStore';

export default function PersonalInfoScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const { profile } = useProfile();
  const financialProfile = useFinancialProfile();
  const avatar = useAvatar();
  const { t, isRTL, language } = useLocalization();
  const textAlign = isRTL ? 'right' : 'left';
  const profileUpdate = useConsumerProfileUpdate();
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState(profile.name);
  const email = profile.email;
  const phone = useAuthStore((identity) => identity.phone) ?? '';
  const currency = usePreferencesStore((state) => state.currency);
  const savePreferences = useSavePreferences();
  const [currencyPickerVisible, setCurrencyPickerVisible] = useState(false);
  const [countryPickerVisible, setCountryPickerVisible] = useState(false);
  const countries = useCountries();
  const updateCountry = useUpdateCountry();
  // The PUT response is the newest truth until the refetched profiles catch up.
  const [savedCountry, setSavedCountry] = useState<Country | null>(null);
  const currentCountryCode =
    savedCountry?.code ??
    getCountryAlpha2(financialProfile.data?.country) ??
    getCountryAlpha2(profile.demographics?.countryCode);
  const country =
    savedCountry?.name[language] ??
    getCountryName(financialProfile.data?.country, language) ??
    getCountryName(profile.demographics?.countryCode, language) ??
    getCountryName(getCurrencyCountryCode(currency), language) ??
    t('personal.countryUnavailable');
  const [changed, setChanged] = useState(false);

  const topPad = Platform.OS === 'web' ? insets.top + 67 : insets.top;
  const botPad = Platform.OS === 'web' ? 24 : insets.bottom;

  const handleChange = (setter: (v: string) => void) => (v: string) => {
    setter(v);
    setChanged(true);
  };

  const handleSave = async () => {
    if (!name.trim()) {
      Alert.alert(
        t('personal.nameRequired'),
        t('personal.nameRequiredMessage'),
      );
      return;
    }
    if (saving) return;
    setSaving(true);
    try {
      await profileUpdate.update({ name: name.trim() });
    } catch (error) {
      const message = authErrorMessage(error, language);
      if (Platform.OS === 'web') window.alert(message);
      else Alert.alert(t('personal.title'), message);
      return;
    } finally {
      setSaving(false);
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setChanged(false);
    if (Platform.OS === 'web') {
      window.alert(`${t('personal.saved')}\n${t('personal.savedMessage')}`);
      router.back();
    } else {
      Alert.alert(t('personal.saved'), t('personal.savedMessage'), [
        { text: t('common.ok'), onPress: () => router.back() },
      ]);
    }
  };

  const changeCurrency = async (next: Preferences['currency']) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      await savePreferences.save({ currency: next });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      const message = authErrorMessage(error, language);
      if (Platform.OS === 'web') window.alert(message);
      else Alert.alert(t('personal.currency'), message);
    }
  };

  const changeCountry = async (next: Country) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      const result = await updateCountry.mutateAsync(next.code);
      setSavedCountry(result.country);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      const message = authErrorMessage(error, language);
      if (Platform.OS === 'web') window.alert(message);
      else Alert.alert(t('personal.countryTitle'), message);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{
        flex: 1,
        backgroundColor: colors.background,
        direction: isRTL ? 'rtl' : 'ltr',
      }}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <LinearGradient
        colors={['#0B1026', '#1A1040']}
        style={[
          styles.header,
          {
            paddingTop: topPad + 12,
            flexDirection: isRTL ? 'row-reverse' : 'row',
          },
        ]}
      >
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <Feather
            name={isRTL ? 'arrow-right' : 'arrow-left'}
            size={22}
            color="#FFFFFF"
          />
        </Pressable>
        <Text style={[styles.headerTitle, { textAlign: 'center' }]}>
          {t('personal.title')}
        </Text>
        <View style={{ width: 40 }} />
      </LinearGradient>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[styles.body, { paddingBottom: botPad + 40 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.avatarSection}>
          <View style={styles.avatarFrame}>
            <LinearGradient
              colors={['#2E3192', '#92278F']}
              style={styles.avatarCircle}
            >
              {avatar?.uri ? (
                <Image
                  source={{ uri: avatar.uri }}
                  style={styles.avatarPhoto}
                />
              ) : (
                <Text style={styles.avatarLetter}>
                  {(name.trim() || '?')[0]?.toUpperCase()}
                </Text>
              )}
              {avatar?.isUploading ? (
                <View style={styles.avatarBusy}>
                  <ActivityIndicator color="#FFFFFF" />
                </View>
              ) : null}
            </LinearGradient>
          </View>
          <Pressable
            style={[
              styles.editAvatarBtn,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
            accessibilityRole="button"
            disabled={avatar.isUploading}
            onPress={avatar.choosePhoto}
          >
            <Feather name="camera" size={14} color={colors.foreground} />
            <Text style={[styles.editAvatarText, { color: colors.foreground }]}>
              {t('personal.changePhoto')}
            </Text>
          </Pressable>
        </View>

        <View style={[styles.section, { backgroundColor: colors.card }]}>
          <Text
            style={[
              styles.sectionLabel,
              {
                color: colors.mutedForeground,
                textAlign,
                letterSpacing: isRTL ? 0 : 0.8,
              },
            ]}
          >
            {t('personal.fullName')}
          </Text>
          <TextInput
            testID="personal-name"
            style={[
              styles.input,
              {
                color: colors.foreground,
                borderBottomColor: colors.border,
                textAlign,
                writingDirection: isRTL ? 'rtl' : 'ltr',
              },
            ]}
            value={name}
            onChangeText={handleChange(setName)}
            placeholder={t('personal.fullNamePlaceholder')}
            placeholderTextColor={colors.mutedForeground}
            returnKeyType="next"
          />
        </View>

        <View style={[styles.section, { backgroundColor: colors.card }]}>
          <Text
            style={[
              styles.sectionLabel,
              {
                color: colors.mutedForeground,
                textAlign,
                letterSpacing: isRTL ? 0 : 0.8,
              },
            ]}
          >
            {t('personal.email')}
          </Text>
          <TextInput
            style={[
              styles.input,
              {
                color: colors.foreground,
                borderBottomColor: colors.border,
                textAlign: 'left',
                writingDirection: 'ltr',
              },
            ]}
            value={email}
            editable={false}
            placeholder={t('personal.emailPlaceholder')}
            placeholderTextColor={colors.mutedForeground}
            keyboardType="email-address"
            autoCapitalize="none"
            returnKeyType="next"
          />
        </View>

        <View style={[styles.section, { backgroundColor: colors.card }]}>
          <Text
            style={[
              styles.sectionLabel,
              {
                color: colors.mutedForeground,
                textAlign,
                letterSpacing: isRTL ? 0 : 0.8,
              },
            ]}
          >
            {t('personal.phone')}
          </Text>
          <TextInput
            style={[
              styles.input,
              {
                color: colors.foreground,
                borderBottomColor: colors.border,
                textAlign: 'left',
                writingDirection: 'ltr',
              },
            ]}
            value={phone}
            editable={false}
            placeholder={t('personal.phonePlaceholder')}
            placeholderTextColor={colors.mutedForeground}
            keyboardType="phone-pad"
            returnKeyType="next"
          />
        </View>

        <View style={[styles.section, { backgroundColor: colors.card }]}>
          <Text
            style={[styles.sectionLabel, { color: colors.mutedForeground }]}
          >
            {t('personal.country')}
          </Text>
          <Pressable
            testID="personal-country"
            style={[
              styles.input,
              styles.picker,
              {
                borderBottomColor: colors.border,
                flexDirection: isRTL ? 'row-reverse' : 'row',
              },
              updateCountry.isPending && { opacity: 0.6 },
            ]}
            accessibilityRole="button"
            accessibilityLabel={t('personal.countryTitle')}
            disabled={updateCountry.isPending}
            onPress={() => setCountryPickerVisible(true)}
          >
            <Text
              style={[
                styles.pickerText,
                { color: colors.foreground, textAlign, flex: 1 },
              ]}
            >
              {country}
            </Text>
            {updateCountry.isPending ? (
              <ActivityIndicator size="small" color={colors.mutedForeground} />
            ) : (
              <Feather
                name="chevron-down"
                size={16}
                color={colors.mutedForeground}
              />
            )}
          </Pressable>
          {financialProfile.isError &&
            !financialProfile.isFinancialProfileMissing && (
              <View style={styles.countryError}>
                <Text
                  accessibilityRole="alert"
                  style={{ color: colors.destructive, textAlign }}
                >
                  {t('personal.countryLoadError')}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  disabled={financialProfile.isFetching}
                  onPress={() => void financialProfile.refetch()}
                >
                  <Text style={{ color: colors.primary, textAlign }}>
                    {t('common.retry')}
                  </Text>
                </Pressable>
              </View>
            )}
        </View>

        <View style={[styles.section, { backgroundColor: colors.card }]}>
          <Text
            style={[
              styles.sectionLabel,
              {
                color: colors.mutedForeground,
                textAlign,
                letterSpacing: isRTL ? 0 : 0.8,
              },
            ]}
          >
            {t('personal.currency')}
          </Text>
          <Pressable
            style={[
              styles.input,
              styles.picker,
              {
                borderBottomColor: colors.border,
                flexDirection: isRTL ? 'row-reverse' : 'row',
              },
            ]}
            accessibilityRole="button"
            onPress={() => setCurrencyPickerVisible(true)}
          >
            <Text
              style={[
                styles.pickerText,
                { color: colors.foreground, textAlign, flex: 1 },
              ]}
            >
              {currency}
            </Text>
            <Feather
              name="chevron-down"
              size={16}
              color={colors.mutedForeground}
            />
          </Pressable>
        </View>

        <Pressable
          testID="personal-save"
          style={[styles.saveBtn, (!changed || saving) && { opacity: 0.45 }]}
          onPress={handleSave}
          disabled={!changed || saving}
        >
          <LinearGradient
            colors={['#2E3192', '#92278F', '#F37021']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.saveBtnGrad}
          >
            <Text style={styles.saveBtnText}>
              {saving ? t('common.loading') : t('personal.save')}
            </Text>
          </LinearGradient>
        </Pressable>
      </ScrollView>
      <OptionPicker
        visible={currencyPickerVisible}
        title={t('profile.currencyTitle')}
        options={CURRENCIES.map((code) => ({
          value: code,
          label: code,
          description: t(`currency.${code}`),
        }))}
        selected={currency}
        onSelect={(next) => void changeCurrency(next)}
        onClose={() => setCurrencyPickerVisible(false)}
      />
      <CountryPicker
        visible={countryPickerVisible}
        countries={countries.data}
        isLoading={countries.isPending && countries.fetchStatus !== 'idle'}
        isError={countries.isError}
        onRetry={() => void countries.refetch()}
        selected={currentCountryCode}
        onSelect={(next) => void changeCountry(next)}
        onClose={() => setCountryPickerVisible(false)}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 20,
    paddingBottom: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontFamily: 'Inter_600SemiBold',
    color: '#FFFFFF',
  },
  body: { padding: 20, gap: 12 },
  avatarSection: { alignItems: 'center', paddingVertical: 16, gap: 12 },
  avatarFrame: { width: 88, height: 88, borderRadius: 44, overflow: 'hidden' },
  avatarCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLetter: { fontSize: 40, fontFamily: 'Inter_700Bold', color: '#FFFFFF' },
  avatarBusy: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(11,16,38,0.55)',
  },
  avatarPhoto: { width: '100%', height: '100%', borderRadius: 44 },
  editAvatarBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
  },
  editAvatarText: { fontSize: 13, fontFamily: 'Inter_500Medium' },
  section: {
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 4,
  },
  sectionLabel: {
    fontSize: 11,
    fontFamily: 'Inter_600SemiBold',
    letterSpacing: 0.8,
    marginBottom: 6,
  },
  input: {
    fontSize: 16,
    fontFamily: 'Inter_400Regular',
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  picker: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pickerText: { fontSize: 16, fontFamily: 'Inter_400Regular' },
  countryError: { gap: 8, paddingVertical: 12 },
  saveBtn: { borderRadius: 16, overflow: 'hidden', marginTop: 8 },
  saveBtnGrad: { paddingVertical: 16, alignItems: 'center' },
  saveBtnText: {
    fontSize: 17,
    fontFamily: 'Inter_600SemiBold',
    color: '#FFFFFF',
  },
});
