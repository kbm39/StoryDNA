"use client";

import { useActionState } from "react";
import { login, type LoginState } from "./actions";

const initial: LoginState = {};
const field =
  "w-full rounded-md border border-black/15 bg-transparent px-3 py-2 text-sm outline-none focus:border-accent dark:border-white/20";

export default function LoginForm({ next, setup }: { next: string; setup: boolean }) {
  const [state, action, pending] = useActionState(login, initial);

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      {setup && (
        <p className="rounded-md bg-accent/10 px-3 py-2 text-sm">
          One-time setup: enter the email you want to sign in with and the site&rsquo;s current password. This
          creates your own account, and every book and series already on the site becomes yours.
        </p>
      )}
      {setup && (
        <div className="space-y-1">
          <label htmlFor="name" className="block text-sm font-medium">
            Your name
          </label>
          <input id="name" name="name" type="text" autoComplete="name" className={field} />
        </div>
      )}
      <div className="space-y-1">
        <label htmlFor="email" className="block text-sm font-medium">
          Email
        </label>
        <input id="email" name="email" type="email" autoComplete="email" autoFocus required className={field} />
      </div>
      <div className="space-y-1">
        <label htmlFor="password" className="block text-sm font-medium">
          {setup ? "Site's current password" : "Password"}
        </label>
        <input id="password" name="password" type="password" autoComplete="current-password" required className={field} />
      </div>
      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-60"
      >
        {pending ? "Signing in…" : setup ? "Create my account" : "Sign in"}
      </button>
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      {!setup && (
        <p className="text-center text-sm">
          <a href="/forgot" className="text-accent hover:underline">
            Forgot password?
          </a>
        </p>
      )}
    </form>
  );
}
