import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PinPad } from "@/components/PinPad";
import { useSignOut } from "@/hooks/useSignOut";
import { useLocalization } from "@/localization";
import { clearMpin, isWeakPin, setMpin, useMpinStore, verifyMpin } from "@/stores/mpinStore";

type Mode = "create" | "change" | "disable";
type Step = "current" | "new" | "confirm";

/**
 * Creates, changes or turns off the MPIN.
 * Params: mode = create | change | disable; offer = "1" when shown after sign-in (adds "Skip").
 */
export default function MpinSetupScreen() {
  const params = useLocalSearchParams<{ mode?: string; offer?: string }>();
  const enabled = useMpinStore((state) => state.enabled);
  const mode: Mode = params.mode === "change" || params.mode === "disable" ? params.mode : "create";
  const isOffer = params.offer === "1";
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useLocalization();
  const signOut = useSignOut();
  const [step, setStep] = useState<Step>(mode !== "create" && enabled ? "current" : "new");
  const [pin, setPin] = useState("");
  const [firstPin, setFirstPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)/home");
  };

  const fail = (message: string) => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
    setPin("");
    setError(message);
  };

  const finish = async (action: () => Promise<void>, doneMessage: string) => {
    await action();
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    Alert.alert(t("mpin.title"), doneMessage, [{ text: t("common.ok") }]);
    close();
  };

  const handleComplete = async (value: string) => {
    if (busy) return;
    setBusy(true);
    try {
      if (step === "current") {
        const result = await verifyMpin(value);
        if (result.status === "wrong") return fail(t("mpin.wrongPin", { count: result.remaining }));
        if (result.status === "locked") {
          Alert.alert(t("mpin.lockedOutTitle"), t("mpin.lockedOutMessage"), [{ text: t("common.ok") }]);
          await signOut().catch(() => undefined);
          return;
        }
        if (mode === "disable") return await finish(clearMpin, t("mpin.disabled"));
        setPin("");
        setError(null);
        setStep("new");
        return;
      }
      if (step === "new") {
        if (isWeakPin(value)) return fail(t("mpin.tooSimple"));
        setFirstPin(value);
        setPin("");
        setError(null);
        setStep("confirm");
        return;
      }
      if (value !== firstPin) {
        setFirstPin("");
        setStep("new");
        return fail(t("mpin.mismatch"));
      }
      await finish(() => setMpin(value), mode === "change" ? t("mpin.changed") : t("mpin.created"));
    } catch {
      fail(t("mpin.saveFailed"));
    } finally {
      setBusy(false);
    }
  };

  const title = step === "current"
    ? t("mpin.enterCurrent")
    : step === "new"
      ? (mode === "change" ? t("mpin.enterNew") : t("mpin.createTitle"))
      : t("mpin.confirmTitle");
  const subtitle = step === "current"
    ? (mode === "disable" ? t("mpin.disableSubtitle") : t("mpin.changeSubtitle"))
    : step === "new"
      ? t("mpin.createSubtitle")
      : t("mpin.confirmSubtitle");

  return (
    <LinearGradient
      colors={["#0B1026", "#1A1040", "#2E3192"]}
      style={[styles.container, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }]}
    >
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("common.close")} onPress={close} hitSlop={12}>
          <Feather name="x" size={24} color="#FFFFFF" />
        </Pressable>
      </View>
      <View style={styles.body}>
        <View style={styles.icon}>
          <Feather name={step === "current" ? "lock" : "shield"} size={24} color="#FFFFFF" />
        </View>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.subtitle}>{subtitle}</Text>
        <PinPad
          value={pin}
          onChange={(value) => {
            setPin(value);
            if (error) setError(null);
          }}
          onComplete={(value) => void handleComplete(value)}
          disabled={busy}
          error={error}
          deleteLabel={t("mpin.delete")}
        />
        {isOffer && step === "new" ? (
          <Pressable accessibilityRole="button" onPress={close} style={styles.skip}>
            <Text style={styles.skipText}>{t("mpin.skip")}</Text>
          </Pressable>
        ) : null}
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 24 },
  header: { flexDirection: "row", justifyContent: "flex-end" },
  body: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  icon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: "#FFFFFF", fontSize: 22, fontFamily: "Inter_700Bold", textAlign: "center" },
  subtitle: {
    color: "rgba(255,255,255,0.75)",
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
    paddingHorizontal: 12,
  },
  skip: { marginTop: 8, padding: 8 },
  skipText: { color: "rgba(255,255,255,0.75)", fontSize: 15, fontFamily: "Inter_500Medium" },
});
