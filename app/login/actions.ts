"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentUser, requireUser, sessionSecret } from "@/lib/auth/dal.ts";
import { createSessionToken, newSessionPayload, SESSION_COOKIE, SESSION_DAYS } from "@/lib/auth/session-token.ts";
import {
  bumpSessionVersion,
  checkLegacyPassword,
  checkPassword,
  claimSiteAsOwner,
  countUsers,
  createInvite,
  createUser,
  findOpenInvite,
  findUserByEmail,
  findUserById,
  findUserByResetToken,
  isLocked,
  issueResetToken,
  LOCK_MINUTES,
  markInviteUsed,
  normalizeEmail,
  passwordProblem,
  recordFailedLogin,
  recordGoodLogin,
  revokeInvite,
  setUserPassword,
  validEmail,
} from "@/lib/auth/users.ts";
import { sendResetEmail } from "@/lib/email";

export interface LoginState {
  error?: string;
}
export interface ResetRequestState {
  ok?: boolean;
  error?: string;
  message?: string;
}
export interface ResetState {
  error?: string;
}
export interface FormState {
  ok?: boolean;
  error?: string;
  message?: string;
  link?: string;
}

const WRONG = "That email and password don't match an account.";

function safeNext(next: unknown): string {
  if (typeof next === "string" && next.startsWith("/") && !next.startsWith("//")) return next;
  return "/";
}

async function originFromRequest(): Promise<string> {
  if (process.env.APP_BASE_URL) return process.env.APP_BASE_URL.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const proto = h.get("x-forwarded-proto") ?? "https";
  return `${proto}://${host}`;
}

async function startSession(userId: string, version: number): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, createSessionToken(newSessionPayload(userId, version), sessionSecret()), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
  // The old shared-password cookie is no longer used.
  store.delete("ms_session");
}

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  if (!sessionSecret()) return { error: "Sign-in isn't configured. Set APP_SESSION_SECRET on the server." };
  const email = normalizeEmail(formData.get("email"));
  const password = String(formData.get("password") ?? "");
  const next = safeNext(formData.get("next"));
  if (!validEmail(email) || !password) return { error: WRONG };

  // First sign-in ever: the old shared site password creates the owner account,
  // which takes every existing book and series.
  if ((await countUsers()) === 0) {
    if (!(await checkLegacyPassword(password))) {
      return { error: "Setting up the first account: use the site's current password." };
    }
    const name = String(formData.get("name") ?? "").trim() || null;
    const owner = await claimSiteAsOwner(email, password, name);
    await startSession(owner.id, owner.session_version);
    redirect("/account?welcome=1");
  }

  const user = await findUserByEmail(email);
  if (!user) return { error: WRONG };
  if (isLocked(user)) {
    return { error: `Too many wrong passwords. This account is locked for up to ${LOCK_MINUTES} minutes; try again later or reset your password.` };
  }
  if (!checkPassword(user, password)) {
    await recordFailedLogin(user);
    return { error: WRONG };
  }
  await recordGoodLogin(user);
  await startSession(user.id, user.session_version);
  redirect(next);
}

export async function logout(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  store.delete("ms_session");
  redirect("/login");
}

/** Sign out on every device, including this one. */
export async function logoutEverywhere(): Promise<void> {
  const current = await requireUser();
  const user = await findUserById(current.id);
  if (user) await bumpSessionVersion(user);
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  redirect("/login");
}

/** "Forgot password": email a one-time link to the account's own address. */
export async function requestReset(_prev: ResetRequestState, formData: FormData): Promise<ResetRequestState> {
  const email = normalizeEmail(formData.get("email"));
  const generic = { ok: true, message: "If an account uses that email, a reset link is on its way. It expires in 1 hour." };
  if (!validEmail(email)) return { error: "Enter the email you sign in with." };
  const user = await findUserByEmail(email);
  if (!user) return generic;
  try {
    const token = await issueResetToken(user);
    await sendResetEmail(user.email, `${await originFromRequest()}/reset?token=${token}`);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not send the reset email." };
  }
  return generic;
}

/** Set a new password from a valid reset link; signs the author out everywhere else. */
export async function resetPassword(_prev: ResetState, formData: FormData): Promise<ResetState> {
  const token = String(formData.get("token") ?? "");
  const pw = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  const problem = passwordProblem(pw);
  if (problem) return { error: problem };
  if (pw !== confirm) return { error: "The passwords don't match." };
  const user = await findUserByResetToken(token);
  if (!user) return { error: "This reset link is invalid or has expired. Request a new one." };
  await setUserPassword(user, pw);
  redirect("/login?reset=1");
}

/** Change password while signed in; other devices are signed out. */
export async function changePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const current = await requireUser();
  const user = await findUserById(current.id);
  if (!user) return { error: "Sign in again." };
  const oldPw = String(formData.get("current") ?? "");
  const pw = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (!checkPassword(user, oldPw)) return { error: "Your current password isn't right." };
  const problem = passwordProblem(pw);
  if (problem) return { error: problem };
  if (pw !== confirm) return { error: "The new passwords don't match." };
  const version = await setUserPassword(user, pw);
  await startSession(user.id, version);
  return { ok: true, message: "Password changed. Any other device you were signed in on has been signed out." };
}

/** Owner only: make a one-time invite link for another author. */
export async function inviteAuthor(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!user.is_admin) return { error: "Only the site owner can invite authors." };
  const raw = normalizeEmail(formData.get("email"));
  const email = raw && validEmail(raw) ? raw : null;
  if (raw && !email) return { error: "That email doesn't look right. Leave it blank to invite without one." };
  if (email && (await findUserByEmail(email))) return { error: "That email already has an account." };
  const token = await createInvite(user.id, email);
  return {
    ok: true,
    link: `${await originFromRequest()}/invite?token=${token}`,
    message: "Send this link to the author. It works once and expires in 14 days.",
  };
}

export async function cancelInvite(inviteId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireUser();
  if (!user.is_admin) return { ok: false, error: "Only the site owner can manage invites." };
  await revokeInvite(inviteId, user.id);
  return { ok: true };
}

/** Accept an invite: create the account and sign in. */
export async function acceptInvite(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!sessionSecret()) return { error: "Sign-in isn't configured." };
  const token = String(formData.get("token") ?? "");
  const invite = await findOpenInvite(token);
  if (!invite) return { error: "This invite link is invalid, already used, or expired. Ask for a new one." };
  const email = normalizeEmail(invite.email ?? formData.get("email"));
  const name = String(formData.get("name") ?? "").trim() || null;
  const pw = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (!validEmail(email)) return { error: "Enter a valid email." };
  const problem = passwordProblem(pw);
  if (problem) return { error: problem };
  if (pw !== confirm) return { error: "The passwords don't match." };
  let user;
  try {
    user = await createUser(email, pw, name);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not create the account." };
  }
  await markInviteUsed(invite.id, user.id);
  await startSession(user.id, user.session_version);
  redirect("/");
}

/** Whether the site has no accounts yet (the login page then explains the one-time setup). */
export async function isFirstSetup(): Promise<boolean> {
  try {
    return (await countUsers()) === 0;
  } catch {
    return false;
  }
}

export async function whoAmI(): Promise<{ email: string; name: string | null; is_admin: boolean } | null> {
  const user = await getCurrentUser();
  return user ? { email: user.email, name: user.name, is_admin: user.is_admin } : null;
}
