import { expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import { CLIENT_DIRECTORY } from "../../src/server/pages.ts";
import { authController, adminAuthController, buildSessionOptions, requireAdminJson, requireAuth } from "../../src/server/auth.ts";
const config = { pw: "site", adminPw: "admin", sessionSecret: "secret", nodeEnv: "production" };
function request(pw: unknown, ip = "one") {
  const session = { authenticated: false, isAdmin: false, regenerate: vi.fn((cb: (e?: Error) => void) => cb()), save: vi.fn((cb: (e?: Error) => void) => cb()) };
  return { body: { pw }, ip, session } as unknown as Request;
}
function response() { return { json: vi.fn(), status: vi.fn().mockReturnThis(), setHeader: vi.fn(), sendFile: vi.fn() } as unknown as Response; }
it("regenerates and saves a successful login", async () => {
  const req = request("site"); const res = response();
  await authController(config)(req, res, vi.fn());
  expect(req.session.regenerate).toHaveBeenCalledOnce();
  expect(req.session.save).toHaveBeenCalledOnce();
  expect(req.session.authenticated).toBe(true);
  expect(res.json).toHaveBeenCalledWith({ success: true, redirect: "/" });
});
it("rejects wrong passwords and limits attempt eleven with separate admin counters", async () => {
  const login = authController(config); const res = response();
  for (let i = 0; i < 11; i++) await login(request("wrong", "limit"), res, vi.fn());
  expect(res.status).toHaveBeenCalledWith(429);
  expect(res.json).toHaveBeenLastCalledWith({ success: false, message: "Too many attempts. Try again in 15 minutes." });
  const req = request("admin", "limit");
  await adminAuthController(config)(req, response(), vi.fn());
  expect(req.session.isAdmin).toBe(true);
});
it("sets secure session options", () => {
  expect(buildSessionOptions(config)).toMatchObject({ secret: "secret", resave: false, saveUninitialized: false, cookie: { maxAge: 86400000, httpOnly: true, sameSite: "lax", secure: true } });
});
it("guards pages and admin JSON", () => {
  const res = response(); const next = vi.fn();
  requireAuth(request(""), res, next);
  expect(res.sendFile).toHaveBeenCalledWith(CLIENT_DIRECTORY + "auth.html");
  requireAdminJson(request(""), res, next);
  expect(res.status).toHaveBeenCalledWith(403);
  expect(res.json).toHaveBeenCalledWith({ success: false, message: "Admin authorization required" });
  const req = request(""); req.session.authenticated = true; requireAuth(req,res,next);
  req.session.isAdmin = true; requireAdminJson(req,res,next);
  expect(next).toHaveBeenCalledTimes(2);
});
it("expires failure windows and rejects non-string passwords", async () => {
  vi.useFakeTimers();
  try {
    const login = authController(config); const res = response();
    for (let i = 0; i < 10; i++) await login(request({ value: "site" }, "expiry"), res, vi.fn());
    vi.advanceTimersByTime(15 * 60 * 1000 + 1);
    const req = request("site", "expiry"); await login(req,res,vi.fn());
    expect(req.session.authenticated).toBe(true);
  } finally { vi.useRealTimers(); }
});
it("does not report success when saving the session fails", async () => {
  const req = request("site", "save-failure"); const res = response();
  req.session.save = vi.fn(cb => { cb?.(new Error("disk")); return req.session; });
  await expect(authController(config)(req,res,vi.fn())).rejects.toThrow("Session save failed");
  expect(res.json).not.toHaveBeenCalled();
});
it("keeps site authorization through admin session regeneration", async () => {
  const req = request("admin", "preserve");
  req.session.authenticated = true;
  req.session.regenerate = vi.fn(cb => {
    req.session.authenticated = undefined; req.session.isAdmin = undefined;
    cb(undefined); return req.session;
  });
  await adminAuthController(config)(req,response(),vi.fn());
  expect(req.session.authenticated).toBe(true);
  expect(req.session.isAdmin).toBe(true);
});
it("limits admin failures independently and rejects empty passwords", async () => {
  const login = adminAuthController(config);
  const empty = response();
  await login(request(undefined,"admin-limit"),empty,vi.fn());
  expect(empty.json).toHaveBeenCalledWith({ success: false, redirect: "/401" });
  const res = response();
  for (let i = 0; i < 11; i++) await login(request("bad","admin-limit"),res,vi.fn());
  expect(res.status).toHaveBeenCalledWith(429);
  const req = request("site","admin-limit");
  await authController(config)(req,response(),vi.fn());
  expect(req.session.authenticated).toBe(true);
});

it("prunes abandoned expired IPs when another failure is recorded", async () => {
  const remove = vi.spyOn(Map.prototype, "delete");
  const now = vi.spyOn(Date, "now").mockReturnValue(1000);
  try {
    for (const login of [authController(config), adminAuthController(config)]) {
      await login(request("bad", "abandoned"), response(), vi.fn());
    }
    now.mockReturnValue(1000 + 15 * 60 * 1000);
    for (const login of [authController(config), adminAuthController(config)]) {
      await login(request("bad", "new-ip"), response(), vi.fn());
    }
    let removals = 0;
    for (const [key] of remove.mock.calls) {
      if (key === "abandoned") removals++;
    }
    expect(removals).toBe(2);
  } finally {
    remove.mockRestore();
    now.mockRestore();
  }
});
