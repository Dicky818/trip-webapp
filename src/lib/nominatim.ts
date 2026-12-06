export interface NominatimPlace {
  place_id: string;
  description: string;
  lat: number;
  lng: number;
}

const searchCache = new Map<string, NominatimPlace[]>();

export function hasCachedNominatimQuery(query: string): boolean {
  return searchCache.has(query.trim().toLowerCase());
}

/**
 * Search places via OpenStreetMap Nominatim with in-memory caching.
 */
export async function searchPlacesWithNominatim(
  query: string,
  signal?: AbortSignal,
  limit = 6,
): Promise<NominatimPlace[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const cacheKey = `${trimmed.toLowerCase()}|${limit}`;
  if (searchCache.has(cacheKey)) return searchCache.get(cacheKey)!;

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=${limit}&accept-language=zh-TW,en&q=${encodeURIComponent(trimmed)}`;
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal,
    });
    if (!res.ok) return [];
    const data = await res.json() as Array<{ place_id?: string | number; display_name?: string; lat?: string; lon?: string }>;
    const results: NominatimPlace[] = (data || [])
      .map((item, idx) => {
        const lat = item.lat ? parseFloat(item.lat) : NaN;
        const lng = item.lon ? parseFloat(item.lon) : NaN;
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        return {
          place_id: String(item.place_id ?? `${lat},${lng},${idx}`),
          description: String(item.display_name || trimmed),
          lat,
          lng,
        };
      })
      .filter((item): item is NominatimPlace => item !== null);
    searchCache.set(cacheKey, results);
    return results;
  } catch {
    return [];
  }
}

/**
 * Resolve a single place query into { lat, lng } coordinates via Nominatim.
 */
export async function geocodeWithNominatim(query: string): Promise<{ lat: number; lng: number } | null> {
  const places = await searchPlacesWithNominatim(query, undefined, 1);
  if (places.length === 0) return null;
  return { lat: places[0].lat, lng: places[0].lng };
}
