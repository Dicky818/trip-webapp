import type {
  Accommodation,
  Booking,
  Category,
  DayAccommodation,
  Expense,
  Flight,
  ItineraryAlternative,
  ItineraryItem,
  PackingItem,
  Trip,
  UserProfile,
} from '../types/trip';
import { normalizeFlightSegments } from './flightDuration';
import {
  DEFAULT_SEED_CATEGORIES,
  flushPendingGitHubWrites,
  IndexStoreData,
  readLocalIndex,
  readLocalTripBundle,
  TripBundleData,
  writeLocalIndex,
  writeLocalTripBundle,
} from './githubStorage';

export const SUPABASE_EXPORT_SQL = `SELECT json_build_object(
  'trips', COALESCE((SELECT json_agg(row_to_json(t)) FROM (
    SELECT id, trip_name, start_date, end_date, base_currency, share_code,
           owner_display_name, traveler_names, deleted_at, created_at, updated_at
    FROM trip_planner.trips
    WHERE deleted_at IS NULL
  ) t), '[]'::json),
  'itinerary', COALESCE((SELECT json_agg(row_to_json(i)) FROM trip_planner.itinerary i), '[]'::json),
  'itinerary_alternatives', COALESCE((SELECT json_agg(row_to_json(a)) FROM trip_planner.itinerary_alternatives a), '[]'::json),
  'expenses', COALESCE((SELECT json_agg(row_to_json(e)) FROM trip_planner.expenses e), '[]'::json),
  'expense_details', COALESCE((SELECT json_agg(row_to_json(d)) FROM trip_planner.expense_details d), '[]'::json),
  'flights', COALESCE((SELECT json_agg(row_to_json(f)) FROM trip_planner.flights f), '[]'::json),
  'accommodations', COALESCE((SELECT json_agg(row_to_json(ac)) FROM trip_planner.accommodations ac), '[]'::json),
  'bookings', COALESCE((SELECT json_agg(row_to_json(b)) FROM trip_planner.bookings b), '[]'::json),
  'day_accommodations', COALESCE((SELECT json_agg(row_to_json(da)) FROM trip_planner.day_accommodations da), '[]'::json),
  'categories', COALESCE((SELECT json_agg(row_to_json(c)) FROM trip_planner.categories c WHERE c.is_active = true), '[]'::json),
  'user_profiles', COALESCE((SELECT json_agg(row_to_json(u)) FROM trip_planner.user_profiles u), '[]'::json)
) AS export_json;`;

export interface ImportSummary {
  tripsCount: number;
  itineraryCount: number;
  alternativesCount: number;
  expensesCount: number;
  categoriesCount: number;
}

function unwrapPayload(parsed: unknown): Record<string, unknown> {
  if (Array.isArray(parsed) && parsed.length > 0) {
    return unwrapPayload(parsed[0]);
  }
  if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (obj.export_json && typeof obj.export_json === 'object') {
      return obj.export_json as Record<string, unknown>;
    }
    if (typeof obj.export_json === 'string') {
      return unwrapPayload(JSON.parse(obj.export_json));
    }
    return obj;
  }
  throw new Error('JSON 格式無效，請貼上 Supabase 匯出結果或 Trip-WebApp 備份檔');
}

function mapSupabaseTrip(r: Record<string, unknown>): Trip {
  return {
    Trip_ID: String(r.id || r.Trip_ID || ''),
    Trip_Name: String(r.trip_name || r.Trip_Name || '未命名行程'),
    Start_Date: String(r.start_date || r.Start_Date || ''),
    End_Date: String(r.end_date || r.End_Date || ''),
    Base_Currency: String(r.base_currency || r.Base_Currency || 'HKD'),
    Created_At: String(r.created_at || r.Created_At || ''),
    Updated_At: String(r.updated_at || r.Updated_At || ''),
    Status: r.deleted_at ? 'Deleted' : 'active',
    Share_Code: String(r.share_code || r.Share_Code || ''),
    Owner_Display_Name: String(r.owner_display_name || r.Owner_Display_Name || ''),
    Traveler_Names: Array.isArray(r.traveler_names)
      ? (r.traveler_names as unknown[]).filter((n): n is string => typeof n === 'string' && n.trim().length > 0)
      : Array.isArray(r.Traveler_Names)
        ? (r.Traveler_Names as string[])
        : [],
    Deleted_At: (r.deleted_at as string) || null,
    Is_Owner: true,
  };
}

function mapSupabaseItinerary(r: Record<string, unknown>): ItineraryItem {
  return {
    Itinerary_ID: String(r.id || r.Itinerary_ID || ''),
    Trip_ID: String(r.trip_id || r.Trip_ID || ''),
    Day_Number: Number(r.day_number ?? r.Day_Number ?? 1),
    Date: String(r.date || r.Date || ''),
    Time: String(r.time || r.Time || ''),
    Activity_Name: String(r.activity_name || r.Activity_Name || ''),
    Activity: String(r.activity || r.Activity || ''),
    Note: String(r.note || r.Note || ''),
    Location: String(r.location || r.Location || ''),
    Sort_Order: Number(r.sort_order ?? r.Sort_Order ?? 0),
    Lat: r.lat !== null && r.lat !== undefined ? (r.lat as number | string) : (r.Lat as number | string | undefined),
    Lng: r.lng !== null && r.lng !== undefined ? (r.lng as number | string) : (r.Lng as number | string | undefined),
    Created_At: String(r.created_at || r.Created_At || ''),
    Updated_At: String(r.updated_at || r.Updated_At || ''),
  };
}

function mapSupabaseAlternative(r: Record<string, unknown>): ItineraryAlternative {
  return {
    Alt_ID: String(r.id || r.Alt_ID || ''),
    Trip_ID: String(r.trip_id || r.Trip_ID || ''),
    Day_Number: Number(r.day_number ?? r.Day_Number ?? 1),
    Time: String(r.time || r.Time || ''),
    Activity_Name: String(r.activity_name || r.Activity_Name || ''),
    Activity: String(r.activity || r.Activity || ''),
    Note: String(r.note || r.Note || ''),
    Location: String(r.location_name || r.location || r.Location || ''),
    Lat: r.lat !== null && r.lat !== undefined && r.lat !== '' ? Number(r.lat) : (r.Lat !== null && r.Lat !== undefined && r.Lat !== '' ? Number(r.Lat) : undefined),
    Lng: r.lng !== null && r.lng !== undefined && r.lng !== '' ? Number(r.lng) : (r.Lng !== null && r.Lng !== undefined && r.Lng !== '' ? Number(r.Lng) : undefined),
    Created_At: String(r.created_at || r.Created_At || ''),
  };
}

function mapSupabaseExpense(
  r: Record<string, unknown>,
  detailsByExpenseId: Map<string, Array<{ detail_type: string; detail_data: Record<string, unknown> }>>,
): Expense {
  const id = String(r.id || r.Expense_ID || '');
  const exp: Expense = {
    Expense_ID: id,
    Trip_ID: String(r.trip_id || r.Trip_ID || ''),
    Date: String(r.date || r.Date || ''),
    Main_Category: String(r.main_category || r.Main_Category || ''),
    Sub_Category: String(r.sub_category || r.Sub_Category || ''),
    Note: String(r.note || r.Note || ''),
    Original_Amount: Number(r.original_amount ?? r.Original_Amount ?? 0),
    Currency: String(r.currency || r.Currency || 'HKD'),
    Exchange_Rate: Number(r.exchange_rate ?? r.Exchange_Rate ?? 1),
    Base_Amount: Number(r.base_amount ?? r.Base_Amount ?? 0),
    Payer: String(r.payer || r.Payer || ''),
    Payer_ID: (r.payer_id as string) || (r.Payer_ID as string) || undefined,
    Splitters: String(r.splitters || r.Splitters || ''),
    Splitter_IDs: Array.isArray(r.splitter_ids) ? (r.splitter_ids as string[]) : (r.Splitter_IDs as string[] | undefined),
    Is_Settled: r.is_settled === true || r.Is_Settled === true || String(r.is_settled ?? r.Is_Settled).toUpperCase() === 'TRUE',
    Is_Booking: Boolean(r.is_booking ?? r.Is_Booking ?? false),
    Flight_No: '',
    Airline: '',
    Departure_Location: '',
    Arrival_Location: '',
    Flight_Date: '',
    Departure_Time: '',
    Landing_Time: '',
    Arrival_Date: '',
    Arrival_Time: '',
    Return_Landing_Time: '',
    Flight_Status: '',
    Accommodation_Name: '',
    Accommodation_Address: '',
    Check_In_Date: '',
    Check_Out_Date: '',
    Rail_Start_Date: '',
    Rail_End_Date: '',
    Rail_Order_No: '',
    Rail_Platform: '',
    Rental_Pickup_Date: '',
    Rental_Return_Date: '',
    Insurance_Start_Date: '',
    Insurance_End_Date: '',
    Created_At: String(r.created_at || r.Created_At || ''),
    Updated_At: String(r.updated_at || r.Updated_At || ''),
  };

  const details = detailsByExpenseId.get(id) || [];
  for (const det of details) {
    const d = det.detail_data || {};
    if (det.detail_type === 'flight') {
      exp.Flight_No = String(d.flight_no || '');
      exp.Airline = String(d.airline || '');
      exp.Departure_Location = String(d.departure_location || '');
      exp.Arrival_Location = String(d.arrival_location || '');
      exp.Flight_Date = String(d.flight_date || '');
      exp.Departure_Time = String(d.departure_time || '');
      exp.Landing_Time = String(d.landing_time || '');
      exp.Arrival_Date = String(d.arrival_date || '');
      exp.Arrival_Time = String(d.arrival_time || '');
      exp.Return_Landing_Time = String(d.return_landing_time || '');
      exp.Flight_Status = String(d.flight_status || '');
      if (Array.isArray(d.flight_segments)) {
        exp.Flight_Segments = normalizeFlightSegments({ ...exp, Flight_Segments: d.flight_segments } as unknown as Record<string, unknown>);
      }
    } else if (det.detail_type === 'accommodation') {
      exp.Accommodation_Name = String(d.name || '');
      exp.Accommodation_Address = String(d.address || '');
      exp.Check_In_Date = String(d.check_in_date || '');
      exp.Check_Out_Date = String(d.check_out_date || '');
    } else if (det.detail_type === 'rail') {
      exp.Rail_Start_Date = String(d.start_date || '');
      exp.Rail_End_Date = String(d.end_date || '');
      exp.Rail_Order_No = String(d.order_no || '');
      exp.Rail_Platform = String(d.platform || '');
    } else if (det.detail_type === 'rental_car') {
      exp.Rental_Pickup_Date = String(d.pickup_date || '');
      exp.Rental_Return_Date = String(d.return_date || '');
    } else if (det.detail_type === 'insurance') {
      exp.Insurance_Start_Date = String(d.start_date || '');
      exp.Insurance_End_Date = String(d.end_date || '');
    }
  }
  return exp;
}

export function exportAllDataAsJson(): string {
  const index = readLocalIndex();
  const bundles: Record<string, TripBundleData> = {};
  for (const trip of index.trips) {
    bundles[trip.Trip_ID] = readLocalTripBundle(trip.Trip_ID);
  }
  return JSON.stringify(
    {
      format: 'trip-webapp-backup-v1',
      exportedAt: new Date().toISOString(),
      index,
      bundles,
    },
    null,
    2,
  );
}

export async function importDataFromJson(rawJson: string): Promise<ImportSummary> {
  const parsed = JSON.parse(rawJson.trim());
  const payload = unwrapPayload(parsed);

  // Format A: Native Trip-WebApp Backup
  if (payload.format === 'trip-webapp-backup-v1' && payload.index && payload.bundles) {
    const incomingIndex = payload.index as IndexStoreData;
    const incomingBundles = payload.bundles as Record<string, TripBundleData>;
    const currentIndex = readLocalIndex();

    const mergedTripsMap = new Map<string, Trip>();
    currentIndex.trips.forEach(t => mergedTripsMap.set(t.Trip_ID, t));
    (incomingIndex.trips || []).forEach(t => mergedTripsMap.set(t.Trip_ID, { ...t, Is_Owner: true }));

    const nextIndex: IndexStoreData = {
      version: 1,
      profile: incomingIndex.profile || currentIndex.profile,
      categories: incomingIndex.categories?.length ? incomingIndex.categories : currentIndex.categories,
      trips: Array.from(mergedTripsMap.values()),
    };
    writeLocalIndex(nextIndex, 'feat(migration): import Trip-WebApp backup index');

    let itineraryCount = 0;
    let alternativesCount = 0;
    let expensesCount = 0;
    for (const [tripId, bundle] of Object.entries(incomingBundles)) {
      itineraryCount += (bundle.itinerary || []).length;
      alternativesCount += (bundle.alternatives || []).length;
      expensesCount += (bundle.expenses || []).length;
      writeLocalTripBundle(tripId, { ...bundle, tripId }, `feat(migration): import backup for trip ${tripId.slice(0, 8)}`);
    }
    await flushPendingGitHubWrites();
    return {
      tripsCount: (incomingIndex.trips || []).length,
      itineraryCount,
      alternativesCount,
      expensesCount,
      categoriesCount: nextIndex.categories.length,
    };
  }

  // Format B: Supabase SQL Export JSON
  const rawTrips = Array.isArray(payload.trips) ? (payload.trips as Record<string, unknown>[]) : [];
  if (rawTrips.length === 0) {
    throw new Error('JSON 中找不到任何行程（trips 為空）');
  }

  const rawItinerary = Array.isArray(payload.itinerary) ? (payload.itinerary as Record<string, unknown>[]) : [];
  const rawAlts = Array.isArray(payload.itinerary_alternatives) ? (payload.itinerary_alternatives as Record<string, unknown>[]) : [];
  const rawExpenses = Array.isArray(payload.expenses) ? (payload.expenses as Record<string, unknown>[]) : [];
  const rawExpenseDetails = Array.isArray(payload.expense_details) ? (payload.expense_details as Record<string, unknown>[]) : [];
  const rawFlights = Array.isArray(payload.flights) ? (payload.flights as Record<string, unknown>[]) : [];
  const rawAccommodations = Array.isArray(payload.accommodations) ? (payload.accommodations as Record<string, unknown>[]) : [];
  const rawBookings = Array.isArray(payload.bookings) ? (payload.bookings as Record<string, unknown>[]) : [];
  const rawDayAcc = Array.isArray(payload.day_accommodations) ? (payload.day_accommodations as Record<string, unknown>[]) : [];
  const rawCategories = Array.isArray(payload.categories) ? (payload.categories as Record<string, unknown>[]) : [];
  const rawProfiles = Array.isArray(payload.user_profiles) ? (payload.user_profiles as Record<string, unknown>[]) : [];
  const rawPacking = Array.isArray(payload.packing_items) ? (payload.packing_items as Record<string, unknown>[]) : [];

  const detailsByExpenseId = new Map<string, Array<{ detail_type: string; detail_data: Record<string, unknown> }>>();
  for (const d of rawExpenseDetails) {
    const expId = String(d.expense_id || '');
    if (!expId) continue;
    const list = detailsByExpenseId.get(expId) || [];
    list.push({
      detail_type: String(d.detail_type || ''),
      detail_data: (d.detail_data as Record<string, unknown>) || {},
    });
    detailsByExpenseId.set(expId, list);
  }

  const currentIndex = readLocalIndex();
  const mergedTripsMap = new Map<string, Trip>();
  currentIndex.trips.forEach(t => mergedTripsMap.set(t.Trip_ID, t));
  const importedTrips = rawTrips.map(mapSupabaseTrip).filter(t => t.Trip_ID);
  importedTrips.forEach(t => mergedTripsMap.set(t.Trip_ID, t));

  const mappedCategories: Category[] = rawCategories.length > 0
    ? rawCategories.map(c => ({
        Category_ID: String(c.id || c.Category_ID || ''),
        Main_Category: String(c.main_category || c.Main_Category || ''),
        Sub_Category: String(c.sub_category || c.Sub_Category || ''),
        Is_Active: c.is_active === false ? 'FALSE' : 'TRUE',
        Created_At: String(c.created_at || ''),
        Updated_At: String(c.updated_at || ''),
      }))
    : (currentIndex.categories.length > 0 ? currentIndex.categories : DEFAULT_SEED_CATEGORIES);

  const firstProfile = rawProfiles[0];
  const mappedProfile: UserProfile | null = firstProfile
    ? {
        User_ID: String(firstProfile.id || currentIndex.profile?.User_ID || 'owner'),
        Display_Name: String(firstProfile.display_name || currentIndex.profile?.Display_Name || ''),
        Created_At: String(firstProfile.created_at || new Date().toISOString()),
        Updated_At: String(firstProfile.updated_at || new Date().toISOString()),
      }
    : currentIndex.profile;

  writeLocalIndex(
    {
      version: 1,
      profile: mappedProfile,
      categories: mappedCategories,
      trips: Array.from(mergedTripsMap.values()),
    },
    `feat(migration): import ${importedTrips.length} trips from Supabase`,
  );

  let totalItinerary = 0;
  let totalAlts = 0;
  let totalExpenses = 0;

  for (const trip of importedTrips) {
    const tid = trip.Trip_ID;
    const itinerary = rawItinerary.filter(i => String(i.trip_id || i.Trip_ID) === tid).map(mapSupabaseItinerary);
    const alternatives = rawAlts.filter(a => String(a.trip_id || a.Trip_ID) === tid).map(mapSupabaseAlternative);
    const expenses = rawExpenses.filter(e => String(e.trip_id || e.Trip_ID) === tid).map(e => mapSupabaseExpense(e, detailsByExpenseId));
    const flights: Flight[] = rawFlights
      .filter(f => String(f.trip_id || f.Trip_ID) === tid)
      .map(f => ({
        Flight_ID: String(f.id || f.Flight_ID || ''),
        Trip_ID: tid,
        Flight_No: String(f.flight_no || ''),
        Flight_Date: String(f.flight_date || ''),
        Airline: String(f.airline || ''),
        Departure_Location: String(f.departure_location || ''),
        Arrival_Location: String(f.arrival_location || ''),
        Departure_Time: String(f.departure_time || ''),
        Arrival_Time: String(f.arrival_time || ''),
        Arrival_Date: String(f.arrival_date || ''),
        Duration: String(f.duration || ''),
        Status: 'confirmed',
        Source_Type: 'manual',
        Attachment: String(f.attachment || ''),
        Created_At: String(f.created_at || ''),
        Updated_At: String(f.updated_at || ''),
      }));
    const accommodations: Accommodation[] = rawAccommodations
      .filter(a => String(a.trip_id || a.Trip_ID) === tid)
      .map(a => ({
        Accommodation_ID: String(a.id || a.Accommodation_ID || ''),
        Trip_ID: tid,
        Name: String(a.name || ''),
        Address: String(a.address || ''),
        Check_In_Date: String(a.check_in_date || ''),
        Check_Out_Date: String(a.check_out_date || ''),
        Price: Number(a.price || 0),
        Attachment: String(a.attachment || ''),
        Created_At: String(a.created_at || ''),
        Updated_At: String(a.updated_at || ''),
      }));
    const bookings: Booking[] = rawBookings
      .filter(b => String(b.trip_id || b.Trip_ID) === tid)
      .map(b => ({
        Booking_ID: String(b.id || b.Booking_ID || ''),
        Trip_ID: tid,
        Booking_Name: String(b.booking_name || ''),
        Booking_Type: String(b.booking_type || ''),
        Location: String(b.location || ''),
        Date: String(b.date || ''),
        Price: Number(b.price || 0),
        Attachment: String(b.attachment || ''),
        Created_At: String(b.created_at || ''),
        Updated_At: String(b.updated_at || ''),
      }));
    const dayAccommodations: DayAccommodation[] = rawDayAcc
      .filter(da => String(da.trip_id || da.Trip_ID) === tid)
      .map(da => ({
        Day_Accommodation_ID: String(da.id || da.Day_Accommodation_ID || ''),
        Trip_ID: tid,
        Day_Number: Number(da.day_number || 1),
        Date: String(da.date || ''),
        Accommodation_ID: String(da.accommodation_id || ''),
        Created_At: String(da.created_at || ''),
        Updated_At: String(da.updated_at || ''),
      }));
    const packingItems: PackingItem[] = rawPacking
      .filter(p => String(p.trip_id || '') === tid)
      .map(p => ({
        id: String(p.id || ''),
        name: String(p.name || ''),
        category: String(p.category || '其他'),
        checked: Boolean(p.checked),
      }));

    totalItinerary += itinerary.length;
    totalAlts += alternatives.length;
    totalExpenses += expenses.length;

    writeLocalTripBundle(
      tid,
      {
        tripId: tid,
        flights,
        accommodations,
        bookings,
        itinerary,
        alternatives,
        dayAccommodations,
        expenses,
        packingItems,
      },
      `feat(migration): import ${trip.Trip_Name} from Supabase`,
    );
  }

  await flushPendingGitHubWrites();

  return {
    tripsCount: importedTrips.length,
    itineraryCount: totalItinerary,
    alternativesCount: totalAlts,
    expensesCount: totalExpenses,
    categoriesCount: mappedCategories.length,
  };
}
