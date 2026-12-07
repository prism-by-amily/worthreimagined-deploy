"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PrintLabels() {
  return <Button type="button" onClick={() => window.print()}><Printer size={18} aria-hidden="true" />Print labels</Button>;
}
