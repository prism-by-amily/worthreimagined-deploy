import type { Metadata } from "next";
import { StockPage } from "@/components/stock/stock-page";
export const metadata: Metadata={title:"Stock Movements"};
export default function Page(){return <StockPage view="movements"/>;}
