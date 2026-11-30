import type { MusicProduct } from '../types';

type ProgressCallback = (progress: number, elapsedSec: number, durationSec: number) => void;
type EndCallback = () => void;
type ErrorCallback = () => void;

class StudioAudioEngine {
  private htmlAudio: HTMLAudioElement | null = null;
  private isPlaying = false;
  private currentProductId: string | null = null;
  private volume = 0.72;
  private onEndCb: EndCallback | null = null;

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.htmlAudio) {
      this.htmlAudio.volume = this.volume;
    }
  }

  public playProductPreview(
    product: MusicProduct,
    onProgress: ProgressCallback,
    onEnd: EndCallback,
    onError?: ErrorCallback
  ): boolean {
    this.stop();

    if (!product.audioDemoUrl) {
      return false;
    }

    this.currentProductId = product.id;
    this.isPlaying = true;
    this.onEndCb = onEnd;

    const audio = new Audio(product.audioDemoUrl);
    audio.volume = this.volume;
    this.htmlAudio = audio;

    audio.addEventListener('timeupdate', () => {
      if (!this.isPlaying || !this.htmlAudio) return;
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 30;
      const pct = (audio.currentTime / dur) * 100;
      onProgress(pct, audio.currentTime, dur);
    });

    audio.addEventListener('ended', () => {
      const endCb = this.onEndCb;
      this.stop();
      if (endCb) endCb();
    });

    audio.addEventListener('error', () => {
      this.stop();
      if (onError) onError();
    });

    audio.play().catch(() => {
      this.stop();
      if (onError) onError();
    });

    return true;
  }

  public stop() {
    this.isPlaying = false;
    this.currentProductId = null;
    if (this.htmlAudio) {
      this.htmlAudio.pause();
      this.htmlAudio.src = '';
      this.htmlAudio = null;
    }
  }

  public getCurrentProductId() {
    return this.currentProductId;
  }
}

export const audioEngine = new StudioAudioEngine();
