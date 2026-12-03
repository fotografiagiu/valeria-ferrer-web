export type StaffUser = {
  id: string;
  username: string;
  displayName: string;
};

export type StaffCatalogModel = {
  slug: string;
  name: string;
  displayOrder: number;
  coverImagePath: string;
  coverVersion: number;
  /** Ordered gallery after cover; null = catalog default. */
  galleryImagePaths: string[] | null;
  allowedCoverPaths: string[];
};

export type StaffCatalogResponse = {
  orderVersion: number;
  missingOverrides: string[];
  needsEnsure?: boolean;
  models: StaffCatalogModel[];
};

export type ActivityItem = {
  id: string;
  at: string;
  slug: string | null;
  subject: string;
  summary: string;
  details?: string[];
  automatic: boolean;
};

export type ActivityResponse = {
  items: ActivityItem[];
};

export class ApiError extends Error {
  status: number;
  body: unknown;

  constructor(status: number, message: string, body?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

const DEFAULT_TIMEOUT_MS = 12_000;

async function parseJson(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

async function request<T>(path: string, init?: RequestInit & { timeoutMs?: number }): Promise<T> {
  const { timeoutMs = DEFAULT_TIMEOUT_MS, ...fetchInit } = init || {};
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  let res: Response;
  try {
    res = await fetch(path, {
      credentials: 'include',
      ...fetchInit,
      signal: controller.signal,
      headers: {
        ...(fetchInit.body ? { 'Content-Type': 'application/json' } : {}),
        ...(fetchInit.headers || {}),
      },
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError(0, 'La solicitud tardó demasiado. Revisa la conexión e inténtalo de nuevo.');
    }
    throw new ApiError(0, 'No se pudo conectar con el servidor.');
  } finally {
    window.clearTimeout(timer);
  }

  const body = await parseJson(res);
  if (!res.ok) {
    let message =
      body && typeof body === 'object' && 'error' in body && typeof (body as { error: unknown }).error === 'string'
        ? (body as { error: string }).error
        : `HTTP ${res.status}`;
    if (res.status === 401 && (message === 'unauthorized' || message === 'invalid credentials')) {
      message =
        message === 'invalid credentials'
          ? 'Usuario o contraseña incorrectos'
          : 'Sesión caducada. Vuelve a iniciar sesión.';
    }
    if (res.status === 403 && (message === 'invalid origin' || message === 'missing origin')) {
      message = 'No se pudo verificar el origen de la petición. Recarga la app e inténtalo de nuevo.';
    }
    throw new ApiError(res.status, message, body);
  }
  return body as T;
}

export function login(username: string, password: string) {
  return request<StaffUser>('/api/staff/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

export function logout() {
  return request<{ ok: true }>('/api/staff/logout', { method: 'POST' });
}

export function getMe() {
  return request<StaffUser>('/api/staff/me');
}

export function getCatalog() {
  return request<StaffCatalogResponse>('/api/staff/catalog');
}

export function ensureCatalog() {
  return request<{
    ok: true;
    wrote: boolean;
    catalog: StaffCatalogResponse;
  }>('/api/staff/catalog/ensure', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export function getActivity(limit = 40) {
  return request<ActivityResponse>(`/api/staff/activity?limit=${limit}`);
}

export function putOrder(version: number, orderedSlugs: string[]) {
  return request<{ ok: true; orderVersion: number }>('/api/staff/order', {
    method: 'PUT',
    body: JSON.stringify({ version, orderedSlugs }),
  });
}

export function putCover(slug: string, coverImagePath: string, version: number) {
  return request<{ ok: true; coverVersion: number; coverImagePath: string }>('/api/staff/cover', {
    method: 'PUT',
    body: JSON.stringify({ slug, coverImagePath, version }),
  });
}

export function putGallery(slug: string, orderedImagePaths: string[], version: number, removeImagePath?: string) {
  return request<{
    ok: true;
    coverVersion: number;
    coverImagePath: string;
    galleryImagePaths: string[];
  }>('/api/staff/gallery', {
    method: 'PUT',
    body: JSON.stringify({ slug, orderedImagePaths, version, removeImagePath }),
  });
}

export function removeCatalogModel(slug: string, version: number) {
  return request<{ ok: true; orderVersion: number }>('/api/staff/catalog/remove', {
    method: 'POST',
    body: JSON.stringify({ slug, version }),
  });
}

export type PromotionType = 'none' | 'copas' | 'duples' | 'salidas' | 'cash5';
export type ActivatablePromotion = 'copas' | 'duples' | 'salidas' | 'cash5';
export type PromotionDurationHours = 1 | 3 | 4;

export type PromotionSlot = {
  activePromotion: ActivatablePromotion;
  startsAt: string;
  endsAt: string;
  durationHours: number;
  promoId: string;
};

export type EffectivePromotion = {
  promotions: PromotionSlot[];
  activePromotion: PromotionType;
  active: boolean;
  startsAt: string | null;
  endsAt: string | null;
  durationHours: number | null;
  promoId: string | null;
  updatedAt: string;
};

export type StoredPromotion = {
  activePromotion: PromotionType;
  startsAt: string | null;
  endsAt: string | null;
  durationHours: number | null;
  promoId: string | null;
  secondaryPromotion?: PromotionSlot | null;
  updatedAt: string;
  updatedBy: string | null;
};

export type PromotionHistoryItem = {
  at: string;
  actor: string | null;
  action: string;
  promotion: PromotionType | null;
  previousPromotion: PromotionType | null;
  durationHours: number | null;
  endsAt: string | null;
  summary: string;
};

export type StaffPromotionResponse = {
  stored: StoredPromotion;
  effective: EffectivePromotion;
  history: PromotionHistoryItem[];
};

export function getPromotion() {
  return request<StaffPromotionResponse>('/api/staff/promotion');
}

export function activatePromotion(
  promotion: ActivatablePromotion,
  durationHours: PromotionDurationHours
) {
  return request<StaffPromotionResponse & { ok: true }>('/api/staff/promotion', {
    method: 'PUT',
    body: JSON.stringify({ action: 'activate', promotion, durationHours }),
  });
}

export function deactivatePromotion(promotion?: ActivatablePromotion) {
  return request<StaffPromotionResponse & { ok: true }>('/api/staff/promotion', {
    method: 'PUT',
    body: JSON.stringify({ action: 'deactivate', ...(promotion ? { promotion } : {}) }),
  });
}


export type NewProfileInput = {name: string; nationality: string; age: number; height: string; weight: string; description: string; photoIds: string[]; confirmed: true};
export function createCatalogProfile(input: NewProfileInput) {
  return request<{ok: true; slug: string}>('/api/staff/catalog/create', {method: 'POST', body: JSON.stringify(input), timeoutMs: 25_000});
}

export function uploadCatalogPhoto(data: string) {
  return request<{id: string}>('/api/staff/catalog/photo-upload', {method: 'POST', body: JSON.stringify({ data }), timeoutMs: 25_000});
}

export function appendGalleryPhotos(slug: string, version: number, photoIds: string[]) {
  return request<{ok: true; coverVersion: number; coverImagePath: string; galleryImagePaths: string[]; allowedCoverPaths: string[]}>('/api/staff/catalog/gallery-append', {
    method:'POST', body: JSON.stringify({slug, version, photoIds, confirmed:true}), timeoutMs: 25_000
  });
}
