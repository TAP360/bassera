import { Feather } from "@expo/vector-icons";
import React from "react";
import { StyleSheet, Text, View } from "react-native";

import { useColors } from "@/hooks/useColors";
import type { RecentTransaction } from "@/hooks/useRecentTransactions";
import { useLocalization } from "@/localization";

const INCOME_COLOR = "#22C55E";
const EXPENSE_COLOR = "#F37021";

/** One transaction card, shared by Home and the All Transactions screen. */
export function TransactionRow({ transaction: tx }: { transaction: RecentTransaction }) {
  const colors = useColors();
  const { isRTL } = useLocalization();
  const textAlign = isRTL ? "right" : "left";
  const color = tx.type === "income" ? INCOME_COLOR : EXPENSE_COLOR;

  return (
    <View style={[styles.row, { backgroundColor: colors.card }]}>
      <View style={[styles.icon, { backgroundColor: color + "20" }]}>
        <Feather
          name={tx.type === "income" ? "arrow-down-left" : "arrow-up-right"}
          size={18}
          color={color}
        />
      </View>
      <View style={styles.info}>
        <Text style={[styles.title, { color: colors.foreground, textAlign }]} numberOfLines={1}>
          {tx.title}
        </Text>
        <Text style={[styles.category, { color: colors.mutedForeground, textAlign }]} numberOfLines={1}>
          {tx.category}
        </Text>
      </View>
      <View style={styles.right}>
        <Text style={[styles.amount, { color, textAlign }]}>
          {tx.type === "income" ? "+" : ""}
          {tx.amount.toLocaleString()} {tx.currency}
        </Text>
        <Text style={[styles.date, { color: colors.mutedForeground, textAlign }]}>{tx.date}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 16,
    padding: 14,
    gap: 12,
    marginBottom: 8,
    shadowColor: "#000",
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  info: { flex: 1 },
  title: { fontSize: 14, fontFamily: "Inter_500Medium", marginBottom: 2 },
  category: { fontSize: 12, fontFamily: "Inter_400Regular" },
  right: { alignItems: "flex-end" },
  amount: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  date: { fontSize: 11, fontFamily: "Inter_400Regular", marginTop: 2 },
});
