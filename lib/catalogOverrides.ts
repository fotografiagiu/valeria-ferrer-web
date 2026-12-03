/**
 * Public catalog overrides from the staff panel (Neon via GET /api/public/overrides).
 * Web has no DATABASE_URL — read-only fetch + static fallback.
 */

export type PublicOverrideRow = {
  slug: string;
  displayOrder: number;
  coverImagePath: string;
  /** Ordered gallery after cover; omit/null = catalog default images order. */
  galleryImagePaths?: string[] | null;
  uploadedImagePaths?: string[];
};

export type RemoteCatalogProfile = {
  id: string; slug: string; name: string; nationality: string; age: number;
  height: string; weight?: string; description: string; shortDescription: string;
  city: string; active: true; isNew: true; coverImageUrl: string; images: string[];
};

export function mergeRemoteProfiles<T extends CatalogLike>(models: T[], profiles: RemoteCatalogProfile[] = []): T[] {
  const known = new Set(models.map((m) => m.slug));
  const added = profiles.filter((p) => !known.has(p.slug)).map((p) => ({
    ...p, image: p.coverImageUrl, hoverImage: p.images[1] || p.coverImageUrl,
    gallery: p.images, location: `${p.city} | Centro`, vip: false, black: false,
    featured: false, tags: [], services: [], vipRates: {},
  } as unknown as T));
  return [...models, ...added];
}

export type PublicOverridesPayload = {
  orderVersion: number;
  updatedAt: string;
  models: PublicOverrideRow[];
  /** Slugs staff removed from panel — hide from public grids even if still in models.json. */
  hiddenSlugs?: string[];
  profiles?: RemoteCatalogProfile[];
};

type CatalogLike = {
  slug: string;
  coverImageUrl?: string;
  profileImageUrl?: string;
  image?: string;
  hoverImage?: string;
  gallery?: string[];
  images?: string[];
};

/** Home pin fallback — must stay aligned with panel effectiveOrder until overrides load. */
export const HOME_PIN_ORDER: readonly string[] = [
  'camila',
  'sofia2',
  'daniela',
  'shantell',
  'thania',
  'pamela',
  'irene',
  'karol',
  'adara',
  'luna',
  'naty',
  'gaby',
  'paula-vip',
  'carla',
  'bea',
  'melody',
  'alicia',
] as const;

/** Static Home order when overrides are unavailable. */
export function applyHomePinOrder<T extends { slug: string }>(activeModels: T[]): T[] {
  const pinned = HOME_PIN_ORDER.map((slug) => activeModels.find((m) => m.slug === slug)).filter(
    (m): m is T => Boolean(m)
  );
  if (pinned.length === 0) return activeModels;
  const pinnedSlugs = new Set(pinned.map((m) => m.slug));
  const rest = activeModels.filter((m) => !pinnedSlugs.has(m.slug));
  return [...pinned, ...rest];
}

function withCoverOverride<T extends CatalogLike>(model: T, coverImagePath: string): T {
  const next: T = { ...model, coverImageUrl: coverImagePath };
  if ('image' in model || model.image !== undefined) {
    (next as CatalogLike).image = coverImagePath;
  }
  return next;
}

/** Paths allowed for this ficha in the deployed catalog (models.json). */
const CLOUD_GALLERY_PATH = /^\/chicas\/panel\/panel-gallery-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/1\.jpg$/;
function staticAllowedPaths(model: CatalogLike): Set<string> {
  const paths = [model.coverImageUrl, model.profileImageUrl, model.image, ...(model.images || []), ...(model.gallery || [])].filter(
    (p): p is string => typeof p === 'string' && p.length > 0
  );
  return new Set(paths);
}

/**
 * Validate the chosen cover independently of the rest of the gallery.
 * An obsolete gallery image must never silently cancel a newer, valid
 * portada selected and successfully saved in the private panel.
 */
function overrideCoverAllowed(model: CatalogLike, coverImagePath: string): boolean {
  const allowed = staticAllowedPaths(model);
  return allowed.size === 0 || allowed.has(coverImagePath);
}

/** Discard stale gallery paths while preserving the user's valid drag order.
 * Append any newly added catalogue images rather than losing them.
 */
function sanitizeGalleryPaths(
  model: CatalogLike,
  coverImagePath: string,
  paths: string[] | null | undefined
): string[] | null {
  if (!paths?.length) return null;
  const allowed = staticAllowedPaths(model);
  const hidden = new Set(paths.filter((p) => p.startsWith('!hidden:')).map((p) => p.slice('!hidden:'.length)));
  const seen = new Set<string>([coverImagePath, ...hidden]);
  const result: string[] = [];
  const add = (path: string | undefined) => {
    if (!path || seen.has(path) || !/^\/(?:chicas|chicas-optimized)\/[^?#]+$/i.test(path)) return;
    if (allowed.size > 0 && !allowed.has(path)) return;
    seen.add(path);
    result.push(path);
  };
  paths.forEach(add);
  // Preserve all images of the currently deployed ficha after an old photo was deleted.
  if (allowed.size > 0) {
    [...(model.images || []), ...(model.gallery || []), model.coverImageUrl, model.profileImageUrl].forEach(add);
  }
  return result;
}

function withGalleryOverride<T extends CatalogLike>(
  model: T,
  coverImagePath: string,
  galleryImagePaths: string[] | null | undefined
): T {
  let next = withCoverOverride(model, coverImagePath);
  if (galleryImagePaths == null) return next;

  const gallery = galleryImagePaths.filter((p) => p && p !== coverImagePath);
  next = { ...next, gallery };
  // Inicio consume model.images y la ficha individual consume model.gallery.
  // Mantener ambos sincronizados con el orden seleccionado en el panel.
  if ('images' in model) {
    (next as CatalogLike).images = gallery;
  }
  if ('hoverImage' in next || model.hoverImage !== undefined) {
    (next as CatalogLike).hoverImage = gallery[0] || coverImagePath;
  }
  return next;
}

/**
 * Apply display_order + cover_image_path to active catalog models.
 * Models missing from overrides go at the end (same as panel catalog:sync).
 * Do not prepend HOME_PIN misses — that desynced the public grid from the panel
 * (e.g. a reactivated ficha briefly appeared first on the web).
 */
const OVERRIDE_SLUG_ALIASES: Record<string, string> = {
  // Renamed to bust immutable CDN cache on /chicas/sofia-… paths.
  sofia: 'sofia1',
};

export function applyCatalogOverrides<T extends CatalogLike>(
  models: T[],
  overrides: PublicOverrideRow[] | null | undefined,
  hiddenSlugs?: string[] | null
): T[] {
  if (!overrides?.length) return models;

  const hidden = new Set(hiddenSlugs ?? []);
  const visibleModels = hidden.size
    ? models.filter((m) => !hidden.has(m.slug))
    : models;

  const bySlug = new Map(visibleModels.map((m) => [m.slug, m]));
  const ordered: T[] = [];
  const seen = new Set<string>();

  const sorted = [...overrides].sort((a, b) => a.displayOrder - b.displayOrder);
  for (const row of sorted) {
    const resolvedSlug = OVERRIDE_SLUG_ALIASES[row.slug] ?? row.slug;
    if (hidden.has(resolvedSlug)) continue;
    const baseModel = bySlug.get(resolvedSlug);
    if (!baseModel) continue;
    const uploaded = (row.uploadedImagePaths ?? []).filter(p => CLOUD_GALLERY_PATH.test(p));
    const model: T = uploaded.length ? {
      ...baseModel,
      images: [...new Set([...(baseModel.images || []), ...uploaded])],
      gallery: [...new Set([...(baseModel.gallery || []), ...uploaded])],
    } : baseModel;
    seen.add(resolvedSlug);
    const cover = row.coverImagePath?.trim();
    // Reject non-local / legacy Sofia paths, and Neon rows still pointing at
    // photo paths removed from models.json (e.g. Alana JPG → webp replace).
    const coverIsStale =
      !!cover &&
      (cover.includes('/sofia-valeria-ferrer-model-agency-valencia/') ||
        (resolvedSlug === 'sofia1' && row.slug === 'sofia') ||
        !/^\/(?:chicas|chicas-optimized)\/[^?#]+$/i.test(cover) ||
        cover.includes('..') ||
        !overrideCoverAllowed(model, cover));
    // El panel decide la foto principal, pero el cuño visual solo se representa
    // en galería: nunca se debe grabar en una nueva portada.
    const hiddenPhotos = new Set((row.galleryImagePaths || []).filter((p) => p.startsWith('!hidden:')).map((p) => p.slice('!hidden:'.length)));
    const effectiveCover = hiddenPhotos.size && (!cover || coverIsStale || hiddenPhotos.has(cover))
      ? [...staticAllowedPaths(model)].find((p) => !hiddenPhotos.has(p) && /^\/(?:chicas|chicas-optimized)\/[^?#]+$/i.test(p) && !p.includes('..')) || ''
      : cover;
    if (hiddenPhotos.size && !effectiveCover) continue;
    // Alana's September JPG gallery paths in the panel are stale/404.
    // Her newly uploaded WebP set in models.json is the canonical gallery.
    // Keep the panel's ordering and cover, but never replace her current
    // seven WebP photos with the obsolete JPG links.
    const galleryPaths =
      !uploaded.length && !hiddenPhotos.size && resolvedSlug === 'alana' && model.gallery?.some((path) => path.includes('alana-escorts-valencia-'))
        ? model.gallery.filter((path) => path !== effectiveCover)
        : sanitizeGalleryPaths(model, effectiveCover, row.galleryImagePaths);
    const next = effectiveCover && (!coverIsStale || hiddenPhotos.size)
      ? withGalleryOverride(model, effectiveCover, galleryPaths)
      : model;
    if (next !== model && next.profileImageUrl && hiddenPhotos.has(next.profileImageUrl)) {
      next.profileImageUrl = effectiveCover;
    }
    ordered.push(next);
  }

  const trailing = visibleModels.filter((m) => !seen.has(m.slug));
  return [...ordered, ...trailing];
}

export const PRODUCTION_OVERRIDES_URL =
  'https://valeria-ferrer-panel.vercel.app/api/public/overrides';

/**
 * Resolve overrides endpoint.
 * - Production builds: absolute panel URL (static site has no /api/public).
 * - Dev: same-origin `/api/public/overrides` (Vite proxy → panel; set
 *   VITE_OVERRIDES_PROXY_TARGET to Production to consume live Neon data).
 * - Override anytime with VITE_PUBLIC_OVERRIDES_URL.
 */
export function resolvePublicOverridesUrl(): string {
  const fromEnv =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_PUBLIC_OVERRIDES_URL
      ? String(import.meta.env.VITE_PUBLIC_OVERRIDES_URL).trim()
      : '';
  if (fromEnv) return fromEnv;
  if (typeof import.meta !== 'undefined' && import.meta.env?.PROD) {
    return PRODUCTION_OVERRIDES_URL;
  }
  if (typeof window !== 'undefined') return '/api/public/overrides';
  return PRODUCTION_OVERRIDES_URL;
}

let overridesPromise: Promise<PublicOverridesPayload | null> | null = null;
let overridesFetchedAt = 0;
const OVERRIDE_REFRESH_MIN_INTERVAL_MS = 25_000;

function isValidOverridesPayload(data: unknown): data is PublicOverridesPayload {
  if (!data || typeof data !== 'object') return false;
  const payload = data as PublicOverridesPayload;
  const models = payload.models;
  if (!Array.isArray(models) || models.length === 0) return false;
  const modelsOk = models.every(
    (m) =>
      m &&
      typeof m.slug === 'string' &&
      m.slug.length > 0 &&
      typeof m.displayOrder === 'number' &&
      Number.isFinite(m.displayOrder) &&
      typeof m.coverImagePath === 'string' &&
      m.coverImagePath.length > 0 &&
      (m.uploadedImagePaths == null || (Array.isArray(m.uploadedImagePaths) && m.uploadedImagePaths.every(p => typeof p === 'string' && CLOUD_GALLERY_PATH.test(p)))) &&
      (m.galleryImagePaths == null ||
        (Array.isArray(m.galleryImagePaths) &&
          m.galleryImagePaths.every((p) => typeof p === 'string' && p.length > 0)))
  );
  if (!modelsOk) return false;
  if (payload.hiddenSlugs != null) {
    if (!Array.isArray(payload.hiddenSlugs)) return false;
    if (!payload.hiddenSlugs.every((s) => typeof s === 'string' && s.length > 0)) return false;
  }
  if (payload.profiles != null) {
    if (!Array.isArray(payload.profiles)) return false;
    for (const p of payload.profiles) {
      if (!p || !/^panel-[a-z0-9-]+$/.test(p.slug) || p.id !== p.slug || typeof p.name !== 'string' || typeof p.nationality !== 'string' || typeof p.age !== 'number' || p.age < 18 || typeof p.description !== 'string' || typeof p.height !== 'string' || typeof p.city !== 'string' || !Array.isArray(p.images) || !p.images.length || p.coverImageUrl !== p.images[0] || !p.images.every((image) => typeof image === 'string' && image.startsWith(`/chicas/panel/${p.slug}/`) && /^\d+\.jpg$/.test(image.split('/').pop() || ''))) return false;
    }
  }
  return true;
}

async function fetchPublicOverridesOnce(refresh = false): Promise<PublicOverridesPayload | null> {
  const url = resolvePublicOverridesUrl();
  // La web debe ver cambios de portada incluso sin recargar toda la página.
  // Una URL distinta impide reutilizar en el navegador el JSON anterior.
  const requestUrl = refresh
    ? `${url}${url.includes('?') ? '&' : '?'}_refresh=${Date.now()}`
    : url;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    // Do not set cache:'no-store' — browsers add Cache-Control and the panel
    // CORS Allow-Headers only lists Content-Type, so the preflight fails and
    // the public site falls back to models.json / home pins forever.
    const res = await fetch(requestUrl, {
      method: 'GET',
      signal: controller.signal,
      credentials: 'omit',
    });
    if (!res.ok) return null;
    const data: unknown = await res.json();
    if (!isValidOverridesPayload(data)) return null;
    return data;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Single shared fetch for the SPA session; failures resolve to null (static fallback). */
export function loadPublicOverrides(refresh = false): Promise<PublicOverridesPayload | null> {
  if (
    !overridesPromise ||
    (refresh && Date.now() - overridesFetchedAt >= OVERRIDE_REFRESH_MIN_INTERVAL_MS)
  ) {
    overridesFetchedAt = Date.now();
    overridesPromise = fetchPublicOverridesOnce(refresh);
  }
  return overridesPromise;
}

/** Test helper — do not use in production UI. */
export function resetPublicOverridesCacheForTests(): void {
  overridesPromise = null;
  overridesFetchedAt = 0;
}
