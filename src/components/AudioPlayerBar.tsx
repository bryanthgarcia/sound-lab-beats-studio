import React from 'react';
import {
  Pause,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { MusicProduct } from '../types';
import { formatMoney, formatTimeSeconds } from '../utils/formatters';

interface AudioPlayerBarProps {
  product: MusicProduct | null;
  isPlaying: boolean;
  progress: number;
  elapsedSec: number;
  durationSec: number;
  volume: number;
  isMuted?: boolean;
  onTogglePlay: () => void;
  onStop: () => void;
  onSeek?: (seconds: number) => void;
  onSkip?: (deltaSeconds: number) => void;
  onVolumeChange: (vol: number) => void;
  onToggleMute?: () => void;
  onAddToCart: (product: MusicProduct) => void;
}

export const AudioPlayerBar: React.FC<AudioPlayerBarProps> = ({
  product,
  isPlaying,
  progress,
  elapsedSec,
  durationSec,
  volume,
  isMuted = false,
  onTogglePlay,
  onStop,
  onSeek,
  onSkip,
  onVolumeChange,
  onToggleMute,
  onAddToCart,
}) => {
  if (!product) return null;

  const effectiveDuration = durationSec > 0 ? durationSec : 0;

  return (
    <aside
      aria-label="Reproductor de vista previa"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#0D0D14]/95 backdrop-blur-md shadow-2xl"
    >
      {/* Interactive Full-Width Seek Progress Scrubber */}
      <div className="relative h-2.5 w-full bg-[#1C1C28] group cursor-pointer">
        <div
          className="h-full bg-gradient-to-r from-[#60A5FA] to-[#7C3AED] transition-all duration-100 pointer-events-none"
          style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
        />
        {effectiveDuration > 0 && onSeek && (
          <input
            type="range"
            min={0}
            max={effectiveDuration}
            step={0.1}
            value={Math.min(effectiveDuration, elapsedSec)}
            onChange={(e) => onSeek(parseFloat(e.target.value))}
            aria-label="Adelantar o retroceder vista previa"
            className="absolute inset-0 h-full w-full opacity-0 cursor-pointer"
          />
        )}
      </div>

      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 sm:gap-4 px-3 sm:px-6 py-2.5">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 sm:flex-initial">
          <img
            src={product.coverUrl}
            alt={product.title}
            referrerPolicy="no-referrer"
            className="h-10 w-10 rounded-md object-cover border border-white/10 shrink-0"
          />
          <div className="min-w-0">
            <p className="truncate text-xs sm:text-sm font-semibold text-white">
              {product.title}
            </p>
            <p className="truncate text-[11px] sm:text-xs text-[#94A3B8]">
              {product.producerName}
              {product.bpm ? ` · ${product.bpm} BPM` : ''}
              {product.keySignature ? ` · ${product.keySignature}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {onSkip && (
            <button
              type="button"
              onClick={() => onSkip(-10)}
              aria-label="Retroceder 10 segundos"
              title="-10s"
              className="hidden sm:inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#151521] text-[#CBD5E1] hover:text-white hover:border-[#7C3AED]/60 transition-colors cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pausar vista previa' : 'Reanudar vista previa'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#7C3AED] text-white hover:bg-[#6D28D9] transition-colors cursor-pointer"
          >
            {isPlaying ? (
              <Pause className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4 fill-current ml-0.5" aria-hidden="true" />
            )}
          </button>

          {onSkip && (
            <button
              type="button"
              onClick={() => onSkip(10)}
              aria-label="Adelantar 10 segundos"
              title="+10s"
              className="hidden sm:inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#151521] text-[#CBD5E1] hover:text-white hover:border-[#7C3AED]/60 transition-colors cursor-pointer"
            >
              <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}

          <span className="font-mono text-[11px] sm:text-xs text-[#CBD5E1] tabular-nums whitespace-nowrap">
            {formatTimeSeconds(elapsedSec)}
            {effectiveDuration > 0
              ? ` / ${formatTimeSeconds(effectiveDuration)}`
              : product.durationLabel
              ? ` / ${product.durationLabel}`
              : ''}
          </span>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <div className="flex items-center gap-1.5">
            {onToggleMute ? (
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={isMuted || volume === 0 ? 'Activar sonido' : 'Silenciar audio'}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#CBD5E1] hover:bg-white/5 hover:text-white cursor-pointer"
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="h-4 w-4 text-amber-300" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-4 w-4 text-white" aria-hidden="true" />
                )}
              </button>
            ) : (
              <Volume2 className="h-4 w-4 text-[#94A3B8]" aria-hidden="true" />
            )}
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={isMuted ? 0 : volume}
              onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
              aria-label="Volumen de vista previa"
              className="w-16 sm:w-24 accent-[#7C3AED] cursor-pointer"
            />
          </div>

          <button
            type="button"
            onClick={() => onAddToCart(product)}
            className="hidden md:inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-[#151521] px-3 text-xs font-medium text-white hover:border-[#7C3AED]/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5 text-[#A78BFA]" aria-hidden="true" />
            <span className="font-mono tabular-nums">
              {formatMoney(product.price, product.currency)}
            </span>
          </button>

          <button
            type="button"
            onClick={onStop}
            aria-label="Cerrar reproductor"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#94A3B8] hover:bg-white/5 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </aside>
  );
};
