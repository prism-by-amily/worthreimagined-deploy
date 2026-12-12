import { VerifyEmailForm } from "@/components/verify-email-form";
import { Brand } from "@/components/brand";
import { notFound } from "next/navigation";
import { AuthForm, type AuthMode } from "@/components/auth-form";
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
  return (
    <>
      <header className="minimal-page-nav">
        <Brand />
      </header>
      <main id="main" className="minimal-auth-main">
        <section className={`minimal-auth-panel${mode === "sign-in" || mode === "sign-up" ? " auth-card" : ""}`} aria-labelledby="auth-title">
          <h1 id="auth-title">{titles[mode]}</h1>
          {mode === "verify-email" ? <VerifyEmailForm returnTo={containerReturnTo((await searchParams).next)} /> : <AuthForm key={mode} mode={mode} returnTo={containerReturnTo((await searchParams).next)} />}
        </section>
      </main>
    </>
  );
}
