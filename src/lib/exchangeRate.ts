const historicalRateCache = new Map<string, number | null>();

export async function fetchHistoricalExchangeRate(
  from: string,
  to: string,
  date: string,
  externalSignal?: AbortSignal,
): Promise<number | null> {
  if (from === to) return 1;
  const safeDate = String(date || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(safeDate)) return null;
  const key = `${from.toUpperCase()}-${to.toUpperCase()}-${safeDate}`;
  if (historicalRateCache.has(key)) return historicalRateCache.get(key) ?? null;

  const controller = new AbortController();
  const abortFromCaller = () => controller.abort();
  if (externalSignal?.aborted) return null;
  externalSignal?.addEventListener('abort', abortFromCaller, { once: true });
  const timeout = setTimeout(() => controller.abort(), 6500);
  try {
    const response = await fetch(
      `https://api.frankfurter.app/${safeDate}?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      { signal: controller.signal },
    );
    if (!response.ok) {
      historicalRateCache.set(key, null);
      return null;
    }
    const data = await response.json();
    const rate = Number(data?.rates?.[to.toUpperCase()]);
    const safeRate = Number.isFinite(rate) && rate > 0 ? rate : null;
    historicalRateCache.set(key, safeRate);
    return safeRate;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
    externalSignal?.removeEventListener('abort', abortFromCaller);
  }
}

export async function fetchLiveExchangeRate(
  from: string,
  to: string,
  externalSignal?: AbortSignal,
): Promise<number | null> {
  if (from === to) return 1;
  const controller = new AbortController();
  const abortFromCaller = () => controller.abort();
  if (externalSignal?.aborted) return null;
  externalSignal?.addEventListener('abort', abortFromCaller, { once: true });
  const timeout = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(`https://api.exchangerate-api.com/v4/latest/${from}`, { signal: controller.signal });
    if (!res.ok) return null;
    const data = await res.json();
    const rate = Number(data.rates?.[to]);
    return Number.isFinite(rate) && rate > 0 ? rate : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
    externalSignal?.removeEventListener('abort', abortFromCaller);
  }
}

export async function fetchExchangeRate(from: string, to: string, signal?: AbortSignal): Promise<number> {
  return (await fetchLiveExchangeRate(from, to, signal)) ?? 1;
}
