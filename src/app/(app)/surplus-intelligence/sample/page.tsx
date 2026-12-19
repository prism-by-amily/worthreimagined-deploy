import type { Metadata } from "next";
import { connection } from "next/server";
import { SurplusSample } from "@/components/stock/surplus-sample";
import { sampleSurplus } from "@/lib/stock/sample-kitchen";

export const metadata: Metadata = { title: "Sample surplus" };
const timeZone = "Europe/London";

export default async function SampleSurplusPage() {
  await connection();
  return <SurplusSample view={sampleSurplus(new Date(), timeZone)} timeZone={timeZone} />;
}
