import { cache } from "react";
import { createClient } from "@/utils/supabase/server";
import {
  FREE_TIER_LIMITS,
  PRO_TIER_LIMITS,
  type GatedEntity,
} from "@/lib/plan-limits";

export { FREE_TIER_LIMITS, PRO_TIER_LIMITS, type GatedEntity };

const RUNNING_MEETING_STATUSES = ["upcoming", "active", "processing"] as const;

export interface SubscriptionGateResult {
  allowed: boolean;
  isPro: boolean;
  subscriptionStatus: string | null;
  currentCount: number;
  limit: number;
  reason?: string;
}

const ACTIVE_SUBSCRIPTION_STATUSES = ["active", "authenticated"] as const;

export const getIsUserPro = cache(async function getIsUserPro(
  userId: string
): Promise<boolean> {
  const supabase = await createClient();

  const { data: subscription } = await supabase
    .from("subscriptions")
    .select("status, current_period_end")
    .eq("user_id", userId)
    .in("status", [...ACTIVE_SUBSCRIPTION_STATUSES])
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const hasValidPeriod =
    !subscription?.current_period_end ||
    new Date(subscription.current_period_end).getTime() > Date.now();

  return Boolean(subscription && hasValidPeriod);
});

/**
 * Subscription Gating Helper
 * Queries the `subscriptions` table for an active Pro subscription.
 * Free users are capped at 1 AI agent and 1 meeting.
 * Pro users are capped at 10 AI agents and 30 running meetings.
 */
export const checkSubscriptionAndLimits = cache(async function checkSubscriptionAndLimits(
  userId: string,
  entity: GatedEntity
): Promise<SubscriptionGateResult> {
  const supabase = await createClient();

  const { data: subscription } = await supabase
    .from("subscriptions")
    .select("status, current_period_end")
    .eq("user_id", userId)
    .in("status", [...ACTIVE_SUBSCRIPTION_STATUSES])
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const hasValidPeriod =
    !subscription?.current_period_end ||
    new Date(subscription.current_period_end).getTime() > Date.now();

  const isPro = Boolean(subscription && hasValidPeriod);

  let countQuery = supabase
    .from(entity)
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);

  if (isPro && entity === "meetings") {
    countQuery = countQuery.in("status", [...RUNNING_MEETING_STATUSES]);
  }

  const { count, error } = await countQuery;

  if (error) {
    throw new Error(`Failed to check ${entity} count: ${error.message}`);
  }

  const currentCount = count ?? 0;
  const limit = isPro ? PRO_TIER_LIMITS[entity] : FREE_TIER_LIMITS[entity];

  if (currentCount >= limit) {
    const entityLabel =
      entity === "agents"
        ? "AI agent"
        : isPro
        ? "running meeting"
        : "meeting";
    const pluralLabel =
      entity === "agents"
        ? "AI agents"
        : isPro
        ? "running meetings"
        : "meetings";
    const actionHint = isPro
      ? entity === "agents"
        ? "Delete an unused agent to create a new one."
        : "Complete or cancel a running meeting before starting another."
      : "Upgrade to Pro for up to 10 AI agents and 30 running meetings.";

    return {
      allowed: false,
      isPro,
      subscriptionStatus: subscription?.status ?? null,
      currentCount,
      limit,
      reason: `${isPro ? "Pro" : "Free"} plan allows up to ${limit} ${
        limit === 1 ? entityLabel : pluralLabel
      }. ${actionHint}`,
    };
  }

  return {
    allowed: true,
    isPro: isPro,
    subscriptionStatus: subscription?.status ?? null,
    currentCount,
    limit,
  };
});
