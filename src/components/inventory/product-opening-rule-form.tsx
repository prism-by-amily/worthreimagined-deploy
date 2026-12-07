"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { WhiskLoader } from "@/components/whisk-loader";
import { openingDurationLabel } from "@/lib/inventory/opening-rules";
import { parseOpeningRule } from "@/lib/inventory/validation";
import type { OpeningRuleInput } from "@/lib/inventory/types";
import { OpeningRuleFields } from "./opening-rule-fields";
import { validateStockFields } from "./client-validation";
import { inventoryRequest, InventoryRequestError, messageFor } from "./client-api";
import { InventoryError } from "@/lib/inventory/errors";
import styles from "./stock-form.module.css";

type RuleView = { id: string; rule: OpeningRuleInput; verifiedAt: string | null };
export function ProductOpeningRuleForm({ product, canManage }: { product: RuleView; canManage: boolean }) {
  const router = useRouter();
  const errorId = useId();
  const errorRef = useRef<HTMLDivElement>(null);
  const [rule, setRule] = useState(product.rule);
  const [pending, setPending] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [error, setError] = useState("");
  const [messages, setMessages] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !canManage) return;
    setAttempted(true); setError(""); setMessages([]); setSaved(false);
    const invalid = validateStockFields(event.currentTarget, errorId);
    if (invalid.length) {
      setError("Complete the highlighted opening-rule fields."); setMessages(invalid.map((item) => item.message));
      invalid[0].field.focus(); return;
    }
    let input: OpeningRuleInput;
    try { input = parseOpeningRule(rule); }
    catch (cause) { setError(messageFor(cause)); setMessages(cause instanceof InventoryError ? Object.values(cause.fields) : []); requestAnimationFrame(() => errorRef.current?.focus()); return; }
    setPending(true);
    try {
      const result = await inventoryRequest<RuleView>(`/api/products/${product.id}/opening-rule`, { method: "PATCH", body: JSON.stringify(input) });
      setRule(result.rule); setSaved(true); router.refresh();
    } catch (cause) { setError(messageFor(cause)); setMessages(cause instanceof InventoryRequestError ? Object.values(cause.fields) : []); requestAnimationFrame(() => errorRef.current?.focus()); }
    finally { setPending(false); }
  }
  return <form className={`${styles.form} ${styles.ruleEditor}`} noValidate onSubmit={submit} data-validation-attempted={attempted} aria-busy={pending} onChange={(event) => {
    if (attempted) { const form = event.currentTarget; requestAnimationFrame(() => validateStockFields(form, errorId)); }
  }}>
    <OpeningRuleFields value={rule} onChange={(next) => { setRule(next); setSaved(false); setError(""); }} canManage={canManage} disabled={pending || !canManage} />
    {error && <div className={`${styles.error} ${styles.tools}`} id={errorId} role="alert" ref={errorRef} tabIndex={-1}><p>{error}</p>{messages.length > 0 && <ul>{messages.map((message, index) => <li key={index}>{message}</li>)}</ul>}</div>}
    {saved && <div className={`${styles.success} ${styles.tools}`} role="status">Opening rule saved. {rule.openingLifeHours ? `Use within ${openingDurationLabel(rule.openingLifeHours)} after opening.` : "Opening duration remains unknown."}</div>}
    <div className={`${styles.actions} ${styles.tools}`}><Button asChild variant="outline"><Link href="/inventory">Back to inventory</Link></Button>{canManage && <Button type="submit" disabled={pending}>{pending && <WhiskLoader label="Saving opening rule…" />}{pending ? "Saving…" : "Save opening rule"}</Button>}</div>
    {!canManage && <p className={`${styles.hint} ${styles.tools}`}>Only an organisation owner or admin can change this rule.</p>}
  </form>;
}
