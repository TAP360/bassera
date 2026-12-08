/** GET /v1/ai/transactions/nudges response (schema_version 1). */

/** "ok" means the section has data; anything else (e.g. not enough history) means skip it. */
export type NudgeSectionStatus = 'ok' | (string & {});

export interface SavingsPeriodNudge {
  status: NudgeSectionStatus;
  /** "declining"/"down" and "improving"/"up" both appear, depending on the section. */
  trend?: 'up' | 'down' | 'flat' | 'stable' | 'improving' | 'declining' | (string & {}) | null;
  change_amount?: number | null;
  /** Null when the previous period was zero, so no percentage can be computed. */
  change_pct?: number | null;
  message?: string | null;
}

/** Each entry of `smart_nudges` carries exactly one of these keys. */
export type SmartNudgeCategory =
  | 'weekly_comparison'
  | 'monthly_comparison'
  | 'goals_progress'
  | 'savings_tips';

export const SMART_NUDGE_CATEGORIES: SmartNudgeCategory[] = [
  'weekly_comparison',
  'monthly_comparison',
  'goals_progress',
  'savings_tips',
];

export type SmartNudgeEntry = Partial<Record<SmartNudgeCategory, string | null>>;

export interface AnomalyNudge {
  nudge_id?: string;
  created_at: string;
  as_of: string;
  transaction: {
    merchant: string;
    amount: number;
    currency: string;
    category: string;
    date: string;
  };
  anomaly_score: number;
  reason_codes: string[];
  reasons: string[];
  message?: string | null;
}

export interface EmergencyNudge {
  status: NudgeSectionStatus;
  goals: unknown[];
  ignored_goals: unknown[];
  total_target: number;
  ytd_savings: number;
  progress_pct: number;
  required_monthly_savings: number;
  avg_monthly_savings_ytd: number;
  pace: 'ahead' | 'on_track' | 'behind' | (string & {});
  message?: string | null;
}

/** Category cuts the API suggests, summarized for the user in `strategy_text`. */
export interface RecommendationStrategy {
  status: NudgeSectionStatus;
  reductions?: { category: string; message?: string | null }[] | null;
  strategy_text?: string | null;
}

export interface NudgesResponse {
  schema_version: number;
  user_id: string;
  as_of?: string;
  generated_at?: string;
  refreshed_as_of?: string;
  currency?: string;
  timezone?: string;
  savings?: {
    status: NudgeSectionStatus;
    monthly?: SavingsPeriodNudge | null;
    weekly?: SavingsPeriodNudge | null;
  } | null;
  anomaly?: AnomalyNudge[] | null;
  emergency?: EmergencyNudge | null;
  recommendation_strategy?: RecommendationStrategy | null;
  smart_nudges?: SmartNudgeEntry[] | null;
}
