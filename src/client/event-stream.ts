// Reads a reply sent as one JSON event per line. handleEvent returns the final value once the
// finishing event arrives, or undefined for a progress event; it throws for an error event.
export async function readEventStream<E, R>(response: Response, failurePrefix: string, handleEvent: (event: E) => R | undefined): Promise<R> {
  if (!response.body) throw new Error(`${failurePrefix}: the server sent no data`);
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffered = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffered += value;
    const lines = buffered.split("\n");
    buffered = lines.pop() ?? "";
    const result = handleEventLines(lines, failurePrefix, handleEvent);
    if (result !== undefined) return result;
  }
  const result = handleEventLines([buffered], failurePrefix, handleEvent);
  if (result !== undefined) return result;
  throw new Error(`${failurePrefix}: the server stopped before finishing`);
}

function handleEventLines<E, R>(lines: string[], failurePrefix: string, handleEvent: (event: E) => R | undefined): R | undefined {
  for (const line of lines) {
    if (!line.trim()) continue;
    const result = handleEvent(parseEvent<E>(line, failurePrefix));
    if (result !== undefined) return result;
  }
  return undefined;
}

function parseEvent<E>(line: string, failurePrefix: string): E {
  try {
    return JSON.parse(line) as E;
  } catch (error) {
    throw new Error(`${failurePrefix}: the server sent unreadable progress data`, { cause: error });
  }
}
