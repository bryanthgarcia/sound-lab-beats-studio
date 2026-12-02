import React, { useEffect, useState } from 'react';
import {
  Award,
  Building2,
  CheckCircle2,
  Copy,
  CreditCard,
  FileText,
  KeyRound,
  Landmark,
  Lock,
  Mail,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import type {
  AuditLogEntry,
  CompanyContactConfig,
  CompanyContactVisibility,
  CurrencyCode,
  EmailLogEntry,
  OwnerPayoutMethod,
  OwnerWalletMovement,
  OwnerWithdrawalRequest,
  PaymentProviderInfo,
  PaymentTransaction,
  SellerPlanConfig,
  SocialLink,
  SocialPlatform,
  UserAccount,
  VendorPlanPurchase,
} from '../types';
import { apiFetch, setAuthToken } from '../utils/api';
import {
  SUPPORTED_CURRENCIES,
  formatCurrencyTotalsList,
  formatMoney,
} from '../utils/formatters';
import { ArtistBadge } from './ArtistBadge';

export interface OwnerWalletSummary {
  commissionIncome: Record<CurrencyCode, number>;
  planIncome: Record<CurrencyCode, number>;
  ownSalesIncome: Record<CurrencyCode, number>;
  totalGrossIncome: Record<CurrencyCode, number>;
  adjustments: Record<CurrencyCode, number>;
  pendingSettlement: Record<CurrencyCode, number>;
  pendingWithdrawals: Record<CurrencyCode, number>;
  held: Record<CurrencyCode, number>;
  withdrawn: Record<CurrencyCode, number>;
  available: Record<CurrencyCode, number>;
  movements: OwnerWalletMovement[];
  payoutMethods: OwnerPayoutMethod[];
  withdrawals: OwnerWithdrawalRequest[];
}

export type AdminFinanceTabId =
  | 'cartera-propietario'
  | 'planes'
  | 'pagos-pasarelas'
  | 'correos'
  | 'contactos-empresa'
  | 'auditoria'
  | 'seguridad-owner';

interface AdminFinanceTabsProps {
  activeTab: AdminFinanceTabId;
  isOwner: boolean;
  currentUser?: UserAccount | null;
  ownerWallet?: OwnerWalletSummary;
  sellerPlans: SellerPlanConfig[];
  planPurchases: VendorPlanPurchase[];
  paymentProviders: PaymentProviderInfo[];
  paymentMode: 'test' | 'live';
  paymentTransactions: PaymentTransaction[];
  smtpStatus?: { configured: boolean; host: string; from: string };
  emailLogs: EmailLogEntry[];
  companyContacts?: CompanyContactConfig;
  auditLogs: AuditLogEntry[];
  onRefresh: () => Promise<void>;
  onMarketplaceRefresh: () => Promise<void>;
  onOwnerUpdated?: (user: UserAccount) => void;
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
}

const SOCIAL_PLATFORMS: SocialPlatform[] = [
  'Instagram',
  'YouTube',
  'TikTok',
  'Facebook',
  'Spotify',
  'SoundCloud',
  'X',
  'Otra',
];

export const AdminFinanceTabs: React.FC<AdminFinanceTabsProps> = ({
  activeTab,
  isOwner,
  currentUser,
  ownerWallet,
  sellerPlans,
  planPurchases,
  paymentProviders,
  paymentMode,
  paymentTransactions,
  smtpStatus,
  emailLogs,
  companyContacts,
  auditLogs,
  onRefresh,
  onMarketplaceRefresh,
  onOwnerUpdated,
  onNotify,
  onError,
}) => {
  // Owner Wallet Payout Method form
  const [owMethodType, setOwMethodType] =
    useState<OwnerPayoutMethod['methodType']>('Bancolombia');
  const [owHolderName, setOwHolderName] = useState('');
  const [owBankName, setOwBankName] = useState('Bancolombia');
  const [owAccountType, setOwAccountType] = useState('Ahorros');
  const [owAccountNumber, setOwAccountNumber] = useState('');
  const [owCountry, setOwCountry] = useState('Colombia');
  const [owCurrency, setOwCurrency] = useState<CurrencyCode>('COP');
  const [owNotes, setOwNotes] = useState('');

  // Owner Withdrawal form & ref drafts
  const [owWithdrawCurrency, setOwWithdrawCurrency] = useState<CurrencyCode>('COP');
  const [owWithdrawAmount, setOwWithdrawAmount] = useState('');
  const [owWithdrawMethodId, setOwWithdrawMethodId] = useState('');
  const [owWithdrawNotes, setOwWithdrawNotes] = useState('');
  const [owDisbursementRefs, setOwDisbursementRefs] = useState<Record<string, string>>({});

  // Seller Plans editor
  const [planDrafts, setPlanDrafts] = useState<SellerPlanConfig[]>([]);
  const [savingPlans, setSavingPlans] = useState(false);

  // Refund modal / inline draft
  const [refundTxId, setRefundTxId] = useState<string | null>(null);
  const [refundReason, setRefundReason] = useState('');
  const [refundExecuteGateway, setRefundExecuteGateway] = useState(true);
  const [refundIsDispute, setRefundIsDispute] = useState(false);
  const [processingRefund, setProcessingRefund] = useState(false);

  // Email Campaign form
  const [campSubject, setCampSubject] = useState('');
  const [campTitle, setCampTitle] = useState('');
  const [campPrefType, setCampPrefType] = useState<
    'marketingNews' | 'featuredProducts' | 'platformUpdates' | 'promotions'
  >('marketingNews');
  const [campMessage, setCampMessage] = useState('');
  const [sendingCampaign, setSendingCampaign] = useState(false);

  // Company Contacts draft
  const [contactDraft, setContactDraft] = useState<CompanyContactConfig | null>(null);
  const [newSocialPlatform, setNewSocialPlatform] =
    useState<SocialPlatform>('Instagram');
  const [newSocialHandle, setNewSocialHandle] = useState('');
  const [newSocialUrl, setNewSocialUrl] = useState('');
  const [savingContacts, setSavingContacts] = useState(false);

  // OWNER Security (2FA TOTP & Password rotation)
  const [totpSetupData, setTotpSetupData] = useState<{
    secret: string;
    otpauthUrl: string;
  } | null>(null);
  const [totpVerifyCode, setTotpVerifyCode] = useState('');
  const [recoveryCodesShown, setRecoveryCodesShown] = useState<string[] | null>(null);
  const [disable2faPassword, setDisable2faPassword] = useState('');
  const [secLoading, setSecLoading] = useState(false);
  const [currentOwnerPass, setCurrentOwnerPass] = useState('');
  const [newOwnerPass, setNewOwnerPass] = useState('');
  const [confirmOwnerPass, setConfirmOwnerPass] = useState('');

  useEffect(() => {
    setPlanDrafts(
      sellerPlans.map((p) => ({
        ...p,
        oneTimePriceByCurrency: { ...p.oneTimePriceByCurrency },
        benefits: [...p.benefits],
      }))
    );
  }, [sellerPlans]);

  useEffect(() => {
    if (companyContacts) {
      setContactDraft({
        ...companyContacts,
        socialLinks: [...(companyContacts.socialLinks || [])],
        visibility: { ...companyContacts.visibility },
      });
    }
  }, [companyContacts]);

  useEffect(() => {
    if (
      ownerWallet &&
      ownerWallet.payoutMethods.length > 0 &&
      !owWithdrawMethodId
    ) {
      setOwWithdrawMethodId(ownerWallet.payoutMethods[0].id);
    }
  }, [ownerWallet, owWithdrawMethodId]);

  const webhookBaseUrl =
    typeof window !== 'undefined' ? window.location.origin : '';

  // 1. OWNER WALLET TAB (Strictly role === 'propietario')
  if (activeTab === 'cartera-propietario') {
    if (!isOwner || !ownerWallet) {
      return (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-8 text-center text-sm text-rose-200">
          Acceso restringido: Mi Cartera del Propietario y sus datos bancarios privados están habilitados únicamente para el propietario principal de Sound Lab Beats.
        </div>
      );
    }

    return (
      <div className="space-y-8">
        <div className="rounded-xl border border-[#7C3AED]/30 bg-[#141224] px-5 py-3.5 text-xs text-[#DDD6FE]">
          Cartera exclusiva del propietario: consolida automáticamente las comisiones de vendedores externos, el 100% de ingresos por planes de pago único y el 100% de tus ventas propias (0% comisión), separados por moneda.
        </div>

        {/* Multi-currency Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl border border-emerald-500/30 bg-[#10181A] p-5 space-y-1">
            <div className="flex items-center justify-between text-xs text-emerald-300">
              <span>Disponible para retiro</span>
              <Wallet className="h-4 w-4 text-emerald-400" />
            </div>
            <p className="font-mono text-base font-semibold text-white tabular-nums">
              {formatCurrencyTotalsList(ownerWallet.available)}
            </p>
            <p className="text-[11px] text-[#94A3B8]">
              Retirado: {formatCurrencyTotalsList(ownerWallet.withdrawn)}
            </p>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#111118] p-5 space-y-1">
            <p className="text-xs text-[#94A3B8]">Comisiones por ventas</p>
            <p className="font-mono text-base font-semibold text-white tabular-nums">
              {formatCurrencyTotalsList(ownerWallet.commissionIncome)}
            </p>
            <p className="text-[11px] text-[#60A5FA]">
              Ventas propias (0% deducción):{' '}
              {formatCurrencyTotalsList(ownerWallet.ownSalesIncome)}
            </p>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#111118] p-5 space-y-1">
            <p className="text-xs text-[#94A3B8]">Ingresos por planes (Pago Único)</p>
            <p className="font-mono text-base font-semibold text-white tabular-nums">
              {formatCurrencyTotalsList(ownerWallet.planIncome)}
            </p>
            <p className="text-[11px] text-[#A78BFA]">100% directo para Sound Lab Beats</p>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#111118] p-5 space-y-1">
            <p className="text-xs text-[#94A3B8]">Saldo retenido / Pendiente</p>
            <p className="font-mono text-base font-semibold text-white tabular-nums">
              {formatCurrencyTotalsList(
                ownerWallet.held || ownerWallet.pendingWithdrawals
              )}
            </p>
            <p className="text-[11px] text-amber-300">
              Pendiente cobro: {formatCurrencyTotalsList(ownerWallet.pendingSettlement)} · Ajustes:{' '}
              {formatCurrencyTotalsList(ownerWallet.adjustments)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Owner Payout Methods CRUD */}
          <div className="lg:col-span-6 rounded-xl border border-white/[0.08] bg-[#111118] p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Landmark className="h-4 w-4 text-[#60A5FA]" />
              <h2 className="font-display text-lg font-semibold text-white">
                Cuentas bancarias y métodos del propietario
              </h2>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await apiFetch('/api/admin/owner-wallet/payout-methods', {
                    method: 'POST',
                    body: JSON.stringify({
                      methodType: owMethodType,
                      holderName: owHolderName,
                      bankName: owBankName,
                      accountType: owAccountType,
                      accountNumber: owAccountNumber,
                      country: owCountry,
                      currency: owCurrency,
                      notes: owNotes,
                    }),
                  });
                  setOwHolderName('');
                  setOwAccountNumber('');
                  setOwNotes('');
                  await onRefresh();
                  onNotify('Cuenta de retiro del propietario guardada.');
                } catch (err) {
                  onError(err instanceof Error ? err.message : 'Error guardando cuenta.');
                }
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={owMethodType}
                  onChange={(e) => {
                    const val = e.target.value as OwnerPayoutMethod['methodType'];
                    setOwMethodType(val);
                    setOwBankName(val);
                  }}
                  className="h-9 rounded-lg border border-white/10 bg-[#09090D] px-2.5 text-xs text-white"
                >
                  <option value="Bancolombia">Bancolombia</option>
                  <option value="Nequi">Nequi</option>
                  <option value="Daviplata">Daviplata</option>
                  <option value="PayPal">PayPal</option>
                  <option value="Transferencia Bancaria">Transferencia Bancaria</option>
                </select>
                <select
                  value={owCurrency}
                  onChange={(e) => setOwCurrency(e.target.value as CurrencyCode)}
                  className="h-9 rounded-lg border border-white/10 bg-[#09090D] px-2.5 font-mono text-xs text-white"
                >
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={owHolderName}
                  onChange={(e) => setOwHolderName(e.target.value)}
                  placeholder="Nombre titular"
                  className="h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
                />
                <input
                  type="text"
                  required
                  value={owBankName}
                  onChange={(e) => setOwBankName(e.target.value)}
                  placeholder="Banco o entidad"
                  className="h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <input
                  type="text"
                  value={owAccountType}
                  onChange={(e) => setOwAccountType(e.target.value)}
                  placeholder="Tipo (Ahorros/Corriente)"
                  className="h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
                />
                <input
                  type="text"
                  required
                  value={owAccountNumber}
                  onChange={(e) => setOwAccountNumber(e.target.value)}
                  placeholder="Número / correo"
                  className="h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-xs text-white"
                />
                <input
                  type="text"
                  value={owCountry}
                  onChange={(e) => setOwCountry(e.target.value)}
                  placeholder="País"
                  className="h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
                />
              </div>

              <input
                type="text"
                value={owNotes}
                onChange={(e) => setOwNotes(e.target.value)}
                placeholder="Notas internas (opcional)"
                className="h-9 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
              />

              <button
                type="submit"
                className="h-9 rounded-lg bg-[#7C3AED] px-4 text-xs font-medium text-white hover:bg-[#6D28D9] cursor-pointer"
              >
                Registrar cuenta privada del propietario
              </button>
            </form>

            <div className="space-y-2 pt-2 border-t border-white/[0.06]">
              {ownerWallet.payoutMethods.length === 0 ? (
                <p className="text-xs text-[#64748B]">
                  Sin cuentas registradas todavía.
                </p>
              ) : (
                ownerWallet.payoutMethods.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-[#151520] px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-medium text-white">
                        {m.bankName} ({m.accountType}) · {m.accountNumberMasked}
                      </p>
                      <p className="text-[#94A3B8]">
                        {m.holderName} · {m.country} ({m.currency})
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(
                          `/api/admin/owner-wallet/payout-methods/${m.id}`,
                          { method: 'DELETE' }
                        );
                        await onRefresh();
                      }}
                      className="text-[#64748B] hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Owner Withdrawal Request & Reference Confirmation */}
          <div className="lg:col-span-6 rounded-xl border border-white/[0.08] bg-[#111118] p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-white">
              Retiros del propietario
            </h2>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await apiFetch('/api/admin/owner-wallet/withdrawals', {
                    method: 'POST',
                    body: JSON.stringify({
                      currency: owWithdrawCurrency,
                      amount: Number(owWithdrawAmount),
                      payoutMethodId: owWithdrawMethodId,
                      notes: owWithdrawNotes,
                    }),
                  });
                  setOwWithdrawAmount('');
                  setOwWithdrawNotes('');
                  await onRefresh();
                  onNotify('Solicitud de retiro del propietario registrada.');
                } catch (err) {
                  onError(
                    err instanceof Error ? err.message : 'Error registrando retiro.'
                  );
                }
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={owWithdrawCurrency}
                  onChange={(e) =>
                    setOwWithdrawCurrency(e.target.value as CurrencyCode)
                  }
                  className="h-9 rounded-lg border border-white/10 bg-[#09090D] px-2.5 font-mono text-xs text-white"
                >
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c} (Disp: {formatMoney(ownerWallet.available[c] || 0, c)})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  step="any"
                  required
                  value={owWithdrawAmount}
                  onChange={(e) => setOwWithdrawAmount(e.target.value)}
                  placeholder="Monto a retirar"
                  className="h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-xs text-white"
                />
              </div>

              <select
                required
                value={owWithdrawMethodId}
                onChange={(e) => setOwWithdrawMethodId(e.target.value)}
                className="h-9 w-full rounded-lg border border-white/10 bg-[#09090D] px-2.5 text-xs text-white"
              >
                <option value="">Selecciona cuenta destino</option>
                {ownerWallet.payoutMethods.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.bankName} ({m.accountNumberMasked}) · {m.currency}
                  </option>
                ))}
              </select>

              <input
                type="text"
                value={owWithdrawNotes}
                onChange={(e) => setOwWithdrawNotes(e.target.value)}
                placeholder="Nota u observación (opcional)"
                className="h-9 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
              />

              <button
                type="submit"
                className="h-9 rounded-lg bg-emerald-600 px-4 text-xs font-medium text-white hover:bg-emerald-500 cursor-pointer"
              >
                Registrar retiro de fondos
              </button>
            </form>

            <div className="space-y-2.5 pt-2 border-t border-white/[0.06]">
              {ownerWallet.withdrawals.length === 0 ? (
                <p className="text-xs text-[#64748B]">Sin retiros registrados aún.</p>
              ) : (
                ownerWallet.withdrawals.map((w) => (
                  <div
                    key={w.id}
                    className="rounded-lg border border-white/[0.06] bg-[#151520] p-3 text-xs space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="font-mono font-semibold text-white">
                          {formatMoney(w.amount, w.currency)}
                        </p>
                        <p className="text-[#94A3B8]">
                          {w.payoutMethodLabel} · {w.requestedAt}
                        </p>
                      </div>
                      <span className="font-medium text-[#A78BFA]">{w.status}</span>
                    </div>

                    {w.status !== 'completado' && w.status !== 'rechazado' && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <input
                          type="text"
                          value={
                            owDisbursementRefs[w.id] ?? w.disbursementRef ?? ''
                          }
                          onChange={(e) =>
                            setOwDisbursementRefs((prev) => ({
                              ...prev,
                              [w.id]: e.target.value,
                            }))
                          }
                          placeholder="Referencia real comprobante bancario"
                          className="h-8 flex-1 rounded border border-white/10 bg-[#09090D] px-2.5 font-mono text-[11px] text-white"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await apiFetch(
                                `/api/admin/owner-wallet/withdrawals/${w.id}`,
                                {
                                  method: 'PUT',
                                  body: JSON.stringify({
                                    status: 'completado',
                                    disbursementRef: owDisbursementRefs[w.id] || '',
                                  }),
                                }
                              );
                              await onRefresh();
                              onNotify('Retiro del propietario marcado como completado.');
                            } catch (err) {
                              onError(
                                err instanceof Error
                                  ? err.message
                                  : 'Error actualizando retiro.'
                              );
                            }
                          }}
                          className="h-8 rounded bg-emerald-600 px-2.5 text-[11px] font-medium text-white hover:bg-emerald-500 cursor-pointer"
                        >
                          Completar con referencia
                        </button>
                      </div>
                    )}
                    {w.disbursementRef && (
                      <p className="font-mono text-[11px] text-emerald-300">
                        Comprobante: {w.disbursementRef}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Owner Ledger Table */}
        <div className="rounded-xl border border-white/[0.08] bg-[#111118] overflow-hidden">
          <div className="border-b border-white/[0.08] px-6 py-4">
            <h2 className="font-display text-lg font-semibold text-white">
              Libro contable del propietario ({ownerWallet.movements.length})
            </h2>
          </div>
          {ownerWallet.movements.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#94A3B8]">
              Aún no hay movimientos contables reales en la cartera del propietario.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs font-medium text-[#94A3B8]">
                    <th className="py-3 px-5">Fecha</th>
                    <th className="py-3 px-4">Tipo</th>
                    <th className="py-3 px-4">Concepto</th>
                    <th className="py-3 px-4">Referencia</th>
                    <th className="py-3 px-5 text-right">Neto</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-xs">
                  {ownerWallet.movements.map((mov) => (
                    <tr key={mov.id}>
                      <td className="py-3 px-5 font-mono text-[#94A3B8]">{mov.date}</td>
                      <td className="py-3 px-4 text-[#60A5FA]">{mov.type}</td>
                      <td className="py-3 px-4 text-white">{mov.concept}</td>
                      <td className="py-3 px-4 font-mono text-[#94A3B8]">
                        {mov.transactionRef || mov.orderNumber || '-'}
                      </td>
                      <td
                        className={`py-3 px-5 text-right font-mono font-semibold tabular-nums ${
                          mov.netAmount >= 0 ? 'text-emerald-400' : 'text-amber-300'
                        }`}
                      >
                        {mov.netAmount >= 0 ? '+' : ''}
                        {formatMoney(mov.netAmount, mov.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  // 2. SELLER PLANS MANAGEMENT (FREE, BASIC, PRO, ENTERPRISE — ONE-TIME ONLY)
  if (activeTab === 'planes') {
    return (
      <div className="space-y-8">
        <div className="rounded-xl border border-[#7C3AED]/30 bg-[#141224] px-5 py-4 text-xs text-[#DDD6FE]">
          Configura los 4 planes de vendedores de <strong>pago único</strong> (sin suscripciones recurrentes). Los planes <strong>PRO</strong> y <strong>ENTERPRISE</strong> mantienen <strong>0% comisión de Sound Lab Beats</strong> garantizado.
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSavingPlans(true);
            try {
              await apiFetch('/api/admin/seller-plans', {
                method: 'PUT',
                body: JSON.stringify({ plans: planDrafts }),
              });
              await onRefresh();
              await onMarketplaceRefresh();
              onNotify('Planes de vendedores actualizados correctamente.');
            } catch (err) {
              onError(err instanceof Error ? err.message : 'Error guardando planes.');
            } finally {
              setSavingPlans(false);
            }
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {planDrafts.map((plan, idx) => {
              const isZeroLocked =
                plan.tier === 'PRO' || plan.tier === 'ENTERPRISE';
              return (
                <div
                  key={plan.tier}
                  className="rounded-xl border border-white/[0.08] bg-[#111118] p-5 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      {plan.tier === 'FREE' ? (
                        <Award className="h-4 w-4 text-[#64748B]" />
                      ) : (
                        <ArtistBadge planTier={plan.tier} size="lg" />
                      )}
                      <div>
                        <h3 className="font-display text-lg font-semibold text-white">
                          {plan.name}
                        </h3>
                        <p className="text-[11px] text-[#94A3B8]">
                          {plan.tier === 'FREE'
                            ? 'Sin insignia de verificación'
                            : plan.tier === 'BASIC'
                            ? 'Incluye insignia Bronce'
                            : plan.tier === 'PRO'
                            ? 'Incluye insignia Plata'
                            : 'Incluye insignia Oro'}
                        </p>
                      </div>
                    </div>
                    <label className="flex items-center gap-2 text-xs text-[#CBD5E1] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={plan.active}
                        onChange={(e) => {
                          const next = [...planDrafts];
                          next[idx] = { ...plan, active: e.target.checked };
                          setPlanDrafts(next);
                        }}
                        className="accent-[#7C3AED]"
                      />
                      <span>Activo</span>
                    </label>
                  </div>

                  <div>
                    <label className="block text-[11px] text-[#94A3B8] mb-1">
                      Descripción comercial
                    </label>
                    <input
                      type="text"
                      value={plan.description}
                      onChange={(e) => {
                        const next = [...planDrafts];
                        next[idx] = { ...plan, description: e.target.value };
                        setPlanDrafts(next);
                      }}
                      className="h-9 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
                    />
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-[#94A3B8] mb-1">
                        Comisión %
                      </label>
                      {isZeroLocked ? (
                        <div className="flex h-9 items-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 font-mono text-xs font-semibold text-emerald-300">
                          0% FIJO
                        </div>
                      ) : (
                        <input
                          type="number"
                          min={0}
                          max={50}
                          step={0.5}
                          value={plan.commissionRate}
                          onChange={(e) => {
                            const next = [...planDrafts];
                            next[idx] = {
                              ...plan,
                              commissionRate: Number(e.target.value),
                            };
                            setPlanDrafts(next);
                          }}
                          className="h-9 w-full rounded-lg border border-white/10 bg-[#09090D] px-2.5 font-mono text-xs text-white"
                        />
                      )}
                    </div>

                    {SUPPORTED_CURRENCIES.map((cur) => (
                      <div key={cur}>
                        <label className="block text-[11px] text-[#94A3B8] mb-1">
                          Pago único {cur}
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          disabled={plan.tier === 'FREE'}
                          value={plan.oneTimePriceByCurrency[cur] ?? 0}
                          onChange={(e) => {
                            const next = [...planDrafts];
                            next[idx] = {
                              ...plan,
                              oneTimePriceByCurrency: {
                                ...plan.oneTimePriceByCurrency,
                                [cur]: Number(e.target.value),
                              },
                            };
                            setPlanDrafts(next);
                          }}
                          className="h-9 w-full rounded-lg border border-white/10 bg-[#09090D] px-2.5 font-mono text-xs text-white disabled:opacity-50"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/[0.06]">
                    <div>
                      <label className="block text-[11px] text-[#94A3B8] mb-1">
                        Beneficios (uno por línea)
                      </label>
                      <textarea
                        rows={3}
                        value={(plan.benefits || []).join('\n')}
                        onChange={(e) => {
                          const next = [...planDrafts];
                          next[idx] = {
                            ...plan,
                            benefits: e.target.value.split('\n'),
                          };
                          setPlanDrafts(next);
                        }}
                        className="w-full rounded-lg border border-white/10 bg-[#09090D] p-2.5 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#94A3B8] mb-1">
                        Límites y condiciones
                      </label>
                      <textarea
                        rows={3}
                        value={plan.limitsAndConditions || ''}
                        onChange={(e) => {
                          const next = [...planDrafts];
                          next[idx] = {
                            ...plan,
                            limitsAndConditions: e.target.value,
                          };
                          setPlanDrafts(next);
                        }}
                        placeholder="Límites de catálogo, condiciones de comisión o soporte..."
                        className="w-full rounded-lg border border-white/10 bg-[#09090D] p-2.5 text-xs text-white"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <button
            type="submit"
            disabled={savingPlans}
            className="inline-flex h-10 items-center rounded-lg bg-[#7C3AED] px-6 text-sm font-medium text-white hover:bg-[#6D28D9] disabled:opacity-60 cursor-pointer"
          >
            {savingPlans ? 'Guardando...' : 'Guardar configuración de planes'}
          </button>
        </form>

        {/* Plan Purchases Table */}
        <div className="rounded-xl border border-white/[0.08] bg-[#111118] overflow-hidden">
          <div className="border-b border-white/[0.08] px-6 py-4">
            <h3 className="font-display text-lg font-semibold text-white">
              Compras de planes de pago único ({planPurchases.length})
            </h3>
          </div>
          {planPurchases.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#94A3B8]">
              Aún no hay compras de planes registradas.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs font-medium text-[#94A3B8]">
                    <th className="py-3 px-5">Vendedor</th>
                    <th className="py-3 px-4">Plan</th>
                    <th className="py-3 px-4">Pasarela</th>
                    <th className="py-3 px-4">Estado</th>
                    <th className="py-3 px-5 text-right">Monto</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-xs">
                  {planPurchases.map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 px-5 text-white font-medium">{p.vendorName}</td>
                      <td className="py-3 px-4 text-[#A78BFA] font-semibold">{p.tier}</td>
                      <td className="py-3 px-4 text-[#CBD5E1]">{p.provider.toUpperCase()}</td>
                      <td className="py-3 px-4 text-emerald-300">{p.status}</td>
                      <td className="py-3 px-5 text-right font-mono text-white">
                        {formatMoney(p.amount, p.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  // 3. PAYMENTS, GATEWAYS & REFUNDS TAB
  if (activeTab === 'pagos-pasarelas') {
    return (
      <div className="space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/[0.08] bg-[#111118] p-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-[#60A5FA]" />
              <h2 className="font-display text-lg font-semibold text-white">
                Estado de pasarelas reales (Wompi · Stripe · PayPal)
              </h2>
            </div>
            <p className="text-xs text-[#94A3B8]">
              Las credenciales se administran de forma segura con cifrado AES-256-GCM y soporte para variables de entorno (<code className="text-[#CBD5E1]">.env</code>).
            </p>
          </div>
          <span
            className={`rounded-md border px-3 py-1 font-mono text-xs font-semibold ${
              paymentMode === 'live'
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
            }`}
          >
            PAYMENT_MODE: {paymentMode.toUpperCase()}
          </span>
        </div>

        {isOwner && (
          <div className="rounded-xl border border-[#7C3AED]/30 bg-[#7C3AED]/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="space-y-0.5">
              <span className="font-semibold text-white">Configuración y Activación Directa</span>
              <p className="text-[#DDD6FE]">
                Para introducir llaves API, activar/desactivar pasarelas, verificar firmas de webhooks y probar conexiones en tiempo real, accede a la pestaña "Integraciones y Servicios".
              </p>
            </div>
            <span className="text-[11px] font-medium text-[#A78BFA] whitespace-nowrap">
              Pestaña: Integraciones y Servicios
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {paymentProviders.map((prov) => (
            <div
              key={prov.provider}
              className="rounded-xl border border-white/[0.08] bg-[#111118] p-5 space-y-3 text-xs"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-semibold text-white">
                  {prov.name}
                </h3>
                <div className="flex items-center gap-1.5">
                  <span
                    className={`rounded px-2 py-0.5 font-medium ${
                      prov.active !== false
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-zinc-800 text-zinc-400'
                    }`}
                  >
                    {prov.active !== false ? 'Activa' : 'Inactiva'}
                  </span>
                  <span
                    className={`rounded px-2 py-0.5 font-medium ${
                      prov.configured
                        ? 'bg-blue-500/15 text-blue-300'
                        : 'bg-amber-500/15 text-amber-200'
                    }`}
                  >
                    {prov.configured ? 'Configurada' : 'Sin llaves'}
                  </span>
                </div>
              </div>

              <div className="space-y-1 text-[#94A3B8]">
                <p>
                  Monedas:{' '}
                  <span className="font-mono text-white">
                    {prov.supportedCurrencies.join(', ')}
                  </span>
                </p>
                <p>
                  Firma webhook:{' '}
                  <span className={prov.webhookConfigured ? 'text-emerald-300' : 'text-amber-300'}>
                    {prov.webhookConfigured ? 'Configurada' : 'Pendiente secreto webhook'}
                  </span>
                </p>
                <p className="text-[11px] font-mono text-[#60A5FA] break-all">
                  Webhook: {webhookBaseUrl}/api/webhooks/{prov.provider}
                </p>
              </div>

              <p className="text-[11px] text-[#CBD5E1] pt-2 border-t border-white/[0.06] leading-relaxed">
                {prov.colombiaNotes}
              </p>
            </div>
          ))}
        </div>

        {/* Real Payment Transactions & Refunds */}
        <div className="rounded-xl border border-white/[0.08] bg-[#111118] overflow-hidden">
          <div className="flex items-center justify-between border-b border-white/[0.08] px-6 py-4">
            <h3 className="font-display text-lg font-semibold text-white">
              Registro de transacciones reales ({paymentTransactions.length})
            </h3>
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-white/10 px-3 text-xs text-[#CBD5E1] hover:text-white cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Actualizar
            </button>
          </div>

          {paymentTransactions.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#94A3B8]">
              Aún no se han iniciado transacciones con Wompi, Stripe o PayPal.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs font-medium text-[#94A3B8]">
                    <th className="py-3 px-5">Referencia</th>
                    <th className="py-3 px-4">Pasarela / Tipo</th>
                    <th className="py-3 px-4">Comprador</th>
                    <th className="py-3 px-4">Estado</th>
                    <th className="py-3 px-4 text-right">Importe</th>
                    <th className="py-3 px-5 text-right">Gestión</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-xs">
                  {paymentTransactions.map((tx) => (
                    <tr key={tx.id}>
                      <td className="py-3 px-5">
                        <p className="font-mono text-[#60A5FA]">{tx.providerReference}</p>
                        <p className="text-[11px] text-[#64748B]">
                          {tx.createdAt.slice(0, 16).replace('T', ' ')}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="text-white font-medium">
                          {tx.provider.toUpperCase()} ({tx.mode})
                        </p>
                        <p className="text-[#94A3B8]">
                          {tx.kind === 'seller-plan'
                            ? `Plan ${tx.planTier}`
                            : `Orden #${tx.orderNumber}`}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-[#CBD5E1]">
                        <p>{tx.buyerName}</p>
                        <p className="text-[11px] text-[#94A3B8]">{tx.buyerEmail}</p>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`font-medium ${
                            tx.status === 'aprobado'
                              ? 'text-emerald-400'
                              : tx.status === 'pendiente' || tx.status === 'creado'
                              ? 'text-amber-300'
                              : 'text-rose-400'
                          }`}
                        >
                          {tx.status}
                        </span>
                        {tx.webhookVerified && (
                          <p className="text-[10px] text-emerald-400/80">
                            Webhook verificado
                          </p>
                        )}
                        {tx.failureReason && (
                          <p className="text-[10px] text-rose-300 max-w-xs">
                            {tx.failureReason}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-white tabular-nums">
                        {formatMoney(tx.amount, tx.currency)}
                      </td>
                      <td className="py-3 px-5 text-right">
                        {tx.status === 'aprobado' && (
                          <button
                            type="button"
                            onClick={() => {
                              setRefundTxId(tx.id);
                              setRefundReason('');
                              setRefundIsDispute(false);
                              setRefundExecuteGateway(tx.provider !== 'wompi');
                            }}
                            className="h-8 rounded border border-rose-500/30 bg-rose-500/10 px-2.5 text-[11px] text-rose-200 hover:bg-rose-500/20 cursor-pointer"
                          >
                            Reembolso / Disputa
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Refund Modal */}
        {refundTxId && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#111118] p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-semibold text-white">
                  Registrar reembolso o disputa
                </h3>
                <button
                  type="button"
                  onClick={() => setRefundTxId(null)}
                  className="text-[#94A3B8] hover:text-white cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <input
                type="text"
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder="Motivo del reembolso o disputa"
                className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
              />
              <label className="flex items-center gap-2 text-xs text-[#CBD5E1] cursor-pointer">
                <input
                  type="checkbox"
                  checked={refundExecuteGateway}
                  onChange={(e) => setRefundExecuteGateway(e.target.checked)}
                  className="accent-[#7C3AED]"
                />
                <span>Ejecutar reembolso automático en Stripe/PayPal (si aplica)</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-[#CBD5E1] cursor-pointer">
                <input
                  type="checkbox"
                  checked={refundIsDispute}
                  onChange={(e) => setRefundIsDispute(e.target.checked)}
                  className="accent-[#7C3AED]"
                />
                <span>Marcar como disputa / contracargo</span>
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRefundTxId(null)}
                  className="h-9 rounded-lg border border-white/10 px-4 text-xs text-[#CBD5E1] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={processingRefund}
                  onClick={async () => {
                    setProcessingRefund(true);
                    try {
                      await apiFetch(`/api/admin/payments/${refundTxId}/refund`, {
                        method: 'POST',
                        body: JSON.stringify({
                          reason: refundReason,
                          executeGatewayRefund: refundExecuteGateway,
                          isDispute: refundIsDispute,
                        }),
                      });
                      setRefundTxId(null);
                      await onRefresh();
                      onNotify('Operación de reembolso/disputa registrada.');
                    } catch (err) {
                      onError(
                        err instanceof Error ? err.message : 'Error procesando reembolso.'
                      );
                    } finally {
                      setProcessingRefund(false);
                    }
                  }}
                  className="h-9 rounded-lg bg-rose-600 px-4 text-xs font-medium text-white hover:bg-rose-500 disabled:opacity-60 cursor-pointer"
                >
                  {processingRefund ? 'Procesando...' : 'Confirmar operación'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // 4. EMAILS, SMTP DIAGNOSTICS & CAMPAIGNS TAB
  if (activeTab === 'correos') {
    return (
      <div className="space-y-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 rounded-xl border border-white/[0.08] bg-[#111118] p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-[#60A5FA]" />
                <h2 className="font-display text-lg font-semibold text-white">
                  Servicio SMTP real
                </h2>
              </div>
              <span
                className={`rounded px-2 py-0.5 font-medium ${
                  smtpStatus?.configured
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-amber-500/15 text-amber-200'
                }`}
              >
                {smtpStatus?.configured ? 'SMTP Configurado' : 'No configurado'}
              </span>
            </div>
            <p className="text-[#94A3B8]">
              Servidor:{' '}
              <span className="font-mono text-white">
                {smtpStatus?.host || 'Sin SMTP_HOST'}
              </span>
            </p>
            <p className="text-[#94A3B8]">
              Remitente:{' '}
              <span className="font-mono text-white">
                {smtpStatus?.from || 'Sin SMTP_FROM / SMTP_USER'}
              </span>
            </p>
            <p className="text-[#CBD5E1] leading-relaxed">
              Los correos de verificación, recuperación, compras, retiros y campañas registran su estado real (<code className="text-white">enviado</code>, <code className="text-white">fallido</code> o <code className="text-white">no_configurado</code>) sin simular envíos exitosos.
            </p>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSendingCampaign(true);
              try {
                const res = await apiFetch<{
                  sent: number;
                  failed: number;
                  notConfigured: number;
                  skippedOptOut: number;
                }>('/api/admin/emails/send-campaign', {
                  method: 'POST',
                  body: JSON.stringify({
                    subject: campSubject,
                    title: campTitle || campSubject,
                    message: campMessage,
                    preferenceType: campPrefType,
                  }),
                });
                setCampSubject('');
                setCampTitle('');
                setCampMessage('');
                await onRefresh();
                onNotify(
                  `Campaña procesada: enviados=${res.sent}, sin_smtp=${res.notConfigured}, fallidos=${res.failed}, excluidos_por_opt_out=${res.skippedOptOut}.`
                );
              } catch (err) {
                onError(err instanceof Error ? err.message : 'Error enviando campaña.');
              } finally {
                setSendingCampaign(false);
              }
            }}
            className="lg:col-span-7 rounded-xl border border-white/[0.08] bg-[#111118] p-6 space-y-3.5"
          >
            <h2 className="font-display text-lg font-semibold text-white">
              Enviar comunicado comercial (respeta baja/opt-out)
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={campSubject}
                onChange={(e) => setCampSubject(e.target.value)}
                placeholder="Asunto del correo"
                className="h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
              />
              <select
                value={campPrefType}
                onChange={(e) =>
                  setCampPrefType(e.target.value as typeof campPrefType)
                }
                className="h-9 rounded-lg border border-white/10 bg-[#09090D] px-2.5 text-xs text-white"
              >
                <option value="marketingNews">Novedades del catálogo</option>
                <option value="featuredProducts">Productos destacados</option>
                <option value="platformUpdates">Actualizaciones de plataforma</option>
                <option value="promotions">Promociones y planes</option>
              </select>
            </div>
            <input
              type="text"
              value={campTitle}
              onChange={(e) => setCampTitle(e.target.value)}
              placeholder="Encabezado interno (opcional)"
              className="h-9 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
            />
            <textarea
              rows={3}
              required
              value={campMessage}
              onChange={(e) => setCampMessage(e.target.value)}
              placeholder="Contenido del comunicado (incluirá automáticamente enlace de cancelación de suscripción)..."
              className="w-full rounded-lg border border-white/10 bg-[#09090D] p-3 text-xs text-white"
            />
            <button
              type="submit"
              disabled={sendingCampaign}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#7C3AED] px-4 text-xs font-medium text-white hover:bg-[#6D28D9] disabled:opacity-60 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{sendingCampaign ? 'Enviando...' : 'Enviar comunicado'}</span>
            </button>
          </form>
        </div>

        {/* Email Delivery Logs */}
        <div className="rounded-xl border border-white/[0.08] bg-[#111118] overflow-hidden">
          <div className="border-b border-white/[0.08] px-6 py-4">
            <h3 className="font-display text-lg font-semibold text-white">
              Registro real de correos ({emailLogs.length})
            </h3>
          </div>
          {emailLogs.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#94A3B8]">
              Aún no se han despachado correos desde la plataforma.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs font-medium text-[#94A3B8]">
                    <th className="py-3 px-5">Fecha</th>
                    <th className="py-3 px-4">Destinatario</th>
                    <th className="py-3 px-4">Evento / Asunto</th>
                    <th className="py-3 px-5 text-right">Estado real</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-xs">
                  {emailLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-3 px-5 font-mono text-[#94A3B8]">
                        {log.createdAt.slice(0, 16).replace('T', ' ')}
                      </td>
                      <td className="py-3 px-4 text-white">{log.recipient}</td>
                      <td className="py-3 px-4">
                        <p className="text-[#CBD5E1]">{log.subject}</p>
                        <p className="text-[11px] text-[#64748B]">
                          {log.eventType} ({log.category})
                        </p>
                      </td>
                      <td className="py-3 px-5 text-right">
                        <span
                          className={`font-medium ${
                            log.status === 'enviado'
                              ? 'text-emerald-400'
                              : log.status === 'no_configurado'
                              ? 'text-amber-300'
                              : 'text-rose-400'
                          }`}
                        >
                          {log.status}
                        </span>
                        {log.errorMessage && (
                          <p className="text-[10px] text-[#94A3B8] max-w-xs ml-auto">
                            {log.errorMessage}
                          </p>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  // 5. OFFICIAL COMPANY CONTACTS TAB
  if (activeTab === 'contactos-empresa' && contactDraft) {
    const toggleVis = (key: keyof CompanyContactVisibility) => {
      setContactDraft({
        ...contactDraft,
        visibility: {
          ...contactDraft.visibility,
          [key]: !contactDraft.visibility[key],
        },
      });
    };

    const renderField = (
      label: string,
      field: keyof CompanyContactConfig,
      visKey: keyof CompanyContactVisibility,
      placeholder: string
    ) => (
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs font-medium text-[#CBD5E1]">{label}</label>
          <button
            type="button"
            onClick={() => toggleVis(visKey)}
            className={`rounded px-2 py-0.5 text-[10px] font-medium cursor-pointer ${
              contactDraft.visibility[visKey]
                ? 'bg-emerald-500/15 text-emerald-300'
                : 'bg-white/10 text-[#94A3B8]'
            }`}
          >
            {contactDraft.visibility[visKey] ? 'Público' : 'Privado'}
          </button>
        </div>
        <input
          type="text"
          value={String(contactDraft[field] || '')}
          onChange={(e) =>
            setContactDraft({ ...contactDraft, [field]: e.target.value })
          }
          placeholder={placeholder}
          className="h-9 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
        />
      </div>
    );

    return (
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setSavingContacts(true);
          try {
            await apiFetch('/api/admin/company-contacts', {
              method: 'PUT',
              body: JSON.stringify(contactDraft),
            });
            await onRefresh();
            await onMarketplaceRefresh();
            onNotify('Información oficial de contacto actualizada.');
          } catch (err) {
            onError(
              err instanceof Error ? err.message : 'Error guardando contactos.'
            );
          } finally {
            setSavingContacts(false);
          }
        }}
        className="rounded-xl border border-white/[0.08] bg-[#111118] p-6 sm:p-8 space-y-6 max-w-5xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-[#A78BFA]" />
              <h2 className="font-display text-xl font-semibold text-white">
                Información de contacto oficial de la empresa
              </h2>
            </div>
            <p className="text-xs text-[#94A3B8]">
              Solo los campos con estado <strong>Público</strong> y con información real ingresada aparecerán en la página de Contacto y en el pie de página.
            </p>
          </div>
          {companyContacts?.updatedAt && (
            <span className="font-mono text-[11px] text-[#64748B]">
              Actualizado: {companyContacts.updatedAt.slice(0, 10)}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {renderField(
            'Nombre comercial',
            'commercialName',
            'commercialName',
            'Sound Lab Beats'
          )}
          {renderField(
            'Nombre del estudio principal',
            'mainStudioName',
            'mainStudioName',
            'Ej. Sound Lab Studio Medellín'
          )}
          {renderField(
            'Correo de atención al cliente',
            'customerServiceEmail',
            'customerServiceEmail',
            'Tu correo real de atención'
          )}
          {renderField(
            'Correo de soporte técnico',
            'technicalSupportEmail',
            'technicalSupportEmail',
            'Tu correo real de soporte'
          )}
          {renderField(
            'Teléfono de contacto',
            'phone',
            'phone',
            'Tu teléfono oficial'
          )}
          {renderField(
            'WhatsApp oficial',
            'whatsapp',
            'whatsapp',
            '+57 ...'
          )}
          {renderField(
            'Línea de producción',
            'productionLine',
            'productionLine',
            'Línea directa estudio'
          )}
          {renderField(
            'Dirección principal',
            'mainStudioAddress',
            'address',
            'Dirección física real (opcional)'
          )}
          {renderField('Ciudad', 'city', 'cityState', 'Ej. Medellín')}
          {renderField(
            'Departamento / Estado',
            'departmentOrState',
            'cityState',
            'Ej. Antioquia'
          )}
          {renderField('País', 'country', 'countryPostal', 'Ej. Colombia')}
          {renderField('Código postal', 'postalCode', 'countryPostal', 'Código postal')}
          {renderField(
            'Horario de atención',
            'businessHours',
            'businessHours',
            'Ej. Lun a Vie 9:00 AM - 6:00 PM COT'
          )}
          {renderField(
            'Sitio web oficial',
            'websiteUrl',
            'websiteUrl',
            'https://tudominio.com'
          )}
        </div>

        {/* Company Social Links */}
        <div className="space-y-3 pt-4 border-t border-white/[0.06]">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-white">
              Redes sociales oficiales de la empresa
            </h3>
            <button
              type="button"
              onClick={() => toggleVis('socialLinks')}
              className={`rounded px-2 py-0.5 text-[10px] font-medium cursor-pointer ${
                contactDraft.visibility.socialLinks
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-white/10 text-[#94A3B8]'
              }`}
            >
              {contactDraft.visibility.socialLinks ? 'Públicas' : 'Privadas'}
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <select
              value={newSocialPlatform}
              onChange={(e) =>
                setNewSocialPlatform(e.target.value as SocialPlatform)
              }
              className="sm:col-span-3 h-9 rounded-lg border border-white/10 bg-[#09090D] px-2.5 text-xs text-white"
            >
              {SOCIAL_PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={newSocialHandle}
              onChange={(e) => setNewSocialHandle(e.target.value)}
              placeholder="@soundlabbeats"
              className="sm:col-span-3 h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
            />
            <input
              type="text"
              value={newSocialUrl}
              onChange={(e) => setNewSocialUrl(e.target.value)}
              placeholder="https://..."
              className="sm:col-span-4 h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
            />
            <button
              type="button"
              onClick={() => {
                if (!newSocialHandle.trim() || !newSocialUrl.trim()) return;
                setContactDraft({
                  ...contactDraft,
                  socialLinks: [
                    ...contactDraft.socialLinks,
                    {
                      id: `csoc-${Date.now()}`,
                      platform: newSocialPlatform,
                      handle: newSocialHandle.trim(),
                      url: newSocialUrl.trim().startsWith('http')
                        ? newSocialUrl.trim()
                        : `https://${newSocialUrl.trim()}`,
                    },
                  ],
                });
                setNewSocialHandle('');
                setNewSocialUrl('');
              }}
              className="sm:col-span-2 inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-[#1E1E2E] text-xs font-medium text-white cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Añadir
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {contactDraft.socialLinks.map((s: SocialLink) => (
              <span
                key={s.id}
                className="inline-flex items-center gap-2 rounded-md border border-white/10 bg-[#151520] px-2.5 py-1 text-xs text-white"
              >
                {s.platform}: {s.handle}
                <button
                  type="button"
                  onClick={() =>
                    setContactDraft({
                      ...contactDraft,
                      socialLinks: contactDraft.socialLinks.filter(
                        (x) => x.id !== s.id
                      ),
                    })
                  }
                  className="text-[#94A3B8] hover:text-rose-400 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        </div>

        <button
          type="submit"
          disabled={savingContacts}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#7C3AED] px-6 text-sm font-medium text-white hover:bg-[#6D28D9] disabled:opacity-60 cursor-pointer"
        >
          <CheckCircle2 className="h-4 w-4" />
          <span>
            {savingContacts ? 'Guardando...' : 'Guardar información de contacto'}
          </span>
        </button>
      </form>
    );
  }

  // 6. OWNER SECURITY TAB (2FA TOTP, Session Rules & Password Rotation)
  if (activeTab === 'seguridad-owner') {
    if (!isOwner) {
      return (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-8 text-center text-sm text-rose-200">
          Acceso exclusivo para la cuenta OWNER principal de Sound Lab Beats.
        </div>
      );
    }

    const twoFactorActive = Boolean(currentUser?.twoFactorEnabled);

    return (
      <div className="space-y-6">
        <div className="rounded-xl border border-[#60A5FA]/30 bg-[#101624] p-5 space-y-2 text-xs">
          <div className="flex items-center gap-2 font-semibold text-[#93C5FD]">
            <ShieldCheck className="h-4 w-4" />
            <span>Protección reforzada de cuenta OWNER</span>
          </div>
          <p className="text-[#CBD5E1] leading-relaxed">
            Sesiones firmadas con expiración reducida de 4 horas, revocación inmediata en servidor al cerrar sesión, bloqueo temporal ante 5 intentos fallidos y auditoría obligatoria de accesos.
          </p>
          {currentUser?.lastLoginAt && (
            <p className="font-mono text-[11px] text-[#94A3B8]">
              Último inicio de sesión: {currentUser.lastLoginAt.slice(0, 19).replace('T', ' ')} UTC
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* 2FA TOTP Control */}
          <div className="lg:col-span-6 rounded-xl border border-white/[0.08] bg-[#111118] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-[#A78BFA]" />
                <h2 className="font-display text-lg font-semibold text-white">
                  Autenticación en dos pasos (2FA)
                </h2>
              </div>
              <span
                className={`rounded px-2.5 py-0.5 text-xs font-medium ${
                  twoFactorActive
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-amber-500/15 text-amber-200'
                }`}
              >
                {twoFactorActive ? '2FA Activo' : '2FA Inactivo'}
              </span>
            </div>

            {recoveryCodesShown && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 space-y-2 text-xs">
                <p className="font-semibold text-amber-200">
                  Guarda estos 8 códigos de recuperación de un solo uso ahora (no se volverán a mostrar):
                </p>
                <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px] text-white">
                  {recoveryCodesShown.map((code) => (
                    <span
                      key={code}
                      className="rounded border border-white/10 bg-[#09090D] px-2.5 py-1 text-center"
                    >
                      {code}
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(recoveryCodesShown.join('\n')).catch(() => {});
                    onNotify('Códigos de recuperación copiados.');
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded bg-white/10 px-3 text-[11px] text-white cursor-pointer"
                >
                  <Copy className="h-3 w-3" /> Copiar códigos
                </button>
              </div>
            )}

            {!twoFactorActive ? (
              !totpSetupData ? (
                <div className="space-y-3 text-xs text-[#94A3B8]">
                  <p>
                    Vincula Google Authenticator, Authy o 1Password para solicitar un código TOTP de 6 dígitos cada vez que inicies sesión como propietario.
                  </p>
                  <button
                    type="button"
                    disabled={secLoading}
                    onClick={async () => {
                      setSecLoading(true);
                      try {
                        const res = await apiFetch<{ secret: string; otpauthUrl: string }>(
                          '/api/owner/security/2fa/setup',
                          { method: 'POST' }
                        );
                        setTotpSetupData(res);
                        setRecoveryCodesShown(null);
                      } catch (err) {
                        onError(
                          err instanceof Error ? err.message : 'Error generando clave 2FA.'
                        );
                      } finally {
                        setSecLoading(false);
                      }
                    }}
                    className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#7C3AED] px-4 text-xs font-medium text-white hover:bg-[#6D28D9] disabled:opacity-60 cursor-pointer"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    <span>Configurar 2FA ahora</span>
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setSecLoading(true);
                    try {
                      const res = await apiFetch<{
                        user: UserAccount;
                        recoveryCodes: string[];
                      }>('/api/owner/security/2fa/enable', {
                        method: 'POST',
                        body: JSON.stringify({ code: totpVerifyCode }),
                      });
                      setTotpSetupData(null);
                      setTotpVerifyCode('');
                      setRecoveryCodesShown(res.recoveryCodes);
                      onOwnerUpdated?.(res.user);
                      await onRefresh();
                      onNotify('2FA activado correctamente en cuenta OWNER.');
                    } catch (err) {
                      onError(
                        err instanceof Error ? err.message : 'Código de activación inválido.'
                      );
                    } finally {
                      setSecLoading(false);
                    }
                  }}
                  className="space-y-3 text-xs"
                >
                  <div className="rounded-lg border border-white/10 bg-[#09090D] p-3 space-y-2">
                    <p className="text-[#CBD5E1]">
                      1. Añade esta clave secreta manualmente en tu app autenticadora (o copia el enlace <code className="text-[#60A5FA]">otpauth://</code>):
                    </p>
                    <p className="font-mono text-sm font-semibold text-white tracking-wider break-all">
                      {totpSetupData.secret}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(totpSetupData.otpauthUrl).catch(() => {});
                        onNotify('Enlace otpauth:// copiado.');
                      }}
                      className="inline-flex h-7 items-center gap-1 rounded border border-white/10 px-2.5 text-[11px] text-[#CBD5E1] hover:text-white cursor-pointer"
                    >
                      <Copy className="h-3 w-3" /> Copiar URI otpauth://
                    </button>
                  </div>

                  <div>
                    <label className="block text-[#CBD5E1] mb-1">
                      2. Ingresa el código actual de 6 dígitos para confirmar
                    </label>
                    <input
                      type="text"
                      required
                      value={totpVerifyCode}
                      onChange={(e) => setTotpVerifyCode(e.target.value)}
                      placeholder="123456"
                      className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-sm text-white"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setTotpSetupData(null)}
                      className="h-9 rounded-lg border border-white/10 px-3 text-xs text-[#CBD5E1] cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={secLoading}
                      className="h-9 rounded-lg bg-emerald-600 px-4 text-xs font-medium text-white hover:bg-emerald-500 cursor-pointer"
                    >
                      Activar 2FA
                    </button>
                  </div>
                </form>
              )
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setSecLoading(true);
                  try {
                    const res = await apiFetch<{ user: UserAccount }>(
                      '/api/owner/security/2fa/disable',
                      {
                        method: 'POST',
                        body: JSON.stringify({ password: disable2faPassword }),
                      }
                    );
                    setDisable2faPassword('');
                    setRecoveryCodesShown(null);
                    onOwnerUpdated?.(res.user);
                    await onRefresh();
                    onNotify('2FA desactivado en cuenta OWNER.');
                  } catch (err) {
                    onError(
                      err instanceof Error ? err.message : 'No se pudo desactivar 2FA.'
                    );
                  } finally {
                    setSecLoading(false);
                  }
                }}
                className="space-y-3 text-xs"
              >
                <p className="text-[#94A3B8]">
                  La verificación 2FA está activa para tu inicio de sesión. Si necesitas desactivarla, confirma tu contraseña actual:
                </p>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={disable2faPassword}
                  onChange={(e) => setDisable2faPassword(e.target.value)}
                  placeholder="Contraseña actual OWNER"
                  className="h-9 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
                />
                <button
                  type="submit"
                  disabled={secLoading}
                  className="h-9 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 text-xs font-medium text-rose-200 hover:bg-rose-500/20 cursor-pointer"
                >
                  Desactivar 2FA
                </button>
              </form>
            )}
          </div>

          {/* Change OWNER Password */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (newOwnerPass !== confirmOwnerPass) {
                onError('Las nuevas contraseñas no coinciden.');
                return;
              }
              setSecLoading(true);
              try {
                const res = await apiFetch<{ token: string; user: UserAccount }>(
                  '/api/owner/security/change-password',
                  {
                    method: 'POST',
                    body: JSON.stringify({
                      currentPassword: currentOwnerPass,
                      newPassword: newOwnerPass,
                    }),
                  }
                );
                setAuthToken(res.token);
                onOwnerUpdated?.(res.user);
                setCurrentOwnerPass('');
                setNewOwnerPass('');
                setConfirmOwnerPass('');
                await onRefresh();
                onNotify('Contraseña OWNER actualizada y sesiones anteriores revocadas.');
              } catch (err) {
                onError(
                  err instanceof Error ? err.message : 'Error cambiando la contraseña.'
                );
              } finally {
                setSecLoading(false);
              }
            }}
            className="lg:col-span-6 rounded-xl border border-white/[0.08] bg-[#111118] p-6 space-y-4"
          >
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[#60A5FA]" />
              <h2 className="font-display text-lg font-semibold text-white">
                Cambiar contraseña OWNER
              </h2>
            </div>
            <p className="text-xs text-[#94A3B8]">
              Al actualizar tu contraseña se invalidan automáticamente todas las sesiones previas en otros dispositivos.
            </p>
            <div>
              <label className="block text-xs text-[#CBD5E1] mb-1">
                Contraseña actual
              </label>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={currentOwnerPass}
                onChange={(e) => setCurrentOwnerPass(e.target.value)}
                className="h-9 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#CBD5E1] mb-1">
                  Nueva contraseña (mín. 10)
                </label>
                <input
                  type="password"
                  required
                  minLength={10}
                  autoComplete="new-password"
                  value={newOwnerPass}
                  onChange={(e) => setNewOwnerPass(e.target.value)}
                  className="h-9 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-[#CBD5E1] mb-1">
                  Confirmar nueva contraseña
                </label>
                <input
                  type="password"
                  required
                  minLength={10}
                  autoComplete="new-password"
                  value={confirmOwnerPass}
                  onChange={(e) => setConfirmOwnerPass(e.target.value)}
                  className="h-9 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={secLoading}
              className="h-10 rounded-lg bg-[#7C3AED] px-5 text-xs font-medium text-white hover:bg-[#6D28D9] disabled:opacity-60 cursor-pointer"
            >
              Actualizar contraseña OWNER
            </button>
          </form>
        </div>
      </div>
    );
  }

  // 7. AUDIT LOGS TAB
  return (
    <div className="rounded-xl border border-white/[0.08] bg-[#111118] overflow-hidden">
      <div className="flex items-center justify-between border-b border-white/[0.08] px-6 py-4">
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4 text-[#60A5FA]" />
          <h2 className="font-display text-lg font-semibold text-white">
            Auditoría de operaciones críticas ({auditLogs.length})
          </h2>
        </div>
        <ShieldCheck className="h-4 w-4 text-emerald-400" />
      </div>

      {auditLogs.length === 0 ? (
        <div className="p-8 text-center text-xs text-[#94A3B8]">
          Sin eventos de auditoría registrados todavía.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/[0.08] text-xs font-medium text-[#94A3B8]">
                <th className="py-3 px-5">Fecha / Hora</th>
                <th className="py-3 px-4">Actor</th>
                <th className="py-3 px-4">Acción</th>
                <th className="py-3 px-5">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] text-xs">
              {auditLogs.map((entry) => (
                <tr key={entry.id}>
                  <td className="py-3 px-5 font-mono text-[#94A3B8]">
                    {entry.timestamp.slice(0, 19).replace('T', ' ')}
                  </td>
                  <td className="py-3 px-4 text-[#A78BFA]">
                    {entry.actorRole} ({entry.actorId})
                  </td>
                  <td className="py-3 px-4 font-mono text-[#60A5FA]">
                    {entry.action}
                  </td>
                  <td className="py-3 px-5 text-white">{entry.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
