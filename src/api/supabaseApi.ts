// ============================================================
// GitHub Private Repo + Local Cache API 統一呼叫層
// 完全不依賴 Supabase Database，資料以 JSON 儲存在個人私有 GitHub Repo 與本機快取
// ============================================================

import type {
  Accommodation,
  Booking,
  Category,
  DayAccommodation,
  Expense,
  Flight,
  FlightSegment,
  ItineraryAlternative,
  ItineraryItem,
  Member,
  PackingItem,
  ReceiptAnalysis,
  Settlement,
  Trip,
  TripCollaborator,
  TripMember,
  UserProfile,
} from '../types/trip';
import { calculateFlightDuration, normalizeFlightSegments } from '../lib/flightDuration';
import { calcSettlement } from '../lib/settlement';
import { fetchExchangeRate, fetchHistoricalExchangeRate, fetchLiveExchangeRate } from '../lib/exchangeRate';
import { analyzeReceiptWithGemini, generateTripAdviceWithGemini } from '../lib/geminiClient';
import {
  ensureIndexLoaded,
  ensureTripBundleLoaded,
  getAuthConfig,
  readLocalIndex,
  readLocalTripBundle,
  writeLocalIndex,
  writeLocalTripBundle,
} from '../lib/githubStorage';

export type {
  Accommodation,
  Booking,
  Category,
  DayAccommodation,
  Expense,
  Flight,
  FlightSegment,
  ItineraryAlternative,
  ItineraryItem,
  Member,
  PackingItem,
  ReceiptAnalysis,
  Settlement,
  Trip,
  TripCollaborator,
  TripMember,
  UserProfile,
};
export { calculateFlightDuration };

type ApiResult<T> = { success: true; data: T } | { success: false; error: string };

function ok<T>(data: T): ApiResult<T> {
  return { success: true, data };
}
function err<T = never>(msg: string): ApiResult<T> {
  return { success: false, error: msg };
}

function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

function findTripIdForRecord(
  predicate: (bundle: ReturnType<typeof readLocalTripBundle>) => boolean,
): string | null {
  const index = readLocalIndex();
  for (const t of index.trips) {
    const bundle = readLocalTripBundle(t.Trip_ID);
    if (predicate(bundle)) return t.Trip_ID;
  }
  return null;
}

export const api = {
  // ── Trips ────────────────────────────────────────────────
  getTrips: async () => {
    const index = await ensureIndexLoaded();
    const result = index.trips
      .filter(t => !t.Deleted_At && t.Status !== 'Deleted')
      .map(t => ({ ...t, Is_Owner: t.Is_Owner !== false }))
      .sort((a, b) => new Date(b.Start_Date).getTime() - new Date(a.Start_Date).getTime());
    return ok(result);
  },

  getTripById: async (tripId: string) => {
    const index = await ensureIndexLoaded();
    const trip = index.trips.find(t => t.Trip_ID === tripId && !t.Deleted_At && t.Status !== 'Deleted');
    if (!trip) return err('找不到此行程');
    return ok({ ...trip, Is_Owner: trip.Is_Owner !== false });
  },

  createTrip: async (body: Partial<Trip>) => {
    const index = await ensureIndexLoaded();
    const auth = getAuthConfig();
    const ownerName = (index.profile?.Display_Name || auth?.user.name || '創建者').trim();
    const ts = nowIso();
    const trip: Trip = {
      Trip_ID: newId(),
      Trip_Name: (body.Trip_Name || '未命名行程').trim(),
      Start_Date: body.Start_Date || '',
      End_Date: body.End_Date || '',
      Base_Currency: body.Base_Currency || 'HKD',
      Created_At: ts,
      Updated_At: ts,
      Status: 'active',
      Share_Code: '',
      Owner_Display_Name: ownerName,
      Traveler_Names: ownerName ? [ownerName] : [],
      Deleted_At: null,
      Is_Owner: true,
    };
    const nextIndex = { ...index, trips: [trip, ...index.trips] };
    writeLocalIndex(nextIndex, `feat(trip): create ${trip.Trip_Name}`);
    writeLocalTripBundle(trip.Trip_ID, readLocalTripBundle(trip.Trip_ID), `feat(trip): init bundle for ${trip.Trip_Name}`);
    return ok(trip);
  },

  updateTrip: async (tripId: string, body: Partial<Trip>) => {
    const index = await ensureIndexLoaded();
    const idx = index.trips.findIndex(t => t.Trip_ID === tripId);
    if (idx === -1) return err('找不到此行程');

    const prev = index.trips[idx];
    const updated: Trip = { ...prev, Updated_At: nowIso() };
    if (body.Trip_Name !== undefined) updated.Trip_Name = body.Trip_Name;
    if (body.Start_Date !== undefined) updated.Start_Date = body.Start_Date || '';
    if (body.End_Date !== undefined) updated.End_Date = body.End_Date || '';
    if (body.Base_Currency !== undefined) updated.Base_Currency = body.Base_Currency;
    if (body.Owner_Display_Name !== undefined) updated.Owner_Display_Name = body.Owner_Display_Name || '';
    if (body.Traveler_Names !== undefined) {
      const seen = new Set<string>();
      updated.Traveler_Names = (body.Traveler_Names || [])
        .map(n => String(n).trim())
        .filter(Boolean)
        .filter(n => {
          const k = n.toLocaleLowerCase();
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
    }
    if (body.Deleted_At !== undefined) {
      updated.Deleted_At = body.Deleted_At || null;
      updated.Status = body.Deleted_At ? 'Deleted' : 'active';
    }

    const nextTrips = [...index.trips];
    nextTrips[idx] = updated;
    writeLocalIndex({ ...index, trips: nextTrips }, `chore(trip): update ${updated.Trip_Name}`);
    return ok({ Trip_ID: tripId });
  },

  deleteTrip: async (tripId: string) => {
    return api.updateTrip(tripId, { Deleted_At: nowIso() });
  },

  // ── Trip Sharing (GitHub Repo Mode: JSON 匯出／私有 Repo 協作) ─
  generateShareCode: async (_tripId: string): Promise<ApiResult<{ shareCode: string; sharePassword: string }>> => {
    return err('已切換為 GitHub 私有儲存模式：請於 GitHub Repo 設定邀請旅伴權限，或使用 PDF／Markdown 匯出分享。');
  },

  joinTripByCode: async (_shareCode: string, _sharePassword: string): Promise<ApiResult<{ Trip_ID: string }>> => {
    return err('GitHub 私有儲存模式不支援分享碼加入；若旅伴已把你加入私有 Repo 協作者，請於登入頁填寫該 Repo 名稱。');
  },

  getTripCollaborators: async (tripId: string) => {
    const index = await ensureIndexLoaded();
    const trip = index.trips.find(t => t.Trip_ID === tripId);
    const auth = getAuthConfig();
    if (!trip) return ok([] as TripCollaborator[]);
    return ok([{
      id: auth?.user.id || 'owner',
      trip_id: tripId,
      user_id: auth?.user.id || 'owner',
      role: 'owner',
      joined_at: trip.Created_At || nowIso(),
      display_name: trip.Owner_Display_Name || auth?.user.name || '創建者',
    } as TripCollaborator]);
  },

  removeCollaborator: async (_collaboratorId: string) => {
    return ok(null);
  },

  // ── Flights ──────────────────────────────────────────────
  getFlights: async (tripId: string) => {
    const bundle = await ensureTripBundleLoaded(tripId);
    const sorted = [...bundle.flights].sort((a, b) => (a.Flight_Date || '').localeCompare(b.Flight_Date || ''));
    return ok(sorted);
  },

  createFlight: async (body: Partial<Flight>) => {
    const tripId = body.Trip_ID || '';
    const bundle = await ensureTripBundleLoaded(tripId);
    const ts = nowIso();
    const flight: Flight = {
      Flight_ID: newId(),
      Trip_ID: tripId,
      Flight_No: body.Flight_No || '',
      Flight_Date: body.Flight_Date || '',
      Airline: body.Airline || '',
      Departure_Location: body.Departure_Location || '',
      Arrival_Location: body.Arrival_Location || '',
      Departure_Time: body.Departure_Time || '',
      Arrival_Time: body.Arrival_Time || '',
      Arrival_Date: body.Arrival_Date || '',
      Duration: body.Duration || '',
      Status: 'confirmed',
      Source_Type: 'manual',
      Attachment: body.Attachment || '',
      Created_At: ts,
      Updated_At: ts,
    };
    writeLocalTripBundle(tripId, { ...bundle, flights: [...bundle.flights, flight] });
    return ok(flight);
  },

  updateFlight: async (flightId: string, body: Partial<Flight>) => {
    const tripId = body.Trip_ID || findTripIdForRecord(b => b.flights.some(f => f.Flight_ID === flightId));
    if (!tripId) return err('找不到航班記錄');
    const bundle = readLocalTripBundle(tripId);
    const flights = bundle.flights.map(f => (f.Flight_ID === flightId ? { ...f, ...body, Updated_At: nowIso() } : f));
    writeLocalTripBundle(tripId, { ...bundle, flights });
    return ok(null);
  },

  deleteFlight: async (flightId: string) => {
    const tripId = findTripIdForRecord(b => b.flights.some(f => f.Flight_ID === flightId));
    if (!tripId) return ok(null);
    const bundle = readLocalTripBundle(tripId);
    writeLocalTripBundle(tripId, { ...bundle, flights: bundle.flights.filter(f => f.Flight_ID !== flightId) });
    return ok(null);
  },

  // ── Accommodations ───────────────────────────────────────
  getAccommodations: async (tripId: string) => {
    const bundle = await ensureTripBundleLoaded(tripId);
    const sorted = [...bundle.accommodations].sort((a, b) => (a.Check_In_Date || '').localeCompare(b.Check_In_Date || ''));
    return ok(sorted);
  },

  createAccommodation: async (body: Partial<Accommodation>) => {
    const tripId = body.Trip_ID || '';
    const bundle = await ensureTripBundleLoaded(tripId);
    const ts = nowIso();
    const acc: Accommodation = {
      Accommodation_ID: newId(),
      Trip_ID: tripId,
      Name: body.Name || '',
      Address: body.Address || '',
      Check_In_Date: body.Check_In_Date || '',
      Check_Out_Date: body.Check_Out_Date || '',
      Price: Number(body.Price) || 0,
      Attachment: body.Attachment || '',
      Created_At: ts,
      Updated_At: ts,
    };
    writeLocalTripBundle(tripId, { ...bundle, accommodations: [...bundle.accommodations, acc] });
    return ok(acc);
  },

  updateAccommodation: async (accommodationId: string, body: Partial<Accommodation>) => {
    const tripId = body.Trip_ID || findTripIdForRecord(b => b.accommodations.some(a => a.Accommodation_ID === accommodationId));
    if (!tripId) return err('找不到住宿記錄');
    const bundle = readLocalTripBundle(tripId);
    const accommodations = bundle.accommodations.map(a =>
      a.Accommodation_ID === accommodationId ? { ...a, ...body, Updated_At: nowIso() } : a
    );
    writeLocalTripBundle(tripId, { ...bundle, accommodations });
    return ok(null);
  },

  deleteAccommodation: async (accommodationId: string) => {
    const tripId = findTripIdForRecord(b => b.accommodations.some(a => a.Accommodation_ID === accommodationId));
    if (!tripId) return ok(null);
    const bundle = readLocalTripBundle(tripId);
    writeLocalTripBundle(tripId, { ...bundle, accommodations: bundle.accommodations.filter(a => a.Accommodation_ID !== accommodationId) });
    return ok(null);
  },

  // ── Bookings ─────────────────────────────────────────────
  getBookings: async (tripId: string) => {
    const bundle = await ensureTripBundleLoaded(tripId);
    const sorted = [...bundle.bookings].sort((a, b) => (a.Date || '').localeCompare(b.Date || ''));
    return ok(sorted);
  },

  createBooking: async (body: Partial<Booking>) => {
    const tripId = body.Trip_ID || '';
    const bundle = await ensureTripBundleLoaded(tripId);
    const ts = nowIso();
    const booking: Booking = {
      Booking_ID: newId(),
      Trip_ID: tripId,
      Booking_Name: body.Booking_Name || '',
      Booking_Type: body.Booking_Type || '',
      Location: body.Location || '',
      Date: body.Date || '',
      Price: Number(body.Price) || 0,
      Attachment: body.Attachment || '',
      Created_At: ts,
      Updated_At: ts,
    };
    writeLocalTripBundle(tripId, { ...bundle, bookings: [...bundle.bookings, booking] });
    return ok(booking);
  },

  updateBooking: async (bookingId: string, body: Partial<Booking>) => {
    const tripId = body.Trip_ID || findTripIdForRecord(b => b.bookings.some(bk => bk.Booking_ID === bookingId));
    if (!tripId) return err('找不到預訂記錄');
    const bundle = readLocalTripBundle(tripId);
    const bookings = bundle.bookings.map(bk => (bk.Booking_ID === bookingId ? { ...bk, ...body, Updated_At: nowIso() } : bk));
    writeLocalTripBundle(tripId, { ...bundle, bookings });
    return ok(null);
  },

  deleteBooking: async (bookingId: string) => {
    const tripId = findTripIdForRecord(b => b.bookings.some(bk => bk.Booking_ID === bookingId));
    if (!tripId) return ok(null);
    const bundle = readLocalTripBundle(tripId);
    writeLocalTripBundle(tripId, { ...bundle, bookings: bundle.bookings.filter(bk => bk.Booking_ID !== bookingId) });
    return ok(null);
  },

  // ── Itinerary ────────────────────────────────────────────
  getItinerary: async (tripId: string) => {
    const bundle = await ensureTripBundleLoaded(tripId);
    const sorted = [...bundle.itinerary].sort((a, b) => {
      const dayDiff = Number(a.Day_Number) - Number(b.Day_Number);
      if (dayDiff !== 0) return dayDiff;
      const sortDiff = Number(a.Sort_Order || 0) - Number(b.Sort_Order || 0);
      if (sortDiff !== 0) return sortDiff;
      return (a.Time || '').localeCompare(b.Time || '');
    });
    return ok(sorted);
  },

  createItineraryItem: async (body: Partial<ItineraryItem>) => {
    const tripId = body.Trip_ID || '';
    const bundle = await ensureTripBundleLoaded(tripId);
    const ts = nowIso();
    const item: ItineraryItem = {
      Itinerary_ID: newId(),
      Trip_ID: tripId,
      Day_Number: Number(body.Day_Number) || 1,
      Date: body.Date || '',
      Time: body.Time || '',
      Activity_Name: body.Activity_Name || '',
      Activity: body.Activity || '',
      Note: body.Note || '',
      Location: body.Location || '',
      Sort_Order: Number(body.Sort_Order) || 0,
      Lat: body.Lat !== undefined && body.Lat !== '' ? body.Lat : undefined,
      Lng: body.Lng !== undefined && body.Lng !== '' ? body.Lng : undefined,
      Created_At: ts,
      Updated_At: ts,
    };
    writeLocalTripBundle(tripId, { ...bundle, itinerary: [...bundle.itinerary, item] });
    return ok(item);
  },

  updateItineraryItem: async (itineraryId: string, body: Partial<ItineraryItem>) => {
    const tripId = body.Trip_ID || findTripIdForRecord(b => b.itinerary.some(i => i.Itinerary_ID === itineraryId));
    if (!tripId) return err('找不到行程項目');
    const bundle = readLocalTripBundle(tripId);
    const itinerary = bundle.itinerary.map(item =>
      item.Itinerary_ID === itineraryId ? { ...item, ...body, Updated_At: nowIso() } : item
    );
    writeLocalTripBundle(tripId, { ...bundle, itinerary });
    return ok(null);
  },

  deleteItineraryItem: async (itineraryId: string) => {
    const tripId = findTripIdForRecord(b => b.itinerary.some(i => i.Itinerary_ID === itineraryId));
    if (!tripId) return ok(null);
    const bundle = readLocalTripBundle(tripId);
    writeLocalTripBundle(tripId, { ...bundle, itinerary: bundle.itinerary.filter(i => i.Itinerary_ID !== itineraryId) });
    return ok(null);
  },

  reorderItinerary: async (items: Array<{ Itinerary_ID: string; Sort_Order: number }>) => {
    if (items.length === 0) return ok(null);
    const firstId = items[0].Itinerary_ID;
    const tripId = findTripIdForRecord(b => b.itinerary.some(i => i.Itinerary_ID === firstId));
    if (!tripId) return ok(null);
    const bundle = readLocalTripBundle(tripId);
    const orderMap = new Map(items.map(i => [i.Itinerary_ID, i.Sort_Order]));
    const itinerary = bundle.itinerary.map(item =>
      orderMap.has(item.Itinerary_ID)
        ? { ...item, Sort_Order: orderMap.get(item.Itinerary_ID)!, Updated_At: nowIso() }
        : item
    );
    writeLocalTripBundle(tripId, { ...bundle, itinerary });
    return ok(null);
  },

  copyDayItinerary: async (body: { Trip_ID: string; fromDay: number; toDay: number; fromDate?: string; toDate?: string }) => {
    const bundle = await ensureTripBundleLoaded(body.Trip_ID);
    const sourceItems = bundle.itinerary.filter(i => Number(i.Day_Number) === Number(body.fromDay));
    if (sourceItems.length === 0) return ok([]);
    const ts = nowIso();
    const copied: ItineraryItem[] = sourceItems.map(item => ({
      ...item,
      Itinerary_ID: newId(),
      Day_Number: body.toDay,
      Date: body.toDate || '',
      Created_At: ts,
      Updated_At: ts,
    }));
    writeLocalTripBundle(body.Trip_ID, { ...bundle, itinerary: [...bundle.itinerary, ...copied] });
    return ok(copied);
  },

  // ── Alternative Itinerary ────────────────────────────────
  getAlternatives: async (tripId: string) => {
    const bundle = await ensureTripBundleLoaded(tripId);
    const sorted = [...bundle.alternatives].sort((a, b) => Number(a.Day_Number) - Number(b.Day_Number));
    return ok(sorted);
  },

  createAlternative: async (body: Partial<ItineraryAlternative>) => {
    const tripId = body.Trip_ID || '';
    const bundle = await ensureTripBundleLoaded(tripId);
    const alt: ItineraryAlternative = {
      Alt_ID: newId(),
      Trip_ID: tripId,
      Day_Number: Number(body.Day_Number) || 1,
      Time: body.Time || '',
      Activity: body.Activity || '',
      Activity_Name: body.Activity_Name || '',
      Note: body.Note || '',
      Location: body.Location || '',
      Lat: body.Lat,
      Lng: body.Lng,
      Created_At: nowIso(),
    };
    writeLocalTripBundle(tripId, { ...bundle, alternatives: [...bundle.alternatives, alt] });
    return ok(alt);
  },

  updateAlternative: async (altId: string, body: Partial<ItineraryAlternative>) => {
    const tripId = body.Trip_ID || findTripIdForRecord(b => b.alternatives.some(a => a.Alt_ID === altId));
    if (!tripId) return err('找不到備選景點');
    const bundle = readLocalTripBundle(tripId);
    const alternatives = bundle.alternatives.map(a => (a.Alt_ID === altId ? { ...a, ...body } : a));
    writeLocalTripBundle(tripId, { ...bundle, alternatives });
    return ok(null);
  },

  deleteAlternative: async (altId: string) => {
    const tripId = findTripIdForRecord(b => b.alternatives.some(a => a.Alt_ID === altId));
    if (!tripId) return ok(null);
    const bundle = readLocalTripBundle(tripId);
    writeLocalTripBundle(tripId, { ...bundle, alternatives: bundle.alternatives.filter(a => a.Alt_ID !== altId) });
    return ok(null);
  },

  // ── Day Accommodations ───────────────────────────────────
  getDayAccommodations: async (tripId: string) => {
    const bundle = await ensureTripBundleLoaded(tripId);
    const sorted = [...bundle.dayAccommodations].sort((a, b) => Number(a.Day_Number) - Number(b.Day_Number));
    return ok(sorted);
  },

  setDayAccommodation: async (body: Partial<DayAccommodation>) => {
    const tripId = body.Trip_ID || '';
    const bundle = await ensureTripBundleLoaded(tripId);
    const dayNumber = Number(body.Day_Number);
    const filtered = bundle.dayAccommodations.filter(da => Number(da.Day_Number) !== dayNumber);
    if (body.Accommodation_ID) {
      const ts = nowIso();
      filtered.push({
        Day_Accommodation_ID: newId(),
        Trip_ID: tripId,
        Day_Number: dayNumber,
        Date: body.Date || '',
        Accommodation_ID: body.Accommodation_ID,
        Created_At: ts,
        Updated_At: ts,
      });
    }
    writeLocalTripBundle(tripId, { ...bundle, dayAccommodations: filtered });
    return ok(null);
  },

  deleteDayAccommodation: async (dayAccommodationId: string) => {
    const tripId = findTripIdForRecord(b => b.dayAccommodations.some(da => da.Day_Accommodation_ID === dayAccommodationId));
    if (!tripId) return ok(null);
    const bundle = readLocalTripBundle(tripId);
    writeLocalTripBundle(tripId, {
      ...bundle,
      dayAccommodations: bundle.dayAccommodations.filter(da => da.Day_Accommodation_ID !== dayAccommodationId),
    });
    return ok(null);
  },

  // ── Expenses ─────────────────────────────────────────────
  getExpenses: async (tripId: string) => {
    const bundle = await ensureTripBundleLoaded(tripId);
    const sorted = [...bundle.expenses].sort((a, b) => (a.Date || '').localeCompare(b.Date || ''));
    return ok(sorted);
  },

  createExpense: async (body: Partial<Expense>): Promise<ApiResult<Expense>> => {
    const tripId = body.Trip_ID || '';
    const bundle = await ensureTripBundleLoaded(tripId);
    const index = readLocalIndex();
    const trip = index.trips.find(t => t.Trip_ID === tripId);
    const baseCurrency = trip?.Base_Currency || 'HKD';

    let rate = Number(body.Exchange_Rate) || 1;
    const origAmount = Number(body.Original_Amount) || 0;
    const cur = (body.Currency || baseCurrency).toUpperCase();
    if (cur === baseCurrency.toUpperCase()) {
      rate = 1;
    } else if (!body.Exchange_Rate || rate === 1) {
      const fetched = await fetchExchangeRate(cur, baseCurrency);
      if (fetched) rate = fetched;
    }
    const baseAmount = Math.round(origAmount * rate * 100) / 100;
    const flightSegments = normalizeFlightSegments(body as Record<string, unknown>);
    const firstSeg = flightSegments[0];
    const ts = nowIso();

    const expense: Expense = {
      Expense_ID: newId(),
      Trip_ID: tripId,
      Date: body.Date || '',
      Main_Category: body.Main_Category || '',
      Sub_Category: body.Sub_Category || '',
      Note: body.Note || '',
      Original_Amount: origAmount,
      Currency: cur,
      Exchange_Rate: rate,
      Base_Amount: baseAmount,
      Payer: body.Payer || '',
      Payer_ID: body.Payer_ID ?? null,
      Splitters: body.Splitters || '',
      Splitter_IDs: body.Splitter_IDs || [],
      Is_Settled: body.Is_Settled === true || String(body.Is_Settled).toUpperCase() === 'TRUE',
      Is_Booking: Boolean(body.Is_Booking),
      Flight_No: body.Flight_No || firstSeg?.flightNo || '',
      Airline: body.Airline || '',
      Departure_Location: body.Departure_Location || '',
      Arrival_Location: body.Arrival_Location || '',
      Flight_Date: body.Flight_Date || firstSeg?.date || '',
      Departure_Time: body.Departure_Time || firstSeg?.departureTime || '',
      Landing_Time: body.Landing_Time || '',
      Arrival_Date: body.Arrival_Date || firstSeg?.arrivalDate || '',
      Arrival_Time: body.Arrival_Time || firstSeg?.arrivalTime || '',
      Return_Landing_Time: body.Return_Landing_Time || '',
      Flight_Status: body.Flight_Status || '',
      Flight_Segments: flightSegments,
      Accommodation_Name: body.Accommodation_Name || '',
      Accommodation_Address: body.Accommodation_Address || '',
      Check_In_Date: body.Check_In_Date || '',
      Check_Out_Date: body.Check_Out_Date || '',
      Rail_Start_Date: body.Rail_Start_Date || '',
      Rail_End_Date: body.Rail_End_Date || '',
      Rail_Order_No: body.Rail_Order_No || '',
      Rail_Platform: body.Rail_Platform || '',
      Rental_Pickup_Date: body.Rental_Pickup_Date || '',
      Rental_Return_Date: body.Rental_Return_Date || '',
      Insurance_Start_Date: body.Insurance_Start_Date || '',
      Insurance_End_Date: body.Insurance_End_Date || '',
      Created_At: ts,
      Updated_At: ts,
    };
    writeLocalTripBundle(tripId, { ...bundle, expenses: [...bundle.expenses, expense] });
    return ok(expense);
  },

  updateExpense: async (expenseId: string, body: Partial<Expense>): Promise<ApiResult<null>> => {
    const tripId = body.Trip_ID || findTripIdForRecord(b => b.expenses.some(e => e.Expense_ID === expenseId));
    if (!tripId) return err('找不到支出記錄');
    const bundle = readLocalTripBundle(tripId);
    const index = readLocalIndex();
    const trip = index.trips.find(t => t.Trip_ID === tripId);
    const baseCurrency = trip?.Base_Currency || 'HKD';

    const expenses = bundle.expenses.map(existing => {
      if (existing.Expense_ID !== expenseId) return existing;
      const merged: Expense = { ...existing, ...body, Updated_At: nowIso() };
      const cur = String(merged.Currency || baseCurrency).toUpperCase();
      const rate = cur === baseCurrency.toUpperCase() ? 1 : (Number(merged.Exchange_Rate) || 1);
      const orig = Number(merged.Original_Amount) || 0;
      merged.Currency = cur;
      merged.Exchange_Rate = rate;
      merged.Base_Amount = Math.round(orig * rate * 100) / 100;
      if (body.Is_Settled !== undefined) {
        merged.Is_Settled = body.Is_Settled === true || String(body.Is_Settled).toUpperCase() === 'TRUE';
      }
      if (body.Flight_Segments !== undefined) {
        merged.Flight_Segments = normalizeFlightSegments(merged as unknown as Record<string, unknown>);
      }
      return merged;
    });
    writeLocalTripBundle(tripId, { ...bundle, expenses });
    return ok(null);
  },

  deleteExpense: async (expenseId: string) => {
    const tripId = findTripIdForRecord(b => b.expenses.some(e => e.Expense_ID === expenseId));
    if (!tripId) return ok(null);
    const bundle = readLocalTripBundle(tripId);
    writeLocalTripBundle(tripId, { ...bundle, expenses: bundle.expenses.filter(e => e.Expense_ID !== expenseId) });
    return ok(null);
  },

  getSettlement: async (tripId: string, displayCurrency?: string) => {
    const [expRes, memberRes, tripRes] = await Promise.all([
      api.getExpenses(tripId),
      api.getTripMembers(tripId),
      api.getTripById(tripId),
    ]);
    if (!expRes.success) return err(expRes.error);

    const trip = tripRes.success ? (tripRes as { success: true; data: Trip }).data : null;
    const baseCurrency = trip?.Base_Currency || 'HKD';
    const targetCurrency = displayCurrency || baseCurrency;
    const expenses = (expRes as { success: true; data: Expense[] }).data.filter(
      e => String(e.Is_Settled).toUpperCase() !== 'TRUE' && e.Is_Settled !== true
    );
    const tripMembers = memberRes.success
      ? (memberRes as { success: true; data: TripMember[] }).data
      : [];
    const memberNames = [
      ...tripMembers.map(m => m.Member_Name || ''),
      ...(trip?.Traveler_Names || []),
    ].map(name => String(name).trim()).filter(Boolean);
    const members = Array.from(new Set(memberNames));
    const memberIdToName: Record<string, string> = {};
    tripMembers.forEach(m => {
      if (m.Member_ID) memberIdToName[m.Member_ID] = m.Member_Name || '';
    });

    const amountOverrides = new Map<string, number>();
    const missingRateExpenses: NonNullable<Settlement['missingRateExpenses']> = [];
    for (const expense of expenses) {
      const expenseCurrency = String(expense.Currency || baseCurrency).toUpperCase();
      let amount: number | null = null;
      if (targetCurrency.toUpperCase() === expenseCurrency) {
        amount = Number(expense.Original_Amount);
      } else if (targetCurrency.toUpperCase() === baseCurrency.toUpperCase()) {
        amount = Number(expense.Base_Amount);
      } else {
        const rateResult = await fetchHistoricalExchangeRate(expenseCurrency, targetCurrency, expense.Date);
        if (rateResult !== null) amount = Number(expense.Original_Amount) * rateResult;
      }
      if (Number.isFinite(amount)) amountOverrides.set(expense.Expense_ID, Math.round((amount as number) * 100) / 100);
      else missingRateExpenses.push({ expenseId: expense.Expense_ID, date: expense.Date || '', from: expenseCurrency, to: targetCurrency });
    }

    const calculableExpenses = expenses.filter(expense => amountOverrides.has(expense.Expense_ID));
    const settlement = calcSettlement(calculableExpenses, members, memberIdToName, amountOverrides, targetCurrency, missingRateExpenses);
    return ok({ ...settlement, totalExpenseCount: expenses.length, resolvedExpenseCount: calculableExpenses.length });
  },

  // ── Categories ───────────────────────────────────────────
  getCategories: async () => {
    const index = await ensureIndexLoaded();
    return ok(index.categories.filter(c => String(c.Is_Active).toUpperCase() === 'TRUE'));
  },

  createCategory: async (body: Partial<Category>) => {
    const mainCategory = (body.Main_Category || '').trim();
    const subCategory = (body.Sub_Category || '').trim();
    if (!mainCategory || !subCategory) return err('請填寫主分類和子分類');

    const index = await ensureIndexLoaded();
    const ts = nowIso();
    const cat: Category = {
      Category_ID: newId(),
      Main_Category: mainCategory,
      Sub_Category: subCategory,
      Is_Active: 'TRUE',
      Created_At: ts,
      Updated_At: ts,
    };
    writeLocalIndex({ ...index, categories: [...index.categories, cat] });
    return ok(cat);
  },

  updateCategory: async (categoryId: string, body: Partial<Category>): Promise<ApiResult<null>> => {
    const index = await ensureIndexLoaded();
    const categories = index.categories.map(c =>
      c.Category_ID === categoryId
        ? {
            ...c,
            ...(body.Main_Category !== undefined ? { Main_Category: body.Main_Category } : {}),
            ...(body.Sub_Category !== undefined ? { Sub_Category: body.Sub_Category } : {}),
            ...(body.Is_Active !== undefined ? { Is_Active: body.Is_Active } : {}),
            Updated_At: nowIso(),
          }
        : c
    );
    writeLocalIndex({ ...index, categories });
    return ok(null);
  },

  deactivateCategory: async (categoryId: string) => {
    return api.updateCategory(categoryId, { Is_Active: 'FALSE' });
  },

  // ── User Profile & Trip Members ──────────────────────────
  getUserProfile: async () => {
    const index = await ensureIndexLoaded();
    const auth = getAuthConfig();
    if (index.profile) return ok(index.profile);
    if (!auth) return ok(null);
    const ts = nowIso();
    return ok({
      User_ID: auth.user.id,
      Display_Name: auth.user.name,
      Created_At: ts,
      Updated_At: ts,
    } as UserProfile);
  },

  upsertUserProfile: async (displayName: string) => {
    const index = await ensureIndexLoaded();
    const auth = getAuthConfig();
    const ts = nowIso();
    const profile: UserProfile = {
      User_ID: auth?.user.id || 'local-user',
      Display_Name: displayName.trim(),
      Created_At: index.profile?.Created_At || ts,
      Updated_At: ts,
    };
    writeLocalIndex({ ...index, profile });
    return ok(null);
  },

  getTripMembers: async (tripId: string) => {
    const index = await ensureIndexLoaded();
    const trip = index.trips.find(t => t.Trip_ID === tripId);
    const auth = getAuthConfig();
    const names = Array.from(new Set([
      trip?.Owner_Display_Name || auth?.user.name || '創建者',
      ...(trip?.Traveler_Names || []),
    ].map(n => n.trim()).filter(Boolean)));

    const ts = trip?.Created_At || nowIso();
    const members: TripMember[] = names.map((name, i) => ({
      Trip_Member_ID: `tm-${tripId}-${i}`,
      Trip_ID: tripId,
      Member_ID: i === 0 ? (auth?.user.id || 'owner') : `traveler-${name}`,
      Member_Name: name,
      Role: i === 0 ? 'owner' : 'collaborator',
      Is_Owner: i === 0,
      Created_At: ts,
    }));
    return ok(members);
  },

  updateTripMemberName: async (tripId: string, _isOwner: boolean, newName: string) => {
    const trimmed = newName.trim();
    const index = await ensureIndexLoaded();
    const idx = index.trips.findIndex(t => t.Trip_ID === tripId);
    if (idx !== -1) {
      const nextTrips = [...index.trips];
      nextTrips[idx] = { ...nextTrips[idx], Owner_Display_Name: trimmed, Updated_At: nowIso() };
      writeLocalIndex({ ...index, trips: nextTrips });
    }
    return ok(null);
  },

  // ── AI Advice (Direct Gemini REST API) ───────────────────
  generateAIAdvice: async (tripId: string, signal?: AbortSignal) => {
    try {
      const [tripRes, itiRes, fliRes, accRes, expRes] = await Promise.all([
        api.getTripById(tripId),
        api.getItinerary(tripId),
        api.getFlights(tripId),
        api.getAccommodations(tripId),
        api.getExpenses(tripId),
      ]);
      if (!tripRes.success) return err('找不到行程資料');

      const { advice, model } = await generateTripAdviceWithGemini(
        {
          trip: tripRes.data,
          itinerary: itiRes.success ? itiRes.data : [],
          flights: fliRes.success ? fliRes.data : [],
          accommodations: accRes.success ? accRes.data : [],
          expenses: expRes.success ? expRes.data : [],
        },
        signal,
      );
      return { success: true as const, data: advice, model };
    } catch (e: unknown) {
      if (e instanceof DOMException && e.name === 'AbortError') throw e;
      return err(e instanceof Error ? e.message : 'AI 建議生成失敗');
    }
  },

  // ── Receipt Analysis (Direct Gemini REST API) ────────────
  analyzeReceipt: async (
    imageDataUrl: string,
    tripId: string,
    baseCurrency: string,
    categories: Array<{ Main_Category?: string; Sub_Category?: string; mainCategory?: string; subCategory?: string }>,
    signal?: AbortSignal,
  ): Promise<ApiResult<ReceiptAnalysis>> => {
    void tripId;
    try {
      const data = await analyzeReceiptWithGemini({ imageDataUrl, baseCurrency, categories }, signal);
      return ok(data);
    } catch (e: unknown) {
      if (e instanceof DOMException && e.name === 'AbortError') throw e;
      return err(e instanceof Error ? e.message : '收據辨識失敗');
    }
  },

  // ── Reorder Expenses ─────────────────────────────────────
  reorderExpenses: async (tripId: string, orderedIds: string[]) => {
    const bundle = readLocalTripBundle(tripId);
    const orderMap = new Map(orderedIds.map((id, idx) => [id, idx]));
    const expenses = [...bundle.expenses].sort((a, b) => {
      const ia = orderMap.get(a.Expense_ID) ?? Number.MAX_SAFE_INTEGER;
      const ib = orderMap.get(b.Expense_ID) ?? Number.MAX_SAFE_INTEGER;
      return ia - ib;
    });
    writeLocalTripBundle(tripId, { ...bundle, expenses });
    return ok(null);
  },

  // ── Exchange Rate ────────────────────────────────────────
  getExchangeRate: async (from: string, to: string, signal?: AbortSignal) => {
    const rate = await fetchLiveExchangeRate(from, to, signal);
    if (rate === null) return err('暫時無法取得匯率，請稍後重試或手動輸入');
    return ok({ rate, from, to });
  },

  getHistoricalExchangeRate: async (from: string, to: string, date: string, signal?: AbortSignal) => {
    const rate = await fetchHistoricalExchangeRate(from, to, date, signal);
    if (rate === null) return err(`${date || '該日'} 暫時無法取得 ${from} → ${to} 匯率`);
    return ok({ rate, from, to, date: String(date || '').slice(0, 10) });
  },

  // ── Packing List (GitHub Repo + Local Cache Sync) ────────
  getPackingItems: async (tripId: string) => {
    const bundle = await ensureTripBundleLoaded(tripId);
    return ok(bundle.packingItems || []);
  },

  createPackingItem: async (tripId: string, item: Omit<PackingItem, 'id'>) => {
    const bundle = await ensureTripBundleLoaded(tripId);
    const created: PackingItem = {
      id: newId(),
      name: item.name,
      category: item.category,
      checked: item.checked,
    };
    writeLocalTripBundle(tripId, { ...bundle, packingItems: [...(bundle.packingItems || []), created] });
    return ok(created);
  },

  bulkCreatePackingItems: async (tripId: string, items: Array<Omit<PackingItem, 'id'>>) => {
    const bundle = await ensureTripBundleLoaded(tripId);
    const created: PackingItem[] = items.map(item => ({
      id: newId(),
      name: item.name,
      category: item.category,
      checked: item.checked,
    }));
    writeLocalTripBundle(tripId, { ...bundle, packingItems: [...(bundle.packingItems || []), ...created] });
    return ok(created);
  },

  updatePackingItem: async (id: string, updates: Partial<Pick<PackingItem, 'name' | 'category' | 'checked'>>) => {
    const tripId = findTripIdForRecord(b => (b.packingItems || []).some(p => p.id === id));
    if (!tripId) return ok(null);
    const bundle = readLocalTripBundle(tripId);
    const packingItems = (bundle.packingItems || []).map(p => (p.id === id ? { ...p, ...updates } : p));
    writeLocalTripBundle(tripId, { ...bundle, packingItems });
    return ok(null);
  },

  deletePackingItem: async (id: string) => {
    const tripId = findTripIdForRecord(b => (b.packingItems || []).some(p => p.id === id));
    if (!tripId) return ok(null);
    const bundle = readLocalTripBundle(tripId);
    writeLocalTripBundle(tripId, { ...bundle, packingItems: (bundle.packingItems || []).filter(p => p.id !== id) });
    return ok(null);
  },
};
