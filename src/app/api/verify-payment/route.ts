import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { getCashfreeBaseUrl, getCashfreeHeaders } from "@/lib/cashfree";

interface VerifyPaymentBody {
  order_id?: string;
  plan_id?: "monthly" | "annual";
}

interface CashfreeOrderResponse {
  order_id?: string;
  cf_order_id?: string | number;
  order_status?: string;
  order_amount?: number;
  order_currency?: string;
  customer_details?: {
    customer_id?: string;
  };
  order_tags?: {
    user_id?: string;
    plan_id?: string;
  };
  message?: string;
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: VerifyPaymentBody;
  try {
    body = (await request.json()) as VerifyPaymentBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const orderId = body.order_id?.trim();
  if (!orderId) {
    return NextResponse.json(
      { error: "Missing required field: order_id." },
      { status: 400 }
    );
  }

  try {
    const headers = getCashfreeHeaders();
    const res = await fetch(
      `${getCashfreeBaseUrl()}/orders/${encodeURIComponent(orderId)}`,
      {
        method: "GET",
        headers,
        cache: "no-store",
      }
    );

    const orderData = (await res.json()) as CashfreeOrderResponse;

    if (!res.ok) {
      const statusCode = res.status === 401 || res.status === 403 ? 401 : 500;
      return NextResponse.json(
        { error: orderData.message || "Unable to verify Cashfree order." },
        { status: statusCode }
      );
    }

    const sanitizedCustomerId = user.id
      .replace(/[^a-zA-Z0-9_-]/g, "_")
      .slice(0, 45);
    const taggedUserId = orderData.order_tags?.user_id;
    const customerId = orderData.customer_details?.customer_id;

    if (
      (taggedUserId && taggedUserId !== user.id) ||
      (!taggedUserId && customerId && customerId !== sanitizedCustomerId)
    ) {
      return NextResponse.json(
        { error: "Order does not belong to the signed-in user." },
        { status: 403 }
      );
    }

    if (orderData.order_status !== "PAID") {
      return NextResponse.json(
        {
          verified: false,
          order_id: orderId,
          order_status: orderData.order_status ?? "UNKNOWN",
          error: `Payment is not completed yet (status: ${orderData.order_status ?? "UNKNOWN"}).`,
        },
        { status: 400 }
      );
    }

    const resolvedPlanId =
      body.plan_id ??
      (orderData.order_tags?.plan_id === "annual" ? "annual" : "monthly");
    const periodDays = resolvedPlanId === "annual" ? 365 : 30;
    const currentPeriodEnd = new Date(
      Date.now() + periodDays * 24 * 60 * 60 * 1000
    ).toISOString();

    const cfOrderId =
      orderData.cf_order_id !== undefined && orderData.cf_order_id !== null
        ? String(orderData.cf_order_id)
        : null;

    const { error: dbError } = await supabase.from("subscriptions").upsert(
      {
        user_id: user.id,
        cashfree_order_id: orderId,
        cashfree_cf_order_id: cfOrderId,
        plan_id: resolvedPlanId,
        status: "active",
        current_period_end: currentPeriodEnd,
      },
      { onConflict: "cashfree_order_id" }
    );

    if (dbError) {
      return NextResponse.json(
        {
          error: `Payment verified, but failed to activate plan: ${dbError.message}`,
        },
        { status: 500 }
      );
    }

    revalidatePath("/upgrade");
    revalidatePath("/", "layout");

    return NextResponse.json({
      verified: true,
      order_id: orderId,
      order_status: orderData.order_status,
      status: "active",
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to verify Cashfree payment";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
