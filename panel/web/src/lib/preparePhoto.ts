const MAX_PHOTO_BYTES = 2_000_000;
const MAX_PHOTO_BASE64 = 2_666_668;
export type Photo = { data: string; mime: string };
async function compressImage(url: string, limit = MAX_PHOTO_BASE64): Promise<string> {
  const image = new Image(); image.src = url; await image.decode();
  for (const maxDimension of [4096, 3000, 2400, 1800, 1400, 1000, 640]) {
    const ratio = Math.min(1, maxDimension / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(image.width * ratio)); canvas.height = Math.max(1, Math.round(image.height * ratio));
    const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('No se pudo preparar la foto.');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.92, 0.85, 0.75, 0.65, 0.50]) {
      const base64 = canvas.toDataURL('image/jpeg', quality).split(',')[1];
      if (base64 && base64.length <= limit && base64.length * 3 / 4 - (base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0) <= MAX_PHOTO_BYTES) return base64;
    }
  }
  throw new Error('La foto es demasiado grande; reduce su tamaño.');
}
export async function preparePhoto(file: File): Promise<Photo> {
  if (file.size > 25_000_000 || file.size === 0) throw new Error('Selecciona una imagen de hasta 25 MB.');
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'].includes(file.type)) throw new Error('Usa imágenes JPEG, PNG, WebP, GIF o AVIF.');
  if (file.size <= MAX_PHOTO_BYTES) {
    // Read the original bytes; no canvas, resizing, encoding or metadata edits.
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1]);
      reader.onerror = () => reject(new Error('No se pudo leer la foto.'));
      reader.readAsDataURL(file);
    });
    return { data, mime: file.type };
  }
  const url = URL.createObjectURL(file);
  try { return { data: await compressImage(url), mime: 'image/jpeg' }; }
  finally { URL.revokeObjectURL(url); }
}
