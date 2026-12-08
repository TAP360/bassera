import { Feather } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useColors } from '@/hooks/useColors';
import type { Country } from '@/hooks/useCountries';
import { useLocalization } from '@/localization';

interface CountryPickerProps {
  visible: boolean;
  countries: Country[] | undefined;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  selected: string | undefined;
  onSelect: (country: Country) => void;
  onClose: () => void;
}

/** Searchable bottom sheet over the server's country list, matching OptionPicker. */
export function CountryPicker({
  visible,
  countries,
  isLoading,
  isError,
  onRetry,
  selected,
  onSelect,
  onClose,
}: CountryPickerProps) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { isRTL, language, t } = useLocalization();
  const textAlign = isRTL ? 'right' : 'left';
  const [query, setQuery] = useState('');

  const sorted = useMemo(
    () =>
      [...(countries ?? [])].sort((a, b) =>
        a.name[language].localeCompare(b.name[language], language),
      ),
    [countries, language],
  );
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sorted;
    // Match either language so typing in English works on an Arabic screen.
    return sorted.filter(
      (c) =>
        c.name.en.toLowerCase().includes(q) ||
        c.name.ar.includes(q) ||
        c.code.toLowerCase() === q,
    );
  }, [sorted, query]);

  const close = () => {
    setQuery('');
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <Pressable
        style={styles.backdrop}
        accessibilityRole="button"
        accessibilityLabel={t('common.cancel')}
        onPress={close}
      />
      <View
        style={[
          styles.sheet,
          {
            backgroundColor: colors.card,
            paddingBottom: insets.bottom + 16,
            direction: isRTL ? 'rtl' : 'ltr',
          },
        ]}
      >
        <View style={[styles.handle, { backgroundColor: colors.border }]} />
        <Text style={[styles.title, { color: colors.foreground, textAlign }]}>
          {t('personal.countryTitle')}
        </Text>
        <TextInput
          testID="personal-country-search"
          style={[
            styles.search,
            {
              color: colors.foreground,
              borderColor: colors.border,
              textAlign,
              writingDirection: isRTL ? 'rtl' : 'ltr',
            },
          ]}
          value={query}
          onChangeText={setQuery}
          placeholder={t('personal.countrySearch')}
          placeholderTextColor={colors.mutedForeground}
          autoCorrect={false}
          autoCapitalize="none"
        />
        {isLoading ? (
          <ActivityIndicator style={styles.state} color={colors.primary} />
        ) : isError ? (
          <View style={styles.state}>
            <Text style={{ color: colors.destructive, textAlign: 'center' }}>
              {t('personal.countriesLoadError')}
            </Text>
            <Pressable accessibilityRole="button" onPress={onRetry}>
              <Text style={{ color: colors.primary, textAlign: 'center' }}>
                {t('common.retry')}
              </Text>
            </Pressable>
          </View>
        ) : (
          <FlatList
            style={styles.list}
            data={filtered}
            keyExtractor={(c) => c.code}
            keyboardShouldPersistTaps="handled"
            initialNumToRender={20}
            renderItem={({ item }) => {
              const isSelected = item.code === selected;
              return (
                <Pressable
                  testID={`personal-country-${item.code}`}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: isSelected }}
                  style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
                  onPress={() => {
                    close();
                    if (!isSelected) onSelect(item);
                  }}
                >
                  <Text
                    style={[styles.label, { color: colors.foreground, textAlign }]}
                    numberOfLines={1}
                  >
                    {item.name[language]}
                  </Text>
                  {isSelected ? <Feather name="check" size={20} color="#2E3192" /> : null}
                </Pressable>
              );
            }}
          />
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginBottom: 14 },
  title: { fontSize: 18, fontFamily: 'Inter_700Bold', marginBottom: 12 },
  search: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
    fontFamily: 'Inter_400Regular',
    marginBottom: 4,
  },
  list: { maxHeight: 420 },
  state: { paddingVertical: 32, gap: 12, alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, gap: 12 },
  label: { flex: 1, fontSize: 16, fontFamily: 'Inter_500Medium' },
});
