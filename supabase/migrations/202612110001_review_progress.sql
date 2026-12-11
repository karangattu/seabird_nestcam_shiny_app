-- One confirmed ordered list per retrieval. Only basenames are shared.
BEGIN;
CREATE TABLE IF NOT EXISTS public.review_inventories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  camera_location text NOT NULL,
  camera_unit text NOT NULL,
  retrieval_date text NOT NULL,
  filenames text[] NOT NULL CHECK (cardinality(filenames) > 0),
  reviewer_name text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (camera_location, camera_unit, retrieval_date)
);
CREATE TABLE IF NOT EXISTS public.review_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  camera_location text NOT NULL,
  camera_unit text NOT NULL,
  retrieval_date text NOT NULL,
  start_filename text NOT NULL,
  end_filename text NOT NULL,
  reviewer_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.review_decisions IS 'Explicit no-activity ranges, separate from observations.';
CREATE TABLE IF NOT EXISTS public.review_flags (
  id uuid PRIMARY KEY REFERENCES public.annotations(id) ON DELETE CASCADE,
  reviewer_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS annotations_batch_idx ON public.annotations (camera_location, camera_unit, retrieval_date, id);
CREATE INDEX IF NOT EXISTS decisions_batch_idx ON public.review_decisions (camera_location, camera_unit, retrieval_date, id);

-- Follow the existing trusted-team access model without changing existing policies.
DO $$
DECLARE target text;
BEGIN
  FOREACH target IN ARRAY ARRAY['review_inventories','review_decisions','review_flags'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', target);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', target);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON public.%I TO anon, authenticated', target);
    IF target <> 'review_inventories' THEN
      EXECUTE format('GRANT DELETE ON public.%I TO anon, authenticated', target);
    END IF;
    EXECUTE format('DROP POLICY IF EXISTS team_review ON public.%I', target);
    EXECUTE format('CREATE POLICY team_review ON public.%I FOR ALL TO anon, authenticated USING (true) WITH CHECK (true)', target);
    IF EXISTS (SELECT FROM pg_publication WHERE pubname='supabase_realtime')
       AND NOT EXISTS (SELECT FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename=target) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', target);
    END IF;
  END LOOP;
END $$;
COMMIT;
