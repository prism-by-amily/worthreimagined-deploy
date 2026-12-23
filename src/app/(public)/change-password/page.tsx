import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Brand } from "@/components/brand";
import { ChangePasswordForm } from "@/components/accounts/change-password-form";
import { accountState } from "@/lib/accounts/profile";

export const metadata: Metadata = { title: "Choose your password" };

// Logins a manager created start with a temporary password, replaced here before anything else.
export default async function ChangePasswordPage() {
  await connection();
  const { user, profile, home } = await accountState();
  if (!user || user.emailVerified !== true || !profile?.passwordChangeRequired) redirect(home);
  return <>
    <header className="minimal-page-nav"><Brand /></header>
    <main id="main" className="minimal-auth-main">
      <section className="minimal-auth-panel auth-card" aria-labelledby="change-password-title">
        <p className="auth-step">One more step</p>
        <h1 id="change-password-title">Choose your own password</h1>
        <p className="auth-lede">Your manager set a temporary password for {user.email}. Replace it so only you can sign in.</p>
        <ChangePasswordForm />
      </section>
    </main>
  </>;
}
