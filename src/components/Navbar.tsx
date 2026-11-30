import React from 'react';
import { Bell, MessageSquare, Search, ShoppingBag } from 'lucide-react';
import type {
  ActiveSection,
  CurrencyCode,
  LanguageCode,
  OwnerCreatorProfile,
  UserAccount,
  VendorProfile,
} from '../types';
import { getTranslations } from '../utils/i18n';
import { AccountMenu } from './AccountMenu';
import { Logo } from './Logo';

interface NavbarProps {
  activeSection: ActiveSection;
  onNavigate: (section: ActiveSection) => void;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onSearchSubmit: () => void;
  cartCount: number;
  onOpenCart: () => void;
  currentUser: UserAccount | null;
  currentVendorProfile: VendorProfile | null;
  ownerProfile: OwnerCreatorProfile | null;
  language: LanguageCode;
  currency: CurrencyCode;
  onOpenAuth: () => void;
  onEditProfile: () => void;
  onOpenSettings: () => void;
  onOpenReportProblem: () => void;
  onLogout: () => void;
  onOpenMessages?: () => void;
  unreadMessagesCount?: number;
  onOpenNotifications?: () => void;
  unreadNotificationsCount?: number;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeSection,
  onNavigate,
  searchQuery,
  onSearchChange,
  onSearchSubmit,
  cartCount,
  onOpenCart,
  currentUser,
  currentVendorProfile,
  ownerProfile,
  language,
  currency,
  onOpenAuth,
  onEditProfile,
  onOpenSettings,
  onOpenReportProblem,
  onLogout,
  onOpenMessages,
  unreadMessagesCount = 0,
  onOpenNotifications,
  unreadNotificationsCount = 0,
}) => {
  const t = getTranslations(language);

  const navItems: { id: ActiveSection; label: string }[] = [
    { id: 'inicio', label: t.nav.home },
    { id: 'tienda', label: t.nav.store },
    { id: 'feed', label: t.nav.feedReels },
    { id: 'vendedores', label: t.nav.vendors },
    { id: 'mi-cuenta', label: t.nav.myAccount },
    { id: 'contacto', label: t.nav.contact },
  ];

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSearchSubmit();
  };

  return (
    <header className="sticky top-0 z-40 w-full border-b border-white/[0.08] bg-[#09090D]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 lg:gap-8 px-4 sm:px-6 h-16">
        {/* Zone 1: Brand Logo */}
        <Logo onClick={() => onNavigate('inicio')} />

        {/* Zone 2: Primary Navigation Links */}
        <nav
          aria-label="Navegación principal"
          className="hidden lg:flex items-center gap-6"
        >
          {navItems.map((item) => {
            const isActive =
              activeSection === item.id ||
              (item.id === 'feed' && activeSection === 'guardados') ||
              (item.id === 'vendedores' && activeSection === 'perfil-vendedor') ||
              (item.id === 'mi-cuenta' && activeSection === 'admin');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`relative py-2 text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] rounded ${
                  isActive ? 'text-white' : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-0.5 bg-[#7C3AED] rounded-full"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Search, Cart & Profile Photo Account Menu (No 3-line hamburger) */}
        <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
          <form
            onSubmit={handleFormSubmit}
            className="hidden md:flex items-center relative"
          >
            <Search
              className="pointer-events-none absolute left-3 h-4 w-4 text-[#94A3B8]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={t.nav.searchPlaceholder}
              aria-label="Buscar productos musicales"
              className="h-9 w-44 xl:w-56 rounded-lg border border-white/10 bg-[#12121A] pl-9 pr-3 text-sm text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none focus:ring-1 focus:ring-[#7C3AED] transition-colors"
            />
          </form>

          {currentUser && onOpenNotifications && (
            <button
              type="button"
              onClick={onOpenNotifications}
              aria-label={`${t.nav.notifications} (${unreadNotificationsCount})`}
              className="relative inline-flex h-10 items-center justify-center rounded-lg border border-white/10 bg-[#12121A] px-2.5 text-sm font-medium text-[#E2E8F0] hover:border-[#7C3AED]/60 hover:text-white transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
            >
              <Bell className="h-4 w-4 text-[#F59E0B]" aria-hidden="true" />
              {unreadNotificationsCount > 0 && (
                <span className="ml-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#F59E0B] px-1 text-[10px] font-bold text-black tabular-nums">
                  {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
                </span>
              )}
            </button>
          )}

          {currentUser && onOpenMessages && (
            <button
              type="button"
              onClick={onOpenMessages}
              aria-label={`${t.nav.messages} (${unreadMessagesCount})`}
              className="relative inline-flex h-10 items-center gap-1.5 rounded-lg border border-white/10 bg-[#12121A] px-3 text-sm font-medium text-[#E2E8F0] hover:border-[#7C3AED]/60 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
            >
              <MessageSquare className="h-4 w-4 text-[#A78BFA]" aria-hidden="true" />
              <span className="hidden xl:inline text-xs">{t.accountMenu.messages.split(' ')[0]}</span>
              {unreadMessagesCount > 0 && (
                <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#7C3AED] px-1 text-[10px] font-bold text-white tabular-nums">
                  {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onOpenCart}
            aria-label={`${t.nav.cartAria} (${cartCount})`}
            className="relative inline-flex h-10 items-center gap-2 rounded-lg border border-white/10 bg-[#12121A] px-3 text-sm font-medium text-[#E2E8F0] hover:border-[#60A5FA]/50 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
          >
            <ShoppingBag className="h-4 w-4 text-[#60A5FA]" aria-hidden="true" />
            <span className="font-mono text-xs tabular-nums">{cartCount}</span>
          </button>

          {!currentUser && (
            <button
              type="button"
              onClick={onOpenAuth}
              className="hidden sm:inline-flex h-10 items-center gap-2 rounded-lg bg-[#7C3AED] px-4 text-sm font-medium text-white hover:bg-[#6D28D9] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
            >
              {t.nav.signIn}
            </button>
          )}

          <AccountMenu
            currentUser={currentUser}
            currentVendorProfile={currentVendorProfile}
            ownerProfile={ownerProfile}
            activeSection={activeSection}
            language={language}
            currency={currency}
            searchQuery={searchQuery}
            onSearchChange={onSearchChange}
            onSearchSubmit={onSearchSubmit}
            onNavigate={onNavigate}
            onEditProfile={onEditProfile}
            onOpenSettings={onOpenSettings}
            onOpenReportProblem={onOpenReportProblem}
            onOpenAuth={onOpenAuth}
            onLogout={onLogout}
            onOpenMessages={onOpenMessages}
            unreadMessagesCount={unreadMessagesCount}
            onOpenNotifications={onOpenNotifications}
            unreadNotificationsCount={unreadNotificationsCount}
          />
        </div>
      </div>
    </header>
  );
};
