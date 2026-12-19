"use client";

import Link from "next/link";
import type { SurplusView } from "@/lib/stock/surplus-list";
import { SurplusBoard } from "./surplus-board";
import { SurplusFrame } from "./surplus-frame";
import outlook from "./outlook.module.css";

/** The real page over invented ingredients. It makes no requests and saves nothing. */
export function SurplusSample({ view, timeZone }: { view: SurplusView; timeZone: string }) {
  const categories = [...new Set(view.items.map(item => item.categoryId!))].sort().map(name => ({ id: name, name }));
  return <SurplusFrame>
    <div className={outlook.sampleNote} role="note"><strong>Sample data</strong><p>This isn’t your stock, and nothing here is saved. Change how busy you’ll be, or open an ingredient.</p><Link href="/surplus-intelligence">Back to your stock</Link></div>
    <SurplusBoard view={view} categories={categories} timeZone={timeZone} access={{ locationId: null, canManage: true }} onSaved={() => {}} />
  </SurplusFrame>;
}
