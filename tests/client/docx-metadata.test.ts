import { afterEach, expect, it, vi } from "vitest";
import { Blob as NodeBlob } from "node:buffer";
import JSZip from "jszip";
import { Document, Packer, Paragraph } from "docx";
import { applyDocxMetadata, resolveEditingTime } from "../../src/client/docx-metadata.ts";
import type { EditingTime } from "../../src/client/docx-metadata.ts";
import type { MetadataTemplate } from "../../src/shared/resume-types.ts";

vi.stubGlobal("Blob", NodeBlob);
const EMPTY_TEMPLATE: MetadataTemplate = { coreXml: null, appXml: null };
afterEach(() => vi.restoreAllMocks());

it.each([null, 0, 5, 30, 60, 999999])("stamps the chosen editing time with dates that span it for %s", async (minutes) => {
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  const expected = minutes ?? 20;
  const zip = await stamp(included(minutes));
  const core = await zip.file("docProps/core.xml")!.async("string");
  const created = core.match(/<dcterms:created[^>]*>([^<]*)/)![1]!;
  const modified = core.match(/<dcterms:modified[^>]*>([^<]*)/)![1]!;
  expect(created).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
  expect(Date.parse(modified) - Date.parse(created)).toBe(expected * 60000);
  expect(await zip.file("docProps/app.xml")!.async("string")).toContain(`<TotalTime>${expected}</TotalTime>`);
});

it("clamps TotalTime to the date gap when the template has no dates to stamp", async () => {
  const template = await buildTemplate();
  template.coreXml = template.coreXml!.replace(/<dcterms:created[^>]*>[^<]*<\/dcterms:created>/, "").replace(/<dcterms:modified[^>]*>[^<]*<\/dcterms:modified>/, "");
  const zip = await stamp(included(60), template);
  expect(await zip.file("docProps/app.xml")!.async("string")).toContain("<TotalTime>0</TotalTime>");
});

it.each([false, true])("leaves out editing time and both dates when switched off, template=%s", async (useTemplate) => {
  const template = useTemplate ? await buildTemplate() : EMPTY_TEMPLATE;
  const zip = await stamp(EDITING_OFF, template, "Ana");
  const core = await zip.file("docProps/core.xml")!.async("string");
  const app = await zip.file("docProps/app.xml")!.async("string");
  expect(core).not.toContain("dcterms:created");
  expect(core).not.toContain("dcterms:modified");
  expect(app).not.toContain("TotalTime");
  expect(core).toContain("<dc:creator>Ana</dc:creator>");
  expect(new DOMParser().parseFromString(core, "application/xml").getElementsByTagName("parsererror")).toHaveLength(0);
});

it.each([false, true])("replaces authors with escaped XML, template=%s", async (useTemplate) => {
  const template = useTemplate ? await buildTemplate() : EMPTY_TEMPLATE;
  const zip = await stamp(included(5), template, 'Ana & "Bo" <X>');
  const core = await zip.file("docProps/core.xml")!.async("string");
  expect(core).toContain("Ana &amp; &quot;Bo&quot; &lt;X&gt;");
  const xml = new DOMParser().parseFromString(core, "application/xml");
  expect(xml.getElementsByTagName("dc:creator")[0]?.textContent).toBe('Ana & "Bo" <X>');
  expect(xml.getElementsByTagName("cp:lastModifiedBy")[0]?.textContent).toBe('Ana & "Bo" <X>');
});

it("preserves generated authors when the name is empty", async () => {
  const zip = await stamp(included(5), EMPTY_TEMPLATE, "");
  const core = await zip.file("docProps/core.xml")!.async("string");
  expect(core).toContain("<dc:creator>Un-named</dc:creator>");
  expect(core).toContain("<cp:lastModifiedBy>Un-named</cp:lastModifiedBy>");
});

it.each(["  ", null])("preserves template authors and other metadata for name %j", async (authorName) => {
  const template = await buildTemplate();
  const zip = await stamp(included(5), template, authorName);
  expect(await zip.file("docProps/core.xml")!.async("string")).toContain("Template Author");
  expect(await zip.file("docProps/app.xml")!.async("string")).toContain("Microsoft Office Word");
});

it("inserts missing author elements and handles self-closing app properties", async () => {
  const template = await buildTemplate();
  template.coreXml = template.coreXml!.replace(/<dc:creator[^>]*>.*?<\/dc:creator>/, "").replace(/<cp:lastModifiedBy[^>]*>.*?<\/cp:lastModifiedBy>/, "");
  template.appXml = '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"/>';
  const zip = await stamp(included(5), template, "Ana $& O'Neil");
  expect(await zip.file("docProps/core.xml")!.async("string")).toContain("<dc:creator>Ana $&amp; O&apos;Neil</dc:creator>");
  expect(await zip.file("docProps/app.xml")!.async("string")).toContain("<TotalTime>5</TotalTime>");
});

it("returns invalid documents unchanged and logs the error name and message", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const blob = new Blob(["not zip"]);
  expect(await applyDocxMetadata(blob, { template: EMPTY_TEMPLATE, editingTime: included(null), authorName: "" })).toBe(blob);
  expect(log).toHaveBeenCalledWith(expect.stringContaining("Failed to apply DOCX metadata"), expect.stringMatching(/^Error: .+/));
});

it("validates editing minutes with the exact user message", () => {
  for (const raw of ["", "AUTO", " auto "]) expect(resolveEditingTime(true, raw)).toEqual(included(null));
  for (const raw of ["0", "45", "1000000"]) expect(resolveEditingTime(true, raw)).toEqual(included(Number(raw)));
  for (const raw of ["-1", "1.5", "banana", "1000001", "9007199254740991", "9".repeat(309)]) expect(() => resolveEditingTime(true, raw)).toThrow('Document editing time must be "auto" or a whole number of minutes from 0 to 1000000.');
});

it("ignores the minutes box when editing time is switched off", () => {
  for (const raw of ["auto", "45", "banana"]) expect(resolveEditingTime(false, raw)).toEqual(EDITING_OFF);
});

const EDITING_OFF: EditingTime = { include: false, minutes: null };

function included(minutes: number | null): EditingTime {
  return { include: true, minutes };
}

async function stamp(editingTime: EditingTime, template = EMPTY_TEMPLATE, authorName: string | null = "Ana"): Promise<JSZip> {
  const blob = await Packer.toBlob(new Document({ sections: [{ children: [new Paragraph("x")] }] }));
  const stamped = await applyDocxMetadata(blob, { template, editingTime, authorName });
  return JSZip.loadAsync(await stamped.arrayBuffer());
}

async function buildTemplate(): Promise<MetadataTemplate> {
  const zip = await stamp(included(5));
  const coreXml = (await zip.file("docProps/core.xml")!.async("string")).replace(/Ana/g, "Template Author");
  return { coreXml, appXml: '<Properties><Application>Microsoft Office Word</Application><TotalTime>7</TotalTime></Properties>' };
}

