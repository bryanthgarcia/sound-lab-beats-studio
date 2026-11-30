import React, { useEffect, useState } from 'react';
import {
  Award,
  Check,
  Disc3,
  DollarSign,
  Eye,
  Flag,
  KeyRound,
  Lock,
  Percent,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type {
  AccountRecoveryRequest,
  AuditLogEntry,
  CategoryItem,
  CompanyContactConfig,
  EmailLogEntry,
  FeedReport,
  GenreItem,
  MusicProduct,
  OrderRecord,
  OwnerCreatorProfile,
  PaymentProviderInfo,
  PaymentTransaction,
  PlatformSettings,
  ProjectLink,
  SellerPlanConfig,
  SocialLink,
  SocialPlatform,
  SupportReport,
  UserAccount,
  VendorApplication,
  VendorPlanPurchase,
  VendorProfile,
  WithdrawalRequest,
} from '../types';
import { apiFetch } from '../utils/api';
import {
  SUPPORTED_CURRENCIES,
  formatCOP,
  formatCurrencyTotalsList,
  formatMoney,
} from '../utils/formatters';
import {
  AdminFinanceTabs,
  type AdminFinanceTabId,
  type OwnerWalletSummary,
} from './AdminFinanceTabs';
import { ArtistBadge } from './ArtistBadge';
import { BadgeManagerModal } from './BadgeManagerModal';

interface AdminDashboardPayload {
  settings: PlatformSettings;
  companyContacts?: CompanyContactConfig;
  ownerProfile: OwnerCreatorProfile;
  sellerPlans?: SellerPlanConfig[];
  paymentProviders?: PaymentProviderInfo[];
  paymentMode?: 'test' | 'live';
  paymentTransactions?: PaymentTransaction[];
  planPurchases?: VendorPlanPurchase[];
  ownerWallet?: OwnerWalletSummary;
  smtpStatus?: { configured: boolean; host: string; from: string };
  smsStatus?: { configured: boolean; provider: string; from: string };
  emailLogs?: EmailLogEntry[];
  auditLogs?: AuditLogEntry[];
  categories: CategoryItem[];
  genres: GenreItem[];
  vendors: VendorProfile[];
  applications: VendorApplication[];
  products: MusicProduct[];
  users: UserAccount[];
  orders: OrderRecord[];
  withdrawals: WithdrawalRequest[];
  supportReports?: SupportReport[];
  feedReports?: FeedReport[];
  accountRecoveryRequests?: AccountRecoveryRequest[];
  feedPostsCount?: number;
}

export type AdminTab =
  | 'resumen'
  | 'cartera-propietario'
  | 'comisiones'
  | 'planes'
  | 'pagos-pasarelas'
  | 'vendedores'
  | 'productos'
  | 'catalogo-config'
  | 'pedidos-retiros'
  | 'usuarios'
  | 'recuperacion-cuentas'
  | 'moderacion-feed'
  | 'correos'
  | 'contactos-empresa'
  | 'perfil-propietario'
  | 'seguridad-owner'
  | 'auditoria';

interface AdminPanelProps {
  currentUser: UserAccount | null;
  activeTab?: AdminTab;
  onTabChange?: (tab: AdminTab) => void;
  onUserUpdated: (user: UserAccount) => void;
  onBackHome: () => void;
  onMarketplaceRefresh: () => Promise<void>;
  onInspectProfile?: (target: {
    userId: string;
    vendorId?: string;
    isOwner?: boolean;
  }) => void;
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

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.readAsDataURL(file);
  });
}

export const AdminPanel: React.FC<AdminPanelProps> = ({
  currentUser,
  activeTab: controlledActiveTab,
  onTabChange,
  onUserUpdated,
  onBackHome,
  onMarketplaceRefresh,
  onInspectProfile,
}) => {
  const [internalActiveTab, setInternalActiveTab] = useState<AdminTab>('resumen');
  const activeTab = controlledActiveTab ?? internalActiveTab;
  const setActiveTab = (tab: AdminTab) => {
    if (onTabChange) {
      onTabChange(tab);
    } else {
      setInternalActiveTab(tab);
    }
  };

  const [dashboard, setDashboard] = useState<AdminDashboardPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Commission & Settings state
  const [globalRateDraft, setGlobalRateDraft] = useState('10');
  const [autoApproveDraft, setAutoApproveDraft] = useState(true);
  const [refExchangeDraft, setRefExchangeDraft] = useState('');
  const [vendorCommissionDrafts, setVendorCommissionDrafts] = useState<
    Record<string, string>
  >({});

  // Categories & Genres creation
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategorySub, setNewCategorySub] = useState('');
  const [newGenreName, setNewGenreName] = useState('');

  // Bryanth Garcia Official Profile editor
  const [ownerTitle, setOwnerTitle] = useState('');
  const [ownerBio, setOwnerBio] = useState('');
  const [ownerArtistPres, setOwnerArtistPres] = useState('');
  const [ownerFounderPres, setOwnerFounderPres] = useState('');
  const [ownerContactEmail, setOwnerContactEmail] = useState('');
  const [ownerAvatar, setOwnerAvatar] = useState('');
  const [ownerCover, setOwnerCover] = useState('');
  const [ownerSocials, setOwnerSocials] = useState<SocialLink[]>([]);
  const [ownerProjects, setOwnerProjects] = useState<ProjectLink[]>([]);

  // New social / project inputs
  const [socPlatform, setSocPlatform] = useState<SocialPlatform>('Instagram');
  const [socHandle, setSocHandle] = useState('');
  const [socUrl, setSocUrl] = useState('');
  const [projTitle, setProjTitle] = useState('');
  const [projPlatform, setProjPlatform] = useState('Spotify');
  const [projUrl, setProjUrl] = useState('');

  // Real vendor withdrawal processing drafts
  const [wdrRefDrafts, setWdrRefDrafts] = useState<Record<string, string>>({});
  const [wdrNoteDrafts, setWdrNoteDrafts] = useState<Record<string, string>>({});

  // Owner-exclusive verification badge management state
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [badgeModalUser, setBadgeModalUser] = useState<UserAccount | null>(null);
  const [recoveryReviewNotes, setRecoveryReviewNotes] = useState<Record<string, string>>({});
  const [recoveryTargetUserIds, setRecoveryTargetUserIds] = useState<Record<string, string>>({});

  const isOwner = currentUser?.role === 'OWNER';
  const isAuthorizedAdmin = Boolean(
    currentUser && (currentUser.role === 'OWNER' || currentUser.role === 'admin')
  );

  const notify = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  };

  const loadAdminDashboard = async () => {
    if (!isAuthorizedAdmin) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await apiFetch<AdminDashboardPayload>('/api/admin/dashboard');
      setDashboard(data);
      setGlobalRateDraft(String(data.settings.globalCommissionRate));
      setAutoApproveDraft(data.settings.autoApproveVendorProducts);
      setRefExchangeDraft(
        data.settings.referenceExchangeRateCOPPerUSD
          ? String(data.settings.referenceExchangeRateCOPPerUSD)
          : ''
      );

      setOwnerTitle(data.ownerProfile.title);
      setOwnerBio(data.ownerProfile.bio);
      setOwnerArtistPres(data.ownerProfile.artistPresentation);
      setOwnerFounderPres(data.ownerProfile.founderPresentation);
      setOwnerContactEmail(data.ownerProfile.publicContactEmail);
      setOwnerAvatar(data.ownerProfile.avatarUrl);
      setOwnerCover(data.ownerProfile.coverUrl);
      setOwnerSocials(data.ownerProfile.socialLinks || []);
      setOwnerProjects(data.ownerProfile.projectLinks || []);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Error cargando Panel Administrativo.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAdminDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, currentUser?.role]);

  // STRICT PRIVATE ROUTE GUARD (No public login form; only 403 block for unauthorized visitors)
  if (!isAuthorizedAdmin) {
    return (
      <section className="mx-auto max-w-md px-4 sm:px-6 py-20">
        <div className="rounded-2xl border border-rose-500/25 bg-[#111118] p-8 text-center space-y-5 shadow-2xl">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10">
            <Lock className="h-6 w-6 text-rose-300" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <p className="font-mono text-xs font-semibold text-rose-300">403</p>
            <h1 className="font-display text-2xl font-semibold text-white">
              Acceso restringido
            </h1>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              Esta sección privada está disponible únicamente para cuentas con autorización verificada dentro de Sound Lab Beats.
            </p>
          </div>
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex h-10 items-center justify-center rounded-lg bg-[#7C3AED] px-5 text-xs font-medium text-white hover:bg-[#6D28D9] cursor-pointer"
          >
            Volver al inicio
          </button>
        </div>
      </section>
    );
  }

  if (!dashboard) {
    return (
      <section className="mx-auto max-w-7xl px-4 sm:px-6 py-16 text-center text-sm text-[#94A3B8]">
        {loading ? 'Cargando Panel Administrativo...' : errorMsg || 'Sin datos.'}
      </section>
    );
  }

  const pendingApps = dashboard.applications.filter((a) => a.status === 'pendiente');
  const pendingFeedReportsCount = (dashboard.feedReports || []).filter(
    (r) => r.status === 'pendiente'
  ).length;
  const pendingRecoveryCount = (dashboard.accountRecoveryRequests || []).filter(
    (r) => r.status === 'pendiente'
  ).length;

  // Separated COP, MXN, USD & EUR totals
  const gmvByCurrency = SUPPORTED_CURRENCIES.reduce<Record<string, number>>(
    (acc, code) => {
      acc[code] = dashboard.orders.reduce(
        (s, o) => s + Number(o.currencyTotals?.[code] || 0),
        0
      );
      return acc;
    },
    { COP: 0, MXN: 0, USD: 0, EUR: 0 }
  );

  const feeByCurrency = SUPPORTED_CURRENCIES.reduce<Record<string, number>>(
    (acc, code) => {
      acc[code] = dashboard.orders.reduce(
        (s, o) =>
          s +
          o.items
            .filter((i) => i.currency === code)
            .reduce((inner, i) => inner + i.platformFeeAmount, 0),
        0
      );
      return acc;
    },
    { COP: 0, MXN: 0, USD: 0, EUR: 0 }
  );

  // Live preview of global commission rule
  const previewRate = Math.max(0, Math.min(50, Number(globalRateDraft) || 0));
  const previewFee = Math.round((300000 * previewRate) / 100);
  const previewNet = 300000 - previewFee;

  return (
    <section className="mx-auto max-w-7xl px-4 sm:px-6 py-10 sm:py-12 space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-6">
        <div className="space-y-1">
          <p className="text-xs font-medium text-[#60A5FA]">
            Panel Administrativo Exclusivo · Propietario Autorizado
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white">
            Administración de Sound Lab Beats
          </h1>
          <p className="text-sm text-[#94A3B8]">
            Propietario: <span className="text-white">{currentUser?.artistAlias}</span> · Exención de comisión propia: <span className="font-mono text-emerald-400">0%</span>
          </p>
        </div>

        <span className="font-mono text-xs text-[#CBD5E1] tabular-nums">
          Solicitudes pendientes: {pendingApps.length}
        </span>
      </div>

      {notice && (
        <div className="rounded-lg border border-[#7C3AED]/40 bg-[#1A142B] px-4 py-3 text-sm text-[#DDD6FE]">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {errorMsg}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#111118] p-1 border border-white/[0.08]">
        {[
          { id: 'resumen', label: 'Resumen' },
          ...(isOwner
            ? [
                { id: 'cartera-propietario', label: 'Mi Cartera' },
                { id: 'comisiones', label: 'Comisiones' },
                { id: 'planes', label: 'Planes Vendedores' },
              ]
            : []),
          { id: 'pagos-pasarelas', label: 'Pagos y Pasarelas' },
          { id: 'vendedores', label: `Vendedores (${pendingApps.length})` },
          { id: 'productos', label: 'Productos' },
          { id: 'catalogo-config', label: 'Categorías y Géneros' },
          { id: 'pedidos-retiros', label: 'Pedidos y Retiros' },
          { id: 'usuarios', label: 'Usuarios' },
          {
            id: 'recuperacion-cuentas',
            label: `Recuperación cuentas (${pendingRecoveryCount})`,
          },
          { id: 'moderacion-feed', label: `Moderación Feed (${pendingFeedReportsCount})` },
          ...(isOwner
            ? [
                { id: 'correos', label: 'Correos y Campañas' },
                { id: 'contactos-empresa', label: 'Contactos Empresa' },
                { id: 'seguridad-owner', label: 'Seguridad OWNER' },
              ]
            : []),
          { id: 'perfil-propietario', label: 'Perfil BRYANTH GARCIA' },
          { id: 'auditoria', label: 'Auditoría' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as AdminTab)}
            className={`h-9 rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === tab.id
                ? 'bg-[#7C3AED] text-white'
                : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* NEW PRODUCTION & FINANCE TABS */}
      {(activeTab === 'cartera-propietario' ||
        activeTab === 'planes' ||
        activeTab === 'pagos-pasarelas' ||
        activeTab === 'correos' ||
        activeTab === 'contactos-empresa' ||
        activeTab === 'seguridad-owner' ||
        activeTab === 'auditoria') && (
        <AdminFinanceTabs
          activeTab={activeTab as AdminFinanceTabId}
          isOwner={isOwner}
          currentUser={currentUser}
          ownerWallet={dashboard.ownerWallet}
          sellerPlans={dashboard.sellerPlans || []}
          planPurchases={dashboard.planPurchases || []}
          paymentProviders={dashboard.paymentProviders || []}
          paymentMode={dashboard.paymentMode || 'test'}
          paymentTransactions={dashboard.paymentTransactions || []}
          smtpStatus={dashboard.smtpStatus}
          emailLogs={dashboard.emailLogs || []}
          companyContacts={dashboard.companyContacts}
          auditLogs={dashboard.auditLogs || []}
          onRefresh={loadAdminDashboard}
          onMarketplaceRefresh={onMarketplaceRefresh}
          onOwnerUpdated={onUserUpdated}
          onNotify={notify}
          onError={(msg) => setErrorMsg(msg)}
        />
      )}

      {/* TAB 1: Overview */}
      {activeTab === 'resumen' && (
        <div className="space-y-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-emerald-500/25 bg-[#10181A] p-5 space-y-1">
              <div className="flex items-center justify-between text-xs text-emerald-300">
                <span>Ingresos reales propietario</span>
                <DollarSign className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              </div>
              <p className="font-mono text-base font-semibold text-white tabular-nums">
                {formatCurrencyTotalsList(
                  dashboard.ownerWallet?.totalGrossIncome || {
                    COP: 0,
                    MXN: 0,
                    USD: 0,
                    EUR: 0,
                  }
                )}
              </p>
              <p className="text-[11px] text-[#94A3B8]">
                Disponible: {formatCurrencyTotalsList(dashboard.ownerWallet?.available || { COP: 0, MXN: 0, USD: 0, EUR: 0 })}
              </p>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#111118] p-5 space-y-1">
              <div className="flex items-center justify-between text-xs text-[#94A3B8]">
                <span>Volumen total pedidos</span>
                <Percent className="h-4 w-4 text-[#8B5CF6]" aria-hidden="true" />
              </div>
              <p className="font-mono text-base font-semibold text-white tabular-nums">
                {formatCurrencyTotalsList(gmvByCurrency)}
              </p>
              <p className="text-[11px] text-[#60A5FA]">
                Comisiones acumuladas: {formatCurrencyTotalsList(feeByCurrency)}
              </p>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#111118] p-5 space-y-1">
              <div className="flex items-center justify-between text-xs text-[#94A3B8]">
                <span>Vendedores activos</span>
                <UserCheck className="h-4 w-4 text-[#60A5FA]" aria-hidden="true" />
              </div>
              <p className="font-mono text-xl font-semibold text-white tabular-nums">
                {dashboard.vendors.filter((v) => v.status === 'aprobado').length}
              </p>
              <p className="text-xs text-[#64748B]">
                {pendingApps.length} solicitudes pendientes
              </p>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#111118] p-5 space-y-1">
              <div className="flex items-center justify-between text-xs text-[#94A3B8]">
                <span>Pasarelas / Correo SMTP</span>
                <Users className="h-4 w-4 text-[#8B5CF6]" aria-hidden="true" />
              </div>
              <p className="font-mono text-xl font-semibold text-white tabular-nums">
                {(dashboard.paymentProviders || []).filter((p) => p.configured).length}/3 ·{' '}
                {dashboard.smtpStatus?.configured ? 'SMTP OK' : 'Sin SMTP'}
              </p>
              <p className="text-xs text-[#64748B]">
                Modo {(dashboard.paymentMode || 'test').toUpperCase()} · Com. general:{' '}
                {dashboard.settings.globalCommissionRate}%
              </p>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CONFIGURACIÓN DE COMISIONES */}
      {activeTab === 'comisiones' && (
        <div className="space-y-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Global Commission Config */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiFetch('/api/admin/settings', {
                  method: 'PUT',
                  body: JSON.stringify({
                    globalCommissionRate: Number(globalRateDraft),
                    autoApproveVendorProducts: autoApproveDraft,
                    referenceExchangeRateCOPPerUSD: refExchangeDraft
                      ? Number(refExchangeDraft)
                      : null,
                  }),
                });
                await loadAdminDashboard();
                await onMarketplaceRefresh();
                notify('Configuración de comisiones y reglas actualizada.');
              }}
              className="lg:col-span-6 rounded-xl border border-white/[0.08] bg-[#111118] p-6 space-y-5"
            >
              <div>
                <h2 className="font-display text-xl font-semibold text-white">
                  CONFIGURACIÓN DE COMISIONES
                </h2>
                <p className="text-xs text-[#94A3B8] mt-1">
                  Define el porcentaje general cobrado a vendedores externos. Los productos de BRYANTH GARCIA tienen exención permanente del 0%.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                    Porcentaje general de comisión (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    step={0.5}
                    required
                    value={globalRateDraft}
                    onChange={(e) => setGlobalRateDraft(e.target.value)}
                    className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-sm text-white focus:border-[#7C3AED] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                    Comisión cuenta propietario
                  </label>
                  <div className="flex h-10 items-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 font-mono text-sm font-semibold text-emerald-300">
                    0% (Exento)
                  </div>
                </div>
              </div>

              {/* Live Example Calculation */}
              <div className="rounded-lg border border-white/[0.06] bg-[#151520] p-4 space-y-1.5 text-xs">
                <p className="font-medium text-white">
                  Ejemplo de cálculo con venta externa de {formatCOP(300000)}:
                </p>
                <div className="flex justify-between text-[#CBD5E1]">
                  <span>Comisión Sound Lab Beats ({previewRate}%):</span>
                  <span className="font-mono text-[#A78BFA] tabular-nums">
                    {formatCOP(previewFee)}
                  </span>
                </div>
                <div className="flex justify-between text-[#CBD5E1]">
                  <span>Ganancia del vendedor externo:</span>
                  <span className="font-mono text-emerald-400 tabular-nums">
                    {formatCOP(previewNet)}
                  </span>
                </div>
              </div>

              <div className="space-y-2.5 pt-2 border-t border-white/[0.06]">
                <label className="flex items-center gap-2 text-xs text-[#CBD5E1] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoApproveDraft}
                    onChange={(e) => setAutoApproveDraft(e.target.checked)}
                    className="accent-[#7C3AED]"
                  />
                  <span>Aprobar automáticamente productos nuevos de vendedores verificados</span>
                </label>

                <div>
                  <label className="block text-xs text-[#94A3B8] mb-1">
                    Tasa de referencia COP / USD (opcional, vacía = sin conversión)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={refExchangeDraft}
                    onChange={(e) => setRefExchangeDraft(e.target.value)}
                    placeholder="Opcional"
                    className="h-9 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-xs text-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="inline-flex h-10 items-center rounded-lg bg-[#7C3AED] px-5 text-sm font-medium text-white hover:bg-[#6D28D9] cursor-pointer"
              >
                Guardar configuración de comisiones
              </button>
            </form>

            {/* Per-Vendor Custom Commission Table */}
            <div className="lg:col-span-6 rounded-xl border border-white/[0.08] bg-[#111118] overflow-hidden">
              <div className="border-b border-white/[0.08] px-5 py-4">
                <h2 className="font-display text-lg font-semibold text-white">
                  Comisiones individuales por vendedor
                </h2>
                <p className="text-xs text-[#94A3B8]">
                  Deja vacío para usar la comisión general ({dashboard.settings.globalCommissionRate}%).
                </p>
              </div>
              <div className="divide-y divide-white/[0.06]">
                {dashboard.vendors.map((v) => {
                  const draft =
                    vendorCommissionDrafts[v.id] ??
                    (v.customCommissionRate !== null &&
                    v.customCommissionRate !== undefined
                      ? String(v.customCommissionRate)
                      : '');
                  return (
                    <div
                      key={v.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-sm"
                    >
                      <div>
                        <p className="font-medium text-white">{v.producerName}</p>
                        <p className="text-xs text-[#94A3B8]">
                          {v.isOwnerAccount
                            ? 'Propietario · Exención permanente 0%'
                            : v.customCommissionRate !== null &&
                              v.customCommissionRate !== undefined
                            ? `Tarifa personalizada: ${v.customCommissionRate}%`
                            : `Usa tarifa general (${dashboard.settings.globalCommissionRate}%)`}
                        </p>
                      </div>

                      {v.isOwnerAccount ? (
                        <span className="font-mono text-xs font-semibold text-emerald-400">
                          0% FIJO
                        </span>
                      ) : (
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min={0}
                            max={50}
                            step={0.5}
                            value={draft}
                            placeholder="General"
                            onChange={(e) =>
                              setVendorCommissionDrafts((prev) => ({
                                ...prev,
                                [v.id]: e.target.value,
                              }))
                            }
                            className="h-8 w-20 rounded-md border border-white/10 bg-[#09090D] px-2 font-mono text-xs text-white"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/vendors/${v.id}`, {
                                method: 'PUT',
                                body: JSON.stringify({
                                  customCommissionRate:
                                    draft.trim() === '' ? null : Number(draft),
                                }),
                              });
                              await loadAdminDashboard();
                              notify(`Comisión de ${v.producerName} actualizada.`);
                            }}
                            className="h-8 rounded-md bg-[#1D1D2C] px-3 text-xs font-medium text-white hover:bg-[#7C3AED] cursor-pointer"
                          >
                            Aplicar
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Commission History Per Sale Snapshot */}
          <div className="rounded-xl border border-white/[0.08] bg-[#111118] overflow-hidden">
            <div className="border-b border-white/[0.08] px-6 py-4">
              <h2 className="font-display text-lg font-semibold text-white">
                Historial de comisiones aplicadas por venta
              </h2>
              <p className="text-xs text-[#94A3B8]">
                Cada transacción conserva el porcentaje exacto aplicado en el momento de la compra.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs font-medium text-[#94A3B8]">
                    <th className="py-3 px-5">Orden</th>
                    <th className="py-3 px-4">Producto</th>
                    <th className="py-3 px-4">Vendedor</th>
                    <th className="py-3 px-4 text-right">Precio venta</th>
                    <th className="py-3 px-4 text-right">% Aplicado</th>
                    <th className="py-3 px-4 text-right">Comisión plataforma</th>
                    <th className="py-3 px-5 text-right">Ganancia vendedor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-xs">
                  {dashboard.orders.flatMap((order) =>
                    order.items.map((item) => (
                      <tr key={`${order.id}-${item.productId}`}>
                        <td className="py-3 px-5 font-mono text-[#60A5FA] tabular-nums">
                          #{order.orderNumber}
                        </td>
                        <td className="py-3 px-4 text-white font-medium">
                          {item.productTitle}
                        </td>
                        <td className="py-3 px-4 text-[#CBD5E1]">
                          {item.producerName}
                          {item.isOwnerProduct ? ' (Propietario)' : ''}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-white tabular-nums">
                          {formatMoney(item.grossAmount, item.currency)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-[#CBD5E1] tabular-nums">
                          {item.commissionRateApplied}%
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-[#A78BFA] tabular-nums">
                          {formatMoney(item.platformFeeAmount, item.currency)}
                        </td>
                        <td className="py-3 px-5 text-right font-mono text-emerald-400 tabular-nums">
                          {formatMoney(item.sellerNetAmount, item.currency)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Seller Applications & Vendor Management */}
      {activeTab === 'vendedores' && (
        <div className="space-y-8">
          <div className="space-y-3">
            <h2 className="font-display text-lg font-semibold text-white">
              Solicitudes de nuevos vendedores
            </h2>
            {dashboard.applications.map((app) => (
              <div
                key={app.id}
                className="flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-xl border border-white/[0.08] bg-[#111118] p-5"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-[#60A5FA] font-medium">
                      {app.city}, {app.country}
                    </span>
                    <span className="text-[#475569]">·</span>
                    <span className="font-mono text-[#94A3B8]">{app.submittedAt}</span>
                    <span className="text-[#475569]">·</span>
                    <span
                      className={
                        app.status === 'aprobada'
                          ? 'text-emerald-400'
                          : app.status === 'rechazada'
                          ? 'text-rose-400'
                          : 'text-amber-400'
                      }
                    >
                      {app.status}
                    </span>
                  </div>
                  <h3 className="font-display text-lg font-semibold text-white">
                    {app.artistAlias} ({app.applicantName})
                  </h3>
                  <p className="text-xs text-[#CBD5E1]">
                    {app.specialty} · {app.email}
                  </p>
                  <p className="text-sm text-[#94A3B8]">{app.bio}</p>
                </div>

                {app.status === 'pendiente' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/applications/${app.id}/approve`, {
                          method: 'POST',
                        });
                        await loadAdminDashboard();
                        await onMarketplaceRefresh();
                        notify(`${app.artistAlias} aprobado como vendedor.`);
                      }}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#7C3AED] px-4 text-xs font-medium text-white hover:bg-[#6D28D9] cursor-pointer"
                    >
                      <Check className="h-4 w-4" />
                      <span>Aprobar</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/applications/${app.id}/reject`, {
                          method: 'POST',
                        });
                        await loadAdminDashboard();
                        notify(`Solicitud de ${app.artistAlias} rechazada.`);
                      }}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/15 px-4 text-xs font-medium text-[#CBD5E1] hover:text-white cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                      <span>Rechazar</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#111118] overflow-hidden">
            <div className="border-b border-white/[0.08] px-6 py-4">
              <h2 className="font-display text-lg font-semibold text-white">
                Vendedores registrados
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs font-medium text-[#94A3B8]">
                    <th className="py-3 px-5">Productor</th>
                    <th className="py-3 px-4">Plan / Ubicación</th>
                    <th className="py-3 px-4">Verificación identidad</th>
                    <th className="py-3 px-4">Estado</th>
                    <th className="py-3 px-5 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-sm">
                  {dashboard.vendors.map((v) => (
                    <tr key={v.id}>
                      <td className="py-3 px-5 font-medium text-white">
                        <button
                          type="button"
                          onClick={() =>
                            onInspectProfile?.({
                              userId: v.userId,
                              vendorId: v.status === 'aprobado' ? v.id : undefined,
                              isOwner: Boolean(v.isOwnerAccount),
                            })
                          }
                          className="inline-flex items-center gap-2 text-left hover:text-[#A78BFA] transition-colors cursor-pointer group"
                          title="Abrir perfil completo del productor"
                        >
                          <span>{v.producerName}</span>
                          <ArtistBadge vendor={v} size="sm" />
                          {v.isOwnerAccount && (
                            <span className="text-xs text-[#A78BFA]">(Propietario)</span>
                          )}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#CBD5E1]">
                        <span className="font-mono text-[#60A5FA]">{v.planTier || 'FREE'}</span> ·{' '}
                        {v.city}, {v.country}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        {v.isOwnerAccount ? (
                          <span className="text-emerald-400 font-medium">verificado</span>
                        ) : (
                          <div className="space-y-1">
                            <select
                              value={v.identityVerificationStatus || 'no_verificado'}
                              onChange={async (e) => {
                                await apiFetch(`/api/admin/vendors/${v.id}`, {
                                  method: 'PUT',
                                  body: JSON.stringify({
                                    identityVerificationStatus: e.target.value,
                                  }),
                                });
                                await loadAdminDashboard();
                                notify(`Verificación de ${v.producerName} actualizada.`);
                              }}
                              className="h-7 rounded border border-white/10 bg-[#09090D] px-2 text-xs text-white"
                            >
                              <option value="no_verificado">No verificado</option>
                              <option value="pendiente">Pendiente revisión</option>
                              <option value="verificado">Verificado</option>
                            </select>
                            {v.identityFullName && (
                              <p className="text-[10px] text-[#94A3B8]">
                                {v.identityFullName} ({v.identityDocumentMasked || '-'})
                              </p>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <span
                          className={
                            v.status === 'aprobado'
                              ? 'text-emerald-400 font-medium'
                              : 'text-amber-400 font-medium'
                          }
                        >
                          {v.status}
                        </span>
                      </td>
                      <td className="py-3 px-5 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          {onInspectProfile && (
                            <button
                              type="button"
                              onClick={() =>
                                onInspectProfile({
                                  userId: v.userId,
                                  vendorId: v.status === 'aprobado' ? v.id : undefined,
                                  isOwner: Boolean(v.isOwnerAccount),
                                })
                              }
                              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#7C3AED]/40 bg-[#7C3AED]/15 px-2.5 text-xs font-medium text-[#DDD6FE] hover:bg-[#7C3AED]/25 cursor-pointer whitespace-nowrap"
                            >
                              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Ver perfil</span>
                            </button>
                          )}
                          {!v.isOwnerAccount && (
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(`/api/admin/vendors/${v.id}`, {
                                  method: 'PUT',
                                  body: JSON.stringify({
                                    status:
                                      v.status === 'aprobado'
                                        ? 'suspendido'
                                        : 'aprobado',
                                  }),
                                });
                                await loadAdminDashboard();
                                await onMarketplaceRefresh();
                                notify(`Estado de ${v.producerName} actualizado.`);
                              }}
                              className="h-8 rounded-md border border-white/10 px-3 text-xs text-[#CBD5E1] hover:text-white cursor-pointer whitespace-nowrap"
                            >
                              {v.status === 'aprobado' ? 'Suspender' : 'Reactivar'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Products Moderation */}
      {activeTab === 'productos' && (
        <div className="rounded-xl border border-white/[0.08] bg-[#111118] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.08] text-xs font-medium text-[#94A3B8]">
                  <th className="py-3.5 px-5">Producto</th>
                  <th className="py-3.5 px-4">Productor</th>
                  <th className="py-3.5 px-4 text-right">Precio</th>
                  <th className="py-3.5 px-4">Estado</th>
                  <th className="py-3.5 px-5 text-right">Moderación</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-sm">
                {dashboard.products.map((prod) => (
                  <tr key={prod.id}>
                    <td className="py-3.5 px-5">
                      <div className="flex items-center gap-2.5">
                        <Disc3 className="h-4 w-4 text-[#8B5CF6] shrink-0" />
                        <span className="font-medium text-white">{prod.title}</span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#CBD5E1]">
                      {prod.producerName}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-white tabular-nums">
                      {formatMoney(prod.price, prod.currency)}
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      <select
                        value={prod.approvalStatus}
                        onChange={async (e) => {
                          await apiFetch(`/api/admin/products/${prod.id}`, {
                            method: 'PUT',
                            body: JSON.stringify({ approvalStatus: e.target.value }),
                          });
                          await loadAdminDashboard();
                          await onMarketplaceRefresh();
                        }}
                        className="h-8 rounded-md border border-white/10 bg-[#09090D] px-2 text-xs text-white"
                      >
                        <option value="aprobado">Aprobado</option>
                        <option value="pendiente">Pendiente</option>
                        <option value="rechazado">Rechazado</option>
                        <option value="pausado">Pausado</option>
                      </select>
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/products/${prod.id}`, {
                            method: 'DELETE',
                          });
                          await loadAdminDashboard();
                          await onMarketplaceRefresh();
                          notify(`Producto "${prod.title}" eliminado.`);
                        }}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/10 text-[#94A3B8] hover:border-rose-500/50 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: Dynamic Categories & Musical Genres */}
      {activeTab === 'catalogo-config' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Categories */}
          <div className="rounded-xl border border-white/[0.08] bg-[#111118] p-6 space-y-5">
            <h2 className="font-display text-lg font-semibold text-white">
              Categorías del marketplace
            </h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newCategoryName.trim()) return;
                await apiFetch('/api/admin/categories', {
                  method: 'POST',
                  body: JSON.stringify({
                    name: newCategoryName,
                    subtitle: newCategorySub,
                  }),
                });
                setNewCategoryName('');
                setNewCategorySub('');
                await loadAdminDashboard();
                await onMarketplaceRefresh();
                notify('Categoría agregada.');
              }}
              className="space-y-2.5"
            >
              <input
                type="text"
                required
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder="Nueva categoría..."
                className="h-9 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newCategorySub}
                  onChange={(e) => setNewCategorySub(e.target.value)}
                  placeholder="Descripción breve..."
                  className="h-9 flex-1 rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
                />
                <button
                  type="submit"
                  className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#7C3AED] px-4 text-xs font-medium text-white cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Agregar
                </button>
              </div>
            </form>

            <div className="divide-y divide-white/[0.06]">
              {dashboard.categories.map((cat) => (
                <div
                  key={cat.id}
                  className="flex items-center justify-between py-2.5 text-xs"
                >
                  <div>
                    <p className="font-medium text-white">{cat.name}</p>
                    <p className="text-[#94A3B8]">{cat.subtitle}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/categories/${cat.id}`, {
                        method: 'PUT',
                        body: JSON.stringify({ active: !cat.active }),
                      });
                      await loadAdminDashboard();
                      await onMarketplaceRefresh();
                    }}
                    className={`h-7 rounded px-2.5 text-[11px] font-medium border cursor-pointer ${
                      cat.active
                        ? 'border-emerald-500/30 text-emerald-400'
                        : 'border-white/10 text-[#94A3B8]'
                    }`}
                  >
                    {cat.active ? 'Activa' : 'Oculta'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Musical Genres */}
          <div className="rounded-xl border border-white/[0.08] bg-[#111118] p-6 space-y-5">
            <h2 className="font-display text-lg font-semibold text-white">
              Géneros musicales
            </h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newGenreName.trim()) return;
                await apiFetch('/api/admin/genres', {
                  method: 'POST',
                  body: JSON.stringify({ name: newGenreName }),
                });
                setNewGenreName('');
                await loadAdminDashboard();
                await onMarketplaceRefresh();
                notify('Género musical agregado.');
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                required
                value={newGenreName}
                onChange={(e) => setNewGenreName(e.target.value)}
                placeholder="Ej. Bachata, Corridos, Lo-Fi..."
                className="h-9 flex-1 rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
              />
              <button
                type="submit"
                className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#7C3AED] px-4 text-xs font-medium text-white cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Agregar
              </button>
            </form>

            <div className="flex flex-wrap gap-2">
              {dashboard.genres.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/admin/genres/${g.id}`, {
                      method: 'PUT',
                      body: JSON.stringify({ active: !g.active }),
                    });
                    await loadAdminDashboard();
                    await onMarketplaceRefresh();
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium border cursor-pointer ${
                    g.active
                      ? 'border-[#7C3AED]/40 bg-[#171426] text-white'
                      : 'border-white/10 bg-[#09090D] text-[#64748B] line-through'
                  }`}
                >
                  {g.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: Orders & Vendor Withdrawals */}
      {activeTab === 'pedidos-retiros' && (
        <div className="space-y-8">
          <div className="rounded-xl border border-white/[0.08] bg-[#111118] overflow-hidden">
            <div className="border-b border-white/[0.08] px-6 py-4">
              <h2 className="font-display text-lg font-semibold text-white">
                Pedidos registrados
              </h2>
            </div>
            {dashboard.orders.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#94A3B8]">
                Aún no hay pedidos registrados.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-xs font-medium text-[#94A3B8]">
                      <th className="py-3 px-5">Orden</th>
                      <th className="py-3 px-4">Cliente</th>
                      <th className="py-3 px-4">Pasarela / Estado</th>
                      <th className="py-3 px-4">Fecha</th>
                      <th className="py-3 px-5 text-right">Totales</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] text-xs">
                    {dashboard.orders.map((o) => (
                      <tr key={o.id}>
                        <td className="py-3 px-5 font-mono text-[#60A5FA] tabular-nums">
                          #{o.orderNumber}
                        </td>
                        <td className="py-3 px-4 text-white">
                          {o.buyerName} ({o.buyerEmail}) · {o.buyerCountry}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={
                              o.status === 'completada'
                                ? 'text-emerald-400 font-medium'
                                : 'text-amber-300'
                            }
                          >
                            {`${(o.paymentProvider || '').toUpperCase()} · ${o.status}`}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-[#94A3B8] tabular-nums">
                          {o.date}
                        </td>
                        <td className="py-3 px-5 text-right font-mono text-white tabular-nums">
                          {formatCurrencyTotalsList(o.currencyTotals)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#111118] overflow-hidden">
            <div className="border-b border-white/[0.08] px-6 py-4">
              <h2 className="font-display text-lg font-semibold text-white">
                Solicitudes de retiro de vendedores
              </h2>
            </div>
            {dashboard.withdrawals.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#94A3B8]">
                No hay solicitudes de retiro registradas.
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {dashboard.withdrawals.map((w) => {
                  const isPayPal = w.payoutMethodLabel
                    .toLowerCase()
                    .includes('paypal');
                  const paypalReady = Boolean(
                    dashboard.paymentProviders?.find((p) => p.provider === 'paypal')
                      ?.payoutApiReady
                  );

                  return (
                    <div key={w.id} className="px-6 py-4 text-xs space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div>
                          <p className="font-medium text-white">
                            {w.vendorName} ·{' '}
                            <span className="font-mono">
                              {formatMoney(w.amount, w.currency)}
                            </span>
                          </p>
                          <p className="text-[#94A3B8]">
                            {w.payoutMethodLabel} · {w.requestedAt}
                          </p>
                          {w.disbursementRef && (
                            <p className="font-mono text-[11px] text-emerald-300">
                              Ref. desembolso: {w.disbursementRef}
                            </p>
                          )}
                        </div>

                        <span className="font-semibold text-[#A78BFA]">
                          Estado actual: {w.status}
                        </span>
                      </div>

                      {w.status !== 'completado' && w.status !== 'rechazado' && (
                        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-white/[0.06] bg-[#151520] p-3">
                          <input
                            type="text"
                            value={wdrRefDrafts[w.id] ?? w.disbursementRef ?? ''}
                            onChange={(e) =>
                              setWdrRefDrafts((prev) => ({
                                ...prev,
                                [w.id]: e.target.value,
                              }))
                            }
                            placeholder="Referencia bancaria / comprobante real"
                            className="h-8 flex-1 min-w-[200px] rounded border border-white/10 bg-[#09090D] px-2.5 font-mono text-[11px] text-white"
                          />
                          <input
                            type="text"
                            value={wdrNoteDrafts[w.id] ?? w.notes ?? ''}
                            onChange={(e) =>
                              setWdrNoteDrafts((prev) => ({
                                ...prev,
                                [w.id]: e.target.value,
                              }))
                            }
                            placeholder="Nota para vendedor (opcional)"
                            className="h-8 flex-1 min-w-[160px] rounded border border-white/10 bg-[#09090D] px-2.5 text-[11px] text-white"
                          />
                          {(['en-revision', 'aprobado', 'procesando', 'completado', 'rechazado'] as const).map(
                            (st) => (
                              <button
                                key={st}
                                type="button"
                                onClick={async () => {
                                  setErrorMsg(null);
                                  try {
                                    await apiFetch(
                                      `/api/admin/withdrawals/${w.id}/process`,
                                      {
                                        method: 'POST',
                                        body: JSON.stringify({
                                          status: st,
                                          disbursementRef: wdrRefDrafts[w.id] || '',
                                          notes: wdrNoteDrafts[w.id] || '',
                                        }),
                                      }
                                    );
                                    await loadAdminDashboard();
                                    notify(`Retiro real actualizado a "${st}".`);
                                  } catch (err) {
                                    setErrorMsg(
                                      err instanceof Error
                                        ? err.message
                                        : 'Error procesando retiro.'
                                    );
                                  }
                                }}
                                className={`h-8 rounded px-2.5 text-[11px] font-medium cursor-pointer ${
                                  st === 'completado'
                                    ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                                    : st === 'rechazado'
                                    ? 'border border-rose-500/40 text-rose-300 hover:bg-rose-500/15'
                                    : 'border border-white/15 bg-[#1B1B29] text-white hover:border-[#7C3AED]'
                                }`}
                              >
                                {st}
                              </button>
                            )
                          )}
                          {isPayPal && paypalReady && (
                            <button
                              type="button"
                              onClick={async () => {
                                setErrorMsg(null);
                                try {
                                  await apiFetch(
                                    `/api/admin/withdrawals/${w.id}/process`,
                                    {
                                      method: 'POST',
                                      body: JSON.stringify({
                                        status: 'procesando',
                                        executePayPalPayout: true,
                                        notes: wdrNoteDrafts[w.id] || '',
                                      }),
                                    }
                                  );
                                  await loadAdminDashboard();
                                  notify('PayPal Payouts iniciado.');
                                } catch (err) {
                                  setErrorMsg(
                                    err instanceof Error
                                      ? err.message
                                      : 'Error en PayPal Payouts.'
                                  );
                                }
                              }}
                              className="h-8 rounded bg-[#0070BA] px-2.5 text-[11px] font-medium text-white hover:opacity-90 cursor-pointer"
                            >
                              Enviar PayPal Payouts
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#111118] overflow-hidden">
            <div className="border-b border-white/[0.08] px-6 py-4">
              <h2 className="font-display text-lg font-semibold text-white">
                Reportes de problemas y soporte ({(dashboard.supportReports || []).length})
              </h2>
            </div>
            {(dashboard.supportReports || []).length === 0 ? (
              <div className="p-8 text-center text-xs text-[#94A3B8]">
                No hay reportes de soporte o problemas registrados todavía.
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {(dashboard.supportReports || []).map((rep) => (
                  <div
                    key={rep.id}
                    className="flex flex-wrap items-start justify-between gap-4 px-6 py-4 text-xs"
                  >
                    <div className="space-y-1 max-w-2xl">
                      <p className="font-medium text-white">
                        [{rep.type === 'problema' ? 'Problema' : 'Soporte'}] {rep.subject}
                      </p>
                      <p className="text-[#CBD5E1]">{rep.message}</p>
                      <p className="text-[#94A3B8]">
                        {rep.reporterName} ({rep.reporterEmail}) · {rep.category} ·{' '}
                        {rep.createdAt}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/support-reports/${rep.id}`, {
                          method: 'PUT',
                          body: JSON.stringify({
                            status: rep.status === 'abierto' ? 'revisado' : 'abierto',
                          }),
                        });
                        await loadAdminDashboard();
                      }}
                      className={`h-8 rounded-md border px-3 text-xs font-medium cursor-pointer ${
                        rep.status === 'revisado'
                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                          : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                      }`}
                    >
                      {rep.status === 'revisado' ? 'Revisado' : 'Marcar revisado'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 7: Clients & Users */}
      {activeTab === 'usuarios' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/[0.08] bg-[#111118] p-4">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Gestión de Usuarios e Insignias de Verificación
              </h2>
              <p className="text-xs text-[#94A3B8]">
                {isOwner
                  ? 'Como Owner, puedes asignar, cambiar o retirar insignias de verificación manualmente a cualquier usuario, además de las asignadas por suscripción.'
                  : 'Vista de usuarios registrados y su estado de insignia actual.'}
              </p>
            </div>

            <div className="relative w-full sm:w-72">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#64748B]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={userSearchQuery}
                onChange={(e) => setUserSearchQuery(e.target.value)}
                placeholder="Buscar por nombre, alias o correo..."
                className="h-9 w-full rounded-lg border border-white/10 bg-[#09090D] pl-9 pr-3 text-xs text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none"
              />
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#111118] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs font-medium text-[#94A3B8]">
                    <th className="py-3.5 px-5">Usuario</th>
                    <th className="py-3.5 px-4">Correo</th>
                    <th className="py-3.5 px-4">Rol / Plan</th>
                    <th className="py-3.5 px-4">Insignia actual</th>
                    <th className="py-3.5 px-4">Estado</th>
                    <th className="py-3.5 px-5 text-right">Control</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-sm">
                  {dashboard.users
                    .filter((u) => {
                      const q = userSearchQuery.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        u.name.toLowerCase().includes(q) ||
                        u.artistAlias.toLowerCase().includes(q) ||
                        u.email.toLowerCase().includes(q) ||
                        u.city.toLowerCase().includes(q) ||
                        u.country.toLowerCase().includes(q) ||
                        u.role.toLowerCase().includes(q)
                      );
                    })
                    .map((u) => {
                      const linkedVendor = dashboard.vendors.find((v) => v.userId === u.id);
                      const targetVendorId =
                        linkedVendor?.status === 'aprobado' ? linkedVendor.id : undefined;
                      const avatarSrc = linkedVendor?.avatarUrl || u.avatarUrl;
                      const openUserProfile = () => {
                        onInspectProfile?.({
                          userId: u.id,
                          vendorId: targetVendorId,
                          isOwner: u.role === 'OWNER',
                        });
                      };
                      const badgeOrigin = u.manualBadgeTier
                        ? u.manualBadgeTier === 'none'
                          ? 'Oculta manualmente'
                          : u.manualBadgeTier === 'collaborator'
                          ? 'Colaborador Oficial Esmeralda'
                          : 'Manual por Owner (desbloquea plan)'
                        : 'Automática por plan';
                      const effectiveTier =
                        u.commercialPrivileges?.effectivePlanTier || u.planTier || 'FREE';
                      const paidTier =
                        u.paidPlanTier || linkedVendor?.paidPlanTier || u.planTier || 'FREE';
                      return (
                        <tr key={u.id} className="hover:bg-white/[0.02] transition-colors">
                          <td className="py-3.5 px-5">
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                onClick={openUserProfile}
                                title={`Ver perfil de ${u.artistAlias || u.name}`}
                                className="h-10 w-10 rounded-xl border border-white/10 bg-[#171724] overflow-hidden shrink-0 flex items-center justify-center hover:border-[#7C3AED] transition-colors cursor-pointer"
                              >
                                {avatarSrc ? (
                                  <img
                                    src={avatarSrc}
                                    alt={u.artistAlias || u.name}
                                    referrerPolicy="no-referrer"
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  <span className="font-display text-xs font-semibold text-[#C4B5FD]">
                                    {(u.artistAlias || u.name).slice(0, 2).toUpperCase()}
                                  </span>
                                )}
                              </button>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <button
                                    type="button"
                                    onClick={openUserProfile}
                                    className="font-medium text-white hover:text-[#A78BFA] hover:underline underline-offset-4 transition-colors text-left cursor-pointer"
                                  >
                                    {u.name}
                                  </button>
                                  <ArtistBadge
                                    user={u}
                                    role={u.role}
                                    planTier={u.planTier}
                                    manualBadgeTier={u.manualBadgeTier}
                                    isOwnerAccount={u.role === 'OWNER'}
                                    size="sm"
                                  />
                                </div>
                                <button
                                  type="button"
                                  onClick={openUserProfile}
                                  className="block text-xs text-[#94A3B8] hover:text-[#CBD5E1] transition-colors text-left cursor-pointer"
                                >
                                  @{u.artistAlias} · {u.city}, {u.country}
                                </button>
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-[#CBD5E1]">{u.email}</td>
                          <td className="py-3.5 px-4 text-xs">
                            <span className="font-medium text-[#A78BFA]">{u.role}</span>
                            <span className="block text-[11px] text-[#94A3B8]">
                              Efectivo: {effectiveTier}
                              {paidTier !== effectiveTier ? ` · Pagado: ${paidTier}` : ''}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-xs">
                            <div className="flex flex-col gap-1">
                              <div className="flex items-center gap-1.5">
                                <ArtistBadge
                                  user={u}
                                  role={u.role}
                                  planTier={u.planTier}
                                  manualBadgeTier={u.manualBadgeTier}
                                  isOwnerAccount={u.role === 'OWNER'}
                                  size="sm"
                                  showLabel
                                />
                                {(!u.manualBadgeTier &&
                                  u.role !== 'OWNER' &&
                                  (!u.planTier || u.planTier === 'FREE')) ||
                                u.manualBadgeTier === 'none' ? (
                                  <span className="text-[#64748B]">Sin insignia</span>
                                ) : null}
                              </div>
                              <span
                                className={`text-[10px] ${
                                  u.manualBadgeTier === 'collaborator'
                                    ? 'text-emerald-300'
                                    : u.manualBadgeTier
                                    ? 'text-amber-300'
                                    : 'text-[#64748B]'
                                }`}
                              >
                                {badgeOrigin}
                              </span>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-xs">
                            <span
                              className={
                                u.status === 'activo'
                                  ? 'text-emerald-400'
                                  : 'text-rose-400'
                              }
                            >
                              {u.status}
                            </span>
                          </td>
                          <td className="py-3.5 px-5 text-right">
                            <div className="inline-flex flex-wrap items-center justify-end gap-2">
                              {onInspectProfile && (
                                <button
                                  type="button"
                                  onClick={openUserProfile}
                                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#7C3AED]/40 bg-[#7C3AED]/15 px-2.5 text-xs font-medium text-[#DDD6FE] hover:bg-[#7C3AED]/25 cursor-pointer whitespace-nowrap"
                                >
                                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Ver perfil</span>
                                </button>
                              )}
                              {isOwner && u.role !== 'OWNER' && (
                                <button
                                  type="button"
                                  onClick={() => setBadgeModalUser(u)}
                                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-2.5 text-xs font-medium text-[#FDE68A] hover:bg-[#F59E0B]/20 cursor-pointer whitespace-nowrap"
                                >
                                  <Award className="h-3.5 w-3.5 text-[#F59E0B]" aria-hidden="true" />
                                  <span>Gestionar insignia</span>
                                </button>
                              )}
                              {u.role !== 'OWNER' ? (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await apiFetch(`/api/admin/users/${u.id}`, {
                                      method: 'PUT',
                                      body: JSON.stringify({
                                        status:
                                          u.status === 'activo' ? 'suspendido' : 'activo',
                                      }),
                                    });
                                    await loadAdminDashboard();
                                  }}
                                  className="h-8 rounded-md border border-white/10 px-3 text-xs text-[#CBD5E1] hover:text-white cursor-pointer whitespace-nowrap"
                                >
                                  {u.status === 'activo' ? 'Suspender' : 'Reactivar'}
                                </button>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[11px] text-[#FDE68A] whitespace-nowrap">
                                  <ShieldCheck className="h-3.5 w-3.5 text-[#F59E0B]" />
                                  <span>Owner protegido</span>
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 8: BRYANTH GARCIA Official Creator Profile Editor */}
      {activeTab === 'perfil-propietario' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await apiFetch('/api/admin/owner-profile', {
              method: 'PUT',
              body: JSON.stringify({
                title: ownerTitle,
                bio: ownerBio,
                artistPresentation: ownerArtistPres,
                founderPresentation: ownerFounderPres,
                publicContactEmail: ownerContactEmail,
                avatarUrl: ownerAvatar || undefined,
                coverUrl: ownerCover || undefined,
                socialLinks: ownerSocials,
                projectLinks: ownerProjects,
              }),
            });
            await loadAdminDashboard();
            await onMarketplaceRefresh();
            notify('Perfil oficial de BRYANTH GARCIA actualizado.');
          }}
          className="rounded-xl border border-white/[0.08] bg-[#111118] p-6 sm:p-8 space-y-6 max-w-4xl"
        >
          <div>
            <h2 className="font-display text-xl font-semibold text-white">
              Perfil Oficial del Propietario: BRYANTH GARCIA
            </h2>
            <p className="text-xs text-[#94A3B8] mt-1">
              Configura tu biografía artística, presentaciones, fotos, redes musicales y proyectos reales.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-dashed border-white/20 bg-[#09090D] text-xs text-[#CBD5E1] hover:border-[#7C3AED] cursor-pointer">
              <Upload className="h-3.5 w-3.5" />
              <span>Actualizar foto de perfil</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) setOwnerAvatar(await readFileAsDataUrl(file));
                }}
              />
            </label>
            <label className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-dashed border-white/20 bg-[#09090D] text-xs text-[#CBD5E1] hover:border-[#7C3AED] cursor-pointer">
              <Upload className="h-3.5 w-3.5" />
              <span>Actualizar foto de portada</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) setOwnerCover(await readFileAsDataUrl(file));
                }}
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#CBD5E1] mb-1">Subtítulo / Rol</label>
              <input
                type="text"
                value={ownerTitle}
                onChange={(e) => setOwnerTitle(e.target.value)}
                className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-[#CBD5E1] mb-1">
                Correo público de contacto (opcional)
              </label>
              <input
                type="email"
                value={ownerContactEmail}
                onChange={(e) => setOwnerContactEmail(e.target.value)}
                placeholder="contacto@..."
                className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-[#CBD5E1] mb-1">Biografía artística</label>
            <textarea
              rows={3}
              value={ownerBio}
              onChange={(e) => setOwnerBio(e.target.value)}
              placeholder="Escribe tu biografía artística..."
              className="w-full rounded-lg border border-white/10 bg-[#09090D] p-3 text-sm text-white"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#CBD5E1] mb-1">
                Presentación como artista musical
              </label>
              <textarea
                rows={3}
                value={ownerArtistPres}
                onChange={(e) => setOwnerArtistPres(e.target.value)}
                placeholder="Tu propuesta sonora y estilo..."
                className="w-full rounded-lg border border-white/10 bg-[#09090D] p-3 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-[#CBD5E1] mb-1">
                Presentación como creador y propietario
              </label>
              <textarea
                rows={3}
                value={ownerFounderPres}
                onChange={(e) => setOwnerFounderPres(e.target.value)}
                placeholder="Tu visión al crear Sound Lab Beats..."
                className="w-full rounded-lg border border-white/10 bg-[#09090D] p-3 text-sm text-white"
              />
            </div>
          </div>

          {/* Official Socials */}
          <div className="space-y-2.5 pt-3 border-t border-white/[0.06]">
            <h3 className="text-xs font-medium text-[#94A3B8]">
              Redes musicales de BRYANTH GARCIA
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <select
                value={socPlatform}
                onChange={(e) => setSocPlatform(e.target.value as SocialPlatform)}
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
                value={socHandle}
                onChange={(e) => setSocHandle(e.target.value)}
                placeholder="@usuario"
                className="sm:col-span-3 h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
              />
              <input
                type="text"
                value={socUrl}
                onChange={(e) => setSocUrl(e.target.value)}
                placeholder="https://..."
                className="sm:col-span-4 h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
              />
              <button
                type="button"
                onClick={() => {
                  if (!socHandle.trim() || !socUrl.trim()) return;
                  setOwnerSocials((prev) => [
                    ...prev,
                    {
                      id: `osoc-${Date.now()}`,
                      platform: socPlatform,
                      handle: socHandle.trim(),
                      url: socUrl.trim().startsWith('http')
                        ? socUrl.trim()
                        : `https://${socUrl.trim()}`,
                    },
                  ]);
                  setSocHandle('');
                  setSocUrl('');
                }}
                className="sm:col-span-2 h-9 rounded-lg bg-[#1E1E2E] text-xs font-medium text-white cursor-pointer"
              >
                Añadir
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {ownerSocials.map((s) => (
                <span
                  key={s.id}
                  className="inline-flex items-center gap-2 rounded-md border border-white/10 bg-[#151520] px-2.5 py-1 text-xs text-white"
                >
                  {s.platform}: {s.handle}
                  <button
                    type="button"
                    onClick={() =>
                      setOwnerSocials((prev) => prev.filter((x) => x.id !== s.id))
                    }
                    className="text-[#94A3B8] hover:text-rose-400 cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>

          {/* Songs & Projects Links */}
          <div className="space-y-2.5 pt-3 border-t border-white/[0.06]">
            <h3 className="text-xs font-medium text-[#94A3B8]">
              Enlaces a canciones y proyectos musicales
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="text"
                value={projTitle}
                onChange={(e) => setProjTitle(e.target.value)}
                placeholder="Título de canción o EP"
                className="sm:col-span-4 h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
              />
              <input
                type="text"
                value={projPlatform}
                onChange={(e) => setProjPlatform(e.target.value)}
                placeholder="Spotify / YouTube"
                className="sm:col-span-3 h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
              />
              <input
                type="text"
                value={projUrl}
                onChange={(e) => setProjUrl(e.target.value)}
                placeholder="https://..."
                className="sm:col-span-3 h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
              />
              <button
                type="button"
                onClick={() => {
                  if (!projTitle.trim() || !projUrl.trim()) return;
                  setOwnerProjects((prev) => [
                    ...prev,
                    {
                      id: `oproj-${Date.now()}`,
                      title: projTitle.trim(),
                      platform: projPlatform.trim() || 'Plataforma',
                      url: projUrl.trim().startsWith('http')
                        ? projUrl.trim()
                        : `https://${projUrl.trim()}`,
                    },
                  ]);
                  setProjTitle('');
                  setProjUrl('');
                }}
                className="sm:col-span-2 h-9 rounded-lg bg-[#1E1E2E] text-xs font-medium text-white cursor-pointer"
              >
                Añadir
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {ownerProjects.map((p) => (
                <span
                  key={p.id}
                  className="inline-flex items-center gap-2 rounded-md border border-white/10 bg-[#151520] px-2.5 py-1 text-xs text-white"
                >
                  {p.title} ({p.platform})
                  <button
                    type="button"
                    onClick={() =>
                      setOwnerProjects((prev) => prev.filter((x) => x.id !== p.id))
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
            className="inline-flex h-11 items-center rounded-lg bg-[#7C3AED] px-6 text-sm font-medium text-white hover:bg-[#6D28D9] cursor-pointer"
          >
            Guardar perfil oficial de BRYANTH GARCIA
          </button>
        </form>
      )}

      {/* TAB: FEED / REELS CONTENT MODERATION */}
      {activeTab === 'moderacion-feed' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/[0.08] bg-[#111118] p-5">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-300">
                <Flag className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-lg font-semibold text-white">
                  Moderación de Feed / Reels y Comentarios
                </h2>
                <p className="text-xs text-[#94A3B8]">
                  Revisa publicaciones y comentarios reportados por la comunidad · Publicaciones activas: {dashboard.feedPostsCount ?? 0}
                </p>
              </div>
            </div>
            <span className="font-mono text-xs text-amber-300 tabular-nums">
              {pendingFeedReportsCount} pendiente{pendingFeedReportsCount === 1 ? '' : 's'}
            </span>
          </div>

          {(dashboard.feedReports || []).length === 0 ? (
            <div className="rounded-xl border border-white/[0.08] bg-[#111118] p-10 text-center text-sm text-[#94A3B8]">
              No hay reportes de Feed / Reels registrados en este momento.
            </div>
          ) : (
            <div className="space-y-4">
              {(dashboard.feedReports || []).map((rep) => {
                const runModerationAction = async (
                  action: 'dismiss' | 'hide_post' | 'restore_post' | 'delete_post' | 'delete_comment',
                  label: string
                ) => {
                  try {
                    await apiFetch(`/api/admin/feed-reports/${encodeURIComponent(rep.id)}`, {
                      method: 'PUT',
                      body: JSON.stringify({ action }),
                    });
                    await loadAdminDashboard();
                    notify(label);
                  } catch (err) {
                    setErrorMsg(
                      err instanceof Error ? err.message : 'No se pudo procesar la acción de moderación.'
                    );
                  }
                };

                const targetAuthorUser = rep.targetAuthorAlias
                  ? dashboard.users.find(
                      (u) =>
                        u.artistAlias === rep.targetAuthorAlias ||
                        u.name === rep.targetAuthorAlias
                    )
                  : undefined;
                const targetAuthorVendor = targetAuthorUser
                  ? dashboard.vendors.find((v) => v.userId === targetAuthorUser.id)
                  : undefined;

                const excerptText =
                  rep.targetType === 'comment'
                    ? rep.commentExcerpt || rep.postExcerpt || rep.postTitle
                    : rep.postExcerpt || rep.postTitle;

                return (
                  <div
                    key={rep.id}
                    className={`rounded-xl border p-5 space-y-4 ${
                      rep.status === 'pendiente'
                        ? 'border-amber-500/35 bg-[#15131E]'
                        : 'border-white/[0.08] bg-[#111118] opacity-85'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold ${
                              rep.status === 'pendiente'
                                ? 'bg-amber-500/20 text-amber-200 border border-amber-500/35'
                                : rep.status === 'revisado'
                                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                : 'bg-white/10 text-[#94A3B8]'
                            }`}
                          >
                            {rep.status.toUpperCase()}
                          </span>
                          <span className="font-semibold text-white">
                            {rep.targetType === 'comment' ? 'Comentario reportado' : 'Publicación reportada'}
                          </span>
                          <span className="text-[#64748B]">·</span>
                          <span className="text-[#CBD5E1]">Motivo: {rep.reason}</span>
                        </div>
                        <p className="text-xs text-[#94A3B8]">
                          Autor: <span className="text-white font-medium">{rep.targetAuthorAlias || 'Usuario'}</span> · Reportado por:{' '}
                          <span className="text-[#A78BFA]">{rep.reporterAlias}</span> · {rep.createdAt.slice(0, 10)}
                        </p>
                      </div>

                      {onInspectProfile && targetAuthorUser && (
                        <button
                          type="button"
                          onClick={() =>
                            onInspectProfile({
                              userId: targetAuthorUser.id,
                              vendorId: targetAuthorVendor?.id,
                              isOwner: targetAuthorUser.role === 'OWNER',
                            })
                          }
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-[#171724] px-3 text-xs font-medium text-[#CBD5E1] hover:border-[#7C3AED] hover:text-white cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Ver perfil del autor</span>
                        </button>
                      )}
                    </div>

                    <div className="rounded-lg border border-white/[0.06] bg-[#0B0B11] p-3 text-xs text-[#E2E8F0] space-y-1">
                      <p className="text-[11px] text-[#94A3B8]">Contenido reportado:</p>
                      <p className="whitespace-pre-wrap">{excerptText || '(Sin vista previa)'}</p>
                      {rep.details && (
                        <p className="pt-1 text-[11px] text-amber-200">
                          Detalle del reporte: {rep.details}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {rep.targetType === 'comment' && rep.commentId && (
                        <button
                          type="button"
                          onClick={() =>
                            runModerationAction('delete_comment', 'Comentario eliminado por moderación.')
                          }
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-rose-600 px-3 text-xs font-medium text-white hover:bg-rose-500 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Eliminar comentario</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          runModerationAction('hide_post', 'Publicación ocultada del Feed público.')
                        }
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 text-xs font-medium text-amber-200 hover:bg-amber-500/25 cursor-pointer"
                      >
                        <span>Ocultar publicación</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          runModerationAction('restore_post', 'Publicación restaurada al Feed público.')
                        }
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 text-xs font-medium text-emerald-200 hover:bg-emerald-500/20 cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Restaurar publicación</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          runModerationAction('delete_post', 'Publicación eliminada permanentemente.')
                        }
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 text-xs font-medium text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Eliminar publicación</span>
                      </button>

                      {rep.status === 'pendiente' && (
                        <button
                          type="button"
                          onClick={() => runModerationAction('dismiss', 'Reporte descartado.')}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-[#171724] px-3 text-xs font-medium text-[#CBD5E1] hover:text-white cursor-pointer ml-auto"
                        >
                          <span>Descartar reporte</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB: ALTERNATIVE ACCOUNT RECOVERY REQUESTS */}
      {activeTab === 'recuperacion-cuentas' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/[0.08] bg-[#111118] p-5">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#7C3AED]/40 bg-[#7C3AED]/15 text-[#A78BFA]">
                <KeyRound className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-lg font-semibold text-white">
                  Solicitudes de recuperación alternativa de cuentas
                </h2>
                <p className="text-xs text-[#94A3B8]">
                  Revisa evidencia no pública antes de aprobar el envío del token único al nuevo correo del solicitante.
                </p>
              </div>
            </div>
            <span className="font-mono text-xs text-amber-300 tabular-nums">
              {pendingRecoveryCount} pendiente{pendingRecoveryCount === 1 ? '' : 's'}
            </span>
          </div>

          {(dashboard.accountRecoveryRequests || []).length === 0 ? (
            <div className="rounded-xl border border-white/[0.08] bg-[#111118] p-10 text-center text-sm text-[#94A3B8]">
              No hay solicitudes alternativas de recuperación registradas.
            </div>
          ) : (
            <div className="space-y-4">
              {(dashboard.accountRecoveryRequests || []).map((reqItem) => {
                const matchedUser = dashboard.users.find(
                  (u) => u.id === (recoveryTargetUserIds[reqItem.id] || reqItem.userId)
                );
                return (
                  <div
                    key={reqItem.id}
                    className={`rounded-xl border p-5 space-y-4 ${
                      reqItem.status === 'pendiente'
                        ? 'border-amber-500/35 bg-[#15131E]'
                        : 'border-white/[0.08] bg-[#111118] opacity-85'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold ${
                              reqItem.status === 'pendiente'
                                ? 'bg-amber-500/20 text-amber-200 border border-amber-500/35'
                                : reqItem.status === 'aprobada'
                                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                            }`}
                          >
                            {reqItem.status.toUpperCase()}
                          </span>
                          <span className="font-mono text-[#94A3B8]">#{reqItem.id}</span>
                          <span className="text-[#64748B]">·</span>
                          <span className="text-[#94A3B8]">{reqItem.createdAt.slice(0, 10)}</span>
                        </div>
                        <p className="text-sm font-semibold text-white">
                          Cuenta buscada: {reqItem.accountIdentifier} → Nuevo correo:{' '}
                          <span className="text-[#60A5FA]">{reqItem.newContactEmail}</span>
                        </p>
                        <p className="text-xs text-[#94A3B8]">
                          Registro aprox.: {reqItem.approxJoinedDate} · Ubicación: {reqItem.locationInfo}
                          {reqItem.newPhoneE164 ? ` · Nuevo tel.: ${reqItem.newPhoneE164}` : ''}
                        </p>
                      </div>

                      {matchedUser && onInspectProfile && (
                        <button
                          type="button"
                          onClick={() =>
                            onInspectProfile({
                              userId: matchedUser.id,
                              vendorId: dashboard.vendors.find((v) => v.userId === matchedUser.id)?.id,
                              isOwner: matchedUser.role === 'OWNER',
                            })
                          }
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-[#171724] px-3 text-xs font-medium text-[#CBD5E1] hover:border-[#7C3AED] hover:text-white cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Ver cuenta ({matchedUser.artistAlias})</span>
                        </button>
                      )}
                    </div>

                    <div className="rounded-lg border border-white/[0.06] bg-[#0B0B11] p-3 text-xs text-[#E2E8F0] space-y-1">
                      <p className="text-[11px] text-[#94A3B8]">Evidencia no pública aportada:</p>
                      <p className="whitespace-pre-wrap">{reqItem.verificationEvidence}</p>
                      {reqItem.additionalNotes && (
                        <p className="pt-1 text-[11px] text-[#CBD5E1]">
                          Notas: {reqItem.additionalNotes}
                        </p>
                      )}
                    </div>

                    {reqItem.status === 'pendiente' ? (
                      <div className="space-y-3 pt-1">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <select
                            value={recoveryTargetUserIds[reqItem.id] ?? reqItem.userId ?? ''}
                            onChange={(e) =>
                              setRecoveryTargetUserIds((prev) => ({
                                ...prev,
                                [reqItem.id]: e.target.value,
                              }))
                            }
                            aria-label="Seleccionar cuenta destino"
                            className="h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
                          >
                            <option value="">
                              {reqItem.userId
                                ? `Coincidencia automática (${matchedUser?.artistAlias || reqItem.userId})`
                                : 'Selecciona la cuenta a recuperar...'}
                            </option>
                            {dashboard.users
                              .filter((u) => u.role !== 'OWNER')
                              .map((u) => (
                                <option key={u.id} value={u.id}>
                                  {u.artistAlias} ({u.email})
                                </option>
                              ))}
                          </select>

                          <input
                            type="text"
                            value={recoveryReviewNotes[reqItem.id] || ''}
                            onChange={(e) =>
                              setRecoveryReviewNotes((prev) => ({
                                ...prev,
                                [reqItem.id]: e.target.value,
                              }))
                            }
                            placeholder="Notas de revisión (opcional)"
                            className="h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              setErrorMsg(null);
                              try {
                                await apiFetch(
                                  `/api/admin/recovery-requests/${encodeURIComponent(reqItem.id)}`,
                                  {
                                    method: 'PUT',
                                    body: JSON.stringify({
                                      action: 'approve',
                                      targetUserId:
                                        recoveryTargetUserIds[reqItem.id] || reqItem.userId,
                                      reviewerNotes: recoveryReviewNotes[reqItem.id] || '',
                                    }),
                                  }
                                );
                                await loadAdminDashboard();
                                notify(
                                  `Solicitud ${reqItem.id} aprobada. Token enviado al nuevo correo.`
                                );
                              } catch (err) {
                                setErrorMsg(
                                  err instanceof Error
                                    ? err.message
                                    : 'No se pudo aprobar la solicitud.'
                                );
                              }
                            }}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-medium text-white hover:bg-emerald-500 cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Aprobar y enviar token seguro</span>
                          </button>

                          <button
                            type="button"
                            onClick={async () => {
                              setErrorMsg(null);
                              try {
                                await apiFetch(
                                  `/api/admin/recovery-requests/${encodeURIComponent(reqItem.id)}`,
                                  {
                                    method: 'PUT',
                                    body: JSON.stringify({
                                      action: 'reject',
                                      reviewerNotes: recoveryReviewNotes[reqItem.id] || '',
                                    }),
                                  }
                                );
                                await loadAdminDashboard();
                                notify(`Solicitud ${reqItem.id} rechazada.`);
                              } catch (err) {
                                setErrorMsg(
                                  err instanceof Error
                                    ? err.message
                                    : 'No se pudo rechazar la solicitud.'
                                );
                              }
                            }}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3.5 text-xs font-medium text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Rechazar solicitud</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-[#94A3B8]">
                        Resuelta por {reqItem.reviewedBy || 'Administración'} ·{' '}
                        {reqItem.reviewerNotes || '-'}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Owner-Exclusive Verification Badge Assignment Modal (Reusable with Live Previews) */}
      <BadgeManagerModal
        isOpen={Boolean(isOwner && badgeModalUser)}
        onClose={() => setBadgeModalUser(null)}
        targetUser={
          badgeModalUser
            ? {
                userId: badgeModalUser.id,
                name: badgeModalUser.name,
                artistAlias: badgeModalUser.artistAlias,
                email: badgeModalUser.email,
                avatarUrl:
                  dashboard.vendors.find((v) => v.userId === badgeModalUser.id)
                    ?.avatarUrl || badgeModalUser.avatarUrl,
                role: badgeModalUser.role,
                planTier: badgeModalUser.planTier,
                paidPlanTier:
                  badgeModalUser.paidPlanTier ||
                  dashboard.vendors.find((v) => v.userId === badgeModalUser.id)
                    ?.paidPlanTier ||
                  badgeModalUser.planTier,
                manualBadgeTier: badgeModalUser.manualBadgeTier,
                isOwnerAccount: badgeModalUser.role === 'OWNER',
              }
            : null
        }
        onSaved={async () => {
          await loadAdminDashboard();
          await onMarketplaceRefresh();
          if (badgeModalUser) {
            notify(
              `Insignia actualizada para ${badgeModalUser.artistAlias || badgeModalUser.name}.`
            );
          }
        }}
      />
    </section>
  );
};
