import React, { useEffect, useState } from 'react';
import {
  Award,
  Ban,
  CheckCircle2,
  CreditCard,
  Edit3,
  ExternalLink,
  Landmark,
  Package,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  TrendingUp,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { COVER_ASSETS } from '../data/brandAssets';
import { ArtistBadge } from './ArtistBadge';
import type {
  CategoryItem,
  CurrencyCode,
  GenreItem,
  MusicProduct,
  OrderRecord,
  PaymentProvider,
  PaymentProviderInfo,
  PayoutMethod,
  SellerPlanConfig,
  SellerPlanTier,
  SocialLink,
  SocialPlatform,
  UserAccount,
  VendorApplication,
  VendorProfile,
  WalletMovement,
  WithdrawalRequest,
} from '../types';
import {
  apiFetch,
  uploadFeedMediaFile,
  uploadImageFile,
  validateAudioUploadFile,
  validateImageUploadFile,
} from '../utils/api';
import {
  SUPPORTED_CURRENCIES,
  formatCurrencyTotalsList,
  formatMoney,
  formatTimeSeconds,
  getCurrencyForCountry,
} from '../utils/formatters';
import {
  SELLER_TIER_ORDER,
  resolveClientCommercialPrivileges,
} from '../utils/privileges';
import { CountrySelectOptions } from './CountrySelectOptions';

interface CurrencyBreakdown {
  COP: number;
  MXN: number;
  USD: number;
  EUR: number;
}

interface VendorWalletPayload {
  accumulated: CurrencyBreakdown;
  realAccumulated?: CurrencyBreakdown;
  commissions: CurrencyBreakdown;
  pending: CurrencyBreakdown;
  available: CurrencyBreakdown;
  realAvailable?: CurrencyBreakdown;
  withdrawn: CurrencyBreakdown;
  movements: WalletMovement[];
  withdrawals: WithdrawalRequest[];
  payoutMethods: PayoutMethod[];
  orders: OrderRecord[];
}

interface VendorPanelProps {
  currentUser: UserAccount | null;
  vendors: VendorProfile[];
  categories: CategoryItem[];
  genres: GenreItem[];
  sellerPlans?: SellerPlanConfig[];
  paymentProviders?: PaymentProviderInfo[];
  paymentMode?: 'test' | 'live';
  pendingApplication: VendorApplication | null;
  onOpenAuth: () => void;
  onViewPublicProfile: (vendorId: string, isOwner: boolean) => void;
  onApplicationSubmitted: (app: VendorApplication) => void;
  onMarketplaceRefresh: () => Promise<void>;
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

const COVER_PRESETS = [
  { label: 'Drum Machine Oscura', url: COVER_ASSETS.urban },
  { label: 'Sintetizador Modular', url: COVER_ASSETS.synth },
  { label: 'Libreta de Composición', url: COVER_ASSETS.lyrics },
  { label: 'Cabina Vocal', url: COVER_ASSETS.vocal },
  { label: 'Rack de Masterización', url: COVER_ASSETS.mastering },
];

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.readAsDataURL(file);
  });
}

export const VendorPanel: React.FC<VendorPanelProps> = ({
  currentUser,
  vendors,
  categories,
  genres,
  sellerPlans = [],
  paymentProviders = [],
  paymentMode = 'test',
  pendingApplication,
  onOpenAuth,
  onViewPublicProfile,
  onApplicationSubmitted,
  onMarketplaceRefresh,
}) => {
  const [activeTab, setActiveTab] = useState<
    'productos' | 'publicar' | 'billetera' | 'planes' | 'perfil'
  >('productos');
  const [loadingDash, setLoadingDash] = useState(false);
  const [vendor, setVendor] = useState<VendorProfile | null>(null);
  const [effectiveRate, setEffectiveRate] = useState<number>(10);
  const [myProducts, setMyProducts] = useState<MusicProduct[]>([]);
  const [wallet, setWallet] = useState<VendorWalletPayload | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Publish product form state
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(
    categories[0]?.name || 'Beats instrumentales'
  );
  const [genre, setGenre] = useState(genres[0]?.name || 'Reggaetón');
  const [currency, setCurrency] = useState<CurrencyCode>('COP');
  const [price, setPrice] = useState('180000');
  const [bpm, setBpm] = useState('96');
  const [keySignature, setKeySignature] = useState('Do menor');
  const [durationLabel, setDurationLabel] = useState('3:10');
  const [estimatedDeliveryDays, setEstimatedDeliveryDays] = useState('5');
  const [serviceConditions, setServiceConditions] = useState('');
  const [coverUrl, setCoverUrl] = useState(COVER_ASSETS.urban);
  const [audioDemoDataUrl, setAudioDemoDataUrl] = useState<string | undefined>(undefined);
  const [audioFileName, setAudioFileName] = useState<string | null>(null);
  const [audioUploadPercent, setAudioUploadPercent] = useState<number | null>(null);
  const [digitalFilePayload, setDigitalFilePayload] = useState<{
    base64: string;
    fileName: string;
    mimeType: string;
  } | null>(null);
  const [description, setDescription] = useState('');
  const [deliverablesText, setDeliverablesText] = useState(
    'WAV 24-bit sin marca de agua, MP3 320 kbps, Stems multipista'
  );
  const [lyricExcerpt, setLyricExcerpt] = useState('');
  const [publishing, setPublishing] = useState(false);

  // Edit product modal state
  const [editingProduct, setEditingProduct] = useState<MusicProduct | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editGenre, setEditGenre] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editCurrency, setEditCurrency] = useState<CurrencyCode>('COP');
  const [editStatus, setEditStatus] = useState<'aprobado' | 'pausado'>('aprobado');
  const [editAudioDemoUrl, setEditAudioDemoUrl] = useState<string | undefined>(undefined);
  const [editAudioFileName, setEditAudioFileName] = useState<string | null>(null);
  const [editAudioUploading, setEditAudioUploading] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Wallet: payout method, identity verification & withdrawal forms
  const [methodType, setMethodType] = useState<PayoutMethod['methodType']>('Nequi');
  const [accountHolder, setAccountHolder] = useState('');
  const [accountIdentifier, setAccountIdentifier] = useState('');
  const [methodCountry, setMethodCountry] = useState('Colombia');
  const [methodCurrency, setMethodCurrency] = useState<CurrencyCode>('COP');
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [withdrawCurrency, setWithdrawCurrency] = useState<CurrencyCode>('COP');
  const [selectedMethodId, setSelectedMethodId] = useState('');

  // Identity verification form
  const [identityFullName, setIdentityFullName] = useState('');
  const [identityDocument, setIdentityDocument] = useState('');
  const [savingIdentity, setSavingIdentity] = useState(false);

  // One-time Seller Plan checkout
  const [planCurrency, setPlanCurrency] = useState<CurrencyCode>('COP');
  const [planProvider, setPlanProvider] = useState<PaymentProvider>('wompi');
  const [selectedPlanTier, setSelectedPlanTier] = useState<SellerPlanTier | null>(null);
  const [buyingPlan, setBuyingPlan] = useState(false);
  const [planCheckoutSession, setPlanCheckoutSession] = useState<{
    tier: SellerPlanTier;
    provider: string;
    reference: string;
    checkoutUrl: string;
  } | null>(null);

  // Profile config form
  const [profName, setProfName] = useState('');
  const [profSpecialty, setProfSpecialty] = useState('');
  const [profCountry, setProfCountry] = useState('Colombia');
  const [profCity, setProfCity] = useState('Medellín');
  const [profBio, setProfBio] = useState('');
  const [profGenres, setProfGenres] = useState<string[]>([]);
  const [profAvatar, setProfAvatar] = useState('');
  const [profCover, setProfCover] = useState('');
  const [uploadingPhotoTarget, setUploadingPhotoTarget] = useState<
    'productCover' | 'profAvatar' | 'profCover' | null
  >(null);
  const [profSocials, setProfSocials] = useState<SocialLink[]>([]);
  const [newSocialPlatform, setNewSocialPlatform] =
    useState<SocialPlatform>('Instagram');
  const [newSocialHandle, setNewSocialHandle] = useState('');
  const [newSocialUrl, setNewSocialUrl] = useState('');
  const [profContactEmail, setProfContactEmail] = useState('');
  const [profContactPhone, setProfContactPhone] = useState('');
  const [profShowContact, setProfShowContact] = useState(false);

  // Public seller application state (for non-vendors)
  const [appName, setAppName] = useState(currentUser?.name || '');
  const [appAlias, setAppAlias] = useState(currentUser?.artistAlias || '');
  const [appEmail, setAppEmail] = useState(currentUser?.email || '');
  const [appCountry, setAppCountry] = useState(currentUser?.country || 'Colombia');
  const [appCity, setAppCity] = useState(currentUser?.city || 'Medellín');
  const [appSpecialty, setAppSpecialty] = useState('');
  const [appBio, setAppBio] = useState('');
  const [appGenres, setAppGenres] = useState<string[]>(['Reggaetón']);
  const [appSubmittedLocal, setAppSubmittedLocal] = useState(false);

  const isEligibleVendor = Boolean(
    currentUser &&
      (currentUser.role === 'vendedor' ||
        currentUser.role === 'OWNER' ||
        currentUser.role === 'admin')
  );

  const loadDashboard = async () => {
    if (!isEligibleVendor) return;
    setLoadingDash(true);
    setErrorMsg(null);
    try {
      const data = await apiFetch<{
        vendor: VendorProfile;
        effectiveCommissionRate: number;
        products: MusicProduct[];
        wallet: VendorWalletPayload;
      }>('/api/vendor/dashboard');
      setVendor(data.vendor);
      setEffectiveRate(data.effectiveCommissionRate);
      setMyProducts(data.products);
      setWallet(data.wallet);
      if (data.wallet.payoutMethods.length > 0 && !selectedMethodId) {
        setSelectedMethodId(data.wallet.payoutMethods[0].id);
      }

      // Sync profile edit fields
      setProfName(data.vendor.producerName);
      setProfSpecialty(data.vendor.specialty);
      setProfCountry(data.vendor.country);
      setProfCity(data.vendor.city);
      setProfBio(data.vendor.bio);
      setProfGenres(data.vendor.genres);
      setProfAvatar(data.vendor.avatarUrl || '');
      setProfCover(data.vendor.coverUrl || '');
      setProfSocials(data.vendor.socialLinks || []);
      setProfContactEmail(data.vendor.publicContactEmail || '');
      setProfContactPhone(data.vendor.publicContactPhone || '');
      setProfShowContact(Boolean(data.vendor.showPublicContact));
      setIdentityFullName(data.vendor.identityFullName || '');
      setCurrency(getCurrencyForCountry(data.vendor.country));
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo cargar el panel de vendedor.'
      );
    } finally {
      setLoadingDash(false);
    }
  };

  useEffect(() => {
    loadDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, currentUser?.role]);

  const notify = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 4000);
  };

  const handlePublishProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setPublishing(true);
    try {
      await apiFetch('/api/vendor/products', {
        method: 'POST',
        body: JSON.stringify({
          title,
          category,
          genre,
          currency,
          price: Number(price),
          bpm:
            category.toLowerCase().includes('servicio') ? undefined : Number(bpm) || undefined,
          keySignature:
            category.toLowerCase().includes('servicio') ? undefined : keySignature,
          durationLabel,
          estimatedDeliveryDays: category.toLowerCase().includes('servicio')
            ? Number(estimatedDeliveryDays) || 5
            : undefined,
          serviceConditions: category.toLowerCase().includes('servicio')
            ? serviceConditions
            : undefined,
          coverUrl,
          audioDemoUrl: audioDemoDataUrl,
          audioDemoDataUrl,
          digitalFile: digitalFilePayload,
          description,
          deliverables: deliverablesText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          lyricExcerpt: lyricExcerpt || undefined,
        }),
      });
      setTitle('');
      setDescription('');
      setLyricExcerpt('');
      setAudioDemoDataUrl(undefined);
      setAudioFileName(null);
      setAudioUploadPercent(null);
      setDigitalFilePayload(null);
      setActiveTab('productos');
      await loadDashboard();
      await onMarketplaceRefresh();
      notify('Producto publicado correctamente.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Error al publicar producto.'
      );
    } finally {
      setPublishing(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;
    try {
      await apiFetch(`/api/vendor/products/${editingProduct.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: editTitle,
          category: editCategory,
          genre: editGenre,
          price: Number(editPrice),
          currency: editCurrency,
          approvalStatus: editStatus,
          ...(editAudioDemoUrl ? { audioDemoUrl: editAudioDemoUrl } : {}),
        }),
      });
      setEditingProduct(null);
      setEditAudioDemoUrl(undefined);
      setEditAudioFileName(null);
      await loadDashboard();
      await onMarketplaceRefresh();
      notify('Producto actualizado.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo actualizar.');
    }
  };

  const handleDeleteProduct = async (productId: string) => {
    try {
      await apiFetch(`/api/vendor/products/${productId}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      await loadDashboard();
      await onMarketplaceRefresh();
      notify('Producto eliminado.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo eliminar.');
    }
  };

  const handleAddPayoutMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ payoutMethod: PayoutMethod }>(
        '/api/vendor/payout-methods',
        {
          method: 'POST',
          body: JSON.stringify({
            methodType,
            accountHolder,
            accountIdentifier,
            country: methodCountry,
            currency: methodCurrency,
          }),
        }
      );
      setAccountHolder('');
      setAccountIdentifier('');
      setSelectedMethodId(res.payoutMethod.id);
      await loadDashboard();
      notify('Método de retiro registrado.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo registrar el método.'
      );
    }
  };

  const handleRequestWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await apiFetch('/api/vendor/withdrawals', {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(withdrawAmount),
          currency: withdrawCurrency,
          payoutMethodId: selectedMethodId,
        }),
      });
      setWithdrawAmount('');
      await loadDashboard();
      notify('Solicitud de retiro registrada para revisión administrativa.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo registrar el retiro.');
    }
  };

  const handleSaveIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSavingIdentity(true);
    try {
      await apiFetch('/api/vendor/identity', {
        method: 'PUT',
        body: JSON.stringify({
          identityFullName,
          identityDocument,
        }),
      });
      setIdentityDocument('');
      await loadDashboard();
      notify('Datos de verificación enviados para revisión.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo guardar la verificación.'
      );
    } finally {
      setSavingIdentity(false);
    }
  };

  const handleBuySellerPlan = async (tier: SellerPlanTier) => {
    setErrorMsg(null);
    setBuyingPlan(true);
    setPlanCheckoutSession(null);
    try {
      const res = await apiFetch<{
        checkoutUrl: string;
        transaction: { providerReference: string; provider: string };
      }>('/api/vendor/plans/checkout', {
        method: 'POST',
        body: JSON.stringify({
          tier,
          currency: planCurrency,
          provider: planProvider,
        }),
      });
      setPlanCheckoutSession({
        tier,
        provider: res.transaction.provider,
        reference: res.transaction.providerReference,
        checkoutUrl: res.checkoutUrl,
      });
      notify(`Enlace de pago único generado para el plan ${tier}.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No fue posible iniciar el pago del plan.'
      );
    } finally {
      setBuyingPlan(false);
    }
  };

  const handleSaveVendorProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await apiFetch('/api/vendor/profile', {
        method: 'PUT',
        body: JSON.stringify({
          producerName: profName,
          specialty: profSpecialty,
          country: profCountry,
          city: profCity,
          bio: profBio,
          genres: profGenres,
          avatarUrl: profAvatar || undefined,
          coverUrl: profCover || undefined,
          socialLinks: profSocials,
          publicContactEmail: profContactEmail,
          publicContactPhone: profContactPhone,
          showPublicContact: profShowContact,
        }),
      });
      await loadDashboard();
      await onMarketplaceRefresh();
      notify('Perfil público de productor actualizado.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error guardando perfil.');
    }
  };

  const handleAddSocialLink = () => {
    if (!newSocialHandle.trim() || !newSocialUrl.trim()) return;
    setProfSocials((prev) => [
      ...prev,
      {
        id: `soc-${Date.now()}`,
        platform: newSocialPlatform,
        handle: newSocialHandle.trim(),
        url: newSocialUrl.trim().startsWith('http')
          ? newSocialUrl.trim()
          : `https://${newSocialUrl.trim()}`,
      },
    ]);
    setNewSocialHandle('');
    setNewSocialUrl('');
  };

  const handleApplicationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ application: VendorApplication }>(
        '/api/vendor/apply',
        {
          method: 'POST',
          body: JSON.stringify({
            applicantName: appName,
            artistAlias: appAlias,
            email: appEmail,
            country: appCountry,
            city: appCity,
            specialty: appSpecialty,
            genres: appGenres,
            bio: appBio,
          }),
        }
      );
      setAppSubmittedLocal(true);
      onApplicationSubmitted(res.application);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Error enviando solicitud de vendedor.'
      );
    }
  };

  // PUBLIC DIRECTORY + APPLICATION VIEW (if not logged in as an approved seller)
  if (!isEligibleVendor || !vendor) {
    const approvedVendors = vendors.filter((v) => v.status === 'aprobado');

    return (
      <section className="mx-auto max-w-7xl px-4 sm:px-6 py-12 sm:py-16 space-y-14">
        {/* Directory of Approved Producers */}
        <div className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[#60A5FA]">
                Comunidad Sound Lab Beats
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-semibold text-white">
                Productores y compositores verificados
              </h1>
              <p className="text-sm text-[#94A3B8]">
                Explora sus perfiles profesionales, escucha sus catálogos o postúlate para vender tu música.
              </p>
            </div>
            {!currentUser && (
              <button
                type="button"
                onClick={onOpenAuth}
                className="inline-flex h-10 items-center rounded-lg bg-[#7C3AED] px-4 text-xs font-medium text-white hover:bg-[#6D28D9] cursor-pointer"
              >
                Iniciar sesión como vendedor
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {approvedVendors.map((v) => (
              <article
                key={v.id}
                className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#111118] flex flex-col justify-between"
              >
                <div>
                  <div className="h-28 w-full bg-[#171724] relative overflow-hidden">
                    {v.coverUrl && (
                      <img
                        src={v.coverUrl}
                        alt={v.producerName}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#111118] via-transparent to-transparent" />
                  </div>
                  <div className="px-5 pb-5 -mt-8 relative z-10 space-y-3">
                    <div className="flex items-end gap-3">
                      <img
                        src={v.avatarUrl || COVER_ASSETS.urban}
                        alt={v.producerName}
                        referrerPolicy="no-referrer"
                        className="h-14 w-14 rounded-xl object-cover border-2 border-[#7C3AED]/60 bg-[#171724]"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h2 className="truncate font-display text-lg font-semibold text-white">
                            {v.producerName}
                          </h2>
                          <ArtistBadge vendor={v} size="sm" />
                        </div>
                        <p className="truncate text-xs text-[#94A3B8]">
                          {v.city}, {v.country}
                        </p>
                      </div>
                    </div>
                    <p className="text-xs font-medium text-[#60A5FA]">{v.specialty}</p>
                    <p className="text-xs text-[#CBD5E1] line-clamp-2">
                      {v.bio || 'Perfil oficial de productor en Sound Lab Beats.'}
                    </p>
                  </div>
                </div>

                <div className="px-5 pb-5 pt-2 border-t border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => onViewPublicProfile(v.id, Boolean(v.isOwnerAccount))}
                    className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[#171722] text-xs font-medium text-white hover:border-[#7C3AED]/60 cursor-pointer"
                  >
                    <span>Ver perfil profesional</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>

        {/* Public Seller Plans & Verification Badges Showcase */}
        {sellerPlans.length > 0 && (
          <div className="space-y-6 pt-8 border-t border-white/[0.08]">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[#60A5FA]">
                Planes de Vendedores e Insignias de Verificación
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white">
                Escala tu estudio con pago único y verificación oficial
              </h2>
              <p className="text-sm text-[#94A3B8]">
                Cada plan determina tu comisión de plataforma y la insignia de verificación visible junto a tu nombre en todo Sound Lab Beats.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
              {sellerPlans.map((plan) => {
                const badgeCopy =
                  plan.tier === 'BASIC'
                    ? 'Incluye insignia de verificación Bronce'
                    : plan.tier === 'PRO'
                    ? 'Incluye insignia de verificación Plata'
                    : plan.tier === 'ENTERPRISE'
                    ? 'Incluye insignia de verificación Oro'
                    : 'Sin insignia de verificación';

                return (
                  <div
                    key={plan.tier}
                    className="rounded-xl border border-white/[0.08] bg-[#111118] p-5 flex flex-col justify-between space-y-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-display text-lg font-semibold text-white">
                            {plan.name}
                          </span>
                          <ArtistBadge planTier={plan.tier} size="lg" />
                        </div>
                        <span className="font-mono text-xs font-semibold text-[#60A5FA] tabular-nums shrink-0">
                          {plan.commissionRate}% com.
                        </span>
                      </div>

                      <p className="font-mono text-2xl font-bold text-white tabular-nums">
                        {plan.tier === 'FREE'
                          ? 'Gratis'
                          : formatMoney(
                              Number(plan.oneTimePriceByCurrency?.USD || 0),
                              'USD'
                            )}
                      </p>

                      {/* Verification Badge Inclusion Row */}
                      <div className="flex items-center gap-2.5 border-y border-white/[0.06] py-2.5 text-xs">
                        {plan.tier === 'FREE' ? (
                          <>
                            <Ban className="h-4 w-4 text-[#64748B] shrink-0" aria-hidden="true" />
                            <span className="text-[#94A3B8]">{badgeCopy}</span>
                          </>
                        ) : (
                          <>
                            <ArtistBadge planTier={plan.tier} size="md" />
                            <span className="font-medium text-white">{badgeCopy}</span>
                          </>
                        )}
                      </div>

                      <p className="text-xs text-[#94A3B8]">{plan.description}</p>
                    </div>

                    <ul className="space-y-1.5 text-xs text-[#CBD5E1] pt-2 border-t border-white/[0.06]">
                      {plan.benefits.map((b, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Vendor Application Form */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start pt-8 border-t border-white/[0.08]">
          <div className="lg:col-span-5 space-y-4">
            <p className="text-xs font-medium text-[#60A5FA]">
              Conviértete en vendedor
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white">
              Solicita tu cuenta de productor en Sound Lab Beats
            </h2>
            <p className="text-sm text-[#94A3B8] leading-relaxed">
              Las solicitudes pasan por revisión del propietario para garantizar calidad sonora. Una vez aprobado, podrás publicar beats, letras, canciones completas y servicios en COP o USD.
            </p>
          </div>

          <div className="lg:col-span-7 rounded-2xl border border-white/[0.08] bg-[#111118] p-6 sm:p-8">
            {pendingApplication || appSubmittedLocal ? (
              <div className="py-8 text-center space-y-3">
                <CheckCircle2 className="h-10 w-10 text-[#A78BFA] mx-auto" />
                <h3 className="font-display text-xl font-semibold text-white">
                  Solicitud pendiente de aprobación
                </h3>
                <p className="text-sm text-[#94A3B8] max-w-md mx-auto">
                  Tu postulación fue enviada al propietario de Sound Lab Beats. Cuando sea autorizada, este espacio habilitará tu estudio completo y billetera.
                </p>
              </div>
            ) : (
              <form onSubmit={handleApplicationSubmit} className="space-y-4">
                {errorMsg && (
                  <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                    {errorMsg}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                      Nombre completo
                    </label>
                    <input
                      type="text"
                      required
                      value={appName}
                      onChange={(e) => setAppName(e.target.value)}
                      className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white focus:border-[#7C3AED] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                      Nombre artístico / productor
                    </label>
                    <input
                      type="text"
                      required
                      value={appAlias}
                      onChange={(e) => setAppAlias(e.target.value)}
                      className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white focus:border-[#7C3AED] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                      Correo
                    </label>
                    <input
                      type="email"
                      required
                      value={appEmail}
                      onChange={(e) => setAppEmail(e.target.value)}
                      className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white focus:border-[#7C3AED] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                      País
                    </label>
                    <select
                      value={appCountry}
                      onChange={(e) => setAppCountry(e.target.value)}
                      className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white focus:border-[#7C3AED] focus:outline-none"
                    >
                      <CountrySelectOptions showDefaultCurrency />
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                      Ciudad
                    </label>
                    <input
                      type="text"
                      value={appCity}
                      onChange={(e) => setAppCity(e.target.value)}
                      className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white focus:border-[#7C3AED] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                    Especialidad
                  </label>
                  <input
                    type="text"
                    required
                    value={appSpecialty}
                    onChange={(e) => setAppSpecialty(e.target.value)}
                    placeholder="Ej. Beats de Reggaetón, Trap y Mezcla"
                    className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white focus:border-[#7C3AED] focus:outline-none"
                  />
                </div>

                <div>
                  <span className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                    Géneros musicales
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {genres.slice(0, 12).map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() =>
                          setAppGenres((prev) =>
                            prev.includes(g.name)
                              ? prev.filter((x) => x !== g.name)
                              : [...prev, g.name]
                          )
                        }
                        className={`rounded-md px-2.5 py-1 text-xs border cursor-pointer ${
                          appGenres.includes(g.name)
                            ? 'border-[#7C3AED] bg-[#7C3AED]/25 text-white'
                            : 'border-white/10 bg-[#09090D] text-[#94A3B8]'
                        }`}
                      >
                        {g.name}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                    Biografía artística
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={appBio}
                    onChange={(e) => setAppBio(e.target.value)}
                    placeholder="Cuéntanos sobre tu trayectoria musical..."
                    className="w-full rounded-lg border border-white/10 bg-[#09090D] p-3 text-sm text-white focus:border-[#7C3AED] focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#7C3AED] px-6 text-sm font-medium text-white hover:bg-[#6D28D9] cursor-pointer"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  <span>Enviar solicitud de vendedor</span>
                </button>
              </form>
            )}
          </div>
        </div>
      </section>
    );
  }

  // APPROVED VENDOR PRIVATE STUDIO DASHBOARD
  return (
    <section className="mx-auto max-w-7xl px-4 sm:px-6 py-10 sm:py-12 space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-6">
        <div className="space-y-1">
          <p className="text-xs font-medium text-[#60A5FA]">
            Panel Privado de Vendedor · {vendor.city}, {vendor.country}
          </p>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white">
              Estudio de {vendor.producerName}
            </h1>
            <ArtistBadge vendor={vendor} size="md" showLabel={true} />
          </div>
          <p className="text-sm text-[#94A3B8]">
            {vendor.isOwnerAccount
              ? 'Cuenta Oficial del Propietario · Comisión de plataforma: 0% (Exención total)'
              : vendor.commercialPrivileges?.isRubyBadge ||
                vendor.manualBadgeTier === 'ruby'
              ? 'Insignia RUBÍ · Niveles desbloqueados: BASIC, PRO y ENTERPRISE · Comisión: 0%'
              : vendor.commercialPrivileges?.isOfficialCollaborator ||
                vendor.manualBadgeTier === 'collaborator'
              ? `Colaborador de Sound Lab Beats · Niveles desbloqueados: BASIC, PRO y ENTERPRISE · Comisión: 0%`
              : `Nivel efectivo: ${
                  vendor.commercialPrivileges?.effectivePlanTier || vendor.planTier || 'FREE'
                }${
                  vendor.paidPlanTier &&
                  vendor.paidPlanTier !== (vendor.planTier || 'FREE')
                    ? ` (Plan pagado: ${vendor.paidPlanTier})`
                    : ''
                } · Comisión aplicada a tus ventas: ${effectiveRate}%`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onViewPublicProfile(vendor.id, Boolean(vendor.isOwnerAccount))}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-white/10 bg-[#151520] px-4 text-xs font-medium text-[#E2E8F0] hover:border-[#60A5FA]/50 cursor-pointer"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Ver mi perfil público</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('publicar')}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#7C3AED] px-4 text-sm font-medium text-white hover:bg-[#6D28D9] cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Crear producto</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div className="rounded-lg border border-[#60A5FA]/40 bg-[#131C2E] px-4 py-3 text-sm text-[#BFDBFE]">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {errorMsg}
        </div>
      )}

      {/* KPI Row (Real Available & Accumulated) */}
      {wallet && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl border border-emerald-500/25 bg-[#10181A] p-5 space-y-1">
            <div className="flex items-center justify-between text-xs text-emerald-300">
              <span>Saldo real retirable</span>
              <Wallet className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            </div>
            <p className="font-mono text-base font-semibold text-white tabular-nums">
              {formatCurrencyTotalsList(
                wallet.realAvailable || { COP: 0, MXN: 0, USD: 0, EUR: 0 }
              )}
            </p>
            <p className="text-[11px] text-[#94A3B8]">
              Ventas reales aprobadas (Wompi/Stripe/PayPal)
            </p>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#111118] p-5 space-y-1">
            <div className="flex items-center justify-between text-xs text-[#94A3B8]">
              <span>Ingresos acumulados</span>
              <TrendingUp className="h-4 w-4 text-[#60A5FA]" aria-hidden="true" />
            </div>
            <p className="font-mono text-base font-semibold text-white tabular-nums">
              {formatCurrencyTotalsList(wallet.realAccumulated || wallet.accumulated)}
            </p>
            <p className="text-[11px] text-[#60A5FA]">
              Retirado / en proceso: {formatCurrencyTotalsList(wallet.withdrawn)}
            </p>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#111118] p-5 space-y-1">
            <div className="flex items-center justify-between text-xs text-[#94A3B8]">
              <span>Comisiones descontadas</span>
              <span className="font-mono text-xs text-[#CBD5E1] tabular-nums">
                {effectiveRate}%
              </span>
            </div>
            <p className="font-mono text-base font-semibold text-white tabular-nums">
              {formatCurrencyTotalsList(wallet.commissions)}
            </p>
            <p className="text-[11px] text-[#94A3B8]">
              Plan {vendor.planTier || 'FREE'}
            </p>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#111118] p-5 space-y-1">
            <div className="flex items-center justify-between text-xs text-[#94A3B8]">
              <span>Productos y pedidos</span>
              <Package className="h-4 w-4 text-[#8B5CF6]" aria-hidden="true" />
            </div>
            <p className="font-mono text-xl font-semibold text-white tabular-nums">
              {myProducts.length} / {wallet.orders.length}
            </p>
            <p className="text-xs text-[#64748B]">Publicados / Pedidos totales</p>
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#111118] p-1 border border-white/[0.08] w-fit">
        {[
          { id: 'productos', label: 'Mis productos' },
          { id: 'publicar', label: 'Crear producto' },
          { id: 'billetera', label: 'Billetera, retiros y verificación' },
          { id: 'planes', label: 'Planes (Pago Único)' },
          { id: 'perfil', label: 'Configuración de perfil y redes' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as typeof activeTab)}
            className={`h-9 rounded-md px-4 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === tab.id
                ? 'bg-[#7C3AED] text-white'
                : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loadingDash && (
        <p className="text-xs text-[#94A3B8]">Sincronizando datos de estudio...</p>
      )}

      {/* TAB 1: My Products */}
      {activeTab === 'productos' && (
        <div className="rounded-xl border border-white/[0.08] bg-[#111118] overflow-hidden">
          {myProducts.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <p className="font-display text-lg font-medium text-white">
                Aún no tienes productos creados
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('publicar')}
                className="inline-flex h-10 items-center rounded-lg bg-[#7C3AED] px-4 text-sm font-medium text-white cursor-pointer"
              >
                Publicar mi primer producto
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs font-medium text-[#94A3B8]">
                    <th className="py-3.5 px-5">Producto</th>
                    <th className="py-3.5 px-4">Categoría / Género</th>
                    <th className="py-3.5 px-4 text-right">Precio</th>
                    <th className="py-3.5 px-4">Archivo digital</th>
                    <th className="py-3.5 px-4">Aprobación</th>
                    <th className="py-3.5 px-5 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-sm">
                  {myProducts.map((prod) => (
                    <tr key={prod.id} className="hover:bg-white/[0.02]">
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-3">
                          <img
                            src={prod.coverUrl}
                            alt={prod.title}
                            referrerPolicy="no-referrer"
                            className="h-10 w-10 rounded-md object-cover border border-white/10 shrink-0"
                          />
                          <div>
                            <p className="font-medium text-white">{prod.title}</p>
                            <p className="text-xs text-[#94A3B8]">
                              {prod.salesCount} ventas
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#CBD5E1]">
                        {prod.category} · {prod.genre}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-white tabular-nums">
                        {formatMoney(prod.price, prod.currency)}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#94A3B8]">
                        {prod.hasDigitalFile ? prod.digitalFileName : 'No cargado'}
                      </td>
                      <td className="py-3.5 px-4 text-xs">
                        <span
                          className={
                            prod.approvalStatus === 'aprobado'
                              ? 'text-emerald-400 font-medium'
                              : prod.approvalStatus === 'pendiente'
                              ? 'text-amber-400 font-medium'
                              : prod.approvalStatus === 'rechazado'
                              ? 'text-rose-400 font-medium'
                              : 'text-[#94A3B8]'
                          }
                        >
                          {prod.approvalStatus}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingProduct(prod);
                              setEditTitle(prod.title);
                              setEditCategory(prod.category);
                              setEditGenre(prod.genre);
                              setEditPrice(String(prod.price));
                              setEditCurrency(prod.currency);
                              setEditStatus(
                                prod.approvalStatus === 'pausado' ? 'pausado' : 'aprobado'
                              );
                              setEditAudioDemoUrl(undefined);
                              setEditAudioFileName(null);
                              setEditAudioUploading(null);
                            }}
                            aria-label={`Editar ${prod.title}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/10 text-[#CBD5E1] hover:border-[#7C3AED] hover:text-white cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>

                          {confirmDeleteId === prod.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleDeleteProduct(prod.id)}
                                className="h-8 rounded-md bg-rose-600 px-2.5 text-xs font-medium text-white cursor-pointer"
                              >
                                Confirmar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="h-8 rounded-md border border-white/10 px-2 text-xs text-[#94A3B8] cursor-pointer"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(prod.id)}
                              aria-label={`Eliminar ${prod.title}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/10 text-[#94A3B8] hover:border-rose-500/50 hover:text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Create Product (with Cover Upload, Audio Demo Upload, Digital Deliverable Upload) */}
      {activeTab === 'publicar' && (
        <form
          onSubmit={handlePublishProduct}
          className="rounded-xl border border-white/[0.08] bg-[#111118] p-6 sm:p-8 space-y-5 max-w-3xl"
        >
          <h2 className="font-display text-xl font-semibold text-white">
            Publicar producto o servicio musical
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                Nombre del producto o servicio
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej. Noches de Medellín"
                className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white focus:border-[#7C3AED] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                Categoría
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white focus:border-[#7C3AED] focus:outline-none"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                Género musical
              </label>
              <select
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white focus:border-[#7C3AED] focus:outline-none"
              >
                {genres.map((g) => (
                  <option key={g.id} value={g.name}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                Moneda
              </label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-sm text-white focus:border-[#7C3AED] focus:outline-none"
              >
                {SUPPORTED_CURRENCIES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                Precio ({currency})
              </label>
              <input
                type="number"
                min={1}
                required
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-sm text-white focus:border-[#7C3AED] focus:outline-none"
              />
            </div>
          </div>

          {!category.toLowerCase().includes('servicio') ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                  BPM
                </label>
                <input
                  type="number"
                  value={bpm}
                  onChange={(e) => setBpm(e.target.value)}
                  className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-sm text-white focus:border-[#7C3AED] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                  Tonalidad
                </label>
                <input
                  type="text"
                  value={keySignature}
                  onChange={(e) => setKeySignature(e.target.value)}
                  className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white focus:border-[#7C3AED] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                  Duración
                </label>
                <input
                  type="text"
                  value={durationLabel}
                  onChange={(e) => setDurationLabel(e.target.value)}
                  className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white focus:border-[#7C3AED] focus:outline-none"
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                  Tiempo estimado de entrega (días)
                </label>
                <input
                  type="number"
                  min={1}
                  value={estimatedDeliveryDays}
                  onChange={(e) => setEstimatedDeliveryDays(e.target.value)}
                  className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-sm text-white focus:border-[#7C3AED] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                  Condiciones del servicio
                </label>
                <input
                  type="text"
                  value={serviceConditions}
                  onChange={(e) => setServiceConditions(e.target.value)}
                  placeholder="Ej. Incluye 2 revisiones, envío de pistas WAV"
                  className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white focus:border-[#7C3AED] focus:outline-none"
                />
              </div>
            </div>
          )}

          {/* Media & File Uploads */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-white/[0.06]">
            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                Imagen de portada
              </label>
              <select
                value={
                  coverUrl.startsWith('data:') || coverUrl.startsWith('/api/feed/media/')
                    ? 'custom'
                    : coverUrl
                }
                onChange={(e) => {
                  if (e.target.value !== 'custom') setCoverUrl(e.target.value);
                }}
                className="h-9 w-full rounded-lg border border-white/10 bg-[#09090D] px-2.5 text-xs text-white mb-2"
              >
                {COVER_PRESETS.map((p) => (
                  <option key={p.url} value={p.url}>
                    {p.label}
                  </option>
                ))}
                {(coverUrl.startsWith('data:') || coverUrl.startsWith('/api/feed/media/')) && (
                  <option value="custom">Imagen subida</option>
                )}
              </select>
              <label className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-white/20 bg-[#0D0D14] text-xs text-[#CBD5E1] hover:border-[#7C3AED] cursor-pointer">
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {uploadingPhotoTarget === 'productCover'
                    ? 'Subiendo imagen...'
                    : 'Subir imagen (alta resolución)'}
                </span>
                <input
                  type="file"
                  disabled={uploadingPhotoTarget !== null}
                  accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setErrorMsg(null);
                    const validationError = validateImageUploadFile(file);
                    if (validationError) {
                      setErrorMsg(validationError);
                      return;
                    }
                    setUploadingPhotoTarget('productCover');
                    try {
                      const uploaded = await uploadImageFile(file);
                      setCoverUrl(uploaded.url);
                      notify('Imagen de portada cargada correctamente.');
                    } catch (err) {
                      setErrorMsg(
                        err instanceof Error
                          ? err.message
                          : 'No fue posible subir la imagen de portada.'
                      );
                    } finally {
                      setUploadingPhotoTarget(null);
                    }
                  }}
                />
              </label>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                Vista previa de audio (.mp3 / .wav / .m4a)
              </label>
              <label className="inline-flex h-[76px] w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-white/20 bg-[#0D0D14] px-3 text-center text-xs text-[#CBD5E1] hover:border-[#7C3AED] cursor-pointer">
                <Upload className="h-4 w-4 text-[#A78BFA]" aria-hidden="true" />
                <span className="truncate max-w-full">
                  {audioUploadPercent !== null
                    ? `Subiendo audio (${audioUploadPercent}%)...`
                    : audioFileName || 'Cargar audio MP3/WAV/M4A'}
                </span>
                <input
                  type="file"
                  disabled={audioUploadPercent !== null}
                  accept="audio/mpeg,audio/mp3,audio/wav,audio/ogg,audio/mp4,audio/aac,audio/*,.mp3,.wav,.ogg,.m4a,.aac"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setErrorMsg(null);
                    const validationErr = validateAudioUploadFile(file);
                    if (validationErr) {
                      setErrorMsg(validationErr);
                      return;
                    }
                    setAudioUploadPercent(0);
                    try {
                      const uploaded = await uploadFeedMediaFile(file, 'audio', (pct) => {
                        setAudioUploadPercent(pct);
                      });
                      setAudioDemoDataUrl(uploaded.url);
                      setAudioFileName(file.name);
                      if (uploaded.durationSec && uploaded.durationSec > 0) {
                        setDurationLabel(formatTimeSeconds(uploaded.durationSec));
                      }
                      notify('Vista previa de audio cargada y lista para reproducirse.');
                    } catch (err) {
                      setErrorMsg(
                        err instanceof Error
                          ? err.message
                          : 'No fue posible subir la vista previa de audio.'
                      );
                    } finally {
                      setAudioUploadPercent(null);
                    }
                  }}
                />
              </label>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                Archivo digital entregable
              </label>
              <label className="inline-flex h-[76px] w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-white/20 bg-[#0D0D14] px-3 text-center text-xs text-[#CBD5E1] hover:border-[#60A5FA] cursor-pointer">
                <Upload className="h-4 w-4 text-[#60A5FA]" aria-hidden="true" />
                <span className="truncate max-w-full">
                  {digitalFilePayload?.fileName || 'Cargar ZIP / WAV / PDF'}
                </span>
                <input
                  type="file"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      const base64 = await readFileAsDataUrl(file);
                      setDigitalFilePayload({
                        base64,
                        fileName: file.name,
                        mimeType: file.type || 'application/octet-stream',
                      });
                    }
                  }}
                />
              </label>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
              Descripción
            </label>
            <textarea
              rows={3}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe la instrumentación, derechos o entregables..."
              className="w-full rounded-lg border border-white/10 bg-[#09090D] p-3 text-sm text-white focus:border-[#7C3AED] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
              Qué incluye (separado por coma)
            </label>
            <input
              type="text"
              value={deliverablesText}
              onChange={(e) => setDeliverablesText(e.target.value)}
              className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white focus:border-[#7C3AED] focus:outline-none"
            />
          </div>

          {category.toLowerCase().includes('letra') && (
            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                Fragmento de vista previa (opcional)
              </label>
              <input
                type="text"
                value={lyricExcerpt}
                onChange={(e) => setLyricExcerpt(e.target.value)}
                className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white focus:border-[#7C3AED] focus:outline-none"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={publishing}
            className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#7C3AED] px-6 text-sm font-medium text-white hover:bg-[#6D28D9] disabled:opacity-60 cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{publishing ? 'Publicando...' : 'Publicar producto'}</span>
          </button>
        </form>
      )}

      {/* TAB 3: Wallet, Identity Verification & Withdrawals */}
      {activeTab === 'billetera' && wallet && (
        <div className="space-y-8">
          <div className="rounded-xl border border-[#60A5FA]/30 bg-[#121827] px-5 py-3.5 text-xs text-[#BFDBFE]">
            Tus ventas confirmadas por Wompi, Stripe o PayPal acreditan <strong>Saldo Real Retirable</strong> una vez aprobadas. Cada solicitud de retiro pasa por verificación y control administrativo.
          </div>

          {/* Identity Verification Box */}
          <div className="rounded-xl border border-white/[0.08] bg-[#111118] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#A78BFA]" aria-hidden="true" />
                <h2 className="font-display text-lg font-semibold text-white">
                  Verificación de identidad para retiros reales
                </h2>
              </div>
              <span
                className={`rounded-md border px-2.5 py-0.5 text-xs font-medium ${
                  vendor.identityVerificationStatus === 'verificado' || vendor.isOwnerAccount
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                    : vendor.identityVerificationStatus === 'pendiente'
                    ? 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                    : 'border-white/15 bg-white/5 text-[#94A3B8]'
                }`}
              >
                {vendor.isOwnerAccount
                  ? 'Propietario verificado'
                  : vendor.identityVerificationStatus === 'verificado'
                  ? 'Identidad verificada'
                  : vendor.identityVerificationStatus === 'pendiente'
                  ? 'En revisión administrativa'
                  : 'No verificado'}
              </span>
            </div>

            {vendor.identityVerificationStatus !== 'verificado' && !vendor.isOwnerAccount ? (
              <form onSubmit={handleSaveIdentity} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  value={identityFullName}
                  onChange={(e) => setIdentityFullName(e.target.value)}
                  placeholder="Nombre legal completo (tal como aparece en tu documento)"
                  className="h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
                />
                <input
                  type="text"
                  required
                  value={identityDocument}
                  onChange={(e) => setIdentityDocument(e.target.value)}
                  placeholder={
                    vendor.identityDocumentMasked
                      ? `Documento registrado (${vendor.identityDocumentMasked})`
                      : 'Cédula / NIT / Pasaporte'
                  }
                  className="h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-xs text-white"
                />
                <button
                  type="submit"
                  disabled={savingIdentity}
                  className="h-9 rounded-lg bg-[#7C3AED] px-4 text-xs font-medium text-white hover:bg-[#6D28D9] disabled:opacity-60 cursor-pointer"
                >
                  {savingIdentity ? 'Enviando...' : 'Enviar verificación'}
                </button>
              </form>
            ) : (
              <p className="text-xs text-[#94A3B8]">
                Titular verificado: <strong className="text-white">{vendor.identityFullName || vendor.producerName}</strong>
                {vendor.identityDocumentMasked ? ` · Doc: ${vendor.identityDocumentMasked}` : ''}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Payout Methods */}
            <div className="lg:col-span-6 rounded-xl border border-white/[0.08] bg-[#111118] p-6 space-y-5">
              <div className="flex items-center gap-2">
                <Landmark className="h-4 w-4 text-[#60A5FA]" aria-hidden="true" />
                <h2 className="font-display text-lg font-semibold text-white">
                  Métodos de retiro registrados
                </h2>
              </div>

              <form onSubmit={handleAddPayoutMethod} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <select
                    value={methodType}
                    onChange={(e) =>
                      setMethodType(e.target.value as PayoutMethod['methodType'])
                    }
                    className="h-9 rounded-lg border border-white/10 bg-[#09090D] px-2.5 text-xs text-white"
                  >
                    <option value="Nequi">Nequi (Colombia)</option>
                    <option value="Bancolombia">Bancolombia</option>
                    <option value="Daviplata">Daviplata</option>
                    <option value="PayPal">PayPal (PayPal Payouts)</option>
                    <option value="Transferencia Bancaria">Transferencia Bancaria</option>
                  </select>
                  <select
                    value={methodCurrency}
                    onChange={(e) => setMethodCurrency(e.target.value as CurrencyCode)}
                    className="h-9 rounded-lg border border-white/10 bg-[#09090D] px-2.5 font-mono text-xs text-white"
                  >
                    {SUPPORTED_CURRENCIES.map((code) => (
                      <option key={code} value={code}>
                        {code}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    value={accountHolder}
                    onChange={(e) => setAccountHolder(e.target.value)}
                    placeholder="Nombre del titular"
                    className="h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
                  />
                  <input
                    type="text"
                    required
                    value={accountIdentifier}
                    onChange={(e) => setAccountIdentifier(e.target.value)}
                    placeholder={
                      methodType === 'PayPal'
                        ? 'Correo exacto de tu cuenta PayPal'
                        : 'Número cuenta / celular Nequi'
                    }
                    className="h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
                  />
                </div>

                <input
                  type="text"
                  value={methodCountry}
                  onChange={(e) => setMethodCountry(e.target.value)}
                  placeholder="País de la cuenta"
                  className="h-9 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
                />

                <button
                  type="submit"
                  className="h-9 rounded-lg bg-[#1C1C2B] border border-white/10 px-4 text-xs font-medium text-white hover:border-[#7C3AED] cursor-pointer"
                >
                  Agregar método de retiro
                </button>
              </form>

              <div className="space-y-2 pt-2 border-t border-white/[0.06]">
                {wallet.payoutMethods.length === 0 ? (
                  <p className="text-xs text-[#64748B]">
                    Aún no has registrado métodos de retiro.
                  </p>
                ) : (
                  wallet.payoutMethods.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-[#151520] px-3.5 py-2.5 text-xs"
                    >
                      <div>
                        <p className="font-medium text-white">
                          {m.methodType} · {m.accountIdentifierMasked}
                        </p>
                        <p className="text-[#94A3B8]">
                          {m.accountHolder} · {m.country} ({m.currency})
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/vendor/payout-methods/${m.id}`, {
                            method: 'DELETE',
                          });
                          loadDashboard();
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

            {/* Withdrawal Request Form */}
            <div className="lg:col-span-6 rounded-xl border border-white/[0.08] bg-[#111118] p-6 space-y-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-semibold text-white">
                  Solicitar retiro
                </h2>
                <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
                  Fondos Reales
                </span>
              </div>

              <form onSubmit={handleRequestWithdrawal} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-[#CBD5E1] mb-1">
                      Moneda
                    </label>
                    <select
                      value={withdrawCurrency}
                      onChange={(e) =>
                        setWithdrawCurrency(e.target.value as CurrencyCode)
                      }
                      className="h-9 w-full rounded-lg border border-white/10 bg-[#09090D] px-2.5 font-mono text-xs text-white"
                    >
                      {SUPPORTED_CURRENCIES.map((code) => {
                        const bal =
                          wallet.realAvailable?.[code] ?? wallet.available[code] ?? 0;
                        return (
                          <option key={code} value={code}>
                            {code} (Disp: {formatMoney(bal, code)})
                          </option>
                        );
                      })}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-[#CBD5E1] mb-1">
                      Monto a solicitar
                    </label>
                    <input
                      type="number"
                      min={1}
                      step="any"
                      required
                      value={withdrawAmount}
                      onChange={(e) => setWithdrawAmount(e.target.value)}
                      className="h-9 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-xs text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-[#CBD5E1] mb-1">
                    Cuenta destino
                  </label>
                  <select
                    value={selectedMethodId}
                    onChange={(e) => setSelectedMethodId(e.target.value)}
                    required
                    className="h-9 w-full rounded-lg border border-white/10 bg-[#09090D] px-2.5 text-xs text-white"
                  >
                    <option value="">Selecciona un método registrado</option>
                    {wallet.payoutMethods.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.methodType} ({m.accountIdentifierMasked}) · {m.currency}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="submit"
                  className="h-10 rounded-lg bg-emerald-600 px-5 text-xs font-medium text-white hover:bg-emerald-500 cursor-pointer"
                >
                  Enviar solicitud de retiro
                </button>
              </form>

              <div className="space-y-2 pt-2 border-t border-white/[0.06]">
                <h3 className="text-xs font-medium text-[#94A3B8]">
                  Solicitudes de retiro registradas
                </h3>
                {wallet.withdrawals.length === 0 ? (
                  <p className="text-xs text-[#64748B]">
                    Sin solicitudes de retiro todavía.
                  </p>
                ) : (
                  wallet.withdrawals.map((w) => (
                    <div
                      key={w.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#151520] px-3.5 py-2.5 text-xs"
                    >
                      <div>
                        <p className="font-mono text-white tabular-nums">
                          {formatMoney(w.amount, w.currency)}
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
                      <span
                        className={`font-medium ${
                          w.status === 'completado'
                            ? 'text-emerald-400'
                            : w.status === 'rechazado' || w.status === 'rechazada'
                            ? 'text-rose-400'
                            : 'text-[#A78BFA]'
                        }`}
                      >
                        {w.status}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Movements & Sales History */}
          <div className="rounded-xl border border-white/[0.08] bg-[#111118] overflow-hidden">
            <div className="border-b border-white/[0.08] px-6 py-4">
              <h2 className="font-display text-lg font-semibold text-white">
                Historial de movimientos e ingresos
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs font-medium text-[#94A3B8]">
                    <th className="py-3 px-5">Fecha</th>
                    <th className="py-3 px-4">Concepto</th>
                    <th className="py-3 px-4">Tipo</th>
                    <th className="py-3 px-5 text-right">Monto</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-xs">
                  {wallet.movements.map((mov) => (
                    <tr key={mov.id}>
                      <td className="py-3 px-5 font-mono text-[#94A3B8] tabular-nums">
                        {mov.date}
                      </td>
                      <td className="py-3 px-4 text-white">{mov.description}</td>
                      <td className="py-3 px-4 text-[#CBD5E1]">{mov.type}</td>
                      <td
                        className={`py-3 px-5 text-right font-mono font-semibold tabular-nums ${
                          mov.amount >= 0 ? 'text-emerald-400' : 'text-amber-300'
                        }`}
                      >
                        {mov.amount >= 0 ? '+' : ''}
                        {formatMoney(mov.amount, mov.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3B: One-Time Seller Plans (FREE, BASIC, PRO, ENTERPRISE) */}
      {activeTab === 'planes' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#7C3AED]/35 bg-[#141224] p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#A78BFA]">
                <Award className="h-4 w-4" aria-hidden="true" />
                <span>Planes de Vendedor · Pago Único Sin Suscripciones Recurrentes</span>
              </div>
              <p className="text-xs text-[#CBD5E1]">
                Mejora tu plan con un único pago verificado. Con <strong>PRO</strong> o{' '}
                <strong>ENTERPRISE</strong> conservas el 100% de tus ventas (0% comisión de Sound Lab Beats).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={planCurrency}
                onChange={(e) => setPlanCurrency(e.target.value as CurrencyCode)}
                aria-label="Moneda para el plan"
                className="h-9 rounded-lg border border-white/10 bg-[#09090D] px-2.5 font-mono text-xs text-white"
              >
                {SUPPORTED_CURRENCIES.map((code) => (
                  <option key={code} value={code}>
                    Pagar en {code}
                  </option>
                ))}
              </select>
              <select
                value={planProvider}
                onChange={(e) => setPlanProvider(e.target.value as PaymentProvider)}
                aria-label="Pasarela para pagar plan"
                className="h-9 rounded-lg border border-white/10 bg-[#09090D] px-2.5 text-xs text-white"
              >
                <option value="wompi">Wompi (COP)</option>
                <option value="stripe">Stripe (COP/MXN/USD/EUR)</option>
                <option value="paypal">PayPal (MXN/USD/EUR)</option>
              </select>
              <span className="font-mono text-[11px] text-[#94A3B8]">
                Modo: {paymentMode.toUpperCase()}
              </span>
            </div>
          </div>

          {planCheckoutSession && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1 text-xs">
                <p className="font-semibold text-emerald-200">
                  Pago único creado para plan {planCheckoutSession.tier} ({planCheckoutSession.provider.toUpperCase()})
                </p>
                <p className="font-mono text-[#CBD5E1]">
                  Referencia: {planCheckoutSession.reference}
                </p>
              </div>
              <a
                href={planCheckoutSession.checkoutUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#7C3AED] px-5 text-xs font-semibold text-white hover:bg-[#6D28D9]"
              >
                <CreditCard className="h-4 w-4" aria-hidden="true" />
                <span>Ir a pagar en {planCheckoutSession.provider.toUpperCase()}</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {(() => {
              const vendorPrivs =
                vendor.commercialPrivileges ||
                resolveClientCommercialPrivileges({
                  role: currentUser?.role,
                  isOwnerAccount: vendor.isOwnerAccount,
                  paidPlanTier: vendor.paidPlanTier ?? vendor.planTier,
                  planTier: vendor.planTier,
                  manualBadgeTier: vendor.manualBadgeTier ?? currentUser?.manualBadgeTier,
                  sellerPlans,
                });

              return sellerPlans.map((plan) => {
                const isEffectiveCurrent = vendorPrivs.effectivePlanTier === plan.tier;
                const isTierUnlocked = vendorPrivs.unlockedTiers.includes(plan.tier);
                const isPaidExact = vendorPrivs.paidPlanTier === plan.tier;
                const isUnlockedByBadgeOrCollaborator =
                  isTierUnlocked &&
                  SELLER_TIER_ORDER[plan.tier] >
                    SELLER_TIER_ORDER[vendorPrivs.paidPlanTier];

                const price = Number(plan.oneTimePriceByCurrency?.[planCurrency] || 0);
                const gatewayInfo = paymentProviders.find(
                  (p) => p.provider === planProvider
                );
                const gatewaySupportsCurrency = Boolean(
                  gatewayInfo?.supportedCurrencies.includes(planCurrency)
                );
                const canCheckout =
                  plan.active &&
                  plan.tier !== 'FREE' &&
                  !isTierUnlocked &&
                  !vendorPrivs.isRubyBadge &&
                  !vendorPrivs.isOfficialCollaborator &&
                  !vendor.isOwnerAccount &&
                  price > 0 &&
                  Boolean(gatewayInfo?.configured) &&
                  gatewayInfo?.active !== false &&
                  gatewaySupportsCurrency;

                const badgeInclusionText =
                  plan.tier === 'BASIC'
                    ? 'Incluye insignia de verificación Bronce'
                    : plan.tier === 'PRO'
                    ? 'Incluye insignia de verificación Plata'
                    : plan.tier === 'ENTERPRISE'
                    ? 'Incluye insignia de verificación Oro'
                    : 'Sin insignia de verificación';

                return (
                  <div
                    key={plan.tier}
                    className={`rounded-xl border p-5 flex flex-col justify-between space-y-5 ${
                      isEffectiveCurrent
                        ? 'border-[#7C3AED] bg-[#17132A]'
                        : isUnlockedByBadgeOrCollaborator
                        ? 'border-emerald-500/40 bg-[#0E1918]'
                        : 'border-white/[0.08] bg-[#111118]'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-display text-lg font-semibold text-white">
                            {plan.name}
                          </span>
                          <ArtistBadge planTier={plan.tier} size="lg" />
                        </div>
                        <span className="font-mono text-xs font-semibold text-[#60A5FA] tabular-nums shrink-0">
                          {plan.commissionRate}% com.
                        </span>
                      </div>
                      <p className="font-mono text-2xl font-bold text-white tabular-nums">
                        {plan.tier === 'FREE'
                          ? 'Gratis'
                          : isUnlockedByBadgeOrCollaborator
                          ? 'Desbloqueado'
                          : formatMoney(price, planCurrency)}
                      </p>
                      <p className="text-[11px] font-medium text-[#A78BFA]">
                        {plan.tier === 'FREE'
                          ? 'Sin costo de activación'
                          : isUnlockedByBadgeOrCollaborator
                          ? vendorPrivs.isRubyBadge
                            ? 'Incluido por Insignia RUBÍ (0% com.)'
                            : vendorPrivs.isOfficialCollaborator
                            ? 'Incluido por estatus Colaborador Oficial (0% com.)'
                            : 'Desbloqueado sin costo por insignia del Owner'
                          : 'Pago único · sin renovación automática'}
                      </p>

                      {/* Real Verification Badge Showcase for Plan */}
                      <div className="flex items-center gap-2.5 border-y border-white/[0.08] py-2.5 text-xs">
                        {plan.tier === 'FREE' ? (
                          <>
                            <Ban className="h-4 w-4 text-[#64748B] shrink-0" aria-hidden="true" />
                            <span className="text-[#94A3B8]">{badgeInclusionText}</span>
                          </>
                        ) : (
                          <>
                            <ArtistBadge planTier={plan.tier} size="md" />
                            <span className="font-medium text-white">{badgeInclusionText}</span>
                          </>
                        )}
                      </div>

                      <p className="text-xs text-[#94A3B8]">{plan.description}</p>
                      <ul className="space-y-1.5 text-xs text-[#CBD5E1] pt-2 border-t border-white/[0.06]">
                        {plan.benefits.map((b, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                            <span>{b}</span>
                          </li>
                        ))}
                      </ul>
                      {plan.limitsAndConditions && (
                        <p className="rounded-lg border border-white/[0.06] bg-[#09090D]/70 p-2.5 text-[11px] text-[#94A3B8] leading-relaxed">
                          {plan.limitsAndConditions}
                        </p>
                      )}
                    </div>

                    {isEffectiveCurrent ? (
                      <div className="h-9 flex items-center justify-center rounded-lg border border-[#7C3AED]/40 bg-[#7C3AED]/20 text-xs font-semibold text-white px-2 text-center">
                        {vendorPrivs.isOfficialCollaborator
                          ? 'Incluido en Colaborador Oficial'
                          : isUnlockedByBadgeOrCollaborator
                          ? 'Nivel activo por insignia del Owner'
                          : 'Plan actual activo'}
                      </div>
                    ) : isUnlockedByBadgeOrCollaborator ? (
                      <div className="h-9 flex items-center justify-center rounded-lg border border-emerald-500/35 bg-emerald-500/10 text-xs font-semibold text-emerald-300 px-2 text-center">
                        {vendorPrivs.isOfficialCollaborator
                          ? 'Incluido en Colaborador Oficial'
                          : 'Desbloqueado por insignia del Owner'}
                      </div>
                    ) : isPaidExact || plan.tier === 'FREE' ? (
                      <div className="h-9 flex items-center justify-center rounded-lg border border-white/10 text-xs text-[#64748B]">
                        {plan.tier === 'FREE' ? 'Plan base gratuito' : 'Plan pagado incluido'}
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <button
                          type="button"
                          disabled={!canCheckout || buyingPlan}
                          onClick={() => {
                            setSelectedPlanTier(plan.tier);
                            handleBuySellerPlan(plan.tier);
                          }}
                          className="h-10 w-full rounded-lg bg-[#7C3AED] text-xs font-medium text-white hover:bg-[#6D28D9] disabled:opacity-50 cursor-pointer"
                        >
                          {buyingPlan && selectedPlanTier === plan.tier
                            ? 'Iniciando pago...'
                            : `Adquirir ${plan.tier} (Pago único)`}
                        </button>
                        {!gatewayInfo?.configured && (
                          <p className="text-[10px] text-amber-300 text-center">
                            Configura {planProvider.toUpperCase()} en el servidor para activar el cobro.
                          </p>
                        )}
                        {gatewayInfo?.configured && !gatewaySupportsCurrency && (
                          <p className="text-[10px] text-amber-300 text-center">
                            {planProvider.toUpperCase()} no procesa {planCurrency}.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              });
            })()}
          </div>
        </div>
      )}

      {/* TAB 4: Public Profile, Photos, Social Links & Public Contact */}
      {activeTab === 'perfil' && (
        <form
          onSubmit={handleSaveVendorProfile}
          className="rounded-xl border border-white/[0.08] bg-[#111118] p-6 sm:p-8 space-y-6 max-w-4xl"
        >
          <h2 className="font-display text-xl font-semibold text-white">
            Configuración de tu perfil público y redes sociales
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                Foto de perfil (avatar · PNG, JPG, WebP)
              </label>
              <label className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-dashed border-white/20 bg-[#09090D] text-xs text-[#CBD5E1] hover:border-[#7C3AED] cursor-pointer">
                <Upload className="h-3.5 w-3.5" />
                <span>
                  {uploadingPhotoTarget === 'profAvatar'
                    ? 'Subiendo foto de perfil...'
                    : 'Subir foto de perfil'}
                </span>
                <input
                  type="file"
                  disabled={uploadingPhotoTarget !== null}
                  accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setErrorMsg(null);
                    const validationError = validateImageUploadFile(file);
                    if (validationError) {
                      setErrorMsg(validationError);
                      return;
                    }
                    setUploadingPhotoTarget('profAvatar');
                    try {
                      const uploaded = await uploadImageFile(file);
                      setProfAvatar(uploaded.url);
                      notify('Foto de perfil lista para guardar.');
                    } catch (err) {
                      setErrorMsg(
                        err instanceof Error
                          ? err.message
                          : 'No fue posible subir la foto de perfil.'
                      );
                    } finally {
                      setUploadingPhotoTarget(null);
                    }
                  }}
                />
              </label>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                Foto de portada (banner · PNG, JPG, WebP)
              </label>
              <label className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-dashed border-white/20 bg-[#09090D] text-xs text-[#CBD5E1] hover:border-[#7C3AED] cursor-pointer">
                <Upload className="h-3.5 w-3.5" />
                <span>
                  {uploadingPhotoTarget === 'profCover'
                    ? 'Subiendo foto de portada...'
                    : 'Subir foto de portada'}
                </span>
                <input
                  type="file"
                  disabled={uploadingPhotoTarget !== null}
                  accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setErrorMsg(null);
                    const validationError = validateImageUploadFile(file);
                    if (validationError) {
                      setErrorMsg(validationError);
                      return;
                    }
                    setUploadingPhotoTarget('profCover');
                    try {
                      const uploaded = await uploadImageFile(file);
                      setProfCover(uploaded.url);
                      notify('Foto de portada lista para guardar.');
                    } catch (err) {
                      setErrorMsg(
                        err instanceof Error
                          ? err.message
                          : 'No fue posible subir la foto de portada.'
                      );
                    } finally {
                      setUploadingPhotoTarget(null);
                    }
                  }}
                />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                Nombre artístico / Productor
              </label>
              <input
                type="text"
                required
                value={profName}
                onChange={(e) => setProfName(e.target.value)}
                className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                Especialidad
              </label>
              <input
                type="text"
                value={profSpecialty}
                onChange={(e) => setProfSpecialty(e.target.value)}
                className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                País
              </label>
              <select
                value={profCountry}
                onChange={(e) => setProfCountry(e.target.value)}
                className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white"
              >
                <CountrySelectOptions />
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                Ciudad
              </label>
              <input
                type="text"
                value={profCity}
                onChange={(e) => setProfCity(e.target.value)}
                className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
              Biografía pública
            </label>
            <textarea
              rows={3}
              value={profBio}
              onChange={(e) => setProfBio(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-[#09090D] p-3 text-sm text-white"
            />
          </div>

          <div>
            <span className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
              Géneros musicales
            </span>
            <div className="flex flex-wrap gap-1.5">
              {genres.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() =>
                    setProfGenres((prev) =>
                      prev.includes(g.name)
                        ? prev.filter((x) => x !== g.name)
                        : [...prev, g.name]
                    )
                  }
                  className={`rounded-md px-2.5 py-1 text-xs border cursor-pointer ${
                    profGenres.includes(g.name)
                      ? 'border-[#7C3AED] bg-[#7C3AED]/25 text-white'
                      : 'border-white/10 bg-[#09090D] text-[#94A3B8]'
                  }`}
                >
                  {g.name}
                </button>
              ))}
            </div>
          </div>

          {/* Social Links Builder */}
          <div className="space-y-3 pt-4 border-t border-white/[0.06]">
            <h3 className="text-sm font-semibold text-white">
              Redes sociales (muestra tu usuario e icono en lugar de URLs largas)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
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
                placeholder="@tuusuario o nombre visible"
                className="sm:col-span-3 h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
              />
              <input
                type="text"
                value={newSocialUrl}
                onChange={(e) => setNewSocialUrl(e.target.value)}
                placeholder="https://instagram.com/tuusuario"
                className="sm:col-span-4 h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
              />
              <button
                type="button"
                onClick={handleAddSocialLink}
                className="sm:col-span-2 h-9 rounded-lg bg-[#1E1E2E] border border-white/10 text-xs font-medium text-white hover:border-[#7C3AED] cursor-pointer"
              >
                Añadir red
              </button>
            </div>

            {profSocials.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {profSocials.map((s) => (
                  <div
                    key={s.id}
                    className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#151520] px-3 py-1.5 text-xs text-white"
                  >
                    <span className="text-[#A78BFA]">{s.platform}:</span>
                    <span>{s.handle}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setProfSocials((prev) => prev.filter((item) => item.id !== s.id))
                      }
                      className="text-[#94A3B8] hover:text-rose-400 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Public Contact Preferences */}
          <div className="space-y-3 pt-4 border-t border-white/[0.06]">
            <label className="flex items-center gap-2.5 text-xs text-[#E2E8F0] cursor-pointer">
              <input
                type="checkbox"
                checked={profShowContact}
                onChange={(e) => setProfShowContact(e.target.checked)}
                className="accent-[#7C3AED]"
              />
              <span>Mostrar datos de contacto públicamente en mi perfil de productor</span>
            </label>

            {profShowContact && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="email"
                  value={profContactEmail}
                  onChange={(e) => setProfContactEmail(e.target.value)}
                  placeholder="Correo público de contrataciones"
                  className="h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
                />
                <input
                  type="text"
                  value={profContactPhone}
                  onChange={(e) => setProfContactPhone(e.target.value)}
                  placeholder="Teléfono o WhatsApp público"
                  className="h-9 rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-xs text-white"
                />
              </div>
            )}
          </div>

          <button
            type="submit"
            className="inline-flex h-11 items-center rounded-lg bg-[#7C3AED] px-6 text-sm font-medium text-white hover:bg-[#6D28D9] cursor-pointer"
          >
            Guardar configuración de perfil
          </button>
        </form>
      )}

      {/* Edit Product Modal */}
      {editingProduct && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-md rounded-2xl border border-white/10 bg-[#111118] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-white">
                Editar producto
              </h3>
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="text-[#94A3B8] hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs text-[#CBD5E1] mb-1">Nombre</label>
              <input
                type="text"
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#CBD5E1] mb-1">Categoría</label>
                <select
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                  className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-2 text-xs text-white"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#CBD5E1] mb-1">Género</label>
                <select
                  value={editGenre}
                  onChange={(e) => setEditGenre(e.target.value)}
                  className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-2 text-xs text-white"
                >
                  {genres.map((g) => (
                    <option key={g.id} value={g.name}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#CBD5E1] mb-1">Moneda</label>
                <select
                  value={editCurrency}
                  onChange={(e) => setEditCurrency(e.target.value as CurrencyCode)}
                  className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-sm text-white"
                >
                  {SUPPORTED_CURRENCIES.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#CBD5E1] mb-1">Precio</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={editPrice}
                  onChange={(e) => setEditPrice(e.target.value)}
                  className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-sm text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-[#CBD5E1] mb-1">Visibilidad</label>
              <select
                value={editStatus}
                onChange={(e) =>
                  setEditStatus(e.target.value as 'aprobado' | 'pausado')
                }
                className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white"
              >
                <option value="aprobado">Activo en tienda</option>
                <option value="pausado">Pausado</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-[#CBD5E1] mb-1">
                Vista previa de audio (.mp3 / .wav / .m4a)
              </label>
              <label className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-dashed border-white/20 bg-[#09090D] px-3 text-xs text-[#CBD5E1] hover:border-[#7C3AED] cursor-pointer">
                <Upload className="h-3.5 w-3.5 text-[#A78BFA] shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {editAudioUploading !== null
                    ? `Subiendo audio (${editAudioUploading}%)...`
                    : editAudioFileName
                    ? `Nuevo audio listo: ${editAudioFileName}`
                    : editingProduct.audioDemoUrl
                    ? 'Reemplazar audio demo actual'
                    : 'Cargar audio demo (.mp3 / .wav)'}
                </span>
                <input
                  type="file"
                  disabled={editAudioUploading !== null}
                  accept="audio/mpeg,audio/mp3,audio/wav,audio/ogg,audio/mp4,audio/aac,audio/*,.mp3,.wav,.ogg,.m4a,.aac"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setErrorMsg(null);
                    const validationErr = validateAudioUploadFile(file);
                    if (validationErr) {
                      setErrorMsg(validationErr);
                      return;
                    }
                    setEditAudioUploading(0);
                    try {
                      const uploaded = await uploadFeedMediaFile(file, 'audio', (pct) => {
                        setEditAudioUploading(pct);
                      });
                      setEditAudioDemoUrl(uploaded.url);
                      setEditAudioFileName(file.name);
                    } catch (err) {
                      setErrorMsg(
                        err instanceof Error
                          ? err.message
                          : 'No fue posible subir el archivo de audio.'
                      );
                    } finally {
                      setEditAudioUploading(null);
                    }
                  }}
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="h-10 rounded-lg border border-white/10 px-4 text-sm text-[#CBD5E1] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={editAudioUploading !== null}
                className="h-10 rounded-lg bg-[#7C3AED] px-5 text-sm font-medium text-white hover:bg-[#6D28D9] disabled:opacity-60 cursor-pointer"
              >
                Guardar
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
};
