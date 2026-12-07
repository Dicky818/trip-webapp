import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin, AlertTriangle, ChevronLeft, ChevronRight, Loader2, Maximize2, Minimize2, Navigation } from 'lucide-react';
import { ItineraryItem, Trip } from '../../api/supabaseApi';
import { supabase } from '../../lib/supabase';
import { getDayColor } from '../../lib/dayColors';
import { geocodeWithNominatim, hasCachedNominatimQuery } from '../../lib/nominatim';

// Decode Google encoded polyline to [lat, lng] tuples for Leaflet
function decodePolyline(encoded: string): Array<[number, number]> {
  const points: Array<[number, number]> = [];
  let idx = 0;
  let lat = 0;
  let lng = 0;
  while (idx < encoded.length) {
    let b: number;
    let shift = 0;
    let result = 0;
    do {
      b = encoded.charCodeAt(idx++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dlat = (result & 1) ? ~(result >> 1) : (result >> 1);
    lat += dlat;
    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(idx++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dlng = (result & 1) ? ~(result >> 1) : (result >> 1);
    lng += dlng;
    points.push([lat / 1e5, lng / 1e5]);
  }
  return points;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Fetch cached polylines for a set of coordinate pairs
async function fetchCachedPolylines(
  pairs: Array<{ originCoords: string; destCoords: string }>,
): Promise<Record<string, string>> {
  if (pairs.length === 0) return {};
  const result: Record<string, string> = {};
  try {
    const orFilters = pairs.map(p =>
      `and(origin_coords.eq.${p.originCoords},dest_coords.eq.${p.destCoords},travel_mode.eq.TRANSIT)`,
    );
    const { data } = await supabase
      .from('route_cache')
      .select('origin_coords,dest_coords,polyline')
      .or(orFilters.join(','));
    if (data) {
      for (const row of data) {
        if (row.polyline) {
          result[`${row.origin_coords}|${row.dest_coords}`] = row.polyline;
        }
      }
    }
  } catch {
    // Ignore errors (table may not exist)
  }
  return result;
}

interface Props {
  trip: Trip;
  items: ItineraryItem[];
  selectedDay: number;
  onDayChange: (day: number) => void;
  tripDays: Array<{ day: number; date: string }>;
  onUpdateCoords: (itineraryId: string, lat: number, lng: number) => Promise<void>;
  onCreateItem: (day: number, lat: number, lng: number, activity: string) => Promise<void>;
}

interface GeoResult {
  status: 'pending' | 'found' | 'not_found';
  lat?: number;
  lng?: number;
  source?: 'manual' | 'geocode';
}

function isTooFar(lat1: number, lng1: number, lat2: number, lng2: number): boolean {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) > 800;
}

function createNumberedMarkerIcon(label: string, color: string, isActive: boolean): L.DivIcon {
  const size = isActive ? 34 : 26;
  const fontSize = isActive ? 13 : 11;
  const shadow = isActive ? '0 4px 12px rgba(17,17,17,0.32)' : '0 2px 6px rgba(17,17,17,0.22)';
  return L.divIcon({
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2 - 4],
    html: `<div style="
      width:${size}px;
      height:${size}px;
      border-radius:9999px;
      background:${color};
      color:#ffffff;
      border:2.5px solid #ffffff;
      box-shadow:${shadow};
      display:flex;
      align-items:center;
      justify-content:center;
      font-weight:700;
      font-size:${fontSize}px;
      font-family:system-ui,-apple-system,sans-serif;
      line-height:1;
    ">${escapeHtml(label)}</div>`,
  });
}

// ALL_DAYS sentinel value
const ALL_DAYS = 0;

export default function MapTab({ items, selectedDay, onDayChange, tripDays }: Props) {
  const mapRef = useRef<L.Map | null>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const markersRef = useRef<L.Marker[]>([]);
  const polylinesRef = useRef<L.Polyline[]>([]);
  const carouselRef = useRef<HTMLDivElement>(null);

  const [geoResults, setGeoResults] = useState<Record<string, GeoResult>>({});
  const [activeIndex, setActiveIndex] = useState(0);
  const [geocoding, setGeocoding] = useState(false);
  // viewDay: 0 = All, otherwise specific day
  const [viewDay, setViewDay] = useState<number>(ALL_DAYS);
  const [cachedPolylines, setCachedPolylines] = useState<Record<string, string>>({});
  const [mapExpanded, setMapExpanded] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      mapRef.current?.invalidateSize();
    }, 220);
    return () => window.clearTimeout(timer);
  }, [mapExpanded]);

  // Items for the current view
  const viewItems = useMemo(() => {
    if (viewDay === ALL_DAYS) {
      return [...items].sort((a, b) => {
        const dayDiff = Number(a.Day_Number) - Number(b.Day_Number);
        if (dayDiff !== 0) return dayDiff;
        return Number(a.Sort_Order) - Number(b.Sort_Order);
      });
    }
    return items
      .filter(i => Number(i.Day_Number) === viewDay)
      .sort((a, b) => Number(a.Sort_Order) - Number(b.Sort_Order));
  }, [items, viewDay]);

  // Sync viewDay with parent selectedDay when not in All mode
  useEffect(() => {
    if (viewDay !== ALL_DAYS) setViewDay(selectedDay);
  }, [selectedDay]);

  // Initialize Leaflet map
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [35.0116, 135.7681],
      zoom: 13,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);

    mapRef.current = map;

    // Ensure tiles size correctly after tab transitions
    const resizeTimer = window.setTimeout(() => map.invalidateSize(), 120);

    return () => {
      window.clearTimeout(resizeTimer);
      markersRef.current.forEach(m => m.remove());
      polylinesRef.current.forEach(p => p.remove());
      markersRef.current = [];
      polylinesRef.current = [];
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Geocode items for current view (manual coords first, then OpenStreetMap Nominatim)
  useEffect(() => {
    let cancelled = false;
    if (viewItems.length === 0) {
      setGeoResults({});
      setGeocoding(false);
      return;
    }
    setGeocoding(true);
    setActiveIndex(0);

    const fetchAll = async () => {
      const results: Record<string, GeoResult> = {};
      for (const item of viewItems) {
        if (cancelled) return;
        const key = item.Itinerary_ID;
        if (geoResults[key]?.status === 'found' || geoResults[key]?.status === 'not_found') {
          results[key] = geoResults[key];
          continue;
        }
        const manualLat = item.Lat !== undefined && item.Lat !== '' ? parseFloat(String(item.Lat)) : NaN;
        const manualLng = item.Lng !== undefined && item.Lng !== '' ? parseFloat(String(item.Lng)) : NaN;
        if (!isNaN(manualLat) && !isNaN(manualLng) && manualLat >= -90 && manualLat <= 90 && manualLng >= -180 && manualLng <= 180) {
          results[key] = { status: 'found', lat: manualLat, lng: manualLng, source: 'manual' };
          setGeoResults(prev => ({ ...prev, [key]: results[key] }));
          continue;
        }
        results[key] = { status: 'pending' };
        setGeoResults(prev => ({ ...prev, [key]: { status: 'pending' } }));
        const activity = (item.Activity_Name || item.Activity)?.trim();
        if (!activity) {
          results[key] = { status: 'not_found' };
          setGeoResults(prev => ({ ...prev, [key]: { status: 'not_found' } }));
          continue;
        }
        // Respect Nominatim rate limit when uncached
        if (!hasCachedNominatimQuery(activity)) {
          await new Promise(r => setTimeout(r, 350));
          if (cancelled) return;
        }
        const geo = await geocodeWithNominatim(activity);
        if (cancelled) return;
        if (geo) {
          results[key] = { status: 'found', lat: geo.lat, lng: geo.lng, source: 'geocode' };
        } else {
          results[key] = { status: 'not_found' };
        }
        setGeoResults(prev => ({ ...prev, [key]: results[key] }));
      }
      if (!cancelled) setGeocoding(false);
    };

    void fetchAll();
    return () => { cancelled = true; };
  }, [viewDay, items]);

  // Fetch cached polylines when geoResults change
  useEffect(() => {
    const foundItems = viewItems
      .map(item => ({ item, geo: geoResults[item.Itinerary_ID] }))
      .filter(({ geo }) => geo?.status === 'found' && geo.lat !== undefined);
    if (foundItems.length < 2) return;
    const pairs: Array<{ originCoords: string; destCoords: string }> = [];
    for (let i = 0; i < foundItems.length - 1; i++) {
      const a = foundItems[i].geo!;
      const b = foundItems[i + 1].geo!;
      const originCoords = `${a.lat!.toFixed(4)},${a.lng!.toFixed(4)}`;
      const destCoords = `${b.lat!.toFixed(4)},${b.lng!.toFixed(4)}`;
      const key = `${originCoords}|${destCoords}`;
      if (!cachedPolylines[key]) {
        pairs.push({ originCoords, destCoords });
      }
    }
    if (pairs.length > 0) {
      fetchCachedPolylines(pairs).then(result => {
        if (Object.keys(result).length > 0) {
          setCachedPolylines(prev => ({ ...prev, ...result }));
        }
      });
    }
  }, [geoResults, viewDay]);

  const scrollCarouselTo = useCallback((idx: number) => {
    if (!carouselRef.current) return;
    const container = carouselRef.current;
    const cardWidth = container.offsetWidth * 0.85 + 12;
    container.scrollTo({ left: idx * cardWidth, behavior: 'smooth' });
  }, []);

  // Track if activeIndex change was user-triggered (card click) vs day-change reset
  const userClickedCardRef = useRef(false);
  const prevFitKeyRef = useRef('');

  // Update Leaflet markers and polylines
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach(m => m.remove());
    polylinesRef.current.forEach(p => p.remove());
    markersRef.current = [];
    polylinesRef.current = [];

    const foundItems = viewItems
      .map((item, idx) => ({ item, idx, geo: geoResults[item.Itinerary_ID] }))
      .filter(({ geo }) => geo?.status === 'found' && geo.lat !== undefined && geo.lng !== undefined);

    if (foundItems.length === 0) return;

    const bounds = L.latLngBounds([]);
    const dayIndexCounters: Record<number, number> = {};

    foundItems.forEach(({ item, idx, geo }) => {
      const isActive = idx === activeIndex;
      const dayNum = Number(item.Day_Number);
      const dayColor2 = getDayColor(dayNum);
      const color = viewDay === ALL_DAYS ? dayColor2 : (isActive ? dayColor2 : '#94a3b8');
      const latLng: [number, number] = [geo!.lat!, geo!.lng!];

      let labelText: string;
      if (viewDay === ALL_DAYS) {
        dayIndexCounters[dayNum] = (dayIndexCounters[dayNum] || 0) + 1;
        labelText = String(dayIndexCounters[dayNum]);
      } else {
        labelText = String(idx + 1);
      }

      const marker = L.marker(latLng, {
        icon: createNumberedMarkerIcon(labelText, color, isActive),
        zIndexOffset: isActive ? 1000 : idx,
      });

      const dayLabel = viewDay === ALL_DAYS ? `第 ${dayNum} 天 · ` : '';
      const titleText = escapeHtml(item.Activity_Name || item.Activity || '');
      const subText = item.Activity_Name && item.Activity ? escapeHtml(item.Activity) : '';
      const timeText = item.Time ? escapeHtml(item.Time) : '';

      marker.bindPopup(
        `<div style="font-family:system-ui,sans-serif;max-width:220px">
          <div style="display:flex;align-items:center;gap:6px;margin-bottom:4px">
            <span style="background:${color};color:white;border-radius:50%;width:20px;height:20px;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:bold;flex-shrink:0">${dayNum}</span>
            <b style="font-size:13px">${titleText}</b>
          </div>
          ${dayLabel ? `<div style="color:#64748b;font-size:11px;margin-bottom:2px">${dayLabel}</div>` : ''}
          ${subText ? `<div style="color:#64748b;font-size:11px;margin-bottom:2px">${subText}</div>` : ''}
          ${timeText ? `<div style="color:#64748b;font-size:12px">🕐 ${timeText}</div>` : ''}
          <div style="color:${geo!.source === 'manual' ? '#10b981' : '#94a3b8'};font-size:11px;margin-top:4px">${geo!.source === 'manual' ? '📍 手動座標' : '🔍 OSM 自動定位'}</div>
        </div>`,
      );

      const viewIdx = viewItems.findIndex(vi => vi.Itinerary_ID === item.Itinerary_ID);
      marker.on('click', () => {
        const targetIdx = viewIdx >= 0 ? viewIdx : idx;
        setActiveIndex(targetIdx);
        scrollCarouselTo(targetIdx);
      });

      marker.addTo(map);
      markersRef.current.push(marker);
      bounds.extend(latLng);
    });

    // Helper to draw a segment (with cached polyline if available, else straight/dashed line)
    const drawSegment = (a: GeoResult, b: GeoResult, color: string, weight: number, opacity: number) => {
      const originCoords = `${a.lat!.toFixed(4)},${a.lng!.toFixed(4)}`;
      const destCoords = `${b.lat!.toFixed(4)},${b.lng!.toFixed(4)}`;
      const cacheKey = `${originCoords}|${destCoords}`;
      const encoded = cachedPolylines[cacheKey];
      const farApart = isTooFar(a.lat!, a.lng!, b.lat!, b.lng!);

      let path: Array<[number, number]> = [[a.lat!, a.lng!], [b.lat!, b.lng!]];
      let usedCached = false;
      if (encoded) {
        const decoded = decodePolyline(encoded);
        if (decoded.length > 2) {
          path = decoded;
          usedCached = true;
        }
      }

      const polyline = L.polyline(path, {
        color: usedCached ? color : (farApart ? '#f59e0b' : color),
        opacity: usedCached ? opacity : (farApart ? 0.85 : opacity),
        weight: usedCached ? weight + 0.5 : weight,
        dashArray: (!usedCached && farApart) ? '6, 10' : undefined,
      }).addTo(map);

      polylinesRef.current.push(polyline);
    };

    if (viewDay === ALL_DAYS) {
      const dayGroups: Record<number, typeof foundItems> = {};
      foundItems.forEach(fi => {
        const d = Number(fi.item.Day_Number);
        if (!dayGroups[d]) dayGroups[d] = [];
        dayGroups[d].push(fi);
      });
      Object.entries(dayGroups).forEach(([dayStr, dayFoundItems]) => {
        const dayNum = Number(dayStr);
        const color = getDayColor(dayNum);
        for (let i = 0; i < dayFoundItems.length - 1; i++) {
          drawSegment(dayFoundItems[i].geo!, dayFoundItems[i + 1].geo!, color, 2.5, 0.7);
        }
      });
    } else {
      const singleDayColor = getDayColor(viewDay);
      for (let i = 0; i < foundItems.length - 1; i++) {
        drawSegment(foundItems[i].geo!, foundItems[i + 1].geo!, singleDayColor, 3, 0.75);
      }
    }

    // Only fitBounds when the view/geocoding changes, NOT when user just clicked a card
    const fitKey = `${viewDay}:${Object.keys(geoResults).filter(k => geoResults[k].status === 'found').sort().join(',')}`;
    const shouldFit = fitKey !== prevFitKeyRef.current;
    if (shouldFit) {
      prevFitKeyRef.current = fitKey;
      if (foundItems.length === 1) {
        map.setView([foundItems[0].geo!.lat!, foundItems[0].geo!.lng!], 15);
      } else if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [36, 36] });
      }
    } else if (userClickedCardRef.current) {
      userClickedCardRef.current = false;
      const activeItem = viewItems[activeIndex];
      if (activeItem) {
        const geo = geoResults[activeItem.Itinerary_ID];
        if (geo?.status === 'found' && geo.lat !== undefined && geo.lng !== undefined) {
          const targetZoom = Math.max(map.getZoom(), 15);
          map.setView([geo.lat, geo.lng], targetZoom, { animate: true });
        }
      }
    }
  }, [geoResults, viewDay, activeIndex, cachedPolylines, scrollCarouselTo, viewItems]);

  const handleCarouselScroll = useCallback(() => {
    if (!carouselRef.current) return;
    const container = carouselRef.current;
    const cardWidth = container.offsetWidth * 0.85 + 12;
    const idx = Math.round(container.scrollLeft / cardWidth);
    if (idx !== activeIndex && idx >= 0 && idx < viewItems.length) setActiveIndex(idx);
  }, [activeIndex, viewItems.length]);

  const handlePrevDay = () => {
    if (viewDay === ALL_DAYS) return;
    if (viewDay > 1) { const nd = viewDay - 1; setViewDay(nd); onDayChange(nd); setActiveIndex(0); }
    else { setViewDay(ALL_DAYS); setActiveIndex(0); }
  };

  const handleNextDay = () => {
    if (viewDay === ALL_DAYS) { const nd = 1; setViewDay(nd); onDayChange(nd); setActiveIndex(0); }
    else if (viewDay < tripDays.length) { const nd = viewDay + 1; setViewDay(nd); onDayChange(nd); setActiveIndex(0); }
  };

  const handleDayButtonClick = (day: number) => {
    setViewDay(day);
    onDayChange(day);
    setActiveIndex(0);
  };

  return (
    <div className="flex flex-col" style={{ minHeight: '600px' }}>
      {/* Day selector bar */}
      <div className="flex flex-shrink-0 items-center gap-2 border-b border-[#e3ddcf] bg-[#f5f2e8] px-4 py-2">
        <button onClick={handlePrevDay} disabled={viewDay === ALL_DAYS}
          className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-white hover:text-[#111111] disabled:opacity-30">
          <ChevronLeft size={18} />
        </button>
        <div className="flex gap-1 flex-1 overflow-x-auto scrollbar-hide">
          {/* All button */}
          <button
            onClick={() => { setViewDay(ALL_DAYS); setActiveIndex(0); }}
            className={`flex-shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap
              ${viewDay === ALL_DAYS ? 'bg-[#111111] text-[#ffc91a] shadow-sm' : 'text-slate-500 hover:bg-white hover:text-[#111111]'}`}>
            All
            <span className="block text-[10px] opacity-70">全部</span>
          </button>
          {/* Per-day buttons with color indicator */}
          {tripDays.map(({ day, date }) => {
            const color = getDayColor(day);
            const isSelected = viewDay === day;
            return (
              <button key={day} onClick={() => handleDayButtonClick(day)}
                className={`flex-shrink-0 rounded-lg border-2 px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap
                  ${isSelected ? 'border-[#111111] bg-[#111111] text-[#ffc91a] shadow-sm' : 'border-transparent text-slate-500 hover:bg-white hover:text-[#111111]'}`}>
                <span className="flex items-center gap-1">
                  <span className="h-2 w-2 flex-shrink-0 rounded-full" style={{ backgroundColor: isSelected ? '#ffc91a' : color }} />
                  Day {day}
                </span>
                <span className="block text-[10px] opacity-70">{date.slice(5).replace('-', '/')}</span>
              </button>
            );
          })}
        </div>
        <button onClick={handleNextDay} disabled={viewDay === tripDays.length}
          className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-white hover:text-[#111111] disabled:opacity-30">
          <ChevronRight size={18} />
        </button>
      </div>

      {/* Legend for All view */}
      {viewDay === ALL_DAYS && tripDays.length > 0 && (
        <div className="flex-shrink-0 border-b border-[#e3ddcf] bg-[#faf8f2] px-4 py-2">
          <div className="flex flex-wrap gap-2">
            {tripDays.map(({ day, date }) => (
              <button key={day} onClick={() => handleDayButtonClick(day)}
                className="flex items-center gap-1 rounded-md px-1 py-0.5 text-xs text-slate-600 transition-colors hover:bg-white hover:text-[#111111]">
                <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: getDayColor(day) }} />
                <span>Day {day} ({date.slice(5).replace('-', '/')})</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Leaflet / OpenStreetMap area */}
      <div
        className="relative flex-shrink-0 transition-[height] duration-200"
        style={{ height: mapExpanded ? '65vh' : '300px', minHeight: '300px' }}
      >
        <div ref={mapContainerRef} style={{ width: '100%', height: '100%', zIndex: 1 }} />
        <button
          type="button"
          onClick={() => setMapExpanded(prev => !prev)}
          className="absolute bottom-3 right-3 z-[500] inline-flex items-center gap-1.5 rounded-xl border border-[#e3ddcf] bg-white/95 px-3 py-1.5 text-xs font-bold text-[#111111] shadow-md backdrop-blur-sm transition-colors hover:bg-[#ffc91a]"
          aria-label={mapExpanded ? '收合地圖' : '展開地圖'}
        >
          {mapExpanded ? <><Minimize2 size={13} /> 收合地圖</> : <><Maximize2 size={13} /> 展開地圖</>}
        </button>
        {geocoding && (
          <div className="absolute top-2 right-2 z-[500] bg-white rounded-lg shadow px-3 py-1.5 flex items-center gap-2 text-xs text-slate-600">
            <Loader2 size={13} className="animate-spin text-[#111111]" />
            正在定位景點...
          </div>
        )}
        {!geocoding && viewItems.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-50/80 z-[500]">
            <div className="text-center text-slate-500">
              <MapPin size={28} className="mx-auto mb-2 opacity-40" />
              <p className="text-sm">{viewDay === ALL_DAYS ? '尚無任何行程' : `第 ${viewDay} 天尚無行程`}</p>
              <p className="text-xs text-slate-400 mt-1">請在「每日行程」分頁新增行程</p>
            </div>
          </div>
        )}
      </div>

      {/* Carousel */}
      <div className="flex-1 bg-slate-50 overflow-hidden flex flex-col" style={{ minHeight: '200px' }}>
        {viewItems.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-slate-400 text-sm">
            請先在「每日行程」分頁新增行程
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2 px-4 pt-3 pb-1 flex-shrink-0">
              <span className="text-xs font-medium text-slate-500">
                {viewDay === ALL_DAYS ? `全部 · ${viewItems.length} 個景點` : `第 ${viewDay} 天 · ${viewItems.length} 個景點`}
              </span>
              <div className="flex items-center gap-2">
                {viewDay !== ALL_DAYS && viewItems.length >= 2 && (() => {
                  const stops = viewItems
                    .map(it => {
                      const g = geoResults[it.Itinerary_ID];
                      if (g?.status === 'found' && g.lat !== undefined && g.lng !== undefined) return `${g.lat},${g.lng}`;
                      return (it.Activity_Name || it.Activity || '').trim();
                    })
                    .filter(Boolean);
                  if (stops.length < 2) return null;
                  const origin = encodeURIComponent(stops[0]);
                  const destination = encodeURIComponent(stops[stops.length - 1]);
                  const waypoints = stops.slice(1, 9).map(s => encodeURIComponent(s)).join('|');
                  const routeUrl = `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}${waypoints ? `&waypoints=${waypoints}` : ''}`;
                  return (
                    <a
                      href={routeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-[#111111] px-2.5 py-1 text-[11px] font-bold text-[#ffc91a] hover:bg-[#252525]"
                    >
                      <Navigation size={11} /> 多點路線
                    </a>
                  );
                })()}
                <span className="text-xs text-slate-400">{activeIndex + 1} / {viewItems.length}</span>
              </div>
            </div>
            <div ref={carouselRef} onScroll={handleCarouselScroll}
              className="flex-1 overflow-x-auto flex gap-3 px-4 pb-4 pt-1 snap-x snap-mandatory scrollbar-hide"
              style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
              {(() => {
                const dayCounters: Record<number, number> = {};
                const perDayIndex = viewItems.map(item => {
                  const d = Number(item.Day_Number);
                  dayCounters[d] = (dayCounters[d] || 0) + 1;
                  return dayCounters[d];
                });
                return viewItems.map((item, idx) => {
                  const geo = geoResults[item.Itinerary_ID];
                  const isActive = idx === activeIndex;
                  const isPending = !geo || geo.status === 'pending';
                  const isFound = geo?.status === 'found';
                  const isNotFound = geo?.status === 'not_found';
                  const isManual = geo?.source === 'manual';
                  const dayNum = Number(item.Day_Number);
                  const dayColor = getDayColor(dayNum);
                  const cardLabel = viewDay === ALL_DAYS ? perDayIndex[idx] : idx + 1;
                  const navQuery = isFound && geo.lat !== undefined && geo.lng !== undefined
                    ? `${geo.lat},${geo.lng}`
                    : (item.Activity_Name || item.Activity || '').trim();
                  const navUrl = navQuery
                    ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(navQuery)}`
                    : '';
                  return (
                    <div key={item.Itinerary_ID} onClick={() => { userClickedCardRef.current = true; setActiveIndex(idx); scrollCarouselTo(idx); }}
                      className={`flex-shrink-0 snap-center rounded-2xl p-4 cursor-pointer transition-all duration-200 border
                        ${isActive ? 'bg-white shadow-md' : 'bg-white border-slate-200 shadow-sm opacity-80'}`}
                      style={{
                        width: '85%',
                        minWidth: '85%',
                        ...(isActive ? { borderColor: dayColor, borderWidth: '2px' } : {}),
                      }}>
                      <div className="flex items-start gap-3">
                        <div className="flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold text-white"
                          style={{ backgroundColor: isActive ? dayColor : '#94a3b8' }}>
                          {cardLabel}
                        </div>
                        <div className="flex-1 min-w-0">
                          {viewDay === ALL_DAYS && (
                            <span className="text-xs font-medium px-1.5 py-0.5 rounded-full text-white mb-1 inline-block"
                              style={{ backgroundColor: dayColor }}>
                              第 {dayNum} 天
                            </span>
                          )}
                          {item.Time && <span className="block text-xs text-slate-400 font-mono">{item.Time}</span>}
                          <p className={`text-sm font-medium mt-0.5 leading-snug ${isActive ? 'text-slate-900' : 'text-slate-600'}`}>
                            {item.Activity_Name || item.Activity}
                          </p>
                          {item.Activity_Name && item.Activity && (
                            <p className="text-xs text-slate-400 leading-snug whitespace-pre-wrap break-words">{item.Activity}</p>
                          )}
                          {item.Note && (
                            <div className="mt-0.5 space-y-0.5">
                              {item.Note.split('\n').map((url, i) => {
                                const trimmed = url.trim();
                                if (!trimmed) return null;
                                return /^https?:\/\//.test(trimmed) ? (
                                  <a key={i} href={trimmed} target="_blank" rel="noopener noreferrer"
                                    className="block text-xs text-blue-500 underline break-all italic">
                                    {trimmed}
                                  </a>
                                ) : (
                                  <p key={i} className="text-xs text-slate-400 italic">{trimmed}</p>
                                );
                              })}
                            </div>
                          )}
                          <div className="mt-2 flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-1.5">
                              {isPending && <span className="flex items-center gap-1 text-xs text-slate-400"><Loader2 size={11} className="animate-spin" /> 定位中...</span>}
                              {isFound && isManual && <span className="flex items-center gap-1 text-xs text-[#9a7100]"><MapPin size={11} /> 手動座標</span>}
                              {isFound && !isManual && <span className="flex items-center gap-1 text-xs text-emerald-600"><MapPin size={11} /> OSM 自動定位</span>}
                              {isNotFound && <span className="flex items-center gap-1 text-xs text-amber-500"><AlertTriangle size={11} /> 無法定位</span>}
                            </div>
                            {navUrl && (
                              <a
                                href={navUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={e => e.stopPropagation()}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#f5f2e8] px-2.5 py-1 text-[11px] font-bold text-[#111111] transition-colors hover:bg-[#ffc91a]"
                              >
                                <Navigation size={11} /> 開啟導航
                              </a>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                });
              })()}
              <div className="flex-shrink-0 w-[7.5%]" />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
