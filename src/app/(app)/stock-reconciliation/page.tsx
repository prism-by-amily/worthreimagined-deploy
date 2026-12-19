import type { Metadata } from "next";
import { StockPage } from "@/components/stock/stock-page";
export const metadata: Metadata={title:"Stock Reconciliation"};
export default function Page(){return <StockPage view="reconciliation"/>;}
