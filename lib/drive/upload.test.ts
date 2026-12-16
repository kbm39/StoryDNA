import { test } from "node:test";
import assert from "node:assert/strict";
import { driveConfig, multipartBody, uploadToDrive } from "./upload.ts";

const ENV = { GOOGLE_DRIVE_CLIENT_ID: "id", GOOGLE_DRIVE_CLIENT_SECRET: "s", GOOGLE_DRIVE_REFRESH_TOKEN: "r", GOOGLE_DRIVE_FOLDER_ID: "f" };

test("not set up without every setting", async () => {
  assert.equal(driveConfig({ GOOGLE_DRIVE_CLIENT_ID: "x" }), null);
  assert.deepEqual(await uploadToDrive([], fetch, {}), { status: "not_set_up" });
});

test("multipart body carries metadata then the file", () => {
  const b = multipartBody({ name: "a.txt", parents: ["f"] }, { name: "a.txt", mime: "text/plain", body: Buffer.from("hello") }, "B").toString();
  assert.ok(b.startsWith("--B\r\nContent-Type: application/json"));
  assert.ok(b.includes('"parents":["f"]'));
  assert.ok(b.includes("text/plain\r\n\r\nhello\r\n--B--"));
});

test("uploads each file after refreshing the token", async () => {
  const calls: string[] = [];
  const fake = (async (url: string) => {
    calls.push(url);
    if (url.includes("oauth2")) return new Response(JSON.stringify({ access_token: "t" }), { status: 200 });
    return new Response(JSON.stringify({ name: "x.docx", webViewLink: "https://drive/x" }), { status: 200 });
  }) as unknown as typeof fetch;
  const r = await uploadToDrive([{ name: "x.docx", mime: "application/x", body: Buffer.from("1") }, { name: "y.txt", mime: "text/plain", body: Buffer.from("2") }], fake, ENV);
  assert.equal(r.status, "saved");
  assert.equal(calls.length, 3);
});

test("a refused upload is reported, not thrown", async () => {
  const fake = (async (url: string) =>
    url.includes("oauth2") ? new Response(JSON.stringify({ access_token: "t" }), { status: 200 }) : new Response("no", { status: 403 })) as unknown as typeof fetch;
  const r = await uploadToDrive([{ name: "x.docx", mime: "application/x", body: Buffer.from("1") }], fake, ENV);
  assert.equal(r.status, "failed");
});
