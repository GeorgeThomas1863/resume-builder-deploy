import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import type { RequestHandler } from "express";
import type { MetadataTemplate } from "../shared/resume-types.ts";

let template: MetadataTemplate = { coreXml: null, appXml: null };
export async function loadDocxTemplate(path: string | undefined): Promise<MetadataTemplate> {
  template = { coreXml: null, appXml: null };
  if (!path) return template;
  try {
    const zip = await JSZip.loadAsync(await readFile(path));
    template = { coreXml: await readXml(zip, "docProps/core.xml"), appXml: await readXml(zip, "docProps/app.xml") };
  } catch (error) {
    console.warn(`[docx-template] Could not load ${path}: ${error instanceof Error ? error.message : String(error)}`);
  }
  return template;
}
export const docxTemplateController: RequestHandler = (_req, res) => { res.json(template); };
async function readXml(zip: JSZip, name: string): Promise<string | null> {
  return zip.file(name)?.async("string") ?? null;
}
