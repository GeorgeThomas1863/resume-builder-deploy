import { writeFile } from "node:fs/promises";
import { Document, Packer, Paragraph } from "docx";
import { PDFDocument, StandardFonts } from "pdf-lib";

await generateFixtures();

async function generateFixtures(): Promise<void> {
  await writeDocxFixture(3);
  await writeDocxFixture(9);
  await writePdfFixture(buildResumeLines(3));
  await writeFixture("not-a-resume.pdf", "This is plain text, not a PDF document.\n");
}

async function writeDocxFixture(jobCount: number): Promise<void> {
  const paragraphs: Paragraph[] = [];
  for (const line of buildResumeLines(jobCount)) paragraphs.push(new Paragraph(line));
  const document = new Document({ sections: [{ children: paragraphs }] });
  await writeFixture(`resume-${jobCount}-jobs.docx`, await Packer.toBuffer(document));
}

async function writePdfFixture(lines: string[]): Promise<void> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  let page = document.addPage();
  let y = page.getHeight() - 50;
  for (const line of lines) {
    if (y < 50) {
      page = document.addPage();
      y = page.getHeight() - 50;
    }
    page.drawText(line, { x: 40, y, size: 11, font });
    y -= 18;
  }
  await writeFixture("resume-3-jobs.pdf", await document.save());
}

function buildResumeLines(jobCount: number): string[] {
  const lines = [
    "Jordan A. Rivera", "jordan.rivera@example.com", "(555) 010-4477", "Austin, TX",
    "linkedin.com/in/jordan-rivera-example", "Summary", "Project professional improving everyday operations.",
    "Professional Experience",
  ];
  for (let index = 1; index <= jobCount; index++) lines.push(...buildJobLines(index));
  lines.push("Education", "MBA, Example Business School, 2016-2018",
    "BS Business, Fictional State University, 2012-2016",
    "Project Certificate, Imaginary College, 2019-2020", "Skills",
    "Operations: Planning, Reporting, Process improvement", "Tools: Spreadsheets, Documentation, Scheduling");
  return lines;
}

function buildJobLines(index: number): string[] {
  return [
    `Operations Specialist ${index}, Example Company ${index}, ${2026 - index}-${2027 - index}`,
    `- Coordinated project ${index} with a cross-functional team.`,
    `- Improved reporting for department ${index} with clear documentation.`,
    `- Delivered milestone ${index} on schedule and within the planned budget.`,
  ];
}

async function writeFixture(name: string, contents: string | Uint8Array): Promise<void> {
  await writeFile(new URL(name, import.meta.url), contents);
}
