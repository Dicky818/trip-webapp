/**
 * Shared 16-color palette for itinerary days across ItineraryTab, MapTab, and TimetableTab.
 */
export const DAY_COLORS = [
  '#2563eb', '#dc2626', '#16a34a', '#d97706', '#9333ea',
  '#0891b2', '#db2777', '#65a30d', '#ea580c', '#7c3aed',
  '#0284c7', '#be185d', '#15803d', '#b45309', '#6d28d9',
  '#0e7490',
] as const;

export function getDayColor(day: number): string {
  const idx = ((day - 1) % DAY_COLORS.length + DAY_COLORS.length) % DAY_COLORS.length;
  return DAY_COLORS[idx];
}
