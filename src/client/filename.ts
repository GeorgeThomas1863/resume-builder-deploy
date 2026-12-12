const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function buildResumeFileName(company: string, title: string, fullName: string): string {
  const now = new Date();
  const titleWords = normalizeText(title).trim().split(/\s+/).slice(0, 3).join("_");
  const nameWords = normalizeText(fullName).trim().split(/\s+/);
  return `${sanitizePart(company) || "Company"}_${sanitizePart(titleWords) || "Role"}_Resume_${sanitizePart(nameWords[nameWords.length - 1] ?? "") || "User"}_${MONTHS[now.getMonth()]}${now.getFullYear()}.docx`;
}

function sanitizePart(value: string): string {
  return normalizeText(value).replace(/[^a-zA-Z0-9_-]/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "");
}

function normalizeText(value: string): string {
  return typeof value === "string" ? value : "";
}
