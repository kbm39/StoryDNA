import { findOpenInvite } from "@/lib/auth/users.ts";
import InviteForm from "./InviteForm";

export const dynamic = "force-dynamic";

export default async function InvitePage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  const invite = await findOpenInvite(token);
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-6 py-16">
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">Galleywright</h1>
      <p className="mb-6 text-sm text-black/55 dark:text-white/55">Create your author account.</p>
      <div className="rounded-xl border border-black/10 bg-paper p-6 shadow-sm dark:border-white/15 dark:bg-white/5">
        {invite ? (
          <InviteForm token={token} email={invite.email} />
        ) : (
          <p className="text-sm">
            This invite link is invalid, already used, or expired. Ask the person who invited you for a new one.
          </p>
        )}
      </div>
    </main>
  );
}
