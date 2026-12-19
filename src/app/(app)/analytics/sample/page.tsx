import type { Metadata } from "next";
import { connection } from "next/server";
import { SampleKitchen, type SampleIngredient } from "@/components/stock/sample-kitchen";
import { sampleKitchen } from "@/lib/stock/sample-kitchen";

export const metadata: Metadata = { title: "Sample kitchen" };
const timeZone = "Europe/London";

export default async function SampleKitchenPage() {
  await connection();
  const asOf = new Date();
  const ingredients = JSON.parse(JSON.stringify(sampleKitchen(asOf, timeZone))) as SampleIngredient[];
  return <SampleKitchen ingredients={ingredients} asOf={asOf.toISOString()} timeZone={timeZone} />;
}
