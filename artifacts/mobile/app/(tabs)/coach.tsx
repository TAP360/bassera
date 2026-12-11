import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import {
  useFocusEffect,
  useIsFocused,
  useLocalSearchParams,
  useRouter,
} from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  AppState,
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  KeyboardAvoidingView,
  useReanimatedKeyboardAnimation,
} from 'react-native-keyboard-controller';
import Reanimated, {
  interpolate,
  useAnimatedStyle,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import {
  useCreateGoalPlan,
  type GoalPlanInput,
} from '@workspace/api-client-react';

import { FORECAST_QUESTIONS } from '@/components/ForecastCoachWidget';
import { useColors } from '@/hooks/useColors';
import { useFinTalkChat, type FinTalkMessage } from '@/hooks/useFinTalkChat';
import { useProfile } from '@/hooks/useProfile';
import { useLocalization } from '@/localization';

const GOAL_FIELDS = [
  'priority',
  'horizon',
  'cashFlow',
  'obligations',
  'outlook',
] as const;
type GoalField = (typeof GOAL_FIELDS)[number];
type GoalAnswers = Record<GoalField, string>;
const INPUT_BAR_KEYBOARD_PADDING = 10;

function MessageBubble({ role, text }: Pick<FinTalkMessage, 'role' | 'text'>) {
  const colors = useColors();
  const { isRTL } = useLocalization();
  const textAlign = isRTL ? 'right' : 'left';

  if (role === 'user') {
    return (
      <View style={styles.userBubbleWrap}>
        <LinearGradient
          colors={['#2E3192', '#92278F']}
          style={[styles.bubble, styles.userBubble]}
        >
          <Text style={[styles.userText, { textAlign }]}>{text}</Text>
        </LinearGradient>
      </View>
    );
  }
  return (
    <View style={styles.aiBubbleWrap}>
      <View
        style={[
          styles.bubble,
          styles.aiBubble,
          { backgroundColor: colors.card },
        ]}
      >
        <Text style={[styles.aiText, { color: colors.foreground, textAlign }]}>
          {text}
        </Text>
      </View>
    </View>
  );
}

const TYPING_DOTS = [0, 1, 2];
const DOT_STAGGER_MS = 160;
const DOT_BOUNCE_MS = 320;

function useReduceMotion() {
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (active) setReduceMotion(value);
      })
      .catch(() => {});
    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      setReduceMotion,
    );
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);
  return reduceMotion;
}

function TypingDot({
  index,
  color,
  reduceMotion,
}: {
  index: number;
  color: string;
  reduceMotion: boolean;
}) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduceMotion) {
      progress.stopAnimation();
      progress.setValue(0);
      return;
    }
    const useNativeDriver = Platform.OS !== 'web';
    // Every dot loops for the same total time so the wave stays in sync.
    const animation = Animated.loop(
      Animated.sequence([
        Animated.delay(index * DOT_STAGGER_MS),
        Animated.timing(progress, {
          toValue: 1,
          duration: DOT_BOUNCE_MS,
          useNativeDriver,
        }),
        Animated.timing(progress, {
          toValue: 0,
          duration: DOT_BOUNCE_MS,
          useNativeDriver,
        }),
        Animated.delay((TYPING_DOTS.length - 1 - index) * DOT_STAGGER_MS),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [index, progress, reduceMotion]);

  return (
    <Animated.View
      style={[
        styles.typingDot,
        {
          backgroundColor: color,
          opacity: progress.interpolate({
            inputRange: [0, 1],
            outputRange: [0.35, 1],
          }),
          transform: [
            {
              translateY: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [0, -4],
              }),
            },
          ],
        },
      ]}
    />
  );
}

function TypingBubble({ hint }: { hint?: string }) {
  const colors = useColors();
  const { t } = useLocalization();
  const reduceMotion = useReduceMotion();
  return (
    <View style={styles.aiBubbleWrap}>
      <View
        style={[
          styles.bubble,
          styles.aiBubble,
          { backgroundColor: colors.card },
        ]}
      >
        <View
          style={styles.dotsContainer}
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={t('coach.typing')}
        >
          {TYPING_DOTS.map((dot) => (
            <TypingDot
              key={dot}
              index={dot}
              color={colors.indigo}
              reduceMotion={reduceMotion}
            />
          ))}
        </View>
        {/* {hint && (
          <Text style={[styles.typingHint, { color: colors.mutedForeground }]}>
            {hint}
          </Text>
        )} */}
      </View>
    </View>
  );
}

export default function CoachScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const openVoice = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push('/coach-voice');
  };
  const { forecastQuestion, forecastRequest } = useLocalSearchParams<{
    forecastQuestion?: string;
    forecastRequest?: string;
  }>();
  const { profile } = useProfile();
  const { t, isRTL } = useLocalization();
  const textAlign = isRTL ? 'right' : 'left';
  const isFocused = useIsFocused();
  const chat = useFinTalkChat(isFocused);
  const { isReady, addLocalMessages, refresh } = chat;
  const goalPlan = useCreateGoalPlan();
  const [input, setInput] = useState('');
  const [goalStep, setGoalStep] = useState<number | null>(null);
  const [goalAnswers, setGoalAnswers] = useState<Partial<GoalAnswers>>({});
  const listRef = useRef<FlatList<FinTalkMessage>>(null);
  const handledForecast = useRef<string | null>(null);

  const isGoalFlow = goalStep !== null;
  const isBusy = chat.isSending || goalPlan.isPending;
  const canType = isGoalFlow || (isReady && !chat.limitReached);
  const canSubmit = !isBusy && (isGoalFlow || chat.canSend);

  const topPad = Platform.OS === 'web' ? insets.top + 67 : insets.top;
  const botPad = insets.bottom + (Platform.OS === 'android' ? 40 : 20);
  // The keyboard covers the tab bar and home indicator, so their clearance
  // shrinks away as it opens instead of leaving a gap above the keyboard.
  const keyboard = useReanimatedKeyboardAnimation();
  const inputBarPadding = useAnimatedStyle(() => ({
    paddingBottom: interpolate(
      keyboard.progress.value,
      [0, 1],
      [botPad + 8, INPUT_BAR_KEYBOARD_PADDING],
    ),
  }));

  // The daily limit resets on the server, so re-check whenever the user returns.
  useFocusEffect(
    useCallback(() => {
      refresh();
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') refresh();
      });
      return () => subscription.remove();
    }, [refresh]),
  );

  useEffect(() => {
    if (!isReady || !forecastRequest) return;
    if (handledForecast.current === forecastRequest) return;
    handledForecast.current = forecastRequest;
    const selected = FORECAST_QUESTIONS.find(
      (question) => question.id === forecastQuestion,
    );
    addLocalMessages(
      selected
        ? [
            { role: 'user', text: t(selected.questionKey) },
            { role: 'ai', text: t(selected.answerKey) },
          ]
        : [{ role: 'ai', text: t('insights.forecastCoach.mainIntro') }],
    );
  }, [isReady, forecastRequest, forecastQuestion, addLocalMessages, t]);

  const goalQuestion = (step: number) =>
    `${step + 1}/${GOAL_FIELDS.length} · ${t(`coach.goalQuestion.${GOAL_FIELDS[step]}`)}`;

  const startGoalFlow = () => {
    if (isBusy || !isReady) return;
    setGoalAnswers({});
    setGoalStep(0);
    setInput('');
    addLocalMessages([
      { role: 'user', text: t('coach.goalPrompt') },
      { role: 'ai', text: `${t('coach.goalIntro')}\n\n${goalQuestion(0)}` },
    ]);
  };

  const stopGoalFlow = () => {
    setGoalStep(null);
    setGoalAnswers({});
    addLocalMessages([{ role: 'ai', text: t('coach.goalStopped') }]);
  };

  const answerGoalQuestion = (step: number, answer: string) => {
    setInput('');
    if (answer.length < 2) {
      addLocalMessages([
        { role: 'user', text: answer },
        { role: 'ai', text: t('coach.goalShortAnswer') },
      ]);
      return;
    }
    const answers = { ...goalAnswers, [GOAL_FIELDS[step]]: answer };
    setGoalAnswers(answers);
    const nextStep = step + 1;
    if (nextStep < GOAL_FIELDS.length) {
      setGoalStep(nextStep);
      addLocalMessages([
        { role: 'user', text: answer },
        { role: 'ai', text: goalQuestion(nextStep) },
      ]);
      return;
    }
    setGoalStep(null);
    addLocalMessages([{ role: 'user', text: answer }]);
    const data: GoalPlanInput = {
      ...(answers as GoalAnswers),
      language: isRTL ? 'ar' : 'en',
    };
    goalPlan
      .mutateAsync({ data })
      .then(({ suggestion }) =>
        addLocalMessages([{ role: 'ai', text: suggestion }]),
      )
      .catch(() =>
        addLocalMessages([{ role: 'ai', text: t('coach.goalError') }]),
      );
  };

  const submit = async (text: string) => {
    const message = text.trim();
    if (!message || isBusy) return;
    if (goalStep !== null) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      answerGoalQuestion(goalStep, message);
      return;
    }
    if (message.toLowerCase() === t('coach.goalPrompt').toLowerCase()) {
      startGoalFlow();
      return;
    }
    if (!chat.canSend) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setInput('');
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
    const replied = await chat.send(message);
    if (replied) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } else {
      // Give the unsent text back unless the user already typed something new.
      setInput((current) => current || message);
    }
  };

  const { usage } = chat;
  // A null limit is disabled on the server, so there is no count to show.
  const messagesLeft =
    usage && usage.request_limit !== null && usage.remaining_requests !== null
      ? t('coach.messagesLeft', {
          remaining: usage.remaining_requests,
          limit: usage.request_limit,
        })
      : t('coach.personalized');

  const banner = chat.limitReached
    ? { icon: 'clock' as const, text: t('coach.limitReached') }
    : chat.sendFailed
      ? { icon: 'alert-circle' as const, text: t('coach.sendError') }
      : null;

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.background,
          direction: isRTL ? 'rtl' : 'ltr',
        },
      ]}
    >
      <LinearGradient
        colors={['#0B1026', '#1A1040', '#2E3192']}
        style={[styles.header, { paddingTop: topPad + 12 }]}
      >
        <View style={styles.headerRow}>
          <View style={styles.coachAvatar}>
            <LinearGradient
              colors={['#2E3192', '#92278F']}
              style={styles.coachAvatarGrad}
            >
              <Feather name="cpu" size={22} color="#FFFFFF" />
            </LinearGradient>
            <View style={styles.onlineDot} />
          </View>
          <View style={styles.coachInfo}>
            <Text style={[styles.coachName, { textAlign }]}>
              {t('coach.title')}
            </Text>
            <Text style={[styles.coachStatus, { textAlign }]}>
              {t('coach.online')} · {messagesLeft}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('coach.talk')}
            testID="coach-open-voice"
            onPress={openVoice}
            hitSlop={8}
            style={({ pressed }) => [styles.voiceHeaderBtn, pressed && styles.pressed]}
          >
            <Feather name="headphones" size={16} color="#FFFFFF" />
            <Text style={styles.voiceHeaderText}>{t('coachVoice.talk')}</Text>
          </Pressable>
        </View>
      </LinearGradient>

      <KeyboardAvoidingView
        behavior="padding"
        style={styles.container}
        automaticOffset
      >
        {chat.isLoading ? (
          <View style={styles.centered}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : chat.loadError ? (
          <View style={styles.centered}>
            <Feather
              name="cloud-off"
              size={28}
              color={colors.mutedForeground}
            />
            <Text
              accessibilityRole="alert"
              style={[styles.stateText, { color: colors.mutedForeground }]}
            >
              {t('coach.loadError')}
            </Text>
            <Pressable
              accessibilityRole="button"
              style={[styles.retryBtn, { backgroundColor: colors.primary }]}
              onPress={refresh}
            >
              <Text
                style={[styles.retryText, { color: colors.primaryForeground }]}
              >
                {t('common.retry')}
              </Text>
            </Pressable>
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={[...chat.messages].reverse()}
            keyExtractor={(message) => message.id}
            inverted
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.listContent}
            ListHeaderComponent={
              isBusy ? (
                <TypingBubble
                  hint={chat.isSending ? t('coach.slowReply') : undefined}
                />
              ) : null
            }
            ListFooterComponent={
              <MessageBubble
                role="ai"
                text={t('coach.greeting', { name: profile.name })}
              />
            }
            renderItem={({ item }) => (
              <MessageBubble role={item.role} text={item.text} />
            )}
          />
        )}

        {banner && (
          <View
            accessibilityRole="alert"
            style={[styles.banner, { backgroundColor: colors.secondary }]}
          >
            <Feather
              name={banner?.icon}
              size={16}
              color={colors.mutedForeground}
            />
            <Text
              style={[
                styles.bannerText,
                { color: colors.foreground, textAlign },
              ]}
            >
              {banner?.text}
            </Text>
          </View>
        )}

        {isReady && (
          <View
            style={[styles.suggestedWrap, { borderTopColor: colors.border }]}
          >
            <Pressable
              accessibilityRole="button"
              testID={isGoalFlow ? 'coach-goal-cancel' : 'coach-long-term-goal'}
              style={[
                styles.goalEntry,
                {
                  backgroundColor: isGoalFlow
                    ? colors.secondary
                    : colors.primary,
                },
                isBusy && styles.disabled,
              ]}
              onPress={isGoalFlow ? stopGoalFlow : startGoalFlow}
              disabled={isBusy}
            >
              <Feather
                name={isGoalFlow ? 'x' : 'target'}
                size={18}
                color={
                  isGoalFlow ? colors.foreground : colors.primaryForeground
                }
              />
              <Text
                style={[
                  styles.goalEntryText,
                  {
                    color: isGoalFlow
                      ? colors.foreground
                      : colors.primaryForeground,
                    textAlign,
                  },
                ]}
              >
                {isGoalFlow ? t('coach.goalCancel') : t('coach.goalPrompt')}
              </Text>
            </Pressable>
            {!isGoalFlow && !chat.limitReached && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.suggestedScroll}
              >
                {chat.suggestions.map((prompt) => (
                  <Pressable
                    key={prompt}
                    accessibilityRole="button"
                    style={[
                      styles.suggestedChip,
                      {
                        backgroundColor: colors.card,
                        borderColor: colors.border,
                      },
                      !canSubmit && styles.disabled,
                    ]}
                    onPress={() => void submit(prompt)}
                    disabled={!canSubmit}
                  >
                    <Text
                      style={[
                        styles.suggestedText,
                        { color: colors.foreground, textAlign },
                      ]}
                    >
                      {prompt}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            )}
          </View>
        )}

        <Reanimated.View
          style={[
            styles.inputBar,
            {
              backgroundColor: colors.card,
              borderTopColor: colors.border,
            },
            inputBarPadding,
          ]}
        >
          <TextInput
            style={[
              styles.input,
              {
                color: colors.foreground,
                backgroundColor: colors.secondary,
                textAlign,
                writingDirection: isRTL ? 'rtl' : 'ltr',
              },
              !canType && styles.disabled,
            ]}
            value={input}
            onChangeText={setInput}
            editable={canType}
            placeholder={t('coach.ask')}
            placeholderTextColor={colors.mutedForeground}
            multiline
            maxLength={500}
            returnKeyType="send"
            onSubmitEditing={() => void submit(input)}
          />
          {!input.trim() && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('coach.talk')}
              testID="coach-input-voice"
              style={({ pressed }) => [
                styles.micBtn,
                { backgroundColor: colors.secondary },
                pressed && styles.pressed,
              ]}
              onPress={openVoice}
            >
              <Feather name="mic" size={20} color={colors.indigo} />
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            style={({ pressed }) => pressed && styles.pressed}
            onPress={() => void submit(input)}
            disabled={!input.trim() || !canSubmit}
          >
            <LinearGradient
              colors={['#2E3192', '#92278F']}
              style={[
                styles.sendBtnGrad,
                (!input.trim() || !canSubmit) && styles.sendBtnDisabled,
              ]}
            >
              <Feather name="send" size={18} color="#FFFFFF" />
            </LinearGradient>
          </Pressable>
        </Reanimated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 20, paddingBottom: 16 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  coachAvatar: { position: 'relative' },
  coachAvatarGrad: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  onlineDot: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#22C55E',
    borderWidth: 2,
    borderColor: '#0B1026',
  },
  coachInfo: { flex: 1 },
  coachName: {
    fontSize: 16,
    fontFamily: 'Inter_600SemiBold',
    color: '#FFFFFF',
  },
  coachStatus: {
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
    color: 'rgba(255,255,255,0.5)',
    marginTop: 2,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 24,
  },
  stateText: {
    fontSize: 14,
    fontFamily: 'Inter_400Regular',
    textAlign: 'center',
  },
  retryBtn: { borderRadius: 14, paddingHorizontal: 20, paddingVertical: 10 },
  retryText: { fontSize: 14, fontFamily: 'Inter_600SemiBold' },
  listContent: { padding: 16, paddingBottom: 8 },
  bubble: { maxWidth: '82%', borderRadius: 18, padding: 14, marginBottom: 8 },
  userBubbleWrap: { alignItems: 'flex-end' },
  userBubble: { borderBottomRightRadius: 4 },
  userText: {
    fontSize: 14,
    fontFamily: 'Inter_400Regular',
    color: '#FFFFFF',
    lineHeight: 20,
  },
  aiBubbleWrap: { alignItems: 'flex-start' },
  aiBubble: {
    borderBottomLeftRadius: 4,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 1,
  },
  aiText: { fontSize: 14, fontFamily: 'Inter_400Regular', lineHeight: 21 },
  typingDots: { fontSize: 18, letterSpacing: 4 },
  typingHint: { fontSize: 12, fontFamily: 'Inter_400Regular', marginTop: 6 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 8,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  bannerText: {
    flex: 1,
    fontSize: 13,
    fontFamily: 'Inter_400Regular',
    lineHeight: 18,
  },
  suggestedWrap: { borderTopWidth: 1, paddingVertical: 8, gap: 8 },
  goalEntry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 16,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  goalEntryText: {
    flex: 1,
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
    lineHeight: 17,
  },
  suggestedScroll: { paddingHorizontal: 16, gap: 8 },
  suggestedChip: {
    borderRadius: 20,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderWidth: 1,
  },
  suggestedText: { fontSize: 13, fontFamily: 'Inter_400Regular' },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 14,
    fontFamily: 'Inter_400Regular',
    maxHeight: 100,
    lineHeight: 20,
  },
  sendBtnGrad: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: { opacity: 0.4 },
  micBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  voiceHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  voiceHeaderText: {
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
    color: '#FFFFFF',
  },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.7 },
  typingDot: { width: 6, height: 6, borderRadius: 3 },
  dotsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
  },
});
