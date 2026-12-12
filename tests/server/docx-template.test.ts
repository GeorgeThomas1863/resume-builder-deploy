import JSZip from "jszip";
import type { Request, Response } from "express";
import { afterEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ readFile: vi.fn() }));
vi.mock("node:fs/promises", () => ({ readFile: mocks.readFile }));
import { loadDocxTemplate, docxTemplateController } from "../../src/server/docx-template.ts";

afterEach(() => { vi.restoreAllMocks(); mocks.readFile.mockReset(); });
async function supplyTemplate(zip: JSZip) {
  mocks.readFile.mockResolvedValue(await zip.generateAsync({ type: "nodebuffer" }));
  return "owner-template.docx";
}
it("loads both metadata parts and serves cached strings without rereading", async () => {
  const zip = new JSZip(); zip.file("docProps/core.xml", "<core>Owner</core>"); zip.file("docProps/app.xml", "<app/>");
  const expected = { coreXml: "<core>Owner</core>", appXml: "<app/>" };
  expect(await loadDocxTemplate(await supplyTemplate(zip))).toEqual(expected);
  mocks.readFile.mockRejectedValue(new Error("removed"));
  const res = { json: vi.fn() } as unknown as Response;
  docxTemplateController({} as Request, res, vi.fn());
  expect(res.json).toHaveBeenCalledWith(expected);
  expect(mocks.readFile).toHaveBeenCalledOnce();
});
it("returns null for a missing ZIP entry", async () => {
  const zip = new JSZip(); zip.file("docProps/core.xml", "<core/>");
  expect(await loadDocxTemplate(await supplyTemplate(zip))).toEqual({ coreXml: "<core/>", appXml: null });
});
it("returns nulls without a configured template", async () => {
  expect(await loadDocxTemplate(undefined)).toEqual({ coreXml: null, appXml: null });
  expect(mocks.readFile).not.toHaveBeenCalled();
});
it("warns once with path and reason for an unreadable template", async () => {
  mocks.readFile.mockRejectedValue(new Error("ENOENT: missing"));
  const warn = vi.spyOn(console,"warn").mockImplementation(() => {});
  expect(await loadDocxTemplate("missing.docx")).toEqual({ coreXml: null, appXml: null });
  expect(warn).toHaveBeenCalledOnce();
  expect(warn.mock.calls[0]![0]).toContain("missing.docx");
  expect(warn.mock.calls[0]![0]).toContain("ENOENT");
});
it("warns once for a bad ZIP", async () => {
  mocks.readFile.mockResolvedValue(Buffer.from("bad zip"));
  const warn = vi.spyOn(console,"warn").mockImplementation(() => {});
  expect(await loadDocxTemplate("bad.docx")).toEqual({ coreXml: null, appXml: null });
  expect(warn).toHaveBeenCalledOnce(); expect(warn.mock.calls[0]![0]).toContain("bad.docx");
});
