import { isAxiosError } from 'axios';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { useLocalization } from '@/localization';
import { useAuthStore } from '@/stores/authStore';
import { httpClient } from '@/utils/httpClient';
import {
  SMART_NUDGE_CATEGORIES,
  type NudgesResponse,
  type SmartNudgeCategory,
} from '@/types/nudges';

const NUDGES_PATH = '/v1/ai/transactions/nudges';
const FORECASTER_RUN_PATH = '/v1/ai/transactions/forecaster/run';
// A forecaster run does more work than a read, so allow it longer than the 30s default.
const FORECASTER_RUN_TIMEOUT_MS = 90_000;
const NUDGES_REFRESH_PATH = '/v1/ai/transactions/nudges/refresh';
const NUDGES_REFRESH_TIMEOUT_MS = 90_000;

/** Every message the response can carry, by the section it came from. */
export type NudgeCategory =
  | 'anomaly'
  | 'savings_weekly'
  | 'savings_monthly'
  | SmartNudgeCategory
  | 'emergency';

export type NudgeIcon =
  | 'trending-up'
  | 'trending-down'
  | 'alert-circle'
  | 'shield'
  | 'calendar'
  | 'bar-chart-2'
  | 'activity'
  | 'target'
  | 'zap';

/** A palette token, so each category keeps its meaning in both light and dark mode. */
export type NudgeColorToken =
  | 'success'
  | 'warning'
  | 'destructive'
  | 'indigo'
  | 'purple'
  | 'orange';

/**
 * The look of each category: weekly sections share indigo and monthly ones purple,
 * goals are orange, tips green, unusual spending red and the emergency fund amber.
 */
export const NUDGE_CATEGORY_STYLES: Record<
  NudgeCategory,
  { colorToken: NudgeColorToken; icon: NudgeIcon; titleKey: string }
> = {
  anomaly: { colorToken: 'destructive', icon: 'alert-circle', titleKey: 'insights.nudge.anomaly' },
  savings_weekly: { colorToken: 'indigo', icon: 'activity', titleKey: 'insights.nudge.savingsWeekly' },
  savings_monthly: { colorToken: 'purple', icon: 'activity', titleKey: 'insights.nudge.savingsMonthly' },
  weekly_comparison: { colorToken: 'indigo', icon: 'calendar', titleKey: 'insights.nudge.weeklyComparison' },
  monthly_comparison: { colorToken: 'purple', icon: 'bar-chart-2', titleKey: 'insights.nudge.monthlyComparison' },
  goals_progress: { colorToken: 'orange', icon: 'target', titleKey: 'insights.nudge.goalsProgress' },
  savings_tips: { colorToken: 'success', icon: 'zap', titleKey: 'insights.nudge.savingsTips' },
  emergency: { colorToken: 'warning', icon: 'shield', titleKey: 'insights.nudge.emergency' },
};

/** Savings cards show where the trend is heading instead of the category's default icon. */
const SAVINGS_TREND_ICONS: Record<string, NudgeIcon> = {
  up: 'trending-up',
  improving: 'trending-up',
  down: 'trending-down',
  declining: 'trending-down',
};

/** One card in the Smart Nudges list, flattened from the response sections. */
export interface Nudge {
  id: string;
  category: NudgeCategory;
  /** Key into the active palette from `useColors()`. */
  colorToken: NudgeColorToken;
  icon: NudgeIcon;
  /** Localization key for the card heading. */
  titleKey: string;
  message: string;
}

// The server writes messages in the language named here, not from Accept-Language.
const NUDGE_LANGUAGE = { en: 'english', ar: 'arabic' } as const;

export const nudgesQueryKey = (userId?: string, language?: string) =>
  ['ai', 'nudges', userId ?? null, language ?? null] as const;

/**
 * Flattens every section that carries a message into one list of cards, each
 * tagged with the category it came from so the UI can colour it.
 */
export function toNudges(data: NudgesResponse): Nudge[] {
  const nudges: Nudge[] = [];
  const add = (
    id: string,
    category: NudgeCategory,
    message: string | null | undefined,
    icon?: NudgeIcon,
  ) => {
    const text = message?.trim();
    if (!text) return;
    const style = NUDGE_CATEGORY_STYLES[category];
    nudges.push({
      id,
      category,
      colorToken: style.colorToken,
      icon: icon ?? style.icon,
      titleKey: style.titleKey,
      message: text,
    });
  };

  // Unusual transactions first: they're the ones that need the user's attention.
  (data.anomaly ?? []).forEach((anomaly, index) => {
    add(`anomaly-${anomaly?.nudge_id ?? index}`, 'anomaly', anomaly?.message);
  });

  if (data.savings?.status === 'ok') {
    for (const period of ['weekly', 'monthly'] as const) {
      const savings = data.savings[period];
      if (savings?.status !== 'ok') continue;
      add(
        `savings-${period}`,
        period === 'weekly' ? 'savings_weekly' : 'savings_monthly',
        savings.message,
        SAVINGS_TREND_ICONS[savings.trend ?? ''],
      );
    }
  }

  // Each `smart_nudges` entry is an object holding a single category key.
  (data.smart_nudges ?? []).forEach((entry, index) => {
    if (!entry || typeof entry !== 'object') return;
    for (const category of SMART_NUDGE_CATEGORIES) {
      add(`smart-${category}-${index}`, category, entry[category]);
    }
  });

  if (data.emergency?.status === 'ok') add('emergency', 'emergency', data.emergency.message);

  // Sections can repeat the same sentence; show it once.
  const seen = new Set<string>();
  return nudges.filter((nudge) => {
    if (seen.has(nudge.message)) return false;
    seen.add(nudge.message);
    return true;
  });
}

/** The endpoint sometimes answers with the JSON document as a quoted string. */
export function parseNudgesBody(body: unknown): NudgesResponse {
  const parsed = typeof body === 'string' ? safeParse(body) : body;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('INVALID_API_RESPONSE');
  }
  return parsed as NudgesResponse;
}

function safeParse(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

/** GET /v1/ai/transactions/nudges: savings trends, unusual spending and emergency-fund pace. */
export function useNudges(enabled = true) {
  const queryClient = useQueryClient();
  const userId = useAuthStore((state) => state.tokens?.userId);
  const sessionReady = useAuthStore((state) => state.sessionReady);
  const { language } = useLocalization();
  const hasSession = !!userId && sessionReady;

  const query = useQuery({
    queryKey: nudgesQueryKey(userId, language),
    enabled: enabled && hasSession,
    // Nudges are generated once a day on the server.
    staleTime: 5 * 60_000,
    // The fetch already rebuilds and retries once on its own; repeating the
    // whole run → get → refresh → get chain would only add load.
    retry: false,
    // Keep the previous language's cards visible while the new language loads.
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[2] === userId ? previous : undefined,
    queryFn: async ({ signal }) => {
      // Refresh the forecaster first so the nudges reflect the latest transactions.
      try {
        await httpClient.post(FORECASTER_RUN_PATH, undefined, {
          signal,
          timeout: FORECASTER_RUN_TIMEOUT_MS,
        });
        // The run also refreshes the forecast shown on Insights.
        void queryClient.invalidateQueries({ queryKey: ['ai', 'forecaster'] });
      } catch (error) {
        // A cancelled query should stop here; a failed run still leaves the last nudges usable.
        if (signal.aborted) throw error;
      }
      const nudgeLanguage = NUDGE_LANGUAGE[language] ?? 'english';
      const fetchNudges = async () =>
        parseNudgesBody(
          (
            await httpClient.get<NudgesResponse | string>(NUDGES_PATH, {
              params: { language: nudgeLanguage },
              signal,
            })
          ).data,
        );

      try {
        return await fetchNudges();
      } catch (error) {
        // Only a server answer (e.g. nudges not built yet) is worth rebuilding;
        // a cancelled or offline request would fail the same way again.
        if (signal.aborted || !isAxiosError(error) || !error.response) throw error;
      }
      // Build the missing nudges, then read them once more.
      await httpClient.post(NUDGES_REFRESH_PATH, undefined, {
        params: { build_missing: true, language: nudgeLanguage },
        signal,
        timeout: NUDGES_REFRESH_TIMEOUT_MS,
      });
      return fetchNudges();
    },
    select: toNudges,
  });

  return { ...query, hasSession };
}
