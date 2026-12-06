export const ALLOWED_ORIGINS = [
  'https://dicky818.github.io',
  'http://localhost:5173',
  'http://localhost:3000',
];

export function corsHeaders(origin: string | null) {
  const allowed = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

export async function waitWithAbort(milliseconds: number, signal: AbortSignal): Promise<boolean> {
  if (signal.aborted) return false;
  return await new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve(true);
    }, milliseconds);
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  requestSignal: AbortSignal,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const abortFromClient = () => controller.abort();
  if (requestSignal.aborted) throw new DOMException('Client disconnected', 'AbortError');
  requestSignal.addEventListener('abort', abortFromClient, { once: true });
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
    requestSignal.removeEventListener('abort', abortFromClient);
  }
}

export function providerRetryDelayMs(
  response: Response,
  body: string,
  fallbackMs: number,
  minMs = 500,
): number {
  const headerSeconds = Number(response.headers.get('retry-after'));
  if (Number.isFinite(headerSeconds) && headerSeconds > 0) {
    return Math.min(20_000, Math.max(minMs, Math.round(headerSeconds * 1000)));
  }
  const retryMatch = body.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/)
    || body.match(/retry in\s+(\d+(?:\.\d+)?)s/i);
  const bodySeconds = retryMatch ? Number(retryMatch[1]) : NaN;
  return Number.isFinite(bodySeconds) && bodySeconds > 0
    ? Math.min(20_000, Math.max(minMs, Math.round(bodySeconds * 1000)))
    : fallbackMs;
}
