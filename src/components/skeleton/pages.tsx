import Link from "next/link";
import { Brand } from "@/components/brand";
import inventory from "@/components/inventory/inventory-list.module.css";
import form from "@/components/inventory/stock-form.module.css";
import labels from "@/components/inventory/container-labels.module.css";
import offers from "@/components/offers/offers.module.css";
import team from "@/components/team/team.module.css";
import allergens from "@/components/allergens/allergens.module.css";
import suppliers from "@/components/suppliers/suppliers.module.css";
import shared from "@/components/stock/stock.module.css";
import { Bone, HeadingBones, Lines, Loading, skeletonStyles as bones, times } from "./skeleton";

export function InventorySkeleton() {
  return <Loading label="Loading your stock…"><div className={inventory.inventory}>
    <div className={inventory.toolbar}><div className={inventory.search}><Bone w={40} h={40} r={13} /><Bone w="55%" h={14} /></div><div className={inventory.searchActions}><Bone w="min(220px, 54vw)" h={46} r={12} /><Bone w={110} h={46} r={13} /></div></div>
    <div className={inventory.listHeading}><Bone w={180} h={20} /><Bone w={100} h={44} r={12} /></div>
    <div className={inventory.columns}><span>Product / batch</span><span>Stock remaining</span><span>Printed date</span><span>Storage</span><span /></div>
    <ul className={inventory.list}>{times(6).map(row => <li key={row} className={inventory.batchCard}><div className={inventory.batchSummary} style={{ cursor: "default" }}>
      <div className={inventory.product}><Bone w={`${75 - row % 3 * 12}%`} h={18} /><Bone w="55%" h={11} /><Bone w="40%" h={11} /></div>
      {[inventory.quantity, inventory.date, inventory.storage].map((cell, index) => <div key={index} className={cell}><Bone w={84} h={16} /><Bone w={110} h={11} /></div>)}
    </div></li>)}</ul>
  </div></Loading>;
}

export function DeliveriesSkeleton() {
  return <Loading label="Loading deliveries…"><div className="app-error-panel"><div className={bones.stack}><Bone w={190} h={20} /><Bone h={13} /><Bone w="80%" h={13} /><Bone w={190} h={44} r={12} /></div></div></Loading>;
}

/** For a page whose title and layout aren't known yet. */
export function PageSkeleton() {
  return <><HeadingBones /><Loading label="Loading…"><div className={shared.panel}><div className={bones.stack}><Bone w={180} h={18} />{times(5).map(row => <div key={row} className={bones.listRow}><Lines className={bones.grow} w={`${60 - row % 3 * 10}%`} small="30%" /><Bone w={90} h={24} r={99} /></div>)}</div></div></Loading></>;
}

export function TeamSkeleton() {
  return <Loading label="Loading your team…"><div className={team.layout}>
    <div className={team.panel}><Bone w={200} h={20} /><div className={team.people}>{times(4).map(person => <div key={person} className={team.person}><Bone w={40} h={40} r="50%" /><Lines w="min(170px, 80%)" small="min(210px, 95%)" /><Bone w={92} h={36} r={10} /></div>)}</div></div>
    <div className={team.panel}><div className={bones.stack}><Bone w={150} h={20} />{times(3).map(field => <div key={field} className={bones.lines}><Bone w={70} h={12} /><Bone h={46} r={10} /></div>)}<Bone h={76} r={12} /><Bone w={140} h={44} r={10} /></div></div>
  </div></Loading>;
}

export function LabelsSkeleton() {
  return <><div className={labels.controls}><Link href="/inventory">Back to Inventory</Link><div className="app-page-heading"><h1>Container labels</h1><div style={{ marginTop: 14 }}><Bone w="min(420px, 90%)" h={14} /></div></div></div><Loading label="Preparing your labels…">
    <div className={labels.controls} style={{ marginBottom: 0 }}><div className={bones.stack}><Bone w="60%" h={14} /><Bone w={150} h={44} r={12} /><Bone h={13} /><Bone w="80%" h={13} /></div></div>
    <div className={labels.sheet}>{times(4).map(label => <div key={label} className={labels.label} style={{ borderColor: "var(--border)" }}><h2><Bone w="60%" h={18} /></h2><div className={labels.labelBody}><Bone w={128} h={128} r={4} /><div className={bones.stack}><Lines w={60} small="95%" /><Lines w={80} small="95%" /></div></div></div>)}</div>
  </Loading></>;
}

export function OpeningRuleSkeleton() {
  const field = (row: number, h = 44) => <div key={row} className={bones.lines}><Bone w={130} h={12} /><Bone h={h} r={10} /></div>;
  return <><HeadingBones /><Loading label="Loading the opening rule…"><div className={form.ruleEditor}><div className={form.openingRule}><div className={bones.stack}>
    <Lines w={110} small="80%" /><div className={shared.split}>{field(0)}{field(1)}</div><div className={shared.split}>{field(2)}</div>{field(3, 84)}{field(4, 84)}
  </div></div></div></Loading></>;
}

export function ProductAllergensSkeleton() {
  return <div className={allergens.page}><HeadingBones /><Loading label="Loading this product’s allergens…"><div className={allergens.layout}>
    <div className={allergens.main}>
      <div className={allergens.panel}><Lines w={190} small="60%" h={18} /><Bone h={86} r={4} /></div>
      <div className={allergens.panel}><Lines w={240} small="70%" h={18} /><ul className={allergens.batches}>{times(3).map(row => <li key={row}><Lines w={150} small={230} /><Bone w={110} h={20} /></li>)}</ul></div>
    </div>
    <div className={allergens.side}><div className={allergens.panel}><Lines w={170} small="90%" h={18} /><Bone w={120} h={46} r={12} /></div><div className={allergens.panel}><Bone w={110} h={18} />{times(2).map(row => <Lines key={row} w="85%" small="55%" />)}</div></div>
  </div></Loading></div>;
}

export function SupplierSkeleton() {
  return <div className={suppliers.page}><HeadingBones /><Loading label="Loading this supplier…"><div className={suppliers.layout}>
    <div className={`${allergens.main} ${suppliers.middle}`}>
      <div className={allergens.panel}><Lines w={190} small={300} h={18} /></div>
      <div className={allergens.panel}><Lines w={130} small={190} h={18} /><div className={suppliers.facts}>{times(3).map(fact => <Lines key={fact} w={90} small={120} h={24} />)}</div></div>
      <div className={allergens.panel}><Bone w={110} h={18} /><ul className={suppliers.deliveries}>{times(3).map(row => <li key={row}><Bone w={180} h={13} /><div className={suppliers.item}><Lines w={150} small={210} /></div></li>)}</ul></div>
    </div>
    <div className={`${allergens.side} ${suppliers.top}`}><div className={allergens.panel}><Lines w={150} small="70%" h={18} />{times(2).map(row => <Lines key={row} w="75%" small="35%" />)}<Bone w={150} h={46} r={12} /></div><div className={allergens.panel}><Lines w={200} small="90%" h={18} /><Bone w={150} h={46} r={12} /></div></div>
  </div></Loading></div>;
}

export function OffersSkeleton() {
  return <>
    <div className={offers.heading}><h1>Available food</h1><p>Surplus food local restaurants are giving away or selling cheaply.</p></div>
    <Loading label="Looking for food near you…"><div>
      <div className={offers.search}><div className={bones.grow}><Bone h={48} r={12} /></div><Bone w={150} h={48} r={12} /><Bone w={96} h={48} r={12} /></div>
      <div style={{ marginTop: "1rem" }}><Bone h={48} r={12} /></div>
      <div className={offers.list}>{times(6).map(card => <div key={card} className={offers.card}><div className={offers.cardTop}><Bone w="55%" h={20} /><Bone w={58} h={28} r={99} /></div><Bone w={110} h={15} />{times(3).map(fact => <div key={fact} className={bones.inline} style={{ flexWrap: "nowrap", alignItems: "start" }}><Bone w={70} h={12} /><Lines className={bones.grow} w="85%" small="60%" /></div>)}</div>)}</div>
    </div></Loading>
  </>;
}

export function OffersShellSkeleton() {
  return <div className={offers.shell}><header className={offers.header}><Brand withIcon /><div className={offers.account} aria-hidden="true"><Bone w={92} h={40} r={99} /></div></header><main id="main" className={offers.main}><OffersSkeleton /></main></div>;
}

export function ContainerSkeleton() {
  return <main id="main" className={labels.containerPage}><Brand /><div className={labels.containerCard}><p className={labels.eyebrow}>Container details</p><Loading label="Loading container details…"><Bone w="65%" h={30} r={8} /><Bone w="50%" h={14} /><Bone w="40%" h={16} /><div className={labels.containerDetails}>{times(6).map(row => <Lines key={row} w={110} small="60%" />)}</div></Loading></div></main>;
}

export function AccountCardSkeleton({ fields = 2 }: { fields?: number }) {
  return <><header className="minimal-page-nav"><Brand /></header><main id="main" className="minimal-auth-main"><section className={`minimal-auth-panel auth-card ${bones.warm}`}><Loading label="Loading…"><Bone w="60%" h={34} r={8} /><Bone w="85%" h={12} />{times(fields).map(field => <div key={field} className={bones.lines}><Bone w={90} h={11} /><Bone h={46} r={6} /></div>)}<Bone h={48} r={99} /></Loading></section></main></>;
}
