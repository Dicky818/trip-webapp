-- Packing list cloud sync table for trip_planner schema.
-- Supports multi-device and collaborator packing checklists with RLS.

CREATE TABLE IF NOT EXISTS trip_planner.packing_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES trip_planner.trips(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '其他',
  checked BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_packing_items_trip_id
  ON trip_planner.packing_items (trip_id);

ALTER TABLE trip_planner.packing_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "packing_items_select_trip_member" ON trip_planner.packing_items;
CREATE POLICY "packing_items_select_trip_member"
  ON trip_planner.packing_items
  FOR SELECT
  USING (trip_planner.user_has_trip_access(trip_id));

DROP POLICY IF EXISTS "packing_items_insert_trip_member" ON trip_planner.packing_items;
CREATE POLICY "packing_items_insert_trip_member"
  ON trip_planner.packing_items
  FOR INSERT
  WITH CHECK (trip_planner.user_has_trip_access(trip_id));

DROP POLICY IF EXISTS "packing_items_update_trip_member" ON trip_planner.packing_items;
CREATE POLICY "packing_items_update_trip_member"
  ON trip_planner.packing_items
  FOR UPDATE
  USING (trip_planner.user_has_trip_access(trip_id))
  WITH CHECK (trip_planner.user_has_trip_access(trip_id));

DROP POLICY IF EXISTS "packing_items_delete_trip_member" ON trip_planner.packing_items;
CREATE POLICY "packing_items_delete_trip_member"
  ON trip_planner.packing_items
  FOR DELETE
  USING (trip_planner.user_has_trip_access(trip_id));
