import { useId } from "react";
import { busyLevels, type BusyLevel } from "@/lib/stock/surplus-list";
import { busyText } from "./surplus-text";
import styles from "./surplus.module.css";

/** There is no "quieter" choice: it would offer more food than the past supports. */
export function BusyControl({ level, onLevel }: { level: BusyLevel; onLevel: (level: BusyLevel) => void }) {
  const name = useId();
  return <fieldset className={styles.busy}>
    <legend>How busy will you be?</legend>
    <div>{busyLevels.map((_, index) => { const value = index as BusyLevel; return <label key={value}><input type="radio" name={name} checked={level === value} onChange={() => onLevel(value)} /><span>{busyText(value)}</span></label>; })}</div>
  </fieldset>;
}
