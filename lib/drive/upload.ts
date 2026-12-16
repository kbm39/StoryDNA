/**
 * Save finished versions to the author's Google Drive.
 *
 * Set up once, in the deployment's environment:
 *   GOOGLE_DRIVE_CLIENT_ID, GOOGLE_DRIVE_CLIENT_SECRET  an OAuth client (Web or Desktop)
 *   GOOGLE_DRIVE_REFRESH_TOKEN                         a refresh token for the author's account
 *                                                      with the drive.file scope
 *   GOOGLE_DRIVE_FOLDER_ID                             the folder to save into
 * With any of these missing, uploads are skipped and the pass says so.
 *
 * Uses Drive's REST API directly (no SDK). Never throws: a failed upload is
 * reported, and the version is already saved in Galleywright either way.
 */

export type DriveResult =
  | { status: "not_set_up" }
  | { status: "saved"; files: Array<{ name: string; link: string }> }
  | { status: "failed"; error: string };

export interface DriveFile {
  name: string;
  mime: string;
  body: Buffer;
}

export function driveConfig(env: Record<string, string | undefined> = process.env): {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  folderId: string;
} | null {
  const clientId = env.GOOGLE_DRIVE_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_DRIVE_CLIENT_SECRET?.trim();
  const refreshToken = env.GOOGLE_DRIVE_REFRESH_TOKEN?.trim();
  const folderId = env.GOOGLE_DRIVE_FOLDER_ID?.trim();
  if (!clientId || !clientSecret || !refreshToken || !folderId) return null;
  return { clientId, clientSecret, refreshToken, folderId };
}

/** Build a multipart/related body for one Drive upload. */
export function multipartBody(meta: Record<string, unknown>, file: DriveFile, boundary: string): Buffer {
  const head =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n` +
    `--${boundary}\r\nContent-Type: ${file.mime}\r\n\r\n`;
  return Buffer.concat([Buffer.from(head, "utf8"), file.body, Buffer.from(`\r\n--${boundary}--`, "utf8")]);
}

export async function uploadToDrive(
  files: DriveFile[],
  fetchImpl: typeof fetch = fetch,
  env: Record<string, string | undefined> = process.env,
): Promise<DriveResult> {
  const cfg = driveConfig(env);
  if (!cfg) return { status: "not_set_up" };
  try {
    const tok = await fetchImpl("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        refresh_token: cfg.refreshToken,
        grant_type: "refresh_token",
      }).toString(),
    });
    if (!tok.ok) return { status: "failed", error: `Google sign-in failed (${tok.status}). The refresh token may have expired.` };
    const accessToken = ((await tok.json()) as { access_token?: string }).access_token;
    if (!accessToken) return { status: "failed", error: "Google did not return an access token." };

    const saved: Array<{ name: string; link: string }> = [];
    for (const f of files) {
      const boundary = `gw${Math.random().toString(36).slice(2)}`;
      const res = await fetchImpl(
        "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink",
        {
          method: "POST",
          headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": `multipart/related; boundary=${boundary}` },
          body: new Uint8Array(multipartBody({ name: f.name, parents: [cfg.folderId] }, f, boundary)),
        },
      );
      if (!res.ok) return { status: "failed", error: `Drive refused ${f.name} (${res.status}).` };
      const j = (await res.json()) as { name?: string; webViewLink?: string };
      saved.push({ name: j.name ?? f.name, link: j.webViewLink ?? "" });
    }
    return { status: "saved", files: saved };
  } catch (e) {
    return { status: "failed", error: e instanceof Error ? e.message : "Drive upload failed." };
  }
}
