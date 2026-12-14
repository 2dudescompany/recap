import { createServerClient, type SetAllCookies } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { sanitizeNextPath } from "@/modules/auth/utils";

const AUTH_ROUTES = ["/login", "/signup"];
const PUBLIC_PREFIXES = ["/api/webhooks", "/api/inngest", "/auth"];

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const pathname = request.nextUrl.pathname;

  // Skip session enforcement for external webhooks, Inngest, & auth callback routes
  if (PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    return supabaseResponse;
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: Parameters<SetAllCookies>[0]) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // Fast path: inspect local session cookie first; only hit Supabase Auth
  // over HTTP in middleware when missing or near token expiry (< 120s).
  // Server Components & API routes still call `supabase.auth.getUser()`.
  const {
    data: { session },
  } = await supabase.auth.getSession();

  let user = session?.user ?? null;
  const nowSec = Math.floor(Date.now() / 1000);
  const expiresSoon =
    !session?.expires_at || session.expires_at - nowSec < 120;

  if (!user || expiresSoon) {
    const { data } = await supabase.auth.getUser();
    user = data.user;
  }

  const isAuthRoute = AUTH_ROUTES.some((route) => pathname.startsWith(route));

  if (!user && !isAuthRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    if (pathname !== "/") {
      url.searchParams.set("next", `${pathname}${request.nextUrl.search}`);
    }
    return NextResponse.redirect(url);
  }

  if (user && isAuthRoute) {
    const safeNext = sanitizeNextPath(request.nextUrl.searchParams.get("next"));
    return NextResponse.redirect(new URL(safeNext, request.url));
  }

  return supabaseResponse;
}
