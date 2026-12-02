import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { FEED_MEDIA_DIR, getDb, saveDb } from './store.ts';
import { safePathInside } from './security.ts';

const execFileAsync = promisify(execFile);

export const MAX_FEED_VIDEO_DURATION_SEC = 300; // 5 minutes
export const MAX_FEED_VIDEO_PROBE_GRACE_SEC = 305; // 5s container timestamp rounding tolerance

export interface MediaProbeInfo {
  durationSec?: number;
  width?: number;
  height?: number;
  videoCodec?: string;
  videoLevel?: number;
  frameRate?: number;
  pixFmt?: string;
  audioCodec?: string;
  audioChannels?: number;
  audioSampleRate?: number;
  formatName?: string;
  bitRate?: number;
}

export interface OptimizedImageResult {
  url: string;
  originalUrl: string;
  optimizedUrl?: string;
  mimeType: string;
  size: number;
  originalSize: number;
  width?: number;
  height?: number;
}

export interface VideoOptimizationJob {
  jobId: string;
  rawMediaUrl: string;
  rawFilePath: string;
  finalMediaUrl?: string;
  posterUrl?: string;
  postId?: string;
  status: 'processing' | 'ready' | 'failed';
  progress: number;
  stage: string;
  durationSec?: number;
  width?: number;
  height?: number;
  originalSizeBytes: number;
  optimizedSizeBytes?: number;
  error?: string;
  createdAt: number;
  updatedAt: number;
}

const jobsByMediaUrl = new Map<string, VideoOptimizationJob>();
const jobsByPostId = new Map<string, VideoOptimizationJob>();
const pendingQueue: string[] = [];
let activeWorkers = 0;
const MAX_CONCURRENT_VIDEO_JOBS = 1;

function resolveMediaUrlToDiskPath(mediaUrl: string | undefined): string | null {
  if (!mediaUrl || !mediaUrl.startsWith('/api/feed/media/')) return null;
  const fileName = mediaUrl.slice('/api/feed/media/'.length);
  return safePathInside(FEED_MEDIA_DIR, fileName);
}

export async function probeMediaFile(filePath: string): Promise<MediaProbeInfo> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v',
        'quiet',
        '-print_format',
        'json',
        '-show_format',
        '-show_streams',
        filePath,
      ],
      { timeout: 25000, maxBuffer: 2 * 1024 * 1024 }
    );
    const parsed = JSON.parse(stdout || '{}') as {
      format?: { duration?: string; format_name?: string; bit_rate?: string };
      streams?: Array<{
        codec_type?: string;
        codec_name?: string;
        pix_fmt?: string;
        level?: number;
        r_frame_rate?: string;
        avg_frame_rate?: string;
        width?: number;
        height?: number;
        channels?: number;
        sample_rate?: string;
        duration?: string;
      }>;
    };

    const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
    const videoStream = streams.find((s) => s.codec_type === 'video');
    const audioStream = streams.find((s) => s.codec_type === 'audio');
    const rawDuration =
      Number(parsed.format?.duration) ||
      Number(videoStream?.duration) ||
      Number(audioStream?.duration) ||
      0;

    const parseFps = (raw?: string): number | undefined => {
      if (!raw || !raw.includes('/')) return undefined;
      const [numStr, denStr] = raw.split('/');
      const num = Number(numStr);
      const den = Number(denStr);
      if (Number.isFinite(num) && Number.isFinite(den) && den > 0 && num > 0) {
        return Math.round((num / den) * 100) / 100;
      }
      return undefined;
    };

    return {
      durationSec:
        Number.isFinite(rawDuration) && rawDuration > 0
          ? Math.round(rawDuration * 10) / 10
          : undefined,
      width: typeof videoStream?.width === 'number' ? videoStream.width : undefined,
      height: typeof videoStream?.height === 'number' ? videoStream.height : undefined,
      videoCodec: videoStream?.codec_name,
      videoLevel: typeof videoStream?.level === 'number' ? videoStream.level : undefined,
      frameRate: parseFps(videoStream?.avg_frame_rate) ?? parseFps(videoStream?.r_frame_rate),
      pixFmt: videoStream?.pix_fmt,
      audioCodec: audioStream?.codec_name,
      audioChannels: typeof audioStream?.channels === 'number' ? audioStream.channels : undefined,
      audioSampleRate: Number(audioStream?.sample_rate) || undefined,
      formatName: parsed.format?.format_name,
      bitRate: Number(parsed.format?.bit_rate) || undefined,
    };
  } catch {
    return {};
  }
}

/**
 * Preserves the exact original photograph on disk AND creates a crisp,
 * auto-oriented WebP display version at high quality (Q92, max 3840px)
 * so profile avatars, banners and post covers load fast without blurriness.
 */
export async function optimizeUploadedImage(
  originalFilePath: string,
  originalFileName: string,
  originalMime: string
): Promise<OptimizedImageResult> {
  const originalUrl = `/api/feed/media/${originalFileName}`;
  const origStat = fs.statSync(originalFilePath);
  const originalSize = origStat.size;

  const probe = await probeMediaFile(originalFilePath);
  const baseName = originalFileName.replace(/\.[^.]+$/, '');
  const optFileName = `${baseName}_opt.webp`;
  const optPath = safePathInside(FEED_MEDIA_DIR, optFileName);

  if (!optPath) {
    return {
      url: originalUrl,
      originalUrl,
      mimeType: originalMime,
      size: originalSize,
      originalSize,
      width: probe.width,
      height: probe.height,
    };
  }

  try {
    // Use ImageMagick convert with high quality, auto-orient & clean resampling
    // Only scales down if strictly larger than 4K (3840px) to keep full sharpness on phones & 4K monitors
    await execFileAsync(
      'convert',
      [
        `${originalFilePath}[0]`,
        '-auto-orient',
        '-strip',
        '-resize',
        '3840x3840>',
        '-quality',
        '92',
        '-define',
        'webp:method=4',
        optPath,
      ],
      { timeout: 45000 }
    );

    if (fs.existsSync(optPath)) {
      const optStat = fs.statSync(optPath);
      // Keep original if WebP ended up larger than a compact original (e.g. already-optimized WebP/PNG)
      if (optStat.size > 0 && optStat.size < originalSize * 0.96) {
        const optProbe = await probeMediaFile(optPath);
        return {
          url: `/api/feed/media/${optFileName}`,
          originalUrl,
          optimizedUrl: `/api/feed/media/${optFileName}`,
          mimeType: 'image/webp',
          size: optStat.size,
          originalSize,
          width: optProbe.width ?? probe.width,
          height: optProbe.height ?? probe.height,
        };
      }
      // Remove redundant companion file if original is already leaner
      try {
        fs.unlinkSync(optPath);
      } catch {
        // ignore
      }
    }
  } catch {
    if (fs.existsSync(optPath)) {
      try {
        fs.unlinkSync(optPath);
      } catch {
        // ignore
      }
    }
  }

  return {
    url: originalUrl,
    originalUrl,
    mimeType: originalMime,
    size: originalSize,
    originalSize,
    width: probe.width,
    height: probe.height,
  };
}

function getTargetVideoDimensionsFilter(): string {
  // Adaptive smart cap up to 1080p HD (1920px max longest side) while preserving aspect ratio
  // and guaranteeing even width & height required by H.264 yuv420p.
  return "scale='min(1920,iw)':'min(1920,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2";
}

function updatePostInStoreFromJob(job: VideoOptimizationJob) {
  const db = getDb();
  if (!Array.isArray(db.feedPosts)) return;

  let changed = false;
  let oldRawFileToDelete: string | null = null;

  for (const post of db.feedPosts) {
    const matchesPost =
      (job.postId && post.id === job.postId) ||
      post.mediaUrl === job.rawMediaUrl ||
      (job.finalMediaUrl && post.mediaUrl === job.finalMediaUrl);

    if (!matchesPost) continue;

    if (job.status === 'ready' && job.finalMediaUrl) {
      if (post.mediaUrl === job.rawMediaUrl && job.rawMediaUrl !== job.finalMediaUrl) {
        oldRawFileToDelete = job.rawMediaUrl;
      }
      post.mediaUrl = job.finalMediaUrl;
      if (!post.coverUrl && job.posterUrl) {
        post.coverUrl = job.posterUrl;
      }
      post.processingStatus = 'ready';
      post.processingProgress = 100;
      post.processingStage = 'Listo en MP4 H.264 / AAC';
      if (job.durationSec && !post.durationSec) {
        post.durationSec = Math.round(job.durationSec);
      }
      if (job.width) post.videoWidth = job.width;
      if (job.height) post.videoHeight = job.height;
      post.originalSizeBytes = job.originalSizeBytes;
      if (job.optimizedSizeBytes) post.optimizedSizeBytes = job.optimizedSizeBytes;
      changed = true;
    } else if (job.status === 'ready') {
      post.processingStatus = 'ready';
      post.processingProgress = 100;
      post.processingStage = 'Listo';
      if (!post.coverUrl && job.posterUrl) post.coverUrl = job.posterUrl;
      changed = true;
    } else if (job.status === 'failed') {
      // Fallback: if raw file is still playable on disk, mark ready instead of hiding the post
      const rawExists = fs.existsSync(job.rawFilePath);
      post.processingStatus = rawExists ? 'ready' : 'failed';
      post.processingProgress = rawExists ? 100 : 0;
      post.processingStage = rawExists ? 'Archivo original listo' : job.error || 'Error al procesar';
      changed = true;
    }
  }

  if (changed) {
    saveDb(db);
    if (oldRawFileToDelete) {
      const stillReferenced = db.feedPosts.some(
        (p) => p.mediaUrl === oldRawFileToDelete || p.coverUrl === oldRawFileToDelete
      );
      if (!stillReferenced) {
        const rawDisk = resolveMediaUrlToDiskPath(oldRawFileToDelete);
        if (rawDisk && fs.existsSync(rawDisk)) {
          try {
            fs.unlinkSync(rawDisk);
          } catch {
            // ignore
          }
        }
      }
    }
  }
}

async function generateVideoPoster(inputPath: string): Promise<string | undefined> {
  const posterName = `slb_poster_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.jpg`;
  const posterPath = safePathInside(FEED_MEDIA_DIR, posterName);
  if (!posterPath) return undefined;

  try {
    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-ss',
        '00:00:00.400',
        '-i',
        inputPath,
        '-vframes',
        '1',
        '-vf',
        "scale='min(1280,iw)':-2",
        '-q:v',
        '2',
        posterPath,
      ],
      { timeout: 25000 }
    );
    if (fs.existsSync(posterPath) && fs.statSync(posterPath).size > 512) {
      return `/api/feed/media/${posterName}`;
    }
  } catch {
    // Fallback to frame 0 for ultra-short videos (<0.4s)
    try {
      await execFileAsync(
        'ffmpeg',
        ['-y', '-i', inputPath, '-vframes', '1', '-q:v', '2', posterPath],
        { timeout: 20000 }
      );
      if (fs.existsSync(posterPath) && fs.statSync(posterPath).size > 512) {
        return `/api/feed/media/${posterName}`;
      }
    } catch {
      // ignore
    }
  }

  if (fs.existsSync(posterPath)) {
    try {
      fs.unlinkSync(posterPath);
    } catch {
      // ignore
    }
  }
  return undefined;
}

function isCompliantWebMp4(probe: MediaProbeInfo, filePath: string): boolean {
  const isMp4Ext = path.extname(filePath).toLowerCase() === '.mp4';
  const isH264 = (probe.videoCodec || '').toLowerCase() === 'h264';
  const isYuv420p = (probe.pixFmt || '').toLowerCase() === 'yuv420p';
  const dimsOk =
    typeof probe.width === 'number' &&
    typeof probe.height === 'number' &&
    probe.width > 0 &&
    probe.height > 0 &&
    probe.width <= 1920 &&
    probe.height <= 1920;
  const audioOk = !probe.audioCodec || probe.audioCodec.toLowerCase() === 'aac';
  const bitRateOk = !probe.bitRate || probe.bitRate <= 14_000_000;
  return isMp4Ext && isH264 && isYuv420p && dimsOk && audioOk && bitRateOk;
}

async function spawnFfmpegWithProgress(
  args: string[],
  durationUs: number,
  job: VideoOptimizationJob
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stderrTail = '';
    let killedByTimeout = false;

    const killTimer = setTimeout(() => {
      killedByTimeout = true;
      child.kill('SIGKILL');
    }, 15 * 60 * 1000);

    child.stdout.on('data', (chunk: Buffer) => {
      const lines = chunk.toString('utf8').split(/\r?\n/);
      for (const line of lines) {
        if (line.startsWith('out_time_us=')) {
          const outUs = Number(line.slice('out_time_us='.length));
          if (Number.isFinite(outUs) && outUs > 0) {
            const pct = Math.min(96, Math.max(15, Math.round(15 + (outUs / durationUs) * 81)));
            job.progress = pct;
            job.updatedAt = Date.now();
          }
        }
      }
    });

    child.stderr.on('data', (chunk: Buffer) => {
      stderrTail = (stderrTail + chunk.toString('utf8')).slice(-2000);
    });

    child.on('error', (err) => {
      clearTimeout(killTimer);
      reject(err);
    });

    child.on('close', (code) => {
      clearTimeout(killTimer);
      if (killedByTimeout) {
        reject(new Error('Tiempo máximo de procesamiento superado para este video.'));
        return;
      }
      if (code !== 0) {
        reject(new Error(`Error en transcodificación FFmpeg (código ${code}): ${stderrTail.slice(-240)}`));
        return;
      }
      resolve();
    });
  });
}

async function runFfmpegTranscode(job: VideoOptimizationJob): Promise<void> {
  const inputPath = job.rawFilePath;
  if (!fs.existsSync(inputPath)) {
    throw new Error('Archivo de video origen no encontrado en disco.');
  }

  job.stage = 'Analizando video...';
  job.progress = 5;
  job.updatedAt = Date.now();

  const probe = await probeMediaFile(inputPath);
  job.durationSec = probe.durationSec ?? job.durationSec;
  job.width = probe.width;
  job.height = probe.height;

  // Generate poster thumbnail cleanly
  job.stage = 'Extrayendo portada HD...';
  job.progress = 10;
  job.updatedAt = Date.now();
  const posterUrl = await generateVideoPoster(inputPath);
  if (posterUrl) job.posterUrl = posterUrl;

  const outFileName = `slb_video_opt_${Date.now()}_${crypto.randomBytes(5).toString('hex')}.mp4`;
  const tmpOutPath = safePathInside(FEED_MEDIA_DIR, `.${outFileName}.tmp.mp4`);
  const finalOutPath = safePathInside(FEED_MEDIA_DIR, outFileName);
  if (!tmpOutPath || !finalOutPath) {
    throw new Error('Ruta de salida de video inválida.');
  }

  const durationUs = (job.durationSec && job.durationSec > 0 ? job.durationSec : 15) * 1_000_000;
  const inputHasAudio = Boolean(probe.audioCodec);

  // Fast lossless remux (+faststart) if already compliant H.264 + AAC MP4 <= 1080p
  let remuxedOk = false;
  if (isCompliantWebMp4(probe, inputPath)) {
    job.stage = 'Alineando MP4 (+faststart) en calidad original...';
    job.progress = 35;
    job.updatedAt = Date.now();
    try {
      const remuxArgs = [
        '-y',
        '-i',
        inputPath,
        '-map',
        '0:v:0',
        '-map',
        '0:a:0?',
        '-c',
        'copy',
      ];
      if ((probe.videoLevel ?? 42) < 42 && (probe.frameRate ?? 30) > 31) {
        remuxArgs.push('-bsf:v', 'h264_metadata=level=4.2');
      }
      remuxArgs.push('-movflags', '+faststart', '-progress', 'pipe:1', '-nostats', tmpOutPath);
      await spawnFfmpegWithProgress(remuxArgs, durationUs, job);
      if (fs.existsSync(tmpOutPath) && fs.statSync(tmpOutPath).size > 0) {
        const remuxProbe = await probeMediaFile(tmpOutPath);
        if (remuxProbe.videoCodec && (!inputHasAudio || remuxProbe.audioCodec)) {
          remuxedOk = true;
        }
      }
    } catch {
      remuxedOk = false;
    }
    if (!remuxedOk && fs.existsSync(tmpOutPath)) {
      try {
        fs.unlinkSync(tmpOutPath);
      } catch {
        // ignore cleanup failure before transcode fallback
      }
    }
  }

  if (!remuxedOk) {
    job.stage = 'Optimizando a MP4 (H.264 + AAC)...';
    job.progress = 15;
    job.updatedAt = Date.now();

    const buildTranscodeArgs = (useAresampleFilter: boolean) => {
      const args = [
        '-y',
        '-i',
        inputPath,
        '-map',
        '0:v:0',
        '-map',
        '0:a:0?',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '21',
        '-profile:v',
        'high',
        '-level',
        '4.2',
        '-pix_fmt',
        'yuv420p',
        '-vf',
        getTargetVideoDimensionsFilter(),
      ];
      if (inputHasAudio) {
        if (useAresampleFilter) {
          args.push('-af', 'aresample=async=1:first_pts=0');
        }
        args.push('-c:a', 'aac', '-b:a', '192k', '-ac', '2', '-ar', '48000');
      }
      args.push('-movflags', '+faststart', '-progress', 'pipe:1', '-nostats', tmpOutPath);
      return args;
    };

    try {
      await spawnFfmpegWithProgress(buildTranscodeArgs(true), durationUs, job);
      if (inputHasAudio && fs.existsSync(tmpOutPath)) {
        const checkProbe = await probeMediaFile(tmpOutPath);
        if (!checkProbe.audioCodec) {
          // Retry cleanly without audio timestamp filter so audio track is never dropped
          fs.unlinkSync(tmpOutPath);
          await spawnFfmpegWithProgress(buildTranscodeArgs(false), durationUs, job);
        }
      }
    } catch (err) {
      if (inputHasAudio) {
        if (fs.existsSync(tmpOutPath)) {
          try {
            fs.unlinkSync(tmpOutPath);
          } catch {
            // ignore
          }
        }
        await spawnFfmpegWithProgress(buildTranscodeArgs(false), durationUs, job);
      } else {
        throw err;
      }
    }
  }

  if (!fs.existsSync(tmpOutPath) || fs.statSync(tmpOutPath).size <= 0) {
    throw new Error('El video optimizado resultó vacío.');
  }

  const outStat = fs.statSync(tmpOutPath);
  const outProbe = await probeMediaFile(tmpOutPath);
  fs.renameSync(tmpOutPath, finalOutPath);

  job.finalMediaUrl = `/api/feed/media/${outFileName}`;
  job.optimizedSizeBytes = outStat.size;
  job.durationSec = outProbe.durationSec ?? job.durationSec;
  job.width = outProbe.width ?? job.width;
  job.height = outProbe.height ?? job.height;
  job.status = 'ready';
  job.progress = 100;
  job.stage = remuxedOk ? 'Listo en MP4 H.264 / AAC (calidad original)' : 'Listo en MP4 H.264 / AAC';
  job.updatedAt = Date.now();

  // Store final job lookup under final URL too
  jobsByMediaUrl.set(job.finalMediaUrl, job);
  updatePostInStoreFromJob(job);
}

function pumpQueue() {
  while (activeWorkers < MAX_CONCURRENT_VIDEO_JOBS && pendingQueue.length > 0) {
    const nextMediaUrl = pendingQueue.shift();
    if (!nextMediaUrl) continue;
    const job = jobsByMediaUrl.get(nextMediaUrl);
    if (!job || job.status !== 'processing') continue;

    activeWorkers += 1;
    runFfmpegTranscode(job)
      .catch((err) => {
        job.status = 'failed';
        job.error = err instanceof Error ? err.message : 'Error optimizando video.';
        job.stage = job.error;
        job.updatedAt = Date.now();
        updatePostInStoreFromJob(job);
      })
      .finally(() => {
        activeWorkers -= 1;
        pumpQueue();
      });
  }
}

export function enqueueVideoOptimization(params: {
  rawMediaUrl: string;
  rawFilePath: string;
  originalSizeBytes: number;
  durationSec?: number;
  width?: number;
  height?: number;
}): VideoOptimizationJob {
  const existing = jobsByMediaUrl.get(params.rawMediaUrl);
  if (existing) return existing;

  const job: VideoOptimizationJob = {
    jobId: `vjob_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    rawMediaUrl: params.rawMediaUrl,
    rawFilePath: params.rawFilePath,
    status: 'processing',
    progress: 2,
    stage: 'En cola de optimización MP4 (H.264 + AAC)...',
    durationSec: params.durationSec,
    width: params.width,
    height: params.height,
    originalSizeBytes: params.originalSizeBytes,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  jobsByMediaUrl.set(params.rawMediaUrl, job);
  pendingQueue.push(params.rawMediaUrl);
  pumpQueue();
  return job;
}

export function attachPostToOptimizationJob(postId: string, mediaUrl: string): VideoOptimizationJob | null {
  const job = jobsByMediaUrl.get(mediaUrl);
  if (!job) return null;
  job.postId = postId;
  jobsByPostId.set(postId, job);
  return job;
}

export function getVideoOptimizationJob(key: {
  postId?: string;
  mediaUrl?: string;
}): VideoOptimizationJob | null {
  if (key.postId) {
    const byPost = jobsByPostId.get(key.postId);
    if (byPost) return byPost;
  }
  if (key.mediaUrl) {
    return jobsByMediaUrl.get(key.mediaUrl) || null;
  }
  return null;
}

export function recoverStalledProcessingPosts() {
  const db = getDb();
  if (!Array.isArray(db.feedPosts)) return;
  let changed = false;

  for (const post of db.feedPosts) {
    if (post.mediaType !== 'video') continue;
    if (post.processingStatus !== 'processing') continue;

    const diskPath = resolveMediaUrlToDiskPath(post.mediaUrl);
    if (diskPath && fs.existsSync(diskPath)) {
      const stat = fs.statSync(diskPath);
      const job = enqueueVideoOptimization({
        rawMediaUrl: post.mediaUrl,
        rawFilePath: diskPath,
        originalSizeBytes: stat.size,
        durationSec: post.durationSec,
      });
      attachPostToOptimizationJob(post.id, post.mediaUrl);
      if (job.status === 'ready') {
        post.processingStatus = 'ready';
        post.processingProgress = 100;
        changed = true;
      }
    } else {
      post.processingStatus = 'failed';
      post.processingStage = 'Archivo de video no disponible.';
      changed = true;
    }
  }

  if (changed) saveDb(db);
}

/**
 * Non-destructive background integrity pass for existing published videos:
 * - Generates missing poster thumbnails if absent.
 * - Losslessly upgrades H.264 Level 4.1 -> 4.2 on high-FPS HD/square videos so strict
 *   mobile hardware decoders (Android MediaCodec / Safari iOS) never throw MEDIA_ERR_DECODE.
 */
export async function repairExistingReadyVideos(): Promise<void> {
  const db = getDb();
  if (!Array.isArray(db.feedPosts)) return;

  for (const post of db.feedPosts) {
    if (post.mediaType !== 'video' || post.processingStatus !== 'ready') continue;
    const diskPath = resolveMediaUrlToDiskPath(post.mediaUrl);
    if (!diskPath || !fs.existsSync(diskPath)) continue;

    try {
      if (!post.coverUrl) {
        const generatedPoster = await generateVideoPoster(diskPath);
        if (generatedPoster) {
          const latestDb = getDb();
          const target = latestDb.feedPosts?.find((p) => p.id === post.id);
          if (target && !target.coverUrl) {
            target.coverUrl = generatedPoster;
            saveDb(latestDb);
          }
        }
      }

      const probe = await probeMediaFile(diskPath);
      const needsLevelUpgrade =
        (probe.videoCodec || '').toLowerCase() === 'h264' &&
        probe.videoLevel === 41 &&
        (probe.frameRate || 0) > 35 &&
        (probe.width || 0) * (probe.height || 0) >= 1_000_000;

      if (needsLevelUpgrade) {
        const tmpRepairPath = `${diskPath}.level42.tmp.mp4`;
        try {
          await execFileAsync(
            'ffmpeg',
            [
              '-y',
              '-i',
              diskPath,
              '-map',
              '0:v:0',
              '-map',
              '0:a:0?',
              '-c',
              'copy',
              '-bsf:v',
              'h264_metadata=level=4.2',
              '-movflags',
              '+faststart',
              tmpRepairPath,
            ],
            { timeout: 60000 }
          );

          if (fs.existsSync(tmpRepairPath) && fs.statSync(tmpRepairPath).size > 0) {
            const repairedProbe = await probeMediaFile(tmpRepairPath);
            const hadAudio = Boolean(probe.audioCodec);
            if (
              repairedProbe.videoCodec === 'h264' &&
              repairedProbe.videoLevel === 42 &&
              (!hadAudio || Boolean(repairedProbe.audioCodec))
            ) {
              const newSize = fs.statSync(tmpRepairPath).size;
              fs.renameSync(tmpRepairPath, diskPath);
              const latestDb = getDb();
              const target = latestDb.feedPosts?.find((p) => p.id === post.id);
              if (target) {
                target.optimizedSizeBytes = newSize;
                saveDb(latestDb);
              }
            } else {
              fs.unlinkSync(tmpRepairPath);
            }
          }
        } catch {
          if (fs.existsSync(tmpRepairPath)) {
            try {
              fs.unlinkSync(tmpRepairPath);
            } catch {
              // ignore cleanup failure
            }
          }
        }
      }
    } catch {
      // Never throw or mutate existing user posts on transient probe errors
    }
  }
}
