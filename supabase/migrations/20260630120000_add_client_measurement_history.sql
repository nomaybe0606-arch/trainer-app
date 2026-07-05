/*
  # Add client measurement history

  Stores every body measurement as a separate editable record so progress can be
  compared against the previous measurement instead of overwriting the initial
  values on the client row.
*/

CREATE TABLE IF NOT EXISTS client_measurements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  measured_at date NOT NULL DEFAULT CURRENT_DATE,
  weight numeric,
  chest numeric,
  waist numeric,
  hips numeric,
  biceps numeric,
  thigh numeric,
  calf numeric,
  notes text DEFAULT '',
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS client_measurements_client_date_idx
  ON client_measurements(client_id, measured_at DESC, created_at DESC);

ALTER TABLE client_measurements ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'client_measurements'
      AND policyname = 'Allow all operations on client measurements for demo'
  ) THEN
    CREATE POLICY "Allow all operations on client measurements for demo"
      ON client_measurements
      FOR ALL
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;
