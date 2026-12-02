import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Disc3,
  Globe,
  Headphones,
  Search,
  Sparkles,
} from 'lucide-react';
import { motion } from 'motion/react';
import { AccountView } from './components/AccountView';
import { AdminPanel, type AdminTab } from './components/AdminPanel';
import { AudioPlayerBar } from './components/AudioPlayerBar';
import { AuthModal } from './components/AuthModal';
import { CartDrawer } from './components/CartDrawer';
import { ChatModal } from './components/ChatModal';
import { ContactView } from './components/ContactView';
import { CountrySelectOptions } from './components/CountrySelectOptions';
import { FeedSection } from './components/FeedSection';
import { Navbar } from './components/Navbar';
import { NotificationsModal } from './components/NotificationsModal';
import { OwnerCreatorProfileView } from './components/OwnerCreatorProfile';
import { ProductCard } from './components/ProductCard';
import { ProductDetailModal } from './components/ProductDetailModal';
import { ReportProblemModal } from './components/ReportProblemModal';
import { SavedPostsView } from './components/SavedPostsView';
import { SettingsModal } from './components/SettingsModal';
import { UserPublicProfile } from './components/UserPublicProfile';
import { VendorPanel } from './components/VendorPanel';
import { VendorPublicProfile } from './components/VendorPublicProfile';
import { HERO_STUDIO_IMAGE } from './data/brandAssets';
import type {
  ActiveSection,
  CartItem,
  CategoryItem,
  CompanyContactConfig,
  CurrencyCode,
  FollowStats,
  GenreItem,
  LanguageCode,
  MusicProduct,
  OrderRecord,
  OwnerCreatorProfile,
  PaymentProvider,
  PaymentProviderInfo,
  PaymentTransaction,
  PlatformSettings,
  PublicBootstrapPayload,
  SellerPlanConfig,
  UserAccount,
  VendorApplication,
  VendorProfile,
} from './types';
import { ApiError, apiFetch, logoutSession, setAuthToken } from './utils/api';
import {
  audioEngine,
  getPreferredMediaMuted,
  getPreferredMediaVolume,
} from './utils/audioEngine';
import { SUPPORTED_CURRENCIES, getCurrencyForCountry } from './utils/formatters';
import { getTranslations } from './utils/i18n';

const PERSISTABLE_SECTIONS: ActiveSection[] = [
  'inicio',
  'tienda',
  'feed',
  'guardados',
  'vendedores',
  'mi-cuenta',
  'admin',
  'contacto',
];

function getInitialSectionFromUrl(): ActiveSection {
  if (typeof window === 'undefined') return 'inicio';
  const params = new URLSearchParams(window.location.search);
  const sec = params.get('sec') as ActiveSection | null;
  if (sec && PERSISTABLE_SECTIONS.includes(sec)) {
    return sec;
  }
  return 'inicio';
}

function syncSectionToUrl(section: ActiveSection) {
  if (typeof window === 'undefined') return;
  const params = new URLSearchParams(window.location.search);
  // Keep deep-link views clean when navigating top-level sections
  params.delete('perfil');
  params.delete('usuario');
  params.delete('post');
  if (PERSISTABLE_SECTIONS.includes(section) && section !== 'inicio') {
    params.set('sec', section);
  } else {
    params.delete('sec');
  }
  const qs = params.toString();
  const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}`;
  window.history.replaceState({}, '', nextUrl);
}

export default function App() {
  const [activeSection, setActiveSection] = useState<ActiveSection>(getInitialSectionFromUrl);
  const [selectedVendorId, setSelectedVendorId] = useState<string | null>(null);
  const [selectedPublicUserId, setSelectedPublicUserId] = useState<string | null>(null);
  const [adminActiveTab, setAdminActiveTab] = useState<AdminTab>('resumen');
  const [focusedAdminReportId, setFocusedAdminReportId] = useState<string | null>(null);
  const [profileReturnContext, setProfileReturnContext] = useState<
    | { type: 'admin' }
    | { type: 'feed' }
    | { type: 'guardados' }
    | {
        type: 'chat';
        partner: {
          id: string;
          name: string;
          alias: string;
          avatar?: string;
          role?: string;
          isOwnerAccount?: boolean;
          manualBadgeTier?: string | null;
          planTier?: string;
        };
      }
    | null
  >(null);

  // Server-backed marketplace state
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [genres, setGenres] = useState<GenreItem[]>([]);
  const [products, setProducts] = useState<MusicProduct[]>([]);
  const [vendors, setVendors] = useState<VendorProfile[]>([]);
  const [ownerProfile, setOwnerProfile] = useState<OwnerCreatorProfile | null>(null);
  const [ownerFollowStats, setOwnerFollowStats] = useState<FollowStats | null>(null);
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [publicCompanyContacts, setPublicCompanyContacts] =
    useState<Partial<CompanyContactConfig> | null>(null);
  const [sellerPlans, setSellerPlans] = useState<SellerPlanConfig[]>([]);
  const [paymentProviders, setPaymentProviders] = useState<PaymentProviderInfo[]>([]);
  const [paymentMode, setPaymentMode] = useState<'test' | 'live'>('test');
  const [loadingBootstrap, setLoadingBootstrap] = useState(true);
  const [paymentBanner, setPaymentBanner] = useState<{
    tone: 'ok' | 'warn' | 'err';
    text: string;
  } | null>(null);

  // Auth & User state
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [isRestoringSession, setIsRestoringSession] = useState(true);
  const [currentVendorProfile, setCurrentVendorProfile] = useState<VendorProfile | null>(
    null
  );
  const [pendingApplication, setPendingApplication] =
    useState<VendorApplication | null>(null);

  // Language, market country & currency preferences
  const [language, setLanguage] = useState<LanguageCode>('es');
  const [preferredCurrency, setPreferredCurrency] = useState<CurrencyCode>('COP');
  const [displayCurrency, setDisplayCurrency] = useState<CurrencyCode | 'Native'>('Native');
  const [buyerCountry, setBuyerCountry] = useState('Colombia');
  const [currencyFilter, setCurrencyFilter] = useState<'Auto' | 'Todas' | CurrencyCode>(
    'Todas'
  );

  // Cart & Modals
  const [cart, setCart] = useState<CartItem[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<MusicProduct | null>(null);

  // Private Messaging State
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [chatPartner, setChatPartner] = useState<{
    id: string;
    name: string;
    alias: string;
    avatar?: string;
    role?: string;
    isOwnerAccount?: boolean;
    manualBadgeTier?: string | null;
    planTier?: string;
  } | null>(null);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);
  const prevUnreadRef = useRef<number>(0);

  // Feed / Reels, Saved & Notifications State
  const [focusedFeedPostId, setFocusedFeedPostId] = useState<string | null>(null);
  const [activeFeedMediaPostId, setActiveFeedMediaPostId] = useState<string | null>(null);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState(0);

  // Storefront Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Todos');
  const [selectedGenre, setSelectedGenre] = useState('Todos');
  const [sortBy, setSortBy] = useState<
    'destacados' | 'mas-vendidos' | 'recientes' | 'precio-asc' | 'precio-desc' | 'bpm-asc'
  >('destacados');

  // Audio Player State
  const [playingProduct, setPlayingProduct] = useState<MusicProduct | null>(null);
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [audioProgress, setAudioProgress] = useState(0);
  const [audioElapsed, setAudioElapsed] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [audioVolume, setAudioVolume] = useState(() => getPreferredMediaVolume(0.8));
  const [isAudioMuted, setIsAudioMuted] = useState(() => getPreferredMediaMuted(false));

  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const t = getTranslations(language);

  const fetchBootstrap = async () => {
    try {
      const data = await apiFetch<PublicBootstrapPayload>('/api/bootstrap');
      setCategories(data.categories);
      setGenres(data.genres);
      setProducts(data.products);
      setVendors(data.vendors);
      setOwnerProfile(data.ownerProfile);
      setOwnerFollowStats(data.ownerFollowStats || data.ownerProfile?.followStats || null);
      setSettings(data.settings);
      setPublicCompanyContacts(data.publicCompanyContacts || null);
      setSellerPlans(data.sellerPlans || []);
      setPaymentProviders(data.paymentProviders || []);
      setPaymentMode(data.paymentMode || 'test');

      // Deep-link to shared artist/creator/user profile or Feed post (?perfil=, ?usuario=, ?post=)
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        const perfilId = params.get('perfil');
        const userIdParam = params.get('usuario');
        const postIdParam = params.get('post');
        if (postIdParam) {
          setFocusedFeedPostId(postIdParam);
          setActiveSection('feed');
        } else if (perfilId === 'ven-owner') {
          setActiveSection('perfil-creador');
        } else if (perfilId && data.vendors.some((v) => v.id === perfilId)) {
          setSelectedVendorId(perfilId);
          setActiveSection('perfil-vendedor');
        } else if (userIdParam) {
          setSelectedPublicUserId(userIdParam);
          setActiveSection('perfil-usuario');
        }
      }
    } catch (err) {
      console.error('Error cargando bootstrap:', err);
    } finally {
      setLoadingBootstrap(false);
    }
  };

  const restoreRetryTimerRef = useRef<number | null>(null);

  const restoreSession = async (attempt = 0) => {
    if (restoreRetryTimerRef.current) {
      window.clearTimeout(restoreRetryTimerRef.current);
      restoreRetryTimerRef.current = null;
    }
    try {
      const me = await apiFetch<{
        user: UserAccount | null;
        token?: string | null;
        vendor?: VendorProfile | null;
        pendingApplication?: VendorApplication | null;
      }>('/api/auth/me');
      if (me.user) {
        if (me.token) {
          setAuthToken(me.token);
        }
        setCurrentUser(me.user);
        setCurrentVendorProfile(me.vendor || null);
        setPendingApplication(me.pendingApplication || null);
      } else {
        setAuthToken(null);
        setCurrentUser(null);
        setCurrentVendorProfile(null);
        setPendingApplication(null);
      }
      setIsRestoringSession(false);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setAuthToken(null);
        setCurrentUser(null);
        setCurrentVendorProfile(null);
        setPendingApplication(null);
        setIsRestoringSession(false);
        return;
      }
      // Transient network / server restart error (never log out while offline/reconnecting)
      if (attempt < 3) {
        const delays = [800, 1800, 3200];
        restoreRetryTimerRef.current = window.setTimeout(() => {
          void restoreSession(attempt + 1);
        }, delays[attempt] || 2000);
      } else {
        setIsRestoringSession(false);
      }
    }
  };

  useEffect(() => {
    void fetchBootstrap();
    void restoreSession(0);

    const handleOnlineOrVisible = () => {
      if (typeof document === 'undefined' || document.visibilityState !== 'hidden') {
        void restoreSession(0);
      }
    };
    window.addEventListener('online', handleOnlineOrVisible);
    document.addEventListener('visibilitychange', handleOnlineOrVisible);

    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const paymentReturn = params.get('payment_return');
      const txId = params.get('txId');
      if (paymentReturn && txId) {
        const verifyPaymentReturn = async () => {
          try {
            if (paymentReturn === 'paypal') {
              const token = params.get('token') || '';
              const res = await apiFetch<{
                tx?: PaymentTransaction;
                alreadyProcessed?: boolean;
              }>('/api/payments/paypal/capture', {
                method: 'POST',
                body: JSON.stringify({ txId, paypalOrderId: token }),
              });
              if (res.tx?.status === 'aprobado') {
                setPaymentBanner({
                  tone: 'ok',
                  text: 'Pago en PayPal verificado y aprobado correctamente.',
                });
                setCart([]);
              } else {
                setPaymentBanner({
                  tone: 'warn',
                  text: `Estado de la operación PayPal: ${res.tx?.status || 'pendiente'}.`,
                });
              }
            } else if (paymentReturn === 'cancelled') {
              await apiFetch('/api/payments/verify-return', {
                method: 'POST',
                body: JSON.stringify({ txId, status: 'cancelled' }),
              });
              setPaymentBanner({
                tone: 'warn',
                text: 'El pago fue cancelado antes de completarse. No se realizaron cargos.',
              });
            } else {
              const sessionId = params.get('session_id') || '';
              const wompiTxId = params.get('id') || '';
              const res = await apiFetch<{ tx?: PaymentTransaction }>(
                '/api/payments/verify-return',
                {
                  method: 'POST',
                  body: JSON.stringify({ txId, sessionId, wompiTxId }),
                }
              );
              const status = res.tx?.status;
              if (status === 'aprobado') {
                setPaymentBanner({
                  tone: 'ok',
                  text: 'Pago confirmado y verificado correctamente. Ya puedes consultar tu orden o plan.',
                });
                setCart([]);
              } else if (status === 'rechazado' || status === 'cancelado') {
                setPaymentBanner({
                  tone: 'err',
                  text: `El pago no fue aprobado (${status}).`,
                });
              } else {
                setPaymentBanner({
                  tone: 'warn',
                  text: 'Tu pago está pendiente de confirmación por la pasarela y webhook.',
                });
              }
            }
          } catch (err) {
            setPaymentBanner({
              tone: 'err',
              text:
                err instanceof Error
                  ? err.message
                  : 'No se pudo verificar el retorno de pago.',
            });
          } finally {
            window.history.replaceState({}, '', window.location.pathname);
            await fetchBootstrap();
            await restoreSession(0);
          }
        };
        verifyPaymentReturn();
      }
    }

    return () => {
      audioEngine.stop();
      if (restoreRetryTimerRef.current) {
        window.clearTimeout(restoreRetryTimerRef.current);
      }
      window.removeEventListener('online', handleOnlineOrVisible);
      document.removeEventListener('visibilitychange', handleOnlineOrVisible);
    };
  }, []);

  // Periodic silent sliding-session heartbeat every 10 minutes while logged in
  useEffect(() => {
    if (!currentUser) return;
    const heartbeat = window.setInterval(() => {
      void restoreSession(0);
    }, 1000 * 60 * 10);
    return () => window.clearInterval(heartbeat);
  }, [currentUser?.id]);

  useEffect(() => {
    if (currentUser?.country) {
      setBuyerCountry(currentUser.country);
    }
    if (currentUser?.preferredLanguage) {
      setLanguage(currentUser.preferredLanguage);
    }
    if (currentUser?.preferredCurrency) {
      setPreferredCurrency(currentUser.preferredCurrency);
      setDisplayCurrency(currentUser.preferredCurrency);
    }
  }, [currentUser?.country, currentUser?.preferredLanguage, currentUser?.preferredCurrency]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3000);
  };

  // Poll unread private messages and social notifications when logged in
  useEffect(() => {
    if (!currentUser) {
      setUnreadMessagesCount(0);
      setUnreadNotificationsCount(0);
      prevUnreadRef.current = 0;
      return;
    }
    let active = true;
    const pollUnread = async () => {
      try {
        const [msgRes, notifRes] = await Promise.all([
          apiFetch<{ totalUnread?: number }>('/api/messages'),
          apiFetch<{ unreadCount?: number }>('/api/notifications'),
        ]);
        if (!active) return;
        const count = msgRes.totalUnread ?? 0;
        if (count > prevUnreadRef.current && !isChatOpen) {
          showToast('Tienes un nuevo mensaje privado');
        }
        prevUnreadRef.current = count;
        setUnreadMessagesCount(count);
        setUnreadNotificationsCount(notifRes.unreadCount ?? 0);
      } catch {
        // Ignore transient network errors
      }
    };
    pollUnread();
    const timer = window.setInterval(pollUnread, 6000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [currentUser?.id, isChatOpen]);

  const handleOpenChatWithPartner = (partner: {
    id: string;
    name: string;
    alias: string;
    avatar?: string;
    role?: string;
    isOwnerAccount?: boolean;
    manualBadgeTier?: string | null;
    planTier?: string;
  }) => {
    if (!currentUser) {
      setIsAuthOpen(true);
      return;
    }
    setChatPartner(partner);
    setIsChatOpen(true);
  };

  const handleOpenMessagesInbox = () => {
    if (!currentUser) {
      setIsAuthOpen(true);
      return;
    }
    setChatPartner(null);
    setIsChatOpen(true);
  };

  const handleNavigate = (section: ActiveSection) => {
    setProfileReturnContext(null);
    if (section !== 'feed' && section !== 'guardados' && section !== 'perfil-vendedor' && section !== 'perfil-creador' && section !== 'perfil-usuario') {
      setActiveFeedMediaPostId(null);
    }
    setActiveSection(section);
    syncSectionToUrl(section);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenProducerProfile = (
    producerId?: string,
    isOwner?: boolean,
    userId?: string,
    preserveReturnContext = false
  ) => {
    if (!preserveReturnContext) {
      setProfileReturnContext(null);
    }
    if (isOwner || producerId === 'ven-owner' || userId === 'usr-owner') {
      setActiveSection('perfil-creador');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const resolvedVendorId =
      producerId && vendors.some((v) => v.id === producerId)
        ? producerId
        : userId
        ? vendors.find((v) => v.userId === userId)?.id
        : undefined;
    if (resolvedVendorId) {
      setSelectedVendorId(resolvedVendorId);
      setActiveSection('perfil-vendedor');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (userId || producerId) {
      setSelectedPublicUserId(userId || producerId || null);
      setActiveSection('perfil-usuario');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setActiveSection('perfil-creador');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenAuthorProfileFromFeed = (
    authorUserId: string,
    vendorId?: string,
    isOwner?: boolean
  ) => {
    setProfileReturnContext({
      type: activeSection === 'guardados' ? 'guardados' : 'feed',
    });
    handleOpenProducerProfile(vendorId, isOwner, authorUserId, true);
  };

  const handleOpenPartnerProfileFromChat = (partner: {
    id: string;
    name: string;
    alias: string;
    avatar?: string;
    role?: string;
    isOwnerAccount?: boolean;
    manualBadgeTier?: string | null;
    planTier?: string;
  }) => {
    setProfileReturnContext({ type: 'chat', partner });
    setIsChatOpen(false);
    handleOpenProducerProfile(
      partner.isOwnerAccount ? 'ven-owner' : undefined,
      partner.isOwnerAccount,
      partner.id,
      true
    );
  };

  const handleInspectProfileFromAdmin = (target: {
    userId: string;
    vendorId?: string;
    isOwner?: boolean;
  }) => {
    setProfileReturnContext({ type: 'admin' });
    handleOpenProducerProfile(target.vendorId, target.isOwner, target.userId, true);
  };

  const handleReturnFromProfile = (fallbackSection: ActiveSection) => {
    const ctx = profileReturnContext;
    setProfileReturnContext(null);
    if (ctx?.type === 'admin') {
      setActiveSection('admin');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (ctx?.type === 'feed') {
      setActiveSection('feed');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (ctx?.type === 'guardados') {
      setActiveSection('guardados');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (ctx?.type === 'chat') {
      setChatPartner(ctx.partner);
      setIsChatOpen(true);
      return;
    }
    setActiveSection(fallbackSection);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const profileBackLabel =
    profileReturnContext?.type === 'admin'
      ? 'Volver al Panel del Propietario'
      : profileReturnContext?.type === 'chat'
      ? 'Volver a la conversación'
      : profileReturnContext?.type === 'feed'
      ? 'Volver al Feed / Reels'
      : profileReturnContext?.type === 'guardados'
      ? 'Volver a Guardados'
      : undefined;

  const handleFullMarketplaceRefresh = async () => {
    await Promise.all([fetchBootstrap(), restoreSession()]);
  };

  const handleSearchSubmit = () => {
    setActiveSection('tienda');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Audio handlers (coordinated globally with Feed/Reels playback so only 1 media plays at a time)
  const handleTogglePlay = (product: MusicProduct) => {
    if (playingProduct?.id === product.id) {
      if (isAudioPlaying) {
        audioEngine.pause();
        setIsAudioPlaying(false);
        return;
      }
      if (audioEngine.getCurrentProductId() === product.id) {
        setActiveFeedMediaPostId(null);
        const resumed = audioEngine.resume();
        if (resumed) {
          setIsAudioPlaying(true);
          return;
        }
      }
    }
    if (!product.audioDemoUrl) {
      showToast('Este producto aún no tiene vista previa de audio cargada.');
      return;
    }
    // Pause any playing Feed/Reels video or audio
    setActiveFeedMediaPostId(null);
    setPlayingProduct(product);
    setIsAudioPlaying(true);
    setAudioProgress(0);
    setAudioElapsed(0);
    setAudioDuration(0);
    const started = audioEngine.playProductPreview(
      product,
      (progress, elapsed, duration) => {
        setAudioProgress(progress);
        setAudioElapsed(elapsed);
        if (duration > 0) setAudioDuration(duration);
      },
      () => {
        setIsAudioPlaying(false);
        setAudioProgress(0);
        setAudioElapsed(0);
      },
      (msg) => {
        setIsAudioPlaying(false);
        setPlayingProduct(null);
        showToast(msg || 'No fue posible reproducir la vista previa de audio.');
      }
    );
    if (!started) {
      setIsAudioPlaying(false);
      setPlayingProduct(null);
      showToast('Este producto aún no tiene vista previa de audio cargada.');
    }
  };

  const handleToggleCurrentBar = () => {
    if (!playingProduct) return;
    handleTogglePlay(playingProduct);
  };

  const handleStopAudio = () => {
    audioEngine.stop();
    setIsAudioPlaying(false);
    setPlayingProduct(null);
    setAudioProgress(0);
    setAudioElapsed(0);
    setAudioDuration(0);
  };

  const handleSeekAudio = (seconds: number) => {
    audioEngine.seekTo(seconds);
  };

  const handleSkipAudio = (deltaSeconds: number) => {
    audioEngine.skipBy(deltaSeconds);
  };

  const handleFeedMediaPlayStart = (postId: string) => {
    if (isAudioPlaying) {
      audioEngine.pause();
      setIsAudioPlaying(false);
    }
    setActiveFeedMediaPostId(postId);
  };

  const handleVolumeChange = (vol: number) => {
    setAudioVolume(vol);
    if (vol > 0 && isAudioMuted) {
      setIsAudioMuted(false);
    }
    audioEngine.setVolume(vol);
  };

  const handleToggleMuteAudio = () => {
    const nextMuted = !isAudioMuted;
    setIsAudioMuted(nextMuted);
    audioEngine.setMuted(nextMuted);
  };

  // Cart handlers (prevent invalid duplication on digital items, step properly for services)
  const handleAddToCart = (product: MusicProduct) => {
    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === product.id);
      if (existing) {
        if (!product.category.toLowerCase().includes('servicio')) {
          showToast(`"${product.title}" ya está en tu carrito`);
          return prev;
        }
        return prev.map((item) =>
          item.product.id === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }
      showToast(`"${product.title}" agregado al carrito`);
      return [...prev, { product, quantity: 1 }];
    });
  };

  const handleUpdateCartQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.product.id === productId
            ? { ...item, quantity: item.quantity + delta }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const handleRemoveCartItem = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.product.id !== productId));
  };

  const handleSubmitCheckout = async (payload: {
    provider: PaymentProvider;
    buyerName: string;
    buyerEmail: string;
    buyerCountry: string;
    serviceBriefNote?: string;
  }): Promise<{
    order: OrderRecord;
    transaction: PaymentTransaction;
    checkoutUrl: string;
  }> => {
    const res = await apiFetch<{
      order: OrderRecord;
      transaction: PaymentTransaction;
      checkoutUrl: string;
    }>('/api/payments/checkout', {
      method: 'POST',
      body: JSON.stringify({
        items: cart.map((c) => ({ productId: c.product.id, quantity: c.quantity })),
        ...payload,
      }),
    });
    setCart([]);
    await fetchBootstrap();
    return res;
  };

  const activeCurrencyRule = getCurrencyForCountry(buyerCountry);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const effectiveCurrency =
      currencyFilter === 'Auto' ? activeCurrencyRule : currencyFilter;

    const list = products.filter((prod) => {
      const matchesCat =
        selectedCategory === 'Todos' || prod.category === selectedCategory;
      const matchesGenre =
        selectedGenre === 'Todos' || prod.genre === selectedGenre;
      const matchesCurrency =
        effectiveCurrency === 'Todas' || prod.currency === effectiveCurrency;
      const matchesQuery =
        !q ||
        prod.title.toLowerCase().includes(q) ||
        prod.producerName.toLowerCase().includes(q) ||
        prod.genre.toLowerCase().includes(q) ||
        prod.category.toLowerCase().includes(q);
      return matchesCat && matchesGenre && matchesCurrency && matchesQuery;
    });

    const sorted = [...list];
    if (sortBy === 'precio-asc') {
      sorted.sort((a, b) => a.price - b.price);
    } else if (sortBy === 'precio-desc') {
      sorted.sort((a, b) => b.price - a.price);
    } else if (sortBy === 'bpm-asc') {
      sorted.sort((a, b) => (a.bpm || 999) - (b.bpm || 999));
    } else if (sortBy === 'mas-vendidos') {
      sorted.sort((a, b) => b.salesCount - a.salesCount);
    } else if (sortBy === 'recientes') {
      sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    } else {
      sorted.sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0));
    }
    return sorted;
  }, [
    products,
    searchQuery,
    selectedCategory,
    selectedGenre,
    currencyFilter,
    activeCurrencyRule,
    sortBy,
  ]);

  const featuredProducts = useMemo(
    () => products.filter((p) => p.featured).slice(0, 6),
    [products]
  );

  const bestSellingProducts = useMemo(
    () => [...products].sort((a, b) => b.salesCount - a.salesCount).slice(0, 3),
    [products]
  );

  const recentProducts = useMemo(
    () => [...products].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 3),
    [products]
  );

  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );

  const cartProductIds = useMemo(
    () => new Set(cart.map((item) => item.product.id)),
    [cart]
  );

  const activePublicVendor = useMemo(
    () => vendors.find((v) => v.id === selectedVendorId) || null,
    [vendors, selectedVendorId]
  );

  const handleLogout = async () => {
    await logoutSession();
    setCurrentUser(null);
    setCurrentVendorProfile(null);
    setPendingApplication(null);
    if (activeSection === 'admin' || activeSection === 'mi-cuenta' || activeSection === 'guardados') {
      setActiveSection('inicio');
      syncSectionToUrl('inicio');
    }
    showToast('Has cerrado sesión');
  };

  const handleSavePreferences = async (prefs: {
    language: LanguageCode;
    currency: CurrencyCode;
    country: string;
  }) => {
    setLanguage(prefs.language);
    setPreferredCurrency(prefs.currency);
    setDisplayCurrency(prefs.currency);
    setBuyerCountry(prefs.country);

    if (currentUser) {
      try {
        const res = await apiFetch<{ user: UserAccount }>('/api/account/profile', {
          method: 'PUT',
          body: JSON.stringify({
            country: prefs.country,
            preferredLanguage: prefs.language,
            preferredCurrency: prefs.currency,
          }),
        });
        setCurrentUser(res.user);
      } catch {
        // Keep local state even if offline
      }
    }
    showToast(getTranslations(prefs.language).settingsModal.saved);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#09090D] text-[#F8FAFC]">
      <Navbar
        activeSection={activeSection}
        onNavigate={handleNavigate}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onSearchSubmit={handleSearchSubmit}
        cartCount={cartCount}
        onOpenCart={() => setIsCartOpen(true)}
        currentUser={currentUser}
        currentVendorProfile={currentVendorProfile}
        ownerProfile={ownerProfile}
        language={language}
        currency={preferredCurrency}
        onOpenAuth={() => setIsAuthOpen(true)}
        onEditProfile={() => handleNavigate('mi-cuenta')}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onOpenReportProblem={() => setIsReportOpen(true)}
        onLogout={handleLogout}
        onOpenMessages={handleOpenMessagesInbox}
        unreadMessagesCount={unreadMessagesCount}
        onOpenNotifications={() => setIsNotificationsOpen(true)}
        unreadNotificationsCount={unreadNotificationsCount}
      />

      <main className={`flex-1 ${playingProduct ? 'pb-20' : ''}`}>
        {paymentBanner && (
          <div className="mx-auto max-w-7xl px-4 sm:px-6 pt-4">
            <div
              className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
                paymentBanner.tone === 'ok'
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                  : paymentBanner.tone === 'err'
                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
              }`}
            >
              <span>{paymentBanner.text}</span>
              <button
                type="button"
                onClick={() => setPaymentBanner(null)}
                className="text-[11px] underline hover:text-white cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        )}
        {/* HOME SECTION */}
        {activeSection === 'inicio' && (
          <div>
            {/* Hero Banner */}
            <section className="relative overflow-hidden border-b border-white/[0.08]">
              <div className="absolute inset-0">
                <img
                  src={HERO_STUDIO_IMAGE}
                  alt="Estudio de grabación profesional Sound Lab Beats con consola analógica e iluminación violeta y azul"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover object-center"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-r from-[#09090D] via-[#09090D]/85 to-[#09090D]/35"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-[#09090D] via-transparent to-[#09090D]/30"
                />
              </div>

              <div className="relative mx-auto max-w-7xl px-4 sm:px-6 py-20 sm:py-28 lg:py-32">
                <motion.div
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                  className="max-w-2xl space-y-6"
                >
                  <p className="text-sm font-medium text-[#60A5FA]">{t.hero.badge}</p>

                  <h1 className="font-display text-4xl sm:text-5xl lg:text-[56px] font-bold tracking-tight text-white leading-[1.08] [text-wrap:balance]">
                    {t.hero.title}
                  </h1>

                  <p className="text-base sm:text-lg text-[#CBD5E1] leading-relaxed max-w-xl">
                    {t.hero.subtitle}
                  </p>

                  <div className="flex flex-wrap items-center gap-3.5 pt-2">
                    <button
                      type="button"
                      onClick={() => handleNavigate('tienda')}
                      className="inline-flex h-12 items-center gap-2 rounded-lg bg-[#7C3AED] px-6 text-sm font-medium text-white hover:bg-[#6D28D9] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <span>{t.hero.exploreStore}</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleNavigate('vendedores')}
                      className="inline-flex h-12 items-center rounded-lg border border-white/20 bg-[#09090D]/70 px-6 text-sm font-medium text-white backdrop-blur-sm hover:border-[#60A5FA]/60 hover:bg-[#12121B] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {t.hero.becomeVendor}
                    </button>
                  </div>
                </motion.div>
              </div>
            </section>

            {/* Popular Categories */}
            <section className="mx-auto max-w-7xl px-4 sm:px-6 py-12 sm:py-14 space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs font-medium text-[#60A5FA]">
                    {t.home.exploreByFormat}
                  </p>
                  <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white">
                    {t.home.popularCategories}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory('Todos');
                    handleNavigate('tienda');
                  }}
                  className="text-sm font-medium text-[#A78BFA] hover:text-white cursor-pointer"
                >
                  {t.home.viewAllStore}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {categories.map((cat) => {
                  const count = products.filter((p) => p.category === cat.name).length;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setSelectedCategory(cat.name);
                        handleNavigate('tienda');
                      }}
                      className="group flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#111118] p-5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-[#7C3AED]/50 cursor-pointer"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <Disc3 className="h-4 w-4 text-[#8B5CF6] group-hover:text-[#60A5FA]" />
                          <span className="font-mono text-xs text-[#94A3B8] tabular-nums">
                            {count}
                          </span>
                        </div>
                        <h3 className="font-display text-base font-semibold text-white">
                          {cat.name}
                        </h3>
                        <p className="text-xs text-[#94A3B8] leading-relaxed">
                          {cat.subtitle}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Popular Musical Genres */}
            <section className="mx-auto max-w-7xl px-4 sm:px-6 pb-10">
              <div className="rounded-xl border border-white/[0.08] bg-[#111118] p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-semibold text-white">
                    Géneros musicales explorados
                  </h2>
                  <span className="text-xs text-[#94A3B8]">
                    Haz clic para filtrar el catálogo
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {genres.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => {
                        setSelectedGenre(g.name);
                        setSelectedCategory('Todos');
                        handleNavigate('tienda');
                      }}
                      className="h-9 rounded-lg border border-white/10 bg-[#171723] px-3.5 text-xs font-medium text-[#CBD5E1] hover:border-[#7C3AED] hover:text-white transition-colors cursor-pointer"
                    >
                      {g.name}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            {/* Featured Catalog */}
            <section className="mx-auto max-w-7xl px-4 sm:px-6 py-10 border-t border-white/[0.06] space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs font-medium text-[#60A5FA]">Selección curada</p>
                  <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white">
                    Productos destacados
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSortBy('destacados');
                    handleNavigate('tienda');
                  }}
                  className="text-xs font-medium text-[#A78BFA] hover:underline cursor-pointer"
                >
                  Explorar destacados
                </button>
              </div>

              {loadingBootstrap ? (
                <div className="py-10 text-center text-sm text-[#94A3B8]">
                  Cargando catálogo musical...
                </div>
              ) : featuredProducts.length === 0 ? (
                <div className="rounded-xl border border-white/[0.08] bg-[#111118] p-10 text-center space-y-3">
                  <p className="font-display text-lg font-medium text-white">
                    Catálogo oficial listo para recibir lanzamientos
                  </p>
                  <p className="text-sm text-[#94A3B8] max-w-lg mx-auto">
                    Los productores aprobados y la cuenta oficial de Sound Lab Beats ya pueden publicar beats, letras, canciones y servicios reales desde su estudio.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {featuredProducts.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      isPlaying={playingProduct?.id === product.id && isAudioPlaying}
                      onTogglePlay={handleTogglePlay}
                      onAddToCart={handleAddToCart}
                      onSelectProduct={setSelectedProduct}
                      onSelectProducer={handleOpenProducerProfile}
                      isInCart={cartProductIds.has(product.id)}
                      displayCurrency={displayCurrency}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* Best Selling & Recent Releases */}
            {products.length > 0 && (
              <section className="mx-auto max-w-7xl px-4 sm:px-6 py-10 border-t border-white/[0.06] space-y-12">
                <div className="space-y-6">
                  <div className="flex items-end justify-between gap-4">
                    <div className="space-y-1">
                      <p className="text-xs font-medium text-[#60A5FA]">Tendencias</p>
                      <h2 className="font-display text-2xl font-semibold text-white">
                        Productos más vendidos
                      </h2>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {bestSellingProducts.map((product) => (
                      <ProductCard
                        key={product.id}
                        product={product}
                        isPlaying={playingProduct?.id === product.id && isAudioPlaying}
                        onTogglePlay={handleTogglePlay}
                        onAddToCart={handleAddToCart}
                        onSelectProduct={setSelectedProduct}
                        onSelectProducer={handleOpenProducerProfile}
                        isInCart={cartProductIds.has(product.id)}
                        displayCurrency={displayCurrency}
                      />
                    ))}
                  </div>
                </div>

                <div className="space-y-6">
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-[#60A5FA]">{t.home.newArrivals}</p>
                    <h2 className="font-display text-2xl font-semibold text-white">
                      {t.home.recentReleases}
                    </h2>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {recentProducts.map((product) => (
                      <ProductCard
                        key={product.id}
                        product={product}
                        isPlaying={playingProduct?.id === product.id && isAudioPlaying}
                        onTogglePlay={handleTogglePlay}
                        onAddToCart={handleAddToCart}
                        onSelectProduct={setSelectedProduct}
                        onSelectProducer={handleOpenProducerProfile}
                        isInCart={cartProductIds.has(product.id)}
                        displayCurrency={displayCurrency}
                      />
                    ))}
                  </div>
                </div>
              </section>
            )}

            {/* Official Owner & Creator Spotlight: BRYANTH GARCIA */}
            {ownerProfile && (
              <section className="mx-auto max-w-7xl px-4 sm:px-6 py-8">
                <div className="rounded-2xl border border-[#7C3AED]/30 bg-gradient-to-br from-[#141222] via-[#101019] to-[#0D1322] p-8 sm:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
                  <div className="flex items-start sm:items-center gap-5">
                    <img
                      src={ownerProfile.avatarUrl}
                      alt={ownerProfile.artistName}
                      referrerPolicy="no-referrer"
                      className="h-20 w-20 rounded-2xl object-cover border-2 border-[#7C3AED] shrink-0"
                    />
                    <div className="space-y-1.5">
                      <p className="text-xs font-medium text-[#60A5FA]">
                        Artista Musical · Creador y Propietario
                      </p>
                      <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
                        {ownerProfile.artistName}
                      </h2>
                      <p className="text-sm text-[#CBD5E1] max-w-xl">
                        Conoce el perfil oficial del creador de Sound Lab Beats, sus proyectos musicales y producciones exclusivas.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleNavigate('perfil-creador')}
                      className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#7C3AED] px-5 text-sm font-medium text-white hover:bg-[#6D28D9] cursor-pointer"
                    >
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                      <span>Ver perfil de BRYANTH GARCIA</span>
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* Studio Value & Producer Callout */}
            <section className="mx-auto max-w-7xl px-4 sm:px-6 py-12">
              <div className="rounded-2xl border border-white/[0.08] bg-[#111118] p-8 sm:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
                <div className="space-y-3 max-w-2xl">
                  <div className="inline-flex items-center gap-2 text-xs font-medium text-[#60A5FA]">
                    <Headphones className="h-4 w-4" aria-hidden="true" />
                    <span>Ecosistema para productores y compositores</span>
                  </div>
                  <h2 className="font-display text-2xl font-semibold text-white">
                    ¿Produces beats, compones letras o brindas servicios de mezcla?
                  </h2>
                  <p className="text-sm text-[#CBD5E1] leading-relaxed">
                    Solicita tu cuenta de vendedor en Sound Lab Beats, publica en COP o USD y gestiona tus ingresos desde tu billetera de estudio.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleNavigate('vendedores')}
                    className="inline-flex h-11 items-center rounded-lg bg-[#7C3AED] px-6 text-sm font-medium text-white hover:bg-[#6D28D9] transition-colors cursor-pointer"
                  >
                    Ir a Vendedores
                  </button>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* STORE / TIENDA SECTION */}
        {activeSection === 'tienda' && (
          <section className="mx-auto max-w-7xl px-4 sm:px-6 py-10 sm:py-12 space-y-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[#60A5FA]">{t.store.eyebrow}</p>
                <h1 className="font-display text-3xl sm:text-4xl font-semibold text-white">
                  {t.store.title}
                </h1>
                <p className="text-sm text-[#94A3B8]">{t.store.subtitle}</p>
              </div>

              {/* Regional Country, Currency Filter & Indicative Display Currency */}
              <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-white/10 bg-[#111118] px-3.5 py-2">
                <Globe className="h-4 w-4 text-[#60A5FA]" aria-hidden="true" />
                <select
                  value={buyerCountry}
                  onChange={(e) => {
                    const nextCountry = e.target.value;
                    setBuyerCountry(nextCountry);
                    setDisplayCurrency(getCurrencyForCountry(nextCountry));
                  }}
                  aria-label="País de compra"
                  className="bg-transparent text-xs font-medium text-white focus:outline-none cursor-pointer max-w-[190px]"
                >
                  <CountrySelectOptions showDefaultCurrency />
                </select>
                <span className="text-[#475569]">|</span>
                <select
                  value={currencyFilter}
                  onChange={(e) =>
                    setCurrencyFilter(e.target.value as typeof currencyFilter)
                  }
                  aria-label="Filtro de moneda"
                  className="bg-transparent font-mono text-xs text-[#A78BFA] focus:outline-none cursor-pointer"
                >
                  <option value="Todas" className="bg-[#111118]">
                    {t.store.allCurrencies}
                  </option>
                  <option value="Auto" className="bg-[#111118]">
                    {t.store.countryRule} ({activeCurrencyRule})
                  </option>
                  {SUPPORTED_CURRENCIES.map((code) => (
                    <option key={code} value={code} className="bg-[#111118]">
                      {t.store.onlyCurrency} {code}
                    </option>
                  ))}
                </select>
                <span className="text-[#475569]">|</span>
                <select
                  value={displayCurrency}
                  onChange={(e) =>
                    setDisplayCurrency(e.target.value as CurrencyCode | 'Native')
                  }
                  aria-label={t.store.displayCurrencyLabel}
                  className="bg-transparent font-mono text-xs text-[#60A5FA] focus:outline-none cursor-pointer"
                >
                  <option value="Native" className="bg-[#111118]">
                    {t.store.nativeOnly}
                  </option>
                  {SUPPORTED_CURRENCIES.map((code) => (
                    <option key={code} value={code} className="bg-[#111118]">
                      ≈ {code}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Filter & Search Toolbar */}
            <div className="space-y-4 rounded-xl border border-white/[0.08] bg-[#111118] p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedCategory('Todos')}
                    className={`h-9 rounded-lg px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedCategory === 'Todos'
                        ? 'bg-[#7C3AED] text-white'
                        : 'bg-[#171722] text-[#CBD5E1] hover:text-white border border-white/[0.06]'
                    }`}
                  >
                    Todos
                  </button>
                  {categories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedCategory(cat.name)}
                      className={`h-9 rounded-lg px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        selectedCategory === cat.name
                          ? 'bg-[#7C3AED] text-white'
                          : 'bg-[#171722] text-[#CBD5E1] hover:text-white border border-white/[0.06]'
                      }`}
                    >
                      {cat.name}
                    </button>
                  ))}
                </div>

                <span className="font-mono text-xs text-[#94A3B8] tabular-nums">
                  {filteredProducts.length} resultados
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 border-t border-white/[0.06]">
                <div className="md:col-span-6 relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#94A3B8]"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar por título, productor o género..."
                    aria-label="Filtrar catálogo por texto"
                    className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] pl-9 pr-3 text-sm text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none"
                  />
                </div>

                <div className="md:col-span-3">
                  <select
                    value={selectedGenre}
                    onChange={(e) => setSelectedGenre(e.target.value)}
                    aria-label="Filtrar por género musical"
                    className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white focus:border-[#7C3AED] focus:outline-none"
                  >
                    <option value="Todos">Género: Todos</option>
                    {genres.map((g) => (
                      <option key={g.id} value={g.name}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-3">
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                    aria-label="Ordenar productos"
                    className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white focus:border-[#7C3AED] focus:outline-none"
                  >
                    <option value="destacados">Orden: Destacados</option>
                    <option value="mas-vendidos">Más vendidos</option>
                    <option value="recientes">Más recientes</option>
                    <option value="precio-asc">Precio: menor a mayor</option>
                    <option value="precio-desc">Precio: mayor a menor</option>
                    <option value="bpm-asc">BPM: menor a mayor</option>
                  </select>
                </div>
              </div>
            </div>

            {products.length === 0 ? (
              <div className="rounded-xl border border-white/[0.08] bg-[#111118] p-14 text-center space-y-3">
                <p className="font-display text-lg font-medium text-white">
                  Aún no hay productos publicados en la tienda
                </p>
                <p className="text-sm text-[#94A3B8] max-w-md mx-auto">
                  El catálogo está limpio y en modo producción. Publica lanzamientos desde el estudio de vendedor o el panel oficial.
                </p>
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="rounded-xl border border-white/[0.08] bg-[#111118] p-14 text-center space-y-3">
                <p className="font-display text-lg font-medium text-white">
                  No encontramos productos con esos filtros
                </p>
                <p className="text-sm text-[#94A3B8]">
                  Prueba cambiando la moneda (COP / MXN / USD / EUR) o restableciendo los filtros.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedCategory('Todos');
                    setSelectedGenre('Todos');
                    setCurrencyFilter('Todas');
                  }}
                  className="inline-flex h-10 items-center rounded-lg bg-[#7C3AED] px-4 text-sm font-medium text-white cursor-pointer"
                >
                  Restablecer filtros
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredProducts.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    isPlaying={playingProduct?.id === product.id && isAudioPlaying}
                    onTogglePlay={handleTogglePlay}
                    onAddToCart={handleAddToCart}
                    onSelectProduct={setSelectedProduct}
                    onSelectProducer={handleOpenProducerProfile}
                    isInCart={cartProductIds.has(product.id)}
                    displayCurrency={displayCurrency}
                  />
                ))}
              </div>
            )}
          </section>
        )}

        {/* VENDOR DIRECTORY / PANEL */}
        {activeSection === 'vendedores' && (
          <VendorPanel
            currentUser={currentUser}
            vendors={vendors}
            categories={categories}
            genres={genres}
            sellerPlans={sellerPlans}
            paymentProviders={paymentProviders}
            paymentMode={paymentMode}
            pendingApplication={pendingApplication}
            onOpenAuth={() => setIsAuthOpen(true)}
            onViewPublicProfile={handleOpenProducerProfile}
            onApplicationSubmitted={(app) => setPendingApplication(app)}
            onMarketplaceRefresh={fetchBootstrap}
          />
        )}

        {/* FEED / REELS MUSICAL GRATUITO */}
        {activeSection === 'feed' && (
          <FeedSection
            currentUser={currentUser}
            language={language}
            focusedPostId={focusedFeedPostId}
            onClearFocusedPost={() => {
              setFocusedFeedPostId(null);
              if (typeof window !== 'undefined' && window.location.search.includes('post=')) {
                window.history.replaceState({}, '', window.location.pathname);
              }
            }}
            onOpenAuth={() => setIsAuthOpen(true)}
            onOpenSaved={() => handleNavigate('guardados')}
            onSelectAuthor={handleOpenAuthorProfileFromFeed}
            onStopCatalogAudio={handleStopAudio}
            activeMediaPostId={activeFeedMediaPostId}
            onMediaPlayStart={handleFeedMediaPlayStart}
            onToast={showToast}
          />
        )}

        {/* PUBLICACIONES GUARDADAS PRIVADAS */}
        {activeSection === 'guardados' &&
          (isRestoringSession && !currentUser ? (
            <div className="mx-auto max-w-md px-4 py-20 text-center space-y-2">
              <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-[#7C3AED] border-t-transparent" />
              <p className="text-xs text-[#94A3B8]">Verificando sesión...</p>
            </div>
          ) : (
            <SavedPostsView
              currentUser={currentUser}
              language={language}
              onBack={() => handleNavigate('feed')}
              onCloseToHome={() => handleNavigate('inicio')}
              onOpenAuth={() => setIsAuthOpen(true)}
              onSelectAuthor={handleOpenAuthorProfileFromFeed}
              onStopCatalogAudio={handleStopAudio}
              activeMediaPostId={activeFeedMediaPostId}
              onMediaPlayStart={handleFeedMediaPlayStart}
              onToast={showToast}
            />
          ))}

        {/* PUBLIC VENDOR PROFILE */}
        {activeSection === 'perfil-vendedor' && activePublicVendor && (
          <VendorPublicProfile
            vendor={activePublicVendor}
            products={products}
            playingProductId={playingProduct?.id || null}
            isAudioPlaying={isAudioPlaying}
            cartProductIds={cartProductIds}
            currentUser={currentUser}
            onBack={() => handleReturnFromProfile('tienda')}
            backButtonLabel={profileBackLabel}
            language={language}
            activeMediaPostId={activeFeedMediaPostId}
            onMediaPlayStart={handleFeedMediaPlayStart}
            onStopCatalogAudio={handleStopAudio}
            onToast={showToast}
            onMarketplaceRefresh={handleFullMarketplaceRefresh}
            onTogglePlay={handleTogglePlay}
            onAddToCart={handleAddToCart}
            onSelectProduct={setSelectedProduct}
            onOpenAuth={() => setIsAuthOpen(true)}
            onSelectProfile={(vid, isOwner, uid) =>
              handleOpenProducerProfile(
                vid,
                isOwner,
                uid,
                Boolean(profileReturnContext)
              )
            }
            onOpenChat={handleOpenChatWithPartner}
          />
        )}

        {/* OFFICIAL OWNER & CREATOR PROFILE: BRYANTH GARCIA */}
        {activeSection === 'perfil-creador' && ownerProfile && (
          <OwnerCreatorProfileView
            ownerProfile={ownerProfile}
            products={products}
            playingProductId={playingProduct?.id || null}
            isAudioPlaying={isAudioPlaying}
            cartProductIds={cartProductIds}
            currentUser={currentUser}
            initialFollowStats={ownerFollowStats}
            onBack={() => handleReturnFromProfile('inicio')}
            backButtonLabel={profileBackLabel}
            language={language}
            activeMediaPostId={activeFeedMediaPostId}
            onMediaPlayStart={handleFeedMediaPlayStart}
            onStopCatalogAudio={handleStopAudio}
            onToast={showToast}
            onTogglePlay={handleTogglePlay}
            onAddToCart={handleAddToCart}
            onSelectProduct={setSelectedProduct}
            onOpenAuth={() => setIsAuthOpen(true)}
            onSelectProfile={(vid, isOwner, uid) =>
              handleOpenProducerProfile(
                vid,
                isOwner,
                uid,
                Boolean(profileReturnContext)
              )
            }
            onOpenChat={handleOpenChatWithPartner}
          />
        )}

        {/* PUBLIC BUYER / USER PROFILE */}
        {activeSection === 'perfil-usuario' && selectedPublicUserId && (
          <UserPublicProfile
            userId={selectedPublicUserId}
            currentUser={currentUser}
            onBack={() => handleReturnFromProfile('inicio')}
            backButtonLabel={profileBackLabel}
            language={language}
            activeMediaPostId={activeFeedMediaPostId}
            onMediaPlayStart={handleFeedMediaPlayStart}
            onStopCatalogAudio={handleStopAudio}
            onToast={showToast}
            onMarketplaceRefresh={handleFullMarketplaceRefresh}
            onOpenAuth={() => setIsAuthOpen(true)}
            onSelectProfile={(vid, isOwner, uid) =>
              handleOpenProducerProfile(
                vid,
                isOwner,
                uid,
                Boolean(profileReturnContext)
              )
            }
            onOpenChat={handleOpenChatWithPartner}
          />
        )}

        {/* USER ACCOUNT SECTION */}
        {activeSection === 'mi-cuenta' &&
          (isRestoringSession && !currentUser ? (
            <div className="mx-auto max-w-md px-4 py-20 text-center space-y-2">
              <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-[#7C3AED] border-t-transparent" />
              <p className="text-xs text-[#94A3B8]">Restaurando tu cuenta...</p>
            </div>
          ) : (
            <AccountView
              currentUser={currentUser}
              vendorProfile={currentVendorProfile}
              pendingApplication={pendingApplication}
              onOpenAuth={() => setIsAuthOpen(true)}
              onLogout={handleLogout}
              onNavigate={handleNavigate}
              onUserUpdated={(user) => setCurrentUser(user)}
              onOpenSettings={() => setIsSettingsOpen(true)}
              onOpenReportProblem={() => setIsReportOpen(true)}
              onSelectProfile={handleOpenProducerProfile}
              onOpenMessages={handleOpenMessagesInbox}
              unreadMessagesCount={unreadMessagesCount}
              onOpenChat={handleOpenChatWithPartner}
            />
          ))}

        {/* PRIVATE OWNER / ADMIN PANEL (Strictly guarded by authenticated role) */}
        {activeSection === 'admin' &&
          (isRestoringSession && !currentUser ? (
            <div className="mx-auto max-w-md px-4 py-20 text-center space-y-2">
              <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-[#7C3AED] border-t-transparent" />
              <p className="text-xs text-[#94A3B8]">Verificando acceso autorizado...</p>
            </div>
          ) : (
            <AdminPanel
              currentUser={currentUser}
              activeTab={adminActiveTab}
              onTabChange={setAdminActiveTab}
              initialSelectedReportId={focusedAdminReportId}
              onClearInitialSelectedReportId={() => setFocusedAdminReportId(null)}
              onUserUpdated={(user) => setCurrentUser(user)}
              onBackHome={() => handleNavigate('inicio')}
              onMarketplaceRefresh={handleFullMarketplaceRefresh}
              onInspectProfile={handleInspectProfileFromAdmin}
            />
          ))}

        {/* CONTACT SECTION */}
        {activeSection === 'contacto' && (
          <ContactView settings={settings} publicContacts={publicCompanyContacts} />
        )}
      </main>

      {/* Studio Footer */}
      <footer className="border-t border-white/[0.08] bg-[#0B0B10]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-10 space-y-6">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="space-y-1.5">
              <p className="font-display text-base font-semibold text-white">
                {publicCompanyContacts?.commercialName || 'Sound Lab Beats'}
              </p>
              <p className="text-xs text-[#94A3B8]">
                Tu idea. Tu sonido. Tu canción. · Creado por BRYANTH GARCIA
              </p>
              {(publicCompanyContacts?.customerServiceEmail ||
                publicCompanyContacts?.whatsapp ||
                publicCompanyContacts?.phone ||
                publicCompanyContacts?.city) && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-[11px] text-[#94A3B8]">
                  {publicCompanyContacts.customerServiceEmail && (
                    <a
                      href={`mailto:${publicCompanyContacts.customerServiceEmail}`}
                      className="hover:text-[#A78BFA] transition-colors"
                    >
                      {publicCompanyContacts.customerServiceEmail}
                    </a>
                  )}
                  {publicCompanyContacts.whatsapp && (
                    <span>WhatsApp: {publicCompanyContacts.whatsapp}</span>
                  )}
                  {publicCompanyContacts.phone && (
                    <span>Tel: {publicCompanyContacts.phone}</span>
                  )}
                  {(publicCompanyContacts.city || publicCompanyContacts.country) && (
                    <span>
                      {[publicCompanyContacts.city, publicCompanyContacts.country]
                        .filter(Boolean)
                        .join(', ')}
                    </span>
                  )}
                </div>
              )}
            </div>

            <nav className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#94A3B8]">
              <button
                type="button"
                onClick={() => handleNavigate('inicio')}
                className="hover:text-white transition-colors cursor-pointer"
              >
                Inicio
              </button>
              <button
                type="button"
                onClick={() => handleNavigate('tienda')}
                className="hover:text-white transition-colors cursor-pointer"
              >
                Tienda
              </button>
              <button
                type="button"
                onClick={() => handleNavigate('feed')}
                className="hover:text-white transition-colors cursor-pointer"
              >
                Feed / Reels
              </button>
              <button
                type="button"
                onClick={() => handleNavigate('vendedores')}
                className="hover:text-white transition-colors cursor-pointer"
              >
                Vendedores
              </button>
              <button
                type="button"
                onClick={() => handleNavigate('perfil-creador')}
                className="hover:text-white transition-colors cursor-pointer"
              >
                BRYANTH GARCIA
              </button>
              <button
                type="button"
                onClick={() => handleNavigate('contacto')}
                className="hover:text-white transition-colors cursor-pointer"
              >
                Contacto
              </button>
            </nav>

            <p className="text-xs text-[#64748B]">
              © 2026 Sound Lab Beats. Todos los derechos reservados.
            </p>
          </div>
        </div>
      </footer>

      {/* Global Overlays */}
      <AudioPlayerBar
        product={playingProduct}
        isPlaying={isAudioPlaying}
        progress={audioProgress}
        elapsedSec={audioElapsed}
        durationSec={audioDuration}
        volume={audioVolume}
        isMuted={isAudioMuted}
        onTogglePlay={handleToggleCurrentBar}
        onStop={handleStopAudio}
        onSeek={handleSeekAudio}
        onSkip={handleSkipAudio}
        onVolumeChange={handleVolumeChange}
        onToggleMute={handleToggleMuteAudio}
        onAddToCart={handleAddToCart}
      />

      <ProductDetailModal
        product={selectedProduct}
        isPlaying={Boolean(
          selectedProduct && playingProduct?.id === selectedProduct.id && isAudioPlaying
        )}
        onClose={() => setSelectedProduct(null)}
        onTogglePlay={handleTogglePlay}
        onAddToCart={handleAddToCart}
        onSelectProducer={handleOpenProducerProfile}
      />

      <CartDrawer
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        items={cart}
        selectedCountry={buyerCountry}
        language={language}
        paymentProviders={paymentProviders}
        paymentMode={paymentMode}
        onUpdateQty={handleUpdateCartQty}
        onRemoveItem={handleRemoveCartItem}
        onSubmitCheckout={handleSubmitCheckout}
        currentUser={currentUser}
      />

      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        genres={genres}
        onAuthSuccess={({ user, vendor, pendingApplication: app }) => {
          setCurrentUser(user);
          setCurrentVendorProfile(vendor);
          setPendingApplication(app);
          showToast(`Bienvenido, ${user.artistAlias}`);
        }}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        language={language}
        currency={preferredCurrency}
        country={buyerCountry}
        onSavePreferences={handleSavePreferences}
      />

      <ReportProblemModal
        isOpen={isReportOpen}
        onClose={() => setIsReportOpen(false)}
        language={language}
        currentUser={currentUser}
        activeSection={activeSection}
      />

      <ChatModal
        isOpen={isChatOpen}
        onClose={() => {
          setIsChatOpen(false);
          setChatPartner(null);
        }}
        currentUser={currentUser}
        initialPartner={chatPartner}
        onOpenAuth={() => setIsAuthOpen(true)}
        onUnreadChange={(total) => {
          prevUnreadRef.current = total;
          setUnreadMessagesCount(total);
        }}
        onOpenPartnerProfile={handleOpenPartnerProfileFromChat}
      />

      <NotificationsModal
        isOpen={isNotificationsOpen}
        language={language}
        onClose={() => setIsNotificationsOpen(false)}
        onUnreadCountChange={(count) => setUnreadNotificationsCount(count)}
        onOpenPost={(postId) => {
          setFocusedFeedPostId(postId);
          handleNavigate('feed');
        }}
        onOpenUserProfile={(uid, isOwner) => {
          handleOpenProducerProfile(isOwner ? 'ven-owner' : undefined, isOwner, uid);
        }}
        onOpenAdminReports={(reportId) => {
          if (reportId) setFocusedAdminReportId(reportId);
          setAdminActiveTab('reportes-usuarios');
          handleNavigate('admin');
        }}
        onOpenAccount={() => {
          handleNavigate('mi-cuenta');
        }}
      />

      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed right-4 z-50 rounded-lg border border-[#7C3AED]/50 bg-[#141422] px-4 py-2.5 text-xs font-medium text-white shadow-xl ${
            playingProduct ? 'bottom-20' : 'bottom-5'
          }`}
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
