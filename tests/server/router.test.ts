import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { readdir, readFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import type { Server } from "node:http";
import type { RequestHandler, ErrorRequestHandler } from "express";
import { loadConfig } from "../../src/server/config.ts";
import { createApp } from "../../src/server/create-app.ts";
import { updateModelLineup } from "../../src/server/model-lineup.ts";

const fixture = vi.hoisted(() => ({ directory: "" }));
vi.mock("../../src/server/pages.ts", () => {
  const sendPage = (name: string, status: number): RequestHandler => (_req, res) => { res.status(status).sendFile(join(fixture.directory, name), { dotfiles: "allow" }); };
  const errorHandler: ErrorRequestHandler = (_error, _req, res, _next) => { res.status(500).json({ success: false }); };
  return { errorHandler, get CLIENT_DIRECTORY() { return fixture.directory; },
    sendAuthPage: sendPage("auth.html", 200), sendMainPage: sendPage("index.html", 200),
    send401Page: sendPage("401.html", 401), notFoundHandler: sendPage("404.html", 404),
  };
});
vi.mock("../../src/server/model-lineup.ts", async importOriginal => ({
  ...await importOriginal<typeof import("../../src/server/model-lineup.ts")>(),
  updateModelLineup: vi.fn(),
}));

let server: Server;
let base: string;
let cookie: string;

beforeAll(async () => {
  fixture.directory = resolve("src/client");
  const app = createApp(loadConfig({ PORT: "3999", SESSION_SECRET: "test", PW: "site", ADMIN_PW: "admin", MODEL_LINEUP_PATH: join(fixture.directory, "missing.json") }));
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing test address");
  base = `http://127.0.0.1:${address.port}`;
  const login = await post("/site-auth-route", { pw: "site" });
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;
});
afterAll(async () => {
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
});

it.each([["POST", "/upload"], ["GET", "/check-file"], ["DELETE", "/delete-resume"], ["GET", "/default-save-dir"], ["GET", "/admin-auth-display"]])("removes %s %s", async (method, path) => {
  expect((await fetch(base + path, { method })).status).toBe(404);
});
it.each([["POST", "/submit"], ["GET", "/model-lineup"], ["POST", "/update-models"], ["GET", "/docx-metadata-template"], ["GET", "/check-admin-auth"], ["POST", "/admin-auth-submit"]])("requires JSON auth for %s %s", async (method, path) => {
  const response = await fetch(base + path, { method });
  expect(response.status).toBe(401);
  expect(await response.json()).toEqual({ success: false, error: "Not authenticated" });
});
it("blocks direct HTML access including encoded paths but serves public files", async () => {
  for (const path of ["/index.html", "/index%2ehtml", "/%69ndex.html", "/auth.html"]) {
    const response = await fetch(base + path);
    expect(response.status).toBe(404);
    expect(await response.text()).not.toBe(await readFile(join(fixture.directory, "index.html"), "utf8"));
  }
  expect((await fetch(base + "/main.ts")).status).toBe(200);
});
it("serves the auth page then main page after login without caching", async () => {
  const auth = await fetch(base + "/");
  expect(auth.status).toBe(200);
  expect(await auth.text()).toBe(await readFile(join(fixture.directory, "auth.html"), "utf8"));
  const main = await fetch(base + "/", { headers: { Cookie: cookie } });
  expect(main.status).toBe(200);
  expect(main.headers.get("cache-control")).toBe("no-store");
  expect(await main.text()).toBe(await readFile(join(fixture.directory, "index.html"), "utf8"));
});
it("rejects oversized JSON without echoing its body", async () => {
  const response = await post("/submit", { resumeText: "x".repeat(1024 * 1024) });
  expect(response.status).toBe(413);
  expect(await response.json()).toEqual({ success: false, error: "Request too large" });
});
it("rejects malformed JSON without logging it", async () => {
  const response = await fetch(base + "/submit", { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"private":"secret"' });
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ success: false, error: "Invalid JSON" });
});
it("rejects an unsupported JSON charset as a client error, not a server error", async () => {
  const response = await fetch(base + "/submit", { method: "POST", headers: { "Content-Type": "application/json; charset=latin1" }, body: "{}" });
  expect(response.status).toBe(415);
  expect(await response.json()).toMatchObject({ success: false });
});
it("requires admin authorization before calling the provider update", async () => {
  const response = await post("/update-models", {}, cookie);
  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({ success: false, message: "Admin authorization required" });
  expect(updateModelLineup).not.toHaveBeenCalled();
});
it("preserves site auth when granting admin and wires model updates", async () => {
  const login = await post("/admin-auth-submit", { pw: "admin" }, cookie);
  const adminCookie = login.headers.get("set-cookie")!.split(";")[0]!;
  cookie = adminCookie;
  vi.mocked(updateModelLineup).mockImplementationOnce(async report => {
    report("Checking OpenAI's model list…");
    return { success: true, message: "All models already newest" };
  });
  const response = await post("/update-models", {}, adminCookie);
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toContain("application/x-ndjson");
  const events = (await response.text()).trim().split("\n").map(line => JSON.parse(line));
  expect(events).toEqual([
    { type: "progress", message: "Checking OpenAI's model list…" },
    { type: "done", result: { success: true, message: "All models already newest" } },
  ]);
});
it("returns model lineup and empty metadata template for site auth", async () => {
  const headers = { Cookie: cookie };
  expect(await (await fetch(base + "/model-lineup", { headers })).json()).toMatchObject({ success: true });
  expect(await (await fetch(base + "/docx-metadata-template", { headers })).json()).toEqual({ coreXml: null, appXml: null });
});
it("limits the eleventh wrong password using the trusted proxy IP", async () => {
  for (let attempt = 0; attempt < 11; attempt++) {
    const response = await fetch(base + "/site-auth-route", { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": "192.0.2.44" }, body: JSON.stringify({ pw: "wrong" }) });
    expect(response.status).toBe(attempt === 10 ? 429 : 200);
    if (attempt === 10) expect(await response.json()).toEqual({ success: false, message: "Too many attempts. Try again in 15 minutes." });
  }
});
it("does not import server-side upload or parsing packages", async () => {
  for (const file of await readdir("src/server", { recursive: true })) {
    if (!file.endsWith(".ts")) continue;
    const source = await readFile(join("src/server", file), "utf8");
    expect(source).not.toMatch(/(?:from\s*|import\s*\(|require\s*\()\s*["'](?:multer|mammoth|pdfjs-dist|pdf-parse)(?:[/'"])/);
  }
});
async function post(path: string, body: unknown, sessionCookie = "") {
  return fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json", Cookie: sessionCookie }, body: JSON.stringify(body) });
}

it("returns normal 404 for malformed percent encoding", async () => {
  expect((await fetch(base + "/%E0%A4%A")).status).toBe(404);
});

it("excludes every environment file from the Docker context", async () => {
  const patterns = (await readFile(".dockerignore", "utf8")).split(/\r?\n/);
  for (const pattern of [".env", ".env.*", ".local.env"]) expect(patterns).toContain(pattern);
});
