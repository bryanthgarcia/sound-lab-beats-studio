import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Calendar,
  Flag,
  MapPin,
  MessageSquare,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import type { LanguageCode, PublicUserProfile, UserAccount } from '../types';
import { apiFetch } from '../utils/api';
import { ArtistBadge } from './ArtistBadge';
import { AuthorFeedList } from './AuthorFeedList';
import { BadgeManagerModal } from './BadgeManagerModal';
import { FollowListModal } from './FollowListModal';
import { ReportUserModal } from './ReportUserModal';

interface UserPublicProfileProps {
  userId: string;
  currentUser?: UserAccount | null;
  onBack: () => void;
  onBackToAdmin?: () => void;
  backButtonLabel?: string;
  language?: LanguageCode;
  activeMediaPostId?: string | null;
  onMediaPlayStart?: (postId: string) => void;
  onStopCatalogAudio?: () => void;
  onToast?: (msg: string) => void;
  onOpenAuth?: () => void;
  onSelectProfile?: (targetId?: string, isOwner?: boolean, userId?: string) => void;
  onMarketplaceRefresh?: () => Promise<void> | void;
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

export const UserPublicProfile: React.FC<UserPublicProfileProps> = ({
  userId,
  currentUser,
  onBack,
  onBackToAdmin,
  backButtonLabel,
  language = 'es',
  activeMediaPostId = null,
  onMediaPlayStart,
  onStopCatalogAudio,
  onToast,
  onOpenAuth,
  onSelectProfile,
  onMarketplaceRefresh,
  onOpenChat,
}) => {
  const [profile, setProfile] = useState<PublicUserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [followLoading, setFollowLoading] = useState(false);
  const [modalTab, setModalTab] = useState<'followers' | 'following' | null>(null);
  const [badgeModalOpen, setBadgeModalOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [badgeNotice, setBadgeNotice] = useState<string | null>(null);

  const loadProfile = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ profile: PublicUserProfile }>(
        `/api/users/${encodeURIComponent(userId)}/public-profile`
      );
      setProfile(res.profile);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo cargar el perfil público.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, [userId, currentUser?.id]);

  const handleToggleFollow = async (targetUserId?: string, targetVendorId?: string) => {
    if (!currentUser) {
      if (onOpenAuth) onOpenAuth();
      return;
    }
    const targetKey = targetVendorId || targetUserId || userId;
    setFollowLoading(true);
    try {
      const res = await apiFetch<{
        isFollowing: boolean;
        followersCount: number;
        followingCount: number;
        followers: PublicUserProfile['followStats']['followers'];
        following: PublicUserProfile['followStats']['following'];
      }>(`/api/follow/${encodeURIComponent(targetKey)}`, {
        method: 'POST',
      });

      if (targetKey === userId || targetKey === profile?.vendorId) {
        setProfile((prev) =>
          prev
            ? {
                ...prev,
                followStats: {
                  followersCount: res.followersCount,
                  followingCount: res.followingCount,
                  followers: res.followers || [],
                  following: res.following || [],
                  isFollowing: res.isFollowing,
                },
              }
            : prev
        );
      }
      return res.isFollowing;
    } catch (err) {
      console.error('Error toggling follow:', err);
    } finally {
      setFollowLoading(false);
    }
  };

  if (loading) {
    return (
      <section className="mx-auto max-w-5xl px-4 sm:px-6 py-12">
        <div className="rounded-2xl border border-white/[0.08] bg-[#111118] p-12 text-center text-sm text-[#94A3B8]">
          Cargando perfil público...
        </div>
      </section>
    );
  }

  if (errorMsg || !profile) {
    return (
      <section className="mx-auto max-w-5xl px-4 sm:px-6 py-12 space-y-6">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs font-medium text-[#94A3B8] hover:text-white cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Volver</span>
        </button>
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-8 text-center text-sm text-rose-200">
          {errorMsg || 'Perfil no disponible.'}
        </div>
      </section>
    );
  }

  const isSelf = currentUser?.id === profile.id;
  const stats = profile.followStats;
  const isFollowing = Boolean(stats?.isFollowing);

  const accountRoleLabel =
    profile.role === 'OWNER'
      ? 'Cuenta de propietario · Sound Lab Beats'
      : profile.role === 'admin'
      ? 'Cuenta de administrador · Sound Lab Beats'
      : profile.vendorId || profile.role === 'vendedor'
      ? 'Cuenta de vendedor / productor'
      : profile.accountProfileType === 'artista'
      ? 'Cuenta de artista'
      : 'Cuenta de comprador';

  return (
    <section className="mx-auto max-w-5xl px-4 sm:px-6 py-8 sm:py-12 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToAdmin || onBack}
          className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#141420] px-3.5 py-2 text-xs font-medium text-[#CBD5E1] hover:border-[#7C3AED] hover:text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>
            {backButtonLabel ||
              (onBackToAdmin ? 'Volver a Todos los usuarios' : 'Volver')}
          </span>
        </button>

        {currentUser?.role === 'OWNER' && !profile.isOwnerAccount && (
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

      <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#111118]">
        {/* Studio cover or gradient banner */}
        <div className="relative h-36 sm:h-48 w-full bg-gradient-to-r from-[#1A1230] via-[#13192D] to-[#111118]">
          {profile.coverUrl ? (
            <img
              src={profile.coverUrl}
              alt={`Portada de ${profile.artistAlias || profile.name}`}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_25%_35%,rgba(124,58,237,0.28),transparent_60%)]" />
          )}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#111118] via-[#111118]/35 to-transparent"
          />
        </div>

        <div className="p-6 sm:p-8 -mt-12 relative z-10 space-y-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            {/* Avatar & Identity */}
            <div className="flex flex-col sm:flex-row sm:items-end gap-5">
              <div className="h-24 w-24 rounded-2xl border-2 border-[#7C3AED] bg-[#141422] overflow-hidden shadow-xl shrink-0">
                {profile.avatarUrl ? (
                  <img
                    src={profile.avatarUrl}
                    alt={profile.artistAlias}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center font-display text-2xl font-semibold text-white">
                    {(profile.artistAlias || profile.name).slice(0, 2).toUpperCase()}
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[#60A5FA]">{accountRoleLabel}</p>
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
                    {profile.artistAlias || profile.name}
                  </h1>
                  <ArtistBadge
                    isOwnerAccount={profile.isOwnerAccount}
                    role={profile.role}
                    planTier={profile.planTier}
                    manualBadgeTier={profile.manualBadgeTier}
                    size="md"
                    showLabel={true}
                  />
                </div>
                <p className="text-sm text-[#CBD5E1]">{profile.name}</p>
                <div className="flex flex-wrap items-center gap-3 text-xs text-[#94A3B8]">
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-[#8B5CF6]" aria-hidden="true" />
                    <span>
                      {profile.city}, {profile.country}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 text-[#60A5FA]" aria-hidden="true" />
                    <span>Miembro desde {profile.joinedAt}</span>
                  </span>
                </div>
              </div>
            </div>

            {/* Social Stats & Action Buttons */}
            <div className="flex flex-wrap items-center gap-5 border-t md:border-t-0 pt-4 md:pt-0 border-white/[0.06]">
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
                  {stats?.followersCount || 0}
                </span>
              </button>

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
                  {stats?.followingCount || 0}
                </span>
              </button>

              {!isSelf && (
                <div className="w-full sm:w-auto flex items-center gap-2 pt-2 sm:pt-0">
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
                          id: profile.id,
                          name: profile.name,
                          alias: profile.artistAlias || profile.name,
                          avatar: profile.avatarUrl,
                          role: profile.role,
                          isOwnerAccount: profile.isOwnerAccount,
                          manualBadgeTier: profile.manualBadgeTier,
                          planTier: profile.planTier,
                        });
                      }
                    }}
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#161624] px-4 text-xs font-semibold text-white hover:border-[#7C3AED] hover:bg-[#1C1A2E] cursor-pointer"
                  >
                    <MessageSquare className="h-4 w-4 text-[#7C3AED]" aria-hidden="true" />
                    <span>Mensaje</span>
                  </button>

                  {!profile.isOwnerAccount && profile.role !== 'OWNER' && (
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

          {(profile.specialty || profile.bio) && (
            <div className="rounded-xl border border-white/[0.06] bg-[#0D0D14] p-4 space-y-2">
              {profile.specialty && (
                <p className="text-xs font-medium text-[#60A5FA]">{profile.specialty}</p>
              )}
              {profile.bio && (
                <p className="text-sm text-[#E2E8F0] leading-relaxed">{profile.bio}</p>
              )}
            </div>
          )}

          {/* Owner / Admin Inspection Summary */}
          {(currentUser?.role === 'OWNER' || currentUser?.role === 'admin') && (
            <div className="rounded-xl border border-[#7C3AED]/30 bg-[#141322] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-[#A78BFA]" aria-hidden="true" />
                  <h2 className="text-xs font-semibold text-white">
                    Ficha de inspección administrativa
                  </h2>
                </div>
                <span className="font-mono text-[11px] text-[#94A3B8]">
                  Reportes recibidos: {profile.reportsReceivedCount ?? 0} ({profile.pendingReportsCount ?? 0} activos)
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div className="rounded-lg border border-white/[0.06] bg-[#0D0D14] p-2.5">
                  <span className="block text-[10px] text-[#64748B]">Correo autorizado</span>
                  <span className="font-mono text-[#E2E8F0] break-all">
                    {profile.email || 'Protegido'}
                  </span>
                </div>
                <div className="rounded-lg border border-white/[0.06] bg-[#0D0D14] p-2.5">
                  <span className="block text-[10px] text-[#64748B]">Verificaciones</span>
                  <span className="text-[#CBD5E1]">
                    Correo: {profile.emailVerified ? 'Sí' : 'Pendiente'} · Tel:{' '}
                    {profile.phoneVerified ? 'Sí' : 'No'} · ID:{' '}
                    {profile.identityVerificationStatus || 'no_verificado'}
                  </span>
                </div>
                <div className="rounded-lg border border-white/[0.06] bg-[#0D0D14] p-2.5">
                  <span className="block text-[10px] text-[#64748B]">Estado de cuenta</span>
                  <span
                    className={
                      profile.userStatus === 'activo'
                        ? 'font-medium text-emerald-400'
                        : 'font-medium text-rose-400'
                    }
                  >
                    {profile.userStatus || 'activo'}
                    {profile.warningsCount ? ` · ${profile.warningsCount} advertencia(s)` : ''}
                  </span>
                </div>
                <div className="rounded-lg border border-white/[0.06] bg-[#0D0D14] p-2.5">
                  <span className="block text-[10px] text-[#64748B]">Restricciones activas</span>
                  <span className="text-[#CBD5E1]">
                    {profile.restrictedFeatures && profile.restrictedFeatures.length > 0
                      ? profile.restrictedFeatures.join(', ')
                      : 'Sin restricciones'}
                  </span>
                </div>
              </div>

              {profile.sanctions && profile.sanctions.length > 0 && (
                <div className="space-y-1.5 pt-1 border-t border-white/[0.06]">
                  <p className="text-[11px] font-medium text-[#CBD5E1]">
                    Historial de sanciones recientes
                  </p>
                  <div className="space-y-1 max-h-32 overflow-y-auto">
                    {profile.sanctions.slice(0, 5).map((s) => (
                      <p key={s.id} className="text-[11px] text-[#94A3B8]">
                        <span className="font-mono text-[#A78BFA]">{s.createdAt.slice(0, 10)}</span> ·{' '}
                        <span className="text-white">{s.type}</span> — {s.reason}
                      </p>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="rounded-xl border border-white/[0.06] bg-[#0D0D14] p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <ShieldCheck className="h-5 w-5 text-[#60A5FA] shrink-0" aria-hidden="true" />
              <div className="text-xs text-[#CBD5E1]">
                <p className="font-medium text-white">
                  Perfil público en Sound Lab Beats
                  {profile.userStatus && (
                    <span
                      className={`ml-2 font-mono text-[11px] ${
                        profile.userStatus === 'activo'
                          ? 'text-emerald-400'
                          : 'text-rose-400'
                      }`}
                    >
                      ({profile.userStatus})
                    </span>
                  )}
                </p>
                <p className="text-[#94A3B8]">
                  Puedes seguir a este usuario, ver su comunidad de seguidores y comunicarte por mensaje privado seguro.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {currentUser?.role === 'OWNER' && !profile.isOwnerAccount && (
                <button
                  type="button"
                  onClick={() => setBadgeModalOpen(true)}
                  className="h-9 inline-flex items-center gap-1.5 rounded-lg border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-3.5 text-xs font-medium text-[#FDE68A] hover:bg-[#F59E0B]/20 cursor-pointer whitespace-nowrap"
                >
                  <Award className="h-3.5 w-3.5 text-[#F59E0B]" aria-hidden="true" />
                  <span>Verificar usuario</span>
                </button>
              )}
              {profile.vendorId && onSelectProfile && (
                <button
                  type="button"
                  onClick={() => onSelectProfile(profile.vendorId, profile.isOwnerAccount, profile.id)}
                  className="h-9 rounded-lg border border-[#7C3AED]/40 bg-[#7C3AED]/15 px-3.5 text-xs font-medium text-[#C4B5FD] hover:bg-[#7C3AED]/25 cursor-pointer whitespace-nowrap"
                >
                  Ver tienda de productor
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* User Feed / Reels & Audio Demos */}
      <AuthorFeedList
        authorUserId={profile.id}
        authorAlias={profile.artistAlias || profile.name}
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

      {modalTab && (
        <FollowListModal
          isOpen={true}
          onClose={() => setModalTab(null)}
          initialTab={modalTab}
          profileName={profile.artistAlias || profile.name}
          followers={stats?.followers || []}
          following={stats?.following || []}
          currentUserId={currentUser?.id}
          onToggleFollow={handleToggleFollow}
          onSelectProfile={onSelectProfile}
          onRequireAuth={onOpenAuth}
          onOpenChat={onOpenChat}
        />
      )}

      {currentUser?.role === 'OWNER' && !profile.isOwnerAccount && (
        <BadgeManagerModal
          isOpen={badgeModalOpen}
          onClose={() => setBadgeModalOpen(false)}
          targetUser={{
            userId: profile.id,
            name: profile.name,
            artistAlias: profile.artistAlias,
            avatarUrl: profile.avatarUrl,
            role: profile.role,
            planTier: profile.planTier,
            manualBadgeTier: profile.manualBadgeTier,
            isOwnerAccount: profile.isOwnerAccount,
          }}
          onSaved={async () => {
            await loadProfile();
            if (onMarketplaceRefresh) {
              await onMarketplaceRefresh();
            }
            setBadgeNotice(
              `Insignia de verificación actualizada para ${profile.artistAlias || profile.name}.`
            );
            window.setTimeout(() => setBadgeNotice(null), 4000);
          }}
        />
      )}

      {!profile.isOwnerAccount && profile.role !== 'OWNER' && (
        <ReportUserModal
          isOpen={reportModalOpen}
          onClose={() => setReportModalOpen(false)}
          targetUser={{
            id: profile.id,
            name: profile.name,
            alias: profile.artistAlias || profile.name,
            avatarUrl: profile.avatarUrl,
            role: profile.role,
          }}
          currentUser={currentUser}
          onRequireAuth={onOpenAuth}
          onSubmitted={(msg) => onToast?.(msg)}
        />
      )}
    </section>
  );
};
