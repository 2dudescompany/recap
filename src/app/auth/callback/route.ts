import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/server";
import { syncProfileOnAuth } from "@/modules/auth/profile-sync";
import { sanitizeNextPath } from "@/modules/auth/utils";

function buildRedirectResponse(
  request: Request,
  origin: string,
  targetPath: string
) {
  const forwardedHost = request.headers.get("x-forwarded-host");
  const forwardedProto = request.headers.get("x-forwarded-proto") ?? "https";
  const isLocalEnv = process.env.NODE_ENV === "development";

  if (isLocalEnv || !forwardedHost) {
    return NextResponse.redirect(`${origin}${targetPath}`);
  }

  return NextResponse.redirect(`${forwardedProto}://${forwardedHost}${targetPath}`);
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const oauthError = searchParams.get("error");
  const errorDescription = searchParams.get("error_description");
  const safeNext = sanitizeNextPath(searchParams.get("next"));

  if (oauthError) {
    const message = errorDescription || oauthError;
    const errorUrl = new URL("/login", origin);
    errorUrl.searchParams.set("error", message);
    if (safeNext !== "/") {
      errorUrl.searchParams.set("next", safeNext);
    }
    return NextResponse.redirect(errorUrl);
  }

  const supabase = await createClient();
  let authUser = null;
  let authErrorMessage: string | null = null;

  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      authErrorMessage = error.message;
    } else {
      authUser = data.user;
    }
  } else if (tokenHash && type) {
    const { data, error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type,
    });
    if (error) {
      authErrorMessage = error.message;
    } else {
      authUser = data.user;
    }
  }

  if (authUser) {
    // Sync profile without overwriting custom/removed avatar_url
    const { error: profileError } = await syncProfileOnAuth(supabase, authUser);

    if (profileError) {
      console.error("Failed to sync user profile:", profileError.message);
    }

    return buildRedirectResponse(request, origin, safeNext);
  }

  const loginUrl = new URL("/login", origin);
  loginUrl.searchParams.set(
    "error",
    authErrorMessage ?? "Authentication could not be completed. Please try again."
  );
  if (safeNext !== "/") {
    loginUrl.searchParams.set("next", safeNext);
  }
  return NextResponse.redirect(loginUrl);
}
