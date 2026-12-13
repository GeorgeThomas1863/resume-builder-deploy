import { NAME_SUFFIXES, NON_NAME_WORDS, REGION_NAMES, SITE_ENDINGS, TOOL_NAMES_LIKE_SITES, US_STATE_CODES } from "./header-words.ts";
import { CONTACT_LABELS, type PiiMatch } from "./pii-model.ts";

// contact: the header items, shown in the finished header. otherContact: contact details the model found elsewhere,
// hidden from the AI but not added to the header
export type PersonalDetails = { name: string; contact: string[]; otherContact: string[] };
export type Placeholder = { token: string; value: string };
export type MaskedResume = { text: string; placeholders: Placeholder[] };

// These patterns are matched anywhere in the text, so each must be unlikely to hide ordinary resume content
const EMAIL_PATTERN = /[\p{L}\p{N}._%+'-]+@(?:(?:[\p{L}\p{N}-]+\.)+\p{L}{2,}|\[\d{1,3}(?:\.\d{1,3}){3}\])/giu;
// A number with a leading "+" and at least 9 digits, such as +44 20 7946 0123. Not after a letter or "+", so "C++17" is
// skipped, and not ending in a "000" group, so amounts such as "+30 000 000" stay visible
const INTERNATIONAL_PHONE_PATTERN = /(?<![\w+])\+(?=(?:[\s.()-]*\d){9})\d{1,3}[\s.-]?(?:\(\d{1,4}\)[\s.-]?)?\d{1,4}(?:[\s.-]?\d{2,5}){1,4}(?<![\s.-]000)\b/g;
const PHONE_PATTERN = /(?:\+\d{1,3}[\s.-]?)?\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g;
// A local number with a leading 0, such as (020) 7946 0123. The area code needs 3+ digits so "01.2019-2021" stays a date
const LOCAL_PHONE_PATTERN = /\(?\b0\d{2,4}\)?[\s.-]\d{3,4}[\s.-]?\d{3,4}\b/g;
// A local number with a 2-digit area code, split by spaces so dates stay visible: French 06 12 34 56 78,
// Australian (02) 5550 0123 or 04 1234 5678
const TWO_DIGIT_AREA_PHONE_PATTERN = /\(?\b0\d\)?(?:(?: \d{2}){4}| \d{4} \d{4})\b/g;
const PROFILE_HOSTS = "linkedin\\.com|github\\.com|gitlab\\.com|twitter\\.com|x\\.com|medium\\.com|behance\\.net|dribbble\\.com|kaggle\\.com|stackoverflow\\.com|instagram\\.com|scholar\\.google\\.com|t\\.me|wa\\.me|bit\\.ly|lnkd\\.in";
// A known profile site counts anywhere, but only with a path after it, so a mention of "GitHub" stays visible
const LINK_PATTERN = new RegExp(`\\b(?:https?:\\/\\/|www\\.|(?:${PROFILE_HOSTS})\\/)[^\\s|,;]+`, "gi");
const DOMAIN_SOURCE = `(?!(?:${joinEscaped(TOOL_NAMES_LIKE_SITES)})\\b)(?:[a-z0-9-]+\\.)+(?:${joinEscaped(SITE_ENDINGS)})`;
// A bare domain with a path, such as "janeportfolio.dev/work", is a link wherever it appears. Not after "/" or "@",
// so the middle of a full link or an email is not matched a second time
const DOMAIN_WITH_PATH_PATTERN = new RegExp(`(?<![\\w.\\/@-])${DOMAIN_SOURCE}\\/[^\\s|,;]+`, "gi");
const CONTACT_PATTERNS = [
  EMAIL_PATTERN, INTERNATIONAL_PHONE_PATTERN, PHONE_PATTERN, LOCAL_PHONE_PATTERN, TWO_DIGIT_AREA_PHONE_PATTERN, LINK_PATTERN,
  DOMAIN_WITH_PATH_PATTERN,
];
// These count only in the header: in body text a bare domain without a path, or "@name", is more likely a tool or a mention
const BARE_DOMAIN_PATTERN = new RegExp(`(?<![\\w.-])${DOMAIN_SOURCE}\\b(?:\\/[^\\s|,;]*)?`, "gi");
const HANDLE_PATTERN = /(?<![\w.])@[A-Za-z0-9_]{2,30}\b/g;
const SHORT_LINKEDIN_PATTERN = /(?<![\w/])in\/[A-Za-z0-9-]+\/?/gi;
const HEADER_CONTACT_PATTERNS = [...CONTACT_PATTERNS, BARE_DOMAIN_PATTERN, HANDLE_PATTERN, SHORT_LINKEDIN_PATTERN];
const WHOLE_CONTACT_PATTERNS = buildWholeValuePatterns(HEADER_CONTACT_PATTERNS);
const RESUME_WORDS = "r[eé]sum[eé]|curriculum vitae|cv";
const RESUME_TITLE_PATTERN = new RegExp(`^(?:${RESUME_WORDS})$`, "i");
// "Resume", credentials such as "MBA" or "RN BSN", and suffixes such as "Jr." or "III" after the name
const TRAILING_NAME_EXTRAS_PATTERN = new RegExp(`(?:\\s+(?:${RESUME_WORDS}|${joinEscaped(NAME_SUFFIXES)})\\.?)+$`, "i");
const NON_NAME_WORD_PATTERN = new RegExp(`\\b(?:${joinEscaped(NON_NAME_WORDS)})\\b`, "i");
const NAME_SEARCH_LINES = 3;
// "City, Region" where each region after a comma is a known state, province or country, so a job title such as
// "Software Engineer, Backend" is not taken for a location and hidden from the AI
const LOCATION_WITH_COMMA_PATTERN = new RegExp(`^\\p{L}[\\p{L} .'-]*(?:,\\s*(?:${joinEscaped(REGION_NAMES)})){1,2}(?:\\s+\\d{5}(?:-\\d{4})?)?$`, "iu");
// "City ST" without a comma only with an upper-case US state code, so "Logged in" is not a location
const LOCATION_WITH_STATE_CODE_PATTERN = new RegExp(`^\\p{L}[\\p{L} .'-]*\\s+(?:${US_STATE_CODES.join("|")})(?:\\s+\\d{5}(?:-\\d{4})?)?$`, "u");
const CONTACT_LABEL_WORDS = "e-?mail address|e-?mail|mail|telephone|phone|cell|mobile|tel|ph|contact|call|linkedin|github|website|web|site|url|portfolio|profile|location|address|li|e|m|t|p|w";
const CONTACT_LABEL_PATTERN = new RegExp(`^(?:${CONTACT_LABEL_WORDS})\\s*:\\s*`, "i");
// A label alone between two contact values, once separators are trimmed, such as "Tel." in "x@y.com Tel. 555-010-9999"
const PACKED_LABEL_PATTERN = new RegExp(`^(?:${CONTACT_LABEL_WORDS})\\.?$`, "i");
const HEADER_SEPARATOR_PATTERN = /\s*[|•·◦▪⋅]\s*|\t|\s{3,}/;
// Where a name on the same line as contact details ends: any header separator, two spaces, or a spaced dash
const NAME_END_PATTERN = /\s*[|•·◦▪⋅]\s*|\t|\s{2,}|\s[–—-]\s/;
const TRAILING_PUNCTUATION_PATTERN = /[.)\]]+$/;
const PACKED_SEPARATOR_CHARS = "\\s\\u200B.,;:|/\\\\•·◦▪⋅●■♦➤~*+>‖│¦｜_=#–—-";
const PACKED_SEPARATOR_EDGES_PATTERN = new RegExp(`^[${PACKED_SEPARATOR_CHARS}]+|[${PACKED_SEPARATOR_CHARS}]+$`, "g");
const MAX_NAME_LENGTH = 50;
const MAX_NAME_WORDS = 5;
const MAX_LOCATION_LENGTH = 40;
const MIN_LAST_NAME_LENGTH = 3;
const NAME_SEARCH_LENGTH = 300;
const NAME_TOKEN = "[NAME]";
const LAST_NAME_TOKEN = "[LAST_NAME]";

// The model's first person near the top wins over the name rules
export function detectPersonalDetails(text: string, matches: PiiMatch[]): PersonalDetails {
  const lines = splitNonEmptyLines(text);
  const otherContact = readModelContact(matches);
  const name = findModelName(matches) || findRuleName(lines, otherContact);
  const headerContact = readHeaderContact(lines, name, otherContact);
  return { name, contact: headerContact.length ? headerContact : findContactMatches(text), otherContact };
}

// Tokens are applied longest value first so a link or email holding the name is replaced whole
export function maskPersonalDetails(text: string, details: PersonalDetails): MaskedResume {
  const placeholders = buildPlaceholders(text, details);
  let masked = text;
  for (const placeholder of sortLongestFirst(placeholders)) masked = maskValue(masked, placeholder);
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

// The first line that is neither a "RESUME" title nor a contact line, so contact written above the name is passed over
function findRuleName(lines: string[], modelContact: string[]): string {
  for (const line of lines.slice(0, NAME_SEARCH_LINES)) {
    if (RESUME_TITLE_PATTERN.test(line) || readContactLine(line, modelContact).length) continue;
    const candidate = readNameCandidate(line);
    return looksLikeName(candidate) ? candidate : "";
  }
  return "";
}

// Text before the first separator, so "Jordan Rivera – Austin, TX" gives the name, and before any comma, so
// "Jordan Rivera, MBA" does not make "MBA" the last name and hide it everywhere. Credentials written without a comma
// ("Jordan Rivera RN BSN"), suffixes and a trailing "Resume" are dropped for the same reason
function readNameCandidate(line: string): string {
  const firstItem = line.split(NAME_END_PATTERN)[0] ?? "";
  return (firstItem.split(",")[0] ?? "").replace(TRAILING_NAME_EXTRAS_PATTERN, "").trim();
}

function readModelContact(matches: PiiMatch[]): string[] {
  const contact: string[] = [];
  for (const { label, value } of matches) {
    if (CONTACT_LABELS.includes(label)) addUnique(contact, value);
  }
  return contact;
}

// A heading such as "Professional Summary" taken as the name would hide "Summary" everywhere as the last name
function looksLikeName(line: string): boolean {
  if (!line || line.length > MAX_NAME_LENGTH || /[\d@/:|]/.test(line) || NON_NAME_WORD_PATTERN.test(line)) return false;
  return line.split(/\s+/).length <= MAX_NAME_WORDS;
}

// Contact lines written directly above the name come first, so the finished header keeps them
function readHeaderContact(lines: string[], name: string, modelContact: string[]): string[] {
  const startIndex = findLineAfterName(lines, name);
  const above = startIndex ? readContactAboveName(lines, startIndex - 1, modelContact) : [];
  return [...above, ...readContactBelowName(lines, startIndex, name, modelContact)];
}

function readContactAboveName(lines: string[], nameIndex: number, modelContact: string[]): string[] {
  let firstIndex = nameIndex;
  while (firstIndex > 0 && readContactLine(lines[firstIndex - 1]!, modelContact).length) firstIndex--;
  const contact: string[] = [];
  for (const line of lines.slice(firstIndex, nameIndex)) contact.push(...readContactLine(line, modelContact));
  return contact;
}

// Contact may follow the name on its own line. After that, one line that is not contact, such as a job title,
// may sit between the name and the contact lines
function readContactBelowName(lines: string[], startIndex: number, name: string, modelContact: string[]): string[] {
  const contact = startIndex ? readContactAfterName(lines[startIndex - 1] ?? "", name, modelContact) : [];
  let skippedTitle = false;
  for (const line of lines.slice(startIndex)) {
    const lineContact = readContactLine(line, modelContact);
    if (lineContact.length) {
      contact.push(...lineContact);
      continue;
    }
    if (contact.length || skippedTitle) break;
    skippedTitle = true;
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

// Letters after the name such as ", MBA" are not contact, so they give an empty list
function readContactAfterName(nameLine: string, name: string, modelContact: string[]): string[] {
  return readContactLine(nameLine.slice(nameLine.indexOf(name) + name.length), modelContact);
}

// Empty when any part of the line is not contact
function readContactLine(line: string, modelContact: string[]): string[] {
  const contact: string[] = [];
  for (const segment of splitHeaderLine(line)) {
    if (isContactItem(segment, modelContact)) {
      contact.push(segment);
      continue;
    }
    const packedContact = splitPackedContact(segment, modelContact);
    if (!packedContact.length) return [];
    contact.push(...packedContact);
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
  if (isLocation(value)) return true;
  for (const modelValue of modelContact) {
    if (modelValue.toLowerCase() === value.toLowerCase()) return true;
  }
  for (const pattern of WHOLE_CONTACT_PATTERNS) {
    if (pattern.test(value)) return true;
  }
  return false;
}

function isLocation(value: string): boolean {
  return isCommaLocation(value) || (looksLikePlace(value) && LOCATION_WITH_STATE_CODE_PATTERN.test(value));
}

// Text between packed contact items needs the comma form: "Employee ID 1234567890" would pass as "City ST"
function isCommaLocation(value: string): boolean {
  return looksLikePlace(value) && LOCATION_WITH_COMMA_PATTERN.test(value);
}

// Rules out job titles such as "Marketing Manager, UK" or "Physician Assistant PA"
function looksLikePlace(value: string): boolean {
  return value.length <= MAX_LOCATION_LENGTH && !NON_NAME_WORD_PATTERN.test(value);
}

// PDF text often joins header items with a single space, a colon, a dash and the like, which HEADER_SEPARATOR_PATTERN
// cannot split on without also splitting "Austin, TX". The segment counts only when the text between matches
// is separators, a location, or a label such as "Tel." (dropped)
function splitPackedContact(segment: string, modelContact: string[]): string[] {
  const found = findPackedMatches(segment, modelContact);
  if (!found.length) return [];
  const contact: string[] = [];
  let gapStart = 0;
  for (const { value, start, end } of [...found, { value: "", start: segment.length, end: segment.length }]) {
    const gap = segment.slice(gapStart, start).replace(PACKED_SEPARATOR_EDGES_PATTERN, "");
    if (isCommaLocation(gap)) contact.push(gap);
    else if (gap && !PACKED_LABEL_PATTERN.test(gap)) return [];
    if (value) contact.push(value);
    gapStart = end;
  }
  return contact;
}

// Each match is blanked out before the next pattern runs, so an email's domain is not matched again as a site
function findPackedMatches(segment: string, modelContact: string[]): { value: string; start: number; end: number }[] {
  const found: { value: string; start: number; end: number }[] = [];
  let leftover = segment;
  for (const pattern of buildPackedContactPatterns(modelContact)) {
    for (const match of leftover.matchAll(pattern)) {
      found.push({ value: match[0].replace(TRAILING_PUNCTUATION_PATTERN, ""), start: match.index, end: match.index + match[0].length });
    }
    leftover = leftover.replace(pattern, (match) => " ".repeat(match.length));
  }
  return found.sort((first, second) => first.start - second.start);
}

// Model values go first so a value the patterns would cut short is taken whole
function buildPackedContactPatterns(modelContact: string[]): RegExp[] {
  const patterns: RegExp[] = [];
  for (const value of modelContact) patterns.push(buildValuePattern(value));
  patterns.push(...HEADER_CONTACT_PATTERNS);
  return patterns;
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

// A location is replaced once: its first copy is the header, and later copies are employer or school cities
function maskValue(text: string, { value, token }: Placeholder): string {
  if (isLocation(value)) return text.replace(new RegExp(buildValuePattern(value).source, "i"), token);
  return text.replace(buildValuePattern(value), token);
}

// Word edges are only enforced where the value itself starts or ends with a word character. Case is ignored
function buildValuePattern(value: string): RegExp {
  const escaped = escapeRegExp(value);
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

function joinEscaped(words: string[]): string {
  const escaped: string[] = [];
  for (const word of words) escaped.push(escapeRegExp(word));
  return escaped.join("|");
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
