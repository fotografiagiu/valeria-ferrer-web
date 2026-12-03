/** Continuous, time-based vertical movement for the gallery's own scroll pane. */
export function galleryEdgeVelocity(y: number, top: number, bottom: number): number {
  if (bottom <= top) return 0;
  const zone = Math.min(140, Math.max(40, (bottom - top) * 0.28), (bottom - top) / 2);
  const intensity = (distance: number) => Math.max(0, Math.min(1, 1 - distance / zone));
  const upper = intensity(y - top);
  const lower = intensity(bottom - y);
  const speed = (amount: number) => amount > 0 ? 100 + 1500 * amount * amount : 0;
  return speed(lower) - speed(upper);
}

export function nextGalleryScrollTop(
  current: number, max: number, velocity: number, elapsedMs: number
): number {
  return Math.max(0, Math.min(max, current + velocity * Math.min(50, Math.max(0, elapsedMs)) / 1000));
}

