import LoginForm from "./LoginForm";
import { isFirstSetup } from "./actions";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reset?: string }>;
}) {
  const { next, reset } = await searchParams;
  const setup = await isFirstSetup();

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-6 py-16">
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">Galleywright</h1>
      <p className="mb-6 text-sm text-black/55 dark:text-white/55">
        {setup ? "Set up your account to continue." : "Sign in with your email and password."}
      </p>
      {reset && (
        <p className="mb-4 rounded-md bg-green-50 px-3 py-2 text-sm text-green-700 dark:bg-green-500/10 dark:text-green-300">
          Password updated. Sign in with your new password.
        </p>
      )}
      <div className="rounded-xl border border-black/10 bg-paper p-6 shadow-sm dark:border-white/15 dark:bg-white/5">
        <LoginForm next={next ?? "/"} setup={setup} />
      </div>
      <p className="mt-4 text-sm text-black/55">
        New here?{" "}
        <a href="/welcome" className="text-accent underline">
          See what Galleywright is
        </a>
        .
      </p>
    </main>
  );
}
