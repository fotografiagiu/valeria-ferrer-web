import { useState, type FormEvent, type ChangeEvent } from 'react';
import { createCatalogProfile, uploadCatalogPhoto, ApiError } from '../lib/api';

const MAX_PHOTOS = 20;
const MAX_PHOTO_BYTES = 2_000_000;
const MAX_PHOTO_BASE64 = 2_666_668;
type Photo = { data: string; mime: string };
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
async function preparePhoto(file: File): Promise<Photo> {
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

export function CreateProfile({ onCreated, onToast, disabled }: { onCreated: () => Promise<void>; onToast: (message: string, tone?: 'success' | 'error') => void; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(''); const [nationality, setNationality] = useState(''); const [age, setAge] = useState('');
  const [height, setHeight] = useState(''); const [weight, setWeight] = useState(''); const [description, setDescription] = useState<string | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]); const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false); const [processing, setProcessing] = useState(false); const [error, setError] = useState(''); const [uploaded, setUploaded] = useState(0);
  const valid = name.trim().length >= 2 && nationality.trim().length >= 2 && Number(age) >= 18 && Number(age) <= 100;
  function generate() {
    const facts = [`${name.trim()} tiene ${age} años.`, `Nacionalidad: ${nationality.trim()}.`, ...(height.trim() ? [`Estatura: ${height.trim()}.`] : []), ...(weight.trim() ? [`Peso: ${weight.trim()}.`] : [])];
    return `${facts.join(' ')} Consulta su ficha y su galería fotográfica para conocer su perfil.`;
  }
  const actualDescription = description ?? (valid ? generate() : '');
  async function selectPhotos(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files || []); event.target.value = '';
    if (files.length + photos.length > MAX_PHOTOS) { setError(`Puedes añadir hasta ${MAX_PHOTOS} fotos.`); return; }
    setProcessing(true); setError('');
    try { const next: Photo[] = []; for (const file of files) next.push(await preparePhoto(file)); setPhotos((previous) => [...previous, ...next]); }
    catch (err) { setError(err instanceof Error ? err.message : 'No se pudieron preparar las fotos.'); }
    finally { setProcessing(false); }
  }
  async function submit(event: FormEvent) {
    event.preventDefault(); if (!valid || !confirmed || !photos.length || !actualDescription.trim() || busy || processing) return;
    setBusy(true); setError('');
    try {
      setUploaded(0);
      const photoIds: string[] = [];
      for (const photo of photos) {
        const result = await uploadCatalogPhoto(photo.data);
        photoIds.push(result.id);
        setUploaded(photoIds.length);
      }
      await createCatalogProfile({ name, nationality, age: Number(age), height, weight, description: actualDescription, photoIds, confirmed: true });
      setName(''); setNationality(''); setAge(''); setHeight(''); setWeight(''); setDescription(null); setPhotos([]); setConfirmed(false); setOpen(false);
      onToast('Ficha creada. Se está actualizando el catálogo.'); await onCreated();
    } catch (err) { setError(err instanceof ApiError ? err.message : 'No se pudo confirmar el alta. Recarga el catálogo antes de reintentar.'); }
    finally { setBusy(false); setUploaded(0); }
  }
  return <div className="create-profile">
    <button type="button" className="ghost-btn" disabled={disabled || busy} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Cerrar alta' : '+ Añadir perfil'}</button>
    {open ? <form onSubmit={submit} className="create-profile__form">
      <h3>Nueva ficha</h3><p>Completa los datos verificados, prepara la descripción y selecciona las fotos. La primera será la portada.</p>
      <fieldset disabled={busy || processing}>
        <div className="create-profile__fields">
          <label>Nombre de perfil<input required maxLength={60} value={name} onChange={e => setName(e.target.value)} /></label>
          <label>Nacionalidad<input required maxLength={80} value={nationality} onChange={e => setNationality(e.target.value)} /></label>
          <label>Edad<input required type="number" min={18} max={100} step={1} value={age} onChange={e => setAge(e.target.value)} /></label>
          <label>Estatura (opcional)<input maxLength={30} placeholder="1,65 m" value={height} onChange={e => setHeight(e.target.value)} /></label>
          <label>Peso (opcional)<input maxLength={30} placeholder="55 kg" value={weight} onChange={e => setWeight(e.target.value)} /></label>
        </div>
        <button type="button" className="ghost-btn" disabled={!valid} onClick={() => setDescription(null)}>Generar descripción</button>
        <label>Descripción (revísala antes de publicar)<textarea required minLength={15} maxLength={1600} rows={5} value={actualDescription} onChange={e => setDescription(e.target.value)} /></label>
        <label>Fotos ({photos.length}/{MAX_PHOTOS})<input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" multiple onChange={selectPhotos} disabled={photos.length >= MAX_PHOTOS} /></label>
        <p>Hasta 2 MB: imagen original. Solo se comprimen las fotos que superen ese tamaño.</p>
        <div className="create-profile__photos">{photos.map((photo, i) => <div key={`${i}-${photo.data.slice(-24)}`}><img src={`data:${photo.mime};base64,${photo.data}`} alt={i === 0 ? 'Portada' : `Foto ${i + 1}`} /><span>{i === 0 ? 'Portada' : `Foto ${i + 1}`}</span><button type="button" className="ghost-btn" onClick={() => setPhotos(p => p.filter((_, n) => n !== i))}>Quitar</button></div>)}</div>
        <label className="create-profile__confirm"><input type="checkbox" required checked={confirmed} onChange={e => setConfirmed(e.target.checked)} /> Confirmo que es mayor de edad, que los datos son correctos y que tenemos su autorización para publicar las fotos y el perfil.</label>
      </fieldset>
      {error ? <p role="alert" className="conflict-banner">{error}</p> : null}
      <button className="ghost-btn" type="submit" disabled={!valid || !confirmed || !photos.length || actualDescription.trim().length < 15 || busy || processing}>{busy ? `Publicando… ${uploaded}/${photos.length} fotos` : processing ? 'Preparando fotos…' : 'Publicar nueva ficha'}</button>
    </form> : null}
  </div>;
}
