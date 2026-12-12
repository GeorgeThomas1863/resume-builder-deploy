import { fileURLToPath } from "node:url";
import type { RequestHandler, ErrorRequestHandler } from "express";

export const CLIENT_DIRECTORY = fileURLToPath(new URL("../../dist/client/", import.meta.url));
export const sendMainPage: RequestHandler = (_req, res) => { res.sendFile(CLIENT_DIRECTORY + "index.html"); };
export const sendAuthPage: RequestHandler = (_req, res) => { res.sendFile(CLIENT_DIRECTORY + "auth.html"); };
export const send401Page: RequestHandler = (_req, res) => { res.status(401).sendFile(CLIENT_DIRECTORY + "401.html"); };
export const notFoundHandler: RequestHandler = (_req, res) => { res.status(404).sendFile(CLIENT_DIRECTORY + "404.html"); };
export const errorHandler: ErrorRequestHandler = (error: unknown, req, res, next) => {
  console.error("[pages] server error:", error instanceof Error ? error.message : String(error));
  if (res.headersSent) return next(error);
  if (req.is("application/json") || req.accepts(["html", "json"]) === "json") {
    res.status(500).json({ success: false, error: "Server error" }); return;
  }
  res.status(500).sendFile(CLIENT_DIRECTORY + "500.html");
};
