import { Bone, Lines, Loading, skeletonStyles as bones, times } from "@/components/skeleton/skeleton";
import allergens from "@/components/allergens/allergens.module.css";
import expiry from "@/components/expiry/expiry.module.css";
import redistribution from "@/components/redistribution/redistribution.module.css";
import suppliers from "@/components/suppliers/suppliers.module.css";
import outlook from "./outlook.module.css";
import surplus from "./surplus.module.css";
import shared from "./stock.module.css";
import today from "./count-today.module.css";
import checks from "./stock-check.module.css";

/** The pages built on the stock outlook's tiles, search row and list. */
const lists = {
  outlook: { tiles: 6, tilesClass: "", columnsClass: "", rowClass: "", labels: ["Ingredient", "In stock now", "Estimated to run out", "Expiry"], cells: [outlook.left, outlook.runOut, outlook.expiry] },
  expiry: { tiles: 8, tilesClass: expiry.tiles, columnsClass: expiry.columns, rowClass: expiry.row, labels: ["Product", "Printed date", "Recorded stock", "Plan"], cells: [expiry.when, expiry.stock, expiry.plan] },
  redistribution: { tiles: 7, tilesClass: redistribution.tiles, columnsClass: redistribution.columns, rowClass: redistribution.row, labels: ["Product", "Amount", "Offer", "Collection"], cells: [redistribution.amount, redistribution.terms, redistribution.when] },
  allergens: { tiles: 4, tilesClass: allergens.tiles, columnsClass: allergens.columns, rowClass: allergens.row, labels: ["Product", "What the label says", "In stock here"], cells: [allergens.says, allergens.here] },
};
type ListKind = keyof typeof lists;

export function OutlookRowsSkeleton({ kind = "outlook", label, rows = 6 }: { kind?: ListKind; label: string; rows?: number }) {
  const { columnsClass, rowClass, labels, cells } = lists[kind];
  return <div data-skeleton="" aria-busy="true"><p className="sr-only" role="status">{label}</p><div aria-hidden="true">
    <div className={`${outlook.columns} ${columnsClass}`}>{labels.map(text => <span key={text}>{text}</span>)}</div>
    <div className={outlook.groupHead}><Bone w={150} h={15} /></div>
    <ul>{times(rows).map(row => <li key={row}><div className={`${outlook.row} ${rowClass}`} style={{ cursor: "default" }}>
      <span className={outlook.art}><Bone w={44} h={40} r={12} /></span>
      <Lines className={outlook.name} w={`${72 - row % 3 * 12}%`} />
      {cells.map((cell, index) => <Lines key={index} className={cell} w={92} small={64} />)}
    </div></li>)}</ul>
  </div></div>;
}

// Disabled controls inside an aria-hidden area: they take the page's own sizes and can't be reached.
function TileBone({ first = false }: { first?: boolean }) {
  return <button type="button" disabled data-view={first ? "all" : undefined} className={bones.tileButton}><strong><Bone w={22} h={24} /></strong><span><Bone w={70} h={10} /></span></button>;
}

function ControlBones({ selects = 2 }: { selects?: number }) {
  return <div className={outlook.controls}><div className={outlook.search} style={{ minHeight: 46 }}><Bone w="45%" h={12} /></div>{times(selects).map(index => <select key={index} disabled className={bones.control} style={{ minHeight: 46, borderRadius: 12 }} />)}</div>;
}

export function OutlookSkeleton({ kind, label, selects }: { kind: ListKind; label: string; selects?: number }) {
  return <Loading label={label}>
    <div className={`${outlook.tiles} ${lists[kind].tilesClass}`}>{times(lists[kind].tiles).map(tile => <TileBone key={tile} first={!tile} />)}</div>
    <div className={outlook.panel}><ControlBones selects={selects} /><OutlookRowsSkeleton kind={kind} label="" /></div>
  </Loading>;
}

export function SuppliersSkeleton() {
  return <Loading label="Loading your suppliers…"><div className={allergens.panel}><Lines w={190} small={300} h={18} /></div><div className={outlook.panel}><ControlBones selects={1} />
    <div className={`${outlook.columns} ${suppliers.columns}`}>{["Supplier", "Contact", "Last delivery here", "Deliveries", "Problems"].map(text => <span key={text}>{text}</span>)}</div>
    <ul>{times(6).map(row => <li key={row}><div className={`${outlook.row} ${suppliers.row}`} style={{ cursor: "default" }}><Lines className={outlook.name} w={`${72 - row % 3 * 12}%`} /><Lines className={suppliers.contact} w="80%" /><Bone w={84} h={14} /><Bone w={24} h={14} /><Bone w={90} h={14} /></div></li>)}</ul>
  </div></Loading>;
}

export function SurplusSkeleton() {
  return <Loading label="Looking for food to spare…">
    <div className={`${surplus.brief} ${bones.dark}`}>
      <div className={bones.stack}><Bone w={220} h={12} /><Bone w="85%" h={30} r={8} /><Bone w="65%" h={14} /></div>
      <div className={bones.stack} style={{ alignContent: "center" }}><Bone w={170} h={14} /><Bone h={52} r={14} /></div>
      <div className={surplus.facts}>{times(3).map(fact => <Lines key={fact} w={120} small={80} />)}</div>
    </div>
    <div className={surplus.tiles}>{times(4).map(tile => <TileBone key={tile} first={!tile} />)}</div>
    <div className={outlook.panel}><ControlBones selects={1} />
      <div className={outlook.groupHead}><Bone w={170} h={15} /></div>
      <ul>{times(5).map(row => <li key={row}><div className={surplus.row} style={{ cursor: "default" }}><span className={surplus.art}><Bone w={44} h={40} r={12} /></span><Lines className={surplus.name} w="70%" /><span className={surplus.middle}><Bone h={12} r={99} /></span><Lines className={surplus.result} /></div></li>)}</ul>
    </div>
  </Loading>;
}

export function MovementRowsSkeleton({ rows = 6 }: { rows?: number }) {
  return <Loading label="Loading your stock movements…"><div className={bones.table}>
    <div>{times(6).map(cell => <Bone key={cell} w="60%" h={11} />)}</div>
    {times(rows).map(row => <div key={row}><span className={bones.lines}><Bone w="75%" h={14} /><Bone w="50%" h={10} /><Bone w="45%" h={12} /></span><Bone w={110} h={26} r={99} /><Lines w={52} small={68} /><Bone w="80%" h={14} /><Lines w="80%" small="60%" /><Bone w="70%" h={14} /></div>)}
  </div></Loading>;
}

export function MovementsSkeleton({ staff = false }: { staff?: boolean }) {
  return <section data-skeleton="" className={shared.panel}><h2>{staff ? "What you recorded today" : "Transaction history"}</h2>
    <div className={shared.toolbar} aria-hidden="true"><div className={shared.field}><Bone w={60} h={12} /><Bone h={46} r={9} /></div><div className={shared.field}><Bone w={60} h={12} /><Bone h={46} r={9} /></div><Bone w={120} h={46} r={10} /><Bone w={90} h={46} r={10} /></div>
    <MovementRowsSkeleton />
  </section>;
}

export function CountTodaySkeleton() {
  return <section data-skeleton="" className={`${shared.panel} ${today.today}`} aria-hidden="true">
    <header><Lines w={150} small={210} h={20} /><div className={today.progress}><Bone w={90} h={11} /><Bone h={8} r={99} /></div></header>
    <ul className={today.areas}>{times(2).map(area => <li key={area}><div className={today.area} style={{ paddingBottom: ".9rem" }}><Lines w={130} small={90} /><Bone w={150} h={44} r={10} /></div></li>)}</ul>
  </section>;
}

export function HistoryRowsSkeleton() {
  return <Loading label="Loading stock checks…"><div className={checks.historyList}>{times(4).map(row => <div key={row} className={bones.listRow}><Lines className={checks.historyMain} w="min(260px, 80%)" small="min(180px, 55%)" /><Bone w={86} h={24} r={99} /></div>)}</div></Loading>;
}

export function ReconciliationSkeleton() {
  return <>
    <CountTodaySkeleton />
    <section data-skeleton="" className={shared.panel} aria-hidden="true"><div className={bones.stack}><Lines w={200} small={280} h={18} /><Bone h={44} r={10} />{times(4).map(row => <div key={row} className={bones.listRow}><Bone w={18} h={18} r={4} /><Lines className={bones.grow} w="min(220px, 70%)" small="min(120px, 40%)" /></div>)}</div></section>
    <section data-skeleton="" className={shared.panel}><h2>Check history</h2><HistoryRowsSkeleton /></section>
  </>;
}
