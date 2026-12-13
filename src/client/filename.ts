const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function buildResumeFileName(company: string, title: string, fullName: string): string {
  const now = new Date();
  const titleWords = normalizeText(title).trim().split(/\s+/).slice(0, 3).join("_");
  const nameWords = normalizeText(fullName).trim().split(/\s+/);
  return `${sanitizePart(company) || "Company"}_${sanitizePart(titleWords) || "Role"}_Resume_${sanitizePart(nameWords[nameWords.length - 1] ?? "") || "User"}_${MONTHS[now.getMonth()]}${now.getFullYear()}.docx`;
}

const DOWNLOAD_COUNTS_KEY = "resumeDownloadCounts";

// Adds _1, _2... when this browser has already downloaded the same name; it cannot see files on disk
export function numberRepeatDownload(fileName: string): string {
  const counts = loadDownloadCounts();
  const timesBefore = counts[fileName] ?? 0;
  counts[fileName] = timesBefore + 1;
  saveDownloadCounts(counts);
  if (timesBefore === 0) return fileName;
  return fileName.replace(/(\.docx)?$/, `_${timesBefore}$1`);
}

function loadDownloadCounts(): Record<string, number> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(DOWNLOAD_COUNTS_KEY) ?? "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Record<string, number>;
  } catch {
    // Unreadable storage falls back to an empty list
  }
  return {};
}

function saveDownloadCounts(counts: Record<string, number>): void {
  try {
    localStorage.setItem(DOWNLOAD_COUNTS_KEY, JSON.stringify(counts));
  } catch {
    // Storage full or blocked: the download still goes ahead without numbering
  }
}

function sanitizePart(value: string): string {
  return normalizeText(value).replace(/[^a-zA-Z0-9_-]/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "");
}

function normalizeText(value: string): string {
  return typeof value === "string" ? value : "";
}
