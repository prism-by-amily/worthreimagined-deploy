import { VerifyEmailForm } from "@/components/verify-email-form";
import { Brand } from "@/components/brand";
import { notFound } from "next/navigation";
import { AuthForm, type AuthMode } from "@/components/auth-form";
import { AccountChooser, AccountTabs, choiceCopy } from "@/components/accounts/account-chooser";
import { accountChoice, type AccountChoice } from "@/lib/accounts/input";
import { failedProvider, offeredProviders, socialProviders } from "@/lib/auth/social";
import { containerReturnTo } from "@/lib/inventory/container-labels";

const titles: Record<AuthMode | "verify-email", string> = {
  "verify-email": "Verify your email",
  "sign-in": "Sign in",
  "sign-up": "Create account",
  "forgot-password": "Reset password",
  "reset-password": "New password",
};

export default async function AuthPage({ params, searchParams }: { params: Promise<{ path: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { path } = await params;
  if (!Object.hasOwn(titles, path)) notFound();
  const mode = path as AuthMode | "verify-email";
  const query = await searchParams;
  const returnTo = containerReturnTo(query.next);
  const choice = accountChoice(query.as);
  const hrefFor = (next: AccountChoice) => {
    const params = new URLSearchParams({ as: next });
    if (returnTo) params.set("next", returnTo);
    return `/auth/${path}?${params}`;
  };
  // Sign-up starts by choosing the kind of account; sign-in shows both options
  // but the account's saved type, not the tab, decides where it lands.
  const choosing = mode === "sign-up" && !choice;
  const shown = mode === "sign-in" ? choice ?? "organisation" : choice;
  const failed = mode === "sign-in" ? failedProvider(query.error) : null;
  return (
    <>
      <header className="minimal-page-nav">
        <Brand />
      </header>
      <main id="main" className="minimal-auth-main">
        <section className={`minimal-auth-panel${mode === "sign-in" || mode === "sign-up" ? " auth-card" : ""}`} aria-labelledby="auth-title">
          {mode === "sign-in" && <AccountTabs current={shown!} hrefFor={hrefFor} />}
          <h1 id="auth-title">{titles[mode]}</h1>
          {choosing && <p className="auth-lede">Who are you signing up as?</p>}
          {mode === "sign-up" && shown && <p className="auth-lede">{choiceCopy[shown].title}. <a href={`/auth/sign-up${returnTo ? `?next=${encodeURIComponent(returnTo)}` : ""}`}>Change</a></p>}
          {mode === "sign-in" && <p className="auth-lede">{shown === "recipient" ? "See food that local restaurants are offering." : "Manage your restaurant’s stock and surplus."}</p>}
          {failed && <p role="alert" className="auth-feedback auth-error">{socialProviders[failed]} sign-in didn’t finish. Try again or use your email.</p>}
          {choosing
            ? <><AccountChooser hrefFor={hrefFor} /><p className="auth-switch">Already have an account? <a href={`/auth/sign-in${returnTo ? `?next=${encodeURIComponent(returnTo)}` : ""}`}>Sign in</a></p></>
            : mode === "verify-email"
              ? <VerifyEmailForm returnTo={returnTo} choice={choice} />
              : <AuthForm key={`${mode}-${shown}`} mode={mode} returnTo={returnTo} choice={choice} providers={offeredProviders(process.env.WORTH_APPLE_SIGN_IN)} />}
        </section>
      </main>
    </>
  );
}
