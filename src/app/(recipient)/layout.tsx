import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Brand } from "@/components/brand";
import { SignOut } from "@/components/dashboard-controls";
import { OffersShellSkeleton } from "@/components/skeleton/pages";
import { accountState } from "@/lib/accounts/profile";
import styles from "@/components/offers/offers.module.css";

// Individuals and charities only see offers: no stock, dashboards or restaurant data.
async function RecipientShell({ children }: { children: ReactNode }) {
  await connection();
  const { user, profile, home } = await accountState();
  if (!user || profile?.kind !== "RECIPIENT") redirect(home);
  const who = profile.recipientType === "CHARITY" ? profile.charityName : user.name || user.email;
  return <div className={styles.shell}>
    <header className={styles.header}>
      <Brand withIcon />
      <div className={styles.account}><span><strong>{who}</strong><small>{profile.recipientType === "CHARITY" ? "Charity account" : "Individual account"}</small></span><SignOut className={styles.signOut} /></div>
    </header>
    <main id="main" className={styles.main}>{children}</main>
  </div>;
}

export default function RecipientLayout({ children }: { children: ReactNode }) {
  return <Suspense fallback={<OffersShellSkeleton />}><RecipientShell>{children}</RecipientShell></Suspense>;
}
