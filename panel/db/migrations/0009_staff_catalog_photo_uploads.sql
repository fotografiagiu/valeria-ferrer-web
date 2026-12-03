-- Upload individually so large galleries do not need a single oversized HTTP request.
CREATE TABLE IF NOT EXISTS public.staff_catalog_photo_uploads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_user_id UUID NOT NULL REFERENCES public.staff_users(id),
  profile_slug TEXT REFERENCES public.staff_catalog_profiles(slug) ON DELETE CASCADE,
  position INTEGER CHECK (position BETWEEN 1 AND 20),
  content_type TEXT NOT NULL,
  data_base64 TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (profile_slug, position),
  CHECK ((profile_slug IS NULL) = (position IS NULL))
);
CREATE INDEX IF NOT EXISTS staff_catalog_photo_pending_idx ON public.staff_catalog_photo_uploads(staff_user_id, created_at) WHERE profile_slug IS NULL;
ALTER TABLE public.staff_catalog_photo_uploads ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE public.staff_catalog_photo_uploads FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE public.staff_catalog_photo_uploads FROM authenticated;
  END IF;
END $$;
