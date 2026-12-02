import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response } from 'express';
import { FEED_MEDIA_DIR } from './store.ts';
import { safePathInside } from './security.ts';
import {
  enqueueVideoOptimization,
  MAX_FEED_VIDEO_PROBE_GRACE_SEC,
  optimizeUploadedImage,
  probeMediaFile,
} from './mediaProcessor.ts';

export type UploadMediaKind = 'video' | 'audio' | 'cover' | 'image';

export const DEFAULT_UPLOAD_CHUNK_BYTES = 4 * 1024 * 1024; // 4 MiB per HTTP chunk (safely below Cloud Run 32 MiB HTTP/1.1 limit)
export const MAX_SINGLE_CHUNK_BYTES = 16 * 1024 * 1024; // Per-chunk HTTP transport guard only

const SESSIONS_DIR = path.join(FEED_MEDIA_DIR, '.upload-sessions');
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

export const FEED_EXT_TO_MIME: Record<string, string> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

export interface VerifiedMediaSignature {
  ext: string;
  mime: string;
}

export function detectVerifiedMedia(
  buf: Buffer,
  kind: 'video' | 'audio' | 'cover',
  declaredMime: string,
  rawExt: string
): VerifiedMediaSignature | null {
  if (!buf || buf.length < 12) return null;
  const hex4 = buf.subarray(0, 4).toString('hex');
  const str4 = buf.subarray(0, 4).toString('ascii');
  const str4at4 = buf.subarray(4, 8).toString('ascii');
  const str4at8 = buf.subarray(8, 12).toString('ascii');

  if (kind === 'cover') {
    if (hex4 === '89504e47') return { ext: 'png', mime: 'image/png' };
    if (hex4.startsWith('ffd8ff')) return { ext: 'jpg', mime: 'image/jpeg' };
    if (str4 === 'RIFF' && str4at8 === 'WEBP') return { ext: 'webp', mime: 'image/webp' };
    return null;
  }

  if (kind === 'video') {
    // ISO BMFF / QuickTime container atoms (MP4 & MOV from phones, cameras & desktop editors)
    if (
      str4at4 === 'ftyp' ||
      str4at4 === 'moov' ||
      str4at4 === 'mdat' ||
      str4at4 === 'wide' ||
      str4at4 === 'free' ||
      str4at4 === 'skip' ||
      str4at4 === 'pnot'
    ) {
      const isMov = rawExt === 'mov' || declaredMime.includes('quicktime');
      return isMov
        ? { ext: 'mov', mime: 'video/quicktime' }
        : { ext: 'mp4', mime: 'video/mp4' };
    }
    if (hex4 === '1a45dfa3') return { ext: 'webm', mime: 'video/webm' };
    return null;
  }

  // Audio formats
  const first3 = buf.subarray(0, 3).toString('ascii');
  const b0 = buf[0];
  const b1 = buf[1];
  if (first3 === 'ID3' || (b0 === 0xff && (b1 & 0xe0) === 0xe0 && rawExt !== 'aac')) {
    return { ext: 'mp3', mime: 'audio/mpeg' };
  }
  if (str4 === 'RIFF' && str4at8 === 'WAVE') return { ext: 'wav', mime: 'audio/wav' };
  if (str4 === 'OggS') return { ext: 'ogg', mime: 'audio/ogg' };
  if (str4at4 === 'ftyp') return { ext: 'm4a', mime: 'audio/mp4' };
  if (b0 === 0xff && (b1 === 0xf1 || b1 === 0xf9)) return { ext: 'aac', mime: 'audio/aac' };
  if (hex4 === '1a45dfa3') return { ext: 'webm', mime: 'audio/webm' };
  return null;
}

export function isCompatibleDeclaredFormat(
  kind: UploadMediaKind,
  fileName: string,
  declaredMime: string
): boolean {
  const ext = path.extname(fileName || '').replace('.', '').toLowerCase();
  const mime = (declaredMime || '').toLowerCase();
  if (kind === 'video') {
    const okMime = mime === 'video/mp4' || mime === 'video/webm' || mime === 'video/quicktime';
    const okExt = ['mp4', 'webm', 'mov'].includes(ext);
    return okMime || okExt;
  }
  if (kind === 'audio') {
    const okMime =
      mime === 'audio/mpeg' ||
      mime === 'audio/mp3' ||
      mime === 'audio/wav' ||
      mime === 'audio/x-wav' ||
      mime === 'audio/ogg' ||
      mime === 'audio/mp4' ||
      mime === 'audio/aac' ||
      mime === 'audio/webm';
    const okExt = ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'webm'].includes(ext);
    return okMime || okExt;
  }
  const okMime =
    mime === 'image/jpeg' ||
    mime === 'image/jpg' ||
    mime === 'image/png' ||
    mime === 'image/webp';
  const okExt = ['jpg', 'jpeg', 'png', 'webp'].includes(ext);
  return okMime || okExt;
}

export function checkAvailableDiskSpace(neededBytes: number): {
  ok: boolean;
  availableBytes: number | null;
  error?: string;
} {
  try {
    if (!fs.existsSync(FEED_MEDIA_DIR)) {
      fs.mkdirSync(FEED_MEDIA_DIR, { recursive: true });
    }
    const statfs = fs.statfsSync(FEED_MEDIA_DIR);
    const availableBytes = Number(statfs.bavail) * Number(statfs.bsize);
    const safetyReserve = 32 * 1024 * 1024;
    if (Number.isFinite(availableBytes) && availableBytes > 0 && neededBytes + safetyReserve > availableBytes) {
      const availMb = Math.floor(availableBytes / (1024 * 1024));
      const neededMb = Math.ceil(neededBytes / (1024 * 1024));
      return {
        ok: false,
        availableBytes,
        error: `Espacio insuficiente en el almacenamiento del servidor para guardar ${neededMb} MB (disponible actualmente: ${availMb} MB).`,
      };
    }
    return { ok: true, availableBytes };
  } catch {
    return { ok: true, availableBytes: null };
  }
}

interface UploadSessionMeta {
  uploadId: string;
  userId: string;
  kind: UploadMediaKind;
  fileName: string;
  mimeType: string;
  totalSize: number;
  chunkSize: number;
  totalChunks: number;
  fingerprint: string;
  uploadedChunks: number[];
  chunkSizes: Record<string, number>;
  createdAt: string;
  updatedAt: string;
}

function ensureSessionsDir() {
  if (!fs.existsSync(FEED_MEDIA_DIR)) {
    fs.mkdirSync(FEED_MEDIA_DIR, { recursive: true });
  }
  if (!fs.existsSync(SESSIONS_DIR)) {
    fs.mkdirSync(SESSIONS_DIR, { recursive: true });
  }
}

function getSafeSessionDir(uploadId: string): string | null {
  if (!uploadId || !/^[a-zA-Z0-9_-]{8,80}$/.test(uploadId)) {
    return null;
  }
  const base = path.resolve(SESSIONS_DIR);
  const resolved = path.resolve(base, uploadId);
  if (!resolved.startsWith(base + path.sep)) return null;
  return resolved;
}

function readSessionMeta(sessionDir: string): UploadSessionMeta | null {
  const metaPath = path.join(sessionDir, 'meta.json');
  if (!fs.existsSync(metaPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(metaPath, 'utf8')) as UploadSessionMeta;
  } catch {
    return null;
  }
}

function writeSessionMeta(sessionDir: string, meta: UploadSessionMeta) {
  const metaPath = path.join(sessionDir, 'meta.json');
  const tmpPath = `${metaPath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(meta), 'utf8');
  fs.renameSync(tmpPath, metaPath);
}

function computeUploadedBytes(meta: UploadSessionMeta): number {
  let sum = 0;
  for (const idx of meta.uploadedChunks) {
    sum += Number(meta.chunkSizes[String(idx)] || 0);
  }
  return sum;
}

function cleanupExpiredSessions() {
  ensureSessionsDir();
  try {
    const entries = fs.readdirSync(SESSIONS_DIR);
    const cutoff = Date.now() - SESSION_TTL_MS;
    for (const entry of entries) {
      const dir = path.join(SESSIONS_DIR, entry);
      try {
        const meta = readSessionMeta(dir);
        const updatedMs = meta ? Date.parse(meta.updatedAt) : fs.statSync(dir).mtimeMs;
        if (!Number.isFinite(updatedMs) || updatedMs < cutoff) {
          fs.rmSync(dir, { recursive: true, force: true });
        }
      } catch {
        // ignore single entry cleanup error
      }
    }
  } catch {
    // ignore cleanup error
  }
}

export function initResumableUploadSession(params: {
  userId: string;
  kind: UploadMediaKind;
  fileName: string;
  mimeType: string;
  totalSize: number;
  chunkSize?: number;
  fingerprint?: string;
}): {
  uploadId: string;
  resumed: boolean;
  chunkSize: number;
  totalChunks: number;
  uploadedChunks: number[];
  uploadedBytes: number;
} {
  ensureSessionsDir();
  cleanupExpiredSessions();

  const totalSize = Math.floor(Number(params.totalSize));
  if (!Number.isFinite(totalSize) || totalSize <= 0) {
    throw new Error('El archivo está vacío o su tamaño no es válido.');
  }

  if (!isCompatibleDeclaredFormat(params.kind, params.fileName, params.mimeType)) {
    throw new Error(
      params.kind === 'video'
        ? 'Formato de video no compatible. Usa MP4, WebM o MOV.'
        : params.kind === 'audio'
        ? 'Formato de audio no compatible. Usa MP3, WAV, OGG, M4A o AAC.'
        : 'Formato de fotografía no compatible. Usa JPG, PNG o WebP.'
    );
  }

  const requestedChunkSize = Number(params.chunkSize) || DEFAULT_UPLOAD_CHUNK_BYTES;
  const chunkSize = Math.max(
    512 * 1024,
    Math.min(MAX_SINGLE_CHUNK_BYTES, Math.floor(requestedChunkSize))
  );
  const totalChunks = Math.max(1, Math.ceil(totalSize / chunkSize));
  const fingerprint =
    (params.fingerprint || '').trim().slice(0, 160) ||
    `${params.kind}:${params.fileName}:${totalSize}`;

  // Look for an interrupted session for this same user & file fingerprint to resume from last chunk
  try {
    const existingDirs = fs.readdirSync(SESSIONS_DIR);
    for (const dirName of existingDirs) {
      const candidateDir = path.join(SESSIONS_DIR, dirName);
      const existing = readSessionMeta(candidateDir);
      if (
        existing &&
        existing.userId === params.userId &&
        existing.kind === params.kind &&
        existing.totalSize === totalSize &&
        existing.chunkSize === chunkSize &&
        existing.fingerprint === fingerprint
      ) {
        // Verify chunk files actually exist on disk
        const validChunks: number[] = [];
        const validSizes: Record<string, number> = {};
        for (const idx of existing.uploadedChunks || []) {
          const partPath = path.join(candidateDir, `part_${idx}.part`);
          if (fs.existsSync(partPath)) {
            const st = fs.statSync(partPath);
            if (st.size > 0) {
              validChunks.push(idx);
              validSizes[String(idx)] = st.size;
            }
          }
        }
        existing.uploadedChunks = Array.from(new Set(validChunks)).sort((a, b) => a - b);
        existing.chunkSizes = validSizes;
        existing.updatedAt = new Date().toISOString();
        writeSessionMeta(candidateDir, existing);

        const remainingBytes = Math.max(0, totalSize - computeUploadedBytes(existing));
        const space = checkAvailableDiskSpace(remainingBytes);
        if (!space.ok) {
          throw new Error(space.error || 'Espacio insuficiente en el servidor.');
        }

        return {
          uploadId: existing.uploadId,
          resumed: existing.uploadedChunks.length > 0,
          chunkSize: existing.chunkSize,
          totalChunks: existing.totalChunks,
          uploadedChunks: existing.uploadedChunks,
          uploadedBytes: computeUploadedBytes(existing),
        };
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('Espacio insuficiente')) {
      throw err;
    }
  }

  const space = checkAvailableDiskSpace(totalSize);
  if (!space.ok) {
    throw new Error(space.error || 'Espacio insuficiente en el servidor.');
  }

  const uploadId = `upl_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
  const sessionDir = getSafeSessionDir(uploadId);
  if (!sessionDir) {
    throw new Error('No fue posible inicializar la sesión de carga.');
  }
  fs.mkdirSync(sessionDir, { recursive: true });

  const nowIso = new Date().toISOString();
  const meta: UploadSessionMeta = {
    uploadId,
    userId: params.userId,
    kind: params.kind,
    fileName: String(params.fileName || 'archivo').slice(0, 240),
    mimeType: String(params.mimeType || 'application/octet-stream').toLowerCase(),
    totalSize,
    chunkSize,
    totalChunks,
    fingerprint,
    uploadedChunks: [],
    chunkSizes: {},
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  writeSessionMeta(sessionDir, meta);

  return {
    uploadId,
    resumed: false,
    chunkSize,
    totalChunks,
    uploadedChunks: [],
    uploadedBytes: 0,
  };
}

export function getResumableUploadStatusForUser(uploadId: string, userId: string) {
  const sessionDir = getSafeSessionDir(uploadId);
  if (!sessionDir || !fs.existsSync(sessionDir)) return null;
  const meta = readSessionMeta(sessionDir);
  if (!meta || meta.userId !== userId) return null;

  const validChunks: number[] = [];
  const validSizes: Record<string, number> = {};
  for (let i = 0; i < meta.totalChunks; i += 1) {
    const partPath = path.join(sessionDir, `part_${i}.part`);
    if (fs.existsSync(partPath)) {
      const st = fs.statSync(partPath);
      if (st.size > 0) {
        validChunks.push(i);
        validSizes[String(i)] = st.size;
      }
    }
  }
  meta.uploadedChunks = validChunks;
  meta.chunkSizes = validSizes;

  return {
    uploadId: meta.uploadId,
    totalSize: meta.totalSize,
    chunkSize: meta.chunkSize,
    totalChunks: meta.totalChunks,
    uploadedChunks: meta.uploadedChunks,
    uploadedBytes: computeUploadedBytes(meta),
  };
}

export function streamChunkToSession(
  req: Request,
  res: Response,
  uploadId: string,
  userId: string,
  chunkIndexRaw: unknown
) {
  const sessionDir = getSafeSessionDir(uploadId);
  if (!sessionDir || !fs.existsSync(sessionDir)) {
    res.status(404).json({ error: 'Sesión de carga no encontrada o expirada.' });
    return;
  }
  const meta = readSessionMeta(sessionDir);
  if (!meta || meta.userId !== userId) {
    res.status(403).json({ error: 'No autorizado para esta sesión de carga.' });
    return;
  }

  const index = Number(chunkIndexRaw);
  if (!Number.isInteger(index) || index < 0 || index >= meta.totalChunks) {
    res.status(400).json({ error: 'Índice de fragmento inválido.' });
    return;
  }

  const expectedChunkBytes =
    index === meta.totalChunks - 1
      ? meta.totalSize - index * meta.chunkSize
      : meta.chunkSize;
  const maxAllowedChunk = Math.min(MAX_SINGLE_CHUNK_BYTES, expectedChunkBytes + 64);

  const tmpPart = path.join(
    sessionDir,
    `part_${index}_${crypto.randomBytes(4).toString('hex')}.tmp`
  );
  const finalPart = path.join(sessionDir, `part_${index}.part`);

  const writeStream = fs.createWriteStream(tmpPart);
  let receivedBytes = 0;
  let finished = false;

  const cleanupTmp = () => {
    try {
      if (fs.existsSync(tmpPart)) fs.unlinkSync(tmpPart);
    } catch {
      // ignore
    }
  };

  const fail = (status: number, error: string) => {
    if (finished) return;
    finished = true;
    writeStream.destroy();
    cleanupTmp();
    if (!res.headersSent) {
      res.status(status).json({ error });
    }
  };

  req.on('data', (chunk: Buffer) => {
    if (finished) return;
    receivedBytes += chunk.length;
    if (receivedBytes > maxAllowedChunk) {
      fail(413, 'El fragmento enviado excede el tamaño máximo por parte HTTP.');
      req.pause();
      return;
    }
    if (!writeStream.write(chunk)) {
      req.pause();
    }
  });

  writeStream.on('drain', () => {
    if (!finished) req.resume();
  });

  writeStream.on('error', () => {
    fail(500, 'Error escribiendo fragmento de carga en disco.');
  });

  req.on('aborted', () => {
    fail(400, 'Fragmento interrumpido por pérdida de conexión.');
  });

  req.on('error', () => {
    fail(400, 'Error de red durante la transferencia del fragmento.');
  });

  req.on('end', () => {
    if (finished) return;
    writeStream.end(() => {
      if (finished) return;
      if (receivedBytes <= 0) {
        fail(400, 'Fragmento vacío recibido.');
        return;
      }
      if (receivedBytes !== expectedChunkBytes) {
        fail(
          400,
          `Tamaño de fragmento incompleto (esperado ${expectedChunkBytes} bytes, recibido ${receivedBytes} bytes).`
        );
        return;
      }

      try {
        fs.renameSync(tmpPart, finalPart);
        const latestMeta = readSessionMeta(sessionDir) || meta;
        if (!latestMeta.uploadedChunks.includes(index)) {
          latestMeta.uploadedChunks.push(index);
          latestMeta.uploadedChunks.sort((a, b) => a - b);
        }
        latestMeta.chunkSizes[String(index)] = receivedBytes;
        latestMeta.updatedAt = new Date().toISOString();
        writeSessionMeta(sessionDir, latestMeta);

        finished = true;
        res.json({
          ok: true,
          index,
          receivedBytes,
          uploadedChunksCount: latestMeta.uploadedChunks.length,
          totalChunks: latestMeta.totalChunks,
          uploadedBytes: computeUploadedBytes(latestMeta),
          totalSize: latestMeta.totalSize,
        });
      } catch {
        fail(500, 'No fue posible confirmar el fragmento en disco.');
      }
    });
  });
}

async function copyFileStreamToWriteStream(
  srcPath: string,
  destStream: fs.WriteStream
): Promise<number> {
  return new Promise((resolve, reject) => {
    let copied = 0;
    const readStream = fs.createReadStream(srcPath, { highWaterMark: 256 * 1024 });
    readStream.on('data', (chunk: Buffer | string) => {
      const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
      copied += buf.length;
      if (!destStream.write(buf)) {
        readStream.pause();
        destStream.once('drain', () => readStream.resume());
      }
    });
    readStream.on('error', reject);
    readStream.on('end', () => resolve(copied));
  });
}

export interface FinalizedMediaResult {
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

export async function finalizeResumableUpload(
  uploadId: string,
  userId: string
): Promise<FinalizedMediaResult> {
  const sessionDir = getSafeSessionDir(uploadId);
  if (!sessionDir || !fs.existsSync(sessionDir)) {
    throw new Error('Sesión de carga no encontrada o expirada.');
  }
  const meta = readSessionMeta(sessionDir);
  if (!meta || meta.userId !== userId) {
    throw new Error('No autorizado para completar esta carga.');
  }

  for (let i = 0; i < meta.totalChunks; i += 1) {
    const partPath = path.join(sessionDir, `part_${i}.part`);
    if (!fs.existsSync(partPath)) {
      throw new Error(
        `Falta el fragmento ${i + 1} de ${meta.totalChunks}. Puedes reanudar la carga sin empezar de cero.`
      );
    }
  }

  const assemblingPath = path.join(sessionDir, 'assembled.bin.tmp');
  const writeStream = fs.createWriteStream(assemblingPath);
  let assembledBytes = 0;

  try {
    for (let i = 0; i < meta.totalChunks; i += 1) {
      const partPath = path.join(sessionDir, `part_${i}.part`);
      assembledBytes += await copyFileStreamToWriteStream(partPath, writeStream);
    }
    await new Promise<void>((resolve, reject) => {
      writeStream.on('error', reject);
      writeStream.end(() => resolve());
    });
  } catch (err) {
    writeStream.destroy();
    try {
      if (fs.existsSync(assemblingPath)) fs.unlinkSync(assemblingPath);
    } catch {
      // ignore
    }
    throw err instanceof Error ? err : new Error('Error ensamblando los fragmentos del archivo.');
  }

  if (assembledBytes !== meta.totalSize) {
    try {
      if (fs.existsSync(assemblingPath)) fs.unlinkSync(assemblingPath);
    } catch {
      // ignore
    }
    throw new Error('El tamaño ensamblado no coincide con el archivo original.');
  }

  // Read only first 64 bytes to verify real media file signature without loading file into memory
  const fd = fs.openSync(assemblingPath, 'r');
  const headerBuf = Buffer.alloc(64);
  const bytesRead = fs.readSync(fd, headerBuf, 0, 64, 0);
  fs.closeSync(fd);

  const verifyKind: 'video' | 'audio' | 'cover' =
    meta.kind === 'image' ? 'cover' : meta.kind;
  const rawExt = path.extname(meta.fileName || '').replace('.', '').toLowerCase();
  const verified = detectVerifiedMedia(
    headerBuf.subarray(0, bytesRead),
    verifyKind,
    meta.mimeType,
    rawExt
  );

  if (!verified) {
    try {
      if (fs.existsSync(assemblingPath)) fs.unlinkSync(assemblingPath);
    } catch {
      // ignore
    }
    throw new Error(
      verifyKind === 'video'
        ? 'Formato de video no compatible. Usa MP4, WebM o MOV.'
        : verifyKind === 'audio'
        ? 'Formato de audio no compatible. Usa MP3, WAV, OGG, M4A o AAC.'
        : 'Formato de fotografía no compatible. Usa JPG, PNG o WebP.'
    );
  }

  const storedPrefix = meta.kind === 'image' ? 'image' : verifyKind;
  const storedFileName = `slb_${storedPrefix}_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${verified.ext}`;
  const targetPath = safePathInside(FEED_MEDIA_DIR, storedFileName);
  if (!targetPath) {
    throw new Error('Ruta de almacenamiento inválida.');
  }

  fs.renameSync(assemblingPath, targetPath);

  try {
    fs.rmSync(sessionDir, { recursive: true, force: true });
  } catch {
    // ignore background cleanup error
  }

  const rawUrl = `/api/feed/media/${storedFileName}`;

  if (meta.kind === 'video') {
    const probe = await probeMediaFile(targetPath);
    if (probe.durationSec && probe.durationSec > MAX_FEED_VIDEO_PROBE_GRACE_SEC) {
      try {
        if (fs.existsSync(targetPath)) fs.unlinkSync(targetPath);
      } catch {
        // ignore
      }
      throw new Error(
        `El video dura ${Math.ceil(probe.durationSec / 60)} min y supera la duración máxima permitida de 5 minutos.`
      );
    }

    const job = enqueueVideoOptimization({
      rawMediaUrl: rawUrl,
      rawFilePath: targetPath,
      originalSizeBytes: assembledBytes,
      durationSec: probe.durationSec,
      width: probe.width,
      height: probe.height,
    });

    return {
      url: rawUrl,
      mimeType: verified.mime,
      size: assembledBytes,
      durationSec: probe.durationSec ? Math.round(probe.durationSec) : undefined,
      width: probe.width,
      height: probe.height,
      processingStatus: job.status,
      processingProgress: job.progress,
      jobId: job.jobId,
    };
  }

  if (meta.kind === 'image' || meta.kind === 'cover') {
    const opt = await optimizeUploadedImage(targetPath, storedFileName, verified.mime);
    return {
      url: opt.url,
      originalUrl: opt.originalUrl,
      optimizedUrl: opt.optimizedUrl,
      mimeType: opt.mimeType,
      size: opt.size,
      originalSize: opt.originalSize,
      width: opt.width,
      height: opt.height,
    };
  }

  const audioProbe = await probeMediaFile(targetPath);
  return {
    url: rawUrl,
    mimeType: verified.mime,
    size: assembledBytes,
    durationSec: audioProbe.durationSec ? Math.round(audioProbe.durationSec) : undefined,
  };
}

export function abortResumableUploadForUser(uploadId: string, userId: string): boolean {
  const sessionDir = getSafeSessionDir(uploadId);
  if (!sessionDir || !fs.existsSync(sessionDir)) return false;
  const meta = readSessionMeta(sessionDir);
  if (!meta || meta.userId !== userId) return false;
  fs.rmSync(sessionDir, { recursive: true, force: true });
  return true;
}
