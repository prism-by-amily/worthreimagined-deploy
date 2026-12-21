"use client";

import { useState, type CSSProperties } from "react";
import Link from "next/link";
import { ArrowRight, ChevronRight } from "lucide-react";
import { batches, dayHref, dayTotal, type HorizonDay } from "@/lib/dashboard/horizon";
import styles from "./dashboard.module.css";

// Up to this many batches in a day, each one is drawn as its own light.
const LIGHTS = 12, SMALLEST_SCALE = 6;
const kinds = { use_by: "Use-by", best_before: "Best-before" } as const;
const spoken = (day: HorizonDay) => `${day.label}${day.label.includes(day.weekday) || day.weekday === "Today" ? "" : `, ${day.weekday} ${day.day}`}: ${dayTotal(day) ? [day.useBy && `${day.useBy} use-by`, day.bestBefore && `${day.bestBefore} best-before`].filter(Boolean).join(", ") : "nothing due"}`;

/** Two weeks of dates. Choosing a day shows what is behind its column. */
export function FoodHorizon({ days }: { days: HorizonDay[] }) {
  const [chosen, setChosen] = useState<string | null>(null);
  const first = Math.max(0, days.findIndex((day) => dayTotal(day) > 0)), found = days.findIndex((day) => day.date === chosen);
  const index = found < 0 ? first : found, day = days[index], total = dayTotal(day), more = total - day.items.length;
  const busiest = Math.max(...days.map(dayTotal)), scale = Math.max(busiest, SMALLEST_SCALE);

  return <>
    <fieldset className={styles.chart}>
      <legend className="sr-only">Batches reaching their date each day. Choose a day to see them.</legend>
      <div className={styles.days} style={{ "--scale": scale } as CSSProperties}>
        {days.map((item, position) => <label key={item.date} className={styles.day} style={{ "--i": position } as CSSProperties}>
          <input type="radio" name="horizon-day" value={item.date} checked={position === index} onChange={() => setChosen(item.date)} aria-label={spoken(item)} />
          <span className={styles.column} aria-hidden="true">
            {dayTotal(item) > 0 && <b>{dayTotal(item)}</b>}
            {busiest <= LIGHTS
              ? Array.from({ length: dayTotal(item) }, (_, light) => <i key={light} data-kind={light < item.bestBefore ? "best_before" : "use_by"} />)
              : ([["best_before", item.bestBefore], ["use_by", item.useBy]] as const).map(([kind, count]) => count > 0 && <i key={kind} data-kind={kind} data-bar="" style={{ "--count": count } as CSSProperties} />)}
          </span>
          <span className={styles.when} aria-hidden="true"><span>{item.weekday}</span><strong>{item.day}</strong></span>
        </label>)}
      </div>
      <div className={styles.legend}>
        {Object.entries(kinds).map(([kind, label]) => <span key={kind}><i data-kind={kind} aria-hidden="true" />{label}</span>)}
        {busiest <= LIGHTS && <span>One light is one batch</span>}
      </div>
    </fieldset>
    <div className={styles.readout}>
      <h3>{day.label}</h3>
      <p>{total ? `${batches(total)} ${total === 1 ? "reaches its" : "reach their"} date` : "Nothing reaches its date"}</p>
      {total > 0 && <>
        <ul>{day.items.map((item) => <li key={item.code}><Link href={`/expiry-management?q=${encodeURIComponent(item.code)}`}>
          <i data-kind={item.kind} aria-hidden="true" /><span><strong>{item.name}</strong><small>{item.opened ? "Use by, once opened" : kinds[item.kind]}</small></span><ChevronRight size={15} aria-hidden="true" />
        </Link></li>)}</ul>
        <Link className={styles.more} href={dayHref(index)}>{more > 0 ? `${more} more in Expiry Management` : "Open Expiry Management"}<ArrowRight size={15} aria-hidden="true" /></Link>
      </>}
    </div>
  </>;
}
