import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CreditCard,
  ExternalLink,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CartItem,
  CurrencyCode,
  LanguageCode,
  OrderRecord,
  PaymentProvider,
  PaymentProviderInfo,
  PaymentTransaction,
  UserAccount,
} from '../types';
import { SUPPORTED_CURRENCIES, formatMoney } from '../utils/formatters';
import { getTranslations } from '../utils/i18n';
import { CountrySelectOptions } from './CountrySelectOptions';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  selectedCountry: string;
  language: LanguageCode;
  paymentProviders: PaymentProviderInfo[];
  paymentMode: 'test' | 'live';
  onUpdateQty: (productId: string, delta: number) => void;
  onRemoveItem: (productId: string) => void;
  onSubmitCheckout: (payload: {
    provider: PaymentProvider;
    buyerName: string;
    buyerEmail: string;
    buyerCountry: string;
    serviceBriefNote?: string;
  }) => Promise<{
    order: OrderRecord;
    transaction: PaymentTransaction;
    checkoutUrl: string;
  }>;
  currentUser: UserAccount | null;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({
  isOpen,
  onClose,
  items,
  selectedCountry,
  language,
  paymentProviders,
  paymentMode,
  onUpdateQty,
  onRemoveItem,
  onSubmitCheckout,
  currentUser,
}) => {
  const [buyerName, setBuyerName] = useState(currentUser?.name || '');
  const [buyerEmail, setBuyerEmail] = useState(currentUser?.email || '');
  const [buyerCountry, setBuyerCountry] = useState(
    currentUser?.country || selectedCountry || 'Colombia'
  );
  const [serviceBriefNote, setServiceBriefNote] = useState('');
  const [selectedProvider, setSelectedProvider] = useState<PaymentProvider>('wompi');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingCheckout, setPendingCheckout] = useState<{
    order: OrderRecord;
    transaction: PaymentTransaction;
    checkoutUrl: string;
  } | null>(null);

  const t = getTranslations(language);

  useEffect(() => {
    if (currentUser) {
      setBuyerName(currentUser.name);
      setBuyerEmail(currentUser.email);
      setBuyerCountry(currentUser.country);
    } else {
      setBuyerCountry(selectedCountry || 'Colombia');
    }
  }, [currentUser, selectedCountry]);

  if (!isOpen) return null;

  const subtotalsByCurrency = SUPPORTED_CURRENCIES.reduce<Record<CurrencyCode, number>>(
    (acc, code) => {
      acc[code] = items
        .filter((i) => i.product.currency === code)
        .reduce((sum, i) => sum + i.product.price * i.quantity, 0);
      return acc;
    },
    { COP: 0, MXN: 0, USD: 0, EUR: 0 }
  );

  const activeCurrencyTotals = SUPPORTED_CURRENCIES.filter(
    (code) => subtotalsByCurrency[code] > 0
  );

  const singleRealCurrency =
    activeCurrencyTotals.length === 1 ? activeCurrencyTotals[0] : null;

  const selectedProviderMeta =
    paymentProviders.find((p) => p.provider === selectedProvider) || null;

  const currencySupportedByProvider = Boolean(
    singleRealCurrency &&
      selectedProviderMeta?.supportedCurrencies.includes(singleRealCurrency)
  );

  const hasServiceItem = items.some((i) =>
    i.product.category.toLowerCase().includes('servicio')
  );

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await onSubmitCheckout({
        provider: selectedProvider,
        buyerName: buyerName.trim(),
        buyerEmail: buyerEmail.trim(),
        buyerCountry: buyerCountry.trim() || 'Colombia',
        serviceBriefNote: serviceBriefNote.trim() || undefined,
      });
      setPendingCheckout(res);
      setServiceBriefNote('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No fue posible iniciar el proceso de pago.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    setPendingCheckout(null);
    setErrorMsg(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={t.cart.title}
    >
      <div className="flex h-full w-full max-w-md flex-col border-l border-white/10 bg-[#0D0D14] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="h-5 w-5 text-[#8B5CF6]" aria-hidden="true" />
            <h2 className="font-display text-lg font-semibold text-white">
              {t.cart.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Cerrar carrito"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#94A3B8] hover:bg-white/5 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {pendingCheckout ? (
            <div className="flex h-full flex-col items-center justify-center text-center space-y-5 py-6">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#7C3AED]/20 border border-[#7C3AED]/40">
                <CreditCard className="h-7 w-7 text-[#A78BFA]" />
              </div>
              <div className="space-y-2">
                <p className="text-xs font-medium text-[#60A5FA]">
                  Orden #{pendingCheckout.order.orderNumber} creada · Pendiente de pago ({pendingCheckout.transaction.mode === 'live' ? 'Producción' : 'Entorno Sandbox'})
                </p>
                <h3 className="font-display text-xl font-semibold text-white">
                  Completa el pago en {pendingCheckout.transaction.provider.toUpperCase()}
                </h3>
                <p className="text-xs text-[#94A3B8] max-w-xs mx-auto leading-relaxed">
                  Se cobrarán exactamente{' '}
                  <strong className="text-white font-mono">
                    {formatMoney(
                      pendingCheckout.transaction.amount,
                      pendingCheckout.transaction.currency
                    )}
                  </strong>
                  . Tu orden se aprobará automáticamente cuando la pasarela y el webhook confirmen el pago.
                </p>
              </div>

              <div className="w-full rounded-xl border border-white/[0.08] bg-[#13131C] p-4 text-left space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#94A3B8]">Referencia</span>
                  <span className="font-mono text-white">
                    {pendingCheckout.transaction.providerReference}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#94A3B8]">Estado</span>
                  <span className="text-amber-300 font-medium">
                    {pendingCheckout.transaction.status}
                  </span>
                </div>
              </div>

              <a
                href={pendingCheckout.checkoutUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[#7C3AED] px-5 text-sm font-medium text-white hover:bg-[#6D28D9] transition-colors"
              >
                <span>
                  Ir a pagar en {pendingCheckout.transaction.provider.toUpperCase()}
                </span>
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </a>

              <button
                type="button"
                onClick={handleClose}
                className="text-xs text-[#94A3B8] hover:text-white cursor-pointer"
              >
                Cerrar ventana
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center space-y-3 py-12">
              <ShoppingBag className="h-10 w-10 text-[#475569]" aria-hidden="true" />
              <p className="font-display text-base font-medium text-white">
                {t.cart.emptyTitle}
              </p>
              <p className="text-sm text-[#94A3B8] max-w-xs">{t.cart.emptyDesc}</p>
            </div>
          ) : (
            <ul className="space-y-4">
              {items.map(({ product, quantity }) => (
                <li
                  key={product.id}
                  className="flex gap-3.5 rounded-xl border border-white/[0.08] bg-[#13131C] p-3.5"
                >
                  <img
                    src={product.coverUrl}
                    alt={product.title}
                    referrerPolicy="no-referrer"
                    className="h-16 w-16 rounded-lg object-cover border border-white/10 shrink-0"
                  />
                  <div className="flex flex-1 flex-col justify-between min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-white">
                          {product.title}
                        </p>
                        <p className="truncate text-xs text-[#94A3B8]">
                          {product.producerName} · {product.currency}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveItem(product.id)}
                        aria-label={`Eliminar ${product.title}`}
                        className="text-[#64748B] hover:text-rose-400 p-1 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between pt-2">
                      <div className="inline-flex items-center rounded-lg border border-white/10 bg-[#0D0D14]">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(product.id, -1)}
                          aria-label="Reducir cantidad"
                          className="inline-flex h-8 w-8 items-center justify-center text-[#CBD5E1] hover:text-white cursor-pointer"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="w-7 text-center font-mono text-xs text-white tabular-nums">
                          {quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(product.id, 1)}
                          aria-label="Aumentar cantidad"
                          className="inline-flex h-8 w-8 items-center justify-center text-[#CBD5E1] hover:text-white cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <span className="font-mono text-sm font-semibold text-white tabular-nums">
                        {formatMoney(product.price * quantity, product.currency)}
                      </span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Footer / Payment Gateway Checkout */}
        {items.length > 0 && !pendingCheckout && (
          <form
            onSubmit={handleConfirm}
            className="border-t border-white/[0.08] bg-[#111119] p-5 space-y-3 overflow-y-auto max-h-[58vh]"
          >
            {errorMsg && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {errorMsg}
              </div>
            )}

            {/* Payment Method Selector */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#CBD5E1]">
                  Método de pago
                </span>
                <span className="text-[10px] font-mono text-[#60A5FA]">
                  Modo: {paymentMode === 'live' ? 'PRODUCCIÓN' : 'SANDBOX'}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(['wompi', 'stripe', 'paypal'] as PaymentProvider[]).map(
                  (prov) => {
                    const info = paymentProviders.find((p) => p.provider === prov);
                    const label =
                      prov === 'wompi'
                        ? 'Wompi (COP)'
                        : prov === 'stripe'
                        ? 'Stripe'
                        : 'PayPal';
                    const isAvailable = Boolean(info?.configured && info?.active !== false);
                    return (
                      <button
                        key={prov}
                        type="button"
                        onClick={() => {
                          setSelectedProvider(prov);
                          setErrorMsg(null);
                        }}
                        className={`flex flex-col items-start rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                          selectedProvider === prov
                            ? 'border-[#7C3AED] bg-[#7C3AED]/20 text-white shadow-sm'
                            : isAvailable
                            ? 'border-white/10 bg-[#09090D] text-[#94A3B8] hover:text-white'
                            : 'border-white/[0.05] bg-[#09090D]/50 text-[#64748B] opacity-60'
                        }`}
                      >
                        <div className="flex items-center gap-1">
                          <span className="text-xs font-semibold">{label}</span>
                          {!isAvailable && (
                            <span className="text-[9px] px-1 py-0.2 rounded bg-amber-500/20 text-amber-300 font-normal">
                              Inactivo
                            </span>
                          )}
                        </div>
                        <span className="text-[10px]">
                          {isAvailable && info
                            ? info.supportedCurrencies.join(' · ')
                            : !info?.configured
                            ? 'Sin credenciales'
                            : 'Desactivado'}
                        </span>
                      </button>
                    );
                  }
                )}
              </div>
            </div>

            {activeCurrencyTotals.length > 1 && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  Las pasarelas procesan una sola moneda por operación. Separa productos en monedas distintas antes de pagar.
                </span>
              </div>
            )}

            {singleRealCurrency && !currencySupportedByProvider && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  {selectedProvider.toUpperCase()} no admite {singleRealCurrency}. Monedas soportadas:{' '}
                  {selectedProviderMeta?.supportedCurrencies.join(', ')}.
                </span>
              </div>
            )}

            {selectedProviderMeta && !selectedProviderMeta.configured && (
              <div className="rounded-lg border border-white/10 bg-[#161622] px-3 py-2 text-[11px] text-[#94A3B8]">
                Pasarela {selectedProviderMeta.name} pendiente de configurar variables de entorno en el servidor.
              </div>
            )}

            <div className="grid grid-cols-1 gap-2">
              <input
                type="text"
                name="buyerName"
                autoComplete="name"
                required
                value={buyerName}
                onChange={(e) => setBuyerName(e.target.value)}
                placeholder="Nombre completo o artístico"
                aria-label="Nombre del comprador"
                className="h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="email"
                  name="buyerEmail"
                  autoComplete="email"
                  required
                  value={buyerEmail}
                  onChange={(e) => setBuyerEmail(e.target.value)}
                  placeholder="correo@ejemplo.com"
                  aria-label="Correo del comprador"
                  className="h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none"
                />
                <select
                  value={buyerCountry}
                  onChange={(e) => setBuyerCountry(e.target.value)}
                  aria-label="País del comprador"
                  className="h-9 rounded-lg border border-white/10 bg-[#09090D] px-2.5 text-xs text-white focus:border-[#7C3AED] focus:outline-none"
                >
                  <CountrySelectOptions showDefaultCurrency />
                </select>
              </div>

              {hasServiceItem && (
                <textarea
                  rows={2}
                  value={serviceBriefNote}
                  onChange={(e) => setServiceBriefNote(e.target.value)}
                  placeholder="Instrucciones para tu servicio personalizado (referencias, tono, plazo)..."
                  className="w-full rounded-lg border border-white/10 bg-[#09090D] p-2.5 text-xs text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none"
                />
              )}
            </div>

            <div className="space-y-1 pt-1 border-t border-white/[0.06]">
              {activeCurrencyTotals.map((code) => (
                <div key={code} className="flex items-center justify-between">
                  <span className="text-xs text-[#CBD5E1]">
                    {`Total a cobrar en ${code}`}
                  </span>
                  <span className="font-mono text-base font-semibold text-white tabular-nums">
                    {formatMoney(subtotalsByCurrency[code], code)}
                  </span>
                </div>
              ))}
            </div>

            <button
              type="submit"
              disabled={
                submitting ||
                !singleRealCurrency ||
                !currencySupportedByProvider ||
                !selectedProviderMeta?.configured ||
                selectedProviderMeta?.active === false
              }
              className="w-full inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[#7C3AED] text-sm font-medium text-white hover:bg-[#6D28D9] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>
                {submitting
                  ? t.cart.submitting
                  : `Pagar con ${selectedProvider.toUpperCase()}`}
              </span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
