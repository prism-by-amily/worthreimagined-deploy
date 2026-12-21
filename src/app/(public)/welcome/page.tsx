import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Brand } from "@/components/brand";
import { AccountChooser, choiceCopy } from "@/components/accounts/account-chooser";
import { WelcomeForm } from "@/components/accounts/welcome-form";
import { accountChoice } from "@/lib/accounts/input";
import { accountState } from "@/lib/accounts/profile";

export const metadata: Metadata = { title: "Finish setting up" };

export default async function WelcomePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const { user, profile, home } = await accountState();
  // Only verified accounts without a type finish set-up here.
  if (!user || user.emailVerified !== true || profile) redirect(home);
  const choice = accountChoice((await searchParams).as);
  return <>
    <header className="minimal-page-nav"><Brand /></header>
    <main id="main" className="minimal-auth-main">
      <section className="minimal-auth-panel auth-card welcome-card" aria-labelledby="welcome-title">
        <p className="auth-step">{choice ? "Last step" : "Almost there"}</p>
        <h1 id="welcome-title">{!choice ? "How will you use Worth?" : choice === "organisation" ? "Your restaurant" : "About you"}</h1>
        <p className="auth-lede">{!choice
          ? `Signed in as ${user.email}. Choose the kind of account this is. You can’t change it later.`
          : choice === "organisation"
            ? "We show this address on the food you offer, so people know where to collect it."
            : `${choiceCopy.recipient.detail} Choose whether you’re collecting for yourself or for a charity.`}</p>
        {choice ? <WelcomeForm choice={choice} /> : <AccountChooser hrefFor={(next) => `/welcome?as=${next}`} />}
        {choice && <p className="auth-switch"><a href="/welcome">Choose a different account type</a></p>}
      </section>
    </main>
  </>;
}
