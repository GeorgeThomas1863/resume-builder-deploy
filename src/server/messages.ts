import { readFile } from "node:fs/promises";
import type { Provider } from "../shared/models.ts";

export interface Message { role: "system" | "user" | "assistant"; content: string }
export interface JsonSchema {
  [key: string]: unknown;
  type: string;
  description?: string;
  required?: string[];
  properties?: Record<string, JsonSchema>;
  items?: JsonSchema;
  additionalProperties?: boolean;
}
export interface NamedSchema { name: string; schema: JsonSchema }
export interface LocalSchema { type: "json_schema"; json_schema: NamedSchema }
export type SchemaFormat = NamedSchema | LocalSchema;
const promptCache = new Map<string, Promise<string>>();

export async function buildMessageInput(resumeText: string, jobInput: string, verbose = false): Promise<Message[]> {
  if (!jobInput) throw new Error("Cannot build resume message: jobInput is required");
  const prompt = await loadPrompt(`builder-upload${verbose ? "-verbose" : ""}.md`);
  return [{ role: "system", content: prompt }, { role: "user", content: buildBuilderUserContent(resumeText, jobInput) }];
}

export async function buildScreenerMessageInput(builderMessages: Message[], draftText: string, verbose = false): Promise<Message[]> {
  const builderUser = findBuilderUserContent(builderMessages);
  if (!draftText) throw new Error("Cannot build screener message: draft is required");
  const prompt = await loadPrompt(`screener-upload${verbose ? "-verbose" : ""}.md`);
  return [{ role: "system", content: prompt }, { role: "user", content: `${builderUser}\n\n<draft_resume>${draftText}</draft_resume>` }];
}

export function buildSchema(aiType: Provider, isScreener = false, verbose = false): SchemaFormat {
  const baseSchema = buildBaseSchemaUpload(verbose);
  const schema = isScreener ? buildScreenerSchema(baseSchema) : baseSchema;
  if (aiType === "local") return { type: "json_schema", json_schema: { name: "resume_enhancement", schema } };
  // Upload schemas have no array length constraints, including for Claude.
  return { name: "resume_enhancement", schema: makeStrictSchema(schema) };
}

async function loadPrompt(fileName: string): Promise<string> {
  let prompt = promptCache.get(fileName);
  if (!prompt) {
    prompt = readPrompt(fileName);
    promptCache.set(fileName, prompt);
  }
  return prompt;
}

async function readPrompt(fileName: string): Promise<string> {
  try {
    return await readFile(new URL(`../../prompts/${fileName}`, import.meta.url), "utf8");
  } catch (cause) {
    throw new Error(`Failed to load prompt ${fileName}`, { cause });
  }
}

function buildBuilderUserContent(resumeText: string, jobInput: string): string {
  let content = `<job_description>${jobInput}</job_description>`;
  if (resumeText) content += `\n\n<default_resume>${resumeText}</default_resume>`;
  return content;
}

function findBuilderUserContent(messages: Message[]): string {
  for (const message of messages) {
    if (message.role === "user" && message.content) return message.content;
  }
  throw new Error("Cannot build screener message: builder user content is required");
}

export function buildBaseSchemaUpload(verbose = false): JsonSchema {
  return {
    type: "object",
    required: [...(verbose ? ["headline"] : []), "name", "contact", "summary", "experience", "education", "skills", "targetCompany", "targetTitle"],
    properties: {
      ...(verbose ? { headline: { type: "string", description: "3–8 word headline mirroring the target job title" } } : {}),
      name: { type: "string", description: "Candidate's full name" },
      contact: { type: "array", items: { type: "string" }, description: "Every contact item from the resume header, copied exactly, in source order" },
      summary: { type: "string", description: "Tailored professional summary" },
      experience: buildExperienceSchema(verbose),
      education: { type: "array", items: buildObjectSchema({ degree: { type: "string" }, school: { type: "string" }, timeframe: { type: "string" } }) },
      skills: { type: "array", description: "Categorized skills tailored to the job description", items: buildObjectSchema({ category: { type: "string" }, items: { type: "array", items: { type: "string" } } }) },
      targetCompany: { type: "string", description: 'Hiring company name extracted from job_description; use "Company" if not determinable' },
      targetTitle: { type: "string", description: 'Job title extracted from job_description; use "Role" if not determinable' },
    },
  };
}

function buildScreenerSchema(base: JsonSchema): JsonSchema {
  return { ...base, required: ["audit", ...base.required!], properties: { audit: { type: "string", description: "Terse screening audit and corrections made" }, ...base.properties } };
}

function makeStrictSchema(schema: JsonSchema): JsonSchema {
  if (schema.type === "array") return { ...schema, items: makeStrictSchema(schema.items!) };
  if (schema.type !== "object") return schema;
  const properties: Record<string, JsonSchema> = {};
  for (const [key, value] of Object.entries(schema.properties ?? {})) properties[key] = makeStrictSchema(value);
  return { ...schema, properties, required: Object.keys(properties), additionalProperties: false };
}

function buildExperienceSchema(verbose: boolean): JsonSchema {
  const properties = {
    role: { type: "string" }, company: { type: "string" }, timeframe: { type: "string" },
    ...(verbose ? { scope: { type: "string", description: "One-sentence role scope line; empty string when not determinable" } } : {}),
    bullets: { type: "array", items: { type: "string" } },
  };
  return { type: "array", items: { type: "object", required: [...(verbose ? ["scope"] : []), "role", "company", "timeframe", "bullets"], properties } };
}

function buildObjectSchema(properties: Record<string, JsonSchema>): JsonSchema {
  return { type: "object", required: Object.keys(properties), properties };
}
