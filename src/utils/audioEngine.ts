import type { MusicProduct } from '../types';

type ProgressCallback = (progress: number, elapsedSec: number, durationSec: number) => void;
type EndCallback = () => void;
type ErrorCallback = (message?: string) => void;

const MEDIA_VOLUME_KEY = 'slb_media_volume_v1';
const MEDIA_MUTED_KEY = 'slb_media_muted_v1';

export function getPreferredMediaVolume(fallback = 0.8): number {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(MEDIA_VOLUME_KEY);
    if (raw === null) return fallback;
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1) {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return fallback;
}

export function setPreferredMediaVolume(vol: number) {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(vol) ? vol : 0.8));
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MEDIA_VOLUME_KEY, String(clamped));
  } catch {
    // ignore storage errors
  }
}

export function getPreferredMediaMuted(fallback = false): boolean {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(MEDIA_MUTED_KEY);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  } catch {
    // ignore storage errors
  }
  return fallback;
}

export function setPreferredMediaMuted(muted: boolean) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MEDIA_MUTED_KEY, muted ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

class StudioAudioEngine {
  private htmlAudio: HTMLAudioElement | null = null;
  private isPlaying = false;
  private currentProductId: string | null = null;
  private volume = getPreferredMediaVolume(0.8);
  private muted = getPreferredMediaMuted(false);
  private onProgressCb: ProgressCallback | null = null;
  private onEndCb: EndCallback | null = null;
  private onErrorCb: ErrorCallback | null = null;

  public getVolume(): number {
    return this.volume;
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    setPreferredMediaVolume(this.volume);
    if (this.volume > 0 && this.muted) {
      this.muted = false;
      setPreferredMediaMuted(false);
    }
    if (this.htmlAudio) {
      this.htmlAudio.volume = this.volume;
      this.htmlAudio.muted = this.muted;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    setPreferredMediaMuted(muted);
    if (this.htmlAudio) {
      this.htmlAudio.muted = muted;
    }
  }

  private emitProgress() {
    if (!this.htmlAudio || !this.onProgressCb) return;
    const rawDur = this.htmlAudio.duration;
    const dur = Number.isFinite(rawDur) && rawDur > 0 ? rawDur : 0;
    const current = Number.isFinite(this.htmlAudio.currentTime)
      ? this.htmlAudio.currentTime
      : 0;
    const pct = dur > 0 ? Math.min(100, Math.max(0, (current / dur) * 100)) : 0;
    this.onProgressCb(pct, current, dur);
  }

  public playProductPreview(
    product: MusicProduct,
    onProgress: ProgressCallback,
    onEnd: EndCallback,
    onError?: ErrorCallback
  ): boolean {
    if (!product.audioDemoUrl) {
      return false;
    }

    // Resume seamlessly if the exact same product is already loaded
    if (this.htmlAudio && this.currentProductId === product.id) {
      this.onProgressCb = onProgress;
      this.onEndCb = onEnd;
      this.onErrorCb = onError || null;
      return this.resume();
    }

    this.stop();

    this.currentProductId = product.id;
    this.isPlaying = true;
    this.onProgressCb = onProgress;
    this.onEndCb = onEnd;
    this.onErrorCb = onError || null;

    const audio = new Audio();
    audio.preload = 'auto';
    audio.volume = this.volume;
    audio.muted = this.muted;
    audio.src = product.audioDemoUrl;
    this.htmlAudio = audio;

    audio.addEventListener('loadedmetadata', () => {
      if (this.htmlAudio !== audio) return;
      this.emitProgress();
    });

    audio.addEventListener('durationchange', () => {
      if (this.htmlAudio !== audio) return;
      this.emitProgress();
    });

    audio.addEventListener('timeupdate', () => {
      if (this.htmlAudio !== audio) return;
      this.emitProgress();
    });

    audio.addEventListener('ended', () => {
      if (this.htmlAudio !== audio) return;
      this.isPlaying = false;
      const endCb = this.onEndCb;
      if (this.htmlAudio) {
        this.htmlAudio.currentTime = 0;
      }
      if (endCb) endCb();
    });

    let retriedNetwork = false;
    audio.addEventListener('error', () => {
      if (this.htmlAudio !== audio) return;
      const errCode = audio.error?.code;
      if (errCode === 1) {
        // MEDIA_ERR_ABORTED during track switch/stop
        return;
      }
      if (errCode === 2 && !retriedNetwork) {
        retriedNetwork = true;
        window.setTimeout(() => {
          if (this.htmlAudio !== audio) return;
          audio.load();
          if (this.isPlaying) {
            audio.play().catch(() => {});
          }
        }, 450);
        return;
      }
      const errCb = this.onErrorCb;
      const reason =
        errCode === 2
          ? 'Error de red al cargar el audio de este producto.'
          : errCode === 3
          ? 'Error al decodificar el archivo de audio.'
          : errCode === 4
          ? 'Formato de audio no compatible con este navegador.'
          : 'No fue posible cargar el archivo de audio de este producto.';
      this.stop();
      if (errCb) {
        errCb(reason);
      }
    });

    audio.play().catch((err) => {
      if (this.htmlAudio !== audio) return;
      if (err && typeof err === 'object' && 'name' in err && err.name === 'AbortError') {
        return;
      }
      const errCb = this.onErrorCb;
      this.stop();
      if (errCb) {
        errCb('No fue posible iniciar la reproducción del audio.');
      }
    });

    return true;
  }

  public pause() {
    this.isPlaying = false;
    if (this.htmlAudio && !this.htmlAudio.paused) {
      this.htmlAudio.pause();
    }
  }

  public resume(): boolean {
    if (!this.htmlAudio || !this.currentProductId) return false;
    this.htmlAudio.volume = this.volume;
    this.htmlAudio.muted = this.muted;
    this.isPlaying = true;
    this.htmlAudio.play().catch(() => {
      this.isPlaying = false;
      if (this.onErrorCb) {
        this.onErrorCb('No fue posible reanudar el audio.');
      }
    });
    return true;
  }

  public seekTo(seconds: number) {
    if (!this.htmlAudio || !Number.isFinite(seconds)) return;
    const dur = Number.isFinite(this.htmlAudio.duration) ? this.htmlAudio.duration : 0;
    const clamped =
      dur > 0 ? Math.max(0, Math.min(dur, seconds)) : Math.max(0, seconds);
    this.htmlAudio.currentTime = clamped;
    this.emitProgress();
  }

  public skipBy(deltaSeconds: number) {
    if (!this.htmlAudio) return;
    this.seekTo((this.htmlAudio.currentTime || 0) + deltaSeconds);
  }

  public stop() {
    this.isPlaying = false;
    this.currentProductId = null;
    this.onProgressCb = null;
    this.onEndCb = null;
    this.onErrorCb = null;
    if (this.htmlAudio) {
      this.htmlAudio.pause();
      this.htmlAudio.removeAttribute('src');
      this.htmlAudio.load();
      this.htmlAudio = null;
    }
  }

  public getCurrentProductId() {
    return this.currentProductId;
  }

  public getIsPlaying() {
    return this.isPlaying;
  }
}

export const audioEngine = new StudioAudioEngine();
