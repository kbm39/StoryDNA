import "server-only";

import { randomBytes, timingSafeEqual } from "crypto";
import { getAuthRow, hashPassword, tokenHash, verifyPassword } from "@/lib/auth-db";
import { getSupabaseAdmin } from "@/lib/supabase/server";

export const MAX_FAILED_ATTEMPTS = 5;
export const LOCK_MINUTES = 15;
export const MIN_PASSWORD_LENGTH = 10;
export const INVITE_DAYS = 14;

export interface UserRow {
  id: string;
  email: string;
  name: string | null;
  password_hash: string;
  is_admin: boolean;
  session_version: number;
  failed_attempts: number;
  locked_until: string | null;
  reset_token_hash: string | null;
  reset_expires_at: string | null;
}

const USER_COLS =
  "id, email, name, password_hash, is_admin, session_version, failed_attempts, locked_until, reset_token_hash, reset_expires_at";

export function normalizeEmail(email: unknown): string {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

export function validEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;
}

export function passwordProblem(pw: string): string | null {
  if (pw.length < MIN_PASSWORD_LENGTH) return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (pw.length > 200) return "That password is too long.";
  return null;
}

export async function countUsers(): Promise<number> {
  const { count, error } = await getSupabaseAdmin().from("app_users").select("id", { count: "exact", head: true });
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export async function findUserByEmail(email: string): Promise<UserRow | null> {
  const { data } = await getSupabaseAdmin().from("app_users").select(USER_COLS).eq("email", normalizeEmail(email)).maybeSingle();
  return (data as UserRow | null) ?? null;
}

export async function findUserById(id: string): Promise<UserRow | null> {
  const { data } = await getSupabaseAdmin().from("app_users").select(USER_COLS).eq("id", id).maybeSingle();
  return (data as UserRow | null) ?? null;
}

export function isLocked(user: Pick<UserRow, "locked_until">, now = Date.now()): boolean {
  return Boolean(user.locked_until && new Date(user.locked_until).getTime() > now);
}

/** Record a wrong password; lock the account for a while after too many in a row. */
export async function recordFailedLogin(user: UserRow): Promise<void> {
  const attempts = user.failed_attempts + 1;
  const lock = attempts >= MAX_FAILED_ATTEMPTS ? new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString() : null;
  await getSupabaseAdmin()
    .from("app_users")
    .update({ failed_attempts: lock ? 0 : attempts, locked_until: lock })
    .eq("id", user.id);
}

export async function recordGoodLogin(user: UserRow): Promise<void> {
  await getSupabaseAdmin()
    .from("app_users")
    .update({ failed_attempts: 0, locked_until: null, last_login_at: new Date().toISOString() })
    .eq("id", user.id);
}

export function checkPassword(user: UserRow, password: string): boolean {
  return verifyPassword(password, user.password_hash);
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** The old shared site password (database hash, or the APP_PASSWORD setting). */
export async function checkLegacyPassword(password: string): Promise<boolean> {
  const row = await getAuthRow();
  if (row?.password_hash) return verifyPassword(password, row.password_hash);
  if (process.env.APP_PASSWORD) return safeEqual(password, process.env.APP_PASSWORD);
  return false;
}

/**
 * First sign-in only: create the owner account from the old shared password
 * and give it every existing book, series and the author profile.
 */
export async function claimSiteAsOwner(email: string, password: string, name: string | null): Promise<UserRow> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("app_users")
    .insert({ email, name, password_hash: hashPassword(password), is_admin: true })
    .select(USER_COLS)
    .single();
  if (error) throw new Error(error.message);
  const user = data as UserRow;
  await supabase.from("manuscripts").update({ owner_id: user.id }).is("owner_id", null);
  await supabase.from("series").update({ owner_id: user.id }).is("owner_id", null);
  // The single shared author profile becomes this author's profile.
  await supabase.from("author_profile").update({ id: user.id }).eq("id", "default");
  return user;
}

export async function createUser(email: string, password: string, name: string | null): Promise<UserRow> {
  const { data, error } = await getSupabaseAdmin()
    .from("app_users")
    .insert({ email, name, password_hash: hashPassword(password) })
    .select(USER_COLS)
    .single();
  if (error) throw new Error(error.message.includes("app_users_email_lower_idx") ? "An account with that email already exists." : error.message);
  return data as UserRow;
}

/** New password; also signs the author out everywhere else. */
export async function setUserPassword(user: Pick<UserRow, "id" | "session_version">, password: string): Promise<number> {
  const version = user.session_version + 1;
  const { error } = await getSupabaseAdmin()
    .from("app_users")
    .update({
      password_hash: hashPassword(password),
      session_version: version,
      reset_token_hash: null,
      reset_expires_at: null,
      failed_attempts: 0,
      locked_until: null,
    })
    .eq("id", user.id);
  if (error) throw new Error(error.message);
  return version;
}

export async function bumpSessionVersion(user: Pick<UserRow, "id" | "session_version">): Promise<number> {
  const version = user.session_version + 1;
  await getSupabaseAdmin().from("app_users").update({ session_version: version }).eq("id", user.id);
  return version;
}

export async function issueResetToken(user: UserRow): Promise<string> {
  const token = randomBytes(32).toString("hex");
  await getSupabaseAdmin()
    .from("app_users")
    .update({ reset_token_hash: tokenHash(token), reset_expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString() })
    .eq("id", user.id);
  return token;
}

export async function findUserByResetToken(token: string): Promise<UserRow | null> {
  if (!token) return null;
  const { data } = await getSupabaseAdmin().from("app_users").select(USER_COLS).eq("reset_token_hash", tokenHash(token)).maybeSingle();
  const user = (data as UserRow | null) ?? null;
  if (!user?.reset_expires_at || new Date(user.reset_expires_at).getTime() < Date.now()) return null;
  return user;
}

// ---------------------------------------------------------------------------
// Invites

export interface InviteRow {
  id: string;
  email: string | null;
  created_at: string;
  expires_at: string;
  used_at: string | null;
}

export async function createInvite(invitedBy: string, email: string | null): Promise<string> {
  const token = randomBytes(24).toString("base64url");
  const { error } = await getSupabaseAdmin()
    .from("app_invites")
    .insert({
      token_hash: tokenHash(token),
      email,
      invited_by: invitedBy,
      expires_at: new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000).toISOString(),
    });
  if (error) throw new Error(error.message);
  return token;
}

export async function findOpenInvite(token: string): Promise<(InviteRow & { token_hash: string }) | null> {
  if (!token) return null;
  const { data } = await getSupabaseAdmin()
    .from("app_invites")
    .select("id, email, created_at, expires_at, used_at, token_hash")
    .eq("token_hash", tokenHash(token))
    .maybeSingle();
  const invite = data as (InviteRow & { token_hash: string }) | null;
  if (!invite || invite.used_at || new Date(invite.expires_at).getTime() < Date.now()) return null;
  return invite;
}

export async function markInviteUsed(inviteId: string, userId: string): Promise<void> {
  await getSupabaseAdmin().from("app_invites").update({ used_at: new Date().toISOString(), used_by: userId }).eq("id", inviteId);
}

export async function listInvites(invitedBy: string): Promise<InviteRow[]> {
  const { data } = await getSupabaseAdmin()
    .from("app_invites")
    .select("id, email, created_at, expires_at, used_at")
    .eq("invited_by", invitedBy)
    .order("created_at", { ascending: false })
    .limit(50);
  return (data ?? []) as InviteRow[];
}

export async function revokeInvite(inviteId: string, invitedBy: string): Promise<void> {
  await getSupabaseAdmin().from("app_invites").delete().eq("id", inviteId).eq("invited_by", invitedBy).is("used_at", null);
}

export async function listUsers(): Promise<Array<Pick<UserRow, "id" | "email" | "name" | "is_admin"> & { created_at: string; last_login_at: string | null }>> {
  const { data } = await getSupabaseAdmin()
    .from("app_users")
    .select("id, email, name, is_admin, created_at, last_login_at")
    .order("created_at", { ascending: true });
  return (data ?? []) as Array<Pick<UserRow, "id" | "email" | "name" | "is_admin"> & { created_at: string; last_login_at: string | null }>;
}
