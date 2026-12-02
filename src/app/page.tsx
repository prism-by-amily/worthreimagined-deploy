import { Boxes, CircleCheck, Leaf, ScanLine, ShieldCheck, Sprout } from "lucide-react";
import { Button } from "@/components/ui/button";
import Link from "next/link";

const modules = [
  { icon: Boxes, title: "Know what’s in stock", description: "Track products, batches and containers from the moment they arrive.", phase: "Inventory · Up next" },
  { icon: ScanLine, title: "Follow every ingredient", description: "Connect digital labels to opening dates, deadlines and lifecycle history.", phase: "Digital labels · Planned" },
  { icon: Sprout, title: "Create more opportunity", description: "Identify potential surplus early and connect it with community needs.", phase: "Redistribution · Planned" },
];

export default function Home() {
  return (
    <div className="min-h-dvh">
      <header className="border-b border-border bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-5 sm:px-10">
          <Link href="/" aria-label="Worth home" className="flex items-center gap-2 text-2xl font-bold tracking-tight"><Leaf className="text-primary" aria-hidden="true" />worth<span className="text-green-700">.</span></Link>
          <span className="rounded-full border border-border px-3 py-1.5 text-sm text-muted-foreground">Development preview</span>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-6xl px-6 py-14 sm:px-10 sm:py-20">
        <div className="max-w-3xl">
          <p className="mb-5 text-sm font-semibold uppercase tracking-[0.16em] text-muted-foreground">A better food lifecycle</p>
          <h1 className="text-4xl leading-tight font-semibold tracking-tight sm:text-6xl">See potential.<br /><span className="text-green-700">Create opportunity.</span></h1>
          <p className="mt-6 max-w-xl text-lg leading-8 text-muted-foreground">Give every ingredient a clear journey. Manage stock with confidence, prevent avoidable waste and put surplus to good use.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild><a href="#foundation">Explore the foundation</a></Button>
            <Button asChild variant="outline"><a href="#next">What comes next</a></Button>
          </div>
        </div>
        <section id="foundation" aria-labelledby="foundation-title" className="mt-16 scroll-mt-8">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <h2 id="foundation-title" className="text-2xl font-semibold tracking-tight">One platform. Every stage.</h2>
            <p className="text-sm text-muted-foreground">Foundation preview · No live inventory</p>
          </div>
          <div className="grid gap-5 md:grid-cols-3">
            {modules.map(({ icon: Icon, title, description, phase }) => (
              <article key={title} className="rounded-2xl border border-border bg-white p-7">
                <div className="mb-7 inline-flex rounded-xl bg-muted p-3"><Icon size={24} aria-hidden="true" /></div>
                <h3 className="text-lg font-semibold">{title}</h3>
                <p className="mt-3 leading-7 text-muted-foreground">{description}</p>
                <p className="mt-7 border-t border-border pt-4 text-sm font-medium text-muted-foreground">{phase}</p>
              </article>
            ))}
          </div>
        </section>
        <section id="next" aria-labelledby="next-title" className="mt-8 grid scroll-mt-8 gap-6 rounded-2xl bg-primary p-7 text-white sm:p-9 md:grid-cols-[1fr_1fr]">
          <div><ShieldCheck className="mb-4 text-green-200" aria-hidden="true" /><h2 id="next-title" className="text-2xl font-semibold">Built on trustworthy records.</h2><p className="mt-3 max-w-md leading-7 text-green-50">The next phase introduces sign-in and organisation access before inventory workflows become available.</p></div>
          <ul className="space-y-4 self-center text-base text-green-50">
            {["Sign-in and organisation permissions", "Batch inventory and verified quantities", "Digital labels and opening deadlines"].map((item) => <li key={item} className="flex gap-3"><CircleCheck size={20} className="mt-0.5 shrink-0 text-green-200" aria-hidden="true" />{item}</li>)}
          </ul>
        </section>
      </main>
      <footer className="mx-auto max-w-6xl px-6 pb-8 text-sm text-muted-foreground sm:px-10">Worth · See potential. Create opportunity.</footer>
    </div>
  );
}
