import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Bookmark,
  Check,
  ChevronDown,
  Copy,
  Edit3,
  ExternalLink,
  Film,
  HeadphonesIcon,
  LogIn,
  LogOut,
  MessageSquare,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import type {
  ActiveSection,
  CurrencyCode,
  LanguageCode,
  OwnerCreatorProfile,
  UserAccount,
  VendorProfile,
} from '../types';
import { getTranslations } from '../utils/i18n';
import { ArtistBadge } from './ArtistBadge';

interface AccountMenuProps {
  currentUser: UserAccount | null;
  currentVendorProfile: VendorProfile | null;
  ownerProfile: OwnerCreatorProfile | null;
  activeSection: ActiveSection;
  language: LanguageCode;
  currency: CurrencyCode;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onSearchSubmit: () => void;
  onNavigate: (section: ActiveSection) => void;
  onEditProfile: () => void;
  onOpenSettings: () => void;
  onOpenReportProblem: () => void;
  onOpenAuth: () => void;
  onLogout: () => void;
  onOpenMessages?: () => void;
  unreadMessagesCount?: number;
  onOpenNotifications?: () => void;
  unreadNotificationsCount?: number;
}

export const AccountMenu: React.FC<AccountMenuProps> = ({
  currentUser,
  currentVendorProfile,
  ownerProfile,
  activeSection,
  language,
  currency,
  searchQuery,
  onSearchChange,
  onSearchSubmit,
  onNavigate,
  onEditProfile,
  onOpenSettings,
  onOpenReportProblem,
  onOpenAuth,
  onLogout,
  onOpenMessages,
  unreadMessagesCount = 0,
  onOpenNotifications,
  unreadNotificationsCount = 0,
}) => {
  const [open, setOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const t = getTranslations(language);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const avatarSrc =
    currentUser?.avatarUrl ||
    currentVendorProfile?.avatarUrl ||
    (currentUser?.role === 'OWNER' ? ownerProfile?.avatarUrl : undefined);

  const initials = currentUser
    ? (currentUser.artistAlias || currentUser.name).slice(0, 2).toUpperCase()
    : 'SL';

  const isOwnerOrAdmin =
    currentUser?.role === 'OWNER' || currentUser?.role === 'admin';
  const isApprovedVendor = Boolean(
    currentVendorProfile && currentVendorProfile.status === 'aprobado'
  );

  // Build clean shareable URL pointing to the user's artist profile (if vendor/owner) or platform
  const getShareProfileUrl = (): string => {
    if (typeof window === 'undefined') return 'https://soundlabbeats.co';
    const base = `${window.location.origin}${window.location.pathname}`;
    if (currentUser?.role === 'OWNER') {
      return `${base}?perfil=ven-owner`;
    }
    if (isApprovedVendor && currentVendorProfile) {
      return `${base}?perfil=${encodeURIComponent(currentVendorProfile.id)}`;
    }
    return base;
  };

  const shareUrl = getShareProfileUrl();
  const shareName = currentUser
    ? currentUser.artistAlias || currentUser.name
    : 'Sound Lab Beats';
  const shareText = `${shareName} en Sound Lab Beats — Descubre música, beats y producciones originales:`;
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(`${shareText} ${shareUrl}`)}`;
  const facebookUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`;

  const copyShareUrl = async (msg: string) => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareStatus(msg);
      setTimeout(() => setShareStatus(null), 3000);
    } catch {
      setShareStatus(shareUrl);
    }
  };

  const handleAction = (fn: () => void) => {
    setOpen(false);
    fn();
  };

  const mobileNavItems: { id: ActiveSection; label: string }[] = [
    { id: 'inicio', label: t.nav.home },
    { id: 'tienda', label: t.nav.store },
    { id: 'feed', label: t.nav.feedReels },
    { id: 'vendedores', label: t.nav.vendors },
    { id: 'contacto', label: t.nav.contact },
  ];

  return (
    <div className="relative" ref={containerRef}>
      {/* Profile Photo Trigger (Replaces 3-line hamburger menu across desktop & mobile) */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={
          currentUser
            ? `Menú de cuenta de ${currentUser.artistAlias}`
            : 'Abrir menú de cuenta'
        }
        className="inline-flex h-10 items-center gap-2 rounded-full border border-white/15 bg-[#12121A] pl-1 pr-2.5 text-sm font-medium text-white hover:border-[#7C3AED]/70 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
      >
        {avatarSrc ? (
          <img
            src={avatarSrc}
            alt={currentUser?.artistAlias || 'Perfil'}
            referrerPolicy="no-referrer"
            className="h-8 w-8 rounded-full object-cover border border-[#7C3AED]/60 shrink-0"
          />
        ) : (
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-[#7C3AED] to-[#2563EB] text-xs font-semibold text-white shrink-0">
            {currentUser ? initials : <User className="h-4 w-4" aria-hidden="true" />}
          </span>
        )}
        <span className="hidden sm:inline max-w-[110px] truncate text-xs font-medium text-[#E2E8F0]">
          {currentUser ? currentUser.artistAlias : t.nav.myAccount}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-[#94A3B8] transition-transform duration-150 ${
            open ? 'rotate-180 text-white' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {/* Dropdown Account Panel */}
      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-2.5 w-80 sm:w-[340px] rounded-2xl border border-white/12 bg-[#111119]/98 backdrop-blur-xl shadow-2xl overflow-hidden z-50"
        >
          {/* User Header */}
          <div className="border-b border-white/[0.08] bg-[#151522] p-4">
            {currentUser ? (
              <div className="flex items-center gap-3">
                {avatarSrc ? (
                  <img
                    src={avatarSrc}
                    alt={currentUser.artistAlias}
                    referrerPolicy="no-referrer"
                    className="h-11 w-11 rounded-full object-cover border border-[#7C3AED]"
                  />
                ) : (
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-[#7C3AED] to-[#2563EB] font-display text-sm font-semibold text-white shrink-0">
                    {initials}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <p className="truncate font-display text-sm font-semibold text-white">
                      {currentUser.artistAlias}
                    </p>
                    <ArtistBadge
                      user={currentUser}
                      vendor={currentVendorProfile}
                      role={currentUser.role}
                      planTier={currentVendorProfile?.planTier}
                      isOwnerAccount={currentUser.role === 'OWNER'}
                      size="sm"
                    />
                  </div>
                  <p className="truncate text-xs text-[#94A3B8]">{currentUser.email}</p>
                  <p className="mt-0.5 text-[11px] font-mono text-[#60A5FA]">
                    {currentUser.country} · {currency} · {language.toUpperCase()}
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#7C3AED]/20 border border-[#7C3AED]/40 text-[#A78BFA] shrink-0">
                    <User className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white">
                      {t.accountMenu.guestTitle}
                    </p>
                    <p className="text-xs text-[#94A3B8]">
                      {t.accountMenu.guestSubtitle}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleAction(onOpenAuth)}
                  className="inline-flex w-full h-9 items-center justify-center gap-2 rounded-lg bg-[#7C3AED] px-3 text-xs font-medium text-white hover:bg-[#6D28D9] transition-colors cursor-pointer"
                >
                  <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.accountMenu.signInOrRegister}</span>
                </button>
              </div>
            )}
          </div>

          {/* Mobile Search & Primary Nav (for < lg viewports replacing hamburger) */}
          <div className="lg:hidden border-b border-white/[0.08] p-3 space-y-2.5 bg-[#0D0D14]">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setOpen(false);
                onSearchSubmit();
              }}
              className="relative"
            >
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#94A3B8]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={t.nav.searchPlaceholder}
                className="h-9 w-full rounded-lg border border-white/10 bg-[#14141F] pl-8 pr-3 text-xs text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none"
              />
            </form>

            <div className="grid grid-cols-2 gap-1.5">
              {mobileNavItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleAction(() => onNavigate(item.id))}
                  className={`h-8 rounded-lg px-2.5 text-left text-xs font-medium transition-colors cursor-pointer ${
                    activeSection === item.id
                      ? 'bg-[#7C3AED]/25 text-white border border-[#7C3AED]/50'
                      : 'bg-[#14141F] text-[#CBD5E1] hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Core Account Menu Actions */}
          <div className="p-2 space-y-0.5 max-h-[65vh] overflow-y-auto">
            <button
              type="button"
              role="menuitem"
              onClick={() => handleAction(() => onNavigate('mi-cuenta'))}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-xs font-medium text-[#E2E8F0] hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer"
            >
              <User className="h-4 w-4 text-[#A78BFA]" aria-hidden="true" />
              <span>{t.accountMenu.profile}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => handleAction(() => onNavigate('feed'))}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-xs font-medium text-[#E2E8F0] hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer"
            >
              <Film className="h-4 w-4 text-[#A78BFA]" aria-hidden="true" />
              <span>{t.accountMenu.feedReels}</span>
            </button>

            {currentUser && (
              <button
                type="button"
                role="menuitem"
                onClick={() => handleAction(() => onNavigate('guardados'))}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-xs font-medium text-[#E2E8F0] hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer"
              >
                <Bookmark className="h-4 w-4 text-[#F59E0B]" aria-hidden="true" />
                <span>{t.accountMenu.savedPosts}</span>
              </button>
            )}

            {currentUser && onOpenNotifications && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onOpenNotifications();
                }}
                className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-medium text-[#E2E8F0] hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <Bell className="h-4 w-4 text-[#F59E0B]" aria-hidden="true" />
                  <span>{t.accountMenu.notifications}</span>
                </div>
                {unreadNotificationsCount > 0 && (
                  <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#F59E0B] px-1 text-[10px] font-bold text-black">
                    {unreadNotificationsCount}
                  </span>
                )}
              </button>
            )}

            {currentUser && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  if (onOpenMessages) onOpenMessages();
                }}
                className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-medium text-[#E2E8F0] hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <MessageSquare className="h-4 w-4 text-[#7C3AED]" aria-hidden="true" />
                  <span>{t.accountMenu.messages}</span>
                </div>
                {unreadMessagesCount > 0 && (
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#7C3AED] text-[10px] font-bold text-white">
                    {unreadMessagesCount}
                  </span>
                )}
              </button>
            )}

            {(isApprovedVendor || currentUser?.role === 'OWNER') && (
              <button
                type="button"
                role="menuitem"
                onClick={() =>
                  handleAction(() =>
                    onNavigate(
                      currentUser?.role === 'OWNER'
                        ? 'perfil-creador'
                        : 'perfil-vendedor'
                    )
                  )
                }
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-xs font-medium text-[#E2E8F0] hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer"
              >
                <Sparkles className="h-4 w-4 text-[#60A5FA]" aria-hidden="true" />
                <span>{t.accountMenu.publicArtistProfile}</span>
              </button>
            )}

            <button
              type="button"
              role="menuitem"
              onClick={() =>
                handleAction(() => {
                  if (currentUser) {
                    onEditProfile();
                  } else {
                    onOpenAuth();
                  }
                })
              }
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-xs font-medium text-[#E2E8F0] hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer"
            >
              <Edit3 className="h-4 w-4 text-[#A78BFA]" aria-hidden="true" />
              <span>{t.accountMenu.editProfile}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => handleAction(onOpenSettings)}
              className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-medium text-[#E2E8F0] hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-3">
                <Settings className="h-4 w-4 text-[#60A5FA]" aria-hidden="true" />
                <span>{t.accountMenu.settings}</span>
              </span>
              <span className="font-mono text-[10px] text-[#94A3B8]">
                {language.toUpperCase()} · {currency}
              </span>
            </button>

            <div className="my-1 border-t border-white/[0.06]" />

            <button
              type="button"
              role="menuitem"
              onClick={() => handleAction(() => onNavigate('contacto'))}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-xs font-medium text-[#E2E8F0] hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer"
            >
              <HeadphonesIcon className="h-4 w-4 text-[#60A5FA]" aria-hidden="true" />
              <span>{t.accountMenu.contactSupport}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => handleAction(onOpenReportProblem)}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-xs font-medium text-[#E2E8F0] hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer"
            >
              <AlertTriangle className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <span>{t.accountMenu.reportProblem}</span>
            </button>

            {/* Share Profile Accordion */}
            <div className="rounded-lg border border-white/[0.06] bg-[#151521] mt-1">
              <button
                type="button"
                onClick={() => setShareOpen((prev) => !prev)}
                className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-medium text-[#E2E8F0] hover:text-white cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <Share2 className="h-4 w-4 text-[#A78BFA]" aria-hidden="true" />
                  <span>{t.accountMenu.shareProfile}</span>
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-[#94A3B8] transition-transform ${
                    shareOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {shareOpen && (
                <div className="border-t border-white/[0.06] px-3 py-2.5 space-y-2">
                  <div className="grid grid-cols-2 gap-1.5">
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/20 transition-colors"
                    >
                      <span>{t.accountMenu.shareViaWhatsApp}</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>

                    <a
                      href="https://www.instagram.com/"
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => copyShareUrl(t.accountMenu.instagramCopied)}
                      className="inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-pink-500/30 bg-pink-500/10 px-2 text-[11px] font-medium text-pink-200 hover:bg-pink-500/20 transition-colors"
                    >
                      <span>{t.accountMenu.shareViaInstagram}</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>

                    <a
                      href={facebookUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-blue-500/30 bg-blue-500/10 px-2 text-[11px] font-medium text-blue-200 hover:bg-blue-500/20 transition-colors"
                    >
                      <span>{t.accountMenu.shareViaFacebook}</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>

                    <button
                      type="button"
                      onClick={() => copyShareUrl(t.accountMenu.linkCopied)}
                      className="inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-[#7C3AED]/40 bg-[#7C3AED]/20 px-2 text-[11px] font-medium text-[#DDD6FE] hover:bg-[#7C3AED]/30 transition-colors cursor-pointer"
                    >
                      {shareStatus === t.accountMenu.linkCopied ? (
                        <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3 w-3" aria-hidden="true" />
                      )}
                      <span>{t.accountMenu.copyLink}</span>
                    </button>
                  </div>

                  {shareStatus && (
                    <p className="text-[11px] text-emerald-300 leading-snug">
                      {shareStatus}
                    </p>
                  )}
                </div>
              )}
            </div>

            {(isApprovedVendor || isOwnerOrAdmin) && (
              <>
                <div className="my-1 border-t border-white/[0.06]" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleAction(() => onNavigate('vendedores'))}
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-xs font-medium text-[#CBD5E1] hover:bg-white/[0.06] hover:text-white cursor-pointer"
                >
                  <Sparkles className="h-4 w-4 text-[#A78BFA]" aria-hidden="true" />
                  <span>{t.accountMenu.vendorPanel}</span>
                </button>
              </>
            )}

            {isOwnerOrAdmin && (
              <button
                type="button"
                role="menuitem"
                onClick={() => handleAction(() => onNavigate('admin'))}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-xs font-medium text-[#93C5FD] hover:bg-white/[0.06] hover:text-white cursor-pointer"
              >
                <ShieldCheck className="h-4 w-4 text-[#60A5FA]" aria-hidden="true" />
                <span>
                  {currentUser?.role === 'OWNER'
                    ? 'Panel de Propietario'
                    : t.accountMenu.adminPanel}
                </span>
              </button>
            )}

            {currentUser && (
              <>
                <div className="my-1 border-t border-white/[0.06]" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleAction(onLogout)}
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-xs font-medium text-rose-300 hover:bg-rose-500/10 cursor-pointer"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span>{t.accountMenu.logout}</span>
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
