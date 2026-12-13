import { CONTACT_LABELS, type PiiMatch } from "./pii-model.ts";

// contact: the header items, shown in the finished header. otherContact: contact details the model found elsewhere,
// hidden from the AI but not added to the header
export type PersonalDetails = { name: string; contact: string[]; otherContact: string[] };
export type Placeholder = { token: string; value: string };
export type MaskedResume = { text: string; placeholders: Placeholder[] };

const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE_PATTERN = /(?:\+\d{1,3}[\s.-]?)?\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g;
const LINK_PATTERN = /\b(?:https?:\/\/|www\.|linkedin\.com\/|github\.com\/)[^\s|,;]+/gi;
const CONTACT_PATTERNS = [EMAIL_PATTERN, PHONE_PATTERN, LINK_PATTERN];
// A bare domain such as "jordanrivera.dev" counts only as a whole header item: in body text it would also match "Node.js"
const BARE_DOMAIN_PATTERN = /(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s|,;]*)?/i;
const WHOLE_CONTACT_PATTERNS = buildWholeValuePatterns([...CONTACT_PATTERNS, BARE_DOMAIN_PATTERN]);
const RESUME_TITLE_PATTERN = /^(?:r[eé]sum[eé]|curriculum vitae|cv)$/i;
const US_STATE_CODES = "AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY";
// "City, State" with a comma, or "City ST" without one when ST is a US state code
const LOCATION_PATTERN = new RegExp(`^[A-Za-z][A-Za-z .'-]*(?:,\\s*[A-Za-z][A-Za-z .]*|\\s+(?:${US_STATE_CODES}))(?:\\s+\\d{5}(?:-\\d{4})?)?$`);
const CONTACT_LABEL_PATTERN = /^(?:e-?mail|phone|cell|mobile|tel|linkedin|github|website|portfolio|location|address)\s*:\s*/i;
const HEADER_SEPARATOR_PATTERN = /\s*[|•·◦▪⋅]\s*|\t|\s{3,}/;
const TRAILING_PUNCTUATION_PATTERN = /[.)\]]+$/;
const MAX_NAME_LENGTH = 50;
const MAX_NAME_WORDS = 5;
const MAX_LOCATION_LENGTH = 40;
const MIN_LAST_NAME_LENGTH = 3;
const NAME_SEARCH_LENGTH = 300;
const NAME_TOKEN = "[NAME]";
const LAST_NAME_TOKEN = "[LAST_NAME]";

// The model's first person near the top wins over the first-line rule: it skips titles like "RESUME"
// and letters after the name like ", MBA"
export function detectPersonalDetails(text: string, matches: PiiMatch[]): PersonalDetails {
  const lines = splitNonEmptyLines(text);
  const name = findModelName(matches) || findRuleName(lines);
  const otherContact = readModelContact(matches);
  const headerContact = readHeaderContact(lines, findLineAfterName(lines, name), otherContact);
  return { name, contact: headerContact.length ? headerContact : findContactMatches(text), otherContact };
}

// Tokens are applied longest value first so a link or email holding the name is replaced whole
export function maskPersonalDetails(text: string, details: PersonalDetails): MaskedResume {
  const placeholders = buildPlaceholders(text, details);
  let masked = text;
  for (const { token, value } of sortLongestFirst(placeholders)) masked = masked.replace(buildValuePattern(value), token);
  return { text: masked, placeholders };
}

export function restorePersonalDetails<T>(value: T, placeholders: Placeholder[]): T {
  if (typeof value === "string") return restoreText(value, placeholders) as T;
  if (Array.isArray(value)) return restoreArray(value, placeholders) as T;
  if (value && typeof value === "object") return restoreObject(value as Record<string, unknown>, placeholders) as T;
  return value;
}

function splitNonEmptyLines(text: string): string[] {
  const lines: string[] = [];
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (trimmed) lines.push(trimmed);
  }
  return lines;
}

function findModelName(matches: PiiMatch[]): string {
  for (const { label, value, start } of matches) {
    if (label === "PERSON" && start < NAME_SEARCH_LENGTH) return value;
  }
  return "";
}

function findRuleName(lines: string[]): string {
  const nameLine = (RESUME_TITLE_PATTERN.test(lines[0] ?? "") ? lines[1] : lines[0]) ?? "";
  return looksLikeName(nameLine) ? nameLine : "";
}

function readModelContact(matches: PiiMatch[]): string[] {
  const contact: string[] = [];
  for (const { label, value } of matches) {
    if (CONTACT_LABELS.includes(label)) addUnique(contact, value);
  }
  return contact;
}

function findLineAfterName(lines: string[], name: string): number {
  if (!name) return 0;
  for (const [index, line] of lines.entries()) {
    if (line.includes(name)) return index + 1;
  }
  return 0;
}

function looksLikeName(line: string): boolean {
  if (!line || line.length > MAX_NAME_LENGTH || /[\d@/:|]/.test(line)) return false;
  return line.split(/\s+/).length <= MAX_NAME_WORDS;
}

// One line that is not contact, such as a job title, may sit between the name and the contact lines
function readHeaderContact(lines: string[], startIndex: number, modelContact: string[]): string[] {
  const contact: string[] = [];
  let skippedTitle = false;
  for (const line of lines.slice(startIndex)) {
    const segments = splitHeaderLine(line);
    if (segments.every((segment) => isContactItem(segment, modelContact))) {
      contact.push(...segments);
      continue;
    }
    if (contact.length || skippedTitle) break;
    skippedTitle = true;
  }
  return contact;
}

function splitHeaderLine(line: string): string[] {
  const segments: string[] = [];
  for (const segment of line.split(HEADER_SEPARATOR_PATTERN)) {
    if (segment.trim()) segments.push(segment.trim());
  }
  return segments;
}

function isContactItem(segment: string, modelContact: string[]): boolean {
  const value = segment.replace(CONTACT_LABEL_PATTERN, "");
  if (value.length <= MAX_LOCATION_LENGTH && LOCATION_PATTERN.test(value)) return true;
  for (const modelValue of modelContact) {
    if (modelValue.toLowerCase() === value.toLowerCase()) return true;
  }
  for (const pattern of WHOLE_CONTACT_PATTERNS) {
    if (pattern.test(value)) return true;
  }
  return false;
}

function findContactMatches(text: string): string[] {
  const matches: string[] = [];
  for (const pattern of CONTACT_PATTERNS) {
    for (const match of text.matchAll(pattern)) addUnique(matches, match[0].replace(TRAILING_PUNCTUATION_PATTERN, ""));
  }
  return matches;
}

function buildPlaceholders(text: string, { name, contact, otherContact }: PersonalDetails): Placeholder[] {
  const placeholders = buildNamePlaceholders(name.trim());
  const contactValues = collectContactValues([...contact, ...otherContact, ...findContactMatches(text)], placeholders);
  for (const [index, value] of contactValues.entries()) placeholders.push({ token: `[CONTACT_${index + 1}]`, value });
  return placeholders;
}

function buildNamePlaceholders(fullName: string): Placeholder[] {
  if (!fullName) return [];
  const placeholders = [{ token: NAME_TOKEN, value: fullName }];
  const words = fullName.split(/\s+/);
  const lastName = words.length > 1 ? words[words.length - 1] ?? "" : "";
  if (lastName.length >= MIN_LAST_NAME_LENGTH) placeholders.push({ token: LAST_NAME_TOKEN, value: lastName });
  return placeholders;
}

function collectContactValues(candidates: string[], namePlaceholders: Placeholder[]): string[] {
  const seen = new Set<string>();
  for (const { value } of namePlaceholders) seen.add(value.toLowerCase());
  const values: string[] = [];
  for (const candidate of candidates) {
    const value = candidate.trim();
    if (!value || seen.has(value.toLowerCase())) continue;
    seen.add(value.toLowerCase());
    values.push(value);
  }
  return values;
}

function sortLongestFirst(placeholders: Placeholder[]): Placeholder[] {
  return [...placeholders].sort((first, second) => second.value.length - first.value.length);
}

// Word edges are only enforced where the value itself starts or ends with a word character. Case is ignored
function buildValuePattern(value: string): RegExp {
  const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const start = /^\w/.test(value) ? "\\b" : "";
  const end = /\w$/.test(value) ? "\\b" : "";
  return new RegExp(`${start}${escaped}${end}`, "gi");
}

function restoreText(text: string, placeholders: Placeholder[]): string {
  let restored = text;
  // The AI sometimes changes a placeholder's case. A function replacement keeps "$" in a value literal
  for (const { token, value } of placeholders) restored = restored.replace(buildValuePattern(token), () => value);
  return restored;
}

function restoreArray(values: unknown[], placeholders: Placeholder[]): unknown[] {
  const restored: unknown[] = [];
  for (const value of values) restored.push(restorePersonalDetails(value, placeholders));
  return restored;
}

function restoreObject(value: Record<string, unknown>, placeholders: Placeholder[]): Record<string, unknown> {
  const restored: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) restored[key] = restorePersonalDetails(entry, placeholders);
  return restored;
}

function addUnique(values: string[], value: string): void {
  if (value && !values.includes(value)) values.push(value);
}

function buildWholeValuePatterns(patterns: RegExp[]): RegExp[] {
  const wholePatterns: RegExp[] = [];
  for (const pattern of patterns) wholePatterns.push(new RegExp(`^(?:${pattern.source})$`, pattern.flags.replace("g", "")));
  return wholePatterns;
}
