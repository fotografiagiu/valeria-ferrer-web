import { galleryEdgeVelocity, nextGalleryScrollTop } from './galleryEdgeMath';

/**
 * The pointer may stay completely still after reaching the edge. A frame loop
 * keeps scrolling until release or the actual end, independent of drag events.
 */
export function createGalleryEdgeScroller(getPane: () => HTMLElement | null) {
  let frame: number | null = null;
  let pointer: { id: number; y: number } | null = null;
  let latest: { id: number; y: number } | null = null;
  let previousTime: number | null = null;

  function update(event: PointerEvent) {
    if (!event.isPrimary) return;
    latest = { id: event.pointerId, y: event.clientY };
    if (pointer?.id === event.pointerId) pointer.y = event.clientY;
  }

  function tick(time: number) {
    if (!pointer) return;
    const elapsed = previousTime === null ? 16 : time - previousTime;
    previousTime = time;
    const pane = getPane();
    if (pane) {
      const rect = pane.getBoundingClientRect();
      const top = Math.max(0, rect.top);
      const footer = pane.parentElement?.querySelector('.gallery-save-bar');
      const bottom = Math.min(window.innerHeight, rect.bottom, footer?.getBoundingClientRect().top ?? Infinity);
      const velocity = galleryEdgeVelocity(pointer.y, top, bottom);
      const max = Math.max(0, pane.scrollHeight - pane.clientHeight);
      if (velocity !== 0 && max > 0) {
        const next = nextGalleryScrollTop(pane.scrollTop, max, velocity, elapsed);
        if (next !== pane.scrollTop) pane.scrollTop = next;
      }
    }
    frame = window.requestAnimationFrame(tick);
  }

  function stop() {
    pointer = null;
    previousTime = null;
    if (frame !== null) window.cancelAnimationFrame(frame);
    frame = null;
  }

  function start(event: Event) {
    stop();
    if (!(event instanceof PointerEvent)) return; // KeyboardSensor handles its own scrolling.
    pointer = { id: event.pointerId, y: latest?.id === event.pointerId ? latest.y : event.clientY };
    frame = window.requestAnimationFrame(tick);
  }

  function release(event: PointerEvent) {
    if (pointer?.id === event.pointerId) stop();
  }

  function attach() {
    window.addEventListener('pointerdown', update, true);
    window.addEventListener('pointermove', update, true);
    window.addEventListener('pointerup', release, true);
    window.addEventListener('pointercancel', release, true);
    window.addEventListener('blur', stop);
    return () => {
      stop();
      window.removeEventListener('pointerdown', update, true);
      window.removeEventListener('pointermove', update, true);
      window.removeEventListener('pointerup', release, true);
      window.removeEventListener('pointercancel', release, true);
      window.removeEventListener('blur', stop);
    };
  }

  return { attach, start, stop };
}
