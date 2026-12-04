"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth/client";
import { Button } from "@/components/ui/button";
import { WhiskLoader } from "@/components/whisk-loader";

export function SignOut({ className }: { className?: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [navigating, startNavigation] = useTransition();
  const busy = pending || navigating;
  const [error, setError] = useState("");
  async function signOut() {
    setPending(true); setError("");
    try {
      const result = await authClient.signOut();
      if (result.error) { setError(result.error.message || "Couldn’t sign out. Try again."); return; }
      startNavigation(() => { router.replace("/auth/sign-in"); router.refresh(); });
    } catch { setError("Couldn’t sign out. Check your connection and try again."); }
    finally { setPending(false); }
  }
  return <div><Button variant="outline" className={className} onClick={signOut} disabled={busy}>{busy && <WhiskLoader label="Signing out…" />}{busy ? "Signing out…" : "Sign out"}</Button>{error && <p role="alert" className="mt-2 text-sm text-red-800">{error}</p>}</div>;
}

export function CreateOrganisation({ hasOrganisations }: { hasOrganisations: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [navigating, startNavigation] = useTransition();
  const busy = pending || navigating;
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [showForm, setShowForm] = useState(!hasOrganisations);
  const submitting = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    const form = event.currentTarget;
    const name = String(new FormData(form).get("name") ?? "");
    setPending(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/organisations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        setError(result?.error || "Couldn’t create your organisation. Please try again."); return;
      }
      const result = await response.json();
      setMessage(result.created ? `${result.organisation.name} created.` : `${result.organisation.name} already exists.`);
      form.reset(); setShowForm(false); startNavigation(() => router.refresh());
    } catch { setError("Couldn’t connect. Check your connection and try again."); }
    finally { submitting.current = false; setPending(false); }
  }
  return <div className="mt-6" aria-busy={busy}>
    {navigating && <WhiskLoader label="Updating your workspace…" />}
    {message && <p role="status" className="mb-4 text-sm">{message}</p>}
    {!showForm ? <Button variant="outline" onClick={() => { setMessage(""); setShowForm(true); }}>Add another organisation</Button> :
      <form onSubmit={submit} className="space-y-4"><label className="block text-sm font-medium">Organisation name<input name="name" required minLength={2} maxLength={100} disabled={busy} className="mt-2 block w-full max-w-md rounded-lg border border-border bg-white px-3 py-3 focus-visible:outline-2 focus-visible:outline-ring" /></label>{error && <p role="alert" className="text-sm text-red-800">{error}</p>}<div className="flex gap-3"><Button type="submit" disabled={busy}>{busy && <WhiskLoader label="Creating organisation…" />}{busy ? "Creating…" : "Create organisation"}</Button>{hasOrganisations && <Button type="button" variant="outline" disabled={busy} onClick={() => setShowForm(false)}>Cancel</Button>}</div></form>}
  </div>;
}
