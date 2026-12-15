import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono, Newsreader } from "next/font/google";
import { logout } from "@/app/login/actions";
import { getCurrentUser } from "@/lib/auth/dal.ts";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
  style: ["normal", "italic"],
});

export const metadata: Metadata = {
  title: "Galleywright",
  description: "Review and revise novel manuscripts",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await getCurrentUser();

  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${newsreader.variable} h-full antialiased`}
    >
      {/* suppressHydrationWarning: browser extensions (e.g. Grammarly) inject
          data-* attributes onto <body> before React hydrates, which would
          otherwise trip a harmless hydration mismatch warning. */}
      <body className="flex min-h-full flex-col" suppressHydrationWarning>
        <header className="sticky top-0 z-20 border-b border-rule bg-paper/90 backdrop-blur">
          <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-3">
            <Link
              href="/"
              className="font-serif text-xl font-medium tracking-tight hover:text-accent"
            >
              Galleywright
            </Link>
            <div className="flex items-center gap-4 text-sm">
              {user ? (
                <Link href="/" className="text-black/55 hover:text-accent dark:text-white/55">
                  All works
                </Link>
              ) : (
                <>
                  <Link href="/welcome" className="text-black/55 hover:text-accent">
                    What is Galleywright?
                  </Link>
                  <Link href="/login" className="text-black/55 hover:text-accent">
                    Sign in
                  </Link>
                </>
              )}
              {user && (
                <Link href="/account" className="text-black/55 hover:text-accent dark:text-white/55">
                  {user.name || user.email}
                </Link>
              )}
              {user && (
                <form action={logout}>
                  <button
                    type="submit"
                    className="text-black/55 hover:text-accent dark:text-white/55"
                  >
                    Log out
                  </button>
                </form>
              )}
            </div>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
