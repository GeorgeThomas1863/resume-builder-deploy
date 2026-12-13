import { AlignmentType, BorderStyle, Document, LineRuleType, Packer, Paragraph, TabStopType, TextRun } from "docx";
import type { IRunOptions } from "docx";
import type { AiResume } from "../shared/resume-types.ts";
import type { PersonalDetails } from "./personal-details.ts";

const RIGHT_TAB = [{ type: TabStopType.RIGHT, position: 10800 }];

export async function buildResumeDocx(resume: AiResume, personal: PersonalDetails, verbose: boolean): Promise<Blob> {
  return Packer.toBlob(buildDocument(buildParagraphs(resume, personal, verbose)));
}

function buildDocument(children: Paragraph[]): Document {
  return new Document({ sections: [{ properties: { page: { margin: { top: 720, bottom: 720, left: 720, right: 720 } } }, children }] });
}

function buildParagraphs(resume: AiResume, personal: PersonalDetails, verbose: boolean): Paragraph[] {
  const paragraphs = buildHeader(personal);
  pushHeading(paragraphs, "Summary", 0, 100);
  paragraphs.push(buildParagraph([buildRun(resume.summary)], 0, 120));
  pushSkills(paragraphs, resume.skills);
  pushHeading(paragraphs, "Professional Experience", 280, 120);
  for (const job of resume.experience ?? []) pushJob(paragraphs, job, verbose);
  pushHeading(paragraphs, "Education", 280, 120);
  pushEducation(paragraphs, resume.education);
  return paragraphs;
}

function buildHeader({ name, contact }: PersonalDetails): Paragraph[] {
  const paragraphs = [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 0, after: 0 }, children: [buildRun(name, { bold: true, size: 32 })] })];
  if (contact.length) paragraphs.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 0, after: 240 }, children: [buildRun(contact.join("  |  "))] }));
  return paragraphs;
}

function pushSkills(paragraphs: Paragraph[], skills: AiResume["skills"]): void {
  if (!skills?.length) return;
  pushHeading(paragraphs, "Skills", 280, 100);
  for (const skill of skills) paragraphs.push(buildParagraph([buildRun(`${skill.category ?? ""}: `, { bold: true }), buildRun(skill.items?.join(", ") ?? "", { bold: false })], 0, 40));
}

function pushJob(paragraphs: Paragraph[], job: AiResume["experience"][number], verbose: boolean): void {
  const runs = [new TextRun({ text: " " }), buildRun(`- ${job.role ?? ""}`, { bold: true })];
  if (job.company) runs.push(buildRun(`, ${job.company}`));
  paragraphs.push(buildDatedLine(runs, job.timeframe, 160));
  pushScope(paragraphs, job.scope, verbose);
  for (const bullet of job.bullets ?? []) paragraphs.push(new Paragraph({ bullet: { level: 0 }, children: [buildRun(bullet)], spacing: { before: 20, after: 0 } }));
}

function pushScope(paragraphs: Paragraph[], scope: string | undefined, verbose: boolean): void {
  const text = scope?.trim() ?? "";
  if (verbose && text) paragraphs.push(buildParagraph([buildRun(text, { italics: true })], 0, 40));
}

function pushEducation(paragraphs: Paragraph[], education: AiResume["education"]): void {
  let index = 0;
  for (const entry of education ?? []) {
    paragraphs.push(buildDatedLine([buildRun(`${entry.school ?? ""}, ${entry.degree ?? ""}`, { bold: true })], entry.timeframe, index === 0 ? 0 : 160));
    index++;
  }
}

function pushHeading(paragraphs: Paragraph[], title: string, before: number, after: number): void {
  paragraphs.push(buildRule(before, 40), buildParagraph([buildRun(title, { bold: true })], 0, 0), buildRule(40, after));
}

function buildRule(before: number, after: number): Paragraph {
  return new Paragraph({ border: { bottom: { color: "000000", space: 0, style: BorderStyle.SINGLE, size: 1 } }, spacing: { before, after, line: 20, lineRule: LineRuleType.EXACT } });
}

function buildDatedLine(runs: TextRun[], date: string, before: number): Paragraph {
  return new Paragraph({ children: [...runs, buildRun(`\t${date ?? ""}`, { bold: true, italics: true })], tabStops: RIGHT_TAB, spacing: { before, after: 0 } });
}

function buildParagraph(children: TextRun[], before: number, after: number): Paragraph {
  return new Paragraph({ children, spacing: { before, after } });
}

function buildRun(text: string, options: IRunOptions = {}): TextRun {
  return new TextRun({ text: text ?? "", font: "Times New Roman", size: 22, ...options });
}
