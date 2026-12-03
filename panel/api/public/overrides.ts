import type { VercelRequest, VercelResponse } from '@vercel/node';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withPgClient } from '../../src/db/client-impl.js';

const CACHE_MS = 5_000;
let cached: { at: number; body: Record<string, unknown> } | null = null;

export const config = {
  maxDuration: 30,
  includeFiles: ['generated/**'],
};

const DEFAULT_WEB_CATALOG_URL = 'https://www.valeriaferrer.com/app-catalog.json';

function applyCors(req: VercelRequest, res: VercelResponse) {
  const origin = String(req.headers.origin || '');
  // This is a public, read-only catalog feed. Always allow the two
  // canonical website origins even if a panel environment variable is stale.
  const allowed = new Set([
    'https://www.valeriaferrer.com',
    'https://valeriaferrer.com',
    ...(process.env.PUBLIC_WEB_ORIGINS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  ]);
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Accept, Content-Type, Cache-Control');
  // Limit propagation delay after saving a cover from the staff panel.
  res.setHeader('Cache-Control', 'public, max-age=5, s-maxage=5');
  res.setHeader('Vary', 'Origin');
  if (origin && allowed.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  }
}

async function loadActiveSlugSet(): Promise<Set<string> | null> {
  const url = (process.env.WEB_CATALOG_URL || DEFAULT_WEB_CATALOG_URL).trim();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const response = await fetch(url, {
        method: 'GET',
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      if (response.ok) {
        const catalog = (await response.json()) as {
          models?: Array<{ slug?: string; active?: boolean }>;
        };
        if (Array.isArray(catalog.models) && catalog.models.length > 0) {
          return new Set(
            catalog.models
              .filter((m) => m?.slug && m.active !== false)
              .map((m) => String(m.slug))
          );
        }
      }
    } finally {
      clearTimeout(timer);
    }
  } catch {
    // fall through to snapshot
  }

  try {
    const here = dirname(fileURLToPath(import.meta.url));
    const snapPath = join(here, '../../generated/catalog-snapshot.json');
    const snap = JSON.parse(readFileSync(snapPath, 'utf8')) as {
      models: Array<{ slug: string; active?: boolean }>;
    };
    return new Set(snap.models.filter((m) => m.active !== false).map((m) => m.slug));
  } catch {
    return null;
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  applyCors(req, res);

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'method not allowed' });
    return;
  }

  if (!process.env.DATABASE_URL) {
    res.status(503).json({ error: 'DATABASE_URL missing' });
    return;
  }

  if (cached && Date.now() - cached.at < CACHE_MS) {
    res.status(200).json(cached.body);
    return;
  }

  try {
    const { meta, rows, hiddenRows, createdProfiles, uploadedPhotos } = await withPgClient(async (client) => {
      const meta = await client.query<{ order_version: number; updated_at: Date | string }>(
        `SELECT order_version, updated_at FROM catalog_meta WHERE id = 1 LIMIT 1`
      );
      const rows = await client.query<{
        slug: string;
        display_order: number;
        cover_image_path: string;
        gallery_image_paths: string[] | null;
      }>(
        `SELECT slug, display_order, cover_image_path, gallery_image_paths
         FROM model_overrides
         WHERE display_order IS NOT NULL
         ORDER BY display_order ASC`
      );
      const hiddenRows = await client.query<{ slug: string }>(
        `SELECT slug
         FROM model_overrides
         WHERE staff_hidden = true
         ORDER BY slug ASC`
      );
      const createdProfiles = await client.query<{ slug: string; profile: Record<string, unknown> }>(`SELECT slug, profile FROM staff_catalog_profiles`);
      const uploadedPhotos = await client.query<{ gallery_slug: string; id: string }>('SELECT gallery_slug, id FROM staff_catalog_photo_uploads WHERE gallery_slug IS NOT NULL');
      return { meta, rows, hiddenRows, createdProfiles, uploadedPhotos };
    });

    const active = await loadActiveSlugSet();
    for (const profile of createdProfiles.rows) active?.add(profile.slug);

    const uploaded = new Map<string, string[]>();
    for (const p of uploadedPhotos.rows) {
      const paths = uploaded.get(p.gallery_slug) ?? [];
      paths.push(`/chicas/panel/panel-gallery-${p.id}/1.jpg`);
      uploaded.set(p.gallery_slug, paths);
    }
    const models = rows.rows
      .filter((r) => (active ? active.has(r.slug) : true))
      .map((r) => {
        const gallery =
          Array.isArray(r.gallery_image_paths) && r.gallery_image_paths.length > 0
            ? r.gallery_image_paths.filter((p) => typeof p === 'string' && p.length > 0)
            : null;
        return {
          slug: r.slug,
          displayOrder: Number(r.display_order),
          coverImagePath: r.cover_image_path,
          ...(uploaded.get(r.slug)?.length ? {uploadedImagePaths: uploaded.get(r.slug)} : {}),
          ...(gallery?.length ? { galleryImagePaths: gallery } : {}),
        };
      });

    const hiddenSlugs = hiddenRows.rows
      .map((r) => r.slug)
      .filter((slug) => (active ? active.has(slug) : true));

    const m0 = meta.rows[0];
    const body = {
      orderVersion: Number(m0?.order_version ?? 0),
      updatedAt: m0?.updated_at ? new Date(m0.updated_at).toISOString() : new Date().toISOString(),
      models,
      hiddenSlugs,
      profiles: createdProfiles.rows.filter((p) => models.some((m) => m.slug === p.slug) && !hiddenSlugs.includes(p.slug)).map((p) => p.profile),
    };
    cached = { at: Date.now(), body };
    res.status(200).json(body);
  } catch (err) {
    console.error('public overrides failed', err);
    res.status(503).json({ error: 'overrides unavailable' });
  }
}
