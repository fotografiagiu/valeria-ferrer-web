import {
  DndContext,
  DragEndEvent,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useEffect, useMemo, useState } from 'react';
import { ApiError, putOrder, removeCatalogModel, type StaffCatalogModel } from '../lib/api';
import { formatOrderNumber, publicThumbUrl, fallbackPhotoSrc } from '../lib/assets';
import { CoverPicker } from './CoverPicker';

/**
 * dnd-kit scrolls repeatedly while a handle is held near the viewport edge.
 * A larger vertical activation zone and higher acceleration make long moves
 * (e.g. from position 23 to position 1) practical on mobile and desktop.
 * Horizontal scrolling remains nearly inactive for this vertical list.
 */
const CATALOG_AUTO_SCROLL = {
  thresholds: { x: 0.05, y: 0.3 },
  acceleration: 18,
  interval: 5,
};

const CATALOG_DRAG_CLASS = 'vf-catalog-dragging';

type Props = {
  initialModels: StaffCatalogModel[];
  orderVersion: number;
  /** True while catalog membership ensure is running — blocks GUARDAR ORDEN. */
  orderSaveLocked?: boolean;
  onOrderVersion: (version: number) => void;
  onModelsChange: (models: StaffCatalogModel[]) => void;
  onToast: (message: string, tone?: 'success' | 'error') => void;
  onReload: () => void;
  onUnauthorized?: () => void;
};

function DragHandleIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M8 7h8M8 12h8M8 17h8"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M8 7l1 12a1 1 0 0 0 1 1h4a1 1 0 0 0 1-1l1-12"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function SortableCard({
  model,
  index,
  onOpenCover,
  onRequestRemove,
}: {
  model: StaffCatalogModel;
  index: number;
  onOpenCover: (model: StaffCatalogModel) => void;
  onRequestRemove: (model: StaffCatalogModel) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: model.slug,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <article
      ref={setNodeRef}
      style={style}
      className={`model-card${isDragging ? ' dragging' : ''}`}
      onClick={() => onOpenCover(model)}
    >
      <div className="order-num">{formatOrderNumber(index + 1)}</div>
      <img
        className="cover-thumb"
        src={publicThumbUrl(model.coverImagePath)}
        onError={(event) => {
          const image = event.currentTarget;
          const fallback = fallbackPhotoSrc(model.coverImagePath, image.getAttribute('src'));
          if (fallback) image.setAttribute('src', fallback);
        }}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
      />
      <div className="model-meta">
        <p className="name">{model.name}</p>
        <p className="slug">tocar · fotos</p>
      </div>
      <div className="model-card-actions">
        <button
          type="button"
          className="trash-btn"
          aria-label={`Eliminar ${model.name}`}
          onClick={(e) => {
            e.stopPropagation();
            onRequestRemove(model);
          }}
        >
          <TrashIcon />
        </button>
        <button
          type="button"
          className="drag-handle"
          aria-label={`Arrastrar ${model.name}`}
          onClick={(e) => e.stopPropagation()}
          {...attributes}
          {...listeners}
        >
          <DragHandleIcon />
        </button>
      </div>
    </article>
  );
}

export function CatalogScreen({
  initialModels,
  orderVersion,
  orderSaveLocked = false,
  onOrderVersion,
  onModelsChange,
  onToast,
  onReload,
  onUnauthorized,
}: Props) {
  const [models, setModels] = useState(initialModels);
  const [savedOrder, setSavedOrder] = useState(initialModels.map((m) => m.slug));
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [selected, setSelected] = useState<StaffCatalogModel | null>(null);
  const [pendingRemove, setPendingRemove] = useState<StaffCatalogModel | null>(null);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 8 } })
  );

  // HTML's regular smooth scrolling must not delay dnd-kit's repeated scrollBy
  // calls during a drag. Restore it on drop, cancel and component unmount.
  useEffect(() => {
    return () => document.documentElement.classList.remove(CATALOG_DRAG_CLASS);
  }, []);

  function onDragStart() {
    document.documentElement.classList.add(CATALOG_DRAG_CLASS);
  }

  function onDragCancel() {
    document.documentElement.classList.remove(CATALOG_DRAG_CLASS);
  }

  const dirty = useMemo(() => {
    const current = models.map((m) => m.slug);
    if (current.length !== savedOrder.length) return true;
    return current.some((slug, i) => slug !== savedOrder[i]);
  }, [models, savedOrder]);

  function applyLocalModels(next: StaffCatalogModel[]) {
    setModels(next);
    onModelsChange(next);
  }

  function onDragEnd(event: DragEndEvent) {
    document.documentElement.classList.remove(CATALOG_DRAG_CLASS);
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = models.findIndex((m) => m.slug === active.id);
    const newIndex = models.findIndex((m) => m.slug === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    applyLocalModels(arrayMove(models, oldIndex, newIndex));
  }

  async function saveOrder() {
    if (!dirty || saving || orderSaveLocked) return;
    const ok = window.confirm('¿Guardar el nuevo orden de las fichas?');
    if (!ok) return;

    setSaving(true);
    setConflict(false);
    try {
      const result = await putOrder(
        orderVersion,
        models.map((m) => m.slug)
      );
      onOrderVersion(result.orderVersion);
      setSavedOrder(models.map((m) => m.slug));
      onToast('✓ Cambios guardados', 'success');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onToast(err.message, 'error');
        onUnauthorized?.();
      } else if (err instanceof ApiError && err.status === 409) {
        setConflict(true);
        onToast('Los datos cambiaron. Recarga el catálogo.', 'error');
      } else if (err instanceof ApiError) {
        onToast(err.message, 'error');
      } else {
        onToast('No se pudo guardar el orden', 'error');
      }
    } finally {
      setSaving(false);
    }
  }

  function onCoverUpdated(
    slug: string,
    coverImagePath: string,
    coverVersion: number,
    galleryImagePaths: string[],
    allowedCoverPaths?: string[]
  ) {
    const next = models.map((m) =>
      m.slug === slug ? { ...m, coverImagePath, coverVersion, galleryImagePaths, ...(allowedCoverPaths ? {allowedCoverPaths} : {}) } : m
    );
    applyLocalModels(next);
    setSelected((prev) =>
      prev && prev.slug === slug
        ? { ...prev, coverImagePath, coverVersion, galleryImagePaths, ...(allowedCoverPaths ? {allowedCoverPaths} : {}) }
        : prev
    );
  }

  async function confirmRemove() {
    if (!pendingRemove || removing || orderSaveLocked) return;
    if (dirty) {
      const message = 'Guarda o descarta el orden pendiente antes de eliminar este perfil.';
      setRemoveError(message);
      onToast(message, 'error');
      return;
    }

    setRemoveError(null);

    setRemoving(true);
    try {
      const result = await removeCatalogModel(pendingRemove.slug, orderVersion);
      const next = models.filter((m) => m.slug !== pendingRemove.slug);
      applyLocalModels(next);
      setSavedOrder(next.map((m) => m.slug));
      onOrderVersion(result.orderVersion);
      setPendingRemove(null);
      setRemoveError(null);
      if (selected?.slug === pendingRemove.slug) setSelected(null);
      onToast(`✓ ${pendingRemove.name} eliminada del catálogo`, 'success');
      // Reload the authoritative server list: never leave the screen on stale data.
      onReload();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onToast(err.message, 'error');
        onUnauthorized?.();
      } else if (err instanceof ApiError && err.status === 409) {
        setConflict(true);
        setPendingRemove(null);
        onToast('El catálogo cambió en otro dispositivo. Se actualizará la lista.', 'error');
        onReload();
      } else {
        const message = err instanceof ApiError
          ? `No se ha eliminado el perfil: ${err.message}${err.status > 0 ? ` (HTTP ${err.status})` : ''}`
          : 'No se pudo eliminar el perfil. Comprueba la conexión y vuelve a intentarlo.';
        // Keep the actual failure visible inside this dialog until dismissed or retried.
        setRemoveError(message);
        onToast(message, 'error');
      }
    } finally {
      setRemoving(false);
    }
  }

  return (
    <>
      {conflict ? (
        <div className="conflict-banner">
          El orden cambió en otro dispositivo. Recarga para continuar.
          <br />
          <button type="button" onClick={onReload}>
            Recargar catálogo
          </button>
        </div>
      ) : null}

      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        autoScroll={CATALOG_AUTO_SCROLL}
        onDragStart={onDragStart}
        onDragCancel={onDragCancel}
        onDragEnd={onDragEnd}
      >
        <SortableContext items={models.map((m) => m.slug)} strategy={verticalListSortingStrategy}>
          <div className="model-list">
            {models.map((model, index) => (
              <SortableCard
                key={model.slug}
                model={model}
                index={index}
                onOpenCover={setSelected}
                onRequestRemove={(model) => {
                  setRemoveError(null);
                  setPendingRemove(model);
                }}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>

      <div className="save-bar">
        <div className="inner">
          {dirty ? <div className="dirty">Orden modificado · sin guardar</div> : null}
          <button
            type="button"
            className="primary-btn"
            onClick={saveOrder}
            disabled={!dirty || saving || conflict || orderSaveLocked}
          >
            {orderSaveLocked ? 'Esperando catálogo…' : saving ? 'Guardando…' : 'GUARDAR ORDEN'}
          </button>
        </div>
      </div>

      {selected ? (
        <CoverPicker
          model={selected}
          onClose={() => setSelected(null)}
          onUpdated={onCoverUpdated}
          onToast={onToast}
          onUnauthorized={onUnauthorized}
          onConflict={() => {
            setConflict(true);
            setSelected(null);
          }}
        />
      ) : null}

      {pendingRemove ? (
        <div className="promo-modal-backdrop" role="presentation">
          <div
            className="promo-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="remove-model-title"
          >
            <h3 id="remove-model-title">¿Realmente desea eliminar este perfil?</h3>
            <p className="promo-modal-warn">
              Se quitará <strong>{pendingRemove.name}</strong> del panel y dejará de mostrarse en la
              página web.
            </p>
            {orderSaveLocked ? (
              <p role="status" className="promo-modal-warn">La sincronización del catálogo está en curso. Prueba de nuevo cuando termine.</p>
            ) : null}
            {removeError ? (
              <p role="alert" style={{ color: '#ffb2b2', padding: '8px 0', fontSize: '0.92rem' }}>
                {removeError}
              </p>
            ) : null}
            <div className="promo-modal-actions">
              <button
                type="button"
                className="ghost-btn"
                disabled={removing}
                onClick={() => setPendingRemove(null)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="danger-btn"
                disabled={removing || orderSaveLocked}
                onClick={() => void confirmRemove()}
              >
                {removing ? 'Eliminando…' : 'Eliminar'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
