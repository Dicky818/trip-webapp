/**
 * Public browser key for Google Routes API (used by TransportCard transit/driving estimates).
 *
 * The Maps JavaScript SDK is no longer loaded — map rendering and place search
 * now run on Leaflet + OpenStreetMap (Nominatim).
 */
const RESTRICTED_BROWSER_MAPS_KEY = 'AIzaSyC2nGsemTui7QefizMxTujzDMS4TBup_2c';

export const GOOGLE_MAPS_API_KEY =
  (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() ||
  RESTRICTED_BROWSER_MAPS_KEY;
