import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Alert, AppState, Platform, Pressable, StyleSheet, Text, View } from "react-native";

import { PinPad } from "@/components/PinPad";
import { useSignOut } from "@/hooks/useSignOut";
import { useLocalization } from "@/localization";
import { useMpinStore, verifyMpin } from "@/stores/mpinStore";
import { usePreferencesStore } from "@/stores/preferencesStore";
import { authenticateWithBiometrics } from "@/utils/biometrics";

// Brief app switches (e.g. the Android camera) do not re-lock.
const RELOCK_AFTER_MS = 30_000;

/**
 * Covers the app until the user unlocks it, on launch and after returning from background.
 * Unlocks with the MPIN and/or biometrics, whichever the user turned on.
 */
export function BiometricLock({ isAuthenticated, children }: { isAuthenticated: boolean; children: React.ReactNode }) {
  const biometric = usePreferencesStore((state) => state.biometric);
  const pinEnabled = useMpinStore((state) => state.enabled);
  const enabled = biometric || pinEnabled;
  const active = enabled && isAuthenticated && Platform.OS !== "web";
  const [locked, setLocked] = useState(enabled);
  const [prompting, setPrompting] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [pin, setPin] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const backgroundedAt = useRef<number | null>(null);
  const { t } = useLocalization();
  const signOut = useSignOut();

  const finishUnlock = useCallback(() => {
    setPin("");
    setPinError(null);
    setLocked(false);
  }, []);

  const runSignOut = useCallback(() => {
    setSigningOut(true);
    void signOut().catch(() => undefined).finally(() => setSigningOut(false));
  }, [signOut]);

  const unlockWithBiometrics = useCallback(async () => {
    if (prompting || !biometric) return;
    setPrompting(true);
    const result = await authenticateWithBiometrics(t("biometric.unlockPrompt"), t("common.cancel"));
    setPrompting(false);
    // With a PIN as the fallback, only a real biometric match unlocks.
    if (result === "success" || (!pinEnabled && result === "unavailable")) finishUnlock();
  }, [prompting, biometric, pinEnabled, t, finishUnlock]);

  const submitPin = useCallback(async (value: string) => {
    if (checking) return;
    setChecking(true);
    try {
      const result = await verifyMpin(value);
      if (result.status === "ok") {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
        finishUnlock();
        return;
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
      setPin("");
      if (result.status === "wrong") {
        setPinError(t("mpin.wrongPin", { count: result.remaining }));
        return;
      }
      setPinError(null);
      Alert.alert(t("mpin.lockedOutTitle"), t("mpin.lockedOutMessage"), [{ text: t("common.ok") }]);
      runSignOut();
    } catch {
      setPin("");
      setPinError(t("mpin.checkFailed"));
    } finally {
      setChecking(false);
    }
  }, [checking, t, finishUnlock, runSignOut]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background") backgroundedAt.current = Date.now();
      else if (state === "active" && backgroundedAt.current !== null) {
        if (Date.now() - backgroundedAt.current >= RELOCK_AFTER_MS) {
          setPin("");
          setPinError(null);
          setLocked(true);
        }
        backgroundedAt.current = null;
      }
    });
    return () => subscription.remove();
  }, []);

  const showLock = active && locked;
  useEffect(() => {
    if (showLock && biometric && AppState.currentState === "active") void unlockWithBiometrics();
    // Prompt once each time the lock appears; retries use the button.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showLock]);

  return (
    <View style={{ flex: 1 }}>
      {children}
      {showLock ? (
        <LinearGradient colors={["#0B1026", "#1A1040", "#2E3192"]} style={[StyleSheet.absoluteFill, styles.lock]}>
          {pinEnabled ? (
            <>
              <View style={styles.iconSmall}>
                <Feather name="lock" size={24} color="#FFFFFF" />
              </View>
              <Text style={styles.title}>{t("biometric.lockedTitle")}</Text>
              <Text style={styles.message}>{t("mpin.enterToUnlock")}</Text>
              <PinPad
                value={pin}
                onChange={(value) => {
                  setPin(value);
                  if (pinError) setPinError(null);
                }}
                onComplete={(value) => void submitPin(value)}
                disabled={checking || signingOut}
                error={pinError}
                deleteLabel={t("mpin.delete")}
                extraKey={biometric
                  ? { icon: "smartphone", label: t("mpin.useBiometrics"), onPress: () => void unlockWithBiometrics() }
                  : undefined}
              />
              <Pressable accessibilityRole="button" disabled={signingOut} onPress={runSignOut}>
                <Text style={[styles.signOut, signingOut && { opacity: 0.5 }]}>{t("mpin.forgotPin")}</Text>
              </Pressable>
            </>
          ) : (
            <>
              <View style={styles.icon}>
                <Feather name="lock" size={32} color="#FFFFFF" />
              </View>
              <Text style={styles.title}>{t("biometric.lockedTitle")}</Text>
              <Text style={styles.message}>{t("biometric.lockedMessage")}</Text>
              <Pressable
                accessibilityRole="button"
                style={styles.unlockBtn}
                disabled={prompting}
                onPress={() => void unlockWithBiometrics()}
              >
                <Text style={styles.unlockText}>{t("biometric.unlock")}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" disabled={signingOut} onPress={runSignOut}>
                <Text style={[styles.signOut, signingOut && { opacity: 0.5 }]}>{t("profile.signOut")}</Text>
              </Pressable>
            </>
          )}
        </LinearGradient>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  lock: { alignItems: "center", justifyContent: "center", padding: 32, gap: 14, zIndex: 1000 },
  icon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  iconSmall: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: "#FFFFFF", fontSize: 22, fontFamily: "Inter_700Bold", textAlign: "center" },
  message: { color: "rgba(255,255,255,0.75)", fontSize: 15, fontFamily: "Inter_400Regular", textAlign: "center" },
  unlockBtn: {
    marginTop: 16,
    backgroundColor: "#F37021",
    paddingHorizontal: 40,
    paddingVertical: 14,
    borderRadius: 14,
  },
  unlockText: { color: "#FFFFFF", fontSize: 16, fontFamily: "Inter_600SemiBold" },
  signOut: { color: "rgba(255,255,255,0.75)", fontSize: 14, fontFamily: "Inter_500Medium", marginTop: 12 },
});
