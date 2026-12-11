import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { MPIN_LENGTH } from "@/stores/mpinStore";

interface PinPadProps {
  value: string;
  onChange: (value: string) => void;
  /** Called with the full PIN once the last digit is entered. */
  onComplete?: (value: string) => void;
  disabled?: boolean;
  error?: string | null;
  /** Optional key in the bottom-left corner, e.g. a Face ID button. */
  extraKey?: { icon: React.ComponentProps<typeof Feather>["name"]; label: string; onPress: () => void };
  length?: number;
  deleteLabel?: string;
}

const ROWS = [["1", "2", "3"], ["4", "5", "6"], ["7", "8", "9"]];

/** PIN dots plus a numeric keypad, for dark gradient backgrounds. Digits always read left to right. */
export function PinPad({ value, onChange, onComplete, disabled, error, extraKey, length = MPIN_LENGTH, deleteLabel = "Delete" }: PinPadProps) {
  const press = (digit: string) => {
    if (disabled || value.length >= length) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    const next = value + digit;
    onChange(next);
    if (next.length === length) onComplete?.(next);
  };
  const backspace = () => {
    if (disabled || !value) return;
    onChange(value.slice(0, -1));
  };

  return (
    <View style={styles.container}>
      <View style={styles.dots} accessibilityLabel={`${value.length} / ${length}`}>
        {Array.from({ length }, (_, index) => (
          <View
            key={index}
            style={[styles.dot, index < value.length && styles.dotFilled, !!error && styles.dotError]}
          />
        ))}
      </View>
      <Text style={styles.error} accessibilityLiveRegion="polite" accessibilityRole={error ? "alert" : undefined}>
        {error ?? " "}
      </Text>
      <View style={styles.pad}>
        {ROWS.map((row) => (
          <View key={row.join("")} style={styles.row}>
            {row.map((digit) => (
              <Key key={digit} label={digit} onPress={() => press(digit)} disabled={disabled} />
            ))}
          </View>
        ))}
        <View style={styles.row}>
          {extraKey ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={extraKey.label}
              disabled={disabled}
              onPress={extraKey.onPress}
              style={({ pressed }) => [styles.key, styles.keyGhost, pressed && styles.keyPressed]}
            >
              <Feather name={extraKey.icon} size={26} color="#FFFFFF" />
            </Pressable>
          ) : (
            <View style={[styles.key, styles.keyGhost]} />
          )}
          <Key label="0" onPress={() => press("0")} disabled={disabled} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={deleteLabel}
            disabled={disabled || !value}
            onPress={backspace}
            onLongPress={() => !disabled && onChange("")}
            style={({ pressed }) => [styles.key, styles.keyGhost, pressed && styles.keyPressed]}
          >
            <Feather name="delete" size={24} color={value ? "#FFFFFF" : "rgba(255,255,255,0.35)"} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function Key({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.key, pressed && styles.keyPressed, disabled && { opacity: 0.5 }]}
    >
      <Text style={styles.keyText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: "center", alignSelf: "stretch", direction: "ltr" },
  dots: { flexDirection: "row", gap: 16, marginTop: 8 },
  dot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.6)",
  },
  dotFilled: { backgroundColor: "#FFFFFF", borderColor: "#FFFFFF" },
  dotError: { borderColor: "#FCA5A5" },
  error: {
    color: "#FCA5A5",
    fontSize: 14,
    fontFamily: "Inter_500Medium",
    textAlign: "center",
    minHeight: 40,
    marginTop: 12,
    paddingHorizontal: 16,
  },
  pad: { gap: 16, marginTop: 8 },
  row: { flexDirection: "row", gap: 28, justifyContent: "center" },
  key: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  keyGhost: { backgroundColor: "transparent" },
  keyPressed: { backgroundColor: "rgba(255,255,255,0.28)" },
  keyText: { color: "#FFFFFF", fontSize: 28, fontFamily: "Inter_500Medium" },
});
