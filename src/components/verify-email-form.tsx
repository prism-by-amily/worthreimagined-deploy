"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { isAuthApiError } from "@neon/auth/next";
import { verificationContext } from "@/lib/auth/verification-context";
import { authClient, getFreshSession } from "@/lib/auth/client";
import { containerReturnTo } from "@/lib/inventory/container-labels";
import { PrismLoader } from "@/components/prism-loader";
import type { AccountChoice } from "@/lib/accounts/input";

export function VerifyEmailForm({ returnTo, choice = null }: { returnTo?: string | null; choice?: AccountChoice | null }) {
  const router = useRouter();
  // A QR return path wins; otherwise new accounts carry on to finish set-up as the type they chose.
  const returnPath = containerReturnTo(returnTo);
  const destination = returnPath ?? (choice ? `/welcome?as=${choice}` : null);
  const signInParams = new URLSearchParams([...(returnPath ? [["next", returnPath]] : []), ...(choice ? [["as", choice]] : [])]);
  const signIn = `/auth/sign-in${signInParams.size ? `?${signInParams}` : ""}`;
  const [email, setEmail] = useState("");
  const [emailLocked, setEmailLocked] = useState(false);
  const [otp, setOtp] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    let savedEmail = "";
    try { savedEmail = sessionStorage.getItem("worth_verification_email") ?? ""; } catch { /* Storage is optional. */ }
    getFreshSession().then(({ data }) => {
      if (!active) return;
      const target = verificationContext(savedEmail, data?.user);
      if (target.verified) {
        try { sessionStorage.removeItem("worth_verification_email"); } catch { /* Storage is optional. */ }
        router.replace(destination ?? "/start"); router.refresh();
      } else {
        setEmail(target.email); setEmailLocked(target.readOnly);
      }
    }).catch(() => { if (active) { setEmail(savedEmail); setEmailLocked(Boolean(savedEmail)); } }).finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, [router, destination]);

  useEffect(() => {
    if (!cooldown) return;
    const timer = setTimeout(() => setCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(""); setMessage("");
    const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
    try {
      if (action === "resend") {
        if (cooldown) return;
        // UI cooldown complements the provider's server-side attempt limits.
        setCooldown(60);
        const result = await authClient.emailOtp.sendVerificationOtp({ email: email.trim(), type: "email-verification" });
        if (result.error) throw new Error("Unable to send a code. Please wait and try again.");
        setMessage("If this address needs verification, a code is on its way. Check your inbox and spam folder.");
      } else {
        const result = await authClient.emailOtp.verifyEmail({ email: email.trim(), otp: otp.trim() });
        if (result.error) { setError("That code is invalid or expired. Try again or request a new code."); return; }
        try { sessionStorage.removeItem("worth_verification_email"); } catch { /* Storage is optional. */ }
        // Ask Neon for fresh state; don't trust the previously cached user flag.
        const session = await getFreshSession();
        if (session.error) { setMessage("Email verified. Sign in to continue."); return; }
        if (verificationContext(email, session.data?.user).verified) {
          router.replace(destination ?? "/start"); router.refresh();
        } else {
          router.replace(signIn); router.refresh();
        }
      }
    } catch (cause) {
      setError(action === "resend" ? "Unable to send a code. Please wait and try again." : isAuthApiError(cause) ? "That code is invalid or expired. Try again or request a new code." : "Unable to verify right now. Please try again.");
    } finally { setBusy(false); }
  }

  async function signOut() {
    setBusy(true); setError("");
    try {
      const result = await authClient.signOut();
      if (result.error) throw new Error("Sign out failed");
      try { sessionStorage.removeItem("worth_verification_email"); } catch { /* Storage is optional. */ }
      router.replace(signIn); router.refresh();
    } catch { setError("Unable to sign out. Please try again."); }
    finally { setBusy(false); }
  }

  return <form className="auth-form" method="post" onSubmit={submit} aria-busy={!ready || busy}>
    <p>{emailLocked ? <>Check <strong>{email}</strong> for your verification code.</> : "Enter the email address you registered with and its verification code."} Verify your email before opening your restaurant workspace.</p>
    <fieldset className="auth-fields" disabled={!ready || busy}>
      <label className="auth-label">Email address<input className="auth-input" name="email" type="email" autoComplete="email" maxLength={254} required readOnly={emailLocked} value={email} onChange={(event) => { setEmail(event.target.value); setOtp(""); }} /></label>
      <label className="auth-label">Verification code<input className="auth-input" name="otp" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]+" maxLength={12} required value={otp} onChange={(event) => setOtp(event.target.value)} /></label>
    </fieldset>
    {error && <p role="alert" className="auth-feedback auth-error">{error}</p>}
    {message && <p role="status" className="auth-feedback">{message}</p>}
    <button className="auth-submit" type="submit" value="verify" disabled={!ready || busy}>{busy ? <><PrismLoader /> Please wait…</> : "Verify email"}</button>
    <button className="auth-submit" type="submit" value="resend" formNoValidate disabled={!ready || busy || cooldown > 0 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())}>{cooldown > 0 ? `Resend in ${cooldown}s` : "Send a new code"}</button>
    <p className="auth-switch"><Link href={signIn}>Back to sign in</Link></p>
    <p className="auth-switch"><button className="auth-text-button" type="button" disabled={!ready || busy} onClick={signOut}>Sign out / use another account</button></p>
  </form>;
}
