import type { Response } from "express";
import { logSentData } from "./debug-log.ts";

// Long-running routes answer with one JSON event per line so the browser can show progress as it happens.
export function startEventStream(res: Response): void {
  res.status(200);
  res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
  // nginx otherwise buffers the response, so every progress line would arrive at the end.
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();
}

export function writeEvent(res: Response, route: string, event: unknown): void {
  logSentData(route, event);
  res.write(JSON.stringify(event) + "\n");
}
