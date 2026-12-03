import { and, eq, inArray, isNull, lt, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { AppDb } from '../db/client.js';
import { auditLog, catalogMeta, modelOverrides, staffCatalogProfiles, staffCatalogPhotoUploads } from '../db/schema.js';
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
const profileFields = z.object({
  name: z.string().trim().min(2).max(60).regex(/^[\p{L}\p{M} .'-]+$/u),
  nationality: z.string().trim().min(2).max(80),
  age: z.number().int().min(18).max(100),
  height: z.string().trim().max(30),
  weight: z.string().trim().max(30),
  description: z.string().trim().min(15).max(1600),
  confirmed: z.literal(true),
});
export const createProfileSchema = z.union([
  profileFields.extend({ photoIds: z.array(z.string().uuid()).min(1).max(20).refine(ids => new Set(ids).size === ids.length) }).strict(),
  profileFields.extend({ photos: z.array(photoSchema).min(1).max(20) }).strict().refine((data) => data.photos.reduce((sum, p) => sum + p.length, 0) <= 3_400_000, 'Las fotos superan el límite de subida.'),
]);

export const uploadPhotoSchema = z.object({ data: z.string().max(2_666_668).regex(/^[A-Za-z0-9+/]+={0,2}$/) }).strict();
export function photoContentType(data: string): string | null {
  const b = Buffer.from(data, 'base64');
  if (b.length > 2_000_000 || b.length < 4 || b.toString('base64') !== data) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[b.length - 2] === 0xff && b[b.length - 1] === 0xd9) return 'image/jpeg';
  if (b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return 'image/png';
  if (b.toString('ascii',0,4) === 'RIFF' && b.toString('ascii',8,12) === 'WEBP') return 'image/webp';
  if (['GIF87a','GIF89a'].includes(b.toString('ascii',0,6))) return 'image/gif';
  if (b.toString('ascii',4,8) === 'ftyp' && ['avif','avis'].includes(b.toString('ascii',8,12))) return 'image/avif';
  return null;
}
export async function stageProfilePhoto(db: AppDb, staffId: string, data: string, contentType: string): Promise<string> {
  return db.transaction(async tx => {
    // A lock per staff member prevents racing the pending-upload quota.
    await tx.execute(sql`select id from staff_users where id = ${staffId} for update`);
    await tx.delete(staffCatalogPhotoUploads).where(and(isNull(staffCatalogPhotoUploads.profileSlug), isNull(staffCatalogPhotoUploads.gallerySlug), lt(staffCatalogPhotoUploads.createdAt, new Date(Date.now() - 24 * 60 * 60 * 1000))));
    const pending = await tx.select({ count: sql<number>`count(*)` }).from(staffCatalogPhotoUploads).where(and(eq(staffCatalogPhotoUploads.staffUserId, staffId), isNull(staffCatalogPhotoUploads.profileSlug), isNull(staffCatalogPhotoUploads.gallerySlug)));
    if (Number(pending[0]?.count ?? 0) >= 100) throw new ConflictError('Hay demasiadas fotos pendientes. Inténtalo más tarde.');
    const rows = await tx.insert(staffCatalogPhotoUploads).values({ staffUserId: staffId, dataBase64: data, contentType }).returning({ id: staffCatalogPhotoUploads.id });
    return rows[0].id;
  });
}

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
  const baseSlug = createProfileSlug(input.name);
  return db.transaction(async (tx) => {
    // Serialize identifier allocation with concurrent catalog insertions.
    await tx.update(catalogMeta).set({ orderVersion: sql`${catalogMeta.orderVersion} + 1`, updatedAt: new Date() }).where(eq(catalogMeta.id, 1));
    const existingProfiles = await tx.select({ slug: staffCatalogProfiles.slug }).from(staffCatalogProfiles);
    const existingOverrides = await tx.select({ slug: modelOverrides.slug }).from(modelOverrides);
    const used = new Set([...catalog, ...existingProfiles, ...existingOverrides].map(m => m.slug));
    const base = baseSlug === 'panel-' ? 'panel-profile' : baseSlug;
    let slug = base;
    for (let suffix = 2; used.has(slug); suffix++) slug = `${base}-${suffix}`;
    const source = 'photoIds' in input ? input.photoIds : input.photos;
    const images = source.map((_, i) => `/chicas/panel/${slug}/${i + 1}.jpg`);
    const profile: StaffProfile = {
      id: slug, slug, name: input.name, nationality: input.nationality, age: input.age,
      height: input.height || 'Consultar', ...(input.weight ? { weight: input.weight } : {}),
      description: input.description, shortDescription: input.description.slice(0, 300),
      city: 'Valencia', active: true, isNew: true, coverImageUrl: images[0], images,
    };
    // Legacy clients lack staged photo IDs. Reject only an identical visible
    // submission, not a different person with the same display name.
    if ('photos' in input) {
      const identical = await tx.select({ slug: staffCatalogProfiles.slug }).from(staffCatalogProfiles)
        .innerJoin(modelOverrides, eq(staffCatalogProfiles.slug, modelOverrides.slug))
        .where(and(
          eq(modelOverrides.staffHidden, false),
          eq(staffCatalogProfiles.photos, input.photos),
          sql`${staffCatalogProfiles.profile} ->> 'name' = ${profile.name}`,
          sql`${staffCatalogProfiles.profile} ->> 'nationality' = ${profile.nationality}`,
          sql`${staffCatalogProfiles.profile} ->> 'age' = ${String(profile.age)}`,
          sql`${staffCatalogProfiles.profile} ->> 'height' = ${profile.height}`,
          sql`coalesce(${staffCatalogProfiles.profile} ->> 'weight', '') = ${profile.weight || ''}`,
          sql`${staffCatalogProfiles.profile} ->> 'description' = ${profile.description}`,
        )).limit(1);
      if (identical.length) throw new ConflictError('Esta misma ficha ya se ha publicado.');
    }
    const orders = await tx.select({ max: sql<number>`coalesce(max(${modelOverrides.displayOrder}), 0)` }).from(modelOverrides);
    const order = Number(orders[0]?.max ?? 0) + 1;
    if ('photoIds' in input) {
      const pending = await tx.select({ id: staffCatalogPhotoUploads.id }).from(staffCatalogPhotoUploads).where(and(inArray(staffCatalogPhotoUploads.id, input.photoIds), eq(staffCatalogPhotoUploads.staffUserId, staffId), isNull(staffCatalogPhotoUploads.profileSlug), isNull(staffCatalogPhotoUploads.gallerySlug))).for('update');
      if (pending.length !== input.photoIds.length) throw new ConflictError('Alguna foto no está disponible. Vuelve a subirlas.');
    }
    await tx.insert(staffCatalogProfiles).values({ slug, profile, photos: 'photos' in input ? input.photos : [], createdBy: staffId });
    if ('photoIds' in input) {
      for (const [i, id] of input.photoIds.entries()) {
        await tx.update(staffCatalogPhotoUploads).set({ profileSlug: slug, position: i + 1 }).where(eq(staffCatalogPhotoUploads.id, id));
      }
    }
    await tx.insert(modelOverrides).values({ slug, displayOrder: order, coverImagePath: images[0], galleryImagePaths: images.slice(1), updatedBy: staffId });
    await tx.insert(auditLog).values({ action: 'catalog.create', staffUserId: staffId, modelSlug: slug, after: { name: input.name, slug } });
    return profile;
  });
}
