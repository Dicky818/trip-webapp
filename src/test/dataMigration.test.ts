import { describe, expect, it, beforeEach } from 'vitest';
import { exportAllDataAsJson, importDataFromJson } from '../lib/dataMigration';
import { readLocalIndex, readLocalTripBundle } from '../lib/githubStorage';

describe('dataMigration', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('imports Supabase SQL Editor wrapped JSON with expense_details into local/GitHub store', async () => {
    const supabaseSqlOutput = JSON.stringify([
      {
        export_json: {
          trips: [
            {
              id: 'trip-sapporo-1',
              trip_name: '2027 Sapporo',
              start_date: '2027-01-13',
              end_date: '2027-01-20',
              base_currency: 'HKD',
              owner_display_name: 'Dicky',
              traveler_names: ['Dicky', 'Alex'],
            },
          ],
          itinerary: [
            {
              id: 'iti-1',
              trip_id: 'trip-sapporo-1',
              day_number: 1,
              date: '2027-01-13',
              time: '15:15',
              activity_name: '新千歲機場入境',
              activity: '辦理入境',
              sort_order: 1,
            },
          ],
          itinerary_alternatives: [
            {
              id: 'alt-1',
              trip_id: 'trip-sapporo-1',
              day_number: 1,
              activity_name: '狸小路商店街',
              location_name: '札幌',
            },
          ],
          expenses: [
            {
              id: 'exp-1',
              trip_id: 'trip-sapporo-1',
              date: '2027-01-13',
              main_category: '交通',
              sub_category: '機票',
              original_amount: 3200,
              currency: 'HKD',
              exchange_rate: 1,
              base_amount: 3200,
              payer: 'Dicky',
              splitters: 'Dicky, Alex',
              is_settled: false,
            },
          ],
          expense_details: [
            {
              expense_id: 'exp-1',
              detail_type: 'flight',
              detail_data: {
                flight_no: 'HX692',
                airline: 'Hong Kong Airlines',
                flight_date: '2027-01-13',
              },
            },
          ],
          categories: [
            { id: 'c1', main_category: '交通', sub_category: '機票', is_active: true },
          ],
          user_profiles: [{ id: 'u1', display_name: 'Dicky' }],
        },
      },
    ]);

    const summary = await importDataFromJson(supabaseSqlOutput);
    expect(summary).toEqual({
      tripsCount: 1,
      itineraryCount: 1,
      alternativesCount: 1,
      expensesCount: 1,
      categoriesCount: 1,
    });

    const index = readLocalIndex();
    expect(index.trips).toHaveLength(1);
    expect(index.trips[0].Trip_Name).toBe('2027 Sapporo');
    expect(index.profile?.Display_Name).toBe('Dicky');

    const bundle = readLocalTripBundle('trip-sapporo-1');
    expect(bundle.itinerary).toHaveLength(1);
    expect(bundle.alternatives).toHaveLength(1);
    expect(bundle.expenses[0].Flight_No).toBe('HX692');

    // Round-trip backup export & re-import
    const backupJson = exportAllDataAsJson();
    localStorage.clear();
    const reimport = await importDataFromJson(backupJson);
    expect(reimport.tripsCount).toBe(1);
    expect(readLocalTripBundle('trip-sapporo-1').expenses[0].Flight_No).toBe('HX692');
  });
});
