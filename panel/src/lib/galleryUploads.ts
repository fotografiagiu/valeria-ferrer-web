import { and, eq, inArray, isNotNull, isNull } from 'drizzle-orm';
import { z } from 'zod';
import type { AppDb } from '../db/client.js';
import { modelOverrides, staffCatalogPhotoUploads } from '../db/schema.js';
import { allowedCoverPaths, type CatalogModelLite } from './effectiveOrder.js';
import { BadRequestError, ConflictError } from './overridesService.js';
import { appendAudit } from './audit.js';

export function galleryUploadPath(id: string): string {
  return `/chicas/panel/panel-gallery-${id}/1.jpg`;
}

export async function listGalleryUploadPaths(db: AppDb): Promise<Map<string, string[]>> {
  const rows = await db.select({ slug: staffCatalogPhotoUploads.gallerySlug, id: staffCatalogPhotoUploads.id })
    .from(staffCatalogPhotoUploads).where(isNotNull(staffCatalogPhotoUploads.gallerySlug));
  const map = new Map<string, string[]>();
  for (const row of rows) {
    if (!row.slug) continue;
    const paths = map.get(row.slug) ?? [];
    paths.push(galleryUploadPath(row.id));
    map.set(row.slug, paths);
  }
  return map;
}

export function withGalleryUploads<T extends CatalogModelLite>(models: T[], uploaded: Map<string, string[]>): T[] {
  return models.map(m => {
    const paths = uploaded.get(m.slug);
    return paths?.length ? { ...m, images: [...new Set([...(m.images ?? []), ...paths])] } : m;
  });
}

export const appendGallerySchema = z.object({
  slug: z.string().min(1).max(160),
  version: z.number().int().positive(),
  photoIds: z.array(z.string().uuid()).min(1).max(20).refine(ids => new Set(ids).size === ids.length),
  confirmed: z.literal(true),
}).strict();

export async function appendGalleryPhotos(params: {
  db: AppDb; input: z.infer<typeof appendGallerySchema>; staffId: string; catalog: CatalogModelLite[];
}) {
  const { db, input, staffId, catalog } = params;
  const model = catalog.find(m => m.slug === input.slug && m.active !== false);
  if (!model) throw new BadRequestError('Ficha no disponible.');
  return db.transaction(async tx => {
    const [row] = await tx.select().from(modelOverrides).where(eq(modelOverrides.slug, input.slug)).for('update');
    if (!row || row.staffHidden || row.displayOrder == null) throw new BadRequestError('Ficha no disponible.');
    if (row.coverVersion !== input.version) throw new ConflictError('Los datos cambiaron. Recarga el catálogo.');
    const pending = await tx.select({ id: staffCatalogPhotoUploads.id }).from(staffCatalogPhotoUploads)
      .where(and(inArray(staffCatalogPhotoUploads.id, input.photoIds), eq(staffCatalogPhotoUploads.staffUserId, staffId), isNull(staffCatalogPhotoUploads.profileSlug), isNull(staffCatalogPhotoUploads.gallerySlug))).for('update');
    if (pending.length !== input.photoIds.length) throw new ConflictError('Alguna foto no está disponible. Vuelve a subirlas.');
    const previous = Array.isArray(row.galleryImagePaths) ? row.galleryImagePaths : [];
    const markers = previous.filter(p => p.startsWith('!hidden:'));
    const hidden = new Set(markers.map(p => p.slice('!hidden:'.length)));
    const allowed = new Set(allowedCoverPaths(model));
    if (!allowed.has(row.coverImagePath) || hidden.has(row.coverImagePath)) throw new ConflictError('La portada cambió. Recarga la ficha.');
    // Keep the existing saved order and append any catalogue defaults not yet present.
    const oldGallery = [...new Set([...previous, ...allowed])].filter(p => allowed.has(p) && !hidden.has(p) && p !== row.coverImagePath);
    const added = input.photoIds.map(galleryUploadPath);
    const galleryImagePaths = [...oldGallery, ...added, ...markers];
    const coverVersion = row.coverVersion + 1;
    await tx.update(staffCatalogPhotoUploads).set({gallerySlug: input.slug}).where(inArray(staffCatalogPhotoUploads.id, input.photoIds));
    const updated = await tx.update(modelOverrides).set({galleryImagePaths, coverVersion, updatedAt: new Date(), updatedBy: staffId})
      .where(and(eq(modelOverrides.slug, input.slug), eq(modelOverrides.coverVersion, input.version))).returning({slug: modelOverrides.slug});
    if (!updated.length) throw new ConflictError('Los datos cambiaron. Recarga el catálogo.');
    await appendAudit(tx as unknown as AppDb, { staffUserId: staffId, action:'gallery.append', modelSlug: input.slug,
      before: {coverVersion: row.coverVersion}, after: {coverVersion, addedCount: added.length} });
    return {coverVersion, coverImagePath: row.coverImagePath, galleryImagePaths, allowedCoverPaths: [...allowed, ...added]};
  });
}
