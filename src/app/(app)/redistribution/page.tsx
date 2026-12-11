import type { Metadata } from "next";
import { RedistributionWorkspace } from "@/components/redistribution/redistribution-workspace";

export const metadata: Metadata = { title: "Redistribution" };

// The app layout protects this page. All redistribution data is a local demo;
// no inventory, prediction, payment or reservation APIs are called.
export default function RedistributionPage() {
  return <RedistributionWorkspace />;
}
