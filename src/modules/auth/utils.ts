import type { User } from "@supabase/supabase-js";

/**
 * Ensures redirect targets stay within the application and cannot be abused
 * for open-redirect attacks (e.g., `//evil.com` or `https://evil.com`).
 */
export function sanitizeNextPath(next?: string | null): string {
  if (!next) return "/";
  const trimmed = next.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return "/";
  }
  return trimmed;
}

/**
 * Extracts normalized profile fields from a Supabase Auth user, supporting
 * Email, Google, and GitHub OAuth metadata formats.
 */
export function getProfileFieldsFromUser(user: User, fallbackName?: string) {
  const meta = user.user_metadata ?? {};
  const fullName =
    (typeof meta.full_name === "string" && meta.full_name.trim()) ||
    (typeof meta.name === "string" && meta.name.trim()) ||
    (typeof meta.user_name === "string" && meta.user_name.trim()) ||
    (typeof meta.preferred_username === "string" && meta.preferred_username.trim()) ||
    (fallbackName && fallbackName.trim()) ||
    user.email?.split("@")[0] ||
    "User";

  const avatarUrl =
    (typeof meta.avatar_url === "string" && meta.avatar_url) ||
    (typeof meta.picture === "string" && meta.picture) ||
    null;

  return {
    id: user.id,
    email: user.email ?? null,
    full_name: fullName,
    avatar_url: avatarUrl,
  };
}
