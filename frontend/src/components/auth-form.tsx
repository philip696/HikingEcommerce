"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";

import { AuthError, signIn, signUp } from "@/lib/auth";

type Mode = "sign-in" | "sign-up";

/** Only a path on this site is allowed as the return target. */
function safeNext(value: string | null): string {
  // Backslashes and control or space characters can turn "/x" into "//host" in URL parsing.
  if (!value || !value.startsWith("/") || /[\\\s\u0000-\u001f]/.test(value)) return "/";
  try {
    const url = new URL(value, window.location.origin);
    return url.origin === window.location.origin ? url.pathname + url.search : "/";
  } catch {
    return "/";
  }
}

export function AuthForm({ mode }: { mode: Mode }) {
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const isSignUp = mode === "sign-up";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") || "").trim();
    const email = String(form.get("email") || "").trim();
    const password = String(form.get("password") || "");
    if (isSignUp && !name) return setError("Enter your name.");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return setError("Enter a valid email address.");
    if (!password) return setError("Enter your password.");
    setError("");
    setSaving(true);
    try {
      if (isSignUp) await signUp(name, email, password);
      else await signIn(email, password);
      router.replace(next);
    } catch (err) {
      setError(err instanceof AuthError ? err.message : "Something went wrong. Try again.");
      setSaving(false);
    }
  }

  const other = isSignUp ? "/sign-in" : "/sign-up";
  return (
    <div className="mx-auto flex w-full max-w-sm flex-col gap-6">
      <h1 className="text-3xl">{isSignUp ? "Create an account" : "Sign in"}</h1>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {isSignUp && (
          <label className="flex flex-col gap-1 text-sm text-muted">
            Name
            <input name="name" autoComplete="name" required maxLength={60} className="field text-base" />
          </label>
        )}
        <label className="flex flex-col gap-1 text-sm text-muted">
          Email
          <input
            name="email"
            type="email"
            autoComplete="email"
            required
            aria-describedby={isSignUp ? "receipt-note" : undefined}
            className="field text-base"
          />
          {isSignUp && (
            <span id="receipt-note" className="text-sm">
              Order receipts go to this address. Confirm the email from AWS Notifications to receive them.
            </span>
          )}
        </label>
        <label className="flex flex-col gap-1 text-sm text-muted">
          Password
          <input
            name="password"
            type="password"
            autoComplete={isSignUp ? "new-password" : "current-password"}
            required
            minLength={isSignUp ? 8 : undefined}
            aria-describedby={isSignUp ? "password-rules" : undefined}
            className="field text-base"
          />
          {isSignUp && (
            <span id="password-rules" className="text-sm">
              At least 8 characters, with a lowercase letter and a number.
            </span>
          )}
        </label>
        {error && (
          <p role="alert" className="font-semibold">
            {error}
          </p>
        )}
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? (isSignUp ? "Creating account" : "Signing in") : isSignUp ? "Create account" : "Sign in"}
        </button>
      </form>
      <p className="text-muted">
        {isSignUp ? "Already have an account? " : "New to Rinjani? "}
        <Link href={`${other}${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-semibold text-ink underline">
          {isSignUp ? "Sign in" : "Create an account"}
        </Link>
      </p>
    </div>
  );
}
