export interface JsonResponse<T> {
  status: number;
  ok: boolean;
  data: T;
}

export async function requestJson<T>(route: string, method = "GET", body?: unknown): Promise<JsonResponse<T>> {
  const response = await fetchResponse(route, method, body);
  return { status: response.status, ok: response.ok, data: await parseResponse<T>(response, route) };
}

async function fetchResponse(route: string, method: string, body: unknown): Promise<Response> {
  const options: RequestInit = { method, headers: { "Content-Type": "application/json" } };
  if (method !== "GET" && method !== "HEAD" && body !== undefined) options.body = JSON.stringify(body);
  try {
    return await fetch(route, options);
  } catch (error) {
    throw new Error(`Could not reach the server (${route})`, { cause: error });
  }
}

async function parseResponse<T>(response: Response, route: string): Promise<T> {
  try {
    return await response.json() as T;
  } catch (error) {
    throw new Error(`Server error (${response.status})`, { cause: new Error(`Invalid JSON from ${route}`, { cause: error }) });
  }
}
