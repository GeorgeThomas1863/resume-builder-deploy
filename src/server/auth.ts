import { createHash, timingSafeEqual } from "node:crypto";
import type { Request, Response, RequestHandler } from "express";
import type { SessionOptions } from "express-session";
import type { Config } from "./config.ts";
import { sendAuthPage } from "./pages.ts";

declare module "express-session" {
  interface SessionData {
    authenticated?: boolean;
    isAdmin?: boolean;
  }
}
type AuthConfig = Pick<Config, "pw" | "adminPw">;
type FailEntry = { count: number; resetAt: number };
const siteFailures = new Map<string, FailEntry>();
const adminFailures = new Map<string, FailEntry>();
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT = 10;
const RATE_LIMIT_MESSAGE = "Too many attempts. Try again in 15 minutes.";

export function authController(config: AuthConfig): RequestHandler {
  return (req, res) => authenticate(req, res, config.pw, "authenticated", siteFailures);
}
export function adminAuthController(config: AuthConfig): RequestHandler {
  return (req, res) => authenticate(req, res, config.adminPw, "isAdmin", adminFailures);
}
export const checkAdminAuthController: RequestHandler = (req, res) => {
  res.json({ isAdmin: !!req.session?.isAdmin });
};
export const requireAuth: RequestHandler = (req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.session?.authenticated) return next();
  sendAuthPage(req, res, next);
};
export const requireAdminJson: RequestHandler = (req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.session?.isAdmin) return next();
  res.status(403).json({ success: false, message: "Admin authorization required" });
};
export function buildSessionOptions(config: Pick<Config, "sessionSecret" | "nodeEnv">): SessionOptions {
  return { secret: config.sessionSecret, resave: false, saveUninitialized: false,
    cookie: { maxAge: 24 * 60 * 60 * 1000, httpOnly: true, sameSite: "lax", secure: config.nodeEnv === "production" } };
}
async function authenticate(req: Request, res: Response, password: string, flag: "authenticated" | "isAdmin", failures: Map<string, FailEntry>) {
  if (!req.body?.pw) {
    res.json({ success: false, redirect: "/401" });
    return;
  }
  const ip = req.ip ?? "";
  const entry = getFailureEntry(failures, ip);
  if (entry.count >= RATE_LIMIT) {
    res.status(429).json({ success: false, message: RATE_LIMIT_MESSAGE });
    return;
  }
  if (!comparePassword(req.body.pw, password)) {
    pruneExpiredFailures(failures);
    entry.count++;
    failures.set(ip, entry);
    res.json({ success: false, redirect: "/401" });
    return;
  }
  await regenerateSession(req);
  req.session[flag] = true;
  await saveSession(req);
  failures.delete(ip);
  res.json({ success: true, redirect: "/" });
}
function getFailureEntry(failures: Map<string, FailEntry>, ip: string): FailEntry {
  const now = Date.now();
  const entry = failures.get(ip);
  return entry && now < entry.resetAt ? entry : { count: 0, resetAt: now + RATE_WINDOW_MS };
}
function pruneExpiredFailures(failures: Map<string, FailEntry>): void {
  const now = Date.now();
  for (const [ip, entry] of failures) {
    if (entry.resetAt <= now) failures.delete(ip);
  }
}
function comparePassword(value: unknown, expected: string): boolean {
  if (typeof value !== "string") return false;
  return timingSafeEqual(createHash("sha256").update(value).digest(), createHash("sha256").update(expected).digest());
}
function regenerateSession(req: Request): Promise<void> {
  const authenticated = req.session.authenticated;
  return new Promise((resolve, reject) => req.session.regenerate(error => {
    if (error) return reject(new Error("Session regeneration failed", { cause: error }));
    if (authenticated) req.session.authenticated = true;
    resolve();
  }));
}
function saveSession(req: Request): Promise<void> {
  return new Promise((resolve, reject) => req.session.save(error => {
    if (error) return reject(new Error("Session save failed", { cause: error }));
    resolve();
  }));
}
