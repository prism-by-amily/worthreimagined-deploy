"use client";

import { SignOut } from "@/components/dashboard-controls";
import { Disclosure } from "@/components/ui/disclosure";

export type ShellUser = { name: string | null; email: string };

export function UserMenu({ user }: { user: ShellUser }) {
  const displayName = user.name?.trim() || user.email;
  const initials = (user.name?.trim() || user.email).split(/\s+/).slice(0, 2).map((part) => Array.from(part)[0]).join("").toUpperCase();
  return (
    <Disclosure label={`Profile for ${displayName}`} className="app-user-menu" trigger={<span className="app-avatar" aria-hidden="true">{initials}</span>}>
      <div className="app-user-identity"><p>{displayName}</p><span>{user.email}</span></div>
      <SignOut className="app-sign-out" />
    </Disclosure>
  );
}
