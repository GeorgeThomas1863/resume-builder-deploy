import express from "express";
import session from "express-session";
import type { ErrorRequestHandler, RequestHandler } from "express";
import type { Config } from "./config.ts";
import { buildSessionOptions } from "./auth.ts";
import { CLIENT_DIRECTORY, notFoundHandler, errorHandler } from "./pages.ts";
import { loadModelLineup } from "./model-lineup.ts";
import { loadDocxTemplate } from "./docx-template.ts";
import { configureSentDataLog } from "./debug-log.ts";
import { createRouter } from "./router.ts";

export function createApp(config: Config): express.Express {
  const app = express();
  const ready = initializeResources(config);
  configureMiddleware(app, config, ready);
  app.use(createRouter(config));
  app.use(notFoundHandler);
  app.use(handleBodyError);
  app.use(errorHandler);
  return app;
}

function initializeResources(config: Config): Promise<unknown> {
  configureSentDataLog(config.logSentData);
  loadModelLineup(config);
  return loadDocxTemplate(config.injectDocDefaultPath);
}

function configureMiddleware(app: express.Express, config: Config, ready: Promise<unknown>): void {
  app.set("trust proxy", 1);
  app.use(session(buildSessionOptions(config)));
  app.use(express.json({ limit: "1mb" }));
  app.use(async (_req, _res, next) => { await ready; next(); });
  app.use(servePublicFiles());
}

function servePublicFiles(): RequestHandler {
  const serve = express.static(CLIENT_DIRECTORY, { index: false, redirect: false });
  return (req, res, next) => {
    // Decode before checking so encoded HTML paths cannot bypass page authentication.
    let path: string;
    try {
      path = decodeURIComponent(req.path).replaceAll("\\", "/");
    } catch (error) {
      if (error instanceof URIError) return next();
      throw error;
    }
    if (/\.html?(?:[/.]|$)/i.test(path)) return next();
    serve(req, res, next);
  };
}

const handleBodyError: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  const { type, status, expose, message } = (error ?? {}) as { type?: string; status?: number; expose?: boolean; message?: string };
  if (type === "entity.too.large") {
    res.status(413).json({ success: false, error: "Request too large" });
    return;
  }
  if (type === "entity.parse.failed") {
    res.status(400).json({ success: false, error: "Invalid JSON" });
    return;
  }
  if (expose === true && typeof status === "number" && status >= 400 && status < 500) {
    res.status(status).json({ success: false, error: message ?? "Bad request" });
    return;
  }
  next(error);
};
