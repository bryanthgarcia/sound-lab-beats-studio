import React, { useState } from 'react';
import { ArrowLeft, Award, Disc3, Flag, Mail, MapPin, MessageSquare, Phone, ShieldCheck, UserCheck, UserPlus, X } from 'lucide-react';
import type { LanguageCode, MusicProduct, UserAccount, VendorProfile } from '../types';
import { apiFetch } from '../utils/api';
import { formatMoney } from '../utils/formatters';
import { ArtistBadge } from './ArtistBadge';
import { AuthorFeedList } from './AuthorFeedList';
import { BadgeManagerModal } from './BadgeManagerModal';
import { FollowListModal } from './FollowListModal';
import { ProductCard } from './ProductCard';
import { ReportUserModal } from './ReportUserModal';
import { SocialLinksBar } from './SocialLinksBar';

interface VendorPublicProfileProps {
  vendor: VendorProfile;
  products: MusicProduct[];
  playingProductId: string | null;
  isAudioPlaying: boolean;
  cartProductIds: Set<string>;
  currentUser?: UserAccount | null;
  onBack: () => void;
  onBackToAdmin?: () => void;
  backButtonLabel?: string;
  language?: LanguageCode;
  activeMediaPostId?: string | null;
  onMediaPlayStart?: (postId: string) => void;
  onStopCatalogAudio?: () => void;
  onToast?: (msg: string) => void;
  onMarketplaceRefresh?: () => Promise<void> | void;
  onTogglePlay: (product: MusicProduct) => void;
  onAddToCart: (product: MusicProduct) => void;
  onSelectProduct: (product: MusicProduct) => void;
  onOpenAuth?: () => void;
  onSelectProfile?: (vendorId?: string, isOwner?: boolean, userId?: string) => void;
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

export const VendorPublicProfile: React.FC<VendorPublicProfileProps> = ({
  vendor,
  products,
  playingProductId,
  isAudioPlaying,
  cartProductIds,
  currentUser,
  onBack,
  onBackToAdmin,
  backButtonLabel,
  language = 'es',
  activeMediaPostId = null,
  onMediaPlayStart,
  onStopCatalogAudio,
  onToast,
  onMarketplaceRefresh,
  onTogglePlay,
  onAddToCart,
  onSelectProduct,
  onOpenAuth,
  onSelectProfile,
  onOpenChat,
}) => {
  const [isFollowing, setIsFollowing] = useState<boolean>(Boolean(vendor.isFollowing));
  const [followersCount, setFollowersCount] = useState<number>(vendor.followersCount || 0);
  const [followingCount, setFollowingCount] = useState<number>(vendor.followingCount || 0);
  const [followersList, setFollowersList] = useState(vendor.followers || []);
  const [followingList, setFollowingList] = useState(vendor.following || []);
  const [followLoading, setFollowLoading] = useState(false);

  const [modalTab, setModalTab] = useState<'followers' | 'following' | null>(null);
  const [licensesModalOpen, setLicensesModalOpen] = useState(false);
  const [badgeModalOpen, setBadgeModalOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [badgeNotice, setBadgeNotice] = useState<string | null>(null);

  // Sync when vendor prop changes
  React.useEffect(() => {
    setIsFollowing(Boolean(vendor.isFollowing));
    setFollowersCount(vendor.followersCount || 0);
    setFollowingCount(vendor.followingCount || 0);
    setFollowersList(vendor.followers || []);
    setFollowingList(vendor.following || []);
  }, [vendor]);

  const vendorProducts = products.filter(
    (p) => p.producerId === vendor.id && p.approvalStatus === 'aprobado'
  );
  const totalSales = vendorProducts.reduce((sum, p) => sum + p.salesCount, 0);

  const isSelf = currentUser?.id === vendor.userId;

  const handleToggleFollow = async (targetUserId?: string, targetVendorId?: string) => {
    if (!currentUser) {
      if (onOpenAuth) onOpenAuth();
      return;
    }

    const targetKey = targetVendorId || targetUserId || vendor.id;
    setFollowLoading(true);
    try {
      const res = await apiFetch<{
        isFollowing: boolean;
        followersCount: number;
        followingCount: number;
        followers: typeof followersList;
        following: typeof followingList;
      }>(`/api/follow/${encodeURIComponent(targetKey)}`, {
        method: 'POST',
      });

      // If the action was on this profile itself
      if (targetKey === vendor.id || targetKey === vendor.userId) {
        setIsFollowing(res.isFollowing);
        setFollowersCount(res.followersCount);
        setFollowingCount(res.followingCount);
        setFollowersList(res.followers || []);
        setFollowingList(res.following || []);
      }
      return res.isFollowing;
    } catch (err) {
      console.error('Error toggling follow:', err);
    } finally {
      setFollowLoading(false);
    }
  };

  return (
    <section className="mx-auto max-w-7xl px-4 sm:px-6 py-8 sm:py-12 space-y-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToAdmin || onBack}
          className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#141420] px-3.5 py-2 text-xs font-medium text-[#CBD5E1] hover:border-[#7C3AED] hover:text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>
            {backButtonLabel ||
              (onBackToAdmin ? 'Volver al Panel del Propietario' : 'Volver al catálogo')}
          </span>
        </button>

        {currentUser?.role === 'OWNER' && !vendor.isOwnerAccount && (
          <button
            type="button"
            onClick={() => setBadgeModalOpen(true)}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#F59E0B]/45 bg-[#F59E0B]/15 px-3.5 text-xs font-semibold text-[#FDE68A] hover:bg-[#F59E0B]/25 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Award className="h-4 w-4 text-[#F59E0B]" aria-hidden="true" />
            <span>Gestionar insignia</span>
          </button>
        )}
      </div>

      {badgeNotice && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
          {badgeNotice}
        </div>
      )}

      {/* Cover & Avatar Header */}
      <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#111118]">
        <div className="relative h-48 sm:h-64 w-full bg-[#161624]">
          {vendor.coverUrl && (
            <img
              src={vendor.coverUrl}
              alt={`Portada de ${vendor.producerName}`}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          )}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#111118] via-[#111118]/35 to-transparent"
          />
        </div>

        <div className="px-6 sm:px-8 pb-8 -mt-12 relative z-10 space-y-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="flex flex-col sm:flex-row sm:items-end gap-5">
              <div className="h-24 w-24 sm:h-28 sm:w-28 rounded-2xl overflow-hidden border-2 border-[#7C3AED]/60 bg-[#171724] shrink-0 shadow-xl flex items-center justify-center">
                {vendor.avatarUrl ? (
                  <img
                    src={vendor.avatarUrl}
                    alt={vendor.producerName}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center font-display text-2xl font-bold text-white">
                    {vendor.producerName.slice(0, 2).toUpperCase()}
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[#60A5FA]">
                  {vendor.isOwnerAccount
                    ? 'Creador Oficial · Sound Lab Beats'
                    : 'Productor / Artista Verificado'}
                </p>
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
                    {vendor.producerName}
                  </h1>
                  <ArtistBadge vendor={vendor} size="md" showLabel={true} />
                </div>
                <p className="text-sm text-[#CBD5E1]">{vendor.specialty}</p>
                <p className="flex items-center gap-1.5 text-xs text-[#94A3B8]">
                  <MapPin className="h-3.5 w-3.5 text-[#8B5CF6]" aria-hidden="true" />
                  <span>
                    {vendor.city}, {vendor.country}
                  </span>
                  <span aria-hidden="true" className="mx-1 text-[#475569]">·</span>
                  <span>{vendor.genres.join(' · ')}</span>
                </p>
              </div>
            </div>

            {/* Right Header Stats & Follow CTA */}
            <div className="flex flex-wrap items-center gap-4 sm:gap-6 border-t md:border-t-0 pt-4 md:pt-0 border-white/[0.06]">
              {/* Followers counter button */}
              <button
                type="button"
                onClick={() => setModalTab('followers')}
                className="text-left hover:opacity-85 transition-opacity cursor-pointer group"
                title="Ver lista de seguidores"
              >
                <span className="block text-xs text-[#94A3B8] group-hover:text-[#A78BFA] transition-colors">
                  Seguidores
                </span>
                <span className="font-mono text-xl font-semibold text-white group-hover:text-[#A78BFA] transition-colors tabular-nums">
                  {followersCount}
                </span>
              </button>

              {/* Following counter button */}
              <button
                type="button"
                onClick={() => setModalTab('following')}
                className="text-left hover:opacity-85 transition-opacity cursor-pointer group"
                title="Ver lista de personas que sigue"
              >
                <span className="block text-xs text-[#94A3B8] group-hover:text-[#A78BFA] transition-colors">
                  Siguiendo
                </span>
                <span className="font-mono text-xl font-semibold text-white group-hover:text-[#A78BFA] transition-colors tabular-nums">
                  {followingCount}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const el = document.getElementById('vendor-catalog');
                  el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className="text-left hover:opacity-85 transition-opacity cursor-pointer group"
                title="Explorar catálogo del productor"
              >
                <span className="block text-xs text-[#94A3B8] group-hover:text-[#60A5FA] transition-colors">
                  Productos
                </span>
                <span className="font-mono text-xl font-semibold text-white group-hover:text-[#60A5FA] transition-colors tabular-nums">
                  {vendorProducts.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setLicensesModalOpen(true)}
                className="text-left hover:opacity-85 transition-opacity cursor-pointer group"
                title="Ver detalle de licencias y ventas"
              >
                <span className="block text-xs text-[#94A3B8] group-hover:text-[#A78BFA] transition-colors">
                  Ventas
                </span>
                <span className="font-mono text-xl font-semibold text-white group-hover:text-[#A78BFA] transition-colors tabular-nums">
                  {totalSales}
                </span>
              </button>

              {/* Follow & Message buttons */}
              {!isSelf && (
                <div className="w-full sm:w-auto pt-2 sm:pt-0 flex items-center gap-2">
                  <button
                    type="button"
                    disabled={followLoading}
                    onClick={() => handleToggleFollow()}
                    className={`flex-1 sm:flex-initial inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-xs font-semibold tracking-wide transition-all cursor-pointer shadow-md ${
                      isFollowing
                        ? 'border border-white/20 bg-[#161626] text-[#CBD5E1] hover:border-rose-500/50 hover:bg-rose-500/10 hover:text-rose-200'
                        : 'bg-[#7C3AED] text-white hover:bg-[#6D28D9] hover:shadow-[0_0_15px_rgba(124,58,237,0.4)]'
                    }`}
                  >
                    {followLoading ? (
                      <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
                    ) : isFollowing ? (
                      <>
                        <UserCheck className="h-4 w-4 text-[#A78BFA]" aria-hidden="true" />
                        <span>Siguiendo</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="h-4 w-4" aria-hidden="true" />
                        <span>Seguir</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!currentUser) {
                        if (onOpenAuth) onOpenAuth();
                        return;
                      }
                      if (onOpenChat) {
                        onOpenChat({
                          id: vendor.userId,
                          name: vendor.producerName,
                          alias: vendor.producerName,
                          avatar: vendor.avatarUrl,
                          role: 'vendedor',
                          isOwnerAccount: vendor.isOwnerAccount,
                          manualBadgeTier: vendor.manualBadgeTier,
                          planTier: vendor.planTier,
                        });
                      }
                    }}
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#161624] px-4 text-xs font-semibold text-white hover:border-[#7C3AED] hover:bg-[#1C1A2E] cursor-pointer"
                  >
                    <MessageSquare className="h-4 w-4 text-[#7C3AED]" aria-hidden="true" />
                    <span>Mensaje</span>
                  </button>
                  {!vendor.isOwnerAccount && vendor.userId !== 'usr-owner' && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!currentUser) {
                          onOpenAuth?.();
                          return;
                        }
                        setReportModalOpen(true);
                      }}
                      className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/20 cursor-pointer"
                    >
                      <Flag className="h-3.5 w-3.5 text-rose-300" aria-hidden="true" />
                      <span>Reportar usuario</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Bio & Social Links */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-4 border-t border-white/[0.06]">
            <div className="lg:col-span-7 space-y-2">
              <h2 className="text-xs font-medium text-[#94A3B8]">Biografía artística</h2>
              <p className="text-sm leading-relaxed text-[#E2E8F0]">
                {vendor.bio ||
                  'Este productor aún no ha agregado una biografía detallada en su perfil.'}
              </p>
            </div>

            <div className="lg:col-span-5 space-y-4">
              <div className="space-y-2">
                <h2 className="text-xs font-medium text-[#94A3B8]">Redes sociales</h2>
                <SocialLinksBar
                  links={vendor.socialLinks}
                  emptyMessage="El productor aún no ha publicado enlaces a sus redes sociales."
                />
              </div>

              {vendor.showPublicContact &&
                (vendor.publicContactEmail || vendor.publicContactPhone) && (
                  <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
                    <h2 className="text-xs font-medium text-[#94A3B8]">
                      Contacto directo del productor
                    </h2>
                    {vendor.publicContactEmail && (
                      <p className="flex items-center gap-2 text-xs text-[#E2E8F0]">
                        <Mail className="h-3.5 w-3.5 text-[#60A5FA]" aria-hidden="true" />
                        <span>{vendor.publicContactEmail}</span>
                      </p>
                    )}
                    {vendor.publicContactPhone && (
                      <p className="flex items-center gap-2 font-mono text-xs text-[#E2E8F0] tabular-nums">
                        <Phone className="h-3.5 w-3.5 text-[#8B5CF6]" aria-hidden="true" />
                        <span>{vendor.publicContactPhone}</span>
                      </p>
                    )}
                  </div>
                )}
            </div>
          </div>
        </div>
      </div>

      {/* Vendor Catalog */}
      <div id="vendor-catalog" className="space-y-6 scroll-mt-24">
        <h2 className="font-display text-2xl font-semibold text-white">
          Catálogo y servicios de {vendor.producerName}
        </h2>

        {vendorProducts.length === 0 ? (
          <div className="rounded-xl border border-white/[0.08] bg-[#111118] p-10 text-center text-sm text-[#94A3B8]">
            Este productor aún no tiene lanzamientos públicos aprobados.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {vendorProducts.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                isPlaying={playingProductId === product.id && isAudioPlaying}
                onTogglePlay={onTogglePlay}
                onAddToCart={onAddToCart}
                onSelectProduct={onSelectProduct}
                isInCart={cartProductIds.has(product.id)}
              />
            ))}
          </div>
        )}
      </div>

      {/* Vendor Feed / Reels & Audio Demos */}
      <AuthorFeedList
        authorUserId={vendor.userId}
        authorAlias={vendor.producerName}
        currentUser={currentUser}
        language={language}
        activeMediaPostId={activeMediaPostId}
        onMediaPlayStart={onMediaPlayStart}
        onStopCatalogAudio={onStopCatalogAudio}
        onOpenAuth={onOpenAuth}
        onSelectAuthor={(uid, vid, isOwnerFlag) => {
          if (onSelectProfile) onSelectProfile(vid, isOwnerFlag, uid);
        }}
        onToast={onToast}
      />

      {/* Followers & Following List Modal */}
      {modalTab && (
        <FollowListModal
          isOpen={true}
          onClose={() => setModalTab(null)}
          initialTab={modalTab}
          profileName={vendor.producerName}
          followers={followersList}
          following={followingList}
          currentUserId={currentUser?.id}
          onToggleFollow={handleToggleFollow}
          onSelectProfile={onSelectProfile}
          onRequireAuth={onOpenAuth}
          onOpenChat={onOpenChat}
        />
      )}

      {/* Interactive Licenses & Sales Modal */}
      {licensesModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
        >
          <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-white/10 bg-[#111119] shadow-2xl flex flex-col max-h-[85vh]">
            <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#141422] px-5 py-4">
              <div className="flex items-center gap-2.5">
                <Award className="h-5 w-5 text-[#A78BFA]" aria-hidden="true" />
                <div>
                  <h2 className="font-display text-base font-semibold text-white">
                    Lanzamientos y Licencias de {vendor.producerName}
                  </h2>
                  <p className="text-xs text-[#94A3B8]">
                    {vendorProducts.length} lanzamientos · {totalSales} ventas / licencias
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLicensesModalOpen(false)}
                className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-white/[0.06] hover:text-white cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {vendorProducts.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#94A3B8]">
                  Aún no hay lanzamientos públicos registrados.
                </p>
              ) : (
                vendorProducts.map((prod) => (
                  <div
                    key={prod.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#151522] p-3.5 hover:border-[#7C3AED]/50 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-12 w-12 rounded-lg bg-[#1A1A28] overflow-hidden shrink-0 flex items-center justify-center border border-white/10">
                        {prod.coverUrl ? (
                          <img
                            src={prod.coverUrl}
                            alt={prod.title}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <Disc3 className="h-5 w-5 text-[#A78BFA]" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-white">{prod.title}</p>
                        <p className="truncate text-xs text-[#94A3B8]">
                          {prod.category} · {prod.genre}
                        </p>
                        <p className="inline-flex items-center gap-1.5 text-[11px] text-[#60A5FA] pt-0.5">
                          <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span className="truncate">{prod.deliverables.join(' · ')}</span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <p className="font-mono text-xs font-semibold text-white tabular-nums">
                          {formatMoney(prod.price, prod.currency)}
                        </p>
                        <p className="text-[11px] text-[#A78BFA] font-mono tabular-nums">
                          {prod.salesCount} licencias
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setLicensesModalOpen(false);
                          onSelectProduct(prod);
                        }}
                        className="h-8 rounded-lg bg-[#7C3AED] px-3 text-xs font-medium text-white hover:bg-[#6D28D9] cursor-pointer"
                      >
                        Ver licencia
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {currentUser?.role === 'OWNER' && !vendor.isOwnerAccount && (
        <BadgeManagerModal
          isOpen={badgeModalOpen}
          onClose={() => setBadgeModalOpen(false)}
          targetUser={{
            userId: vendor.userId,
            name: vendor.producerName,
            artistAlias: vendor.producerName,
            avatarUrl: vendor.avatarUrl,
            role: 'vendedor',
            planTier: vendor.planTier,
            manualBadgeTier: vendor.manualBadgeTier,
            isOwnerAccount: vendor.isOwnerAccount,
          }}
          onSaved={async () => {
            if (onMarketplaceRefresh) {
              await onMarketplaceRefresh();
            }
            setBadgeNotice(
              `Insignia de verificación actualizada para ${vendor.producerName}.`
            );
            window.setTimeout(() => setBadgeNotice(null), 4000);
          }}
        />
      )}

      {!vendor.isOwnerAccount && vendor.userId !== 'usr-owner' && (
        <ReportUserModal
          isOpen={reportModalOpen}
          onClose={() => setReportModalOpen(false)}
          targetUser={{
            id: vendor.userId,
            name: vendor.producerName,
            alias: vendor.producerName,
            avatarUrl: vendor.avatarUrl,
            role: 'vendedor',
          }}
          currentUser={currentUser}
          onRequireAuth={onOpenAuth}
          onSubmitted={(msg) => onToast?.(msg)}
        />
      )}
    </section>
  );
};
