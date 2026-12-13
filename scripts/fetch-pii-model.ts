import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { MODEL_FILES, MODEL_VERSION } from "@newmean-ai/pii";
import { PII_MODEL_PATH, PII_MODEL_SIZE, PII_MODEL_VARIANT } from "../src/shared/pii-model-files.ts";

// sha256 is null for the license files, which the package does not pin
type ModelFile = { path: string; sha256: string | null };

// The installed package pins the model release and its checksums, so upgrading the package fetches matching files
const SOURCE_URL = `https://huggingface.co/newmean-ai/pii-${PII_MODEL_SIZE}/resolve/v${MODEL_VERSION}/`;
const TARGET_DIR = fileURLToPath(new URL(`../src/client/public${PII_MODEL_PATH}`, import.meta.url));
const MODEL_FILE_LIST: ModelFile[] = [
  { path: `onnx/model_${PII_MODEL_VARIANT}.onnx`, sha256: MODEL_FILES[PII_MODEL_SIZE][PII_MODEL_VARIANT].sha256 },
  { path: "tokenizer.web.json", sha256: MODEL_FILES[PII_MODEL_SIZE].tokenizer.sha256 },
  { path: "LICENSE", sha256: null },
  { path: "NOTICE", sha256: null },
];

await fetchPiiModel();

async function fetchPiiModel(): Promise<void> {
  for (const file of MODEL_FILE_LIST) {
    if (await isFileCurrent(file)) continue;
    await downloadModelFile(file);
    console.log(`Downloaded PII model file ${file.path} (model release ${MODEL_VERSION})`);
  }
}

async function isFileCurrent({ path, sha256 }: ModelFile): Promise<boolean> {
  let bytes: Buffer;
  try {
    bytes = await readFile(TARGET_DIR + path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw new Error(`Failed to read PII model file ${path}`, { cause: error });
  }
  return sha256 === null || hashBytes(bytes) === sha256;
}

async function downloadModelFile({ path, sha256 }: ModelFile): Promise<void> {
  const response = await fetch(SOURCE_URL + path);
  if (!response.ok) throw new Error(`Failed to download PII model file ${path}: HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (sha256 !== null && hashBytes(bytes) !== sha256) throw new Error(`PII model file ${path} failed its checksum`);
  await mkdir(dirname(TARGET_DIR + path), { recursive: true });
  // Write beside the target, then rename, so an interrupted run never leaves a partial file at the real path
  const partialPath = `${TARGET_DIR + path}.partial`;
  await writeFile(partialPath, bytes);
  await rename(partialPath, TARGET_DIR + path);
}

function hashBytes(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}
