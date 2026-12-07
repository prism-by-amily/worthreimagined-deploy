"use client";

import { useId, useState } from "react";
import { openingDurationLabel, openingDurationUnit, openingDurationValue, openingHours, type OpeningDurationUnit } from "@/lib/inventory/opening-rules";
import type { OpeningRuleInput } from "@/lib/inventory/types";
import styles from "./stock-form.module.css";

type Props = { value: OpeningRuleInput; onChange: (value: OpeningRuleInput) => void; canManage: boolean; disabled?: boolean };

export function OpeningRuleFields({ value, onChange, canManage, disabled = false }: Props) {
  const id = useId();
  const [unit, setUnit] = useState<OpeningDurationUnit>(() => value.openingLifeHours ? openingDurationUnit(value.openingLifeHours) : "DAYS");
  const verified = value.openingRuleVerification === "VERIFIED";
  function change(changes: Partial<OpeningRuleInput>) {
    onChange({ ...value, ...changes, openingRuleVerification: "openingRuleVerification" in changes ? changes.openingRuleVerification! : verified ? "UNVERIFIED" : value.openingRuleVerification });
  }
  const displayValue = openingDurationValue(value.openingLifeHours, unit);
  return <section className={`${styles.openingRule} ${styles.wide}`} aria-labelledby={`${id}-title`}>
    <h4 id={`${id}-title`}>After opening</h4>
    <p className={styles.hint}>Record the manufacturer’s instructions for an opened container. Each day means exactly 24 hours from opening.</p>
    <fieldset className={`${styles.grid} ${styles.fieldset}`} disabled={disabled}>
      <label className={styles.field}>Use within<input name="openingLifeHours" type="number" min="0.001" step="any" required={verified} value={displayValue} onChange={(event) => change({ openingLifeHours: openingHours(event.target.value, unit) })} placeholder="Leave unknown if not stated" /></label>
      <label className={styles.field}><span id={`${id}-unit`}>Duration unit</span><select aria-labelledby={`${id}-unit`} value={unit} onChange={(event) => { const next = event.target.value as OpeningDurationUnit; setUnit(next); change({ openingLifeHours: openingHours(displayValue, next) }); }}><option value="DAYS">Days</option><option value="HOURS">Hours</option></select></label>
      {value.openingLifeHours && <p className={`${styles.hint} ${styles.wide}`}>Use within {openingDurationLabel(value.openingLifeHours)} after opening · {value.openingLifeHours} exact hours.</p>}
      <label className={styles.field}><span id={`${id}-storage`}>Storage after opening</span><select aria-labelledby={`${id}-storage`} name="afterOpeningStorageType" required={verified} value={value.afterOpeningStorageType ?? ""} onChange={(event) => change({ afterOpeningStorageType: event.target.value as OpeningRuleInput["afterOpeningStorageType"] || null })}><option value="">Unknown / not recorded</option><option value="AMBIENT">Ambient</option><option value="CHILLED">Chilled / refrigerated</option><option value="FROZEN">Frozen</option></select></label>
      <label className={`${styles.field} ${styles.wide}`}>Storage instructions after opening<textarea name="afterOpeningStorageInstructions" maxLength={2000} value={value.afterOpeningStorageInstructions ?? ""} placeholder="For example, the label's refrigeration and resealing instructions" onChange={(event) => change({ afterOpeningStorageInstructions: event.target.value || null })} /></label>
      <label className={`${styles.field} ${styles.wide}`}>Manufacturer opening instructions<textarea name="manufacturerOpeningInstructions" maxLength={2000} required={verified} value={value.manufacturerOpeningInstructions ?? ""} placeholder="Record the actual label instructions" onChange={(event) => change({ manufacturerOpeningInstructions: event.target.value || null })} /></label>
      <label className={`${styles.field} ${styles.wide}`}>Opening-rule evidence<textarea name="openingRuleEvidence" maxLength={1000} required={verified} value={value.openingRuleEvidence ?? ""} placeholder="Label or manufacturer specification used to verify this rule" onChange={(event) => change({ openingRuleEvidence: event.target.value || null })} /></label>
      <label className={`${styles.field} ${styles.wide}`}><span id={`${id}-verification`}>Opening-rule verification</span><select aria-labelledby={`${id}-verification`} name="openingRuleVerification" value={value.openingRuleVerification} onChange={(event) => change({ openingRuleVerification: event.target.value as OpeningRuleInput["openingRuleVerification"] })}><option value="UNKNOWN">Unknown</option><option value="UNVERIFIED">Recorded, awaiting verification</option>{(canManage || verified) && <option value="VERIFIED" disabled={!canManage}>Verified against manufacturer information</option>}</select></label>
      <p className={`${styles.hint} ${styles.wide}`}>{canManage ? "Verify only after confirming the duration, storage, instructions and evidence. Changing a verified rule requires verification again." : "An owner or admin must verify these opening instructions."}</p>
    </fieldset>
  </section>;
}
