import type { Metadata } from "next";
import { connection } from "next/server";
import { SurplusSample } from "@/components/stock/surplus-sample";
import { sampleSurplus } from "@/lib/stock/sample-kitchen";
import { guardPage } from "@/lib/inventory/page-guard";

export const metadata: Metadata = { title: "Sample surplus" };
const timeZone = "Europe/London";

export default async function SampleSurplusPage() {
  await connection();
  await guardPage("surplus");
  return <SurplusSample view={sampleSurplus(new Date(), timeZone)} timeZone={timeZone} />;
}
