"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Script from "next/script";
import { useRouter } from "next/navigation";
import { Check, Crown } from "lucide-react";
import type { Subscription } from "@/types/database";
import type { CashfreeMode, SubscriptionPlanConfig } from "@/lib/cashfree";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface CashfreeCheckoutResult {
  error?: {
    message?: string;
    code?: string;
  };
  redirect?: boolean;
  paymentDetails?: {
    paymentMessage?: string;
  };
}

interface CashfreeInstance {
  checkout: (options: {
    paymentSessionId: string;
    redirectTarget: "_modal" | "_self" | "_blank";
  }) => Promise<CashfreeCheckoutResult>;
}

declare global {
  interface Window {
    Cashfree?: (options: { mode: CashfreeMode }) => CashfreeInstance;
  }
}

interface UpgradeViewProps {
  plans: SubscriptionPlanConfig[];
  subscription: Subscription | null;
  cashfreeMode?: CashfreeMode;
  initialOrderId?: string;
  initialPlanId?: "monthly" | "annual";
}

export function UpgradeView({
  plans,
  subscription,
  cashfreeMode = "sandbox",
  initialOrderId,
  initialPlanId,
}: UpgradeViewProps) {
  const router = useRouter();
  const [loadingPlan, setLoadingPlan] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [activatedPro, setActivatedPro] = useState(false);
  const handledReturnOrderRef = useRef<string | null>(null);

  const isPro =
    activatedPro ||
    subscription?.status === "active" ||
    subscription?.status === "authenticated";

  const verifyCashfreeOrder = useCallback(
    async (orderId: string, planId?: "monthly" | "annual") => {
      setVerifying(true);
      setError(null);
      try {
        const verifyRes = await fetch("/api/verify-payment", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            order_id: orderId,
            plan_id: planId,
          }),
        });
        const verifyJson = (await verifyRes.json()) as {
          verified?: boolean;
          error?: string;
        };

        if (!verifyRes.ok || !verifyJson.verified) {
          setError(verifyJson.error ?? "Payment verification failed.");
          return false;
        }

        setActivatedPro(true);
        setSuccessNotice(
          "Payment verified! Your Recap AI Pro plan is now active."
        );
        router.refresh();
        return true;
      } catch {
        setError("Unable to verify Cashfree payment status.");
        return false;
      } finally {
        setVerifying(false);
        setLoadingPlan(null);
      }
    },
    [router]
  );

  useEffect(() => {
    if (
      !initialOrderId ||
      handledReturnOrderRef.current === initialOrderId ||
      isPro
    ) {
      return;
    }

    handledReturnOrderRef.current = initialOrderId;
    void verifyCashfreeOrder(initialOrderId, initialPlanId).then(() => {
      router.replace("/upgrade");
    });
  }, [initialOrderId, initialPlanId, isPro, router, verifyCashfreeOrder]);

  async function handleCheckout(plan: SubscriptionPlanConfig) {
    setError(null);
    setSuccessNotice(null);
    setLoadingPlan(plan.id);

    try {
      if (!window.Cashfree) {
        setError(
          "Cashfree Checkout script is still loading. Please try again in a second."
        );
        setLoadingPlan(null);
        return;
      }

      const orderRes = await fetch("/api/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planId: plan.id,
          amount: plan.amountInr,
          currency: plan.currency,
        }),
      });

      const orderData = (await orderRes.json()) as {
        order_id?: string;
        payment_session_id?: string;
        mode?: CashfreeMode;
        error?: string;
      };

      if (
        !orderRes.ok ||
        !orderData.order_id ||
        !orderData.payment_session_id
      ) {
        setError(orderData.error ?? "Unable to create Cashfree order.");
        setLoadingPlan(null);
        return;
      }

      const cashfree = window.Cashfree({
        mode: orderData.mode ?? cashfreeMode,
      });

      const result = await cashfree.checkout({
        paymentSessionId: orderData.payment_session_id,
        redirectTarget: "_modal",
      });

      if (result?.error) {
        setError(result.error.message || "Cashfree payment was cancelled.");
        setLoadingPlan(null);
        return;
      }

      if (result?.paymentDetails) {
        await verifyCashfreeOrder(orderData.order_id, plan.id);
        return;
      }

      if (!result?.redirect) {
        setError("Checkout closed before payment completion.");
        setLoadingPlan(null);
      }
    } catch {
      setError("Unable to open Cashfree Checkout.");
      setLoadingPlan(null);
    }
  }

  return (
    <div className="space-y-6">
      <Script
        src="https://sdk.cashfree.com/js/v3/cashfree.js"
        strategy="afterInteractive"
      />

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Subscription &amp; Billing
          </h1>
          <p className="text-sm text-muted-foreground">
            Upgrade via Cashfree for up to 10 AI agents and 30 running meetings.
          </p>
        </div>

        <Badge variant={isPro ? "default" : "secondary"} className="w-fit">
          <Crown className="h-3.5 w-3.5 mr-1" />
          {isPro
            ? `Pro (${activatedPro ? "active" : subscription?.status ?? "active"})`
            : `Free Plan (${subscription?.status ?? "inactive"})`}
        </Badge>
      </div>

      {error && (
        <div className="rounded-md bg-destructive/10 border border-destructive/20 p-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {successNotice && (
        <div className="rounded-md bg-emerald-500/10 border border-emerald-500/20 p-3 text-sm text-emerald-700 dark:text-emerald-400">
          {successNotice}
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-2 max-w-4xl">
        {plans.map((plan) => (
          <Card
            key={plan.id}
            className={plan.id === "annual" ? "border-primary shadow-sm" : ""}
          >
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>{plan.name}</CardTitle>
                {plan.id === "annual" && <Badge>Best Value</Badge>}
              </div>
              <CardDescription>{plan.description}</CardDescription>
              <div className="pt-2">
                <span className="text-3xl font-bold">{plan.priceDisplay}</span>
                <span className="text-sm text-muted-foreground ml-1">
                  {plan.intervalLabel}
                </span>
              </div>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2.5 text-sm">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2">
                    <Check className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
            <CardFooter>
              <Button
                className="w-full"
                variant={plan.id === "annual" ? "default" : "outline"}
                disabled={isPro || verifying || loadingPlan !== null}
                onClick={() => handleCheckout(plan)}
              >
                {isPro
                  ? "Current Active Plan"
                  : verifying
                  ? "Verifying Payment..."
                  : loadingPlan === plan.id
                  ? "Opening Checkout..."
                  : `Pay & Upgrade (${plan.priceDisplay})`}
              </Button>
            </CardFooter>
          </Card>
        ))}
      </div>

      {!isPro && (
        <p className="text-xs text-muted-foreground max-w-4xl">
          Cashfree <strong>Sandbox Mode</strong> is active (dummy payments
          only—no real money is charged). For quick testing, choose{" "}
          <strong>UPI</strong> with{" "}
          <code className="px-1 py-0.5 rounded bg-muted">
            testsuccess@gocash
          </code>{" "}
          or use a Cashfree test card with any future expiry (e.g.{" "}
          <code className="px-1 py-0.5 rounded bg-muted">03/2028</code>), CVV{" "}
          <code className="px-1 py-0.5 rounded bg-muted">123</code>, and OTP{" "}
          <code className="px-1 py-0.5 rounded bg-muted">111000</code>.
        </p>
      )}
    </div>
  );
}
