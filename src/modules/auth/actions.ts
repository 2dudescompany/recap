"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { syncProfileOnAuth } from "@/modules/auth/profile-sync";
import {
  checkSignupPasswordStrength,
  sanitizeNextPath,
} from "@/modules/auth/utils";

export interface AuthActionResult {
  error?: string;
  url?: string;
  needsEmailConfirmation?: boolean;
  email?: string;
}

async function getRequestOrigin(): Promise<string> {
  const h = await headers();
  const originHeader = h.get("origin");
  if (originHeader) {
    return originHeader;
  }

  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (host) {
    const isLocal =
      host.startsWith("localhost") || host.startsWith("127.0.0.1");
    const proto = h.get("x-forwarded-proto") ?? (isLocal ? "http" : "https");
    return `${proto}://${host}`;
  }

  return process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
}

export async function loginWithEmail(
  formData: FormData
): Promise<AuthActionResult> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const safeNext = sanitizeNextPath(
    formData.get("next") ? String(formData.get("next")) : null
  );

  if (!email || !password) {
    return { error: "Email and password are required." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    return { error: error.message };
  }

  if (data.user) {
    await syncProfileOnAuth(supabase, data.user);
  }

  revalidatePath("/", "layout");
  redirect(safeNext);
}

export async function signupWithEmail(
  formData: FormData
): Promise<AuthActionResult> {
  const fullName = String(formData.get("fullName") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const safeNext = sanitizeNextPath(
    formData.get("next") ? String(formData.get("next")) : null
  );

  if (!email || !password) {
    return { error: "Email and password are required." };
  }

  const passwordCheck = checkSignupPasswordStrength(password);
  if (!passwordCheck.valid) {
    return {
      error:
        passwordCheck.error ??
        "Password does not meet the minimum security requirements.",
    };
  }

  const supabase = await createClient();
  const origin = await getRequestOrigin();
  const derivedName = fullName || email.split("@")[0];

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent(safeNext)}`,
      data: {
        full_name: derivedName,
      },
    },
  });

  if (error) {
    return { error: error.message };
  }

  // Supabase returns an empty identities array when email already exists and confirmation is on
  if (data.user && data.user.identities && data.user.identities.length === 0) {
    return {
      error: "An account with this email already exists. Please sign in instead.",
    };
  }

  // Ensure profile exists immediately when email auto-confirm is enabled
  if (data.user && data.session) {
    await syncProfileOnAuth(supabase, data.user, derivedName);
    revalidatePath("/", "layout");
    redirect(safeNext);
  }

  return {
    needsEmailConfirmation: true,
    email,
  };
}

export async function resendConfirmationEmail(
  email: string,
  nextPath?: string
): Promise<AuthActionResult> {
  const trimmedEmail = email.trim();
  if (!trimmedEmail) {
    return { error: "Email address is required." };
  }

  const supabase = await createClient();
  const origin = await getRequestOrigin();
  const safeNext = sanitizeNextPath(nextPath);

  const { error } = await supabase.auth.resend({
    type: "signup",
    email: trimmedEmail,
    options: {
      emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent(safeNext)}`,
    },
  });

  if (error) {
    return { error: error.message };
  }

  return { email: trimmedEmail };
}

export async function signInWithOAuth(
  provider: "google" | "github",
  nextPath?: string
): Promise<AuthActionResult> {
  const supabase = await createClient();
  const origin = await getRequestOrigin();
  const safeNext = sanitizeNextPath(nextPath);

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: `${origin}/auth/callback?next=${encodeURIComponent(safeNext)}`,
      queryParams:
        provider === "google" ? { prompt: "select_account" } : undefined,
    },
  });

  if (error) {
    return { error: error.message };
  }

  if (data.url) {
    return { url: data.url };
  }

  return { error: "Unable to initiate OAuth sign-in." };
}

export async function logout(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/login");
}
