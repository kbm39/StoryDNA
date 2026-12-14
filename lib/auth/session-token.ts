/**
 * Signed session tokens. The cookie holds who is signed in (user id), the
 * user's session version (bumped by "sign out everywhere" and password
 * changes) and an expiry, signed with HMAC-SHA256 so it cannot be forged.
 * Pure functions, safe in the proxy and on the server.
 */

import { createHmac, timingSafeEqual } from "crypto";

export const SESSION_COOKIE = "gw_session";
export const SESSION_DAYS = 30;

export interface SessionPayload {
  uid: string;
  v: number;
  exp: number; // unix seconds
}

function b64url(s: string | Buffer): string {
  return Buffer.from(s).toString("base64url");
}

function sign(body: string, secret: string): string {
  return createHmac("sha256", secret).update(body).digest("base64url");
}

export function createSessionToken(payload: SessionPayload, secret: string): string {
  const body = b64url(JSON.stringify(payload));
  return `${body}.${sign(body, secret)}`;
}

/** Returns the payload when the signature is valid and the token has not expired. */
export function verifySessionToken(token: string | undefined | null, secret: string, now = Date.now()): SessionPayload | null {
  if (!token || !secret) return null;
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const body = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = sign(body, secret);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Partial<SessionPayload>;
    if (typeof p.uid !== "string" || typeof p.v !== "number" || typeof p.exp !== "number") return null;
    if (p.exp * 1000 <= now) return null;
    return { uid: p.uid, v: p.v, exp: p.exp };
  } catch {
    return null;
  }
}

export function newSessionPayload(uid: string, version: number, now = Date.now()): SessionPayload {
  return { uid, v: version, exp: Math.floor(now / 1000) + SESSION_DAYS * 24 * 60 * 60 };
}
