"use client";

import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { InventoryRequestError, inventoryRequest, messageFor } from "@/components/inventory/client-api";
import panels from "@/components/allergens/allergens.module.css";
import type { SupplierDraft } from "@/lib/inventory/types";
import { supplierPageHref, type SupplierContact } from "@/lib/suppliers/suppliers";
import styles from "./suppliers.module.css";

export type SaveRequest = { path: string; method: "POST" | "PATCH"; body: Record<string, unknown> };
type Question = { message: string; id: string; name: string; request: SaveRequest };

/** Saves a supplier. When the name reads like one already saved, it asks first and nothing is written. */
export function useSupplierSave(onSaved: (supplier: SupplierContact) => void) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [question, setQuestion] = useState<Question | null>(null);
  const busy = useRef(false);
  async function save(request: SaveRequest) {
    if (busy.current) return;
    busy.current = true; setPending(true); setError(""); setQuestion(null);
    try { onSaved((await inventoryRequest<{ supplier: SupplierContact }>(request.path, { method: request.method, body: JSON.stringify(request.body) })).supplier); }
    catch (cause) {
      if (cause instanceof InventoryRequestError && cause.fields.similarId) setQuestion({ message: cause.message, id: cause.fields.similarId, name: cause.fields.similarName, request });
      else setError(messageFor(cause));
    } finally { busy.current = false; setPending(false); }
  }
  return { pending, error, question, save, reset: () => { setError(""); setQuestion(null); } };
}

/** Inside another form, choosing the supplier that is already saved beats leaving the page to open it. */
export type ExistingSupplier = { has: (id: string) => boolean; use: (id: string) => void };
export function SaveFeedback({ state, confirmLabel, existing }: { state: ReturnType<typeof useSupplierSave>; confirmLabel: string; existing?: ExistingSupplier }) {
  const { question, error, pending, save } = state;
  return <div role="alert">
    {error && <p className={panels.error}>{error}</p>}
    {question && <div className={styles.notice}><p>{question.message}</p><div className={styles.buttons}>
      {existing?.has(question.id) ? <button type="button" className={styles.textButton} disabled={pending} onClick={() => existing.use(question.id)}>Use {question.name}</button>
        : !existing && <a className={styles.textButton} href={supplierPageHref(question.id)}>Open {question.name}</a>}
      <button type="button" className={styles.textButton} disabled={pending} onClick={() => void save({ ...question.request, body: { ...question.request.body, confirmSimilar: true } })}>{confirmLabel}</button>
    </div></div>}
  </div>;
}

export function SupplierForm({ supplier, name = "", existing, request, submitLabel, confirmLabel, onSaved, onCancel }: {
  supplier?: SupplierContact; name?: string; existing?: ExistingSupplier; request: (draft: SupplierDraft) => SaveRequest; submitLabel: string; confirmLabel: string; onSaved: (supplier: SupplierContact) => void; onCancel: () => void;
}) {
  const [draft, setDraft] = useState<SupplierDraft>({ name: supplier?.name ?? name, accountReference: supplier?.accountReference ?? null, email: supplier?.email ?? null, phone: supplier?.phone ?? null });
  const state = useSupplierSave(onSaved), { pending } = state;
  // An answer about one name must not carry over to another.
  const change = (changes: Partial<SupplierDraft>) => { setDraft({ ...draft, ...changes }); state.reset(); };
  function submit(event: FormEvent) { event.preventDefault(); void state.save(request(draft)); }
  return <form className={styles.form} onSubmit={submit}>
    <label className={panels.field}>Supplier name<input required autoFocus value={draft.name} maxLength={150} disabled={pending} autoComplete="off" onChange={(event) => change({ name: event.target.value })} /></label>
    <label className={panels.field}>Email<input type="email" value={draft.email ?? ""} maxLength={254} disabled={pending} autoComplete="off" onChange={(event) => change({ email: event.target.value || null })} /></label>
    <label className={panels.field}>Phone<input type="tel" value={draft.phone ?? ""} maxLength={40} disabled={pending} autoComplete="off" onChange={(event) => change({ phone: event.target.value || null })} /></label>
    <label className={panels.field}>Your account number with them<input value={draft.accountReference ?? ""} maxLength={100} disabled={pending} autoComplete="off" onChange={(event) => change({ accountReference: event.target.value || null })} /></label>
    <SaveFeedback state={state} confirmLabel={confirmLabel} existing={existing} />
    <div className={panels.actions}><Button type="submit" disabled={pending}>{pending ? "Saving…" : submitLabel}</Button><Button type="button" variant="outline" disabled={pending} onClick={onCancel}>Cancel</Button></div>
  </form>;
}
