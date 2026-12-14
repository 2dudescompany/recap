export type CashfreeMode = "sandbox" | "production";

export const CASHFREE_API_VERSION = "2025-01-01";

export function getCashfreeMode(): CashfreeMode {
  const raw = (
    process.env.CASHFREE_ENV ||
    process.env.NEXT_PUBLIC_CASHFREE_ENV ||
    "sandbox"
  )
    .trim()
    .toLowerCase();

  return raw === "production" || raw === "prod" ? "production" : "sandbox";
}

export function getCashfreeBaseUrl(): string {
  return getCashfreeMode() === "production"
    ? "https://api.cashfree.com/pg"
    : "https://sandbox.cashfree.com/pg";
}

export function getCashfreeHeaders(): Record<string, string> {
  const appId = (
    process.env.CASHFREE_APP_ID ||
    process.env.CASHFREE_CLIENT_ID ||
    ""
  ).trim();
  const secretKey = (
    process.env.CASHFREE_SECRET_KEY ||
    process.env.CASHFREE_CLIENT_SECRET ||
    ""
  ).trim();

  if (!appId || !secretKey) {
    throw new Error(
      "Missing CASHFREE_APP_ID or CASHFREE_SECRET_KEY in .env.local. Get them from Cashfree Dashboard (Test Environment) → Developers → API Keys."
    );
  }

  return {
    "Content-Type": "application/json",
    "x-api-version": CASHFREE_API_VERSION,
    "x-client-id": appId,
    "x-client-secret": secretKey,
  };
}

export interface SubscriptionPlanConfig {
  id: "monthly" | "annual";
  name: string;
  priceDisplay: string;
  amountInr: number;
  amountPaise: number;
  currency: string;
  intervalLabel: string;
  description: string;
  features: string[];
}

export function getSubscriptionPlans(): SubscriptionPlanConfig[] {
  return [
    {
      id: "monthly",
      name: "Pro Monthly",
      priceDisplay:
        process.env.NEXT_PUBLIC_PRO_MONTHLY_PRICE?.trim() || "₹999",
      amountInr: 999,
      amountPaise: 99900,
      currency: "INR",
      intervalLabel: "/ month",
      description:
        "More agents and concurrent meetings for regular study and coaching sessions.",
      features: [
        "Up to 10 custom AI Agents",
        "Up to 30 running meetings",
        "AI meeting summaries & transcripts",
        "Interactive review questionnaires",
        "Post-meeting Ask AI Q&A",
      ],
    },
    {
      id: "annual",
      name: "Pro Annual",
      priceDisplay:
        process.env.NEXT_PUBLIC_PRO_ANNUAL_PRICE?.trim() || "₹9,990",
      amountInr: 9990,
      amountPaise: 999000,
      currency: "INR",
      intervalLabel: "/ year",
      description: "Two months free with annual billing.",
      features: [
        "Up to 10 custom AI Agents",
        "Up to 30 running meetings",
        "AI meeting summaries, transcripts & Q&A",
        "Interactive review questionnaires",
        "2 months free compared to monthly",
      ],
    },
  ];
}
