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

export interface PasswordRuleCheck {
  id: string;
  label: string;
  met: boolean;
}

/**
 * Validates strong password rules for new account sign-ups only.
 * Existing accounts signing in are never checked against these rules.
 */
export function checkSignupPasswordStrength(password: string): {
  valid: boolean;
  error: string | null;
  rules: PasswordRuleCheck[];
} {
  const rules: PasswordRuleCheck[] = [
    {
      id: "length",
      label: "At least 8 characters",
      met: password.length >= 8,
    },
    {
      id: "lowercase",
      label: "One lowercase letter (a-z)",
      met: /[a-z]/.test(password),
    },
    {
      id: "uppercase",
      label: "One uppercase letter (A-Z)",
      met: /[A-Z]/.test(password),
    },
    {
      id: "number",
      label: "One number (0-9)",
      met: /[0-9]/.test(password),
    },
    {
      id: "special",
      label: "One special character (!@#$%^&*)",
      met: /[^A-Za-z0-9]/.test(password),
    },
  ];

  const valid = rules.every((rule) => rule.met);
  const error = valid
    ? null
    : "Password must be at least 8 characters and include an uppercase letter, a lowercase letter, a number, and a special character.";

  return { valid, error, rules };
}
