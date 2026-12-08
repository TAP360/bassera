export type ScoreTier = "LOW" | "MODERATE" | "HIGH";

export interface MoneyPersonalityDimension {
  key: string;
  label: string;
  profileName: string;
  score: number;
  tier: ScoreTier;
  narrative: string;
  populationAverage: number;
}

export interface MoneyPersonality {
  questionnaireCode: string;
  questionnaireVersion: number;
  completedAt?: string | null;
  dominant: { key: string; profileName: string };
  dimensions: MoneyPersonalityDimension[];
}

/**
 * Every score group is optional: the API omits whatever it has not computed for a
 * consumer yet (a profile can carry `efi` but no `riskIndicators`), so screens must
 * treat each number as possibly absent rather than trusting the shape.
 */
export interface EfiDimensions {
  awareness?: number | null;
  confidence?: number | null;
  impulseControl?: number | null;
  stressMgmt?: number | null;
  planning?: number | null;
}

export interface RiskIndicators {
  anxietyIndex?: number | null;
  spendingTriggerIndex?: number | null;
  emotionalStability?: number | null;
}

export interface FinancialProfileScores {
  wellness?: {
    score?: number | null;
    delta30d?: number | null;
    label?: string | null;
    components?: {
      savingsRate?: number | null;
      debtRatio?: string | null;
      habitScore?: string | null;
    } | null;
  } | null;
  efi?: {
    score?: number | null;
    delta30d?: number | null;
    dimensions?: EfiDimensions | null;
  } | null;
  confidence?: {
    score?: number | null;
    delta30d?: number | null;
  } | null;
  riskIndicators?: RiskIndicators | null;
}

export interface FinancialProfileInsight {
  id: string;
  text: string;
  action?: { type: string; goalId?: string } | null;
  generatedAt?: string | null;
  source?: string | null;
}

export interface FinancialProfile {
  id: string;
  userId: string;
  businessRefId: string;
  monthlyIncome?: number | null;
  monthlySurplus?: number | null;
  salaryRange: string | null;
  investmentHorizon: string | null;
  investmentHorizonSource: string | null;
  riskTolerance: string | null;
  currency: string;
  country: string;
  halalMode: boolean;
  dependents: number | null;
  employmentStatus: string | null;
  segmentId: string | null;
  createdAt: string;
  updatedAt: string;
  moneyPersonality?: MoneyPersonality | null;
  scores?: FinancialProfileScores | null;
  engagement?: {
    streak?: { currentDays: number; longestDays: number; lastActiveDate: string } | null;
    moodToday?: { mood: string; recordedAt: string } | null;
  } | null;
  scoresComputedAt?: string | null;
  todayInsight?: FinancialProfileInsight | null;
}
