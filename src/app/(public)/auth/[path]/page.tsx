import { Brand } from "@/components/brand";
import { notFound } from "next/navigation";
import { AuthForm, type AuthMode } from "@/components/auth-form";

const titles: Record<AuthMode, string> = {
  "sign-in": "Sign in",
  "sign-up": "Create account",
  "forgot-password": "Reset password",
  "reset-password": "New password",
};

export default async function AuthPage({ params }: { params: Promise<{ path: string }> }) {
  const { path } = await params;
  if (!Object.hasOwn(titles, path)) notFound();
  const mode = path as AuthMode;
  return (
    <>
      <header className="minimal-page-nav">
        <Brand />
      </header>
      <main id="main" className="minimal-auth-main">
        <section className={`minimal-auth-panel${mode === "sign-in" || mode === "sign-up" ? " auth-card" : ""}`} aria-labelledby="auth-title">
          <h1 id="auth-title">{titles[mode]}</h1>
          <AuthForm key={mode} mode={mode} />
        </section>
      </main>
    </>
  );
}
