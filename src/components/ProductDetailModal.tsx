import React from 'react';
import { CheckCircle2, Clock, FileCheck2, Pause, Play, Plus, X } from 'lucide-react';
import { MusicProduct } from '../types';
import { formatMoney } from '../utils/formatters';
import { ArtistBadge } from './ArtistBadge';

interface ProductDetailModalProps {
  product: MusicProduct | null;
  isPlaying: boolean;
  onClose: () => void;
  onTogglePlay: (product: MusicProduct) => void;
  onAddToCart: (product: MusicProduct) => void;
  onSelectProducer?: (producerId: string, isOwner: boolean) => void;
}

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  product,
  isPlaying,
  onClose,
  onTogglePlay,
  onAddToCart,
  onSelectProducer,
}) => {
  if (!product) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-modal-title"
    >
      <div className="relative w-full max-w-3xl overflow-hidden rounded-2xl border border-white/10 bg-[#111118] shadow-2xl max-h-[90vh] overflow-y-auto">
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar detalle del producto"
          className="absolute right-4 top-4 z-10 inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-[#09090D]/80 text-[#CBD5E1] hover:text-white cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="grid grid-cols-1 md:grid-cols-12">
          {/* Left Cover & Audio Trigger */}
          <div className="md:col-span-5 bg-[#0D0D13] p-6 flex flex-col justify-between gap-5 border-b md:border-b-0 md:border-r border-white/[0.08]">
            <div className="space-y-4">
              <div className="aspect-[4/3] w-full overflow-hidden rounded-xl border border-white/10 bg-[#171722]">
                <img
                  src={product.coverUrl}
                  alt={product.title}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </div>

              <button
                type="button"
                disabled={!product.audioDemoUrl}
                onClick={() => onTogglePlay(product)}
                className={`w-full inline-flex h-11 items-center justify-center gap-2 rounded-lg border text-sm font-medium transition-colors ${
                  !product.audioDemoUrl
                    ? 'border-white/10 bg-[#14141E] text-[#94A3B8] cursor-not-allowed'
                    : 'border-[#7C3AED]/50 bg-[#7C3AED]/15 text-white hover:bg-[#7C3AED]/30 cursor-pointer'
                }`}
              >
                {!product.audioDemoUrl ? (
                  <span>Sin vista previa de audio cargada</span>
                ) : isPlaying ? (
                  <>
                    <Pause className="h-4 w-4" />
                    <span>Pausar vista previa</span>
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4 fill-current" />
                    <span>Escuchar vista previa ({product.durationLabel})</span>
                  </>
                )}
              </button>
            </div>

            <div className="space-y-2 pt-3 border-t border-white/[0.06] text-xs text-[#94A3B8]">
              <div className="flex justify-between gap-2">
                <span>Productor</span>
                {onSelectProducer ? (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onSelectProducer(product.producerId, product.isOwnerProduct);
                    }}
                    className="text-white font-medium hover:text-[#A78BFA] underline-offset-4 hover:underline cursor-pointer text-right inline-flex items-center gap-1.5"
                  >
                    <span>{product.producerName}</span>
                    <ArtistBadge vendor={product} />
                  </button>
                ) : (
                  <span className="text-white font-medium inline-flex items-center gap-1.5">
                    <span>{product.producerName}</span>
                    <ArtistBadge vendor={product} />
                  </span>
                )}
              </div>
              <div className="flex justify-between">
                <span>Género</span>
                <span className="text-white">{product.genre}</span>
              </div>
              <div className="flex justify-between">
                <span>Moneda</span>
                <span className="font-mono text-white">{product.currency}</span>
              </div>
              {product.bpm && (
                <div className="flex justify-between">
                  <span>Tempo</span>
                  <span className="font-mono text-white tabular-nums">{product.bpm} BPM</span>
                </div>
              )}
              {product.keySignature && (
                <div className="flex justify-between">
                  <span>Tonalidad</span>
                  <span className="text-white">{product.keySignature}</span>
                </div>
              )}
            </div>
          </div>

          {/* Right Info & Deliverables */}
          <div className="md:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <p className="text-xs font-medium text-[#60A5FA]">{product.category}</p>
              <h2
                id="product-modal-title"
                className="font-display text-2xl font-semibold text-white pr-8"
              >
                {product.title}
              </h2>

              <p className="text-sm leading-relaxed text-[#CBD5E1]">
                {product.description}
              </p>

              {product.lyricExcerpt && (
                <div className="rounded-xl border border-white/[0.08] bg-[#161621] p-4">
                  <p className="text-xs font-medium text-[#94A3B8] mb-1.5">
                    Fragmento de letra incluida
                  </p>
                  <p className="text-sm italic text-[#E2E8F0] leading-relaxed">
                    “{product.lyricExcerpt}”
                  </p>
                </div>
              )}

              {(product.estimatedDeliveryDays || product.serviceConditions) && (
                <div className="rounded-xl border border-[#60A5FA]/20 bg-[#121826] p-4 space-y-2">
                  {product.estimatedDeliveryDays && (
                    <p className="flex items-center gap-2 text-xs font-medium text-[#93C5FD]">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        Tiempo estimado de entrega: {product.estimatedDeliveryDays} días
                      </span>
                    </p>
                  )}
                  {product.serviceConditions && (
                    <p className="text-xs text-[#CBD5E1] leading-relaxed">
                      Condiciones: {product.serviceConditions}
                    </p>
                  )}
                </div>
              )}

              <div className="space-y-2.5 pt-2">
                <h3 className="text-sm font-semibold text-white">
                  ¿Qué incluye esta compra?
                </h3>
                <ul className="space-y-2">
                  {product.deliverables.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2.5 text-sm text-[#CBD5E1]"
                    >
                      <CheckCircle2
                        className="h-4 w-4 text-[#60A5FA] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex items-center gap-2 text-xs text-[#94A3B8] pt-1">
                <FileCheck2 className="h-4 w-4 text-[#8B5CF6]" aria-hidden="true" />
                <span>
                  {product.hasDigitalFile
                    ? `Archivo digital protegido cargado (${product.digitalFileName})`
                    : 'Entrega digital protegida sujeta a carga de archivo por el vendedor.'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-5 border-t border-white/[0.08]">
              <div>
                <span className="block text-xs text-[#94A3B8]">
                  Valor total ({product.currency})
                </span>
                <span className="font-mono text-2xl font-semibold text-white tabular-nums">
                  {formatMoney(product.price, product.currency)}
                </span>
              </div>

              <button
                type="button"
                onClick={() => {
                  onAddToCart(product);
                  onClose();
                }}
                className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#7C3AED] px-6 text-sm font-medium text-white hover:bg-[#6D28D9] transition-colors cursor-pointer"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Agregar al carrito</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
