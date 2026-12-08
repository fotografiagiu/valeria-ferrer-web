import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { ApiError, putGallery, appendGalleryPhotos, uploadCatalogPhoto, type StaffCatalogModel } from '../lib/api';
import { buildOrderedImagePaths, publicAssetUrl, publicThumbUrl, fallbackPhotoSrc } from '../lib/assets';
import { preparePhoto } from '../lib/preparePhoto';
import { createGalleryEdgeScroller } from '../lib/galleryEdgeScroll';
import { isPhotoKnownStamped, shouldPreviewGalleryWatermark, canUsePhotoAsCover } from '../lib/photoBranding';

type Props = {
  model: StaffCatalogModel;
  onClose: () => void;
  onUpdated: (
    slug: string,
    coverImagePath: string,
    coverVersion: number,
    galleryImagePaths: string[],
    allowedCoverPaths?: string[]
  ) => void;
  onToast: (message: string, tone?: 'success' | 'error') => void;
  onConflict: () => void;
  onUnauthorized?: () => void;
};

/**
 * Exactly one sortable tile per image. The photo itself is the drag handle,
 * on touchscreen (press then move), pointer devices, and keyboard.
 */
function SortablePhoto({
  path,
  index,
  modelName,
  busy,
  deleting,
  canRemove,
  onEdit,
  onRemove,
}: {
  path: string;
  index: number;
  modelName: string;
  busy: boolean;
  deleting: boolean;
  canRemove: boolean;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: path, disabled: busy || deleting });

  const hold = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  function cancelHold() {
    if (hold.current !== null) clearTimeout(hold.current);
    hold.current = null;
    start.current = null;
  }
  useEffect(() => () => { if (hold.current !== null) clearTimeout(hold.current); }, []);
  useEffect(() => { if (isDragging || busy || deleting) cancelHold(); }, [isDragging, busy, deleting]);

  const stamped = isPhotoKnownStamped(path);
  const displayGalleryLogo = shouldPreviewGalleryWatermark(path, index);
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 10 : undefined,
  };

  return (
    <article
      ref={setNodeRef}
      style={style}
      className={`gallery-simple-card${index === 0 ? ' is-cover' : ''}${isDragging ? ' is-dragging' : ''}${deleting ? ' is-delete-mode' : ''}`}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        className="gallery-simple-photo gallery-simple-drag-handle"
        aria-label={`Arrastrar foto ${index + 1} de ${modelName} para cambiar su posición`}
        disabled={busy}
        {...attributes}
        {...listeners}
        onPointerDown={(event) => {
          if (busy || deleting) return;
          if (event.isPrimary && event.button === 0) {
            cancelHold();
            start.current = { x: event.clientX, y: event.clientY };
            hold.current = setTimeout(() => { cancelHold(); onEdit(); }, 500);
          }
          listeners?.onPointerDown?.(event);
        }}
        onPointerMove={(event) => {
          if (start.current && Math.hypot(event.clientX - start.current.x, event.clientY - start.current.y) > 5) cancelHold();
        }}
        onPointerUp={cancelHold}
        onPointerCancel={cancelHold}
        onPointerLeave={cancelHold}
        onContextMenu={(event) => event.preventDefault()}
      >
        <img
          src={publicThumbUrl(path)}
          onError={(event) => {
            const image = event.currentTarget;
            const fallback = fallbackPhotoSrc(path, image.getAttribute('src'));
            if (fallback) image.setAttribute('src', fallback);
          }}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
        />
        {displayGalleryLogo ? (
          <img
            className="gallery-simple-preview-firma"
            src={publicAssetUrl('/images/firma-valeria-ferrer-white.png')}
            alt=""
            aria-hidden="true"
            draggable={false}
          />
        ) : null}
        {index === 0 ? <span className="gallery-simple-cover-label">PORTADA</span> : null}
        {stamped ? <span className="gallery-simple-stamped-label">LOGO INCRUSTADO</span> : null}
      </button>
      {deleting ? (
        <button type="button" className="gallery-delete-photo" disabled={busy || !canRemove}
          aria-label={`Eliminar foto ${index + 1} de ${modelName}`} onClick={onRemove}>×</button>
      ) : null}
      <div className="gallery-simple-controls">
        <div className="gallery-simple-caption">
          <strong>{index === 0 ? 'Portada' : `Foto ${index + 1}`}</strong>
          <span>{stamped ? 'Logo grabado en el archivo' : index === 0 ? 'Sin cuño añadido' : 'Cuño solo en galería'}</span>
        </div>
        <span className="gallery-simple-grip" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
            <circle cx="9" cy="5" r="1.5" fill="currentColor" />
            <circle cx="15" cy="5" r="1.5" fill="currentColor" />
            <circle cx="9" cy="12" r="1.5" fill="currentColor" />
            <circle cx="15" cy="12" r="1.5" fill="currentColor" />
            <circle cx="9" cy="19" r="1.5" fill="currentColor" />
            <circle cx="15" cy="19" r="1.5" fill="currentColor" />
          </svg>
        </span>
      </div>
    </article>
  );
}

/**
 * One image per tile, never a duplicate preview gallery.
 * The first item in the sortable list becomes the cover on save.
 */
export function CoverPicker({
  model,
  onClose,
  onUpdated,
  onToast,
  onConflict,
  onUnauthorized,
}: Props) {
  const initialOrder = useMemo(() => buildOrderedImagePaths(model), [model]);
  const [paths, setPaths] = useState(initialOrder);
  const [savedPaths, setSavedPaths] = useState(initialOrder);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState('');
  const uploadInput = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);
  const scrollPane = useRef<HTMLDivElement>(null);
  const edgeScroller = useMemo(() => createGalleryEdgeScroller(() => scrollPane.current), []);
  useEffect(() => edgeScroller.attach(), [edgeScroller]);
  const [coverVersion, setCoverVersion] = useState(model.coverVersion);

  useEffect(() => {
    const next = buildOrderedImagePaths(model);
    setPaths(next);
    setSavedPaths(next);
    setCoverVersion(model.coverVersion);
  }, [model]);

  const dirty = paths.join('\0') !== savedPaths.join('\0');
  const coverIsUnsafe = paths.length > 0 && !canUsePhotoAsCover(paths[0], savedPaths[0]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  function onDragStart(event: DragStartEvent) {
    edgeScroller.start(event.activatorEvent);
  }

  function onDragEnd(event: DragEndEvent) {
    edgeScroller.stop();
    if (busy || deleting || !event.over || event.active.id === event.over.id) return;
    const from = paths.indexOf(String(event.active.id));
    const to = paths.indexOf(String(event.over.id));
    if (from < 0 || to < 0) return;
    setPaths((previous) => arrayMove(previous, from, to));
  }

  async function addPhotos(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length || busyRef.current || deleting || dirty) return;
    if (files.length > 20) {
      onToast('Selecciona hasta 20 fotos por subida. Puedes añadir más en otra subida.', 'error');
      return;
    }
    if (!window.confirm(`¿Añadir ${files.length} fotos a ${model.name}? Confirma que tienes autorización para publicarlas.`)) return;
    busyRef.current = true;
    setBusy(true);
    setUploadProgress(`Subiendo 0/${files.length}…`);
    try {
      const ids: string[] = [];
      for (const file of files) {
        const photo = await preparePhoto(file);
        ids.push((await uploadCatalogPhoto(photo.data)).id);
        setUploadProgress(`Subiendo ${ids.length}/${files.length}…`);
      }
      const result = await appendGalleryPhotos(model.slug, coverVersion, ids);
      const next = buildOrderedImagePaths({ ...model, ...result });
      setCoverVersion(result.coverVersion);
      setPaths(next);
      setSavedPaths(next);
      onUpdated(model.slug, result.coverImagePath, result.coverVersion, result.galleryImagePaths, result.allowedCoverPaths);
      onToast(`✓ ${files.length} fotos añadidas · ${next.length} en total`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'No se pudieron añadir las fotos.', 'error');
      if (err instanceof ApiError && err.status === 401) onUnauthorized?.();
      else if (err instanceof ApiError && err.status === 409) onConflict();
    } finally {
      busyRef.current = false;
      setBusy(false);
      setUploadProgress('');
    }
  }

  function enterDeleteMode() {
    if (busyRef.current) return;
    if (dirty) {
      onToast('Guarda o deshaz el orden antes de eliminar fotos.', 'error');
      return;
    }
    setDeleting(true);
  }

  async function saveOrder(nextPaths: string[] = paths, removeImagePath?: string) {
    if (busyRef.current || (!dirty && !removeImagePath)) return;
    if (!nextPaths.length) return;
    if (!canUsePhotoAsCover(nextPaths[0], savedPaths[0])) {
      onToast('Esa fotografía ya tiene un logo incrustado. Para portada, sube su original sin logo.', 'error');
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      const result = await putGallery(model.slug, nextPaths, coverVersion, removeImagePath);
      setCoverVersion(result.coverVersion);
      const next = buildOrderedImagePaths({ ...model, ...result });
      setPaths(next);
      setSavedPaths(next);
      onUpdated(model.slug, result.coverImagePath, result.coverVersion, result.galleryImagePaths);
      onToast(removeImagePath ? '✓ Foto retirada de la web' : `✓ Fotos de ${model.name} actualizadas`, 'success');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onToast(err.message, 'error');
        onUnauthorized?.();
      } else if (err instanceof ApiError && err.status === 409) {
        onToast('Los datos cambiaron. Recarga el catálogo.', 'error');
        onConflict();
      } else if (err instanceof ApiError) {
        onToast(err.message, 'error');
      } else {
        onToast('No se pudo guardar el orden de fotos', 'error');
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function removePhoto(path: string) {
    if (busyRef.current || paths.length <= 1 || dirty) return;
    const next = paths.filter((p) => p !== path);
    if (path === paths[0]) {
      const clean = next.findIndex((p) => canUsePhotoAsCover(p, savedPaths[0]));
      if (clean < 0) {
        onToast('No hay otra foto sin logo para la portada.', 'error');
        return;
      }
      if (clean > 0) next.unshift(...next.splice(clean, 1));
    }
    void saveOrder(next, path);
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={`Fotos de ${model.name}`}>
      <div className="modal-sheet gallery-sheet gallery-sheet--simple">
        <div className="modal-header">
          <div>
            <h2>{model.name}</h2>
            <p className="hint-text" style={{ margin: '6px 0 0' }}>
              {paths.length} {paths.length === 1 ? 'fotografía' : 'fotografías'} · {deleting ? 'Toca la X para retirar una foto' : 'Arrastra para ordenar o mantén pulsado para eliminar'}
            </p>
          </div>
          <div className="gallery-delete-toolbar">
            <button type="button" className="ghost-btn" disabled={busy} onClick={deleting ? () => setDeleting(false) : enterDeleteMode}>
              {deleting ? 'Listo' : 'Eliminar fotos'}
            </button>
            <button type="button" className="ghost-btn" onClick={onClose} disabled={busy}>Cerrar</button>
          </div>
        </div>

        <div ref={scrollPane} className="modal-body gallery-editor-body gallery-editor-body--simple">
          <p className="gallery-simple-help">
            <strong>La posición 1 será la portada limpia.</strong> Las demás fotos muestran el cuño blanco solo en la galería de la web. Arrastra para reordenar. Los logos ya incrustados en una foto requieren subir su original sin logo.
          </p>
          {!deleting ? <div className="gallery-upload-row">
            <input ref={uploadInput} type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" multiple hidden onChange={addPhotos} />
            <button type="button" className="ghost-btn" disabled={busy || dirty} onClick={() => uploadInput.current?.click()}>
              {uploadProgress || '+ Subir fotos a la galería'}
            </button>
            <span>{dirty ? 'Guarda el orden antes de añadir fotos.' : 'Se añaden al final. Hasta 2 MB se conservan sin modificar.'}</span>
          </div> : null}
          {deleting ? <p className="gallery-simple-help" role="status">Los cambios se publican automáticamente. Debe quedar al menos una fotografía.</p> : null}
          <DndContext sensors={sensors} collisionDetection={closestCenter} autoScroll={false} onDragStart={onDragStart} onDragCancel={edgeScroller.stop} onDragEnd={onDragEnd}>
            <SortableContext items={paths} strategy={rectSortingStrategy}>
              <div className="gallery-simple-grid" aria-label="Fotos disponibles, arrastrar para reordenar">
                {paths.map((path, index) => (
                  <SortablePhoto
                    key={path}
                    path={path}
                    index={index}
                    modelName={model.name}
                    busy={busy}
                    deleting={deleting}
                    canRemove={paths.length > 1}
                    onEdit={enterDeleteMode}
                    onRemove={() => removePhoto(path)}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
          {coverIsUnsafe ? (
            <p className="gallery-simple-cover-warning" role="alert">No se puede usar esta foto como nueva portada: lleva el logo grabado en el archivo. Sustitúyela por la original sin logo antes de ponerla en primera posición.</p>
          ) : dirty ? (
            <p className="gallery-simple-changed" role="status">Orden modificado · Guarda los cambios para publicarlos en la web.</p>
          ) : null}
        </div>

        {dirty ? (
          <div className="gallery-save-bar">
            <button
              type="button"
              className="primary-btn secondary-tone"
              onClick={() => setPaths(savedPaths)}
              disabled={busy}
            >
              Deshacer
            </button>
            <button type="button" className="primary-btn" onClick={() => void saveOrder()} disabled={busy || coverIsUnsafe}>
              {busy ? 'Guardando…' : 'Guardar orden'}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
