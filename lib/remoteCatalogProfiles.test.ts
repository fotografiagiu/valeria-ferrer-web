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

test('public galleries append authorized uploaded photos to static and remote profiles', () => {
  const cloud = '/chicas/panel/panel-gallery-00000000-0000-4000-8000-000000000001/1.jpg';
  const old = '/chicas/existing/1.jpg', old2 = '/chicas/existing/2.jpg';
  const models = mergeRemoteProfiles([{slug:'existing',image:old,gallery:[old2]}], [profile]);
  const result = applyCatalogOverrides(models, [{slug:'existing',displayOrder:1,coverImagePath:old,galleryImagePaths:[old2,cloud],uploadedImagePaths:[cloud]}]);
  assert.deepEqual(result[0].gallery,[old2,cloud]);
  const reordered = applyCatalogOverrides(models, [{slug:'existing',displayOrder:1,coverImagePath:cloud,galleryImagePaths:[old,old2],uploadedImagePaths:[cloud]}]);
  assert.equal(reordered[0].image,cloud);
  const removed = applyCatalogOverrides(models, [{slug:'existing',displayOrder:1,coverImagePath:old,galleryImagePaths:[old2,'!hidden:'+cloud],uploadedImagePaths:[cloud]}]);
  assert.deepEqual(removed[0].gallery,[old2]);
  const dynamic = applyCatalogOverrides(models,[{slug:profile.slug,displayOrder:1,coverImagePath:profile.images[0],galleryImagePaths:[profile.images[1],cloud],uploadedImagePaths:[cloud]}]);
  assert.deepEqual(dynamic[0].gallery,[profile.images[1],cloud]);
});
