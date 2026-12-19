"use client";
import { useId, useState, type PointerEvent } from "react";
import { forecastChartPath, forecastChartPoint, forecastRunOut, type ForecastChartInput } from "@/lib/stock/forecast-chart";
import { outlookAmount, shortDate } from "./consumption-format";
import styles from "./stock.module.css";

type Props = ForecastChartInput & { name: string; unit: string; timeZone: string };
export function ForecastChart({ name, unit, timeZone, ...input }: Props) {
  const [position, setPosition] = useState(0);
  const id = useId();
  const point = forecastChartPoint(input, position), runOut = forecastRunOut(input);
  const max = Math.max(Number(input.stock), 1e-6);
  const x = (fraction: number) => 12 + fraction * 276;
  const y = (quantity: number) => 20 + (1 - quantity / max) * 84;
  const zeroX = runOut ? x(runOut.fraction) : 288;
  const path = forecastChartPath(input).map((corner, index) => `${index ? "L" : "M"} ${x(corner.fraction)} ${y(Number(corner.remaining))}`).join(" ");
  const gone = input.runsOutAt !== null && Date.parse(input.runsOutAt) <= Date.parse(input.startAt);
  const drops = input.losses.filter(loss => Date.parse(loss.at) <= Date.parse(input.endAt));
  const left = forecastChartPoint(input, 1);
  const area = `${path} L ${zeroX} 104 L 12 104 Z`;
  const stamp = (value: string) => new Intl.DateTimeFormat("en-GB", { timeZone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
  const shownAt = point.fraction === 1 ? new Date(Date.parse(input.endAt) - 1).toISOString() : point.at;
  const detail = `${stamp(shownAt)}: ${outlookAmount(point.remaining, unit)} left${Number(point.shortage) > 0 ? `; possible shortage ${outlookAmount(point.shortage, unit)}` : ""}`;
  function explore(event: PointerEvent<SVGSVGElement>) {
    if (event.pointerType === "touch" && !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const box = event.currentTarget.getBoundingClientRect();
    // Match the SVG's actual plot bounds; aspect ratio is deliberately stretched.
    setPosition(Math.min(1, Math.max(0, ((event.clientX - box.left) / box.width * 300 - 12) / 276)));
  }
  return <figure className={styles.runwayChart} aria-label={`${name} interactive stock forecast`}>
    <div className={styles.runwayReadout}>
      <div><time dateTime={shownAt}>{point.fraction === 0 ? "Now (estimated)" : stamp(shownAt)}</time><strong>{outlookAmount(point.remaining, unit)} <span>left</span></strong></div>
      {Number(point.shortage) > 0 ? <span className={styles.runwayGap}>{outlookAmount(point.shortage, unit)} short</span> : <span className={styles.runwayHint}>Hover or slide to explore</span>}
    </div>
    <svg viewBox="0 0 300 120" preserveAspectRatio="none" role="img" aria-label={`${name} predicted balance graph`} aria-describedby={`${id}-help`} onPointerMove={explore} onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); explore(event); }} onPointerUp={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }}>
      <title>{`Stock remaining from ${outlookAmount(input.stock, unit)} to ${outlookAmount(left.remaining, unit)}. ${gone ? "Stock may already have run out." : runOut ? `Projected empty ${stamp(runOut.at)}.` : "Stock is projected to last through this period."}${drops.length ? " Drops show stock passing its use-by date." : ""} Hover, tap or use the date slider to explore.`}</title>
      <defs><linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#80ae92" stopOpacity=".34"/><stop offset="100%" stopColor="#80ae92" stopOpacity=".06"/></linearGradient></defs>
      {runOut && <rect x={zeroX} y="20" width={Math.max(0, 288 - zeroX)} height="84" rx="3" className={styles.runwayEmptyArea}/>}
      {[.5, 0].map(level => <line key={level} x1="12" x2="288" y1={y(max * level)} y2={y(max * level)} className={level === 0 ? styles.runwayBaseline : styles.runwayGrid}/>)}
      <text x="12" y="12" className={styles.runwayAxis}>{outlookAmount(String(max), unit)}</text>
      <text x="12" y="117" className={styles.runwayAxis}>0</text>
      <path d={area} fill={`url(#${id}-fill)`}/>
      <path d={path} className={styles.runwayLine}/>
      {runOut && <><line x1={zeroX} x2="288" y1="104" y2="104" className={styles.runwayEmptyLine}/><circle cx={zeroX} cy="104" r="3" className={styles.runwayEmptyDot}/></>}
      <line x1={x(point.fraction)} x2={x(point.fraction)} y1="20" y2="104" className={styles.runwayCursor}/>
      <circle cx={x(point.fraction)} cy={y(Number(point.remaining))} r="4" className={Number(point.shortage) > 0 ? styles.runwayEmptyDot : styles.runwayDot}/>
    </svg>
    <input id={`${id}-date`} className={styles.runwaySlider} type="range" min="0" max="1000" step="any" value={point.fraction * 1000} onChange={event => setPosition(Number(event.target.value) / 1000)} aria-label={`${name} forecast date`} aria-valuetext={detail} aria-describedby={`${id}-help`} onKeyDown={event => {
      const next = event.key === "ArrowRight" || event.key === "ArrowUp" ? position + .01 : event.key === "ArrowLeft" || event.key === "ArrowDown" ? position - .01 : event.key === "Home" ? 0 : event.key === "End" ? 1 : null;
      if (next !== null) { event.preventDefault(); setPosition(Math.min(1, Math.max(0, next))); }
    }}/>
    <div className={styles.runwayDates}><button type="button" onClick={() => setPosition(0)}>Now</button><button type="button" onClick={() => setPosition(1)}>{shortDate(new Date(Date.parse(input.endAt) - 1).toISOString(), timeZone)} · period end</button></div>
    <figcaption id={`${id}-help`} className={styles.runwayLegend}><span><i/>Stock left</span>{drops.length > 0 && <span>Drop = past use-by</span>}{runOut && <span><i/>No stock</span>}<span>Drag · tap · ← →</span></figcaption>
    {runOut && !gone && <button type="button" className={styles.runwayRunOut} onClick={() => setPosition(runOut.fraction)}>Projected empty · {stamp(runOut.at)} <span>Explore →</span></button>}
  </figure>;
}
