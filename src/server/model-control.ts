import type { Request, Response } from "express";
import type { UpdateModelsEvent, UpdateModelsResult } from "../shared/models.ts";
import { getModelLineup, getModelLineupUpdatedAt, updateModelLineup } from "./model-lineup.ts";
import { startEventStream, writeEvent } from "./event-stream.ts";

export const updateModelsController = async (_req: Request, res: Response) => {
  startEventStream(res);
  const sendEvent = (event: UpdateModelsEvent): void => writeEvent(res, "/update-models", event);
  const result = await runModelUpdate(message => sendEvent({ type: "progress", message }));
  sendEvent({ type: "done", result });
  res.end();
};

export const modelLineupController = async (_req: Request, res: Response) => {
  try {
    res.json({ success: true, data: { lineup: getModelLineup(), updatedAt: getModelLineupUpdatedAt() } });
  } catch (err) {
    res.status(500).json({ success: false, message: describeError(err) });
  }
};

async function runModelUpdate(report: (message: string) => void): Promise<UpdateModelsResult> {
  try {
    return await updateModelLineup(report);
  } catch (err) {
    console.error(`[update-models] failed: ${describeError(err)}`);
    return { success: false, message: describeError(err) };
  }
}

function describeError(error: unknown): string { return error instanceof Error ? error.message : String(error); }
