import "server-only";

/**
 * Data access layer for accounts. Every page, action and download that reads
 * or changes an author's work calls one of these checks first, next to the
 * data, as the Next.js authentication guide recommends. The proxy's cookie
 * check is only the first, optimistic line.
 *
 * Ownership: manuscripts and series carry owner_id. Everything else belongs
 * to a manuscript (manuscript_id) or a series (series_id), so checking that
 * parent covers it.
 */

import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { SESSION_COOKIE, verifySessionToken } from "./session-token.ts";

export interface CurrentUser {
  id: string;
  email: string;
  name: string | null;
  is_admin: boolean;
}

/** Thrown when the signed-in author may not see a record. The message never says whether it exists. */
export class AccessDenied extends Error {
  constructor() {
    super("Not found.");
    this.name = "AccessDenied";
  }
}

export function sessionSecret(): string {
  return process.env.APP_SESSION_SECRET ?? "";
}

/** The signed-in author, or null. Checked against the database once per request. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const store = await cookies();
  const payload = verifySessionToken(store.get(SESSION_COOKIE)?.value, sessionSecret());
  if (!payload) return null;
  const { data } = await getSupabaseAdmin()
    .from("app_users")
    .select("id, email, name, is_admin, session_version")
    .eq("id", payload.uid)
    .maybeSingle();
  const row = data as (CurrentUser & { session_version: number }) | null;
  if (!row || row.session_version !== payload.v) return null;
  return { id: row.id, email: row.email, name: row.name, is_admin: row.is_admin };
});

/** For actions: the signed-in author, or an error. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new AccessDenied();
  return user;
}

/** For pages: the signed-in author, or a redirect to sign in. */
export async function requireUserForPage(next = "/"): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  return user;
}

const ownerOfManuscript = cache(async (manuscriptId: string): Promise<string | null | undefined> => {
  if (!manuscriptId) return undefined;
  const { data } = await getSupabaseAdmin().from("manuscripts").select("owner_id").eq("id", manuscriptId).maybeSingle();
  return data ? ((data as { owner_id: string | null }).owner_id ?? null) : undefined;
});

const ownerOfSeries = cache(async (seriesId: string): Promise<string | null | undefined> => {
  if (!seriesId) return undefined;
  const { data } = await getSupabaseAdmin().from("series").select("owner_id").eq("id", seriesId).maybeSingle();
  return data ? ((data as { owner_id: string | null }).owner_id ?? null) : undefined;
});

/** Throws unless the signed-in author owns this manuscript. */
export async function assertManuscriptAccess(manuscriptId: string | null | undefined): Promise<CurrentUser> {
  const user = await requireUser();
  const owner = await ownerOfManuscript(String(manuscriptId ?? ""));
  if (!owner || owner !== user.id) throw new AccessDenied();
  return user;
}

/** Throws unless the signed-in author owns this series. */
export async function assertSeriesAccess(seriesId: string | null | undefined): Promise<CurrentUser> {
  const user = await requireUser();
  const owner = await ownerOfSeries(String(seriesId ?? ""));
  if (!owner || owner !== user.id) throw new AccessDenied();
  return user;
}

/** For pages and downloads: 404 unless the signed-in author owns this manuscript. */
export async function manuscriptPageAccess(manuscriptId: string): Promise<CurrentUser> {
  const user = await requireUserForPage(`/manuscripts/${manuscriptId}`);
  const owner = await ownerOfManuscript(manuscriptId);
  if (!owner || owner !== user.id) notFound();
  return user;
}

export async function seriesPageAccess(seriesId: string): Promise<CurrentUser> {
  const user = await requireUserForPage(`/series/${seriesId}`);
  const owner = await ownerOfSeries(seriesId);
  if (!owner || owner !== user.id) notFound();
  return user;
}

/** For route handlers: a 404 response when the author may not see the manuscript, else null. */
export async function manuscriptRouteDenied(manuscriptId: string): Promise<Response | null> {
  const user = await getCurrentUser();
  if (!user) return new Response("Sign in first.", { status: 401 });
  const owner = await ownerOfManuscript(manuscriptId);
  if (!owner || owner !== user.id) return new Response("Not found", { status: 404 });
  return null;
}

export async function seriesRouteDenied(seriesId: string): Promise<Response | null> {
  const user = await getCurrentUser();
  if (!user) return new Response("Sign in first.", { status: 401 });
  const owner = await ownerOfSeries(seriesId);
  if (!owner || owner !== user.id) return new Response("Not found", { status: 404 });
  return null;
}

/**
 * Throws unless the row belongs to something the author owns. The row is
 * looked up by id and its parent column (manuscript_id by default, or
 * series_id) is checked. Rows with both columns pass if either parent is owned.
 */
export async function assertRowAccess(
  table: string,
  id: string | null | undefined,
  parent: "manuscript_id" | "series_id" | "both" = "manuscript_id",
): Promise<CurrentUser> {
  const user = await requireUser();
  if (!id) throw new AccessDenied();
  const cols = parent === "both" ? "manuscript_id, series_id" : parent;
  const { data } = await getSupabaseAdmin().from(table).select(cols).eq("id", id).maybeSingle();
  if (!data) throw new AccessDenied();
  const row = data as unknown as { manuscript_id?: string | null; series_id?: string | null };
  const viaManuscript = row.manuscript_id ? (await ownerOfManuscript(row.manuscript_id)) === user.id : false;
  const viaSeries = row.series_id ? (await ownerOfSeries(row.series_id)) === user.id : false;
  if (!viaManuscript && !viaSeries) throw new AccessDenied();
  return user;
}

/** A suggestion belongs to an issue or an editorial comment, which belong to a manuscript. */
export async function assertSuggestionAccess(suggestionId: string | null | undefined): Promise<CurrentUser> {
  const user = await requireUser();
  if (!suggestionId) throw new AccessDenied();
  const { data } = await getSupabaseAdmin().from("suggestions").select("issue_id, comment_id").eq("id", suggestionId).maybeSingle();
  const row = data as { issue_id: string | null; comment_id: string | null } | null;
  if (!row) throw new AccessDenied();
  if (row.issue_id) return assertRowAccess("issues", row.issue_id);
  if (row.comment_id) return assertRowAccess("editorial_comments", row.comment_id);
  throw new AccessDenied();
}

/** For route handlers: a 404 response unless the row belongs to something the author owns, else null. */
export async function rowRouteDenied(
  table: string,
  id: string,
  parent: "manuscript_id" | "series_id" | "both" = "manuscript_id",
): Promise<Response | null> {
  if (!(await getCurrentUser())) return new Response("Sign in first.", { status: 401 });
  try {
    await assertRowAccess(table, id, parent);
    return null;
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
