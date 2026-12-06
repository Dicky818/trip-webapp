/**
 * Public browser key and singleton script loader for Google Maps JavaScript API.
 *
 * The Maps JavaScript API necessarily receives this key in the browser. Its
 * security boundary is maintained in Google Cloud: website referrers are
 * limited to https://dicky818.github.io/* and API access remains restricted.
 */
const RESTRICTED_BROWSER_MAPS_KEY = 'AIzaSyC2nGsemTui7QefizMxTujzDMS4TBup_2c';

export const GOOGLE_MAPS_API_KEY =
  (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() ||
  RESTRICTED_BROWSER_MAPS_KEY;

let googleMapsLoaded = false;
let googleMapsLoading = false;
const googleMapsCallbacks: Array<() => void> = [];

/**
 * Load the Google Maps JavaScript SDK (with places & geocoding libraries) once
 * across the entire app, preventing duplicate <script> tags across tabs.
 */
export function loadGoogleMaps(callback: () => void): void {
  if (googleMapsLoaded || (typeof window !== 'undefined' && (window as unknown as { google?: { maps?: unknown } }).google?.maps)) {
    googleMapsLoaded = true;
    callback();
    return;
  }

  googleMapsCallbacks.push(callback);
  if (googleMapsLoading) return;
  googleMapsLoading = true;

  const existing = document.querySelector<HTMLScriptElement>('script[data-google-maps-sdk="true"]');
  if (existing) {
    existing.addEventListener('load', () => {
      googleMapsLoaded = true;
      googleMapsLoading = false;
      googleMapsCallbacks.splice(0).forEach(cb => cb());
    }, { once: true });
    return;
  }

  const script = document.createElement('script');
  script.dataset.googleMapsSdk = 'true';
  script.src = `https://maps.googleapis.com/maps/api/js?key=${GOOGLE_MAPS_API_KEY}&libraries=places,geocoding&language=zh-TW`;
  script.async = true;
  script.defer = true;
  script.onload = () => {
    googleMapsLoaded = true;
    googleMapsLoading = false;
    googleMapsCallbacks.splice(0).forEach(cb => cb());
  };
  script.onerror = () => {
    googleMapsLoading = false;
    googleMapsCallbacks.length = 0;
  };
  document.head.appendChild(script);
}
