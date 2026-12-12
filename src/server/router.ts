import { Router } from "express";
import type { RequestHandler } from "express";
import type { Config } from "./config.ts";
import { authController, adminAuthController, checkAdminAuthController, requireAuth, requireAdminJson } from "./auth.ts";
import { send401Page, sendMainPage } from "./pages.ts";
import { submitResumeController } from "./submit.ts";
import { modelLineupController, updateModelsController } from "./model-control.ts";
import { docxTemplateController } from "./docx-template.ts";

export function createRouter(config: Config): Router {
  const router = Router();
  router.post("/site-auth-route", authController(config));
  router.get("/check-admin-auth", requireAuthJson, checkAdminAuthController);
  router.post("/admin-auth-submit", requireAuthJson, adminAuthController(config));
  router.get("/401", send401Page);
  router.post("/submit", requireAuthJson, submitResumeController);
  router.get("/model-lineup", requireAuthJson, modelLineupController);
  router.post("/update-models", requireAuthJson, requireAdminJson, updateModelsController);
  router.get("/docx-metadata-template", requireAuthJson, docxTemplateController);
  router.get("/", requireAuth, sendMainPage);
  return router;
}

const requireAuthJson: RequestHandler = (req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.session?.authenticated) return next();
  res.status(401).json({ success: false, error: "Not authenticated" });
};
