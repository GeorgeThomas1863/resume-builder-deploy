// For testing only: logs everything sent to the browser, including resume text and the screener's
// findings. That breaks the "never log resume text" rule, so LOG_SENT_DATA must be off in production.
let isLoggingSentData = false;

export function configureSentDataLog(enabled: boolean): void {
  isLoggingSentData = enabled;
  if (enabled) console.warn("[debug] LOG_SENT_DATA is on: everything sent to the browser, including resume text, is logged");
}

export function logSentData(route: string, data: unknown): void {
  if (!isLoggingSentData) return;
  console.log(`[debug ${route}] sent to browser: ${JSON.stringify(data, null, 2)}`);
}
