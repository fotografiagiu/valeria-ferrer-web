import { useState, type FormEvent, type ChangeEvent } from 'react';
import { createCatalogProfile, ApiError } from '../lib/api';

const MAX_PHOTOS = 20;
const MAX_TOTAL_BASE64 = 3_400_000;
const MAX_PHOTO_BASE64 = 1_100_000;
async function compressImage(url: string, limit = MAX_PHOTO_BASE64): Promise<string> {
  const image = new Image(); image.src = url; await image.decode();
  for (const maxDimension of [1400, 1200, 1000, 800, 640]) {
    const ratio = Math.min(1, maxDimension / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(image.width * ratio)); canvas.height = Math.max(1, Math.round(image.height * ratio));
    const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('No se pudo preparar la foto.');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.82, 0.70, 0.55, 0.40]) {
      const base64 = canvas.toDataURL('image/jpeg', quality).split(',')[1];
      if (base64 && base64.length <= limit) return base64;
    }
  }
  throw new Error('La foto es demasiado grande; reduce su tamaño.');
}
async function compress(file: File): Promise<string> {
  if (!file.type.startsWith('image/') || file.size > 25_000_000) throw new Error('Selecciona una imagen de hasta 25 MB.');
  const url = URL.createObjectURL(file);
  try { return await compressImage(url); }
  finally { URL.revokeObjectURL(url); }
}

export function CreateProfile({ onCreated, onToast, disabled }: { onCreated: () => Promise<void>; onToast: (message: string, tone?: 'success' | 'error') => void; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(''); const [nationality, setNationality] = useState(''); const [age, setAge] = useState('');
  const [height, setHeight] = useState(''); const [weight, setWeight] = useState(''); const [description, setDescription] = useState<string | null>(null);
  const [photos, setPhotos] = useState<string[]>([]); const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false); const [processing, setProcessing] = useState(false); const [error, setError] = useState('');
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
    try { const next: string[] = []; for (const file of files) next.push(await compress(file)); setPhotos((previous) => [...previous, ...next]); }
    catch (err) { setError(err instanceof Error ? err.message : 'No se pudieron preparar las fotos.'); }
    finally { setProcessing(false); }
  }
  async function submit(event: FormEvent) {
    event.preventDefault(); if (!valid || !confirmed || !photos.length || !actualDescription.trim() || busy || processing) return;
    setBusy(true); setError('');
    try {
      let uploadPhotos = photos;
      if (photos.reduce((sum, photo) => sum + photo.length, 0) > MAX_TOTAL_BASE64) {
        const limit = Math.floor(MAX_TOTAL_BASE64 / photos.length);
        uploadPhotos = [];
        for (const photo of photos) {
          uploadPhotos.push(photo.length <= limit ? photo : await compressImage(`data:image/jpeg;base64,${photo}`, limit));
        }
      }
      await createCatalogProfile({ name, nationality, age: Number(age), height, weight, description: actualDescription, photos: uploadPhotos, confirmed: true });
      setName(''); setNationality(''); setAge(''); setHeight(''); setWeight(''); setDescription(null); setPhotos([]); setConfirmed(false); setOpen(false);
      onToast('Ficha creada. Se está actualizando el catálogo.'); await onCreated();
    } catch (err) { setError(err instanceof ApiError ? err.message : 'No se pudo confirmar el alta. Recarga el catálogo antes de reintentar.'); }
    finally { setBusy(false); }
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
        <label>Fotos ({photos.length}/{MAX_PHOTOS})<input type="file" accept="image/*" multiple onChange={selectPhotos} disabled={photos.length >= MAX_PHOTOS} /></label>
        <div className="create-profile__photos">{photos.map((photo, i) => <div key={`${i}-${photo.slice(-24)}`}><img src={`data:image/jpeg;base64,${photo}`} alt={i === 0 ? 'Portada' : `Foto ${i + 1}`} /><span>{i === 0 ? 'Portada' : `Foto ${i + 1}`}</span><button type="button" className="ghost-btn" onClick={() => setPhotos(p => p.filter((_, n) => n !== i))}>Quitar</button></div>)}</div>
        <label className="create-profile__confirm"><input type="checkbox" required checked={confirmed} onChange={e => setConfirmed(e.target.checked)} /> Confirmo que es mayor de edad, que los datos son correctos y que tenemos su autorización para publicar las fotos y el perfil.</label>
      </fieldset>
      {error ? <p role="alert" className="conflict-banner">{error}</p> : null}
      <button className="ghost-btn" type="submit" disabled={!valid || !confirmed || !photos.length || actualDescription.trim().length < 15 || busy || processing}>{busy ? 'Publicando…' : processing ? 'Preparando fotos…' : 'Publicar nueva ficha'}</button>
    </form> : null}
  </div>;
}
