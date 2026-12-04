"use client";

import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";

export default function AppError({ retry }: { retry: () => void }) {
  return <main id="main" className="app-error-screen"><Brand /><section className="app-error-panel"><h1>Unable to open your workspace</h1><p role="alert">Check your connection and try again.</p><Button onClick={retry}>Try again</Button></section></main>;
}
