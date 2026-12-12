import { afterEach, expect, it, vi } from "vitest";
import { buildResumeFileName } from "../../src/client/filename.ts";

afterEach(() => vi.useRealTimers());
it("uses first three title words and last name with RB sanitization", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 11));
  expect(buildResumeFileName("Acme & Sons!!", "Senior Software Engineer II", " Ana O'Brien ")).toBe("Acme_Sons_Senior_Software_Engineer_Resume_O_Brien_Dec2026.docx");
  expect(buildResumeFileName("", "", "")).toBe("Company_Role_Resume_User_Dec2026.docx");
  expect(buildResumeFileName("__A--B__", "VP,   Sales", "Jane Doe")).toBe("A--B_VP_Sales_Resume_Doe_Dec2026.docx");
  expect(buildResumeFileName(undefined as unknown as string, undefined as unknown as string, undefined as unknown as string)).toBe("Company_Role_Resume_User_Dec2026.docx");
});
