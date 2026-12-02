import { useCallback, useEffect, useRef, useState } from 'react';

// Replaced at build time; a new deployment generates a new version.json.
declare const __VF_PANEL_BUILD__: string;

type Status = 'idle' | 'checking' | 'current' | 'available' | 'error' | 'updating';

export function PanelUpdate() {
  const [status, setStatus] = useState<Status>('idle');
  const pending = useRef(false);
  const knownUpdate = useRef(false);
  const check = useCallback(async (manual = false) => {
    if (!import.meta.env.PROD || pending.current || !navigator.onLine) return;
    pending.current = true;
    if (manual) setStatus('checking');
    try {
      const response = await fetch('/version.json', { cache: 'no-store', credentials: 'same-origin' });
      if (!response.ok) throw new Error('version unavailable');
      const data: { buildId?: unknown } = await response.json();
      if (typeof data.buildId !== 'string' || !data.buildId) throw new Error('invalid version');
      knownUpdate.current = data.buildId !== __VF_PANEL_BUILD__;
      if (knownUpdate.current) setStatus('available');
      else if (manual) setStatus('current');
      else setStatus((previous) => previous === 'available' || previous === 'error' ? 'idle' : previous);
      if ('serviceWorker' in navigator) {
        void navigator.serviceWorker.getRegistration().then((registration) => registration?.update()).catch(() => {});
      }
    } catch {
      if (manual) setStatus(knownUpdate.current ? 'available' : 'error');
    } finally {
      pending.current = false;
    }
  }, []);

  useEffect(() => {
    if (!import.meta.env.PROD) return;
    const onVisible = () => { if (document.visibilityState === 'visible') void check(); };
    void check();
    const timer = window.setInterval(onVisible, 60_000);
    window.addEventListener('focus', onVisible);
    window.addEventListener('online', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onVisible);
      window.removeEventListener('online', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [check]);

  async function applyUpdate() {
    // No automatic reload: the user can finish editing before applying it.
    if (!navigator.onLine || status === 'updating') return;
    if (!window.confirm('¿Actualizar el panel ahora? Guarda los cambios pendientes antes de continuar.')) return;
    setStatus('updating');
    if ('serviceWorker' in navigator) {
      // The service worker claims clients on activation; a cache-busted navigation
      // also works when an old worker is still controlling the page.
      await Promise.race([
        navigator.serviceWorker.getRegistration().then((r) => r?.update()).catch(() => {}),
        new Promise<void>((resolve) => window.setTimeout(resolve, 1500)),
      ]);
    }
    const url = new URL(window.location.href);
    url.searchParams.set('_vf_update', String(Date.now()));
    window.location.replace(url.href);
  }

  if (!import.meta.env.PROD) return null;
  const available = status === 'available';
  return (
    <div className="panel-update-control">
      <button type="button" className={`ghost-btn${available ? ' panel-update-ready' : ''}`}
        disabled={status === 'checking' || status === 'updating'}
        onClick={() => available ? void applyUpdate() : void check(true)}>
        {available ? '↑ Actualizar aplicación' : status === 'checking' ? 'Comprobando…' : status === 'updating' ? 'Actualizando…' : 'Buscar actualización'}
      </button>
      {status === 'available' ? <span className="panel-update-status" role="status">Nueva versión disponible</span> : null}
      {status === 'current' ? <span className="panel-update-status" role="status">Aplicación al día</span> : null}
      {status === 'error' ? <span className="panel-update-status" role="status">No se pudo comprobar. Reintenta.</span> : null}
    </div>
  );
}
