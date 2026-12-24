import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";

/** The logo's letters are drawn as shapes, so it looks the same without the Inter font. */
export function Logo({ alt = "", className }: { alt?: string; className?: string }) {
  return <Image src="/icons/logo.svg" width={655} height={317} alt={alt} className={className} loading="eager" unoptimized />;
}

export function Brand({ className }: { className?: string }) {
  return <Link href="/" aria-label="Worth Reimagined home" className={cn("brand-logo", className)}><Logo /></Link>;
}
