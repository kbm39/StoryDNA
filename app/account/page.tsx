import { requireUserForPage } from "@/lib/auth/dal.ts";
import { listInvites, listUsers } from "@/lib/auth/users.ts";
import AccountForms from "./AccountForms";

export const dynamic = "force-dynamic";

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const user = await requireUserForPage("/account");
  const { welcome } = await searchParams;
  const [invites, users] = user.is_admin ? await Promise.all([listInvites(user.id), listUsers()]) : [[], []];

  return (
    <main className="mx-auto w-full max-w-2xl px-6 py-10">
      <h1 className="mb-1 font-serif text-2xl">Your account</h1>
      <p className="mb-6 text-sm text-black/60">
        Signed in as {user.name ? `${user.name} (${user.email})` : user.email}. You see only your own books and series.
      </p>
      {welcome && (
        <p className="mb-6 rounded-md bg-accent/10 px-3 py-2 text-sm">
          Your account is set up and every existing book and series is now yours. The old shared password still
          works as your password for now; change it below to one only you know, at least 10 characters.
        </p>
      )}
      <AccountForms
        isAdmin={user.is_admin}
        invites={invites.map((i) => ({ ...i }))}
        users={users.map((u) => ({ id: u.id, email: u.email, name: u.name, is_admin: u.is_admin, last_login_at: u.last_login_at }))}
      />
    </main>
  );
}
