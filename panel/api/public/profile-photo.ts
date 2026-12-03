import type { VercelRequest, VercelResponse } from '@vercel/node';
import { withPgClient } from '../../src/db/client-impl.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).end();
  const slug = String(req.query.slug || '');
  const index = Number(req.query.index);
  if (!/^panel-[a-z0-9-]+$/.test(slug) || !Number.isInteger(index) || index < 1 || index > 20) return res.status(404).end();
  try {
    const row = await withPgClient(async (client) => (await client.query<{ photo: string; content_type: string }>(
      `SELECT coalesce(u.data_base64, p.photos ->> ($2::integer - 1)) AS photo, coalesce(u.content_type, 'image/jpeg') AS content_type FROM staff_catalog_profiles p
       LEFT JOIN staff_catalog_photo_uploads u ON u.profile_slug = p.slug AND u.position = $2::integer
       JOIN model_overrides o ON p.slug = o.slug WHERE p.slug = $1 AND NOT o.staff_hidden AND o.display_order IS NOT NULL`, [slug, index]
    )).rows[0]);
    if (!row?.photo) return res.status(404).end();
    res.setHeader('Content-Type', row.content_type);
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(200).send(Buffer.from(row.photo, 'base64'));
  } catch (error) { console.error('profile photo unavailable', error); return res.status(503).end(); }
}
