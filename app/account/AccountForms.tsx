"use client";

import { useActionState, useState } from "react";
import {
  cancelInvite,
  changePassword,
  inviteAuthor,
  logoutEverywhere,
  type FormState,
} from "@/app/login/actions";
import type { InviteRow } from "@/lib/auth/users.ts";

const field =
  "w-full rounded-md border border-black/15 bg-transparent px-3 py-2 text-sm outline-none focus:border-accent dark:border-white/20";
const button =
  "rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-60";

function when(iso: string | null): string {
  return iso ? new Date(iso).toLocaleDateString("en-US", { dateStyle: "medium" }) : "never";
}

export default function AccountForms({
  isAdmin,
  invites,
  users,
}: {
  isAdmin: boolean;
  invites: InviteRow[];
  users: Array<{ id: string; email: string; name: string | null; is_admin: boolean; last_login_at: string | null }>;
}) {
  const [pw, pwAction, pwPending] = useActionState(changePassword, {} as FormState);
  const [inv, invAction, invPending] = useActionState(inviteAuthor, {} as FormState);
  const [openInvites, setOpenInvites] = useState(invites.filter((i) => !i.used_at));
  const [copied, setCopied] = useState(false);

  return (
    <div className="space-y-8">
      <section className="rounded-lg border border-black/10 p-4">
        <h2 className="mb-3 font-semibold">Change password</h2>
        <form action={pwAction} className="space-y-3">
          <input name="current" type="password" autoComplete="current-password" placeholder="Current password" required className={field} />
          <input name="password" type="password" autoComplete="new-password" placeholder="New password (at least 10 characters)" minLength={10} required className={field} />
          <input name="confirm" type="password" autoComplete="new-password" placeholder="Confirm new password" minLength={10} required className={field} />
          <button type="submit" disabled={pwPending} className={button}>
            {pwPending ? "Saving…" : "Change password"}
          </button>
          {pw.message && <p className="text-sm text-green-700">{pw.message}</p>}
          {pw.error && <p className="text-sm text-red-600">{pw.error}</p>}
        </form>
      </section>

      <section className="rounded-lg border border-black/10 p-4">
        <h2 className="mb-1 font-semibold">Signed in elsewhere?</h2>
        <p className="mb-3 text-sm text-black/60">Signs you out on every device and browser, including this one.</p>
        <form action={logoutEverywhere}>
          <button type="submit" className="rounded-md border border-black/20 px-3 py-1.5 text-sm">
            Sign out everywhere
          </button>
        </form>
      </section>

      {isAdmin && (
        <section className="rounded-lg border border-black/10 p-4">
          <h2 className="mb-1 font-semibold">Invite an author</h2>
          <p className="mb-3 text-sm text-black/60">
            Only invited people can create an account. Each author sees only their own books. Their expert runs
            are charged to this site&rsquo;s AI account.
          </p>
          <form action={invAction} className="flex flex-wrap items-center gap-2">
            <input name="email" type="email" placeholder="Their email (optional)" className={`${field} max-w-xs`} />
            <button type="submit" disabled={invPending} className={button}>
              {invPending ? "Making link…" : "Make invite link"}
            </button>
          </form>
          {inv.error && <p className="mt-2 text-sm text-red-600">{inv.error}</p>}
          {inv.link && (
            <div className="mt-3 rounded-md bg-accent/10 p-3 text-sm">
              <p className="mb-1">{inv.message}</p>
              <p className="break-all font-mono text-xs">{inv.link}</p>
              <button
                type="button"
                className="mt-2 underline"
                onClick={() => {
                  void navigator.clipboard.writeText(inv.link!).then(() => setCopied(true));
                }}
              >
                {copied ? "Copied" : "Copy link"}
              </button>
            </div>
          )}

          {openInvites.length > 0 && (
            <div className="mt-4">
              <h3 className="mb-1 text-sm font-medium">Open invites</h3>
              <ul className="space-y-1 text-sm">
                {openInvites.map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-2">
                    <span>
                      {i.email ?? "No email set"}, expires {when(i.expires_at)}
                    </span>
                    <button
                      type="button"
                      className="text-black/55 underline"
                      onClick={async () => {
                        const res = await cancelInvite(i.id);
                        if (res.ok) setOpenInvites((list) => list.filter((x) => x.id !== i.id));
                      }}
                    >
                      Cancel
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-4">
            <h3 className="mb-1 text-sm font-medium">Authors with accounts</h3>
            <ul className="space-y-1 text-sm">
              {users.map((u) => (
                <li key={u.id}>
                  {u.name ? `${u.name}, ` : ""}
                  {u.email}
                  {u.is_admin ? " (site owner)" : ""}
                  <span className="text-black/50">, last signed in {when(u.last_login_at)}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </div>
  );
}
