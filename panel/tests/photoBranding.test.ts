import { describe, expect, it } from 'vitest';
import { canUsePhotoAsCover, isPhotoKnownStamped, shouldPreviewGalleryWatermark } from '../web/src/lib/photoBranding';

import { publicThumbUrl, publicAssetUrl, fallbackPhotoSrc } from '../web/src/lib/assets';

import stampedInventory from '../../data/firma-skip-stamped.json';

// Use actual inventory entries instead of hard-coding photos that may have
// since been replaced with clean originals. Replacements must not break
// deployment of the private management panel.
const [cataleyaStamped, belenStamped] = stampedInventory.skipFirmaUrls.filter(
  (path: string) => path.startsWith('/chicas/')
);
const cataleyaCleanCover = '/chicas/test-fixture/clean-cover.jpg';

// Este test usa el inventario actual de fotos con cuño ya incrustado.
describe('cuño visual solo en galería y portada limpia', () => {
  it('detecta imágenes antiguas ya estampadas sin añadir un segundo cuño', () => {
    expect(cataleyaStamped).toBeTruthy();
    expect(belenStamped).toBeTruthy();
    expect(isPhotoKnownStamped(cataleyaStamped)).toBe(true);
    expect(isPhotoKnownStamped(belenStamped)).toBe(true);
    expect(shouldPreviewGalleryWatermark(cataleyaStamped, 1)).toBe(false);
  });

  it('no añade un cuño digital en posición de portada', () => {
    expect(shouldPreviewGalleryWatermark(cataleyaCleanCover, 0)).toBe(false);
    expect(shouldPreviewGalleryWatermark(cataleyaCleanCover, 2)).toBe(true);
  });

  it('impide que una galería ya marcada se convierta en portada por accidente', () => {
    expect(canUsePhotoAsCover(cataleyaStamped, cataleyaCleanCover)).toBe(false);
    expect(canUsePhotoAsCover(cataleyaCleanCover, cataleyaStamped)).toBe(true);
    expect(canUsePhotoAsCover(cataleyaStamped, cataleyaStamped)).toBe(true);
    expect(canUsePhotoAsCover('', cataleyaCleanCover)).toBe(false);
  });
});

describe('rutas de miniaturas del panel', () => {
  it('conserva las rutas dinámicas de perfiles y fotos añadidas', () => {
    for (const path of ['/chicas/panel/panel-example/1.jpg', '/chicas/panel/panel-gallery-123/1.jpg']) {
      expect(publicThumbUrl(path)).toBe(publicAssetUrl(path));
      expect(publicThumbUrl(path.slice(1))).toBe(publicAssetUrl(path));
    }
  });
  it('conserva enlaces absolutos y miniaturas históricas', () => {
    expect(publicThumbUrl('https://example.com/photo.jpg')).toBe('https://example.com/photo.jpg');
    expect(publicThumbUrl('/chicas/example/portada.jpg')).toBe(publicAssetUrl('/chicas-thumbnails/example/cover-thumbnail.jpg'));
    expect(publicThumbUrl('/chicas/example/photo.jpg')).toBe(publicAssetUrl('/chicas-thumbnails/example/photo.jpg'));
  });
});

describe('recuperación de miniaturas ausentes', () => {
  it('recupera una portada elegida del directorio gallery sin miniatura', () => {
    const original = '/chicas/example-model/gallery/05.jpg';
    expect(fallbackPhotoSrc(original, publicThumbUrl(original))).toBe(publicAssetUrl(original));
    expect(fallbackPhotoSrc(original, publicAssetUrl(original))).toBeNull();
  });
  it('no reintenta un original dinámico o una URL absoluta que ya falló', () => {
    for (const original of ['/chicas/panel/panel-example/1.jpg', 'https://example.com/photo.jpg', '']) {
      expect(fallbackPhotoSrc(original, publicThumbUrl(original))).toBeNull();
    }
  });
});
