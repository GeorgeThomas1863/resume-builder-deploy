import { afterEach, expect, it, vi } from "vitest";
import { Blob as NodeBlob } from "node:buffer";
import JSZip from "jszip";
import { Document, Packer, Paragraph } from "docx";
import { applyDocxMetadata, resolveEditingMinutes } from "../../src/client/docx-metadata.ts";
import type { MetadataTemplate } from "../../src/shared/resume-types.ts";

vi.stubGlobal("Blob", NodeBlob);
const EMPTY_TEMPLATE: MetadataTemplate = { coreXml: null, appXml: null };
afterEach(() => vi.restoreAllMocks());

it.each([null, 0, 5, 20, 999999])("stamps dates and clamps TotalTime for %s", async (minutes) => {
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  const zip = await stamp(minutes);
  const core = await zip.file("docProps/core.xml")!.async("string");
  const created = core.match(/<dcterms:created[^>]*>([^<]*)/)![1]!;
  const modified = core.match(/<dcterms:modified[^>]*>([^<]*)/)![1]!;
  expect(created).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
  expect(Date.parse(modified) - Date.parse(created)).toBe(20 * 60000);
  expect(await zip.file("docProps/app.xml")!.async("string")).toContain(`<TotalTime>${Math.min(minutes ?? 20, 20)}</TotalTime>`);
});

it.each([false, true])("replaces authors with escaped XML, template=%s", async (useTemplate) => {
  const template = useTemplate ? await buildTemplate() : EMPTY_TEMPLATE;
  const zip = await stamp(5, template, 'Ana & "Bo" <X>');
  const core = await zip.file("docProps/core.xml")!.async("string");
  expect(core).toContain("Ana &amp; &quot;Bo&quot; &lt;X&gt;");
  const xml = new DOMParser().parseFromString(core, "application/xml");
  expect(xml.getElementsByTagName("dc:creator")[0]?.textContent).toBe('Ana & "Bo" <X>');
  expect(xml.getElementsByTagName("cp:lastModifiedBy")[0]?.textContent).toBe('Ana & "Bo" <X>');
});

it("preserves generated authors when the name is empty", async () => {
  const zip = await stamp(5, EMPTY_TEMPLATE, "");
  const core = await zip.file("docProps/core.xml")!.async("string");
  expect(core).toContain("<dc:creator>Un-named</dc:creator>");
  expect(core).toContain("<cp:lastModifiedBy>Un-named</cp:lastModifiedBy>");
});

it("preserves template authors and other metadata for an empty name", async () => {
  const template = await buildTemplate();
  const zip = await stamp(5, template, "  ");
  expect(await zip.file("docProps/core.xml")!.async("string")).toContain("Template Author");
  expect(await zip.file("docProps/app.xml")!.async("string")).toContain("Microsoft Office Word");
});

it("inserts missing author elements and handles self-closing app properties", async () => {
  const template = await buildTemplate();
  template.coreXml = template.coreXml!.replace(/<dc:creator[^>]*>.*?<\/dc:creator>/, "").replace(/<cp:lastModifiedBy[^>]*>.*?<\/cp:lastModifiedBy>/, "");
  template.appXml = '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"/>';
  const zip = await stamp(5, template, "Ana $& O'Neil");
  expect(await zip.file("docProps/core.xml")!.async("string")).toContain("<dc:creator>Ana $&amp; O&apos;Neil</dc:creator>");
  expect(await zip.file("docProps/app.xml")!.async("string")).toContain("<TotalTime>5</TotalTime>");
});

it("returns invalid documents unchanged and logs the error name and message", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const blob = new Blob(["not zip"]);
  expect(await applyDocxMetadata(blob, { template: EMPTY_TEMPLATE, editingMinutes: null, authorName: "" })).toBe(blob);
  expect(log).toHaveBeenCalledWith(expect.stringContaining("Failed to apply DOCX metadata"), expect.stringMatching(/^Error: .+/));
});

it("validates editing minutes with the exact user message", () => {
  for (const raw of ["", "AUTO", " auto "]) expect(resolveEditingMinutes(raw)).toEqual({ value: null });
  for (const raw of ["0", "45", "9007199254740991"]) expect(resolveEditingMinutes(raw)).toEqual({ value: Number(raw) });
  for (const raw of ["-1", "1.5", "banana", "9007199254740992", "9".repeat(309)]) expect(() => resolveEditingMinutes(raw)).toThrow('Editing Time (min) must be "auto" or a non-negative whole number.');
});

async function stamp(editingMinutes: number | null, template = EMPTY_TEMPLATE, authorName = "Ana"): Promise<JSZip> {
  const blob = await Packer.toBlob(new Document({ sections: [{ children: [new Paragraph("x")] }] }));
  const stamped = await applyDocxMetadata(blob, { template, editingMinutes, authorName });
  return JSZip.loadAsync(await stamped.arrayBuffer());
}

async function buildTemplate(): Promise<MetadataTemplate> {
  const zip = await stamp(5);
  const coreXml = (await zip.file("docProps/core.xml")!.async("string")).replace(/Ana/g, "Template Author");
  return { coreXml, appXml: '<Properties><Application>Microsoft Office Word</Application><TotalTime>7</TotalTime></Properties>' };
}

