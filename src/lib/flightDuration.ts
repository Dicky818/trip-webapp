import type { FlightSegment } from '../types/trip';

export function calculateFlightDuration(
  departureDate: string,
  departureTime: string,
  arrivalDate: string,
  arrivalTime: string,
  departureOffset?: number | string,
  arrivalOffset?: number | string,
): string {
  if (!departureTime || !arrivalTime || departureOffset === undefined || departureOffset === '' || arrivalOffset === undefined || arrivalOffset === '') {
    return '';
  }
  const start = new Date(`${departureDate || '1970-01-01'}T${departureTime}:00`).getTime();
  let end = new Date(`${arrivalDate || departureDate || '1970-01-01'}T${arrivalTime}:00`).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end)) return '';
  if (end < start) end += 24 * 60 * 60 * 1000;
  const offsetHours = Number(arrivalOffset || 0) - Number(departureOffset || 0);
  const minutes = Math.max(0, Math.round((end - start) / 60000 - offsetHours * 60));
  return `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, '0')}m`;
}

export function normalizeFlightSegments(detail: Record<string, unknown>): FlightSegment[] {
  const rawSegments = Array.isArray(detail.segments) ? detail.segments : [];
  if (rawSegments.length > 0) {
    return rawSegments.map((segment: Record<string, unknown>, index) => ({
      direction: String(segment.direction || (index === 0 ? '去程' : '轉機')),
      route: String(segment.route || ''),
      date: String(segment.date || detail.flight_date || ''),
      arrivalDate: String(segment.arrivalDate || segment.arrival_date || segment.date || detail.flight_date || ''),
      departureTime: String(segment.departureTime || segment.departure_time || ''),
      arrivalTime: String(segment.arrivalTime || segment.arrival_time || ''),
      departureTimeZoneOffset: (segment.departureTimeZoneOffset ?? segment.departure_offset) as number | string | undefined,
      arrivalTimeZoneOffset: (segment.arrivalTimeZoneOffset ?? segment.arrival_offset) as number | string | undefined,
      duration: String(segment.duration || ''),
      flightNo: String(segment.flightNo || segment.flight_no || ''),
    }));
  }
  if (!detail.flight_no && !detail.departure_location && !detail.arrival_location) return [];
  const firstDate = String(detail.flight_date || '');
  const segments: FlightSegment[] = [{
    direction: '去程',
    route: [detail.departure_location, detail.arrival_location].filter(Boolean).join('→'),
    date: firstDate,
    arrivalDate: firstDate,
    departureTime: String(detail.departure_time || ''),
    arrivalTime: String(detail.landing_time || detail.arrival_time || ''),
    departureTimeZoneOffset: undefined,
    arrivalTimeZoneOffset: undefined,
    duration: '',
    flightNo: String(detail.flight_no || ''),
  }];
  if (detail.arrival_date || detail.arrival_time || detail.return_landing_time) {
    segments.push({
      direction: '回程',
      route: [detail.arrival_location, detail.departure_location].filter(Boolean).join('→'),
      date: String(detail.arrival_date || ''),
      arrivalDate: String(detail.arrival_date || ''),
      departureTime: String(detail.arrival_time || ''),
      arrivalTime: String(detail.return_landing_time || ''),
      departureTimeZoneOffset: undefined,
      arrivalTimeZoneOffset: undefined,
      duration: '',
      flightNo: String(detail.flight_no || ''),
    });
  }
  return segments.map(segment => ({
    ...segment,
    duration: calculateFlightDuration(
      segment.date,
      segment.departureTime,
      segment.arrivalDate || segment.date,
      segment.arrivalTime,
      segment.departureTimeZoneOffset,
      segment.arrivalTimeZoneOffset,
    ),
  }));
}
