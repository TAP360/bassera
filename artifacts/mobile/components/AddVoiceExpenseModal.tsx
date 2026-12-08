import * as Haptics from "expo-haptics";
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import { LinearGradient } from "expo-linear-gradient";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";

import { useAppStore } from "@/stores/appStore";
import { useColors } from "@/hooks/useColors";
import { useConsumerSession } from "@/hooks/useConsumerSession";
import {
  useCreateTransaction,
  type TransactionFeeling,
} from "@/hooks/useCreateTransaction";
import { useExtractVoice, describeRecording } from "@/hooks/useExtractVoice";
import { useProfile } from "@/hooks/useProfile";
import { useLocalization } from "@/localization";
import {
  EXPENSE_CATEGORIES,
  EMOTION_TAGS,
  getExtractedCategory,
  type CategoryCode,
} from "@/constants/categories";
import { TransactionSaveFeedback } from "@/components/TransactionSaveFeedback";

interface VoiceItem {
  name: string;
  amount: number;
  currency: string;
  category: string;
  categoryId: string;
  code: CategoryCode;
  emoji: string;
}

interface Props {
  visible: boolean;
  onClose: () => void;
}

type VoiceStep = "record" | "processing" | "review" | "feedback";

/** Metering is enabled so the level meter can follow the speaker's voice. */
const RECORDING_OPTIONS = {
  ...RecordingPresets.HIGH_QUALITY,
  isMeteringEnabled: true,
};

/** Anything shorter than this is a mis-tap rather than a spoken expense. */
const MIN_RECORDING_MS = 800;
/** Recording stops itself here so a forgotten modal cannot record for ever. */
const MAX_RECORDING_MS = 60_000;
const METER_BARS = [0.45, 0.75, 1, 0.8, 0.5];
const DEFAULT_CURRENCY = "EGP";

const FEELING_BY_TAG: Record<string, TransactionFeeling> = {
  planned: "PLANNED",
  impulse: "IMPULSE",
  routine: "ROUTINE",
  stressed: "STRESSED",
  rewarded: "REWARD",
  regret: "REGRET",
};

function formatDuration(millis: number) {
  const totalSeconds = Math.floor(millis / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

/** dBFS metering (-160…0) as a 0…1 level, with a floor so the meter stays alive. */
function meterLevel(metering: number | undefined, isRecording: boolean) {
  if (!isRecording) return 0;
  if (metering === undefined || Number.isNaN(metering)) return 0.45;
  return Math.min(1, Math.max(0.08, (metering + 60) / 60));
}

/**
 * The sheet keeps an `AudioRecorder` alive and polls it, so it is only mounted
 * while the modal is open.
 */
export function AddVoiceExpenseModal({ visible, onClose }: Props) {
  if (!visible) return null;
  return <VoiceExpenseSheet onClose={onClose} />;
}

function VoiceExpenseSheet({ onClose }: { onClose: () => void }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const addTransaction = useAppStore((state) => state.addTransaction);
  const { isAuthenticated } = useConsumerSession();
  const { profile } = useProfile();
  const createTransaction = useCreateTransaction();
  const voiceMutation = useExtractVoice();
  const { t, isRTL } = useLocalization();

  const recorder = useAudioRecorder(RECORDING_OPTIONS);
  const recorderState = useAudioRecorderState(recorder, 120);

  const [step, setStep] = useState<VoiceStep>("record");
  const [items, setItems] = useState<VoiceItem[]>([]);
  const [editingItem, setEditingItem] = useState<number | null>(null);
  const [emotionTag, setEmotionTag] = useState("");
  const [transcript, setTranscript] = useState("");
  const [recordError, setRecordError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState(false);
  const [saving, setSaving] = useState(false);
  const saveLock = useRef(false);
  const stopping = useRef(false);

  const pulseAnim = useRef(new Animated.Value(0)).current;

  const botPad = Platform.OS === "web" ? insets.bottom + 34 : insets.bottom;
  const currency = profile.preferences?.currency || DEFAULT_CURRENCY;
  const isRecording = recorderState.isRecording;
  const level = meterLevel(recorderState.metering, isRecording);

  useEffect(() => {
    if (!isRecording) {
      pulseAnim.stopAnimation();
      pulseAnim.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1, duration: 900, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 0, duration: 900, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [isRecording, pulseAnim]);

  const extract = useCallback(
    async (uri: string) => {
      setStep("processing");
      try {
        const extraction = await voiceMutation.mutateAsync({
          recording: describeRecording(uri, RECORDING_OPTIONS.web?.mimeType),
          currency,
        });
        setTranscript(extraction.transcript || "");
        setItems(
          extraction.expenses
            .filter(
              (expense) =>
                Number.isFinite(expense.amount) &&
                expense.amount > 0 &&
                typeof expense.currency === "string" &&
                typeof expense.category === "string",
            )
            .map((expense, index) => {
              const category = getExtractedCategory(expense.category);
              return {
                name: t("voice.itemNumber", { count: index + 1 }),
                amount: expense.amount,
                currency: expense.currency,
                category: category.label,
                categoryId: category.id,
                code: category.code,
                emoji: category.emoji,
              };
            }),
        );
        setStep("review");
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch {
        setStep("record");
      }
    },
    [currency, t, voiceMutation],
  );

  const stopRecording = useCallback(async () => {
    if (stopping.current) return;
    stopping.current = true;
    const durationMillis = recorderState.durationMillis;
    try {
      await recorder.stop();
    } catch {
      setRecordError("voice.recordError");
      stopping.current = false;
      return;
    } finally {
      void setAudioModeAsync({ allowsRecording: false }).catch(() => {});
    }
    const uri = recorder.uri;
    stopping.current = false;
    if (!uri) {
      setRecordError("voice.recordError");
      return;
    }
    if (durationMillis > 0 && durationMillis < MIN_RECORDING_MS) {
      setRecordError("voice.tooShort");
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await extract(uri);
  }, [extract, recorder, recorderState.durationMillis]);

  // A recording left running stops itself and is sent for extraction.
  useEffect(() => {
    if (isRecording && recorderState.durationMillis >= MAX_RECORDING_MS) {
      void stopRecording();
    }
  }, [isRecording, recorderState.durationMillis, stopRecording]);

  const startRecording = async () => {
    setRecordError(null);
    setSaveError(false);
    voiceMutation.reset();
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(t("voice.permissionTitle"), t("voice.micPermission"), [
          ...(permission.canAskAgain
            ? []
            : [
                {
                  text: t("voice.openSettings"),
                  onPress: () => {
                    void Linking.openSettings().catch(() => {
                      setRecordError("voice.recordError");
                    });
                  },
                },
              ]),
          { text: t("common.ok"), style: "cancel" as const },
        ]);
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    } catch {
      setRecordError("voice.recordError");
    }
  };

  const handleSave = async () => {
    if (!items.length || saveLock.current) return;
    saveLock.current = true;
    setSaving(true);
    setSaveError(false);
    const feeling = FEELING_BY_TAG[emotionTag];
    const note = transcript.trim().slice(0, 240) || undefined;

    try {
      if (isAuthenticated) {
        for (const item of items) {
          await createTransaction.mutateAsync({
            amount: -item.amount,
            currency: item.currency,
            source: "MANUAL",
            category: item.code,
            transactionDate: new Date().toISOString(),
            feeling,
            note,
          });
        }
      } else {
        items.forEach((item) => {
          addTransaction({
            title: item.category,
            category: item.category,
            amount: -item.amount,
            date: "Just now",
            type: "expense",
            emotionTag: emotionTag || undefined,
            note,
          });
        });
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setStep("feedback");
    } catch {
      saveLock.current = false;
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  };

  const resetToRecord = () => {
    setStep("record");
    setItems([]);
    setEditingItem(null);
    setTranscript("");
    setRecordError(null);
    setSaveError(false);
    voiceMutation.reset();
  };

  const handleClose = () => {
    if (saving || step === "processing") return;
    if (isRecording) {
      void recorder.stop().catch(() => {});
      void setAudioModeAsync({ allowsRecording: false }).catch(() => {});
    }
    saveLock.current = false;
    setEmotionTag("");
    resetToRecord();
    onClose();
  };

  const totalAmount = items.reduce((sum, item) => sum + item.amount, 0);
  const voiceCategoryId =
    items.length > 0 && items.every((item) => item.categoryId === items[0].categoryId)
      ? items[0].categoryId
      : "mixed";
  const voiceCategoryLabel =
    voiceCategoryId === "mixed"
      ? t("transaction.mixedCategories")
      : t(items[0]?.category ?? "Other");

  const uploadErrorKey =
    voiceMutation.error instanceof Error && voiceMutation.error.message === "INVALID_SESSION"
      ? "voice.signInRequired"
      : "voice.uploadError";
  const errorKey = recordError ?? (voiceMutation.isError ? uploadErrorKey : null);

  const pulseScale = pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.35] });
  const pulseOpacity = pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0] });

  return (
    <Modal visible transparent animationType="slide" onRequestClose={handleClose}>
      <View style={styles.overlay}>
        <Pressable
          style={styles.backdrop}
          onPress={step === "record" && !isRecording ? handleClose : undefined}
        />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: step === "record" ? "#0B1026" : colors.card,
              paddingBottom: botPad + 16,
              direction: isRTL ? "rtl" : "ltr",
            },
          ]}
        >
          <View
            style={[
              styles.handle,
              { backgroundColor: step === "record" ? "rgba(255,255,255,0.2)" : colors.border },
            ]}
          />

          {step === "record" && (
            <View style={styles.recordContainer}>
              <View style={styles.recordHeader}>
                <Text style={styles.recordTitle}>{t("voice.title")}</Text>
                <Pressable onPress={handleClose} disabled={isRecording}>
                  <Feather
                    name="x"
                    size={22}
                    color={isRecording ? "rgba(255,255,255,0.25)" : "rgba(255,255,255,0.7)"}
                  />
                </Pressable>
              </View>

              <Text style={styles.recordSubtitle}>{t("voice.subtitle")}</Text>

              <View style={styles.stage}>
                <Animated.View
                  style={[
                    styles.pulseRing,
                    { opacity: pulseOpacity, transform: [{ scale: pulseScale }] },
                  ]}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t(isRecording ? "voice.stopButton" : "voice.startButton")}
                  onPress={() => (isRecording ? void stopRecording() : void startRecording())}
                >
                  <LinearGradient
                    colors={
                      isRecording ? ["#F37021", "#EF4444"] : ["#2E3192", "#92278F", "#F37021"]
                    }
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.micButton}
                  >
                    <Feather name={isRecording ? "square" : "mic"} size={34} color="#FFFFFF" />
                  </LinearGradient>
                </Pressable>

                <Text style={styles.timer}>{formatDuration(recorderState.durationMillis)}</Text>

                <View style={styles.meterRow}>
                  {METER_BARS.map((factor, index) => (
                    <View
                      key={index}
                      style={[
                        styles.meterBar,
                        {
                          height: 6 + level * factor * 44,
                          opacity: isRecording ? 1 : 0.25,
                        },
                      ]}
                    />
                  ))}
                </View>

                <Text style={styles.stageHint}>
                  {t(isRecording ? "voice.listening" : "voice.tapToStart")}
                </Text>
              </View>

              {errorKey ? <Text style={styles.recordErrorText}>{t(errorKey)}</Text> : null}

              <View style={styles.exampleCard}>
                <Feather name="info" size={14} color="rgba(255,255,255,0.45)" />
                <Text style={styles.exampleText}>{t("voice.example")}</Text>
              </View>
            </View>
          )}

          {step === "processing" && (
            <View style={styles.processingContainer}>
              <LinearGradient
                colors={["#2E3192", "#92278F", "#F37021"]}
                style={styles.processingIcon}
              >
                <Feather name="mic" size={32} color="#FFFFFF" />
              </LinearGradient>
              <Text style={[styles.processingTitle, { color: colors.foreground }]}>
                {t("voice.processingTitle")}
              </Text>
              <Text style={styles.processingSubtitle}>{t("voice.processingSubtitle")}</Text>

              <View style={styles.processingSteps}>
                {[
                  { label: "voice.stepUploading", done: true },
                  { label: "voice.stepTranscribing", done: true },
                  { label: "voice.stepDetecting", done: false },
                  { label: "voice.stepCategorizing", done: false },
                ].map((item, index) => (
                  <View key={index} style={styles.processingStep}>
                    <View
                      style={[
                        styles.stepDot,
                        { backgroundColor: item.done ? "#22C55E" : "#E2E8F0" },
                      ]}
                    >
                      {item.done && <Feather name="check" size={10} color="#FFFFFF" />}
                    </View>
                    <Text
                      style={[styles.stepText, { color: item.done ? "#22C55E" : "#94A3B8" }]}
                    >
                      {t(item.label)}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          {step === "feedback" && (
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 8 }}>
              <TransactionSaveFeedback
                type="expense"
                amount={totalAmount}
                categoryId={voiceCategoryId}
                categoryLabel={voiceCategoryLabel}
                emotionTag={emotionTag || undefined}
                onDone={handleClose}
              />
            </ScrollView>
          )}

          {step === "review" && (
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 8 }}>
              <View style={styles.reviewHeader}>
                <Text style={[styles.reviewTitle, { color: colors.foreground }]}>
                  {t("voice.reviewTitle")}
                </Text>
                <View style={[styles.aiTag, { backgroundColor: "#2E319215" }]}>
                  <Feather name="cpu" size={12} color="#2E3192" />
                  <Text style={styles.aiTagText}>{t("voice.aiCategorized")}</Text>
                </View>
              </View>

              {transcript ? (
                <View style={[styles.transcriptCard, { backgroundColor: colors.secondary }]}>
                  <Text style={[styles.transcriptTitle, { color: colors.mutedForeground }]}>
                    {t("voice.transcript")}
                  </Text>
                  <Text style={[styles.transcriptText, { color: colors.foreground }]}>
                    {transcript}
                  </Text>
                </View>
              ) : null}

              {items.length === 0 ? (
                <Text style={[styles.noExpenses, { color: colors.mutedForeground }]}>
                  {t("voice.noExpenses")}
                </Text>
              ) : (
                <View style={[styles.itemsCard, { backgroundColor: colors.secondary }]}>
                  {items.map((item, idx) => {
                    const cat = EXPENSE_CATEGORIES.find((c) => c.id === item.categoryId);
                    return (
                      <View key={idx}>
                        <Pressable
                          style={styles.itemRow}
                          onPress={() => setEditingItem(editingItem === idx ? null : idx)}
                        >
                          <Text style={styles.itemEmoji}>{item.emoji}</Text>
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.itemName, { color: colors.foreground }]}>
                              {item.name}
                            </Text>
                            <View style={styles.itemCatRow}>
                              <View
                                style={[
                                  styles.itemCatBadge,
                                  { backgroundColor: (cat?.color ?? "#64748B") + "20" },
                                ]}
                              >
                                <Text
                                  style={[styles.itemCatText, { color: cat?.color ?? "#64748B" }]}
                                >
                                  {t(item.category)}
                                </Text>
                              </View>
                              <Feather
                                name={editingItem === idx ? "chevron-up" : "chevron-down"}
                                size={14}
                                color={colors.mutedForeground}
                              />
                            </View>
                          </View>
                          <Text style={[styles.itemAmount, { color: "#F37021" }]}>
                            {item.amount.toLocaleString()} {item.currency}
                          </Text>
                        </Pressable>

                        {editingItem === idx && (
                          <View style={styles.itemCategoryPicker}>
                            <Text style={[styles.pickLabel, { color: colors.mutedForeground }]}>
                              {t("voice.changeCategory")}
                            </Text>
                            <ScrollView
                              horizontal
                              showsHorizontalScrollIndicator={false}
                              contentContainerStyle={{ gap: 8 }}
                            >
                              {EXPENSE_CATEGORIES.map((c) => (
                                <Pressable
                                  key={c.id}
                                  style={[
                                    styles.pickChip,
                                    {
                                      backgroundColor:
                                        item.categoryId === c.id ? c.color + "25" : colors.card,
                                      borderColor:
                                        item.categoryId === c.id ? c.color : colors.border,
                                      borderWidth: 1,
                                    },
                                  ]}
                                  onPress={() => {
                                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                                    setItems((prev) =>
                                      prev.map((it, i) =>
                                        i === idx
                                          ? {
                                              ...it,
                                              category: c.label,
                                              categoryId: c.id,
                                              code: c.code,
                                              emoji: c.emoji,
                                            }
                                          : it,
                                      ),
                                    );
                                    setEditingItem(null);
                                  }}
                                >
                                  <Text style={{ fontSize: 16 }}>{c.emoji}</Text>
                                  <Text style={[styles.pickChipText, { color: colors.foreground }]}>
                                    {t(c.label)}
                                  </Text>
                                </Pressable>
                              ))}
                            </ScrollView>
                          </View>
                        )}

                        {idx < items.length - 1 && (
                          <View style={[styles.itemDivider, { backgroundColor: colors.border }]} />
                        )}
                      </View>
                    );
                  })}
                </View>
              )}

              {items.length > 0 && (
                <View style={[styles.totalRow, { backgroundColor: colors.card }]}>
                  <Text style={[styles.totalLabel, { color: colors.mutedForeground }]}>
                    {t("voice.total")}
                  </Text>
                  <Text style={[styles.totalAmount, { color: "#F37021" }]}>
                    {totalAmount.toLocaleString()} {items[0].currency}
                  </Text>
                </View>
              )}

              {items.length > 0 && (
                <>
                  <Text style={[styles.sectionLabel, { color: colors.mutedForeground }]}>
                    {t("voice.emotionPrompt")}
                  </Text>
                  <View style={styles.emotionGrid}>
                    {EMOTION_TAGS.map((e) => (
                      <Pressable
                        key={e.id}
                        style={[
                          styles.emotionChip,
                          {
                            backgroundColor:
                              emotionTag === e.id ? e.color + "25" : colors.secondary,
                            borderColor: emotionTag === e.id ? e.color : "transparent",
                            borderWidth: 1.5,
                          },
                        ]}
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                          setEmotionTag(emotionTag === e.id ? "" : e.id);
                        }}
                      >
                        <Text style={styles.emotionEmoji}>{e.emoji}</Text>
                        <Text
                          style={[
                            styles.emotionLabel,
                            { color: emotionTag === e.id ? e.color : colors.foreground },
                          ]}
                        >
                          {t(e.label)}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </>
              )}

              {saveError ? (
                <Text style={styles.saveErrorText}>{t("voice.saveError")}</Text>
              ) : null}

              <View style={styles.reviewActions}>
                <Pressable
                  style={[styles.retryBtn, { borderColor: colors.border }]}
                  onPress={resetToRecord}
                  disabled={saving}
                >
                  <Feather name="mic" size={16} color={colors.mutedForeground} />
                  <Text style={[styles.retryText, { color: colors.mutedForeground }]}>
                    {t("voice.recordAgain")}
                  </Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.confirmBtn,
                    (items.length === 0 || saving) && styles.disabledButton,
                  ]}
                  onPress={() => void handleSave()}
                  disabled={items.length === 0 || saving}
                >
                  <LinearGradient
                    colors={["#2E3192", "#92278F", "#F37021"]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.confirmBtnGrad}
                  >
                    {saving ? (
                      <ActivityIndicator color="#FFFFFF" size="small" />
                    ) : (
                      <Feather name="check" size={18} color="#FFFFFF" />
                    )}
                    <Text style={styles.confirmBtnText}>
                      {t(saving ? "common.saving" : "voice.saveItems", { count: items.length })}
                    </Text>
                  </LinearGradient>
                </Pressable>
              </View>
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: "flex-end" },
  backdrop: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(0,0,0,0.7)",
  },
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 12,
    paddingHorizontal: 20,
    maxHeight: "94%",
  },
  handle: { width: 40, height: 4, borderRadius: 2, alignSelf: "center", marginBottom: 16 },

  recordContainer: { alignItems: "center", paddingBottom: 8 },
  recordHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    width: "100%",
    marginBottom: 8,
  },
  recordTitle: { fontSize: 20, fontFamily: "Inter_700Bold", color: "#FFFFFF" },
  recordSubtitle: {
    fontSize: 13,
    color: "rgba(255,255,255,0.55)",
    fontFamily: "Inter_400Regular",
    marginBottom: 20,
    textAlign: "center",
  },
  stage: {
    width: "100%",
    height: 260,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    marginBottom: 20,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  pulseRing: {
    position: "absolute",
    top: 38,
    width: 108,
    height: 108,
    borderRadius: 54,
    backgroundColor: "#F37021",
  },
  micButton: {
    width: 108,
    height: 108,
    borderRadius: 54,
    alignItems: "center",
    justifyContent: "center",
  },
  timer: {
    fontSize: 22,
    fontFamily: "Inter_700Bold",
    color: "#FFFFFF",
    fontVariant: ["tabular-nums"],
  },
  meterRow: { flexDirection: "row", alignItems: "flex-end", gap: 6, height: 50 },
  meterBar: { width: 6, borderRadius: 3, backgroundColor: "#F37021" },
  stageHint: {
    fontSize: 13,
    color: "rgba(255,255,255,0.5)",
    fontFamily: "Inter_400Regular",
  },
  recordErrorText: {
    color: "#FCA5A5",
    fontSize: 13,
    fontFamily: "Inter_500Medium",
    textAlign: "center",
    marginBottom: 10,
  },
  exampleCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 12,
    backgroundColor: "rgba(255,255,255,0.05)",
  },
  exampleText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
    color: "rgba(255,255,255,0.5)",
    fontFamily: "Inter_400Regular",
  },

  processingContainer: { alignItems: "center", paddingVertical: 32, gap: 12 },
  processingIcon: {
    width: 72,
    height: 72,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  processingTitle: { fontSize: 20, fontFamily: "Inter_700Bold" },
  processingSubtitle: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    color: "#64748B",
    textAlign: "center",
  },
  processingSteps: { width: "100%", gap: 12, marginTop: 16 },
  processingStep: { flexDirection: "row", alignItems: "center", gap: 12 },
  stepDot: { width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  stepText: { fontSize: 14, fontFamily: "Inter_400Regular" },

  reviewHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  reviewTitle: { fontSize: 20, fontFamily: "Inter_700Bold" },
  transcriptCard: { borderRadius: 14, padding: 12, marginBottom: 12 },
  transcriptTitle: { fontSize: 11, fontFamily: "Inter_600SemiBold", marginBottom: 6 },
  transcriptText: { fontSize: 13, lineHeight: 19, fontFamily: "Inter_400Regular" },
  noExpenses: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
    paddingVertical: 20,
  },
  aiTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  aiTagText: { fontSize: 11, fontFamily: "Inter_600SemiBold", color: "#2E3192" },
  itemsCard: { borderRadius: 18, padding: 4, marginBottom: 12 },
  itemRow: { flexDirection: "row", alignItems: "center", padding: 12, gap: 10 },
  itemEmoji: { fontSize: 24 },
  itemName: { fontSize: 14, fontFamily: "Inter_500Medium" },
  itemCatRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 3 },
  itemCatBadge: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 },
  itemCatText: { fontSize: 11, fontFamily: "Inter_500Medium" },
  itemAmount: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
  itemDivider: { height: 1, marginHorizontal: 12 },
  itemCategoryPicker: { paddingHorizontal: 12, paddingBottom: 12 },
  pickLabel: { fontSize: 11, fontFamily: "Inter_500Medium", marginBottom: 8 },
  pickChip: { alignItems: "center", borderRadius: 12, paddingVertical: 8, paddingHorizontal: 10, gap: 4 },
  pickChipText: { fontSize: 10, fontFamily: "Inter_400Regular" },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderRadius: 16,
    padding: 14,
    marginBottom: 16,
  },
  totalLabel: { fontSize: 14, fontFamily: "Inter_500Medium" },
  totalAmount: { fontSize: 20, fontFamily: "Inter_700Bold" },
  sectionLabel: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 0.8,
    textTransform: "uppercase",
    marginBottom: 10,
  },
  emotionGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 16 },
  emotionChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderRadius: 20,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  emotionEmoji: { fontSize: 14 },
  emotionLabel: { fontSize: 13, fontFamily: "Inter_400Regular" },
  saveErrorText: {
    color: "#EF4444",
    fontSize: 13,
    fontFamily: "Inter_500Medium",
    marginBottom: 10,
  },
  reviewActions: { flexDirection: "row", gap: 12, marginTop: 4 },
  retryBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 14,
    gap: 6,
  },
  retryText: { fontSize: 14, fontFamily: "Inter_400Regular" },
  confirmBtn: { flex: 2, borderRadius: 14, overflow: "hidden" },
  disabledButton: { opacity: 0.5 },
  confirmBtnGrad: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 14,
    gap: 6,
  },
  confirmBtnText: { fontSize: 15, fontFamily: "Inter_600SemiBold", color: "#FFFFFF" },
});
