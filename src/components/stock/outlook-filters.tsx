import { Search, X } from "lucide-react";
import type { OutlookFilter, OutlookSort } from "@/lib/stock/outlook-list";
import type { OutlookListView } from "@/lib/stock/views";
import styles from "./outlook.module.css";

const filters: { value: OutlookFilter | ""; count: OutlookFilter | "all"; label: string }[] = [
  { value: "", count: "all", label: "All ingredients" }, { value: "out", count: "out", label: "Out of stock" },
  { value: "soon", count: "soon", label: "Run out within 7 days" },
  { value: "waste", count: "waste", label: "May expire unused" }, { value: "check", count: "check", label: "Need a fresh count" },
  { value: "review", count: "review", label: "Need review" },
];

export function OutlookTiles({ counts, status, onStatus }: { counts?: OutlookListView["counts"]; status: OutlookFilter | ""; onStatus: (status: OutlookFilter | "") => void }) {
  return <div className={styles.tiles} role="group" aria-label="Filter by stock status">{filters.map(filter =>
    <button key={filter.count} type="button" data-status={filter.count} data-empty={counts?.[filter.count] === 0} aria-pressed={status === filter.value} onClick={() => onStatus(filter.value)}>
      <strong>{counts ? counts[filter.count] : "–"}</strong><span>{filter.label}</span>
    </button>)}</div>;
}

export function OutlookControls({ query, category, sort, categories, onQuery, onClearQuery, onCategory, onSort }: {
  query: string; category: string; sort: OutlookSort; categories: { id: string; name: string }[];
  onQuery: (query: string) => void; onClearQuery: () => void; onCategory: (id: string) => void; onSort: (sort: OutlookSort) => void;
}) {
  return <div className={styles.controls}>
    <div className={styles.search}><Search size={17} aria-hidden="true" /><input aria-label="Search ingredients" placeholder="Search ingredients" value={query} maxLength={150} onChange={event => onQuery(event.target.value)} />
      {query && <button type="button" aria-label="Clear search" onClick={onClearQuery}><X size={15} /></button>}</div>
    <select aria-label="Category" value={category} onChange={event => onCategory(event.target.value)}><option value="">All categories</option>{categories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
    <select aria-label="Sort by" value={sort} onChange={event => onSort(event.target.value as OutlookSort)}><option value="urgent">Most urgent first</option><option value="name">Name A–Z</option><option value="oldest">Oldest count first</option></select>
  </div>;
}
