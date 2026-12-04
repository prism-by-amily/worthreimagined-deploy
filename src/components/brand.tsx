import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";

export function Brand({ compact = false, withIcon = false, className }: { compact?: boolean; withIcon?: boolean; className?: string }) {
  return (
    <Link href="/" aria-label="Worth Reimagined home" className={cn(withIcon ? "app-brand-lockup" : compact ? "app-brand-icon" : "minimal-wordmark", className)}>
      {compact || withIcon ? <Image src="/icons/icon.svg" width={36} height={36} alt="" unoptimized /> : null}
      {!compact && (withIcon ? <span className="minimal-wordmark">worth<span>reimagined</span></span> : <>worth<span>reimagined</span></>)}
    </Link>
  );
}
