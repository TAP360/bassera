/**
 * One month row. Besides `month` and `forecast`, the backend emits one numeric key per
 * category id listed in `categories[]` (free-form dict, so keys are not guaranteed).
 */
export interface CategoryForecastMonth {
  /** yyyy-MM */
  month: string;
  /** true for predicted months, false/absent for actuals. */
  forecast?: boolean;
  [category: string]: unknown;
}

/** GET /v1/ai/transactions/forecaster/per-category (404 until the forecaster has run). */
export interface CategoryForecast {
  schema_version: number;
  user_id: string;
  /** yyyy-MM-dd */
  as_of: string;
  generated_at: string;
  currency: string;
  timezone: string;
  /** yyyy-MM */
  forecast_month: string;
  method?: { name?: string; [key: string]: unknown };
  categories: string[];
  months: CategoryForecastMonth[];
}
