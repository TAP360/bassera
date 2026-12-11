/**
 * Feature flags for the demo stage of the app.
 *
 * Each flag has a safe default for App Store review and can be overridden at
 * build time with an EXPO_PUBLIC_* variable ("true" or "false"), for example in
 * an EAS build profile's `env` block.
 */
function envFlag(value: string | undefined, fallback: boolean): boolean {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return fallback;
}

export const featureFlags = {
  /**
   * Shows "Delete account" in Profile. Apple requires it in any app that lets
   * users create an account (Guideline 5.1.1(v)), so it is on by default.
   */
  accountDeletion: envFlag(
    process.env.EXPO_PUBLIC_FEATURE_ACCOUNT_DELETION,
    true,
  ),
  /**
   * Shows the paid plans: the plan card and prices in Profile and the Upgrade
   * screen. Off while the app is in its demo stage, because paid digital
   * features on iOS must be sold through In-App Purchase (Guideline 3.1.1).
   */
  plans: envFlag(process.env.EXPO_PUBLIC_FEATURE_PLANS, false),
} as const;
