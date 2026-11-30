import React from 'react';
import { Pause, Play, Plus, Volume2, X } from 'lucide-react';
import { MusicProduct } from '../types';
import { formatMoney, formatTimeSeconds } from '../utils/formatters';

interface AudioPlayerBarProps {
  product: MusicProduct | null;
  isPlaying: boolean;
  progress: number;
  elapsedSec: number;
  durationSec: number;
  volume: number;
  onTogglePlay: () => void;
  onStop: () => void;
  onVolumeChange: (vol: number) => void;
  onAddToCart: (product: MusicProduct) => void;
}

export const AudioPlayerBar: React.FC<AudioPlayerBarProps> = ({
  product,
  isPlaying,
  progress,
  elapsedSec,
  durationSec,
  volume,
  onTogglePlay,
  onStop,
  onVolumeChange,
  onAddToCart,
}) => {
  if (!product) return null;

  return (
    <aside
      aria-label="Reproductor de vista previa"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#0D0D14]/95 backdrop-blur-md"
    >
      <div className="h-1 w-full bg-[#1C1C28]">
        <div
          className="h-full bg-gradient-to-r from-[#60A5FA] to-[#7C3AED] transition-all duration-100"
          style={{ width: `${Math.min(100, progress)}%` }}
        />
      </div>

      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 py-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={product.coverUrl}
            alt={product.title}
            referrerPolicy="no-referrer"
            className="h-10 w-10 rounded-md object-cover border border-white/10 shrink-0"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-white">
              {product.title}
            </p>
            <p className="truncate text-xs text-[#94A3B8]">
              {product.producerName}
              {product.bpm ? ` · ${product.bpm} BPM` : ''}
              {product.keySignature ? ` · ${product.keySignature}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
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

          <span className="hidden sm:inline font-mono text-xs text-[#CBD5E1] tabular-nums">
            {formatTimeSeconds(elapsedSec)} / {formatTimeSeconds(durationSec)}
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="hidden md:flex items-center gap-2">
            <Volume2 className="h-4 w-4 text-[#94A3B8]" aria-hidden="true" />
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={volume}
              onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
              aria-label="Volumen de vista previa"
              className="w-20 accent-[#7C3AED] cursor-pointer"
            />
          </div>

          <button
            type="button"
            onClick={() => onAddToCart(product)}
            className="hidden sm:inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-[#151521] px-3 text-xs font-medium text-white hover:border-[#7C3AED]/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
