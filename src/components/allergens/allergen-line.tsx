import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { allergenWarnings, allergenWord, type Allergen, type AllergenLabel, type BatchAllergens } from "@/lib/allergens/allergens";
import styles from "./allergens.module.css";

const words = (items: readonly Allergen[]) => items.map((code, index) => <span key={code}>{index > 0 && ", "}<b>{allergenWord(code)}</b></span>);

/** One label's allergens in a sentence, with each allergen in bold as UK packs print them. */
export function AllergenLine({ label }: { label: AllergenLabel }) {
  return <span className={styles.line}>
    {label.contains.length ? <>Contains {words(label.contains)}.</> : "None of the 14 allergens in the ingredients."}
    {label.mayContain.length > 0 && <> May contain {words(label.mayContain)}.</>}
    {label.details && <> Named on the label: {label.details}.</>}
  </span>;
}

/** The warning on food whose allergens aren't confirmed. `href` is only for people who can check them. */
export function AllergenWarning({ allergens, advice, href }: { allergens: BatchAllergens; advice: string; href?: string | null }) {
  if (allergens.status === "CONFIRMED") return null;
  return <div className={styles.warning} data-hold={allergens.status === "ON_HOLD"}><ShieldAlert size={18} aria-hidden="true" /><div>
    <strong>{allergenWarnings[allergens.status]}</strong>
    {allergens.holdReason && <p>{allergens.holdReason}</p>}
    <p>{advice}</p>
    {href && <Link href={href}>Check allergens</Link>}
  </div></div>;
}
