import JSZip from "jszip";
import type { MetadataTemplate } from "../shared/resume-types.ts";

type MetadataOptions = { template: MetadataTemplate; editingMinutes: number | null; authorName: string };
const CORE_PATH = "docProps/core.xml";
const APP_PATH = "docProps/app.xml";
const EDITING_ERROR = 'Editing Time (min) must be "auto" or a non-negative whole number.';

export async function applyDocxMetadata(docx: Blob, options: MetadataOptions): Promise<Blob> {
  try {
    return await stampDocument(docx, options);
  } catch (error) {
    console.error("Failed to apply DOCX metadata, returning generated document as-is:", error instanceof Error ? `${error.name}: ${error.message}` : "UnknownError");
    return docx;
  }
}

export function resolveEditingMinutes(raw: string): { value: number | null } {
  const text = raw == null ? "" : String(raw).trim();
  if (text === "" || text.toLowerCase() === "auto") return { value: null };
  const value = Number(text);
  if (!/^\d+$/.test(text) || !Number.isSafeInteger(value)) throw new Error(EDITING_ERROR);
  return { value };
}

async function stampDocument(docx: Blob, { template, editingMinutes, authorName }: MetadataOptions): Promise<Blob> {
  const zip = await JSZip.loadAsync(await docx.arrayBuffer());
  copyTemplate(zip, template);
  const offset = Math.floor(Math.random() * 20) + 10;
  const now = new Date();
  await stampCore(zip, new Date(now.getTime() - offset * 60000), now, authorName);
  await stampTotalTime(zip, editingMinutes ?? offset);
  await clampTotalTime(zip);
  return zip.generateAsync({ type: "blob", mimeType: docx.type });
}

function copyTemplate(zip: JSZip, template: MetadataTemplate): void {
  if (template.coreXml !== null) zip.file(CORE_PATH, template.coreXml);
  if (template.appXml !== null) zip.file(APP_PATH, template.appXml);
}

async function stampCore(zip: JSZip, created: Date, modified: Date, authorName: string): Promise<void> {
  const file = zip.file(CORE_PATH);
  if (!file) return;
  let xml = await file.async("string");
  xml = xml.replace(/(<dcterms:created[^>]*>)[^<]*(<\/dcterms:created>)/, `$1${formatDate(created)}$2`);
  xml = xml.replace(/(<dcterms:modified[^>]*>)[^<]*(<\/dcterms:modified>)/, `$1${formatDate(modified)}$2`);
  if (authorName.trim()) xml = replaceAuthors(xml, authorName.trim());
  zip.file(CORE_PATH, xml);
}

function formatDate(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, "Z");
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

function escapeXml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

async function stampTotalTime(zip: JSZip, minutes: number): Promise<void> {
  const file = zip.file(APP_PATH);
  if (!file) return;
  zip.file(APP_PATH, insertTotalTime(await file.async("string"), minutes));
}

function insertTotalTime(xml: string, minutes: number): string {
  const tag = `<TotalTime>${minutes}</TotalTime>`;
  if (/<TotalTime>\d*<\/TotalTime>/.test(xml)) return xml.replace(/<TotalTime>\d*<\/TotalTime>/, tag);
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
