"use client";

import { Button } from "@/components/ui/button";

export default function InventoryError({ retry }: { retry: () => void }) {
  return <section className="app-error-panel"><h1>Unable to load inventory</h1><p role="alert">Check your connection and try again.</p><Button variant="outline" onClick={retry}>Try again</Button></section>;
}
