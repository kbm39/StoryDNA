"use client";

import { useActionState } from "react";
import { acceptInvite, type FormState } from "@/app/login/actions";

const field =
  "w-full rounded-md border border-black/15 bg-transparent px-3 py-2 text-sm outline-none focus:border-accent dark:border-white/20";

export default function InviteForm({ token, email }: { token: string; email: string | null }) {
  const [state, action, pending] = useActionState(acceptInvite, {} as FormState);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <div className="space-y-1">
        <label htmlFor="name" className="block text-sm font-medium">
          Your name
        </label>
        <input id="name" name="name" type="text" autoComplete="name" className={field} />
      </div>
      <div className="space-y-1">
        <label htmlFor="email" className="block text-sm font-medium">
          Email
        </label>
        {email ? (
          <p className="text-sm">{email}</p>
        ) : (
          <input id="email" name="email" type="email" autoComplete="email" required className={field} />
        )}
      </div>
      <div className="space-y-1">
        <label htmlFor="password" className="block text-sm font-medium">
          Choose a password (at least 10 characters)
        </label>
        <input id="password" name="password" type="password" autoComplete="new-password" minLength={10} required className={field} />
      </div>
      <div className="space-y-1">
        <label htmlFor="confirm" className="block text-sm font-medium">
          Confirm password
        </label>
        <input id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={10} required className={field} />
      </div>
      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-60"
      >
        {pending ? "Creating…" : "Create my account"}
      </button>
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
    </form>
  );
}
