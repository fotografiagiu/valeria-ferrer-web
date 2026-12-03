#!/usr/bin/env tsx
import { listStaffProfiles } from '../src/lib/staffProfiles.js';
import { listGalleryUploadPaths, withGalleryUploads } from '../src/lib/galleryUploads.js';
import { getDb } from '../src/db/client.js';
import { resolveCatalogModels } from '../src/lib/catalogSource.js';
import { writeSnapshot } from '../src/lib/catalogSnapshot.js';
import { ensureCatalogMembership } from '../src/lib/overridesService.js';

const dryRun = process.argv.includes('--dry-run');
const preferSnapshot = process.argv.includes('--snapshot');

// Keep snapshot fresh as durable fallback (not required for daily ops).
writeSnapshot();

const resolved = preferSnapshot
  ? await resolveCatalogModels({ skipLiveCatalog: true })
  : await resolveCatalogModels();

console.log(
  `Catalog source: ${resolved.source} (version ${resolved.catalogVersion?.slice(0, 12) ?? 'n/a'})`
);

const db = getDb();
const profiles = await listStaffProfiles(db);
const known = new Set(resolved.models.map(m => m.slug));
const models = withGalleryUploads([...resolved.models, ...profiles.filter(p => !known.has(p.slug))], await listGalleryUploadPaths(db));
const report = await ensureCatalogMembership({
  db,
  snapshotModels: models,
  dryRun,
});

console.log(JSON.stringify(report, null, 2));
if (dryRun) {
  console.log('(dry-run: no DB writes)');
} else if (!report.wrote) {
  console.log('(no drift — zero writes)');
}
