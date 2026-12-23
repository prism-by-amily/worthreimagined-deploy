"use client";

import { useCallback, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { inventoryRequest, messageFor } from "@/components/inventory/client-api";
import { allergens, allergenText, needsNaming, sameLabel, type Allergen, type AllergenLabel, type BatchMatch, type ProductAllergens } from "@/lib/allergens/allergens";
import { useStockRefresh } from "@/components/stock/use-stock-refresh";
import { stockDate, stockQuantity } from "@/lib/inventory/listing";
import { AllergenLine } from "./allergen-line";
import styles from "./allergens.module.css";

const blank: AllergenLabel = { contains: [], mayContain: [], details: null };
const inOrder = (codes: Allergen[]) => allergens.map((item) => item.code).filter((code) => codes.includes(code));
type Send = (action: Record<string, unknown>, message: string) => Promise<boolean>;

export function ProductAllergenChecks({ initial }: { initial: ProductAllergens }) {
  const router = useRouter();
  const [product, setProduct] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const request = useRef<{ body: string; key: string } | null>(null);
  const busy = useRef(false);
  // Pick up deliveries and checks made elsewhere. The label form keeps what's typed unless the check itself moved on.
  const [seen, setSeen] = useState(initial);
  if (initial !== seen) { setSeen(initial); setProduct(initial); }
  useStockRefresh(useCallback(() => router.refresh(), [router]));
  const { current, history, timeZone } = product, checked = current?.status === "VERIFIED" ? current : null;
  const day = (value: string) => stockDate(value, timeZone, true);

  const send: Send = async (action, message) => {
    if (busy.current) return false;
    const fields = { expectedLocationId: product.locationId, expectedRevision: product.revision, ...action }, body = JSON.stringify(fields);
    // A retry of the same check reuses its key, so it can't be recorded twice.
    if (request.current?.body !== body) request.current = { body, key: crypto.randomUUID() };
    busy.current = true; setPending(true); setError(""); setSaved("");
    try {
      setProduct(await inventoryRequest<ProductAllergens>(`/api/products/${product.id}/allergens`, { method: "POST", body: JSON.stringify({ ...fields, requestKey: request.current.key }) }));
      setEditing(false); setSaved(message); router.refresh();
      return true;
    } catch (cause) { setError(messageFor(cause)); return false; }
    finally { busy.current = false; setPending(false); }
  };

  return <div className={styles.layout}>
    <div className={styles.main}>
      <div role="status">{saved && <p className={current?.status === "ON_HOLD" ? "sr-only" : styles.saved}>{saved}</p>}</div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {current?.status === "ON_HOLD" && <section className={styles.warning} data-hold="true" aria-label="On hold"><div><strong>On hold since {day(current.recordedAt)}</strong><p>{current.evidence}</p><p>This food can’t be offered, and the kitchen sees a warning, until someone reads the label again below.</p></div></section>}
      {checked && !editing ? <>
        <section className={styles.panel} aria-labelledby="allergens-current">
          <div className={styles.head}><div><h2 id="allergens-current">What the label says</h2><p className={styles.quiet}>Checked {day(checked.recordedAt)}. {checked.evidence}</p></div><Button type="button" variant="outline" onClick={() => { setSaved(""); setError(""); setEditing(true); }}>Check again</Button></div>
          <Pack label={checked.label!} />
        </section>
        <BatchPanel key={product.revision + product.batches.map((batch) => batch.match).join()} product={product} pending={pending} send={send} />
      </> : <LabelForm key={`${product.revision}-${editing}`} product={product} pending={pending} send={send} onCancel={checked ? () => { setError(""); setEditing(false); } : null} />}
    </div>
    <aside className={styles.side}>
      {current?.status !== "ON_HOLD" && <Hold pending={pending} send={send} />}
      <section className={styles.panel} aria-labelledby="allergens-history"><h2 id="allergens-history">Past checks</h2>
        {history.length ? <ol className={styles.history}>{history.map((check) => <li key={check.revision}><small>{day(check.recordedAt)}</small>{check.label ? <AllergenLine label={check.label} /> : <strong>Put on hold</strong>}<small>{check.evidence}</small></li>)}</ol> : <p className={styles.quiet}>Nobody has checked this product yet.</p>}
      </section>
    </aside>
  </div>;
}

function Pack({ label, empty }: { label: AllergenLabel; empty?: string }) {
  return <div className={styles.pack} data-empty={Boolean(empty)}><h3>Allergy advice</h3><p>{empty ?? <AllergenLine label={label} />}</p></div>;
}

function LabelForm({ product, pending, send, onCancel }: { product: ProductAllergens; pending: boolean; send: Send; onCancel: (() => void) | null }) {
  const current = product.current?.status === "VERIFIED" ? product.current : null;
  const [label, setLabel] = useState<AllergenLabel>(current?.label ?? blank);
  const [read, setRead] = useState(false);
  const [evidence, setEvidence] = useState("");
  const [picked, setPicked] = useState<Record<string, BatchMatch["match"]>>({});
  const unchanged = Boolean(current?.label && sameLabel(current.label, label));
  // Once the label differs, the one recorded now becomes an earlier label that older batches may still carry.
  const earlier = [...current && !unchanged ? [{ id: current.id, label: current.label!, recordedAt: current.recordedAt }] : [], ...product.earlier].filter((item) => !sameLabel(item.label, label));
  const match = (id: string) => id in picked ? picked[id] : unchanged ? product.batches.find((batch) => batch.id === id)?.match ?? null : null;
  // Ticks were about the label as it was. Changing it means looking again.
  const change = (next: AllergenLabel) => { setLabel(next); setPicked({}); setRead(false); };
  function toggle(kind: "contains" | "mayContain", code: Allergen) {
    const other = kind === "contains" ? "mayContain" : "contains", on = label[kind].includes(code);
    change({ ...label, [kind]: inOrder(on ? label[kind].filter((item) => item !== code) : [...label[kind], code]), [other]: label[other].filter((item) => item !== code) });
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    void send({ action: "VERIFY", ...label, evidence, wholeLabelRead: read, batches: product.batches.map(({ id }) => ({ id, match: match(id) })) }, "Label check saved.");
  }
  const some = label.contains.length + label.mayContain.length > 0;
  return <form className={styles.main} onSubmit={submit}>
    <section className={styles.panel} aria-labelledby="allergens-label">
      <div><h2 id="allergens-label">What does the label say?</h2><p className={styles.quiet}>Read the pack in front of you, not a website or an old order. Mark every allergen it names.</p></div>
      {product.recorded && <p className={styles.quiet}>Written down when this product was added, never checked: {product.recorded.join(", ")}.</p>}
      <fieldset className={styles.matrix} disabled={pending} aria-label="The 14 allergens">{allergens.map(({ code, name }) => <fieldset key={code} className={styles.allergen}><legend>{name}</legend>
        <label className={styles.toggle}><input type="checkbox" checked={label.contains.includes(code)} onChange={() => toggle("contains", code)} /><span>Contains</span></label>
        <label className={styles.toggle} data-kind="may"><input type="checkbox" checked={label.mayContain.includes(code)} onChange={() => toggle("mayContain", code)} /><span>May contain</span></label>
      </fieldset>)}</fieldset>
      {(needsNaming(label.contains) || label.details) && <label className={styles.field}>Which cereals or nuts does it name?<input value={label.details ?? ""} maxLength={500} required={needsNaming(label.contains)} disabled={pending} placeholder="For example wheat, barley or almonds" onChange={(event) => { setLabel({ ...label, details: event.target.value || null }); setPicked({}); setRead(false); }} /></label>}
      <Pack label={label} empty={some || read ? undefined : "Nothing marked yet."} />
      <label className={styles.confirm}><input type="checkbox" required checked={read} disabled={pending} onChange={(event) => setRead(event.target.checked)} /><span>{some ? "I read the whole label. The allergens I left blank aren’t on it." : "I read the whole label and it names none of the 14 allergens."}</span></label>
      <label className={styles.field}>What did you check?<input value={evidence} minLength={3} maxLength={1000} required disabled={pending} placeholder="For example the pack label, batch L2291" onChange={(event) => setEvidence(event.target.value)} /></label>
    </section>
    <section className={styles.panel} aria-labelledby="allergens-batches">
      <Batches product={product} match={match} earlier={earlier} pending={pending} onPick={(changes) => setPicked((all) => ({ ...all, ...changes }))} />
      <div className={styles.actions}><Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save label check"}</Button>{onCancel && <Button type="button" variant="outline" disabled={pending} onClick={onCancel}>Cancel</Button>}</div>
    </section>
  </form>;
}

function BatchPanel({ product, pending, send }: { product: ProductAllergens; pending: boolean; send: Send }) {
  const [picked, setPicked] = useState<Record<string, BatchMatch["match"]>>({});
  const match = (id: string) => id in picked ? picked[id] : product.batches.find((batch) => batch.id === id)?.match ?? null;
  const changed = product.batches.filter((batch) => match(batch.id) !== batch.match);
  return <form className={styles.panel} aria-labelledby="allergens-batches" onSubmit={(event) => { event.preventDefault(); void send({ action: "BATCHES", batches: changed.map(({ id }) => ({ id, match: match(id) })) }, changed.length === 1 ? "Batch saved." : "Batches saved."); }}>
    <Batches product={product} match={match} earlier={product.earlier} pending={pending} onPick={(changes) => setPicked((all) => ({ ...all, ...changes }))} />
    {changed.length > 0 && <div className={styles.actions}><Button type="submit" disabled={pending}>{pending ? "Saving…" : `Save ${changed.length} ${changed.length === 1 ? "batch" : "batches"}`}</Button><Button type="button" variant="outline" disabled={pending} onClick={() => setPicked({})}>Undo changes</Button></div>}
  </form>;
}

function Batches({ product, match, earlier, pending, onPick }: { product: ProductAllergens; match: (id: string) => BatchMatch["match"]; earlier: ProductAllergens["earlier"]; pending: boolean; onPick: (changes: Record<string, BatchMatch["match"]>) => void }) {
  const { batches, timeZone } = product, open = batches.filter((batch) => match(batch.id) === null);
  return <>
    <div className={styles.head}><div><h2 id="allergens-batches">Which batches have this label?</h2><p className={styles.quiet}>{batches.length ? "Recipes change between deliveries, so look at each batch. Batches you leave out can’t be offered." : `There’s none in stock at ${product.locationName}. You’ll be asked about the label when a delivery arrives.`}</p></div>
      {open.length > 1 && <button type="button" className={styles.link} disabled={pending} onClick={() => onPick(Object.fromEntries(open.map((batch) => [batch.id, "CURRENT"])))}>I read them all and they match</button>}</div>
    {batches.length > 0 && <ul className={styles.batches}>{batches.map((batch) => { const value = match(batch.id), known = value === null || value === "CURRENT" || earlier.some((item) => item.id === value);
      return <li key={batch.id}><div><strong>Batch {batch.label}</strong><small>{stockQuantity(batch.remaining, batch.unit)}, received {stockDate(batch.receivedAt, timeZone, true)}{batch.printedDate && <>, {batch.dateType === "USE_BY" ? "use-by" : "best-before"} {stockDate(batch.printedDate, timeZone)}</>}</small></div>
        {earlier.length ? <select aria-label={`Label on batch ${batch.label}`} value={known ? value ?? "" : ""} disabled={pending} onChange={(event) => onPick({ [batch.id]: event.target.value || null })}>
          <option value="">Not checked yet</option><option value="CURRENT">This label</option>
          {earlier.map((item) => <option key={item.id} value={item.id}>Label checked {stockDate(item.recordedAt, timeZone, true)}: {allergenText(item.label)}</option>)}
        </select> : <label className={styles.same}><input type="checkbox" checked={value === "CURRENT"} disabled={pending} onChange={(event) => onPick({ [batch.id]: event.target.checked ? "CURRENT" : null })} />Same label<span className="sr-only"> on batch {batch.label}</span></label>}
      </li>; })}</ul>}
    {product.moreBatches && <p className={styles.quiet}>Only the newest {batches.length} batches are listed.</p>}
  </>;
}

function Hold({ pending, send }: { pending: boolean; send: Send }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  return <section className={styles.panel} aria-labelledby="allergens-hold"><div><h2 id="allergens-hold">Something changed?</h2><p className={styles.quiet}>Put this product on hold if a supplier reports a change or a label looks different. Offers of it are hidden straight away, at every restaurant.</p></div>
    {open ? <form className={styles.hold} onSubmit={(event) => { event.preventDefault(); void send({ action: "HOLD", evidence: reason }, "On hold. Offers of this food are hidden.").then((done) => { if (done) { setOpen(false); setReason(""); } }); }}>
      <label className={styles.field}>What changed?<textarea rows={3} minLength={3} maxLength={1000} required autoFocus value={reason} disabled={pending} placeholder="For example the supplier says the new recipe has milk" onChange={(event) => setReason(event.target.value)} /></label>
      <div className={styles.actions}><Button type="submit" className={styles.danger} disabled={pending}>{pending ? "Saving…" : "Put on hold"}</Button><Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)}>Cancel</Button></div>
    </form> : <div className={styles.actions}><Button type="button" variant="outline" onClick={() => setOpen(true)}>Put on hold</Button></div>}
  </section>;
}
