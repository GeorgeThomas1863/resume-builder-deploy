import { afterEach, expect, it, vi } from "vitest";
import { buildMessageInput, buildScreenerMessageInput, buildSchema } from "../../src/server/messages.ts";
it("builds upload tags and carries builder content into screening", async () => {
  const messages = await buildMessageInput("resume", "job");
  expect(messages[1]).toEqual({ role: "user", content: "<job_description>job</job_description>\n\n<default_resume>resume</default_resume>" });
  const screened = await buildScreenerMessageInput(messages, "{}");
  expect(screened[1]!.content).toBe(messages[1]!.content + "\n\n<draft_resume>{}</draft_resume>");
});
it("rejects missing job input, builder user content and screener drafts", async () => {
  await expect(buildMessageInput("resume", "")).rejects.toThrow("jobInput is required");
  await expect(buildScreenerMessageInput([{ role: "system", content: "x" }], "{}")).rejects.toThrow("builder user content");
  await expect(buildScreenerMessageInput([{ role: "user", content: "x" }], "")).rejects.toThrow("draft is required");
});
for (const provider of ["chatgpt", "claude", "local"] as const) {
  for (const verbose of [false, true]) {
    it(`shapes ${provider} verbose=${verbose}`, () => {
      checkSchema(provider, verbose, false);
      checkSchema(provider, verbose, true);
    });
  }
}
it("loads all four prompts without fixed job counts or intelligence examples", async () => {
  for (const verbose of [false, true]) {
    const builder = await buildMessageInput("resume", "job", verbose);
    const screener = await buildScreenerMessageInput(builder, "{}", verbose);
    for (const prompt of [builder[0]!.content, screener[0]!.content]) {
      expect(prompt).not.toMatch(/seven|CTI|OSINT|USIC|TTPs/);
      expect(prompt).toContain("source order");
      expect(prompt).toContain("`contact`");
      expect(prompt).toContain("Languages category");
    }
    expect(builder[0]!.content.includes("## Headline")).toBe(verbose);
  }
});
afterEach(() => { vi.doUnmock("node:fs/promises"); vi.resetModules(); });
it("caches concurrent prompt reads", async () => {
  const readFile = vi.fn().mockResolvedValue("system");
  vi.doMock("node:fs/promises", () => ({ readFile }));
  const mod = await import("../../src/server/messages.ts");
  await Promise.all([mod.buildMessageInput("a", "b"), mod.buildMessageInput("c", "d")]);
  expect(readFile).toHaveBeenCalledTimes(1);
});
it("names a missing prompt in its error", async () => {
  vi.doMock("node:fs/promises", () => ({ readFile: vi.fn().mockRejectedValue(new Error("ENOENT")) }));
  const mod = await import("../../src/server/messages.ts");
  await expect(mod.buildMessageInput("a", "b", true)).rejects.toThrow("builder-upload-verbose.md");
});
function checkSchema(provider: import("../../src/shared/models.ts").Provider, verbose: boolean, screener: boolean): void {
  const result = buildSchema(provider, screener, verbose);
  const schema = "json_schema" in result ? result.json_schema.schema : result.schema;
  expect(schema.required).toEqual(expect.arrayContaining(["contact", "name", "summary", "education", "skills", "targetCompany", "targetTitle"]));
  expect(schema.properties!.contact).toEqual({ type: "array", items: { type: "string" }, description: "Every contact item from the resume header, copied exactly, in source order" });
  expect(schema.properties!.experience).not.toHaveProperty("minItems");
  expect(schema.properties!.experience).not.toHaveProperty("maxItems");
  expect(schema.required!.includes("headline")).toBe(verbose);
  expect(schema.properties!.experience!.items!.required!.includes("scope")).toBe(verbose);
  expect(schema.required!.includes("audit")).toBe(screener);
  if (screener) expect(Object.keys(schema.properties!)[0]).toBe("audit");
  if (provider !== "local") checkStrictObjects(schema);
  else expect(result).toMatchObject({ type: "json_schema", json_schema: { name: "resume_enhancement" } });
}
function checkStrictObjects(schema: import("../../src/server/messages.ts").JsonSchema): void {
  if (schema.type === "array") return checkStrictObjects(schema.items!);
  if (schema.type !== "object") return;
  expect(schema.additionalProperties).toBe(false);
  expect(schema.required).toEqual(Object.keys(schema.properties!));
  for (const value of Object.values(schema.properties!)) checkStrictObjects(value);
}
