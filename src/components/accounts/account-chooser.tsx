import Link from "next/link";
import { ArrowUpRight, HandHeart, Store } from "lucide-react";
import type { AccountChoice } from "@/lib/accounts/input";

export const choiceCopy: Record<AccountChoice, { title: string; detail: string }> = {
  organisation: { title: "Restaurant or food business", detail: "Track stock and expiry dates, and offer surplus food." },
  recipient: { title: "Individual or charity", detail: "Find surplus food from local restaurants and collect it." },
};

/** The first step of sign-up and of finishing set-up: two plain choices. */
export function AccountChooser({ hrefFor }: { hrefFor: (choice: AccountChoice) => string }) {
  return <ul className="account-choices" role="list">
    {(["organisation", "recipient"] as const).map((choice) => {
      const Icon = choice === "organisation" ? Store : HandHeart;
      return <li key={choice}><Link href={hrefFor(choice)} className="account-choice">
        <Icon size={22} strokeWidth={1.6} aria-hidden="true" />
        <span><strong>{choiceCopy[choice].title}</strong><small>{choiceCopy[choice].detail}</small></span>
        <ArrowUpRight size={18} aria-hidden="true" />
      </Link></li>;
    })}
  </ul>;
}

/** Sign-in's two options. The saved account type still decides where you land. */
export function AccountTabs({ current, hrefFor }: { current: AccountChoice; hrefFor: (choice: AccountChoice) => string }) {
  return <nav className="account-tabs" aria-label="Account type">
    {(["organisation", "recipient"] as const).map((choice) => (
      <Link key={choice} href={hrefFor(choice)} aria-current={choice === current ? "page" : undefined} replace scroll={false}>
        {choice === "organisation" ? "Organisations" : "Individuals & charities"}
      </Link>
    ))}
  </nav>;
}
