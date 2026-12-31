import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Logo } from "@/components/brand";
import { Fireworks } from "@/components/fireworks";

export default function Home() {
  return (
    <>
      <div className="premium-home-frame" aria-hidden="true" />
      <header className="minimal-home-nav premium-home-nav">
        <Link href="/auth/sign-in" className="premium-home-sign-in">Sign in <ArrowUpRight size={16} strokeWidth={1.5} aria-hidden="true" /></Link>
      </header>
      <main id="main" className="minimal-home-main premium-home-main">
        <div className="premium-home-identity">
          <h1><Logo alt="Worth Reimagined" className="premium-home-logo" /></h1>
          <Link href="/auth/sign-up" className="premium-home-start">Get started <ArrowUpRight size={16} strokeWidth={1.5} aria-hidden="true" /></Link>
        </div>
      </main>
      <Fireworks />
    </>
  );
}
