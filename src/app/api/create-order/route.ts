import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import {
  getCashfreeBaseUrl,
  getCashfreeHeaders,
  getCashfreeMode,
  getSubscriptionPlans,
} from "@/lib/cashfree";

interface CreateOrderBody {
  planId?: "monthly" | "annual";
  amount?: number;
  currency?: string;
}

interface CashfreeCreateOrderResponse {
  order_id?: string;
  payment_session_id?: string;
  order_amount?: number;
  order_currency?: string;
  order_status?: string;
  message?: string;
  code?: string;
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: CreateOrderBody = {};
  try {
    body = (await request.json()) as CreateOrderBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const plan = body.planId
    ? getSubscriptionPlans().find((p) => p.id === body.planId)
    : undefined;

  if (body.planId && !plan) {
    return NextResponse.json(
      { error: "Invalid planId selected." },
      { status: 400 }
    );
  }

  const rawAmount = plan ? plan.amountInr : Number(body.amount);
  const orderAmount = Math.round(rawAmount * 100) / 100;
  const orderCurrency = (body.currency || plan?.currency || "INR").toUpperCase();

  if (!Number.isFinite(orderAmount) || orderAmount < 1) {
    return NextResponse.json(
      { error: "Amount must be at least 1 INR." },
      { status: 400 }
    );
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, email")
    .eq("id", user.id)
    .maybeSingle();

  const customerId = user.id.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 45);
  const shortId = user.id.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8) || "user";
  const orderId = `cf_${shortId}_${Date.now()}`;
  const planId = plan?.id ?? "monthly";

  const origin =
    process.env.NEXT_PUBLIC_APP_URL?.trim() || request.nextUrl.origin;

  const customerName =
    profile?.full_name ||
    (user.user_metadata?.full_name as string | undefined) ||
    user.email?.split("@")[0] ||
    "Recap AI User";
  const customerEmail = profile?.email || user.email || "user@example.com";

  try {
    const headers = getCashfreeHeaders();
    const res = await fetch(`${getCashfreeBaseUrl()}/orders`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        order_id: orderId,
        order_amount: orderAmount,
        order_currency: orderCurrency,
        customer_details: {
          customer_id: customerId,
          customer_name: customerName,
          customer_email: customerEmail,
          customer_phone: "9999999999",
        },
        order_meta: {
          return_url: `${origin}/upgrade?order_id={order_id}&plan_id=${planId}`,
        },
        order_tags: {
          user_id: user.id,
          plan_id: planId,
        },
      }),
    });

    const data = (await res.json()) as CashfreeCreateOrderResponse;

    if (!res.ok || !data.payment_session_id || !data.order_id) {
      const statusCode = res.status === 401 || res.status === 403 ? 401 : 500;
      const rawMessage = data.message || "Failed to create Cashfree order";
      const message =
        statusCode === 401
          ? `Cashfree ${rawMessage}: check CASHFREE_APP_ID and CASHFREE_SECRET_KEY in .env.local (Sandbox/Test keys) and restart the dev server.`
          : rawMessage;
      return NextResponse.json({ error: message }, { status: statusCode });
    }

    return NextResponse.json({
      order_id: data.order_id,
      payment_session_id: data.payment_session_id,
      order_amount: data.order_amount ?? orderAmount,
      order_currency: data.order_currency ?? orderCurrency,
      mode: getCashfreeMode(),
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to create Cashfree order";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
