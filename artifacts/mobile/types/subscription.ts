export type PlanCode = "FREE" | "PREMIUM" | "PREMIUM_PLUS" | (string & {});

/** How a plan compares with the user's current plan. */
export type PlanChange = "CURRENT" | "UPGRADE" | "DOWNGRADE" | "SAME_TIER";

export interface LocalizedText {
  en: string;
  ar: string;
}

export interface PlanLimits {
  coachMessagesPerDay: number;
  coachTokensPerDay: number;
}

export interface Plan {
  code: PlanCode;
  tier: number;
  name: LocalizedText;
  price: number;
  currency: string;
  period: "MONTH" | (string & {});
  features: LocalizedText[];
  limits: PlanLimits;
  isDefault: boolean;
}

export interface CatalogPlan extends Plan {
  change: PlanChange;
}

/** GET /v1/identity/consumer/plans */
export interface PlanCatalog {
  current: { code: PlanCode; since: string } | null;
  plans: CatalogPlan[];
}

export type SubscriptionSource = "SELF" | "STAFF" | "SYSTEM" | (string & {});

/** GET /v1/identity/consumer/me/subscription */
export interface Subscription {
  plan: Plan;
  since: string;
  source: SubscriptionSource;
}

/** POST /v1/identity/consumer/me/subscription */
export interface SubscriptionChange extends Subscription {
  /** UPGRADE, DOWNGRADE, or NONE when already on the plan. */
  change: "UPGRADE" | "DOWNGRADE" | "NONE" | (string & {});
  previousPlan: PlanCode;
}
