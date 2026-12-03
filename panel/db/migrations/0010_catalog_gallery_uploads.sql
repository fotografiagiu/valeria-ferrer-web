-- Existing staged photo uploads may also be attached to any catalogue ficha.
ALTER TABLE public.staff_catalog_photo_uploads
  ADD COLUMN IF NOT EXISTS gallery_slug TEXT REFERENCES public.model_overrides(slug) ON DELETE CASCADE;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'staff_catalog_photo_single_owner' AND conrelid = 'public.staff_catalog_photo_uploads'::regclass) THEN
    ALTER TABLE public.staff_catalog_photo_uploads ADD CONSTRAINT staff_catalog_photo_single_owner CHECK (profile_slug IS NULL OR gallery_slug IS NULL);
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS staff_catalog_photo_gallery_idx ON public.staff_catalog_photo_uploads(gallery_slug) WHERE gallery_slug IS NOT NULL;
CREATE INDEX IF NOT EXISTS staff_catalog_photo_unattached_idx ON public.staff_catalog_photo_uploads(staff_user_id, created_at) WHERE profile_slug IS NULL AND gallery_slug IS NULL;
