import type { Request, Response } from "express";
import type { UpdateResult } from "./model-lineup.ts";
import { getModelLineup, getModelLineupUpdatedAt, updateModelLineup } from "./model-lineup.ts";

export const updateModelsController = async (_req: Request, res: Response) => {
  try {
    const result = await updateModelLineup();
    if (!result.success) return res.status(pickUpdateModelsStatus(result)).json(result);
    res.json(result);
  } catch (err) {
    console.error(`[update-models] failed: ${describeError(err)}`);
    res.status(500).json({ success: false, message: describeError(err) });
  }
};

export const modelLineupController = async (_req: Request, res: Response) => {
  try {
    res.json({ success: true, data: { lineup: getModelLineup(), updatedAt: getModelLineupUpdatedAt() } });
  } catch (err) {
    res.status(500).json({ success: false, message: describeError(err) });
  }
};

function describeError(error: unknown): string { return error instanceof Error ? error.message : String(error); }

const pickUpdateModelsStatus = (result: UpdateResult) => {
  if (result.code === 409) return 409;
  if ((result.data?.errors?.length ?? 0) >= 2) return 502;
  return 500;
};

