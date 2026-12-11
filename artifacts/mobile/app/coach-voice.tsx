import { Feather } from '@expo/vector-icons';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CoachOrb, type OrbMood } from '@/components/coach/CoachOrb';
import { PlaybackWave, VoiceWave } from '@/components/coach/VoiceWave';
import { describeRecording } from '@/hooks/useExtractVoice';
import { useFinTalkChat } from '@/hooks/useFinTalkChat';
import { useProfile } from '@/hooks/useProfile';
import { useTranscribeSpeech } from '@/hooks/useTranscribeSpeech';
import { useLocalization, type TranslationKey } from '@/localization';
import {
  SPEECH_RATES,
  useCoachVoiceStore,
  type SpeechRate,
} from '@/stores/coachVoiceStore';
import {
  estimateSpeechMs,
  speakReply,
  stopSpeaking,
} from '@/utils/coachSpeech';

type Phase =
  | 'idle'
  | 'listening'
  | 'transcribing'
  | 'thinking'
  | 'speaking'
  | 'replied';

const RECORDING_OPTIONS = {
  ...RecordingPresets.HIGH_QUALITY,
  isMeteringEnabled: true,
};
/** Shorter than this is a mis-tap, not a question. */
const MIN_RECORDING_MS = 700;
/** A turn ends itself here so a forgotten screen cannot record for ever. */
const MAX_RECORDING_MS = 60_000;
const DEFAULT_CURRENCY = 'EGP';
const PROMPT_ICONS = ['🎯', '📊', '🌱'];
const RATE_LABELS: Record<SpeechRate, TranslationKey> = {
  0.8: 'coachVoice.speedSlow',
  1: 'coachVoice.speedNormal',
  1.2: 'coachVoice.speedFast',
};

function formatClock(millis: number) {
  const total = Math.max(0, Math.round(millis / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** dBFS metering (-160…0) as a 0…1 level. */
function meterLevel(metering: number | undefined) {
  if (metering === undefined || Number.isNaN(metering)) return 0.45;
  return Math.min(1, Math.max(0.08, (metering + 55) / 55));
}

function useReduceMotion() {
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => active && setReduceMotion(value))
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      setReduceMotion,
    );
    return () => {
      active = false;
      sub.remove();
    };
  }, []);
  return reduceMotion;
}

function ControlButton({
  icon,
  label,
  onPress,
  variant = 'ghost',
  active = false,
  disabled = false,
}: {
  icon: React.ComponentProps<typeof Feather>['name'];
  label: string;
  onPress: () => void;
  variant?: 'ghost' | 'danger' | 'primary';
  active?: boolean;
  disabled?: boolean;
}) {
  const circle =
    variant === 'danger' ? (
      <View style={[styles.controlCircle, styles.controlDanger]}>
        <Feather name={icon} size={24} color="#FFFFFF" />
      </View>
    ) : variant === 'primary' ? (
      <LinearGradient
        colors={['#8B5CF6', '#4F46E5']}
        style={[styles.controlCircle, styles.controlPrimary]}
      >
        <Feather name={icon} size={24} color="#FFFFFF" />
      </LinearGradient>
    ) : (
      <View style={[styles.controlCircle, active && styles.controlActive]}>
        <Feather name={icon} size={21} color="#FFFFFF" />
      </View>
    );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected: active }}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.control,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      {circle}
      <Text style={styles.controlLabel}>{label}</Text>
    </Pressable>
  );
}

function VoiceSettingsSheet({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { t, isRTL } = useLocalization();
  const { speakReplies, speechRate, captions, setVoiceSettings } =
    useCoachVoiceStore();
  const textAlign = isRTL ? 'right' : 'left';

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <Pressable style={styles.sheetBackdrop} onPress={onClose} />
      <View
        style={[
          styles.sheet,
          { paddingBottom: insets.bottom + 20, direction: isRTL ? 'rtl' : 'ltr' },
        ]}
      >
        <View style={styles.sheetHandle} />
        <Text style={[styles.sheetTitle, { textAlign }]}>
          {t('coachVoice.settings')}
        </Text>

        <View style={styles.settingRow}>
          <Text style={[styles.settingLabel, { textAlign }]}>
            {t('coachVoice.speakReplies')}
          </Text>
          <Switch
            value={speakReplies}
            onValueChange={(value) => setVoiceSettings({ speakReplies: value })}
            trackColor={{ true: '#8B5CF6' }}
          />
        </View>
        <View style={styles.settingRow}>
          <Text style={[styles.settingLabel, { textAlign }]}>
            {t('coachVoice.captions')}
          </Text>
          <Switch
            value={captions}
            onValueChange={(value) => setVoiceSettings({ captions: value })}
            trackColor={{ true: '#8B5CF6' }}
          />
        </View>

        <Text style={[styles.settingLabel, styles.speedTitle, { textAlign }]}>
          {t('coachVoice.speed')}
        </Text>
        <View style={styles.segment}>
          {SPEECH_RATES.map((rate) => {
            const selected = rate === speechRate;
            return (
              <Pressable
                key={rate}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setVoiceSettings({ speechRate: rate })}
                style={[styles.segmentItem, selected && styles.segmentSelected]}
              >
                <Text
                  style={[
                    styles.segmentText,
                    selected && styles.segmentTextSelected,
                  ]}
                >
                  {t(RATE_LABELS[rate])}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={onClose}
          style={styles.sheetDone}
        >
          <Text style={styles.sheetDoneText}>{t('common.done')}</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

/**
 * Voice conversation with the Bassera Coach: the user speaks, sees what was
 * heard, and the coach's reply is shown and read aloud. Turns go through the
 * same chat as the text Coach, so both screens show one conversation.
 */
export default function CoachVoiceScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t, isRTL } = useLocalization();
  const { profile } = useProfile();
  const reduceMotion = useReduceMotion();
  const chat = useFinTalkChat(true);
  const transcribe = useTranscribeSpeech();
  const { speakReplies, speechRate, captions, setVoiceSettings } =
    useCoachVoiceStore();

  const recorder = useAudioRecorder(RECORDING_OPTIONS);
  const recorderState = useAudioRecorderState(recorder, 100);

  const [phase, setPhase] = useState<Phase>('idle');
  const [muted, setMuted] = useState(false);
  const [userText, setUserText] = useState('');
  const [replyText, setReplyText] = useState('');
  const [errorKey, setErrorKey] = useState<TranslationKey | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [speechElapsed, setSpeechElapsed] = useState(0);

  /** Bumped whenever speech is cut off, so late callbacks are ignored. */
  const speechToken = useRef(0);
  const stopping = useRef(false);
  const mounted = useRef(true);

  const textAlign = isRTL ? 'right' : 'left';
  const currency = profile.preferences?.currency || DEFAULT_CURRENCY;
  const isRecording = recorderState.isRecording;
  const level = isRecording && !muted ? meterLevel(recorderState.metering) : 0;
  const speechTotal = replyText ? estimateSpeechMs(replyText, speechRate) : 0;
  const canTalk = chat.canSend && !transcribe.isPending;

  const discardRecording = useCallback(async () => {
    try {
      if (recorder.isRecording || stopping.current) await recorder.stop();
    } catch {
      // Already stopped.
    }
    void setAudioModeAsync({ allowsRecording: false }).catch(() => {});
  }, [recorder]);

  const silence = useCallback(() => {
    speechToken.current += 1;
    void stopSpeaking();
  }, []);

  // Leaving the screen ends the turn: nothing keeps talking or listening.
  useFocusEffect(
    useCallback(() => {
      mounted.current = true;
      return () => {
        mounted.current = false;
        silence();
        void discardRecording();
      };
    }, [silence, discardRecording]),
  );

  // Playback progress for the reply card while the coach is talking.
  useEffect(() => {
    if (phase !== 'speaking') return;
    const startedAt = Date.now();
    setSpeechElapsed(0);
    const timer = setInterval(() => {
      setSpeechElapsed(Math.min(Date.now() - startedAt, speechTotal));
    }, 200);
    return () => clearInterval(timer);
  }, [phase, speechTotal]);

  const speak = useCallback(
    (text: string) => {
      silence();
      const token = speechToken.current;
      setPhase('speaking');
      void speakReply(text, speechRate, {
        onDone: () => {
          if (token !== speechToken.current || !mounted.current) return;
          setSpeechElapsed(estimateSpeechMs(text, speechRate));
          setPhase('replied');
        },
        onError: () => {
          if (token !== speechToken.current || !mounted.current) return;
          setPhase('replied');
        },
      });
    },
    [silence, speechRate],
  );

  const askCoach = useCallback(
    async (text: string) => {
      setUserText(text);
      setReplyText('');
      setErrorKey(null);
      setPhase('thinking');
      const reply = await chat.ask(text);
      if (!mounted.current) return;
      if (reply === null) {
        setErrorKey(chat.limitReached ? 'coach.limitReached' : 'coach.sendError');
        setPhase('idle');
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        return;
      }
      setReplyText(reply);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      if (speakReplies) speak(reply);
      else setPhase('replied');
    },
    [chat, speak, speakReplies],
  );

  const startListening = useCallback(async () => {
    if (!canTalk) return;
    silence();
    setErrorKey(null);
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(t('voice.permissionTitle'), t('coachVoice.micPermission'), [
          ...(permission.canAskAgain
            ? []
            : [
                {
                  text: t('voice.openSettings'),
                  onPress: () => void Linking.openSettings().catch(() => {}),
                },
              ]),
          { text: t('common.ok'), style: 'cancel' as const },
        ]);
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setMuted(false);
      setPhase('listening');
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch {
      setErrorKey('voice.recordError');
      setPhase('idle');
    }
  }, [canTalk, recorder, silence, t]);

  const finishListening = useCallback(async () => {
    if (stopping.current) return;
    stopping.current = true;
    const durationMillis = recorderState.durationMillis;
    try {
      await recorder.stop();
    } catch {
      stopping.current = false;
      setErrorKey('voice.recordError');
      setPhase('idle');
      return;
    } finally {
      // Back to playback mode so the reply comes out of the speaker.
      void setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      }).catch(() => {});
    }
    stopping.current = false;
    const uri = recorder.uri;
    if (!uri || (durationMillis > 0 && durationMillis < MIN_RECORDING_MS)) {
      setErrorKey(uri ? 'coachVoice.tooShort' : 'voice.recordError');
      setPhase('idle');
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setPhase('transcribing');
    try {
      const transcript = await transcribe.mutateAsync({
        recording: describeRecording(uri, RECORDING_OPTIONS.web?.mimeType),
        currency,
      });
      if (!mounted.current) return;
      await askCoach(transcript);
    } catch {
      if (!mounted.current) return;
      setErrorKey('coachVoice.notHeard');
      setPhase('idle');
    }
  }, [askCoach, currency, recorder, recorderState.durationMillis, transcribe]);

  useEffect(() => {
    if (
      phase === 'listening' &&
      isRecording &&
      recorderState.durationMillis >= MAX_RECORDING_MS
    ) {
      void finishListening();
    }
  }, [phase, isRecording, recorderState.durationMillis, finishListening]);

  const toggleMute = () => {
    if (muted) recorder.record();
    else recorder.pause();
    setMuted(!muted);
    Haptics.selectionAsync();
  };

  const cancelListening = () => {
    void discardRecording();
    setPhase(replyText ? 'replied' : 'idle');
  };

  const interrupt = () => {
    silence();
    void startListening();
  };

  const togglePlayback = () => {
    if (phase === 'speaking') {
      silence();
      setPhase('replied');
    } else if (replyText) {
      speak(replyText);
    }
  };

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/coach');
  };

  const orbMood: OrbMood =
    phase === 'listening'
      ? 'listening'
      : phase === 'transcribing' || phase === 'thinking'
        ? 'thinking'
        : phase === 'speaking'
          ? 'talking'
          : 'happy';

  const status =
    phase === 'listening'
      ? muted
        ? t('coachVoice.muted')
        : t('coachVoice.listening')
      : phase === 'transcribing'
        ? t('coachVoice.transcribing')
        : phase === 'thinking'
          ? t('coachVoice.thinking')
          : null;

  const showWelcome = phase === 'idle';
  const showReply = (phase === 'speaking' || phase === 'replied') && !!replyText;
  const prompts = chat.suggestions.slice(0, 3);

  return (
    <View style={[styles.container, { direction: isRTL ? 'rtl' : 'ltr' }]}>
      <LinearGradient
        colors={['#140B3F', '#2B1678', '#4A2AAE']}
        locations={[0, 0.55, 1]}
        style={StyleSheet.absoluteFill}
      />

      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          onPress={goBack}
          hitSlop={12}
          style={styles.headerSide}
        >
          <Feather
            name={isRTL ? 'chevron-right' : 'chevron-left'}
            size={26}
            color="#FFFFFF"
          />
        </Pressable>
        <View style={styles.headerCenter}>
          <View style={styles.brandRow}>
            <CoachOrb size={22} mood="happy" reduceMotion />
            <Text style={styles.brand}>Bassera</Text>
            <Text style={styles.brandAr}>بصيرة</Text>
          </View>
          <Text style={styles.headerSubtitle}>{t('coachVoice.subtitle')}</Text>
        </View>
        <View style={styles.headerSide} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.body,
          showWelcome ? styles.bodyTop : styles.bodyCenter,
        ]}
        showsVerticalScrollIndicator={false}
      >
        <CoachOrb
          size={showWelcome ? 132 : 150}
          mood={orbMood}
          level={level}
          showRings={phase === 'listening' || phase === 'speaking'}
          reduceMotion={reduceMotion}
        />

        {showWelcome && (
          <>
            <Text style={styles.welcomeTitle}>
              {t('coachVoice.welcomeTitle')}
            </Text>
            <Text style={styles.welcomeText}>{t('coachVoice.welcomeText')}</Text>

            <View style={styles.micRow}>
              <VoiceWave level={0.7} bars={7} height={36} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('coachVoice.tapToTalk')}
                onPress={() => void startListening()}
                disabled={!canTalk}
                style={({ pressed }) => [
                  pressed && styles.pressed,
                  !canTalk && styles.disabled,
                ]}
              >
                <LinearGradient
                  colors={['#F06BC8', '#8B5CF6', '#4F46E5']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.micButton}
                >
                  <Feather name="mic" size={32} color="#FFFFFF" />
                </LinearGradient>
              </Pressable>
              <VoiceWave level={0.7} bars={7} height={36} />
            </View>
            <Text style={styles.micHint}>
              {chat.isLoading ? t('coachVoice.connecting') : t('coachVoice.tapToTalk')}
            </Text>

            <View style={styles.pillRow}>
              <Pressable
                accessibilityRole="button"
                onPress={goBack}
                style={({ pressed }) => [styles.pill, pressed && styles.pressed]}
              >
                <Feather name="message-square" size={16} color="#2A1260" />
                <Text style={styles.pillText}>{t('coachVoice.chatByText')}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => setSettingsOpen(true)}
                style={({ pressed }) => [styles.pill, pressed && styles.pressed]}
              >
                <Feather name="settings" size={16} color="#2A1260" />
                <Text style={styles.pillText}>{t('coachVoice.settings')}</Text>
              </Pressable>
            </View>

            {chat.isReady && !chat.limitReached && prompts.length > 0 && (
              <View style={styles.prompts}>
                <Text style={[styles.promptsTitle, { textAlign }]}>
                  {t('coachVoice.tryAsking')}
                </Text>
                {prompts.map((prompt, index) => (
                  <Pressable
                    key={prompt}
                    accessibilityRole="button"
                    disabled={!canTalk}
                    onPress={() => void askCoach(prompt)}
                    style={({ pressed }) => [
                      styles.promptChip,
                      pressed && styles.pressed,
                      !canTalk && styles.disabled,
                    ]}
                  >
                    <Text style={styles.promptIcon}>
                      {PROMPT_ICONS[index % PROMPT_ICONS.length]}
                    </Text>
                    <Text
                      style={[styles.promptText, { textAlign }]}
                      numberOfLines={2}
                    >
                      “{prompt}”
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}
          </>
        )}

        {status && (
          <>
            <Text style={styles.status} accessibilityLiveRegion="polite">
              {status}
            </Text>
            {phase === 'listening' ? (
              <>
                <VoiceWave
                  level={level}
                  height={46}
                  seed={Math.floor(recorderState.durationMillis / 100)}
                />
                <Text style={styles.statusHint}>
                  {formatClock(recorderState.durationMillis)} ·{' '}
                  {t('coachVoice.endHint')}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={cancelListening}
                  style={styles.cancelLink}
                  hitSlop={8}
                >
                  <Text style={styles.cancelText}>{t('common.cancel')}</Text>
                </Pressable>
              </>
            ) : (
              <View style={styles.thinkingRow}>
                <ActivityIndicator color="#C4B5FD" />
                {phase === 'thinking' && (
                  <Text style={styles.statusHint}>{t('coach.slowReply')}</Text>
                )}
              </View>
            )}
          </>
        )}

        {captions && userText && (phase === 'thinking' || phase === 'transcribing') ? (
          <View style={styles.youSaid}>
            <View style={styles.youSaidHeader}>
              <View style={styles.micBadge}>
                <Feather name="mic" size={11} color="#FFFFFF" />
              </View>
              <Text style={styles.youSaidLabel}>{t('coachVoice.youSaid')}</Text>
            </View>
            <Text style={[styles.youSaidText, { textAlign }]}>{userText}</Text>
          </View>
        ) : null}

        {showReply && (
          <View style={styles.replyCard}>
            <View style={styles.replyHeader}>
              <Feather name="bar-chart-2" size={14} color="#6D28D9" />
              <Text style={styles.replyLabel}>
                {t('coachVoice.coachName')}
              </Text>
            </View>
            {captions && (
              <ScrollView style={styles.replyScroll} nestedScrollEnabled>
                <Text style={[styles.replyText, { textAlign }]}>{replyText}</Text>
              </ScrollView>
            )}
            <View style={styles.playbackRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  phase === 'speaking' ? t('coachVoice.pause') : t('coachVoice.play')
                }
                onPress={togglePlayback}
                style={styles.playButton}
              >
                <Feather
                  name={phase === 'speaking' ? 'pause' : 'play'}
                  size={14}
                  color="#FFFFFF"
                />
              </Pressable>
              <PlaybackWave
                progress={speechTotal ? speechElapsed / speechTotal : 0}
                playedColor="#7C3AED"
                restColor="#DDD6FE"
              />
              <Text style={styles.playbackTime}>
                {formatClock(phase === 'speaking' ? speechElapsed : speechTotal)}
              </Text>
            </View>
          </View>
        )}

        {errorKey && (
          <View accessibilityRole="alert" style={styles.errorBanner}>
            <Feather name="alert-circle" size={16} color="#FDE68A" />
            <Text style={[styles.errorText, { textAlign }]}>{t(errorKey)}</Text>
          </View>
        )}
        {showWelcome && chat.limitReached && !errorKey && (
          <View accessibilityRole="alert" style={styles.errorBanner}>
            <Feather name="clock" size={16} color="#FDE68A" />
            <Text style={[styles.errorText, { textAlign }]}>
              {t('coach.limitReached')}
            </Text>
          </View>
        )}
        {showWelcome && chat.loadError && (
          <Pressable
            accessibilityRole="button"
            onPress={chat.refresh}
            style={styles.errorBanner}
          >
            <Feather name="cloud-off" size={16} color="#FDE68A" />
            <Text style={[styles.errorText, { textAlign }]}>
              {t('coach.loadError')} {t('common.retry')}
            </Text>
          </Pressable>
        )}
      </ScrollView>

      {!showWelcome && (
        <View style={[styles.controls, { paddingBottom: insets.bottom + 16 }]}>
          {phase === 'listening' ? (
            <>
              <ControlButton
                icon={muted ? 'mic-off' : 'mic'}
                label={muted ? t('coachVoice.unmute') : t('coachVoice.mute')}
                onPress={toggleMute}
                active={muted}
              />
              <ControlButton
                icon="phone-off"
                label={t('coachVoice.end')}
                onPress={() => void finishListening()}
                variant="danger"
              />
            </>
          ) : phase === 'speaking' || phase === 'replied' ? (
            <>
              <ControlButton
                icon="rotate-cw"
                label={t('coachVoice.replay')}
                onPress={() => replyText && speak(replyText)}
              />
              {phase === 'speaking' ? (
                <ControlButton
                  icon="square"
                  label={t('coachVoice.interrupt')}
                  onPress={interrupt}
                  disabled={!canTalk}
                />
              ) : (
                <ControlButton
                  icon="mic"
                  label={t('coachVoice.talk')}
                  onPress={() => void startListening()}
                  variant="primary"
                  disabled={!canTalk}
                />
              )}
            </>
          ) : null}
          <ControlButton
            icon="type"
            label={t('coachVoice.captions')}
            onPress={() => setVoiceSettings({ captions: !captions })}
            active={captions}
          />
        </View>
      )}

      <VoiceSettingsSheet
        visible={settingsOpen}
        onClose={() => setSettingsOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#140B3F' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  headerSide: { width: 36, alignItems: 'flex-start' },
  headerCenter: { flex: 1, alignItems: 'center' },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  brand: { fontFamily: 'Inter_700Bold', fontSize: 18, color: '#FFFFFF' },
  brandAr: {
    fontFamily: 'Inter_700Bold',
    fontSize: 18,
    color: '#FFFFFF',
    marginStart: 6,
  },
  headerSubtitle: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12,
    color: 'rgba(255,255,255,0.7)',
    marginTop: 2,
  },
  body: { paddingHorizontal: 20, paddingBottom: 24, alignItems: 'center' },
  bodyTop: { paddingTop: 0 },
  bodyCenter: { flexGrow: 1, justifyContent: 'center' },
  welcomeTitle: {
    fontFamily: 'Inter_700Bold',
    fontSize: 20,
    color: '#FFFFFF',
    textAlign: 'center',
  },
  welcomeText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
    lineHeight: 20,
    color: 'rgba(255,255,255,0.8)',
    textAlign: 'center',
    marginTop: 8,
    maxWidth: 300,
  },
  micRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginTop: 22,
  },
  micButton: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: 'rgba(255,255,255,0.35)',
    shadowColor: '#C084FC',
    shadowOpacity: 0.9,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 0 },
    elevation: 12,
  },
  micHint: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    color: 'rgba(255,255,255,0.85)',
    marginTop: 10,
  },
  pillRow: { flexDirection: 'row', gap: 12, marginTop: 18 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  pillText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: '#2A1260' },
  prompts: { alignSelf: 'stretch', marginTop: 24, gap: 10 },
  promptsTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 15,
    color: '#FFFFFF',
    marginBottom: 2,
  },
  promptChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 11,
  },
  promptIcon: { fontSize: 16 },
  promptText: {
    flex: 1,
    fontFamily: 'Inter_500Medium',
    fontSize: 13,
    color: '#1F1147',
  },
  status: {
    fontFamily: 'Inter_700Bold',
    fontSize: 22,
    color: '#FFFFFF',
    marginTop: 8,
    marginBottom: 14,
  },
  statusHint: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12,
    color: 'rgba(255,255,255,0.65)',
    marginTop: 10,
    textAlign: 'center',
  },
  thinkingRow: { alignItems: 'center' },
  youSaid: {
    alignSelf: 'stretch',
    marginTop: 22,
    borderRadius: 18,
    padding: 16,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  youSaidHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  micBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#8B5CF6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  youSaidLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: '#FFFFFF' },
  youSaidText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
    lineHeight: 20,
    color: 'rgba(255,255,255,0.85)',
    marginTop: 8,
  },
  replyCard: {
    alignSelf: 'stretch',
    marginTop: 18,
    borderRadius: 20,
    padding: 16,
    backgroundColor: '#FFFFFF',
  },
  replyHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  replyLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: '#6D28D9' },
  replyScroll: { maxHeight: 220, marginTop: 10 },
  replyText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
    lineHeight: 21,
    color: '#1F2937',
  },
  playbackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 14,
  },
  playButton: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#7C3AED',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playbackTime: { fontFamily: 'Inter_500Medium', fontSize: 12, color: '#374151' },
  errorBanner: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 16,
    borderRadius: 14,
    padding: 12,
    backgroundColor: 'rgba(0,0,0,0.25)',
  },
  errorText: {
    flex: 1,
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    lineHeight: 18,
    color: '#FFFFFF',
  },
  controls: {
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    alignItems: 'flex-start',
    paddingTop: 14,
    paddingHorizontal: 16,
  },
  control: { alignItems: 'center', gap: 8, minWidth: 72 },
  controlCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  controlActive: { backgroundColor: 'rgba(139,92,246,0.55)' },
  controlDanger: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#EF4444',
    borderWidth: 0,
  },
  controlPrimary: { width: 64, height: 64, borderRadius: 32, borderWidth: 0 },
  controlLabel: { fontFamily: 'Inter_500Medium', fontSize: 12, color: '#FFFFFF' },
  cancelLink: { marginTop: 14, paddingHorizontal: 12, paddingVertical: 4 },
  cancelText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12,
    color: 'rgba(255,255,255,0.7)',
    textDecorationLine: 'underline',
  },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.45 },
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#E2E8F0',
    marginBottom: 14,
  },
  sheetTitle: {
    fontFamily: 'Inter_700Bold',
    fontSize: 17,
    color: '#111827',
    marginBottom: 8,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  settingLabel: {
    flex: 1,
    fontFamily: 'Inter_500Medium',
    fontSize: 14,
    color: '#111827',
  },
  speedTitle: { marginTop: 8, marginBottom: 10 },
  segment: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    padding: 4,
  },
  segmentItem: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: 9,
  },
  segmentSelected: { backgroundColor: '#FFFFFF' },
  segmentText: { fontFamily: 'Inter_500Medium', fontSize: 13, color: '#64748B' },
  segmentTextSelected: { color: '#2E3192', fontFamily: 'Inter_600SemiBold' },
  sheetDone: {
    marginTop: 20,
    backgroundColor: '#2E3192',
    borderRadius: 14,
    alignItems: 'center',
    paddingVertical: 13,
  },
  sheetDoneText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: '#FFFFFF' },
});
