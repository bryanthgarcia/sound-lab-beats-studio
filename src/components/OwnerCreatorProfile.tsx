import React, { useState } from 'react';
import { ArrowLeft, Award, Disc3, ExternalLink, Mail, MessageSquare, Music2, ShieldCheck, UserCheck, UserPlus, X } from 'lucide-react';
import type { FollowStats, LanguageCode, MusicProduct, OwnerCreatorProfile, UserAccount } from '../types';
import { apiFetch } from '../utils/api';
import { formatMoney } from '../utils/formatters';
import { ArtistBadge } from './ArtistBadge';
import { AuthorFeedList } from './AuthorFeedList';
import { FollowListModal } from './FollowListModal';
import { ProductCard } from './ProductCard';
import { SocialLinksBar } from './SocialLinksBar';

interface OwnerCreatorProfileProps {
  ownerProfile: OwnerCreatorProfile;
  products: MusicProduct[];
  playingProductId: string | null;
  isAudioPlaying: boolean;
  cartProductIds: Set<string>;
  currentUser?: UserAccount | null;
  initialFollowStats?: FollowStats | null;
  onBack: () => void;
  onBackToAdmin?: () => void;
  backButtonLabel?: string;
  language?: LanguageCode;
  activeMediaPostId?: string | null;
  onMediaPlayStart?: (postId: string) => void;
  onStopCatalogAudio?: () => void;
  onToast?: (msg: string) => void;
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

export const OwnerCreatorProfileView: React.FC<OwnerCreatorProfileProps> = ({
  ownerProfile,
  products,
  playingProductId,
  isAudioPlaying,
  cartProductIds,
  currentUser,
  initialFollowStats,
  onBack,
  onBackToAdmin,
  backButtonLabel,
  language = 'es',
  activeMediaPostId = null,
  onMediaPlayStart,
  onStopCatalogAudio,
  onToast,
  onTogglePlay,
  onAddToCart,
  onSelectProduct,
  onOpenAuth,
  onSelectProfile,
  onOpenChat,
}) => {
  const stats = ownerProfile.followStats || initialFollowStats;
  const [isFollowing, setIsFollowing] = useState<boolean>(Boolean(stats?.isFollowing));
  const [followersCount, setFollowersCount] = useState<number>(stats?.followersCount || 0);
  const [followingCount, setFollowingCount] = useState<number>(stats?.followingCount || 0);
  const [followersList, setFollowersList] = useState(stats?.followers || []);
  const [followingList, setFollowingList] = useState(stats?.following || []);
  const [followLoading, setFollowLoading] = useState(false);

  const [modalTab, setModalTab] = useState<'followers' | 'following' | null>(null);
  const [licensesModalOpen, setLicensesModalOpen] = useState(false);

  React.useEffect(() => {
    if (stats) {
      setIsFollowing(Boolean(stats.isFollowing));
      setFollowersCount(stats.followersCount || 0);
      setFollowingCount(stats.followingCount || 0);
      setFollowersList(stats.followers || []);
      setFollowingList(stats.following || []);
    }
  }, [stats]);

  const ownerProducts = products.filter(
    (p) => p.isOwnerProduct && p.approvalStatus === 'aprobado'
  );
  const totalSales = ownerProducts.reduce((sum, p) => sum + p.salesCount, 0);

  const isOwnerHimself = currentUser?.role === 'OWNER';

  const handleToggleFollow = async (targetUserId?: string, targetVendorId?: string) => {
    if (!currentUser) {
      if (onOpenAuth) onOpenAuth();
      return;
    }

    const targetKey = targetVendorId || targetUserId || 'ven-owner';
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

      if (targetKey === 'ven-owner' || targetKey === 'usr-owner') {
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
      <button
        type="button"
        onClick={onBackToAdmin || onBack}
        className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#141420] px-3.5 py-2 text-xs font-medium text-[#CBD5E1] hover:border-[#7C3AED] hover:text-white transition-colors cursor-pointer"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        <span>
          {backButtonLabel ||
            (onBackToAdmin ? 'Volver al Panel del Propietario' : 'Volver al inicio')}
        </span>
      </button>

      {/* Official Creator Banner */}
      <div className="overflow-hidden rounded-2xl border border-[#7C3AED]/30 bg-[#111118]">
        <div className="relative h-52 sm:h-72 w-full bg-[#151524]">
          {ownerProfile.coverUrl && (
            <img
              src={ownerProfile.coverUrl}
              alt={`Portada oficial de ${ownerProfile.artistName}`}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          )}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#111118] via-[#111118]/45 to-transparent"
          />
        </div>

        <div className="px-6 sm:px-8 pb-8 -mt-14 relative z-10 space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="flex flex-col sm:flex-row sm:items-end gap-5">
              <div className="h-28 w-28 sm:h-32 sm:w-32 rounded-2xl overflow-hidden border-2 border-[#7C3AED] bg-[#161622] shrink-0 shadow-2xl flex items-center justify-center">
                {ownerProfile.avatarUrl ? (
                  <img
                    src={ownerProfile.avatarUrl}
                    alt={ownerProfile.artistName}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center font-display text-3xl font-bold text-white">
                    BG
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[#60A5FA]">
                  Perfil Oficial del Creador y Propietario
                </p>
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
                    {ownerProfile.artistName}
                  </h1>
                  {/* Exclusive Gold Check Badge for Owner */}
                  <ArtistBadge
                    isOwnerAccount={true}
                    role="OWNER"
                    producerName={ownerProfile.artistName}
                    size="lg"
                    showLabel={true}
                  />
                </div>
                <p className="text-sm text-[#CBD5E1]">{ownerProfile.title}</p>
              </div>
            </div>

            {/* Right Stats & Follow Button */}
            <div className="flex flex-wrap items-center gap-4 sm:gap-6 border-t md:border-t-0 pt-4 md:pt-0 border-white/[0.08]">
              {/* Followers button */}
              <button
                type="button"
                onClick={() => setModalTab('followers')}
                className="text-left hover:opacity-85 transition-opacity cursor-pointer group"
                title="Ver lista de seguidores del propietario"
              >
                <span className="block text-xs text-[#94A3B8] group-hover:text-[#F59E0B] transition-colors">
                  Seguidores
                </span>
                <span className="font-mono text-xl font-semibold text-white group-hover:text-[#F59E0B] transition-colors tabular-nums">
                  {followersCount}
                </span>
              </button>

              {/* Following button */}
              <button
                type="button"
                onClick={() => setModalTab('following')}
                className="text-left hover:opacity-85 transition-opacity cursor-pointer group"
                title="Ver lista de personas que sigue el propietario"
              >
                <span className="block text-xs text-[#94A3B8] group-hover:text-[#F59E0B] transition-colors">
                  Siguiendo
                </span>
                <span className="font-mono text-xl font-semibold text-white group-hover:text-[#F59E0B] transition-colors tabular-nums">
                  {followingCount}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const el = document.getElementById('owner-catalog');
                  el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className="text-left hover:opacity-85 transition-opacity cursor-pointer group"
                title="Explorar lanzamientos oficiales del propietario"
              >
                <span className="block text-xs text-[#94A3B8] group-hover:text-[#60A5FA] transition-colors">
                  Lanzamientos
                </span>
                <span className="font-mono text-xl font-semibold text-white group-hover:text-[#60A5FA] transition-colors tabular-nums">
                  {ownerProducts.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setLicensesModalOpen(true)}
                className="text-left hover:opacity-85 transition-opacity cursor-pointer group"
                title="Ver resumen de licencias y entregas oficiales"
              >
                <span className="block text-xs text-[#94A3B8] group-hover:text-[#F59E0B] transition-colors">
                  Licencias
                </span>
                <span className="font-mono text-xl font-semibold text-white group-hover:text-[#F59E0B] transition-colors tabular-nums">
                  {totalSales}
                </span>
              </button>

              {/* Follow & Message buttons for Owner */}
              {!isOwnerHimself && (
                <div className="w-full sm:w-auto pt-2 sm:pt-0 flex items-center gap-2">
                  <button
                    type="button"
                    disabled={followLoading}
                    onClick={() => handleToggleFollow()}
                    className={`flex-1 sm:flex-initial inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-xs font-semibold tracking-wide transition-all cursor-pointer shadow-md ${
                      isFollowing
                        ? 'border border-amber-500/40 bg-[#1F190D] text-[#FDE68A] hover:border-rose-500/50 hover:bg-rose-500/10 hover:text-rose-200'
                        : 'bg-gradient-to-r from-[#D97706] via-[#F59E0B] to-[#D97706] text-black font-bold hover:brightness-110 shadow-[0_0_20px_rgba(245,158,11,0.35)]'
                    }`}
                  >
                    {followLoading ? (
                      <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
                    ) : isFollowing ? (
                      <>
                        <UserCheck className="h-4 w-4" aria-hidden="true" />
                        <span>Siguiendo</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="h-4 w-4" aria-hidden="true" />
                        <span>Seguir al Owner</span>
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
                          id: 'usr-owner',
                          name: ownerProfile.artistName,
                          alias: ownerProfile.artistName,
                          avatar: ownerProfile.avatarUrl,
                          role: 'OWNER',
                          isOwnerAccount: true,
                          manualBadgeTier: 'owner',
                          planTier: 'ENTERPRISE',
                        });
                      }
                    }}
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#161624] px-4 text-xs font-semibold text-white hover:border-[#F59E0B] hover:bg-[#1C1A2E] cursor-pointer"
                  >
                    <MessageSquare className="h-4 w-4 text-[#F59E0B]" aria-hidden="true" />
                    <span>Mensaje</span>
                  </button>
                </div>
              )}

              {ownerProfile.publicContactEmail && (
                <div className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#161622] px-3.5 py-2 text-xs text-[#E2E8F0]">
                  <Mail className="h-3.5 w-3.5 text-[#60A5FA]" aria-hidden="true" />
                  <span>{ownerProfile.publicContactEmail}</span>
                </div>
              )}
            </div>
          </div>

          {/* Presentations */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 pt-6 border-t border-white/[0.08]">
            <div className="space-y-2">
              <h2 className="text-xs font-medium text-[#60A5FA]">Biografía artística</h2>
              <p className="text-sm leading-relaxed text-[#E2E8F0]">
                {ownerProfile.bio ||
                  'Campo configurable por el propietario desde el Panel Administrativo.'}
              </p>
            </div>

            <div className="space-y-2">
              <h2 className="text-xs font-medium text-[#60A5FA]">
                Presentación musical
              </h2>
              <p className="text-sm leading-relaxed text-[#CBD5E1]">
                {ownerProfile.artistPresentation ||
                  'El propietario puede redactar aquí su trayectoria y enfoque sonoro.'}
              </p>
            </div>

            <div className="space-y-2">
              <h2 className="text-xs font-medium text-[#60A5FA]">
                Creador de Sound Lab Beats
              </h2>
              <p className="text-sm leading-relaxed text-[#CBD5E1]">
                {ownerProfile.founderPresentation ||
                  'Espacio dedicado a la visión del propietario y creador de Sound Lab Beats.'}
              </p>
            </div>
          </div>

          {/* Official Socials & Music Projects */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-4 border-t border-white/[0.08]">
            <div className="space-y-3">
              <h2 className="text-xs font-medium text-[#94A3B8]">
                Redes musicales oficiales
              </h2>
              <SocialLinksBar
                links={ownerProfile.socialLinks}
                emptyMessage="El propietario aún no ha configurado sus enlaces de redes musicales."
              />
            </div>

            <div className="space-y-3">
              <h2 className="text-xs font-medium text-[#94A3B8]">
                Canciones y proyectos destacados
              </h2>
              {ownerProfile.projectLinks.length === 0 ? (
                <p className="text-xs text-[#64748B]">
                  El propietario puede agregar enlaces a sus canciones y lanzamientos desde el Panel Administrativo.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2.5">
                  {ownerProfile.projectLinks.map((proj) => (
                    <a
                      key={proj.id}
                      href={proj.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#7C3AED]/40 bg-[#171426] px-3.5 text-xs font-medium text-white hover:border-[#7C3AED] transition-colors"
                    >
                      <Music2 className="h-3.5 w-3.5 text-[#A78BFA]" aria-hidden="true" />
                      <span>{proj.title}</span>
                      <span className="text-[#94A3B8]">({proj.platform})</span>
                      <ExternalLink className="h-3 w-3 text-[#64748B]" aria-hidden="true" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Owner Official Catalog */}
      <div id="owner-catalog" className="space-y-6 scroll-mt-24">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-[#60A5FA]">Lanzamientos del Propietario</p>
            <h2 className="font-display text-2xl font-semibold text-white">
              Productos y servicios de {ownerProfile.artistName}
            </h2>
          </div>
        </div>

        {ownerProducts.length === 0 ? (
          <div className="rounded-xl border border-white/[0.08] bg-[#111118] p-10 text-center text-sm text-[#94A3B8]">
            Aún no hay productos publicados bajo el perfil oficial.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {ownerProducts.map((product) => (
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

      {/* Owner Official Feed / Reels & Audio Demos */}
      <AuthorFeedList
        authorUserId="usr-owner"
        authorAlias={ownerProfile.artistName}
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
          profileName={ownerProfile.artistName}
          followers={followersList}
          following={followingList}
          currentUserId={currentUser?.id}
          onToggleFollow={handleToggleFollow}
          onSelectProfile={onSelectProfile}
          onRequireAuth={onOpenAuth}
          onOpenChat={onOpenChat}
        />
      )}

      {/* Interactive Licenses & Releases Summary Modal */}
      {licensesModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
        >
          <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-white/10 bg-[#111119] shadow-2xl flex flex-col max-h-[85vh]">
            <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#141422] px-5 py-4">
              <div className="flex items-center gap-2.5">
                <Award className="h-5 w-5 text-[#F59E0B]" aria-hidden="true" />
                <div>
                  <h2 className="font-display text-base font-semibold text-white">
                    Lanzamientos y Licencias Oficiales
                  </h2>
                  <p className="text-xs text-[#94A3B8]">
                    {ownerProducts.length} lanzamientos activos · {totalSales} licencias otorgadas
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
              {ownerProducts.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#94A3B8]">
                  Aún no hay lanzamientos con licencias registradas.
                </p>
              ) : (
                ownerProducts.map((prod) => (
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
                        <p className="text-[11px] text-[#F59E0B] font-mono tabular-nums">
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
    </section>
  );
};
