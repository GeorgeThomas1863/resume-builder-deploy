// @ts-expect-error Mammoth's browser bundle has no declaration; its API matches the typed package.
import mammothBrowser from "mammoth/mammoth.browser.js";
import type mammoth from "mammoth";
import type { TextContent } from "pdfjs-dist/types/src/display/api.d.ts";
import JSZip from "jszip";
import { MAX_UPLOAD_BYTES, STORED_RESUME_TTL_MS } from "../shared/models.ts";

export const STORED_RESUME_KEY = "resume-builder.resume";
// docxAuthor: the Word file's last editor, else its author; null for PDFs or when the file names nobody
type ResumeInput = { fileName: string; text: string; docxAuthor: string | null };
type PdfLoader = () => Promise<typeof import("pdfjs-dist")>;
// The docx library writes this when no author is given; it names no one
const DOCX_LIBRARY_PLACEHOLDER_AUTHOR = "Un-named";
const CORE_PROPERTIES_NAMESPACE = "http://schemas.openxmlformats.org/package/2006/metadata/core-properties";
const DUBLIN_CORE_NAMESPACE = "http://purl.org/dc/elements/1.1/";

export async function readResumeFile(file: File, loadPdf: PdfLoader = loadBrowserPdf): Promise<ResumeInput> {
  checkFileSize(file);
  const arrayBuffer = await file.arrayBuffer();
  const extension = checkFileSignature(file.name, arrayBuffer);
  const text = await extractResumeText(extension, arrayBuffer, loadPdf);
  const docxAuthor = extension === "docx" ? await readDocxAuthor(arrayBuffer) : null;
  return buildResumeInput(file.name, text, docxAuthor);
}

export function saveStoredResume({ fileName, text, docxAuthor }: ResumeInput): void {
  localStorage.setItem(STORED_RESUME_KEY, JSON.stringify({ fileName, text, docxAuthor, savedAt: Date.now() }));
}

export function loadStoredResume(): ResumeInput | undefined {
  const stored = localStorage.getItem(STORED_RESUME_KEY);
  if (stored === null) return undefined;
  const resume = parseStoredResume(stored);
  if (resume === undefined) clearStoredResume();
  return resume;
}

export function clearStoredResume(): void {
  localStorage.removeItem(STORED_RESUME_KEY);
}

function checkFileSize(file: File): void {
  if (file.size > MAX_UPLOAD_BYTES) throw new Error("File too large (10 MB max)");
}

function checkFileSignature(fileName: string, arrayBuffer: ArrayBuffer): "docx" | "pdf" {
  const bytes = new Uint8Array(arrayBuffer, 0, Math.min(5, arrayBuffer.byteLength));
  const signature = String.fromCharCode(...bytes);
  if (/\.docx$/i.test(fileName) && signature.startsWith("PK")) return "docx";
  if (/\.pdf$/i.test(fileName) && signature === "%PDF-") return "pdf";
  throw new Error("Only DOCX and PDF files are allowed");
}

async function extractResumeText(extension: "docx" | "pdf", arrayBuffer: ArrayBuffer, loadPdf: PdfLoader): Promise<string> {
  if (extension === "docx") return extractDocxText(arrayBuffer);
  return extractPdfText(arrayBuffer, loadPdf);
}

async function extractDocxText(arrayBuffer: ArrayBuffer): Promise<string> {
  const result = await (mammothBrowser as typeof mammoth).extractRawText({ arrayBuffer });
  return result.value;
}

async function extractPdfText(arrayBuffer: ArrayBuffer, loadPdf: PdfLoader): Promise<string> {
  const pdf = await loadPdf();
  const task = pdf.getDocument({ data: new Uint8Array(arrayBuffer), useWorkerFetch: false });
  try {
    const document = await task.promise;
    const pages: string[] = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
      const page = await document.getPage(pageNumber);
      pages.push(joinPageText(await page.getTextContent()));
    }
    return pages.join("\n\n");
  } finally {
    await task.destroy();
  }
}

async function readDocxAuthor(arrayBuffer: ArrayBuffer): Promise<string | null> {
  const zip = await JSZip.loadAsync(arrayBuffer);
  const coreXml = await zip.file("docProps/core.xml")?.async("string");
  if (coreXml === undefined) return null;
  const core = new DOMParser().parseFromString(coreXml, "application/xml");
  return readCoreName(core, CORE_PROPERTIES_NAMESPACE, "lastModifiedBy") ?? readCoreName(core, DUBLIN_CORE_NAMESPACE, "creator");
}

// Match by namespace, not prefix: writers may bind these namespaces to any prefix
function readCoreName(core: Document, namespace: string, localName: string): string | null {
  const name = core.getElementsByTagNameNS(namespace, localName)[0]?.textContent?.trim();
  if (!name || name === DOCX_LIBRARY_PLACEHOLDER_AUTHOR) return null;
  return name;
}

function joinPageText({ items }: TextContent): string {
  let text = "";
  for (const item of items) {
    if (!("str" in item)) continue;
    text += item.str + (item.hasEOL ? "\n" : " ");
  }
  return text.trim();
}

async function loadBrowserPdf(): Promise<typeof import("pdfjs-dist")> {
  const pdf = await import("pdfjs-dist");
  // Vite's asset URL is only needed in browsers; tests can supply the Node-compatible loader.
  const { default: workerUrl } = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdf.GlobalWorkerOptions.workerSrc = workerUrl;
  return pdf;
}

function buildResumeInput(fileName: string, text: string, docxAuthor: string | null): ResumeInput {
  const trimmed = text.trim();
  if (!trimmed) throw new Error("No text found in this file");
  return { fileName, text: trimmed, docxAuthor };
}

function parseStoredResume(stored: string): ResumeInput | undefined {
  let value: unknown;
  try {
    value = JSON.parse(stored);
  } catch {
    return undefined;
  }
  if (typeof value !== "object" || value === null) return undefined;
  if (!("fileName" in value) || typeof value.fileName !== "string") return undefined;
  if (!("text" in value) || typeof value.text !== "string") return undefined;
  if (!("savedAt" in value) || typeof value.savedAt !== "number" || !Number.isFinite(value.savedAt)) return undefined;
  const age = Date.now() - value.savedAt;
  if (age < 0 || age >= STORED_RESUME_TTL_MS) return undefined;
  // Entries saved before the author was recorded have no docxAuthor; they fall back to the resume's name
  const docxAuthor = "docxAuthor" in value && typeof value.docxAuthor === "string" ? value.docxAuthor : null;
  return { fileName: value.fileName, text: value.text, docxAuthor };
}
