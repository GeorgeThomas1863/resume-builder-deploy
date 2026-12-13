import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Document, Packer, Paragraph, TextRun } from "docx";
import JSZip from "jszip";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_UPLOAD_BYTES, STORED_RESUME_TTL_MS } from "../../src/shared/models.ts";
import { clearStoredResume, loadStoredResume, readResumeFile, saveStoredResume, STORED_RESUME_KEY } from "../../src/client/resume-input.ts";

vi.mock("../../src/client/pii-model.ts", () => ({ findPiiMatches: vi.fn(async () => []) }));

const CONTACT = ["jordan.rivera@example.com", "(555) 010-4477", "Austin, TX", "linkedin.com/in/jordan-rivera-example"];

describe("resume extraction", () => {
  for (const [name, jobCount] of [["resume-3-jobs.docx", 3], ["resume-9-jobs.docx", 9], ["resume-3-jobs.pdf", 3]] as const) {
    it(`extracts all contacts and companies from ${name}`, async () => {
      const file = await loadFixture(name);
      const result = await readResumeFile(file, loadNodePdf);
      expect(result.fileName).toBe(name);
      expect(result.text).toContain("Jordan A. Rivera");
      for (const contact of CONTACT) expect(result.text).toContain(contact);
      expect(result.personal).toEqual({ name: "Jordan A. Rivera", contact: CONTACT, otherContact: [] });
      for (let index = 1; index <= jobCount; index++) expect(result.text).toContain(`Example Company ${index}`);
      expect(result.text).toContain("Imaginary College");
      expect(result.text).toContain("Skills");
    });
  }

  it("accepts uppercase extensions", async () => {
    const file = await loadFixture("resume-3-jobs.docx");
    expect((await readResumeFile(createTestFile([await file.arrayBuffer()], "RESUME.DOCX") as File)).text).toContain("Jordan A. Rivera");
  });

  it("rejects size before checking extension or reading bytes", async () => {
    const file = new File([], "invalid.exe");
    Object.defineProperty(file, "size", { value: MAX_UPLOAD_BYTES + 1 });
    await expect(readResumeFile(file)).rejects.toThrowError(/^File too large \(10 MB max\)$/);
  });

  it("accepts the exact size limit", async () => {
    const file = await loadFixture("resume-3-jobs.docx");
    Object.defineProperty(file, "size", { value: MAX_UPLOAD_BYTES });
    expect((await readResumeFile(file)).text).toContain("Jordan A. Rivera");
  });

  for (const [name, bytes] of [["resume.docx", "%PDF-"], ["resume.pdf", "PK123"], ["resume.exe", "PK123"], ["resume.pdf", ""], ["resume.docx", "P"]]) {
    it(`rejects mismatched bytes ${JSON.stringify(bytes)} for ${name}`, async () => {
      await expect(readResumeFile(createTestFile([bytes!], name!) as File)).rejects.toThrowError(/^Only DOCX and PDF files are allowed$/);
    });
  }

  it("rejects the renamed plain-text PDF fixture", async () => {
    await expect(readResumeFile(await loadFixture("not-a-resume.pdf"))).rejects.toThrowError(/^Only DOCX and PDF files are allowed$/);
  });

  it("keeps Word line breaks (Shift+Enter) so header items stay apart and are detected", async () => {
    const header = new Paragraph({ children: [new TextRun("Pat Lee"), new TextRun({ text: "555-010-9999", break: 1 }), new TextRun({ text: "linkedin.com/in/pat-lee", break: 1 })] });
    const document = new Document({ sections: [{ children: [header, new Paragraph("Summary")] }] });
    const file = createTestFile([new Uint8Array(await Packer.toBuffer(document))], "breaks.docx") as File;
    expect((await readResumeFile(file)).personal).toEqual({ name: "Pat Lee", contact: ["555-010-9999", "linkedin.com/in/pat-lee"], otherContact: [] });
  });

  it("rejects a DOCX with no text", async () => {
    const document = new Document({ sections: [{ children: [new Paragraph("  ")] }] });
    const file = createTestFile([new Uint8Array(await Packer.toBuffer(document))], "empty.docx") as File;
    await expect(readResumeFile(file)).rejects.toThrowError(/^No text found in this file$/);
  });

  it("rejects a PDF with no text", async () => {
    const document = await PDFDocument.create();
    document.addPage();
    const file = createTestFile([new Uint8Array(await document.save())], "empty.pdf") as File;
    await expect(readResumeFile(file, loadNodePdf)).rejects.toThrowError(/^No text found in this file$/);
  });

  it.each([
    ["the last editor when it differs from the author", { creator: "Ana Author", lastModifiedBy: "Leo Editor" }, "Leo Editor"],
    ["the author when there is no last editor", { creator: "Ana Author", lastModifiedBy: " " }, "Ana Author"],
    ["nobody for the docx library's placeholder name", { creator: "Un-named", lastModifiedBy: "Un-named" }, null],
    ["nobody when the file has no properties part", null, null],
  ])("reads a Word upload's name: %s", async (_case, authors, expected) => {
    const file = createTestFile([await buildDocxWithAuthors(authors)], "authored.docx");
    expect((await readResumeFile(file)).docxAuthor).toBe(expected);
  });

  it("reads a Word upload's name whatever prefixes its properties use", async () => {
    const coreXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<p:coreProperties xmlns:p="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:d="http://purl.org/dc/elements/1.1/">'
      + "<d:creator>Ana Author</d:creator><p:lastModifiedBy>Leo Editor</p:lastModifiedBy></p:coreProperties>";
    const file = createTestFile([await buildDocxWithCoreXml(coreXml)], "prefixed.docx");
    expect((await readResumeFile(file)).docxAuthor).toBe("Leo Editor");
  });

  it("records no Word author for a PDF upload", async () => {
    expect((await readResumeFile(await loadFixture("resume-3-jobs.pdf"), loadNodePdf)).docxAuthor).toBeNull();
  });

  it("keeps PDF line breaks and separates pages by a blank line", async () => {
    const document = await PDFDocument.create();
    const font = await document.embedFont(StandardFonts.Helvetica);
    const page = document.addPage();
    page.drawText("First line", { x: 40, y: 700, font, size: 11 });
    page.drawText("Second line", { x: 40, y: 680, font, size: 11 });
    document.addPage().drawText("Next page", { x: 40, y: 700, font, size: 11 });
    const file = createTestFile([new Uint8Array(await document.save())], "two-pages.pdf");
    expect((await readResumeFile(file, loadNodePdf)).text).toBe("First line\nSecond line\n\nNext page");
  });
});

describe("stored resume", () => {
  const resume = { fileName: "resume.docx", text: "Jordan A. Rivera", docxAuthor: "Leo Editor", personal: { name: "Jordan A. Rivera", contact: ["jordan@example.test"], otherContact: [] } };
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("returns undefined when absent", () => expect(loadStoredResume()).toBeUndefined());

  it("saves text, filename and timestamp under the exported key", () => {
    saveStoredResume(resume);
    expect(JSON.parse(localStorage.getItem(STORED_RESUME_KEY)!)).toEqual({ ...resume, savedAt: Date.now() });
    expect(loadStoredResume()).toEqual(resume);
  });

  it("keeps entries before expiry and removes them at 24 hours", () => {
    saveStoredResume(resume);
    vi.advanceTimersByTime(STORED_RESUME_TTL_MS - 1);
    expect(loadStoredResume()).toEqual(resume);
    vi.advanceTimersByTime(1);
    expect(loadStoredResume()).toBeUndefined();
    expect(localStorage.getItem(STORED_RESUME_KEY)).toBeNull();
  });

  it("loads an entry saved before the Word author and personal details were recorded, detecting the details again", () => {
    localStorage.setItem(STORED_RESUME_KEY, JSON.stringify({ fileName: "old.docx", text: "Old Person\nold@example.test\nSummary", savedAt: Date.now() }));
    expect(loadStoredResume()).toEqual({ fileName: "old.docx", text: "Old Person\nold@example.test\nSummary", docxAuthor: null, personal: { name: "Old Person", contact: ["old@example.test"], otherContact: [] } });
  });

  it("removes an entry saved in the future, such as after the clock moved back", () => {
    localStorage.setItem(STORED_RESUME_KEY, JSON.stringify({ ...resume, savedAt: Date.now() + 60_000 }));
    expect(loadStoredResume()).toBeUndefined();
    expect(localStorage.getItem(STORED_RESUME_KEY)).toBeNull();
  });

  for (const stored of ["invalid JSON", "null", "[]", "{}", '{"fileName":3,"text":"a","savedAt":0}', '{"fileName":"a","text":3,"savedAt":0}', '{"fileName":"a","text":"a","savedAt":"today"}']) {
    it(`removes invalid stored data: ${stored}`, () => {
      localStorage.setItem(STORED_RESUME_KEY, stored);
      expect(loadStoredResume()).toBeUndefined();
      expect(localStorage.getItem(STORED_RESUME_KEY)).toBeNull();
    });
  }

  it("clears only the resume", () => {
    localStorage.setItem("other", "keep");
    saveStoredResume(resume);
    clearStoredResume();
    expect(loadStoredResume()).toBeUndefined();
    expect(localStorage.getItem("other")).toBe("keep");
  });
});

async function loadFixture(name: string): Promise<File> {
  const bytes = await readFile(resolve("tests/fixtures", name));
  return createTestFile([new Uint8Array(bytes)], name) as File;
}

// null authors removes the properties part entirely
async function buildDocxWithAuthors(authors: { creator: string; lastModifiedBy: string } | null): Promise<ArrayBuffer> {
  return buildDocxWithCoreXml(authors === null ? null : buildCoreXml(authors.creator, authors.lastModifiedBy));
}

// null coreXml removes the properties part entirely
async function buildDocxWithCoreXml(coreXml: string | null): Promise<ArrayBuffer> {
  const document = new Document({ sections: [{ children: [new Paragraph("Jordan A. Rivera")] }] });
  const zip = await JSZip.loadAsync(await Packer.toBuffer(document));
  if (coreXml === null) zip.remove("docProps/core.xml");
  else zip.file("docProps/core.xml", coreXml);
  return zip.generateAsync({ type: "arraybuffer" });
}

function buildCoreXml(creator: string, lastModifiedBy: string): string {
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">'
    + `<dc:creator>${creator}</dc:creator><cp:lastModifiedBy>${lastModifiedBy}</cp:lastModifiedBy></cp:coreProperties>`;
}

async function loadNodePdf(): Promise<typeof import("pdfjs-dist")> {
  return import("pdfjs-dist/legacy/build/pdf.mjs");
}

function createTestFile(parts: BlobPart[], name: string): File {
  const file = new File(parts, name);
  // jsdom lacks Blob.arrayBuffer; FileReader supplies a buffer from the same browser realm.
  file.arrayBuffer = () => new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(file);
  });
  return file;
}

