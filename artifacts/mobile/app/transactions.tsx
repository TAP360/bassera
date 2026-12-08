import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";

import { TransactionRow } from "@/components/TransactionRow";
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  type CategoryCode,
} from "@/constants/categories";
import { useColors } from "@/hooks/useColors";
import { useTransactions } from "@/hooks/useRecentTransactions";
import { useLocalization } from "@/localization";

type TypeFilter = "all" | "income" | "expense";

export default function TransactionsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const { t, isRTL } = useLocalization();
  const textAlign = isRTL ? "right" : "left";
  const rowDirection = isRTL ? "row-reverse" : "row";
  const topPad = Platform.OS === "web" ? insets.top + 67 : insets.top;
  const bottomPad = Platform.OS === "web" ? 34 : insets.bottom;

  const query = useTransactions();
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [category, setCategory] = useState<CategoryCode | null>(null);

  // Category chips follow the type filter so only relevant categories are offered.
  const categoryOptions =
    typeFilter === "income"
      ? INCOME_CATEGORIES
      : typeFilter === "expense"
        ? EXPENSE_CATEGORIES
        : [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES];

  const transactions = useMemo(
    () =>
      (query.data ?? []).filter(
        (tx) =>
          (typeFilter === "all" || tx.type === typeFilter) &&
          (!category || tx.categoryCode === category),
      ),
    [query.data, typeFilter, category],
  );

  const totals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of transactions) {
      if (tx.amount >= 0) income += tx.amount;
      else expense += tx.amount;
    }
    return { income, expense };
  }, [transactions]);
  const currency = query.data?.[0]?.currency ?? "EGP";

  const selectType = (next: TypeFilter) => {
    Haptics.selectionAsync();
    setTypeFilter(next);
    // Drop a category that doesn't belong to the newly selected type.
    if (next !== "all" && category) {
      const list = next === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
      if (!list.some((c) => c.code === category)) setCategory(null);
    }
  };

  const selectCategory = (next: CategoryCode | null) => {
    Haptics.selectionAsync();
    setCategory(next);
  };

  const clearFilters = () => {
    setTypeFilter("all");
    setCategory(null);
  };

  const typeOptions: { key: TypeFilter; label: string }[] = [
    { key: "all", label: t("transactions.all") },
    { key: "income", label: t("data.income") },
    { key: "expense", label: t("home.expense") },
  ];
  const hasFilters = typeFilter !== "all" || category !== null;

  const header = (
    <View style={styles.listHeader}>
      <View style={[styles.summary, { flexDirection: rowDirection }]}>
        <View style={[styles.summaryCard, { backgroundColor: colors.card }]}>
          <Text style={[styles.summaryLabel, { color: colors.mutedForeground, textAlign }]}>
            {t("data.income")}
          </Text>
          <Text style={[styles.summaryValue, { color: "#22C55E", textAlign }]}>
            +{totals.income.toLocaleString()} {currency}
          </Text>
        </View>
        <View style={[styles.summaryCard, { backgroundColor: colors.card }]}>
          <Text style={[styles.summaryLabel, { color: colors.mutedForeground, textAlign }]}>
            {t("home.expense")}
          </Text>
          <Text style={[styles.summaryValue, { color: "#F37021", textAlign }]}>
            {totals.expense.toLocaleString()} {currency}
          </Text>
        </View>
      </View>
      <View style={[styles.countLine, { flexDirection: rowDirection }]}>
        <Text style={[styles.countText, { color: colors.mutedForeground }]}>
          {t("transactions.count", { count: transactions.length })}
        </Text>
        {hasFilters && (
          <Pressable onPress={clearFilters} accessibilityRole="button" testID="transactions-clear">
            <Text style={[styles.clearText, { color: colors.primary }]}>
              {t("transactions.clearFilters")}
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );

  return (
    <View
      style={[styles.screen, { backgroundColor: colors.background, direction: isRTL ? "rtl" : "ltr" }]}
    >
      <LinearGradient
        colors={[colors.darkBg, colors.indigo, colors.purple]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.header, { paddingTop: topPad + 12 }]}
      >
        <View style={[styles.headerRow, { flexDirection: rowDirection }]}>
          <Pressable
            style={styles.backButton}
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel={t("common.back")}
            testID="transactions-back"
          >
            <Feather name={isRTL ? "arrow-right" : "arrow-left"} size={21} color="#FFFFFF" />
          </Pressable>
          <Text style={[styles.headerTitle, { textAlign }]}>{t("transactions.title")}</Text>
        </View>

        <View style={[styles.segment, { flexDirection: rowDirection }]}>
          {typeOptions.map((option) => {
            const active = typeFilter === option.key;
            return (
              <Pressable
                key={option.key}
                style={[styles.segmentItem, active && styles.segmentItemActive]}
                onPress={() => selectType(option.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                testID={`transactions-type-${option.key}`}
              >
                <Text style={[styles.segmentText, active && { color: colors.darkBg }]}>
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </LinearGradient>

      <View style={[styles.chipsBar, { borderBottomColor: colors.border }]}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.chips, { flexDirection: rowDirection }]}
        >
          {[{ code: null, label: "transactions.allCategories", emoji: "🗂️", color: colors.primary }, ...categoryOptions].map(
            (option) => {
              const active = category === option.code;
              return (
                <Pressable
                  key={option.code ?? "all"}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? option.color + "22" : colors.card,
                      borderColor: active ? option.color : colors.border,
                    },
                  ]}
                  onPress={() => selectCategory(option.code)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  testID={`transactions-category-${option.code ?? "all"}`}
                >
                  <Text style={styles.chipEmoji}>{option.emoji}</Text>
                  <Text
                    style={[
                      styles.chipText,
                      { color: active ? option.color : colors.foreground },
                    ]}
                  >
                    {t(option.label)}
                  </Text>
                </Pressable>
              );
            },
          )}
        </ScrollView>
      </View>

      {query.isPending && query.fetchStatus !== "idle" ? (
        <ActivityIndicator style={styles.loading} color={colors.primary} />
      ) : query.isError && !query.data ? (
        <View style={styles.state}>
          <Feather name="wifi-off" size={28} color={colors.mutedForeground} />
          <Text style={[styles.stateText, { color: colors.mutedForeground }]}>
            {t("transactions.loadError")}
          </Text>
          <Pressable onPress={() => void query.refetch()} accessibilityRole="button">
            <Text style={[styles.clearText, { color: colors.primary }]}>{t("common.retry")}</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={transactions}
          keyExtractor={(tx) => tx.id}
          renderItem={({ item }) => <TransactionRow transaction={item} />}
          ListHeaderComponent={header}
          contentContainerStyle={[styles.content, { paddingBottom: bottomPad + 28 }]}
          refreshControl={
            <RefreshControl
              refreshing={query.isRefetching}
              onRefresh={() => void query.refetch()}
              tintColor={colors.primary}
            />
          }
          ListEmptyComponent={
            <View style={styles.state}>
              <Feather name={hasFilters ? "filter" : "inbox"} size={28} color={colors.mutedForeground} />
              <Text style={[styles.stateText, { color: colors.mutedForeground }]}>
                {t(hasFilters ? "transactions.noMatches" : "home.noTransactions")}
              </Text>
            </View>
          }
          showsVerticalScrollIndicator={false}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { paddingHorizontal: 20, paddingBottom: 16, gap: 16 },
  headerRow: { alignItems: "center", gap: 12 },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { flex: 1, fontSize: 20, fontFamily: "Inter_600SemiBold", color: "#FFFFFF" },
  segment: {
    backgroundColor: "rgba(255,255,255,0.12)",
    borderRadius: 14,
    padding: 4,
  },
  segmentItem: { flex: 1, borderRadius: 10, paddingVertical: 8, alignItems: "center" },
  segmentItemActive: { backgroundColor: "#FFFFFF" },
  segmentText: { color: "#FFFFFF", fontSize: 13, fontFamily: "Inter_600SemiBold" },
  chipsBar: { borderBottomWidth: 1 },
  chips: { gap: 8, paddingHorizontal: 20, paddingVertical: 12 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipEmoji: { fontSize: 14 },
  chipText: { fontSize: 13, fontFamily: "Inter_500Medium" },
  content: { paddingHorizontal: 20, paddingTop: 16 },
  listHeader: { gap: 12, marginBottom: 12 },
  summary: { gap: 10 },
  summaryCard: { flex: 1, borderRadius: 16, padding: 14, gap: 4 },
  summaryLabel: { fontSize: 12, fontFamily: "Inter_500Medium" },
  summaryValue: { fontSize: 16, fontFamily: "Inter_700Bold" },
  countLine: { justifyContent: "space-between", alignItems: "center" },
  countText: { fontSize: 12, fontFamily: "Inter_500Medium" },
  clearText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  loading: { marginTop: 40 },
  state: { alignItems: "center", gap: 10, paddingVertical: 48, paddingHorizontal: 32 },
  stateText: { fontSize: 14, fontFamily: "Inter_400Regular", textAlign: "center" },
});
