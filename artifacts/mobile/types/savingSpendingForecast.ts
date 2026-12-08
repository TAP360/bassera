/** One row of `months[]`: an actual month, or the predicted one when `forecast` is true. */
export interface SavingSpendingMonth {
  /** yyyy-MM */
  month: string;
  income?: number | null;
  spending?: number | null;
  /** Income minus spending as the backend computed it; can be negative (a deficit). */
  savings?: number | null;
  /** true for the predicted month, absent for actuals. */
  forecast?: boolean;
}

/**
 * GET /v1/ai/transactions/forecaster/saving-and-spending/monthly
 * (404 until the forecaster has run for this user).
 */
export interface SavingSpendingForecast {
  schema_version: number;
  user_id: string;
  /** yyyy-MM-dd */
  as_of?: string;
  generated_at?: string;
  currency?: string;
  timezone?: string;
  /** yyyy-MM */
  forecast_month?: string;
  method?: { name?: string; [key: string]: unknown } | null;
  summary?: Record<string, unknown> | null;
  months?: SavingSpendingMonth[] | null;
}
