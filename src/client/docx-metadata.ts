import JSZip from "jszip";
import type { MetadataTemplate } from "../shared/resume-types.ts";

export type EditingTime = { include: boolean; minutes: number | null };
// authorName: null leaves the template's (or generated) authors in place
type MetadataOptions = { template: MetadataTemplate; editingTime: EditingTime; authorName: string | null };
const CORE_PATH = "docProps/core.xml";
const APP_PATH = "docProps/app.xml";
// About two years. Far larger values push the created date outside what a Date can hold, and stamping then fails
const MAX_EDITING_MINUTES = 1_000_000;
const EDITING_ERROR = `Document editing time must be "auto" or a whole number of minutes from 0 to ${MAX_EDITING_MINUTES}.`;
const CREATED_PATTERN = /<dcterms:created\b[^>]*(?:\/>|>[^<]*<\/dcterms:created>)/;
const MODIFIED_PATTERN = /<dcterms:modified\b[^>]*(?:\/>|>[^<]*<\/dcterms:modified>)/;
const TOTAL_TIME_PATTERN = /<TotalTime>\d*<\/TotalTime>|<TotalTime\s*\/>/;

export async function applyDocxMetadata(docx: Blob, options: MetadataOptions): Promise<Blob> {
  try {
    return await stampDocument(docx, options);
  } catch (error) {
    console.error("Failed to apply DOCX metadata, returning generated document as-is:", error instanceof Error ? `${error.name}: ${error.message}` : "UnknownError");
    return docx;
  }
}

export function resolveEditingTime(include: boolean, raw: string): EditingTime {
  if (!include) return { include, minutes: null };
  const text = raw == null ? "" : String(raw).trim();
  if (text === "" || text.toLowerCase() === "auto") return { include, minutes: null };
  const minutes = Number(text);
  if (!/^\d+$/.test(text) || minutes > MAX_EDITING_MINUTES) throw new Error(EDITING_ERROR);
  return { include, minutes };
}

async function stampDocument(docx: Blob, { template, editingTime, authorName }: MetadataOptions): Promise<Blob> {
  const zip = await JSZip.loadAsync(await docx.arrayBuffer());
  copyTemplate(zip, template);
  if (editingTime.include) await stampEditingTime(zip, editingTime.minutes);
  else await removeEditingTime(zip);
  await stampAuthors(zip, authorName);
  return zip.generateAsync({ type: "blob", mimeType: docx.type });
}

function copyTemplate(zip: JSZip, template: MetadataTemplate): void {
  if (template.coreXml !== null) zip.file(CORE_PATH, template.coreXml);
  if (template.appXml !== null) zip.file(APP_PATH, template.appXml);
}

// The created date starts as far back as the editing time, so the clamp never cuts a chosen number;
// "auto" (null) picks a random 10-29 minutes
async function stampEditingTime(zip: JSZip, minutes: number | null): Promise<void> {
  const editingMinutes = minutes ?? Math.floor(Math.random() * 20) + 10;
  const now = new Date();
  await stampDates(zip, new Date(now.getTime() - editingMinutes * 60000), now);
  await editZipText(zip, APP_PATH, xml => insertTotalTime(xml, editingMinutes));
  await clampTotalTime(zip);
}

async function removeEditingTime(zip: JSZip): Promise<void> {
  await editZipText(zip, CORE_PATH, xml => xml.replace(CREATED_PATTERN, "").replace(MODIFIED_PATTERN, ""));
  await editZipText(zip, APP_PATH, xml => xml.replace(TOTAL_TIME_PATTERN, ""));
}

async function stampAuthors(zip: JSZip, authorName: string | null): Promise<void> {
  const name = authorName?.trim();
  if (!name) return;
  await editZipText(zip, CORE_PATH, xml => replaceAuthors(xml, name));
}

async function stampDates(zip: JSZip, created: Date, modified: Date): Promise<void> {
  await editZipText(zip, CORE_PATH, xml => xml
    .replace(/(<dcterms:created[^>]*>)[^<]*(<\/dcterms:created>)/, `$1${formatDate(created)}$2`)
    .replace(/(<dcterms:modified[^>]*>)[^<]*(<\/dcterms:modified>)/, `$1${formatDate(modified)}$2`));
}

function formatDate(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, "Z");
}

function insertTotalTime(xml: string, minutes: number): string {
  const tag = `<TotalTime>${minutes}</TotalTime>`;
  if (TOTAL_TIME_PATTERN.test(xml)) return xml.replace(TOTAL_TIME_PATTERN, tag);
  if (/<Properties[^>]*\/>/.test(xml)) return xml.replace(/<Properties([^>]*?)\s*\/>/, `<Properties$1>${tag}</Properties>`);
  return xml.replace(/(<Properties[^>]*>)/, `$1${tag}`);
}

async function clampTotalTime(zip: JSZip): Promise<void> {
  const file = zip.file(APP_PATH);
  if (!file) return;
  const xml = await file.async("string");
  const totalTime = Number(xml.match(/<TotalTime>(\d+)<\/TotalTime>/)?.[1]);
  if (Number.isNaN(totalTime)) return;
  const gap = await readGapMinutes(zip);
  if (totalTime > gap) zip.file(APP_PATH, xml.replace(/(<TotalTime>)\d+(<\/TotalTime>)/, `$1${gap}$2`));
}

async function readGapMinutes(zip: JSZip): Promise<number> {
  const file = zip.file(CORE_PATH);
  if (!file) return 0;
  const xml = await file.async("string");
  const created = Date.parse(xml.match(/<dcterms:created[^>]*>([^<]*)<\/dcterms:created>/)?.[1] ?? "");
  const modified = Date.parse(xml.match(/<dcterms:modified[^>]*>([^<]*)<\/dcterms:modified>/)?.[1] ?? "");
  if (Number.isNaN(created) || Number.isNaN(modified)) return 0;
  return Math.max(0, Math.floor((modified - created) / 60000));
}

function replaceAuthors(xml: string, name: string): string {
  const escaped = escapeXml(name);
  for (const tag of ["dc:creator", "cp:lastModifiedBy"]) {
    const pattern = new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}>|<${tag}\\b[^>]*\\/>`);
    const element = `<${tag}>${escaped}</${tag}>`;
    xml = pattern.test(xml) ? xml.replace(pattern, () => element) : xml.replace("</cp:coreProperties>", () => `${element}</cp:coreProperties>`);
  }
  return xml;
}

async function editZipText(zip: JSZip, path: string, edit: (xml: string) => string): Promise<void> {
  const file = zip.file(path);
  if (!file) return;
  zip.file(path, edit(await file.async("string")));
}

function escapeXml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
