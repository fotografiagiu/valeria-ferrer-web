-- Staff-created profiles, separate from the deployed static catalog.
CREATE TABLE IF NOT EXISTS public.staff_catalog_profiles (
  slug TEXT PRIMARY KEY,
  profile JSONB NOT NULL,
  photos JSONB NOT NULL,
  created_by UUID REFERENCES public.staff_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.staff_catalog_profiles ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE public.staff_catalog_profiles FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE public.staff_catalog_profiles FROM authenticated;
  END IF;
END $$;
