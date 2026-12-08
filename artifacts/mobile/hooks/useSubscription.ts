import { isAxiosError } from "axios";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useAuthStore } from "@/stores/authStore";
import { httpClient, refreshSession } from "@/utils/httpClient";
import type {
  LocalizedText,
  PlanCatalog,
  PlanCode,
  Subscription,
  SubscriptionChange,
} from "@/types/subscription";
import { consumerQueryKey } from "./useConsumerSession";

const PLANS_PATH = "/v1/identity/consumer/plans";
const SUBSCRIPTION_PATH = "/v1/identity/consumer/me/subscription";

const SUBSCRIPTION_ROOT = ["identity", "subscription"] as const;
export const planCatalogQueryKey = (userId?: string) =>
  [...SUBSCRIPTION_ROOT, "plans", userId ?? null] as const;
export const subscriptionQueryKey = (userId?: string) =>
  [...SUBSCRIPTION_ROOT, "me", userId ?? null] as const;

/** Brand colour per plan code; unknown codes fall back to the free colour. */
export const PLAN_COLORS: Record<string, string> = {
  FREE: "#64748B",
  PREMIUM: "#F37021",
  PREMIUM_PLUS: "#92278F",
};
export const planColor = (code?: string) =>
  (code && PLAN_COLORS[code]) || PLAN_COLORS.FREE;

/** Picks the user's language from the API's {en, ar} pair. */
export const localizedText = (
  text: LocalizedText | undefined,
  language: string,
) => (!text ? "" : language === "ar" ? text.ar || text.en : text.en || text.ar);

function useSessionUser() {
  const userId = useAuthStore((state) => state.tokens?.userId);
  const sessionReady = useAuthStore((state) => state.sessionReady);
  return { userId, hasSession: !!userId && sessionReady };
}

/** GET /plans: the catalogue, each plan marked CURRENT / UPGRADE / DOWNGRADE / SAME_TIER. */
export function usePlanCatalog(enabled = true) {
  const { userId, hasSession } = useSessionUser();
  const query = useQuery<PlanCatalog>({
    queryKey: planCatalogQueryKey(userId),
    enabled: enabled && hasSession,
    staleTime: 60_000,
    retry: 1,
    queryFn: async () => (await httpClient.get<PlanCatalog>(PLANS_PATH)).data,
  });
  return { ...query, hasSession };
}

/** GET /me/subscription: the user's current plan, its limits and features. */
export function useSubscription(enabled = true) {
  const { userId, hasSession } = useSessionUser();
  const query = useQuery<Subscription>({
    queryKey: subscriptionQueryKey(userId),
    enabled: enabled && hasSession,
    staleTime: 60_000,
    retry: 1,
    queryFn: async () =>
      (await httpClient.get<Subscription>(SUBSCRIPTION_PATH)).data,
  });
  return { ...query, hasSession };
}

/** True when the server refuses a self-service switch until payment exists (non-dev environments). */
export function isPaymentRequiredError(error: unknown): boolean {
  if (!isAxiosError(error) || error.response?.status !== 403) return false;
  const data = error.response.data as unknown;
  if (typeof data === "string") return data.includes("PAYMENT_REQUIRED");
  return JSON.stringify(data ?? "").includes("PAYMENT_REQUIRED");
}

/** POST /me/subscription {plan}: switches at once, then refreshes the token so its plan claim matches. */
export function useChangePlan() {
  const queryClient = useQueryClient();
  const { userId, hasSession } = useSessionUser();

  const mutation = useMutation({
    mutationFn: async (plan: PlanCode) => {
      if (!hasSession) throw new Error("INVALID_SESSION");
      const response = await httpClient.post<SubscriptionChange>(
        SUBSCRIPTION_PATH,
        { plan },
      );
      return response.data;
    },
    onSuccess: async (result) => {
      queryClient.setQueryData<Subscription>(subscriptionQueryKey(userId), {
        plan: result.plan,
        since: result.since,
        source: result.source,
      });
      // The access token carries a plan claim; rotate it so plan-gated APIs see the new plan.
      await refreshSession().catch(() => undefined);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: SUBSCRIPTION_ROOT }),
        queryClient.invalidateQueries({ queryKey: consumerQueryKey(userId) }),
      ]);
    },
  });

  return { ...mutation, hasSession };
}
