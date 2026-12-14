"use server";

import { cache } from "react";
import { createClient } from "@/utils/supabase/server";
import { getCachedUser } from "@/lib/request-cache";
import type { Subscription } from "@/types/database";

export const getUserSubscription = cache(
  async function getUserSubscription(): Promise<Subscription | null> {
    const user = await getCachedUser();
    if (!user) return null;

    const supabase = await createClient();
    const { data } = await supabase
      .from("subscriptions")
      .select("*")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    return (data as Subscription | null) ?? null;
  }
);
