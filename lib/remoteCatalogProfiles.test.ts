import test from 'node:test';
import assert from 'node:assert/strict';
import { applyCatalogOverrides, mergeRemoteProfiles, type RemoteCatalogProfile } from './catalogOverrides.ts';

const profile: RemoteCatalogProfile = {id:'panel-demo',slug:'panel-demo',name:'Demo',nationality:'Española',age:25,height:'Consultar',description:'Datos confirmados.',shortDescription:'Datos confirmados.',city:'Valencia',active:true,isNew:true,coverImageUrl:'/chicas/panel/panel-demo/1.jpg',images:['/chicas/panel/panel-demo/1.jpg','/chicas/panel/panel-demo/2.jpg']};
test('added profiles support both public model shapes, cover changes and removal', () => {
  const models = mergeRemoteProfiles([{slug:'existing', image:'/chicas/existing/1.jpg',gallery:[]}], [profile]);
  assert.equal(models.length, 2);
  assert.equal(models[1].image, profile.coverImageUrl);
  assert.equal(mergeRemoteProfiles(models, [profile]).length, 2);
  const reordered = applyCatalogOverrides(models, [{slug:'panel-demo',displayOrder:1,coverImagePath:profile.images[1],galleryImagePaths:[profile.images[0]]}]);
  assert.equal(reordered[0].image, profile.images[1]);
  assert.deepEqual(reordered[0].gallery, [profile.images[0]]);
  assert.deepEqual(applyCatalogOverrides(models, [{slug:'existing',displayOrder:1,coverImagePath:models[0].image}], ['panel-demo']).map(m=>m.slug), ['existing']);
});
