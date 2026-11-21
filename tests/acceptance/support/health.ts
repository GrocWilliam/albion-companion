// GET /health of a running app. No assertions here.

export type HealthResponse = { status: number; body: unknown };

/** Requests GET <base>/health and returns its status and JSON body (null when the body is not JSON). */
export async function getHealth(base: string): Promise<HealthResponse> {
  const res = await fetch(`${base}/health`, { signal: AbortSignal.timeout(10_000) });
  const text = await res.text();
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  return { status: res.status, body };
}
