"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./stock.module.css";
export const dateTime=(value:string|null,timeZone:string)=>value?new Intl.DateTimeFormat("en-GB",{timeZone,dateStyle:"medium",timeStyle:"short"}).format(new Date(value)):"Not recorded";
export function StockFrame({active,title,description,children}:{active:string;title:string;description:string;children:ReactNode}){
 return <div className={styles.workspace}><div className="app-page-heading"><p className="app-eyebrow">STOCK & CONSUMPTION</p><h1>{title}</h1><p>{description}</p></div><nav className={styles.tabs} aria-label="Stock tracking">{[["/stock-movements","Movements"],["/stock-reconciliation","Stock checks"],["/analytics","Consumption"]].map(([href,text])=><Link key={href} href={href} aria-current={active===href?"page":undefined}>{text}</Link>)}</nav>{children}</div>;
}
export function Pagination({page,total,size,onPage,busy}:{page:number;total:number;size:number;onPage:(page:number)=>void;busy?:boolean}){return <div className={styles.pagination}><button className={`${styles.button} ${styles.secondary}`} disabled={busy||page<=1} onClick={()=>onPage(page-1)}>Previous</button><span className={styles.muted}>Page {page} · {total} records</span><button className={`${styles.button} ${styles.secondary}`} disabled={busy||page*size>=total} onClick={()=>onPage(page+1)}>Next</button></div>;}
