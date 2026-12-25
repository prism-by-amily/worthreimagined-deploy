"use client";

import { useState, useSyncExternalStore, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authClient, getFreshSession } from "@/lib/auth/client";
import { isAuthApiError } from "@neon/auth/next";
import { ArrowUpRight, Eye, EyeOff } from "lucide-react";
import { PrismLoader } from "@/components/prism-loader";
import { containerReturnTo } from "@/lib/inventory/container-labels";
import { SocialButtons } from "@/components/accounts/social-buttons";
import type { SocialProvider } from "@/lib/auth/social";
import type { AccountChoice } from "@/lib/accounts/input";

export type AuthMode = "sign-in" | "sign-up" | "forgot-password" | "reset-password";
const subscribeToHydration = () => () => {};
const hydratedSnapshot = () => true;
const serverSnapshot = () => false;
export function AuthForm({ mode, returnTo, choice = null, providers }: { mode: AuthMode; returnTo?: string | null; choice?: AccountChoice | null; providers: SocialProvider[] }) {
  const router = useRouter();
  const destination = containerReturnTo(returnTo);
  // Keep the QR return path and the chosen account type through every auth step.
  const authHref = (path: string) => {
    const params = new URLSearchParams();
    if (destination) params.set("next", destination);
    if (choice) params.set("as", choice);
    return `/auth/${path}${params.size ? `?${params}` : ""}`;
  };
  const [pending, setPending] = useState(false);
  const [navigating, startNavigation] = useTransition();
  const hydrated = useSyncExternalStore(subscribeToHydration, hydratedSnapshot, serverSnapshot);
  const busy = !hydrated || pending || navigating;
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  function openVerification(email: string) {
    try { sessionStorage.setItem("worth_verification_email", email); } catch { /* Email can be entered again. */ }
    startNavigation(() => { router.replace(authHref("verify-email")); router.refresh(); });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    setPending(true); setError(""); setMessage("");
    try {
      const result = mode === "sign-up"
        ? await authClient.signUp.email({ email, password, name: String(form.get("name") ?? "").trim() })
        : mode === "sign-in"
          ? await authClient.signIn.email({ email, password })
          : mode === "forgot-password"
            ? await authClient.emailOtp.sendVerificationOtp({ email, type: "forget-password" })
            : await authClient.emailOtp.resetPassword({ email, password, otp: String(form.get("otp") ?? "").trim() });
      if (result.error) {
        if (mode === "sign-in" && /email.*verif|verif.*email/i.test(result.error.message ?? "")) { openVerification(email); return; }
        setError(result.error.message || "Please try again."); return;
      }
      if (mode === "sign-up") {
        // Required verification deliberately returns no session. Keep the email
        // from this submission, even if the browser has another account signed in.
        // Neon sends the initial code during signup; don't request a second one.
        openVerification(email);
        return;
      }
      if (mode === "forgot-password") {
        setMessage("If this account exists, a reset code is on its way.");
      } else if (mode === "reset-password") {
        setMessage("Password updated. You can now sign in.");
      } else {
        const session = await getFreshSession();
        if (session.error) { setError("Unable to check your session. Please try signing in again."); return; }
        if (session.data?.user && session.data.user.emailVerified !== true) { openVerification(email); return; }
        if (!session.data?.user) { setError("Please sign in to continue."); return; }
        startNavigation(() => {
          // Where a signed-in account belongs is decided on the server by its saved type.
          router.replace(destination ?? "/start");
          router.refresh();
        });
      }
    } catch (cause) {
      // The SDK throws HTTP auth failures from its fetch adapter, including 401s.
      if (mode === "sign-in" && isAuthApiError(cause) && /email.*verif|verif.*email/i.test(cause.message)) { openVerification(email); return; }
      setError(isAuthApiError(cause) ? cause.message : "We couldn’t connect. Check your connection and try again.");
    }
    finally { setPending(false); }
  }

  return (
    <form method="post" onSubmit={submit} className="auth-form" aria-busy={busy}>
      {(mode === "sign-in" || mode === "sign-up") && <><SocialButtons providers={providers} choice={choice} destination={destination} disabled={busy} /><p className="auth-divider"><span>or with email</span></p></>}
      <fieldset disabled={busy} className="auth-fields">
        {mode === "sign-up" && <label className="auth-label">Your name<input className="auth-input" name="name" placeholder="Alex Morgan" autoComplete="name" required minLength={2} maxLength={100} /></label>}
        <label className="auth-label">Email address<input className="auth-input" name="email" type="email" placeholder="you@example.com" autoComplete="email" required maxLength={254} /></label>
        {mode === "reset-password" && <label className="auth-label">Reset code<input className="auth-input" name="otp" placeholder="Enter your code" autoComplete="one-time-code" inputMode="numeric" required /></label>}
        {mode !== "forgot-password" && <div>
          <div className="auth-password-label"><label htmlFor="auth-password" className="auth-label">{mode === "reset-password" ? "New password" : "Password"}</label>{mode === "sign-in" && <Link href={authHref("forgot-password")}>Forgot password?</Link>}</div>
          <div className="auth-password-field"><input id="auth-password" className="auth-input" name="password" type={showPassword ? "text" : "password"} placeholder={mode === "sign-in" ? "Your password" : "At least 8 characters"} autoComplete={mode === "sign-in" ? "current-password" : "new-password"} required minLength={mode === "sign-in" ? 1 : 8} maxLength={128} /><button className="auth-password-toggle" type="button" aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} onClick={() => setShowPassword(!showPassword)}>{showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}</button></div>
        </div>}
      </fieldset>
      {error && <p role="alert" className="auth-feedback auth-error">{error}</p>}
      {message && <p role="status" className="auth-feedback">{message}</p>}
      <button className="auth-submit" disabled={busy} type="submit">{busy ? "Please wait…" : mode === "sign-in" ? "Sign in" : mode === "sign-up" ? "Create account" : mode === "forgot-password" ? "Send reset code" : "Update password"}{busy ? <PrismLoader /> : <ArrowUpRight size={18} aria-hidden="true" />}</button>
      <p className="auth-switch">
        {mode === "sign-in" ? <>New here? <Link href={authHref("sign-up")}>Create an account</Link></> : mode === "sign-up" ? <>Already have an account? <Link href={authHref("sign-in")}>Sign in</Link></> : <Link href={authHref("sign-in")}>Back to sign in</Link>}
      </p>
      {mode === "sign-in" && <p className="auth-switch"><Link href={authHref("verify-email")}>Verify your email</Link></p>}
      {mode === "forgot-password" && <p className="auth-switch"><Link href={authHref("reset-password")}>I have a reset code</Link></p>}
    </form>
  );
}
