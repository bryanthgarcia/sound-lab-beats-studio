let inMemoryToken: string | null = null;

export class ApiError extends Error {
  status: number;
  payload: Record<string, unknown> | null;

  constructor(message: string, status: number, payload: Record<string, unknown> | null = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.payload = payload;
  }
}

export function setAuthToken(token: string | null) {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export async function logoutSession(): Promise<void> {
  const token = inMemoryToken;
  inMemoryToken = null;
  if (!token) return;
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
  } catch {
    // Best-effort revocation; local memory token already cleared
  }
}

export async function apiFetch<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  const res = await fetch(url, {
    ...options,
    headers,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    const message =
      (data && typeof data.error === 'string' && data.error) ||
      `Error ${res.status} al comunicarse con el servidor.`;
    throw new ApiError(
      message,
      res.status,
      data && typeof data === 'object' ? (data as Record<string, unknown>) : null
    );
  }

  return data as T;
}

export async function downloadProtectedFile(orderId: string, productId: string, fallbackName: string) {
  const headers: Record<string, string> = {};
  if (inMemoryToken) {
    headers.Authorization = `Bearer ${inMemoryToken}`;
  }
  const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/download/${encodeURIComponent(productId)}`, {
    headers,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw new Error(err?.error || 'No fue posible descargar el archivo digital.');
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = fallbackName || 'producto-soundlab.zip';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(objectUrl);
}

export async function uploadFeedMediaFile(
  file: File,
  kind: 'video' | 'audio' | 'cover'
): Promise<{ url: string; mimeType: string; size: number }> {
  const headers: Record<string, string> = {
    'Content-Type': file.type || 'application/octet-stream',
    'X-File-Name': encodeURIComponent(file.name),
  };
  if (inMemoryToken) {
    headers.Authorization = `Bearer ${inMemoryToken}`;
  }
  const res = await fetch(
    `/api/feed/media/upload?kind=${encodeURIComponent(kind)}&fileName=${encodeURIComponent(file.name)}`,
    {
      method: 'POST',
      headers,
      body: file,
    }
  );
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;
  if (!res.ok) {
    throw new ApiError(
      (data && typeof data.error === 'string' && data.error) ||
        `Error ${res.status} subiendo archivo.`,
      res.status,
      data && typeof data === 'object' ? (data as Record<string, unknown>) : null
    );
  }
  return data as { url: string; mimeType: string; size: number };
}
