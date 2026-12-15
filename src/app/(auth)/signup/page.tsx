"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Check, Circle, Eye, EyeOff, Loader2, MailCheck } from "lucide-react";
import {
  resendConfirmationEmail,
  signupWithEmail,
} from "@/modules/auth/actions";
import { checkSignupPasswordStrength } from "@/modules/auth/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function SignupContent() {
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") ?? undefined;
  const initialError = searchParams.get("error");

  const [error, setError] = useState<string | null>(initialError);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [pending, setPending] = useState(false);

  const passwordStrength = checkSignupPasswordStrength(password);

  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(
    null
  );
  const [resendStatus, setResendStatus] = useState<string | null>(null);
  const [resending, setResending] = useState(false);

  async function handleSubmit(formData: FormData) {
    setError(null);
    const submittedPassword = String(formData.get("password") ?? "");
    const strengthCheck = checkSignupPasswordStrength(submittedPassword);
    if (!strengthCheck.valid) {
      setError(
        strengthCheck.error ??
          "Password does not meet the minimum security requirements."
      );
      return;
    }
    setPending(true);
    try {
      const result = await signupWithEmail(formData);
      if (result?.error) {
        setError(result.error);
        setPending(false);
      } else if (result?.needsEmailConfirmation) {
        setConfirmationEmail(
          result.email ?? String(formData.get("email") ?? "")
        );
        setPending(false);
      }
    } catch (err) {
      if (
        typeof err === "object" &&
        err !== null &&
        "digest" in err &&
        String((err as { digest?: unknown }).digest).startsWith("NEXT_REDIRECT")
      ) {
        throw err;
      }
      setError("Something went wrong while creating your account.");
      setPending(false);
    }
  }

  async function handleResend() {
    if (!confirmationEmail) return;
    setError(null);
    setResendStatus(null);
    setResending(true);

    const result = await resendConfirmationEmail(confirmationEmail, nextPath);
    if (result?.error) {
      setError(result.error);
    } else {
      setResendStatus("Confirmation email sent! Please check your inbox.");
    }
    setResending(false);
  }

  const loginHref = nextPath
    ? `/login?next=${encodeURIComponent(nextPath)}`
    : "/login";

  if (confirmationEmail) {
    return (
      <div className="space-y-6">
        <div className="space-y-2">
          <div className="h-11 w-11 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600">
            <MailCheck className="h-5 w-5" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">
            Check your email
          </h1>
          <p className="text-sm text-muted-foreground leading-relaxed">
            We sent a verification link to{" "}
            <span className="font-medium text-foreground">
              {confirmationEmail}
            </span>
            . Click the link in your email to finish creating your account.
          </p>
        </div>

        {error && (
          <div className="rounded-md bg-destructive/10 border border-destructive/20 px-3 py-2 text-sm text-destructive">
            {error}
          </div>
        )}

        {resendStatus && (
          <div className="rounded-md bg-emerald-500/10 border border-emerald-500/20 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-400">
            {resendStatus}
          </div>
        )}

        <div className="space-y-2.5">
          <Button
            type="button"
            variant="outline"
            className="w-full"
            disabled={resending}
            onClick={handleResend}
          >
            {resending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Resending link...</span>
              </>
            ) : (
              "Resend confirmation email"
            )}
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="w-full"
            onClick={() => {
              setConfirmationEmail(null);
              setResendStatus(null);
              setError(null);
            }}
          >
            Use a different email
          </Button>
        </div>

        <p className="text-center text-sm text-muted-foreground">
          Already verified?{" "}
          <Link
            href={loginHref}
            className="font-medium text-primary hover:underline"
          >
            Sign in
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">Create an account</h1>
        <p className="text-sm text-muted-foreground">
          Enter your email to get started with Recap AI
        </p>
      </div>

      {error && (
        <div className="rounded-md bg-destructive/10 border border-destructive/20 px-3 py-2 text-sm text-destructive">
          {error}
        </div>
      )}

      <form action={handleSubmit} className="space-y-4">
        {nextPath && <input type="hidden" name="next" value={nextPath} />}
        <div className="space-y-2">
          <Label htmlFor="fullName">
            Full name{" "}
            <span className="text-xs font-normal text-muted-foreground">
              (optional)
            </span>
          </Label>
          <Input
            id="fullName"
            name="fullName"
            type="text"
            placeholder="Aarav Sharma"
            autoComplete="name"
            disabled={pending}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            name="email"
            type="email"
            placeholder="aarav.sharma@example.in"
            autoComplete="email"
            required
            disabled={pending}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">Password</Label>
          <div className="relative">
            <Input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min. 8 chars (A-Z, a-z, 0-9, symbol)"
              autoComplete="new-password"
              minLength={8}
              required
              disabled={pending}
              className="pr-10"
            />
            <button
              type="button"
              aria-label={showPassword ? "Hide password" : "Show password"}
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1 pt-1 text-[11px]">
            {passwordStrength.rules.map((rule) => (
              <li
                key={rule.id}
                className={`flex items-center gap-1.5 transition-colors ${
                  rule.met
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-muted-foreground"
                }`}
              >
                {rule.met ? (
                  <Check className="h-3 w-3 shrink-0" />
                ) : (
                  <Circle className="h-3 w-3 shrink-0 opacity-60" />
                )}
                <span>{rule.label}</span>
              </li>
            ))}
          </ul>
        </div>
        <Button type="submit" size="lg" className="w-full" disabled={pending}>
          {pending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Creating account...</span>
            </>
          ) : (
            "Create account with email"
          )}
        </Button>
      </form>

      <p className="text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link
          href={loginHref}
          className="font-medium text-primary hover:underline"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}

export default function SignupPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-8 w-48 rounded bg-muted animate-pulse" />
          <div className="h-10 w-full rounded bg-muted animate-pulse" />
          <div className="h-10 w-full rounded bg-muted animate-pulse" />
        </div>
      }
    >
      <SignupContent />
    </Suspense>
  );
}
