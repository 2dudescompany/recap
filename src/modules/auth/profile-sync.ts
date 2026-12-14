import type { SupabaseClient, User } from "@supabase/supabase-js";
import { getProfileFieldsFromUser } from "@/modules/auth/utils";

/**
 * Syncs `public.profiles` on login/signup without overwriting an existing
 * custom `avatar_url` (or an explicitly removed null `avatar_url`).
 */
export async function syncProfileOnAuth(
  supabase: SupabaseClient,
  user: User,
  fallbackName?: string
) {
  const fields = getProfileFieldsFromUser(user, fallbackName);

  const { data: existing } = await supabase
    .from("profiles")
    .select("id, full_name, avatar_url")
    .eq("id", user.id)
    .maybeSingle();

  if (!existing) {
    return supabase.from("profiles").insert(fields);
  }

  const updates: {
    email: string | null;
    full_name?: string;
  } = {
    email: fields.email,
  };

  if (!existing.full_name && fields.full_name) {
    updates.full_name = fields.full_name;
  }

  return supabase.from("profiles").update(updates).eq("id", user.id);
}
