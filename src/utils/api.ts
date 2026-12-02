let inMemoryToken: string | null = null;
let inMemoryTabId: string | null = null;

const TAB_STORAGE_KEY = 'slb_tab_slot_v1';
const TAB_WINDOW_PREFIX = 'slb_tab:';

function generateRandomTabId(): string {
  try {
    const bytes = new Uint8Array(9);
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(36).padStart(2, '0'))
      .join('')
      .slice(0, 14);
  } catch {
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`.slice(0, 14);
  }
}

export function getTabSessionId(): string {
  if (inMemoryTabId) return inMemoryTabId;
  if (typeof window === 'undefined') {
    inMemoryTabId = 'ssr_default_tab';
    return inMemoryTabId;
  }

  let resolved = '';
  try {
    const stored = window.sessionStorage.getItem(TAB_STORAGE_KEY) || '';
    if (/^[a-z0-9_-]{8,24}$/i.test(stored)) {
      resolved = stored;
    }
  } catch {
    // sessionStorage unavailable
  }

  if (!resolved) {
    try {
      const wn = typeof window.name === 'string' ? window.name : '';
      if (wn.startsWith(TAB_WINDOW_PREFIX)) {
        const candidate = wn.slice(TAB_WINDOW_PREFIX.length).split('|')[0].trim();
        if (/^[a-z0-9_-]{8,24}$/i.test(candidate)) {
          resolved = candidate;
        }
      }
    } catch {
      // window.name unavailable
    }
  }

  if (!resolved) {
    resolved = generateRandomTabId();
  }

  inMemoryTabId = resolved;
  try {
    window.sessionStorage.setItem(TAB_STORAGE_KEY, resolved);
  } catch {
    // ignore
  }
  try {
    if (
      typeof window.name !== 'string' ||
      !window.name.startsWith(`${TAB_WINDOW_PREFIX}${resolved}`)
    ) {
      window.name = `${TAB_WINDOW_PREFIX}${resolved}`;
    }
  } catch {
    // ignore
  }

  return resolved;
}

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
  try {
    const headers: Record<string, string> = {
      'X-Requested-With': 'XMLHttpRequest',
      'X-SoundLab-Tab': getTabSessionId(),
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
      headers,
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
  if (!headers.has('X-Requested-With')) {
    headers.set('X-Requested-With', 'XMLHttpRequest');
  }
  if (!headers.has('X-SoundLab-Tab')) {
    headers.set('X-SoundLab-Tab', getTabSessionId());
  }
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  const res = await fetch(url, {
    credentials: 'same-origin',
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
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
    'X-SoundLab-Tab': getTabSessionId(),
  };
  if (inMemoryToken) {
    headers.Authorization = `Bearer ${inMemoryToken}`;
  }
  const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/download/${encodeURIComponent(productId)}`, {
    credentials: 'same-origin',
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

export const UPLOAD_CHUNK_BYTES = 4 * 1024 * 1024; // 4 MiB chunks (resumable & safely under HTTP proxy request caps)
export const MAX_FEED_VIDEO_DURATION_SEC = 300; // 5 minutes max duration for Feed & Reels

export interface UploadedMediaResult {
  url: string;
  originalUrl?: string;
  optimizedUrl?: string;
  mimeType: string;
  size: number;
  originalSize?: number;
  durationSec?: number;
  width?: number;
  height?: number;
  processingStatus?: 'processing' | 'ready' | 'failed';
  processingProgress?: number;
  jobId?: string;
}

export interface UploadProgressInfo {
  percent: number;
  loadedBytes: number;
  totalBytes: number;
  currentChunk: number;
  totalChunks: number;
  resumed: boolean;
  retrying: boolean;
  phase: 'init' | 'uploading' | 'assembling';
}

export interface UploadMediaOptions {
  onProgress?: (percent: number) => void;
  onDetailedProgress?: (info: UploadProgressInfo) => void;
  signal?: AbortSignal;
}

interface InitUploadResponse {
  uploadId: string;
  resumed: boolean;
  chunkSize: number;
  totalChunks: number;
  uploadedChunks: number[];
  uploadedBytes: number;
}

interface UploadStatusResponse {
  uploadId: string;
  totalSize: number;
  chunkSize: number;
  totalChunks: number;
  uploadedChunks: number[];
  uploadedBytes: number;
}

function getFileExtensionLower(name: string): string {
  const parts = String(name || '').toLowerCase().split('.');
  return parts.length > 1 ? parts.pop() || '' : '';
}

export function formatFileSizeLabel(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(2)} GB`;
  const mb = bytes / (1024 * 1024);
  return `${mb >= 10 ? mb.toFixed(1) : mb.toFixed(2)} MB`;
}

export function validateImageUploadFile(file: File): string | null {
  if (!file || file.size <= 0) {
    return 'El archivo de fotografía está vacío.';
  }
  const mime = String(file.type || '').toLowerCase();
  const ext = getFileExtensionLower(file.name);
  const validMime =
    mime === 'image/jpeg' ||
    mime === 'image/jpg' ||
    mime === 'image/png' ||
    mime === 'image/webp';
  const validExt = ['jpg', 'jpeg', 'png', 'webp'].includes(ext);
  if (!validMime && !validExt) {
    return 'Formato de fotografía no compatible. Usa PNG, JPG o WEBP.';
  }
  return null;
}

export function validateVideoUploadFile(file: File): string | null {
  if (!file || file.size <= 0) {
    return 'El archivo de video está vacío.';
  }
  const mime = String(file.type || '').toLowerCase();
  const ext = getFileExtensionLower(file.name);
  const validMime =
    mime === 'video/mp4' ||
    mime === 'video/webm' ||
    mime === 'video/quicktime';
  const validExt = ['mp4', 'webm', 'mov'].includes(ext);
  if (!validMime && !validExt) {
    return 'Formato de video no compatible. Usa MP4, WebM o MOV.';
  }
  return null;
}

export function validateAudioUploadFile(file: File): string | null {
  if (!file || file.size <= 0) {
    return 'El archivo de audio está vacío.';
  }
  const mime = String(file.type || '').toLowerCase();
  const ext = getFileExtensionLower(file.name);
  const validMime =
    mime === 'audio/mpeg' ||
    mime === 'audio/mp3' ||
    mime === 'audio/wav' ||
    mime === 'audio/x-wav' ||
    mime === 'audio/ogg' ||
    mime === 'audio/mp4' ||
    mime === 'audio/aac' ||
    mime === 'audio/webm';
  const validExt = ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'webm'].includes(ext);
  if (!validMime && !validExt) {
    return 'Formato de audio no compatible. Usa MP3, WAV, OGG, M4A o AAC.';
  }
  return null;
}

function waitForRetryDelay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new ApiError('Subida cancelada por el usuario.', 499));
      return;
    }

    let settled = false;
    const finish = (err?: ApiError) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      window.removeEventListener('online', onOnline);
      signal?.removeEventListener('abort', onAbort);
      if (err) reject(err);
      else resolve();
    };

    const onOnline = () => {
      // Once connection returns, proceed quickly
      setTimeout(() => finish(), 350);
    };

    const onAbort = () => finish(new ApiError('Subida cancelada por el usuario.', 499));

    const timer = setTimeout(() => finish(), ms);
    if (typeof window !== 'undefined' && typeof navigator !== 'undefined' && navigator.onLine === false) {
      window.addEventListener('online', onOnline);
    }
    signal?.addEventListener('abort', onAbort);
  });
}

function sendChunkXhr(
  uploadId: string,
  index: number,
  chunkBlob: Blob,
  onChunkProgress: (loadedBytes: number) => void,
  signal?: AbortSignal
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new ApiError('Subida cancelada por el usuario.', 499));
      return;
    }

    const xhr = new XMLHttpRequest();
    xhr.open(
      'PUT',
      `/api/feed/media/upload/chunk/${encodeURIComponent(uploadId)}?index=${index}`
    );
    xhr.withCredentials = true;
    xhr.timeout = 5 * 60 * 1000;
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');
    xhr.setRequestHeader('X-SoundLab-Tab', getTabSessionId());
    if (inMemoryToken) {
      xhr.setRequestHeader('Authorization', `Bearer ${inMemoryToken}`);
    }

    const onAbort = () => {
      try {
        xhr.abort();
      } catch {
        // ignore
      }
      reject(new ApiError('Subida cancelada por el usuario.', 499));
    };

    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }

    const cleanup = () => {
      if (signal) {
        signal.removeEventListener('abort', onAbort);
      }
    };

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable) {
        onChunkProgress(Math.min(chunkBlob.size, evt.loaded));
      }
    };

    xhr.onload = () => {
      cleanup();
      let data: Record<string, unknown> | null = null;
      try {
        data = JSON.parse(xhr.responseText || 'null');
      } catch {
        data = null;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        onChunkProgress(chunkBlob.size);
        resolve();
      } else {
        const msg =
          (data && typeof data.error === 'string' && data.error) ||
          `Error ${xhr.status} subiendo fragmento del archivo.`;
        reject(new ApiError(msg, xhr.status || 500, data));
      }
    };

    xhr.onerror = () => {
      cleanup();
      reject(
        new ApiError(
          'Conexión interrumpida durante la subida. Puedes reanudar sin perder tu avance.',
          0
        )
      );
    };

    xhr.ontimeout = () => {
      cleanup();
      reject(
        new ApiError(
          'Tiempo de espera agotado enviando un fragmento. Reintentando conexión...',
          408
        )
      );
    };

    xhr.send(chunkBlob);
  });
}

export async function uploadFeedMediaFile(
  file: File,
  kind: 'video' | 'audio' | 'cover' | 'image',
  onProgressOrOptions?: ((percent: number) => void) | UploadMediaOptions
): Promise<UploadedMediaResult> {
  const options: UploadMediaOptions =
    typeof onProgressOrOptions === 'function'
      ? { onProgress: onProgressOrOptions }
      : onProgressOrOptions || {};

  const validationError =
    kind === 'video'
      ? validateVideoUploadFile(file)
      : kind === 'audio'
      ? validateAudioUploadFile(file)
      : validateImageUploadFile(file);
  if (validationError) {
    throw new ApiError(validationError, 400);
  }

  const emitProgress = (info: UploadProgressInfo) => {
    options.onProgress?.(info.percent);
    options.onDetailedProgress?.(info);
  };

  emitProgress({
    percent: 0,
    loadedBytes: 0,
    totalBytes: file.size,
    currentChunk: 0,
    totalChunks: Math.max(1, Math.ceil(file.size / UPLOAD_CHUNK_BYTES)),
    resumed: false,
    retrying: false,
    phase: 'init',
  });

  const fingerprint = `${kind}:${file.name}:${file.size}:${file.lastModified}`.slice(0, 160);
  const initRes = await apiFetch<InitUploadResponse>('/api/feed/media/upload/init', {
    method: 'POST',
    signal: options.signal,
    body: JSON.stringify({
      kind,
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream',
      totalSize: file.size,
      chunkSize: UPLOAD_CHUNK_BYTES,
      fingerprint,
    }),
  });

  const { uploadId, chunkSize, totalChunks } = initRes;
  const completedChunks = new Set<number>(initRes.uploadedChunks || []);
  const resumed = Boolean(initRes.resumed);

  const getCompletedBytes = () => {
    let sum = 0;
    for (const idx of completedChunks) {
      const start = idx * chunkSize;
      const end = Math.min(file.size, start + chunkSize);
      if (end > start) sum += end - start;
    }
    return sum;
  };

  const initialLoaded = getCompletedBytes();
  emitProgress({
    percent: Math.min(99, Math.round((initialLoaded / file.size) * 100)),
    loadedBytes: initialLoaded,
    totalBytes: file.size,
    currentChunk: completedChunks.size,
    totalChunks,
    resumed,
    retrying: false,
    phase: 'uploading',
  });

  const maxChunkRetries = 4;
  for (let index = 0; index < totalChunks; index += 1) {
    if (options.signal?.aborted) {
      throw new ApiError('Subida cancelada por el usuario.', 499);
    }
    if (completedChunks.has(index)) {
      continue;
    }

    const start = index * chunkSize;
    const end = Math.min(file.size, start + chunkSize);
    const chunkBlob = file.slice(start, end);

    let attempt = 0;
    let uploadedThisChunk = false;

    while (!uploadedThisChunk) {
      try {
        await sendChunkXhr(
          uploadId,
          index,
          chunkBlob,
          (chunkLoaded) => {
            const loadedBytes = Math.min(file.size, getCompletedBytes() + chunkLoaded);
            const pct = Math.min(99, Math.round((loadedBytes / file.size) * 100));
            emitProgress({
              percent: pct,
              loadedBytes,
              totalBytes: file.size,
              currentChunk: completedChunks.size + 1,
              totalChunks,
              resumed,
              retrying: attempt > 0,
              phase: 'uploading',
            });
          },
          options.signal
        );
        completedChunks.add(index);
        uploadedThisChunk = true;
      } catch (err) {
        const apiErr = err instanceof ApiError ? err : null;
        const status = apiErr?.status ?? 0;
        const isUserAbort = status === 499;
        const isNonRetryableClientError =
          status === 400 || status === 401 || status === 403 || status === 404 || status === 413;

        if (isUserAbort || isNonRetryableClientError || attempt >= maxChunkRetries) {
          throw err;
        }

        attempt += 1;
        emitProgress({
          percent: Math.min(99, Math.round((getCompletedBytes() / file.size) * 100)),
          loadedBytes: getCompletedBytes(),
          totalBytes: file.size,
          currentChunk: completedChunks.size + 1,
          totalChunks,
          resumed,
          retrying: true,
          phase: 'uploading',
        });

        await waitForRetryDelay(Math.min(10000, 1200 * Math.pow(2, attempt - 1)), options.signal);

        // Resync with server status in case chunk finished saving right as connection dropped
        try {
          const remoteStatus = await apiFetch<UploadStatusResponse>(
            `/api/feed/media/upload/status/${encodeURIComponent(uploadId)}`,
            { signal: options.signal }
          );
          for (const remoteIdx of remoteStatus.uploadedChunks || []) {
            completedChunks.add(remoteIdx);
          }
          if (completedChunks.has(index)) {
            uploadedThisChunk = true;
          }
        } catch {
          // Server status check failed (still offline or transient); loop retries sending chunk
        }
      }
    }
  }

  emitProgress({
    percent: 99,
    loadedBytes: file.size,
    totalBytes: file.size,
    currentChunk: totalChunks,
    totalChunks,
    resumed,
    retrying: false,
    phase: 'assembling',
  });

  const finalized = await apiFetch<UploadedMediaResult>(
    `/api/feed/media/upload/complete/${encodeURIComponent(uploadId)}`,
    {
      method: 'POST',
      signal: options.signal,
    }
  );

  emitProgress({
    percent: 100,
    loadedBytes: file.size,
    totalBytes: file.size,
    currentChunk: totalChunks,
    totalChunks,
    resumed,
    retrying: false,
    phase: 'assembling',
  });

  return finalized;
}

export async function uploadImageFile(
  file: File,
  onProgressOrOptions?: ((percent: number) => void) | UploadMediaOptions
): Promise<UploadedMediaResult> {
  return uploadFeedMediaFile(file, 'image', onProgressOrOptions);
}
