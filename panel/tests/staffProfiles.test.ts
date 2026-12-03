import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createTestDb } from '../src/db/client.js';
import { staffUsers } from '../src/db/schema.js';
import { loadEnv } from '../src/lib/env.js';
import { hashPassword } from '../src/lib/password.js';
import { seedOverridesFromEffectiveOrder } from '../src/lib/overridesService.js';

let close: () => Promise<void>;
let app: ReturnType<typeof createApp>;
let cookie: string;
const catalogModels = [{slug: 'existing', name: 'Existing', active: true, coverImageUrl: '/chicas/existing/cover.jpg', images: ['/chicas/existing/cover.jpg']}];
const input = {name:'Prueba', nationality:'Española', age:25, height:'', weight:'', description:'Ficha de prueba con datos confirmados.', photos:Array(20).fill('/9j/2Q=='), confirmed:true};
const headers = () => ({cookie, 'content-type':'application/json', origin:'http://localhost:8787'});
const create = (body: object, auth = true) => app.request('http://localhost/api/staff/catalog/create', {method:'POST', headers: auth ? headers() : {'content-type':'application/json'}, body:JSON.stringify(body)});
beforeAll(async () => {
  const fixture = await createTestDb(); close = fixture.close;
  await fixture.db.insert(staffUsers).values({username:'profile-test',displayName:'Profile test',passwordHash:await hashPassword('test-pass-word')});
  await seedOverridesFromEffectiveOrder({db:fixture.db,snapshotModels:catalogModels});
  app = createApp({db:fixture.db, catalogModels, env:loadEnv({NODE_ENV:'test',PANEL_ORIGIN:'http://localhost:8787'})});
  const login = await app.request('http://localhost/api/staff/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username:'profile-test',password:'test-pass-word'})});
  cookie = login.headers.get('set-cookie')!.split(';')[0];
});
afterAll(async () => close());
describe('staff profile creation', () => {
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
