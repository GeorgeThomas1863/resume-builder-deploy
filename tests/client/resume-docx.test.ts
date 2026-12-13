import { afterEach, expect, it, vi } from "vitest";
import { Blob as NodeBlob } from "node:buffer";
import JSZip from "jszip";
import { buildResumeDocx } from "../../src/client/resume-docx.ts";
import type { AiResume } from "../../src/shared/resume-types.ts";
import type { PersonalDetails } from "../../src/client/personal-details.ts";

vi.stubGlobal("Blob", NodeBlob);
afterEach(() => vi.restoreAllMocks());

const PERSONAL: PersonalDetails = { name: "Ana Doe", contact: ["a@example.com", "City"], otherContact: [] };

it("renders all jobs, degrees, contacts, rules and original typography", async () => {
  const resume = buildResume();
  const xml = await readDocument(resume, false);
  expect(xml.querySelectorAll("sectPr pgMar")[0]?.getAttribute("w:top")).toBe("720");
  expect(findParagraph(xml, "a@example.com  |  City")).toBeDefined();
  for (let i = 0; i < 9; i++) expect(findParagraph(xml, ` - Role${i}, Company\t2020`)).toBeDefined();
  for (let i = 0; i < 3; i++) expect(findParagraph(xml, `School${i}, Degree\t2010`)).toBeDefined();
  expect(xml.querySelectorAll("pBdr bottom")).toHaveLength(8);
  expect(xml.querySelectorAll("tabs tab")).toHaveLength(12);
  for (const tab of xml.querySelectorAll("tabs tab")) expect(tab.getAttribute("w:pos")).toBe("10800");
  const name = findParagraph(xml, "Ana Doe")!;
  expect(name.querySelector("sz")?.getAttribute("w:val")).toBe("32");
  expect(name.querySelector("rFonts")?.getAttribute("w:ascii")).toBe("Times New Roman");
  expect(xml.documentElement.textContent).not.toContain("HIDDEN_HEADLINE");
});

it("adds only trimmed nonempty verbose scopes between header and bullets", async () => {
  const resume = buildResume();
  const verbose = await readDocument(resume, true);
  const scope = findParagraph(verbose, "Scope")!;
  expect(scope.querySelector("i")).not.toBeNull();
  expect(scope.previousElementSibling?.textContent).toBe(" - Role0, Company\t2020");
  expect(scope.nextElementSibling?.textContent).toBe("Did work");
  expect(findParagraph(await readDocument(resume, false), "Scope")).toBeUndefined();
});

it("omits empty contact and tolerates missing fields without undefined text", async () => {
  const resume = buildResume();
  resume.experience = [{} as AiResume["experience"][number]];
  resume.education = [{} as AiResume["education"][number]];
  const xml = await readDocument(resume, true, { name: "Ana Doe", contact: [], otherContact: [] });
  expect(findParagraph(xml, "a@example.com  |  City")).toBeUndefined();
  expect(xml.querySelectorAll("jc")).toHaveLength(1);
  expect(xml.documentElement.textContent).not.toContain("undefined");
  expect(findParagraph(xml, " - \t")).toBeDefined();
});

it("matches classic and verbose layouts when scopes are absent", async () => {
  const resume = buildResume();
  for (const job of resume.experience) job.scope = "  ";
  expect((await readDocument(resume, true)).documentElement.outerHTML).toBe((await readDocument(resume, false)).documentElement.outerHTML);
});

function buildResume(): AiResume {
  const resume: AiResume = { summary: "Summary text", skills: [{ category: "Tools", items: ["Git", "Excel"] }], experience: [], education: [], targetCompany: "", targetTitle: "", headline: "HIDDEN_HEADLINE" };
  for (let i = 0; i < 9; i++) resume.experience.push({ role: `Role${i}`, company: "Company", timeframe: "2020", bullets: ["Did work"], scope: i === 0 ? "  Scope  " : " " });
  for (let i = 0; i < 3; i++) resume.education.push({ school: `School${i}`, degree: "Degree", timeframe: "2010" });
  return resume;
}

async function readDocument(resume: AiResume, verbose: boolean, personal = PERSONAL): Promise<XMLDocument> {
  const zip = await JSZip.loadAsync(await (await buildResumeDocx(resume, personal, verbose)).arrayBuffer());
  return new DOMParser().parseFromString(await zip.file("word/document.xml")!.async("string"), "application/xml");
}

function findParagraph(xml: XMLDocument, text: string): Element | undefined {
  for (const paragraph of xml.getElementsByTagName("w:p")) {
    let actual = "";
    for (const node of paragraph.querySelectorAll("r t, r tab")) actual += node.localName === "tab" ? "\t" : node.textContent;
    if (actual === text) return paragraph;
  }
  return undefined;
}


