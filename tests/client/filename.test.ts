import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { buildResumeFileName, numberRepeatDownload } from "../../src/client/filename.ts";

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("numbers repeat downloads of the same name and leaves new names plain", () => {
  expect(numberRepeatDownload("A_Resume_Dec2026.docx")).toBe("A_Resume_Dec2026.docx");
  expect(numberRepeatDownload("A_Resume_Dec2026.docx")).toBe("A_Resume_Dec2026_1.docx");
  expect(numberRepeatDownload("A_Resume_Dec2026.docx")).toBe("A_Resume_Dec2026_2.docx");
  expect(numberRepeatDownload("B_Resume_Dec2026.docx")).toBe("B_Resume_Dec2026.docx");
});

it("ignores unreadable or blocked storage", () => {
  localStorage.setItem("resumeDownloadCounts", "not json");
  expect(numberRepeatDownload("A.docx")).toBe("A.docx");
  expect(numberRepeatDownload("A.docx")).toBe("A_1.docx");
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("full");
  });
  expect(numberRepeatDownload("C.docx")).toBe("C.docx");
});
it("uses first three title words and last name with RB sanitization", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 11));
  expect(buildResumeFileName("Acme & Sons!!", "Senior Software Engineer II", " Ana O'Brien ")).toBe("Acme_Sons_Senior_Software_Engineer_Resume_O_Brien_Dec2026.docx");
  expect(buildResumeFileName("", "", "")).toBe("Company_Role_Resume_User_Dec2026.docx");
  expect(buildResumeFileName("__A--B__", "VP,   Sales", "Jane Doe")).toBe("A--B_VP_Sales_Resume_Doe_Dec2026.docx");
  expect(buildResumeFileName(undefined as unknown as string, undefined as unknown as string, undefined as unknown as string)).toBe("Company_Role_Resume_User_Dec2026.docx");
});
