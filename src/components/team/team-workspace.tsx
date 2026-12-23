"use client";

import { useState, type FormEvent } from "react";
import { KeyRound, UserPlus } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { inventoryRequest, InventoryRequestError, messageFor } from "@/components/inventory/client-api";
import { PASSWORD_MAX, PASSWORD_MIN } from "@/lib/accounts/team-input";
import type { TeamPerson, TeamView } from "@/lib/accounts/team";
import type { LocationRole } from "@/lib/accounts/permissions";
import styles from "./team.module.css";

const roles: Record<LocationRole, { name: string; detail: string }> = {
  MANAGER: { name: "Manager", detail: "Everything at this restaurant: stock levels, costs, expiry, offers, approving counts and adding staff." },
  STAFF: { name: "Staff", detail: "Counts stock, registers deliveries and records waste. Doesn’t see stock levels or costs." },
};
const roleName = (person: TeamPerson) => person.role === "OWNER" ? "Owner" : person.role === "ADMIN" ? "Admin" : roles[person.role].name;

// Easy to read aloud or type from a note: no 0/O, 1/l/I.
const ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function suggestPassword() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const chars = Array.from(bytes, byte => ALPHABET[byte % ALPHABET.length]).join("");
  return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8)}`;
}

type Added = { name: string; email: string; created: boolean; signIn: string };

export function TeamWorkspace({ initial }: { initial: TeamView }) {
  const [team, setTeam] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const [added, setAdded] = useState<Added | null>(null);
  const [role, setRole] = useState<LocationRole>("STAFF");
  const [password, setPassword] = useState("");
  const [removing, setRemoving] = useState<TeamPerson | null>(null);

  async function perform(run: () => Promise<void>) {
    setBusy(true); setError(""); setFields({}); setNotice("");
    try { await run(); setTeam(await inventoryRequest<TeamView>("/api/team")); }
    catch (cause) { setError(messageFor(cause)); if (cause instanceof InventoryRequestError) setFields(cause.fields); }
    finally { setBusy(false); }
  }

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget, data = new FormData(form);
    const name = String(data.get("name") ?? "").trim(), email = String(data.get("email") ?? "").trim();
    void perform(async () => {
      const result = await inventoryRequest<{ created: boolean }>("/api/team", { method: "POST", body: JSON.stringify({ expectedLocationId: team.locationId, name, email, password, role }) });
      setAdded({ name, email, created: result.created, signIn: `${window.location.origin}/auth/sign-in` });
      form.reset(); setPassword(""); setRole("STAFF");
    });
  }
  const changeRole = (person: TeamPerson, next: LocationRole) => perform(async () => {
    await inventoryRequest(`/api/team/${person.userId}`, { method: "PATCH", body: JSON.stringify({ expectedLocationId: team.locationId, role: next }) });
    setNotice(`${person.name ?? person.email} is now ${roles[next].name.toLowerCase()} here.`);
  });
  const remove = (person: TeamPerson) => perform(async () => {
    setRemoving(null);
    await inventoryRequest(`/api/team/${person.userId}`, { method: "DELETE", body: JSON.stringify({ expectedLocationId: team.locationId }) });
    setNotice(`${person.name ?? person.email} can no longer use ${team.locationName}.`);
  });

  const choices = team.assignable;
  return <div className={styles.layout}>
    <section className={styles.panel} aria-labelledby="team-people">
      <h2 id="team-people">People at {team.locationName}</h2>
      {notice && <p role="status" className={styles.notice}>{notice}</p>}
      {error && !added && <p role="alert" className={styles.error}>{error}</p>}
      <ul className={styles.people}>{team.people.map(person => <li key={person.userId} className={styles.person}>
        <span className={styles.initial} aria-hidden="true">{(person.name ?? person.email ?? "?").trim().charAt(0).toUpperCase()}</span>
        <div className={styles.who}>
          <strong>{person.name ?? "Name not set"}{person.you && <span className={styles.you}> (you)</span>}</strong>
          <span>{person.email ?? "Email unavailable"}</span>
          {!person.emailVerified && <small>Hasn’t signed in yet</small>}
        </div>
        {person.editable && choices.length > 1 && (person.role === "MANAGER" || person.role === "STAFF")
          ? <label className={styles.roleSelect}><span className="sr-only">Role for {person.name ?? person.email}</span>
            <select value={person.role} disabled={busy} onChange={event => void changeRole(person, event.target.value as LocationRole)}>
              {choices.map(option => <option key={option} value={option}>{roles[option].name}</option>)}
            </select></label>
          : <span className={styles.role} data-role={person.role}>{roleName(person)}{(person.role === "OWNER" || person.role === "ADMIN") && <small>Every restaurant</small>}</span>}
        {person.editable && <button type="button" className={styles.remove} disabled={busy} onClick={() => setRemoving(person)}>Remove</button>}
      </li>)}</ul>
      <p className={styles.footnote}>Owners and admins manage every restaurant in the organisation, so they aren’t changed here.</p>
    </section>

    <section className={styles.panel} aria-labelledby="team-add">
      {added ? <div className={styles.added} role="status">
        <h2 id="team-add">{added.created ? `${added.name} can sign in now` : `${added.name} is on the team`}</h2>
        {added.created ? <>
          <p>Give them the temporary password in person or by phone, not by email.</p>
          <ol className={styles.steps}>
            <li>Go to <strong>{added.signIn}</strong></li>
            <li>Sign in with <strong>{added.email}</strong> and the temporary password.</li>
            <li>Enter the code we email them, then choose their own password.</li>
          </ol>
        </> : <p>{added.email} already has a login, so they sign in with their own password. {team.locationName} appears the next time they sign in.</p>}
        <button type="button" className={styles.secondary} onClick={() => setAdded(null)}>Add someone else</button>
      </div> : <form onSubmit={add} aria-busy={busy}>
        <h2 id="team-add">Add someone</h2>
        <p className={styles.lede}>They’ll only see {team.locationName}.</p>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <fieldset className={styles.fields} disabled={busy}>
          <label className={styles.field}>Name<input name="name" required maxLength={100} autoComplete="off" aria-invalid={!!fields.name} /></label>
          <label className={styles.field}>Email<input name="email" type="email" required maxLength={254} autoComplete="off" aria-invalid={!!fields.email} />{fields.email && <small role="alert">{fields.email}</small>}</label>
          <fieldset className={styles.roles}>
            <legend>What they can do</legend>
            {choices.map(option => <label key={option} className={styles.roleChoice}>
              <input type="radio" name="role" value={option} checked={role === option} onChange={() => setRole(option)} />
              <span><strong>{roles[option].name}</strong><small>{roles[option].detail}</small></span>
            </label>)}
            {!choices.includes("MANAGER") && <p className={styles.hint}>Only an owner or admin can add a manager.</p>}
          </fieldset>
          <label className={styles.field}>Temporary password
            <span className={styles.password}>
              <input name="password" required minLength={PASSWORD_MIN} maxLength={PASSWORD_MAX} autoComplete="off" spellCheck={false} value={password} onChange={event => setPassword(event.target.value)} aria-invalid={!!fields.password} aria-describedby="team-password-hint" />
              <button type="button" className={styles.secondary} onClick={() => setPassword(suggestPassword())}><KeyRound size={16} aria-hidden="true" />Suggest</button>
            </span>
            <small id="team-password-hint">{fields.password ?? `At least ${PASSWORD_MIN} characters. They replace it when they first sign in. Ignored if they already have a login.`}</small>
          </label>
        </fieldset>
        <button type="submit" className={styles.button} disabled={busy || !choices.length}><UserPlus size={17} aria-hidden="true" />{busy ? "Adding…" : "Add to team"}</button>
      </form>}
    </section>

    <Dialog open={removing !== null} onClose={() => setRemoving(null)} id="team-remove" title={`Remove ${removing?.name ?? removing?.email ?? "this person"}?`}>
      <p className="app-dialog-description">They won’t be able to use {team.locationName} any more. Their counts and records stay. Their login isn’t deleted.</p>
      <div className={styles.dialogActions}>
        <button type="button" className={styles.secondary} onClick={() => setRemoving(null)}>Keep them</button>
        <button type="button" className={`${styles.button} ${styles.danger}`} onClick={() => removing && void remove(removing)}>Remove from team</button>
      </div>
    </Dialog>
  </div>;
}
