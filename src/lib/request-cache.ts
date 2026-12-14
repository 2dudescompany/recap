import { cache } from "react";
import { createClient } from "@/utils/supabase/server";

/**
 * Request-scoped deduplication helpers so Layout + Page never call
 * `supabase.auth.getUser()` or `profiles` multiple times on one navigation.
 */
export const getCachedUser = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user ?? null;
});

export const getCachedProfile = cache(async (userId: string) => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("id, full_name, email, avatar_url")
    .eq("id", userId)
    .maybeSingle();
  return data ?? null;
});
