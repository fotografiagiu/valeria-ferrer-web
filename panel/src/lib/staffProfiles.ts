import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { AppDb } from '../db/client.js';
import { auditLog, catalogMeta, modelOverrides, staffCatalogProfiles } from '../db/schema.js';
import type { CatalogModelLite } from './effectiveOrder.js';
import { ConflictError } from './overridesService.js';

export type StaffProfile = {
  id: string; slug: string; name: string; nationality: string; age: number;
  height: string; weight?: string; description: string; shortDescription: string;
  city: string; active: true; isNew: true; coverImageUrl: string; images: string[];
};
const photoSchema = z.string().max(1_150_000).regex(/^[A-Za-z0-9+/]+={0,2}$/).refine((value) => {
  const bytes = Buffer.from(value, 'base64');
  return bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[bytes.length - 2] === 0xff && bytes[bytes.length - 1] === 0xd9;
});
export const createProfileSchema = z.object({
  name: z.string().trim().min(2).max(60).regex(/^[\p{L}\p{M} .'-]+$/u),
  nationality: z.string().trim().min(2).max(80),
  age: z.number().int().min(18).max(100),
  height: z.string().trim().max(30),
  weight: z.string().trim().max(30),
  description: z.string().trim().min(15).max(1600),
  photos: z.array(photoSchema).min(1).max(20),
  confirmed: z.literal(true),
}).strict().refine((data) => data.photos.reduce((sum, p) => sum + p.length, 0) <= 3_400_000, 'Las fotos superan el límite de subida.');

export function createProfileSlug(name: string): string {
  return 'panel-' + name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
export async function listStaffProfiles(db: AppDb): Promise<StaffProfile[]> {
  const rows = await db.select({ profile: staffCatalogProfiles.profile }).from(staffCatalogProfiles);
  return rows.map((r) => r.profile);
}
export async function createStaffProfile(params: {
  db: AppDb; input: z.infer<typeof createProfileSchema>; staffId: string; catalog: CatalogModelLite[];
}): Promise<StaffProfile> {
  const { db, input, staffId, catalog } = params;
  const slug = createProfileSlug(input.name);
  if (slug === 'panel-' || catalog.some((m) => m.slug === slug || m.name.trim().toLowerCase() === input.name.toLowerCase())) {
    throw new ConflictError('Ya existe una ficha con ese nombre.');
  }
  const images = input.photos.map((_, i) => `/chicas/panel/${slug}/${i + 1}.jpg`);
  const profile: StaffProfile = {
    id: slug, slug, name: input.name, nationality: input.nationality, age: input.age,
    height: input.height || 'Consultar', ...(input.weight ? { weight: input.weight } : {}),
    description: input.description, shortDescription: input.description.slice(0, 300),
    city: 'Valencia', active: true, isNew: true, coverImageUrl: images[0], images,
  };
  return db.transaction(async (tx) => {
    // Serialize catalog insertions and invalidate any stale order editor.
    await tx.update(catalogMeta).set({ orderVersion: sql`${catalogMeta.orderVersion} + 1`, updatedAt: new Date() }).where(eq(catalogMeta.id, 1));
    const existing = await tx.select({ slug: staffCatalogProfiles.slug }).from(staffCatalogProfiles).where(eq(staffCatalogProfiles.slug, slug));
    if (existing.length) throw new ConflictError('Ya existe una ficha con ese nombre.');
    const orders = await tx.select({ max: sql<number>`coalesce(max(${modelOverrides.displayOrder}), 0)` }).from(modelOverrides);
    const order = Number(orders[0]?.max ?? 0) + 1;
    await tx.insert(staffCatalogProfiles).values({ slug, profile, photos: input.photos, createdBy: staffId });
    await tx.insert(modelOverrides).values({ slug, displayOrder: order, coverImagePath: images[0], galleryImagePaths: images.slice(1), updatedBy: staffId });
    await tx.insert(auditLog).values({ action: 'catalog.create', staffUserId: staffId, modelSlug: slug, after: { name: input.name, slug } });
    return profile;
  });
}
