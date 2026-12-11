"use client";

import { Button } from "@/components/ui/button";

export default function RedistributionError({ retry }: { retry: () => void }) {
  return <section className="app-error-panel"><h1>Unable to load redistribution</h1><p>Try again to load the latest plans and offers.</p><Button onClick={retry}>Try again</Button></section>;
}
