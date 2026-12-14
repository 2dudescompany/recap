import { redirect } from "next/navigation";
import { getCachedUser } from "@/lib/request-cache";
import { getCashfreeMode, getSubscriptionPlans } from "@/lib/cashfree";
import { getUserSubscription } from "@/modules/subscriptions/actions";
import { UpgradeView } from "@/modules/subscriptions/ui/upgrade-view";

interface UpgradePageProps {
  searchParams: Promise<{
    order_id?: string;
    plan_id?: string;
  }>;
}

export default async function UpgradePage({ searchParams }: UpgradePageProps) {
  const user = await getCachedUser();

  if (!user) {
    redirect("/login");
  }

  const [subscription, params] = await Promise.all([
    getUserSubscription(),
    searchParams,
  ]);

  const plans = getSubscriptionPlans();
  const cashfreeMode = getCashfreeMode();
  const initialPlanId =
    params.plan_id === "annual"
      ? "annual"
      : params.plan_id === "monthly"
      ? "monthly"
      : undefined;

  return (
    <UpgradeView
      plans={plans}
      subscription={subscription}
      cashfreeMode={cashfreeMode}
      initialOrderId={params.order_id}
      initialPlanId={initialPlanId}
    />
  );
}
