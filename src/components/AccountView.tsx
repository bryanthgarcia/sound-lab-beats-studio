import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Bookmark,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Film,
  LogOut,
  Mail,
  MessageSquare,
  Save,
  Settings,
  Share2,
  Shield,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  User,
  UserCheck,
  Users,
} from 'lucide-react';
import type {
  ActiveSection,
  EmailPreferences,
  FollowStats,
  OrderRecord,
  UserAccount,
  VendorApplication,
  VendorProfile,
} from '../types';
import {
  apiFetch,
  downloadProtectedFile,
  uploadImageFile,
  validateImageUploadFile,
} from '../utils/api';
import { formatCurrencyTotalsList, formatMoney } from '../utils/formatters';
import { AccountSecurityPanel } from './AccountSecurityPanel';
import { ArtistBadge } from './ArtistBadge';
import { CountrySelectOptions } from './CountrySelectOptions';
import { FollowListModal } from './FollowListModal';

interface AccountViewProps {
  currentUser: UserAccount | null;
  vendorProfile: VendorProfile | null;
  pendingApplication: VendorApplication | null;
  onOpenAuth: () => void;
  onLogout: () => void;
  onNavigate: (section: ActiveSection) => void;
  onUserUpdated: (user: UserAccount) => void;
  onOpenSettings: () => void;
  onOpenReportProblem: () => void;
  onSelectProfile?: (vendorId?: string, isOwner?: boolean, userId?: string) => void;
  onOpenMessages?: () => void;
  unreadMessagesCount?: number;
  onOpenChat?: (partner: {
    id: string;
    name: string;
    alias: string;
    avatar?: string;
    role?: string;
    isOwnerAccount?: boolean;
    manualBadgeTier?: string | null;
    planTier?: string;
  }) => void;
}

export const AccountView: React.FC<AccountViewProps> = ({
  currentUser,
  vendorProfile,
  pendingApplication,
  onOpenAuth,
  onLogout,
  onNavigate,
  onUserUpdated,
  onOpenSettings,
  onOpenReportProblem,
  onSelectProfile,
  onOpenMessages,
  unreadMessagesCount = 0,
  onOpenChat,
}) => {
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [artistAlias, setArtistAlias] = useState('');
  const [accountProfileType, setAccountProfileType] = useState<'comprador' | 'artista'>('comprador');
  const [bio, setBio] = useState('');
  const [country, setCountry] = useState('Colombia');
  const [city, setCity] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(undefined);
  const [coverUrl, setCoverUrl] = useState<string | undefined>(undefined);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState<'avatar' | 'cover' | null>(null);
  const [shareCopied, setShareCopied] = useState<string | null>(null);
  const [accountTab, setAccountTab] = useState<'general' | 'seguridad'>('general');

  const [followModalTab, setFollowModalTab] = useState<'followers' | 'following' | null>(null);
  const [followStats, setFollowStats] = useState<FollowStats | null>(currentUser?.followStats || null);

  const [sendingVerification, setSendingVerification] = useState(false);
  const [verificationFeedback, setVerificationFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const [emailPrefs, setEmailPrefs] = useState<EmailPreferences>({
    marketingNews: true,
    featuredProducts: true,
    platformUpdates: true,
    promotions: true,
  });
  const [savingEmailPrefs, setSavingEmailPrefs] = useState(false);
  const [emailPrefsSaved, setEmailPrefsSaved] = useState(false);

  useEffect(() => {
    if (currentUser) {
      setName(currentUser.name);
      setArtistAlias(currentUser.artistAlias);
      setAccountProfileType(currentUser.accountProfileType || 'comprador');
      setBio(currentUser.bio || '');
      setCountry(currentUser.country);
      setCity(currentUser.city);
      setContactPhone(currentUser.contactPhone || '');
      setAvatarUrl(currentUser.avatarUrl || vendorProfile?.avatarUrl);
      setCoverUrl(currentUser.coverUrl || vendorProfile?.coverUrl);
      if (currentUser.emailPreferences) {
        setEmailPrefs(currentUser.emailPreferences);
      }

      setLoadingOrders(true);
      apiFetch<{ orders: OrderRecord[] }>('/api/account/orders')
        .then((res) => setOrders(res.orders || []))
        .catch(() => setOrders([]))
        .finally(() => setLoadingOrders(false));

      apiFetch<FollowStats>(`/api/follow/${encodeURIComponent(currentUser.id)}/stats`)
        .then((res) => setFollowStats(res))
        .catch(() => {});
    } else {
      setOrders([]);
      setFollowStats(null);
    }
  }, [currentUser, vendorProfile?.avatarUrl]);

  const handleToggleFollowFromAccount = async (targetUserId: string, targetVendorId?: string) => {
    const targetKey = targetVendorId || targetUserId;
    const res = await apiFetch<FollowStats>(`/api/follow/${encodeURIComponent(targetKey)}`, {
      method: 'POST',
    });
    if (currentUser) {
      apiFetch<FollowStats>(`/api/follow/${encodeURIComponent(currentUser.id)}/stats`)
        .then((st) => setFollowStats(st))
        .catch(() => {});
    }
    return res.isFollowing;
  };

  if (!currentUser) {
    return (
      <section className="mx-auto max-w-4xl px-4 sm:px-6 py-16 text-center space-y-6">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-[#12121C]">
          <User className="h-7 w-7 text-[#8B5CF6]" aria-hidden="true" />
        </div>
        <div className="space-y-2">
          <h1 className="font-display text-3xl font-semibold text-white">
            Tu cuenta en Sound Lab Beats
          </h1>
          <p className="text-sm sm:text-base text-[#94A3B8] max-w-xl mx-auto">
            Inicia sesión o regístrate para consultar tus pedidos, descargar tus archivos digitales protegidos, editar tu perfil o gestionar tu tienda de productor.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onOpenAuth}
            className="inline-flex h-11 items-center rounded-lg bg-[#7C3AED] px-6 text-sm font-medium text-white hover:bg-[#6D28D9] transition-colors cursor-pointer"
          >
            Iniciar sesión o registrarse
          </button>
        </div>
      </section>
    );
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileSaved(false);
    setProfileError(null);
    try {
      const res = await apiFetch<{ user: UserAccount }>('/api/account/profile', {
        method: 'PUT',
        body: JSON.stringify({
          name,
          artistAlias,
          accountProfileType,
          bio,
          country,
          city,
          contactPhone,
          avatarUrl,
          coverUrl,
        }),
      });
      onUserUpdated(res.user);
      setProfileSaved(true);
      setTimeout(() => setProfileSaved(false), 3000);
    } catch (err) {
      setProfileError(
        err instanceof Error ? err.message : 'No fue posible guardar los cambios del perfil.'
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSendVerification = async () => {
    setSendingVerification(true);
    setVerificationFeedback(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        alreadyVerified?: boolean;
        status: string;
        message?: string;
      }>('/api/auth/send-verification', {
        method: 'POST',
      });
      setVerificationFeedback({
        ok: res.ok,
        text:
          res.alreadyVerified
            ? 'Tu correo ya está verificado.'
            : res.message ||
              (res.ok
                ? 'Enviamos un enlace de verificación a tu correo.'
                : 'No se pudo enviar el correo en este momento.'),
      });
    } catch (err) {
      setVerificationFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Error enviando verificación.',
      });
    } finally {
      setSendingVerification(false);
    }
  };

  const handleSaveEmailPreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEmailPrefs(true);
    setEmailPrefsSaved(false);
    try {
      const res = await apiFetch<{ user: UserAccount }>(
        '/api/account/email-preferences',
        {
          method: 'PUT',
          body: JSON.stringify(emailPrefs),
        }
      );
      onUserUpdated(res.user);
      setEmailPrefsSaved(true);
      setTimeout(() => setEmailPrefsSaved(false), 3000);
    } finally {
      setSavingEmailPrefs(false);
    }
  };

  const handleDownload = async (orderId: string, productId: string, fileName?: string) => {
    setDownloadError(null);
    try {
      await downloadProtectedFile(orderId, productId, fileName || 'archivo-soundlab');
    } catch (err) {
      setDownloadError(
        err instanceof Error ? err.message : 'Error descargando archivo digital.'
      );
    }
  };

  const isOwnerOrAdmin =
    currentUser.role === 'OWNER' || currentUser.role === 'admin';
  const isApprovedVendor = Boolean(
    vendorProfile && vendorProfile.status === 'aprobado'
  );

  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}${
          currentUser.role === 'OWNER'
            ? '?perfil=ven-owner'
            : isApprovedVendor && vendorProfile
            ? `?perfil=${encodeURIComponent(vendorProfile.id)}`
            : ''
        }`
      : 'https://soundlabbeats.co';

  const copyShare = async (msg: string) => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareCopied(msg);
      setTimeout(() => setShareCopied(null), 3000);
    } catch {
      setShareCopied(shareUrl);
    }
  };

  const roleLabel =
    currentUser.role === 'OWNER'
      ? 'Cuenta de propietario · Sound Lab Beats'
      : currentUser.role === 'admin'
      ? 'Cuenta de administrador autorizado'
      : isApprovedVendor
      ? 'Cuenta de vendedor / productor aprobado'
      : currentUser.accountProfileType === 'artista'
      ? 'Cuenta de artista'
      : 'Cuenta de comprador';

  const displayAvatar = avatarUrl || currentUser.avatarUrl || vendorProfile?.avatarUrl;

  return (
    <section className="mx-auto max-w-7xl px-4 sm:px-6 py-10 sm:py-12 space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#111118] p-6 sm:p-8">
        <div className="flex items-center gap-4">
          {displayAvatar ? (
            <img
              src={displayAvatar}
              alt={currentUser.artistAlias}
              referrerPolicy="no-referrer"
              className="h-16 w-16 rounded-2xl object-cover border-2 border-[#7C3AED] shrink-0"
            />
          ) : (
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#7C3AED]/20 border border-[#7C3AED]/40 font-display text-xl font-semibold text-white shrink-0">
              {currentUser.artistAlias.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="space-y-1">
            <p className="text-xs font-medium text-[#60A5FA]">{roleLabel}</p>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-display text-2xl font-semibold text-white">
                {currentUser.artistAlias}
              </h1>
              <ArtistBadge
                user={currentUser}
                vendor={vendorProfile}
                role={currentUser.role}
                planTier={vendorProfile?.planTier || currentUser.planTier}
                manualBadgeTier={currentUser.manualBadgeTier ?? vendorProfile?.manualBadgeTier}
                isOwnerAccount={currentUser.role === 'OWNER'}
                size="md"
                showLabel={true}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm text-[#94A3B8]">
              <span>
                {currentUser.name} · {currentUser.email} · {currentUser.city},{' '}
                {currentUser.country}
              </span>
              {currentUser.emailVerified ? (
                <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  <span>Correo verificado</span>
                </span>
              ) : (
                <button
                  type="button"
                  disabled={sendingVerification}
                  onClick={handleSendVerification}
                  className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-200 hover:bg-amber-500/20 disabled:opacity-60 cursor-pointer"
                >
                  <Mail className="h-3 w-3" aria-hidden="true" />
                  <span>
                    {sendingVerification
                      ? 'Enviando...'
                      : 'Pendiente de verificación · Enviar enlace'}
                  </span>
                </button>
              )}
            </div>
            {verificationFeedback && (
              <p
                className={`text-xs ${
                  verificationFeedback.ok ? 'text-emerald-300' : 'text-amber-300'
                }`}
              >
                {verificationFeedback.text}
              </p>
            )}

            {/* Followers and Following counters */}
            <div className="flex items-center gap-2.5 pt-2 flex-wrap">
              <button
                type="button"
                onClick={() => setFollowModalTab('followers')}
                className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#161624] px-3.5 py-1.5 text-xs text-[#CBD5E1] hover:border-[#7C3AED]/60 hover:text-white transition-colors cursor-pointer group"
                title="Ver personas que siguen tu cuenta"
              >
                <Users className="h-3.5 w-3.5 text-[#8B5CF6] group-hover:scale-110 transition-transform" aria-hidden="true" />
                <span className="font-semibold text-white tabular-nums">
                  {followStats?.followersCount ?? 0}
                </span>
                <span>seguidores</span>
              </button>

              <button
                type="button"
                onClick={() => setFollowModalTab('following')}
                className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#161624] px-3.5 py-1.5 text-xs text-[#CBD5E1] hover:border-[#7C3AED]/60 hover:text-white transition-colors cursor-pointer group"
                title="Ver personas a las que sigues"
              >
                <UserCheck className="h-3.5 w-3.5 text-[#60A5FA] group-hover:scale-110 transition-transform" aria-hidden="true" />
                <span className="font-semibold text-white tabular-nums">
                  {followStats?.followingCount ?? 0}
                </span>
                <span>siguiendo</span>
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {(isApprovedVendor || isOwnerOrAdmin) && (
            <button
              type="button"
              onClick={() => onNavigate('vendedores')}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#7C3AED] px-4 text-sm font-medium text-white hover:bg-[#6D28D9] cursor-pointer"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>Panel de Vendedores</span>
            </button>
          )}

          {isOwnerOrAdmin && (
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#60A5FA]/50 bg-[#131C2E] px-4 text-sm font-medium text-white hover:bg-[#192640] cursor-pointer"
            >
              <ShieldCheck className="h-4 w-4 text-[#60A5FA]" aria-hidden="true" />
              <span>
                {currentUser.role === 'OWNER'
                  ? 'Panel de Propietario'
                  : 'Panel Administrativo'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigate('feed')}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/10 bg-[#171722] px-3.5 text-sm font-medium text-[#CBD5E1] hover:border-[#7C3AED] hover:text-white cursor-pointer"
          >
            <Film className="h-4 w-4 text-[#A78BFA]" aria-hidden="true" />
            <span>Feed / Reels</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('guardados')}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/10 bg-[#171722] px-3.5 text-sm font-medium text-[#CBD5E1] hover:border-[#F59E0B]/60 hover:text-white cursor-pointer"
          >
            <Bookmark className="h-4 w-4 text-[#F59E0B]" aria-hidden="true" />
            <span>Guardados</span>
          </button>

          {onOpenMessages && (
            <button
              type="button"
              onClick={onOpenMessages}
              className="relative inline-flex h-10 items-center gap-2 rounded-lg border border-white/10 bg-[#171722] px-3.5 text-sm font-medium text-[#CBD5E1] hover:border-[#7C3AED] hover:text-white cursor-pointer"
            >
              <MessageSquare className="h-4 w-4 text-[#A78BFA]" aria-hidden="true" />
              <span>Mensajes</span>
              {unreadMessagesCount > 0 && (
                <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#7C3AED] px-1.5 text-[11px] font-bold text-white tabular-nums">
                  {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setAccountTab('seguridad')}
            className={`inline-flex h-10 items-center gap-2 rounded-lg border px-3.5 text-sm font-medium cursor-pointer ${
              accountTab === 'seguridad'
                ? 'border-[#7C3AED] bg-[#7C3AED]/20 text-white'
                : 'border-white/10 bg-[#171722] text-[#CBD5E1] hover:border-[#7C3AED] hover:text-white'
            }`}
          >
            <Shield className="h-4 w-4 text-[#A78BFA]" aria-hidden="true" />
            <span>Seguridad y 2FA</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/10 bg-[#171722] px-3.5 text-sm font-medium text-[#CBD5E1] hover:text-white cursor-pointer"
          >
            <Settings className="h-4 w-4 text-[#60A5FA]" aria-hidden="true" />
            <span>Configuración</span>
          </button>

          <button
            type="button"
            onClick={onOpenReportProblem}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/10 bg-[#171722] px-3.5 text-sm font-medium text-[#CBD5E1] hover:text-white cursor-pointer"
          >
            <AlertTriangle className="h-4 w-4 text-amber-400" aria-hidden="true" />
            <span>Informar problema</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/10 bg-[#171722] px-4 text-sm font-medium text-[#CBD5E1] hover:text-white cursor-pointer"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </div>

      {/* Share Profile Banner */}
      <div className="rounded-xl border border-white/[0.08] bg-[#111118] px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 text-xs">
          <Share2 className="h-4 w-4 text-[#A78BFA]" aria-hidden="true" />
          <span className="font-medium text-white">Compartir perfil:</span>
          <span className="text-[#94A3B8] truncate max-w-xs sm:max-w-md font-mono">
            {shareUrl}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`https://wa.me/?text=${encodeURIComponent(
              `${currentUser.artistAlias} en Sound Lab Beats: ${shareUrl}`
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 text-xs font-medium text-emerald-200 hover:bg-emerald-500/20"
          >
            <span>WhatsApp</span>
            <ExternalLink className="h-3 w-3" />
          </a>

          <a
            href="https://www.instagram.com/"
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => copyShare('Enlace copiado para Instagram')}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-pink-500/30 bg-pink-500/10 px-3 text-xs font-medium text-pink-200 hover:bg-pink-500/20"
          >
            <span>Instagram</span>
            <ExternalLink className="h-3 w-3" />
          </a>

          <a
            href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(
              shareUrl
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-blue-500/30 bg-blue-500/10 px-3 text-xs font-medium text-blue-200 hover:bg-blue-500/20"
          >
            <span>Facebook</span>
            <ExternalLink className="h-3 w-3" />
          </a>

          <button
            type="button"
            onClick={() => copyShare('Link copiado')}
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#7C3AED] px-3 text-xs font-medium text-white hover:bg-[#6D28D9] cursor-pointer"
          >
            {shareCopied === 'Link copiado' ? (
              <Check className="h-3 w-3 text-emerald-300" />
            ) : (
              <Copy className="h-3 w-3" />
            )}
            <span>{shareCopied || 'Copiar link'}</span>
          </button>
        </div>
      </div>

      {pendingApplication && !isApprovedVendor && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-100">
          Tu solicitud para convertirte en vendedor ({pendingApplication.artistAlias}) está en revisión por el propietario de Sound Lab Beats. Una vez aprobada, podrás publicar productos y recibir ventas.
        </div>
      )}

      {((currentUser.warningsCount || 0) > 0 ||
        (currentUser.restrictedFeatures && currentUser.restrictedFeatures.length > 0)) && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 text-xs text-rose-100 space-y-1">
          <p className="font-semibold text-white">Avisos de moderación en tu cuenta</p>
          {(currentUser.warningsCount || 0) > 0 && (
            <p>
              Advertencias registradas: <span className="font-mono">{currentUser.warningsCount}</span>
              {currentUser.lastWarningMessage ? ` · Última: ${currentUser.lastWarningMessage}` : ''}
            </p>
          )}
          {currentUser.restrictedFeatures && currentUser.restrictedFeatures.length > 0 && (
            <p>
              Funciones temporalmente restringidas:{' '}
              <span className="font-mono">{currentUser.restrictedFeatures.join(', ')}</span>
            </p>
          )}
        </div>
      )}

      {/* Account Sub-navigation */}
      <div className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#111118] p-1 w-fit">
        <button
          type="button"
          onClick={() => setAccountTab('general')}
          className={`h-9 rounded-md px-4 text-xs font-medium transition-colors cursor-pointer ${
            accountTab === 'general'
              ? 'bg-[#7C3AED] text-white'
              : 'text-[#94A3B8] hover:text-white'
          }`}
        >
          Perfil, Preferencias y Pedidos
        </button>
        <button
          type="button"
          onClick={() => setAccountTab('seguridad')}
          className={`inline-flex h-9 items-center gap-1.5 rounded-md px-4 text-xs font-medium transition-colors cursor-pointer ${
            accountTab === 'seguridad'
              ? 'bg-[#7C3AED] text-white'
              : 'text-[#94A3B8] hover:text-white'
          }`}
        >
          <Shield className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Seguridad, Contraseña y 2FA</span>
        </button>
      </div>

      {accountTab === 'seguridad' ? (
        <AccountSecurityPanel
          currentUser={currentUser}
          vendorProfile={vendorProfile}
          onUserUpdated={onUserUpdated}
        />
      ) : (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 space-y-6">
          {/* Edit Personal Info & Profile Photo */}
          <form
            onSubmit={handleSaveProfile}
            className="rounded-xl border border-white/[0.08] bg-[#111118] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-white">
                Editar perfil y foto
              </h2>
              {profileSaved && (
                <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Guardado
                </span>
              )}
            </div>

            {profileError && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{profileError}</span>
              </div>
            )}

            <div className="flex items-center gap-4 pb-2 border-b border-white/[0.06]">
              {displayAvatar ? (
                <img
                  src={displayAvatar}
                  alt="Foto de perfil"
                  className="h-14 w-14 rounded-full object-cover border border-[#7C3AED]"
                />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#191926] border border-white/10 text-sm font-semibold text-white">
                  {currentUser.artistAlias.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="space-y-1">
                <label className="inline-flex h-9 items-center gap-2 rounded-lg border border-white/15 bg-[#171723] px-3.5 text-xs font-medium text-white hover:border-[#7C3AED] cursor-pointer">
                  <Camera className="h-3.5 w-3.5 text-[#A78BFA]" aria-hidden="true" />
                  <span>
                    {uploadingPhoto === 'avatar' ? 'Subiendo foto...' : 'Cambiar foto de perfil'}
                  </span>
                  <input
                    type="file"
                    disabled={uploadingPhoto !== null}
                    accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      setProfileError(null);
                      const validationError = validateImageUploadFile(file);
                      if (validationError) {
                        setProfileError(validationError);
                        return;
                      }
                      setUploadingPhoto('avatar');
                      try {
                        const uploaded = await uploadImageFile(file);
                        setAvatarUrl(uploaded.url);
                      } catch (err) {
                        setProfileError(
                          err instanceof Error
                            ? err.message
                            : 'No fue posible subir la foto de perfil.'
                        );
                      } finally {
                        setUploadingPhoto(null);
                      }
                    }}
                  />
                </label>
                <p className="text-[11px] text-[#94A3B8]">PNG, JPG o WebP · Alta resolución</p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                Nombre completo
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white focus:border-[#7C3AED] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                Nombre artístico
              </label>
              <input
                type="text"
                value={artistAlias}
                onChange={(e) => setArtistAlias(e.target.value)}
                className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white focus:border-[#7C3AED] focus:outline-none"
              />
            </div>

            {currentUser.role !== 'OWNER' && currentUser.role !== 'admin' && !isApprovedVendor && (
              <div>
                <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                  Tipo de perfil público
                </label>
                <select
                  value={accountProfileType}
                  onChange={(e) =>
                    setAccountProfileType(
                      e.target.value === 'artista' ? 'artista' : 'comprador'
                    )
                  }
                  className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white focus:border-[#7C3AED] focus:outline-none"
                >
                  <option value="comprador">Cuenta de comprador</option>
                  <option value="artista">Cuenta de artista</option>
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                  País
                </label>
                <select
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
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
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-sm text-white focus:border-[#7C3AED] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                Teléfono de contacto
              </label>
              <input
                type="text"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="+57 300 000 0000"
                className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-sm text-white focus:border-[#7C3AED] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                Biografía o presentación pública (opcional)
              </label>
              <textarea
                rows={3}
                maxLength={600}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Cuenta brevemente sobre ti, tus proyectos o estilo musical..."
                className="w-full rounded-lg border border-white/10 bg-[#09090D] p-3 text-xs text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="inline-flex h-9 items-center gap-2 rounded-lg border border-white/15 bg-[#171723] px-3.5 text-xs font-medium text-white hover:border-[#7C3AED] cursor-pointer">
                <Camera className="h-3.5 w-3.5 text-[#60A5FA]" aria-hidden="true" />
                <span>
                  {uploadingPhoto === 'cover'
                    ? 'Subiendo portada...'
                    : coverUrl
                    ? 'Cambiar foto de portada'
                    : 'Subir foto de portada (opcional)'}
                </span>
                <input
                  type="file"
                  disabled={uploadingPhoto !== null}
                  accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setProfileError(null);
                    const validationError = validateImageUploadFile(file);
                    if (validationError) {
                      setProfileError(validationError);
                      return;
                    }
                    setUploadingPhoto('cover');
                    try {
                      const uploaded = await uploadImageFile(file);
                      setCoverUrl(uploaded.url);
                    } catch (err) {
                      setProfileError(
                        err instanceof Error
                          ? err.message
                          : 'No fue posible subir la foto de portada.'
                      );
                    } finally {
                      setUploadingPhoto(null);
                    }
                  }}
                />
              </label>
              <p className="text-[11px] text-[#94A3B8]">PNG, JPG o WebP · Alta resolución</p>
            </div>

            <button
              type="submit"
              disabled={savingProfile || uploadingPhoto !== null}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#7C3AED] px-5 text-sm font-medium text-white hover:bg-[#6D28D9] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              <span>{savingProfile ? 'Guardando...' : 'Guardar perfil'}</span>
            </button>
          </form>

          {/* Email Notification & Subscription Preferences */}
          <form
            onSubmit={handleSaveEmailPreferences}
            className="rounded-xl border border-white/[0.08] bg-[#111118] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-[#A78BFA]" aria-hidden="true" />
                <h2 className="font-display text-base font-semibold text-white">
                  Preferencias de correo
                </h2>
              </div>
              {emailPrefsSaved && (
                <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Guardadas
                </span>
              )}
            </div>

            <p className="text-xs text-[#94A3B8] leading-relaxed">
              Los correos esenciales de seguridad, compras, descargas, verificación de cuenta y retiros siempre permanecen activos. Elige qué comunicados adicionales deseas recibir:
            </p>

            <div className="space-y-2.5 text-xs text-[#CBD5E1]">
              <label className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-[#151520] px-3.5 py-2.5 cursor-pointer">
                <span>Novedades del catálogo y lanzamientos</span>
                <input
                  type="checkbox"
                  checked={emailPrefs.marketingNews}
                  onChange={(e) =>
                    setEmailPrefs((p) => ({ ...p, marketingNews: e.target.checked }))
                  }
                  className="accent-[#7C3AED]"
                />
              </label>

              <label className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-[#151520] px-3.5 py-2.5 cursor-pointer">
                <span>Beats y productos destacados</span>
                <input
                  type="checkbox"
                  checked={emailPrefs.featuredProducts}
                  onChange={(e) =>
                    setEmailPrefs((p) => ({ ...p, featuredProducts: e.target.checked }))
                  }
                  className="accent-[#7C3AED]"
                />
              </label>

              <label className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-[#151520] px-3.5 py-2.5 cursor-pointer">
                <span>Actualizaciones de la plataforma</span>
                <input
                  type="checkbox"
                  checked={emailPrefs.platformUpdates}
                  onChange={(e) =>
                    setEmailPrefs((p) => ({ ...p, platformUpdates: e.target.checked }))
                  }
                  className="accent-[#7C3AED]"
                />
              </label>

              <label className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-[#151520] px-3.5 py-2.5 cursor-pointer">
                <span>Promociones comerciales y planes</span>
                <input
                  type="checkbox"
                  checked={emailPrefs.promotions}
                  onChange={(e) =>
                    setEmailPrefs((p) => ({ ...p, promotions: e.target.checked }))
                  }
                  className="accent-[#7C3AED]"
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={savingEmailPrefs}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-white/15 bg-[#191926] px-4 text-xs font-medium text-white hover:border-[#7C3AED] disabled:opacity-60 cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{savingEmailPrefs ? 'Guardando...' : 'Guardar preferencias'}</span>
            </button>
          </form>
        </div>

        {/* Orders & Protected Digital Downloads */}
        <div className="lg:col-span-7 rounded-xl border border-white/[0.08] bg-[#111118] overflow-hidden">
          <div className="flex items-center justify-between border-b border-white/[0.08] px-6 py-4">
            <div className="flex items-center gap-2.5">
              <ShoppingBag className="h-4 w-4 text-[#60A5FA]" aria-hidden="true" />
              <h2 className="font-display text-lg font-semibold text-white">
                Mis pedidos y descargas digitales
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('tienda')}
              className="text-xs font-medium text-[#A78BFA] hover:underline cursor-pointer"
            >
              Ir a la tienda
            </button>
          </div>

          {downloadError && (
            <div className="m-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
              {downloadError}
            </div>
          )}

          {loadingOrders ? (
            <div className="p-10 text-center text-sm text-[#94A3B8]">
              Cargando pedidos...
            </div>
          ) : orders.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm font-medium text-white">
                Aún no tienes compras registradas
              </p>
              <p className="text-xs text-[#94A3B8]">
                Agrega beats, letras o servicios al carrito para completar tu primera compra en Sound Lab Beats.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {orders.map((order) => {
                const downloadsUnlocked = order.status === 'completada';
                const statusBadgeColor =
                  order.status === 'completada'
                    ? 'text-emerald-300 border-emerald-500/30 bg-emerald-500/10'
                    : order.status === 'pendiente-pago'
                    ? 'text-amber-300 border-amber-500/30 bg-amber-500/10'
                    : 'text-rose-300 border-rose-500/30 bg-rose-500/10';

                return (
                  <div key={order.id} className="p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-[#60A5FA] tabular-nums">
                          #{order.orderNumber}
                        </span>
                        <span aria-hidden="true" className="text-[#475569]">
                          ·
                        </span>
                        <span className="font-mono text-[#94A3B8] tabular-nums">
                          {order.date}
                        </span>
                        <span aria-hidden="true" className="text-[#475569]">
                          ·
                        </span>
                        <span
                          className={`rounded border px-2 py-0.5 text-[11px] font-medium ${statusBadgeColor}`}
                        >
                          {`${(order.paymentProvider || 'pago').toUpperCase()} · ${
                            order.status
                          }`}
                        </span>
                        {order.providerReference && (
                          <span className="font-mono text-[11px] text-[#64748B]">
                            Ref: {order.providerReference}
                          </span>
                        )}
                      </div>

                      <div className="font-mono text-sm font-semibold text-white tabular-nums">
                        {formatCurrencyTotalsList(order.currencyTotals)}
                      </div>
                    </div>

                    <div className="space-y-2">
                      {order.items.map((item) => (
                        <div
                          key={`${order.id}-${item.productId}`}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-[#151520] px-3.5 py-2.5"
                        >
                          <div>
                            <p className="text-sm font-medium text-white">
                              {item.quantity}x {item.productTitle}
                            </p>
                            <p className="text-xs text-[#94A3B8]">
                              {item.producerName} ·{' '}
                              {formatMoney(item.grossAmount, item.currency)}
                            </p>
                          </div>

                          {!downloadsUnlocked ? (
                            <span className="text-[11px] text-amber-300">
                              Descarga habilitada al confirmar el pago
                            </span>
                          ) : item.hasDigitalFile ? (
                            <button
                              type="button"
                              onClick={() =>
                                handleDownload(
                                  order.id,
                                  item.productId,
                                  item.digitalFileName
                                )
                              }
                              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#7C3AED] px-3 text-xs font-medium text-white hover:bg-[#6D28D9] cursor-pointer"
                            >
                              <Download className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Descargar archivo</span>
                            </button>
                          ) : (
                            <span className="text-[11px] text-[#64748B]">
                              Sin archivo digital adjunto por el vendedor
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
      )}

      {/* Followers & Following List Modal */}
      {followModalTab && (
        <FollowListModal
          isOpen={true}
          onClose={() => setFollowModalTab(null)}
          initialTab={followModalTab}
          profileName={currentUser.artistAlias || currentUser.name}
          followers={followStats?.followers || []}
          following={followStats?.following || []}
          currentUserId={currentUser.id}
          onToggleFollow={handleToggleFollowFromAccount}
          onSelectProfile={onSelectProfile}
          onOpenChat={onOpenChat}
        />
      )}
    </section>
  );
};
