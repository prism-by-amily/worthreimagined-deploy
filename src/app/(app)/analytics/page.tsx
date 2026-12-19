import type { Metadata } from "next";
import { StockPage } from "@/components/stock/stock-page";
export const metadata: Metadata={title:"Stock Outlook"};
export default function Page(){return <StockPage view="consumption"/>;}
