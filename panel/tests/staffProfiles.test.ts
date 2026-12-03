import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createTestDb, type AppDb } from '../src/db/client.js';
import { staffUsers, staffCatalogPhotoUploads } from '../src/db/schema.js';
import { loadEnv } from '../src/lib/env.js';
import { hashPassword } from '../src/lib/password.js';
import { seedOverridesFromEffectiveOrder } from '../src/lib/overridesService.js';

let db: AppDb;
let close: () => Promise<void>;
let app: ReturnType<typeof createApp>;
let cookie: string;
const catalogModels = [{slug: 'existing', name: 'Existing', active: true, coverImageUrl: '/chicas/existing/cover.jpg', images: ['/chicas/existing/cover.jpg']}, {slug: 'carol', name: 'Carol', active: false, coverImageUrl: '/chicas/carol/cover.jpg', images: ['/chicas/carol/cover.jpg']}];
const input = {name:'Prueba', nationality:'Española', age:25, height:'', weight:'', description:'Ficha de prueba con datos confirmados.', photos:Array(20).fill('/9j/2Q=='), confirmed:true};
const headers = () => ({cookie, 'content-type':'application/json', origin:'http://localhost:8787'});
const create = (body: object, auth = true) => app.request('http://localhost/api/staff/catalog/create', {method:'POST', headers: auth ? headers() : {'content-type':'application/json'}, body:JSON.stringify(body)});
beforeEach(async () => {
  const fixture = await createTestDb(); close = fixture.close; db = fixture.db;
  await fixture.db.insert(staffUsers).values({username:'profile-test',displayName:'Profile test',passwordHash:await hashPassword('test-pass-word')});
  await seedOverridesFromEffectiveOrder({db:fixture.db,snapshotModels:catalogModels});
  app = createApp({db:fixture.db, catalogModels, env:loadEnv({NODE_ENV:'test',PANEL_ORIGIN:'http://localhost:8787'})});
  const login = await app.request('http://localhost/api/staff/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username:'profile-test',password:'test-pass-word'})});
  cookie = login.headers.get('set-cookie')!.split(';')[0];
});
afterEach(async () => close());
describe('staff profile creation', () => {
  it('allows the same visible name as an inactive catalog profile and allocates unique internal slugs', async () => {
    const {photos: _legacy, ...fields} = input;
    const stage = async () => {
      const res = await app.request('http://localhost/api/staff/catalog/photo-upload', {method:'POST', headers:headers(), body:JSON.stringify({data:'/9j/2Q=='})});
      expect(res.status).toBe(201);
      return (await res.json() as {id:string}).id;
    };
    const first = {...fields, name:'Carol', photoIds:[await stage()]};
    const created = await create(first);
    expect(created.status).toBe(201);
    expect(await created.json()).toMatchObject({slug:'panel-carol'});
    expect((await create(first)).status).toBe(409);
    const before: any = await (await app.request('http://localhost/api/staff/catalog',{headers:headers()})).json();
    expect((await app.request('http://localhost/api/staff/catalog/remove',{method:'POST',headers:headers(),body:JSON.stringify({slug:'panel-carol',version:before.orderVersion})})).status).toBe(200);
    const second = await create({...fields, name:'Carol', nationality:'Colombiana', photoIds:[await stage()]});
    expect(second.status).toBe(201);
    expect(await second.json()).toMatchObject({slug:'panel-carol-2'});
    const third = await create({...fields, name:'Carol', nationality:'Brasileña', photoIds:[await stage()]});
    expect(third.status).toBe(201);
    expect(await third.json()).toMatchObject({slug:'panel-carol-3'});
    const pub: any = await (await app.request('http://localhost/api/public/overrides')).json();
    expect(pub.profiles.map((p:any)=>[p.slug,p.name])).toEqual([['panel-carol-2','Carol'],['panel-carol-3','Carol']]);
    expect(pub.hiddenSlugs).toContain('panel-carol');
    expect(pub.profiles[0].images[0]).toBe('/chicas/panel/panel-carol-2/1.jpg');
  });

  it('appends photos to existing and new profiles without replacing the cover or previous images', async () => {
    const stage = async () => {
      const res = await app.request('http://localhost/api/staff/catalog/photo-upload', {method:'POST', headers:headers(), body:JSON.stringify({data:'/9j/2Q=='})});
      expect(res.status).toBe(201);
      return (await res.json() as {id:string}).id;
    };
    const append = (slug: string, version: number, photoIds: string[], confirmed = true) => app.request('http://localhost/api/staff/catalog/gallery-append', {method:'POST', headers:headers(), body:JSON.stringify({slug,version,photoIds,confirmed})});
    const staff = async () => (await (await app.request('http://localhost/api/staff/catalog',{headers:headers()})).json()) as any;
    const [a,b] = [await stage(),await stage()];
    const original = (await staff()).models.find((m:any)=>m.slug==='existing');
    expect((await append('existing',original.coverVersion,[a,b],false)).status).toBe(400);
    expect((await append('existing',original.coverVersion+9,[a,b])).status).toBe(409);
    const res = await append('existing',original.coverVersion,[a,b]);
    expect(res.status).toBe(200);
    const added: any = await res.json();
    expect(added.coverImagePath).toBe(original.coverImagePath);
    expect(added.allowedCoverPaths).toHaveLength(3);
    expect(added.galleryImagePaths).toEqual([a,b].map(id=>`/chicas/panel/panel-gallery-${id}/1.jpg`));
    expect((await append('existing',added.coverVersion,[a])).status).toBe(409);
    const [c,d] = [await stage(),await stage()];
    const more = await append('existing',added.coverVersion,[c,d]);
    expect(more.status).toBe(200);
    const next: any = await more.json();
    expect(next.allowedCoverPaths).toHaveLength(5);
    expect(next.galleryImagePaths.slice(0,2)).toEqual(added.galleryImagePaths);
    const pub: any = await (await app.request('http://localhost/api/public/overrides')).json();
    expect(pub.models.find((m:any)=>m.slug==='existing').uploadedImagePaths).toHaveLength(4);
    const reorder = await app.request('http://localhost/api/staff/gallery',{method:'PUT',headers:headers(),body:JSON.stringify({slug:'existing',version:next.coverVersion,orderedImagePaths:[next.galleryImagePaths[0],original.coverImagePath,...next.galleryImagePaths.slice(1)]})});
    expect(reorder.status).toBe(200);
    const ordered: any = await reorder.json();
    const remove = await app.request('http://localhost/api/staff/gallery',{method:'PUT',headers:headers(),body:JSON.stringify({slug:'existing',version:ordered.coverVersion,orderedImagePaths:[ordered.coverImagePath,...ordered.galleryImagePaths.filter((p:string)=>p!==next.galleryImagePaths[1])],removeImagePath:next.galleryImagePaths[1]})});
    expect(remove.status).toBe(200);
    const {photos: _legacy, ...fields} = input;
    const created = await create({...fields,name:'Nueva',photoIds:[await stage()]});
    expect(created.status).toBe(201);
    const dynamic = (await staff()).models.find((m:any)=>m.slug==='panel-nueva');
    const res2 = await append(dynamic.slug,dynamic.coverVersion,[await stage()]);
    expect(res2.status).toBe(200);
    expect((await res2.json() as any).allowedCoverPaths).toHaveLength(2);
  });

  it('preserves bytes and formats in individually uploaded photos, including near 2 MB', async () => {
    const jpeg = Buffer.alloc(2_000_000, 0x61);
    jpeg[0] = 0xff; jpeg[1] = 0xd8; jpeg[jpeg.length-2] = 0xff; jpeg[jpeg.length-1] = 0xd9;
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+KVlsAAAAASUVORK5CYII=';
    const upload = (data: string, auth = true) => app.request('http://localhost/api/staff/catalog/photo-upload', {method:'POST', headers: auth ? headers() : {'content-type':'application/json'}, body:JSON.stringify({data})});
    expect((await upload(png,false)).status).toBe(401);
    expect((await upload(Buffer.alloc(2_000_001).toString('base64'))).status).toBe(400);
    expect((await upload('YWJjZA==')).status).toBe(400);
    const originals = [jpeg.toString('base64'), png, ...Array(18).fill('/9j/2Q==')];
    const ids: string[] = [];
    for (const data of originals) {
      const res = await upload(data);
      expect(res.status).toBe(201);
      ids.push((await res.json() as {id:string}).id);
    }
    const {photos: _legacy, ...fields} = input;
    const draft = {...fields, name:'Originales', photoIds:ids};
    expect((await create({...draft,confirmed:false})).status).toBe(400);
    expect((await create({...draft,photoIds:[ids[0],ids[0]]})).status).toBe(400);
    expect((await create({...draft,photoIds:['00000000-0000-4000-8000-000000000000']})).status).toBe(409);
    expect((await create(draft)).status).toBe(201);
    const rows = await db.select().from(staffCatalogPhotoUploads);
    const visible = rows.filter(r=>r.profileSlug==='panel-originales').sort((a,b)=>a.position!-b.position!);
    expect(visible.map(r=>r.dataBase64)).toEqual(originals);
    expect(visible.slice(0,2).map(r=>r.contentType)).toEqual(['image/jpeg','image/png']);
    expect((await create({...draft,name:'No reutilizar'})).status).toBe(409);
    const staff: any = await (await app.request('http://localhost/api/staff/catalog',{headers:headers()})).json();
    expect(staff.models.find((m:any)=>m.slug==='panel-originales').allowedCoverPaths).toHaveLength(20);
    expect((await app.request('http://localhost/api/staff/catalog/remove',{method:'POST',headers:headers(),body:JSON.stringify({slug:'panel-originales',version:staff.orderVersion})})).status).toBe(200);
  });

  it('rejects unauthenticated, minor, missing consent and invalid image', async () => {
    expect((await create(input,false)).status).toBe(401);
    expect((await create({...input,age:17})).status).toBe(400);
    expect((await create({...input,confirmed:false})).status).toBe(400);
    expect((await create({...input,photos:['not-a-photo']})).status).toBe(400);
    expect((await create({...input,photos:Array(21).fill('/9j/2Q==')})).status).toBe(400);
  });
  it('creates one visible profile, maintains catalog order and blocks duplicate submission', async () => {
    expect((await create(input)).status).toBe(201);
    expect((await create(input)).status).toBe(409);
    const staff: any = await (await app.request('http://localhost/api/staff/catalog',{headers:headers()})).json();
    expect(staff.models.map((m:any)=>m.slug)).toEqual(['existing','panel-prueba']);
    expect(staff.models[1].allowedCoverPaths).toHaveLength(20);
    const pub: any = await (await app.request('http://localhost/api/public/overrides')).json();
    expect(pub.profiles[0]).toMatchObject({slug:'panel-prueba',age:25,nationality:'Española'});
    expect(pub.profiles[0]).not.toHaveProperty('photos');
    expect(pub.profiles[0].images).toHaveLength(20);
    const save = await app.request('http://localhost/api/staff/cover',{method:'PUT',headers:headers(),body:JSON.stringify({slug:'panel-prueba',coverImagePath:'/chicas/panel/panel-prueba/20.jpg',version:staff.models[1].coverVersion})});
    expect(save.status).toBe(200);
    const remove = await app.request('http://localhost/api/staff/catalog/remove',{method:'POST',headers:headers(),body:JSON.stringify({slug:'panel-prueba',version:staff.orderVersion})});
    expect(remove.status).toBe(200);
    const removed: any = await (await app.request('http://localhost/api/public/overrides')).json();
    expect(removed.profiles).toEqual([]);
    expect(removed.hiddenSlugs).toContain('panel-prueba');
  });
});
