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
        <header className="sticky top-0 z-20 border-b border-ochre-edge bg-ochre text-foreground">
          <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-3">
            <Link
              href="/"
              className="font-serif text-xl font-medium tracking-tight text-foreground hover:underline underline-offset-4"
            >
              Galleywright
            </Link>
            <div className="flex items-center gap-4 text-sm">
              {user ? (
                <Link href="/" className="text-[#4a423b] hover:text-foreground hover:underline underline-offset-4">
                  All works
                </Link>
              ) : (
                <>
                  <a
                    href="mailto:kmartin@pandkpublications.com?subject=Galleywright%20invitation"
                    className="font-semibold text-foreground hover:underline underline-offset-4"
                  >
                    Request an invitation
                  </a>
                  <Link href="/login" className="text-[#4a423b] hover:text-foreground hover:underline underline-offset-4">
                    Sign in
                  </Link>
                </>
              )}
              {user && (
                <Link href="/account" className="text-[#4a423b] hover:text-foreground hover:underline underline-offset-4">
                  {user.name || user.email}
                </Link>
              )}
              {user && (
                <form action={logout}>
                  <button
                    type="submit"
                    className="text-[#4a423b] hover:text-foreground hover:underline underline-offset-4"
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
