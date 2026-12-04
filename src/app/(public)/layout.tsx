import type { ReactNode } from "react";
import { HomeBackground } from "@/components/home-background";

export default function PublicLayout({ children }: { children: ReactNode }) {
  return <HomeBackground>{children}</HomeBackground>;
}
