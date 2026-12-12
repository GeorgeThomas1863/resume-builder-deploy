const FETCH_TIMEOUT_MS = 15000;
const OPENAI_DOCS_BASE = "https://developers.openai.com/api/docs/models/";

export interface CompatResult {
  compatible: boolean;
  reason: string | null;
}
export interface ModelInfo {
  id: string;
  capabilities?: { structured_outputs?: { supported?: boolean | null } | null } | null;
  lifecycle?: string | null;
  line?: string | null;
  created_at?: string;
  shutdown_date?: string | number | null;
}

export const checkAnthropicModelCompat = (modelInfo: ModelInfo | null | undefined) => {
  const caps = modelInfo?.capabilities;
  if (!caps || typeof caps !== "object") return buildResult(false, "capabilities not reported");
  if (typeof caps.structured_outputs?.supported !== "boolean") return buildResult(false, "capabilities not reported (structured_outputs)");
  if (!caps.structured_outputs.supported) return buildResult(false, "structured outputs not supported");
  return buildResult(true, null);
};

export const fetchOpenAIModelCompat = async (modelId: string) => {
  if (!modelId || typeof modelId !== "string") return buildResult(false, "could not confirm: no model id");

  const urls = [`${OPENAI_DOCS_BASE}${modelId}.md`, `${OPENAI_DOCS_BASE}${modelId}`];
  let lastReason = "page not reachable";

  for (const url of urls) {
    const page = await fetchPageText(url);
    if (page.error !== undefined) {
      lastReason = page.error;
      continue;
    }
    const verdict = judgeOpenAIPage(page.text, modelId);
    if (verdict.parsed) return verdict.result;
    lastReason = verdict.result.reason ?? "not compatible";
  }

  return buildResult(false, `could not confirm ${modelId}: ${lastReason}`);
};

const fetchPageText = async (url: string): Promise<{ text: string; error?: never } | { error: string; text?: never }> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res || !res.ok) return { error: `HTTP ${res?.status ?? "error"} from ${url}` };
    return { text: await res.text() };
  } catch (error) {
    return { error: `fetch failed (${error instanceof Error ? error.message : String(error)})` };
  } finally {
    clearTimeout(timer);
  }
};

const judgeOpenAIPage = (text: string, modelId: string) => {
  const endpoints = parseEndpointTable(text);
  const supportedFeatures = parseFeatureList(text, "Supported features");
  const unsupportedFeatures = parseFeatureList(text, "Unsupported features");

  if (!endpoints.size || (!supportedFeatures.length && !unsupportedFeatures.length)) {
    return { parsed: false, result: buildResult(false, "page has no endpoint or feature list") };
  }

  const problems = [];
  if (endpoints.get("responses") !== true) problems.push("Responses API not listed as supported");
  if (!supportedFeatures.includes("structured_outputs")) problems.push("Structured outputs not listed as supported");

  if (problems.length) return { parsed: true, result: buildResult(false, `${modelId}: ${problems.join("; ")}`) };
  return { parsed: true, result: buildResult(true, null) };
};

const parseEndpointTable = (text: string) => {
  const map = new Map<string, boolean>();
  const lines = text.split("\n");
  for (const line of lines) {
    const cells = line.split("|");
    for (let i = 0; i < cells.length; i++) cells[i] = cells[i]!.trim();
    if (cells.length < 5) continue;
    const name = cells[1]!;
    const route = cells[2]!;
    const support = cells[3]!;
    if (!route.startsWith("`v1/")) continue;
    map.set(name.toLowerCase(), support === "Supported");
  }
  return map;
};

const parseFeatureList = (text: string, heading: string) => {
  const lines = text.split("\n");
  const items = [];
  let inSection = false;
  for (const line of lines) {
    if (line.startsWith("#")) {
      inSection = line.replace(/^#+\s*/, "").trim().toLowerCase() === heading.toLowerCase();
      continue;
    }
    if (inSection && line.startsWith("- ")) items.push(line.slice(2).trim().toLowerCase());
  }
  return items;
};

function buildResult(compatible: boolean, reason: string | null): CompatResult {
  return { compatible, reason };
}
