import type { Metadata } from "next";
import { StockPage } from "@/components/stock/stock-page";

export const metadata: Metadata = { title: "Surplus Intelligence" };
export default function SurplusIntelligencePage() { return <StockPage view="surplus" />; }
