import React, { useState } from 'react';
import { Disc3, Pause, Play, Plus, Check } from 'lucide-react';
import type { CurrencyCode, MusicProduct } from '../types';
import { convertIndicativeAmount, formatMoney } from '../utils/formatters';
import { ArtistBadge } from './ArtistBadge';

interface ProductCardProps {
  product: MusicProduct;
  isPlaying: boolean;
  onTogglePlay: (product: MusicProduct) => void;
  onAddToCart: (product: MusicProduct) => void;
  onSelectProduct: (product: MusicProduct) => void;
  onSelectProducer?: (producerId: string, isOwner: boolean) => void;
  isInCart?: boolean;
  displayCurrency?: CurrencyCode | 'Native';
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  isPlaying,
  onTogglePlay,
  onAddToCart,
  onSelectProduct,
  onSelectProducer,
  isInCart = false,
  displayCurrency = 'Native',
}) => {
  const [imgError, setImgError] = useState(false);

  const metaParts: string[] = [product.genre];
  if (product.bpm) metaParts.push(`${product.bpm} BPM`);
  if (product.keySignature) metaParts.push(product.keySignature);
  if (product.estimatedDeliveryDays) {
    metaParts.push(`Entrega ${product.estimatedDeliveryDays} días`);
  }

  const showConverted =
    displayCurrency !== 'Native' && displayCurrency !== product.currency;
  const convertedAmount = showConverted
    ? convertIndicativeAmount(product.price, product.currency, displayCurrency)
    : null;

  return (
    <article className="group flex flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#111118] transition-transform duration-200 hover:-translate-y-0.5 hover:border-[#7C3AED]/45">
      {/* 4:3 Cover Art Container */}
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#171724]">
        {!imgError ? (
          <img
            src={product.coverUrl}
            alt={`Portada de ${product.title} por ${product.producerName}`}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            onClick={() => onSelectProduct(product)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03] cursor-pointer"
          />
        ) : (
          <div
            onClick={() => onSelectProduct(product)}
            className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#171726] via-[#12121B] to-[#0D1322] p-4 text-center cursor-pointer"
          >
            <Disc3 className="h-10 w-10 text-[#8B5CF6] mb-2" aria-hidden="true" />
            <span className="font-display text-sm font-semibold text-white">
              {product.title}
            </span>
          </div>
        )}

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#09090D]/90 via-[#09090D]/20 to-transparent"
        />

        <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onTogglePlay(product)}
            disabled={!product.audioDemoUrl}
            aria-label={
              !product.audioDemoUrl
                ? `${product.title} no tiene vista previa de audio`
                : isPlaying
                ? `Pausar vista previa de ${product.title}`
                : `Reproducir vista previa de ${product.title}`
            }
            className={`inline-flex h-10 items-center gap-2 rounded-lg px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6] ${
              !product.audioDemoUrl
                ? 'bg-[#09090D]/70 text-[#94A3B8] border border-white/10 cursor-not-allowed opacity-80'
                : isPlaying
                ? 'bg-[#7C3AED] text-white cursor-pointer'
                : 'bg-[#09090D]/85 text-white border border-white/15 hover:border-[#60A5FA]/60 cursor-pointer'
            }`}
          >
            {isPlaying ? (
              <>
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Pausar audio</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span>
                  {product.audioDemoUrl ? 'Reproducir audio' : 'Sin vista previa'}
                </span>
              </>
            )}
          </button>

          <span className="font-mono text-xs text-[#CBD5E1] tabular-nums bg-[#09090D]/75 px-2 py-1 rounded">
            {product.durationLabel}
          </span>
        </div>
      </div>

      {/* Product Information */}
      <div className="flex flex-1 flex-col justify-between p-5 space-y-4">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[#60A5FA]">{product.category}</span>
            {product.isOwnerProduct && (
              <span className="text-[11px] font-medium text-[#A78BFA]">
                Sello Oficial
              </span>
            )}
          </div>

          <h3 className="font-display text-lg font-semibold leading-snug text-white">
            <button
              type="button"
              onClick={() => onSelectProduct(product)}
              className="text-left hover:text-[#A78BFA] transition-colors cursor-pointer focus-visible:outline-none focus-visible:underline"
            >
              {product.title}
            </button>
          </h3>

          <p className="text-sm text-[#CBD5E1] flex items-center gap-1.5 flex-wrap">
            <span>Por</span>
            {onSelectProducer ? (
              <button
                type="button"
                onClick={() =>
                  onSelectProducer(product.producerId, product.isOwnerProduct)
                }
                className="text-white font-medium hover:text-[#A78BFA] underline-offset-4 hover:underline cursor-pointer inline-flex items-center gap-1"
              >
                <span>{product.producerName}</span>
                <ArtistBadge vendor={product} />
              </button>
            ) : (
              <span className="text-white font-medium inline-flex items-center gap-1">
                <span>{product.producerName}</span>
                <ArtistBadge vendor={product} />
              </span>
            )}
          </p>

          <p className="text-xs text-[#94A3B8] pt-1 leading-relaxed">
            {metaParts.map((part, index) => (
              <React.Fragment key={part}>
                {index > 0 && (
                  <span aria-hidden="true" className="mx-1.5 text-[#475569]">
                    ·
                  </span>
                )}
                <span>{part}</span>
              </React.Fragment>
            ))}
          </p>
        </div>

        <div className="flex items-center justify-between gap-3 pt-3 border-t border-white/[0.06]">
          <div className="min-w-0">
            <span className="block text-[11px] text-[#94A3B8]">
              Precio {product.currency}
            </span>
            <span className="font-mono text-base font-semibold text-white tabular-nums">
              {formatMoney(product.price, product.currency)}
            </span>
            {convertedAmount !== null && displayCurrency !== 'Native' && (
              <span className="block font-mono text-[11px] text-[#60A5FA] tabular-nums">
                ≈ {formatMoney(convertedAmount, displayCurrency)}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => onAddToCart(product)}
            className={`inline-flex h-10 items-center gap-1.5 rounded-lg px-4 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
              isInCart
                ? 'border border-[#60A5FA]/50 bg-[#172033] text-[#93C5FD] hover:bg-[#1E2942]'
                : 'bg-[#7C3AED] text-white hover:bg-[#6D28D9]'
            }`}
          >
            {isInCart ? (
              <>
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>En carrito</span>
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Agregar</span>
              </>
            )}
          </button>
        </div>
      </div>
    </article>
  );
};
