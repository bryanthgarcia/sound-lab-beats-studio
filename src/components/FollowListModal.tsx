import React, { useState } from 'react';
import { Check, MapPin, MessageSquare, Search, UserCheck, UserPlus, X } from 'lucide-react';
import type { FollowRelationItem } from '../types';
import { ArtistBadge } from './ArtistBadge';

interface FollowListModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'followers' | 'following';
  profileName: string;
  followers: FollowRelationItem[];
  following: FollowRelationItem[];
  currentUserId?: string;
  onToggleFollow: (targetUserId: string, targetVendorId?: string) => Promise<boolean | void>;
  onSelectProfile?: (vendorId?: string, isOwner?: boolean, userId?: string) => void;
  onRequireAuth?: () => void;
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

export const FollowListModal: React.FC<FollowListModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'followers',
  profileName,
  followers,
  following,
  currentUserId,
  onToggleFollow,
  onSelectProfile,
  onRequireAuth,
  onOpenChat,
}) => {
  const [activeTab, setActiveTab] = useState<'followers' | 'following'>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [followingStates, setFollowingStates] = useState<Record<string, boolean>>({});
  const [loadingMap, setLoadingMap] = useState<Record<string, boolean>>({});

  // Synchronize initial follow states
  React.useEffect(() => {
    setActiveTab(initialTab);
    setSearchQuery('');
  }, [initialTab, isOpen]);

  if (!isOpen) return null;

  const currentList = activeTab === 'followers' ? followers : following;

  const filteredList = currentList.filter((item) => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      item.producerName.toLowerCase().includes(q) ||
      item.name.toLowerCase().includes(q) ||
      (item.artistAlias && item.artistAlias.toLowerCase().includes(q)) ||
      (item.city && item.city.toLowerCase().includes(q)) ||
      (item.country && item.country.toLowerCase().includes(q))
    );
  });

  const handleFollowClick = async (item: FollowRelationItem) => {
    if (!currentUserId) {
      if (onRequireAuth) onRequireAuth();
      return;
    }
    const targetKey = item.userId || item.id;
    setLoadingMap((prev) => ({ ...prev, [targetKey]: true }));
    try {
      const res = await onToggleFollow(item.userId, item.vendorId);
      if (typeof res === 'boolean') {
        setFollowingStates((prev) => ({ ...prev, [targetKey]: res }));
      } else {
        setFollowingStates((prev) => ({
          ...prev,
          [targetKey]: !(prev[targetKey] ?? Boolean(item.isFollowing)),
        }));
      }
    } finally {
      setLoadingMap((prev) => ({ ...prev, [targetKey]: false }));
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div className="relative w-full max-w-lg overflow-hidden rounded-2xl border border-white/[0.12] bg-[#111119] shadow-2xl flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4 bg-[#141422]">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              Comunidad de {profileName}
            </h2>
            <p className="text-xs text-[#94A3B8]">
              {followers.length} seguidores · {following.length} seguidos
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer"
            aria-label="Cerrar ventana"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-white/[0.08] bg-[#0E0E17]">
          <button
            type="button"
            onClick={() => setActiveTab('followers')}
            className={`flex-1 py-3 text-center text-xs font-semibold tracking-wide transition-colors cursor-pointer border-b-2 ${
              activeTab === 'followers'
                ? 'border-[#7C3AED] text-white bg-[#171728]'
                : 'border-transparent text-[#94A3B8] hover:text-[#E2E8F0] hover:bg-white/[0.02]'
            }`}
          >
            Seguidores ({followers.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('following')}
            className={`flex-1 py-3 text-center text-xs font-semibold tracking-wide transition-colors cursor-pointer border-b-2 ${
              activeTab === 'following'
                ? 'border-[#7C3AED] text-white bg-[#171728]'
                : 'border-transparent text-[#94A3B8] hover:text-[#E2E8F0] hover:bg-white/[0.02]'
            }`}
          >
            Siguiendo ({following.length})
          </button>
        </div>

        {/* Search inside list */}
        <div className="p-3 border-b border-white/[0.06] bg-[#111119]">
          <div className="relative">
            <Search
              className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#64748B]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Buscar en ${activeTab === 'followers' ? 'seguidores' : 'seguidos'}...`}
              className="w-full h-9 rounded-lg border border-white/[0.08] bg-[#171724] pl-9 pr-3 text-xs text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none"
            />
          </div>
        </div>

        {/* List Body */}
        <div className="flex-1 overflow-y-auto divide-y divide-white/[0.04] p-3 space-y-1">
          {filteredList.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#94A3B8]">
              {searchQuery ? (
                <p>No se encontraron usuarios que coincidan con &ldquo;{searchQuery}&rdquo;.</p>
              ) : activeTab === 'followers' ? (
                <p>Aún no tiene seguidores registrados en su perfil.</p>
              ) : (
                <p>Aún no sigue a ningún usuario en la plataforma.</p>
              )}
            </div>
          ) : (
            filteredList.map((item) => {
              const isSelf = currentUserId === item.userId;
              const targetKey = item.userId || item.id;
              const isFollowing = followingStates[targetKey] ?? Boolean(item.isFollowing);
              const isLoading = Boolean(loadingMap[targetKey]);

              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 p-2.5 rounded-xl hover:bg-white/[0.03] transition-colors"
                >
                  <div
                    className={`flex items-center gap-3 min-w-0 ${
                      onSelectProfile ? 'cursor-pointer' : ''
                    }`}
                    onClick={() => {
                      if (onSelectProfile) {
                        onClose();
                        onSelectProfile(item.vendorId, item.isOwnerAccount, item.userId);
                      }
                    }}
                  >
                    <div className="h-11 w-11 rounded-xl overflow-hidden border border-[#7C3AED]/40 bg-[#161624] shrink-0 shadow-sm flex items-center justify-center">
                      {item.avatarUrl ? (
                        <img
                          src={item.avatarUrl}
                          alt={item.producerName}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="font-display text-xs font-bold text-white">
                          {(item.producerName || item.name).slice(0, 2).toUpperCase()}
                        </span>
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="truncate font-display text-sm font-semibold text-white hover:text-[#A78BFA] transition-colors">
                          {item.producerName}
                        </span>
                        <ArtistBadge
                          isOwnerAccount={item.isOwnerAccount}
                          role={item.role}
                          planTier={item.planTier}
                          manualBadgeTier={item.manualBadgeTier}
                          producerName={item.producerName}
                          size="sm"
                        />
                      </div>

                      <p className="truncate text-xs text-[#94A3B8]">
                        @{item.artistAlias || item.name}
                        {item.specialty && (
                          <span className="text-[#60A5FA]"> · {item.specialty}</span>
                        )}
                      </p>

                      <p className="flex items-center gap-1 text-[11px] text-[#64748B]">
                        <MapPin className="h-3 w-3 text-[#7C3AED]" aria-hidden="true" />
                        <span>
                          {item.city}, {item.country}
                        </span>
                      </p>
                    </div>
                  </div>

                  {/* Action buttons */}
                  <div className="flex items-center gap-2">
                    {!isSelf && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!currentUserId && onRequireAuth) {
                            onRequireAuth();
                            return;
                          }
                          if (onOpenChat) {
                            onOpenChat({
                              id: item.userId,
                              name: item.name,
                              alias: item.artistAlias || item.name,
                              avatar: item.avatarUrl,
                              role: item.role,
                              isOwnerAccount: item.isOwnerAccount,
                              manualBadgeTier: item.manualBadgeTier,
                              planTier: item.planTier,
                            });
                            onClose();
                          }
                        }}
                        title="Enviar mensaje privado"
                        className="inline-flex items-center justify-center rounded-lg border border-white/10 bg-[#161622] p-2 text-[#CBD5E1] hover:text-white hover:border-[#7C3AED] cursor-pointer transition-colors"
                      >
                        <MessageSquare className="h-4 w-4 text-[#7C3AED]" aria-hidden="true" />
                      </button>
                    )}

                    {isSelf ? (
                      <span className="inline-flex items-center rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-[#94A3B8]">
                        Tú
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={isLoading}
                        onClick={() => handleFollowClick(item)}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                          isFollowing
                            ? 'border border-white/15 bg-[#171726] text-[#CBD5E1] hover:border-rose-500/50 hover:bg-rose-500/10 hover:text-rose-300'
                            : 'bg-[#7C3AED] text-white hover:bg-[#6D28D9] shadow-sm'
                        }`}
                      >
                        {isLoading ? (
                          <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent" />
                        ) : isFollowing ? (
                          <>
                            <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Siguiendo</span>
                          </>
                        ) : (
                          <>
                            <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Seguir</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
