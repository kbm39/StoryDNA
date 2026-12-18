import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth/session-token.ts";

/**
 * Optimistic check on every page: a valid, unexpired, signed session cookie,
 * or a redirect to sign in. The real ownership checks run next to the data
 * (lib/auth/dal.ts); this only keeps signed-out visitors off the pages.
 */
export function proxy(req: NextRequest) {
  const secret = process.env.APP_SESSION_SECRET;
  // Auth is opt-in for local development: with no secret set the app is open.
  if (!secret) return NextResponse.next();

  if (verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value, secret)) return NextResponse.next();

  const url = req.nextUrl.clone();
  // A signed-out visitor to the front door sees what Galleywright is first.
  if (req.nextUrl.pathname === "/") {
    url.pathname = "/welcome";
    url.search = "";
    return NextResponse.redirect(url);
  }
  url.pathname = "/login";
  url.search = "";
  url.searchParams.set("next", req.nextUrl.pathname + req.nextUrl.search);
  return NextResponse.redirect(url);
}

// Everything except the sign-in pages, Next internals and static files.
export const config = {
  matcher: ["/((?!login|forgot|reset|invite|welcome|privacy|_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
