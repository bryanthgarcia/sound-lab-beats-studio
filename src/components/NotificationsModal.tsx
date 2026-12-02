import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  CheckCircle2,
  Flag,
  Heart,
  MessageCircle,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import type { LanguageCode, UserNotification } from '../types';
import { apiFetch } from '../utils/api';
import { getTranslations } from '../utils/i18n';
import { ArtistBadge } from './ArtistBadge';

interface NotificationsModalProps {
  isOpen: boolean;
  language: LanguageCode;
  onClose: () => void;
  onUnreadCountChange: (count: number) => void;
  onOpenPost: (postId: string) => void;
  onOpenUserProfile: (userId: string, isOwner?: boolean) => void;
  onOpenAdminReports?: (reportId?: string) => void;
  onOpenAccount?: () => void;
}

export const NotificationsModal: React.FC<NotificationsModalProps> = ({
  isOpen,
  language,
  onClose,
  onUnreadCountChange,
  onOpenPost,
  onOpenUserProfile,
  onOpenAdminReports,
  onOpenAccount,
}) => {
  const t = getTranslations(language);
  const [items, setItems] = useState<UserNotification[]>([]);
  const [loading, setLoading] = useState(false);

  const loadNotifications = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        notifications: UserNotification[];
        unreadCount: number;
      }>('/api/notifications');
      setItems(res.notifications || []);
      onUnreadCountChange(res.unreadCount || 0);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadNotifications();
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleMarkAllRead = async () => {
    const res = await apiFetch<{ unreadCount: number }>('/api/notifications/read', {
      method: 'PUT',
      body: JSON.stringify({ all: true }),
    });
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    onUnreadCountChange(res.unreadCount ?? 0);
  };

  const handleClickItem = async (notif: UserNotification) => {
    if (!notif.read) {
      apiFetch<{ unreadCount: number }>('/api/notifications/read', {
        method: 'PUT',
        body: JSON.stringify({ id: notif.id }),
      })
        .then((res) => onUnreadCountChange(res.unreadCount ?? 0))
        .catch(() => {});
      setItems((prev) =>
        prev.map((n) => (n.id === notif.id ? { ...n, read: true } : n))
      );
    }
    onClose();
    if (notif.type === 'new_user_report' && onOpenAdminReports) {
      onOpenAdminReports(notif.reportId);
      return;
    }
    if (
      (notif.type === 'report_received' ||
        notif.type === 'report_update' ||
        notif.type === 'account_warning' ||
        notif.type === 'account_restriction' ||
        notif.type === 'account_reactivated') &&
      onOpenAccount
    ) {
      onOpenAccount();
      return;
    }
    if (notif.postId) {
      onOpenPost(notif.postId);
    } else {
      onOpenUserProfile(notif.actorUserId, notif.isActorOwner);
    }
  };

  const renderDescription = (n: UserNotification) => {
    if (n.message) return n.message;
    if (n.type === 'follow') return 'comenzó a seguir tu cuenta.';
    if (n.type === 'like')
      return `dio Me gusta a tu publicación${n.postTitle ? ` "${n.postTitle}"` : ''}.`;
    if (n.type === 'reply')
      return `respondió tu comentario${
        n.commentExcerpt ? `: "${n.commentExcerpt}"` : '.'
      }`;
    return `comentó en tu publicación${
      n.commentExcerpt ? `: "${n.commentExcerpt}"` : '.'
    }`;
  };

  const renderTypeIcon = (type: UserNotification['type']) => {
    if (type === 'like') return <Heart className="h-3.5 w-3.5 text-rose-400" />;
    if (type === 'follow') return <UserPlus className="h-3.5 w-3.5 text-[#60A5FA]" />;
    if (type === 'new_user_report') return <Flag className="h-3.5 w-3.5 text-rose-400" />;
    if (type === 'report_received' || type === 'report_update')
      return <CheckCircle2 className="h-3.5 w-3.5 text-[#60A5FA]" />;
    if (type === 'account_warning')
      return <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />;
    if (type === 'account_restriction')
      return <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />;
    if (type === 'account_reactivated')
      return <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />;
    return <MessageCircle className="h-3.5 w-3.5 text-[#A78BFA]" />;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-4">
      <div className="w-full max-w-lg max-h-[85vh] flex flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#111119] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 bg-[#151522] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Bell className="h-5 w-5 text-[#A78BFA]" aria-hidden="true" />
            <h2 className="font-display text-base sm:text-lg font-semibold text-white">
              {t.feed.notificationsTitle}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {items.some((i) => !i.read) && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-[#1A1A28] px-2.5 text-[11px] font-medium text-[#CBD5E1] hover:text-white cursor-pointer"
              >
                <CheckCheck className="h-3.5 w-3.5 text-emerald-400" />
                <span>{t.feed.markAllRead}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar notificaciones"
              className="rounded-lg border border-white/15 bg-[#1B1B29] p-1.5 text-white hover:border-[#7C3AED] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-white/[0.06]">
          {loading ? (
            <div className="p-10 text-center text-xs text-[#94A3B8]">
              Cargando notificaciones...
            </div>
          ) : items.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Bell className="mx-auto h-10 w-10 text-[#7C3AED]/30" aria-hidden="true" />
              <p className="text-xs text-[#94A3B8]">{t.feed.notificationsEmpty}</p>
            </div>
          ) : (
            items.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => handleClickItem(n)}
                className={`w-full flex items-start gap-3 p-4 text-left transition-colors cursor-pointer ${
                  n.read ? 'hover:bg-white/[0.03]' : 'bg-[#7C3AED]/10 hover:bg-[#7C3AED]/15'
                }`}
              >
                <div className="relative h-10 w-10 rounded-full overflow-hidden border border-white/10 bg-[#1B1B28] shrink-0 flex items-center justify-center">
                  {n.actorAvatar ? (
                    <img
                      src={n.actorAvatar}
                      alt={n.actorAlias}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="text-xs font-semibold text-[#A78BFA]">
                      {n.actorAlias.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                  <span className="absolute -bottom-0.5 -right-0.5 rounded-full bg-[#111119] p-0.5">
                    {renderTypeIcon(n.type)}
                  </span>
                </div>

                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-semibold text-white">
                      {n.title || n.actorAlias}
                    </span>
                    <ArtistBadge
                      isOwnerAccount={n.isActorOwner}
                      role={n.actorRole}
                      planTier={n.actorPlanTier}
                      manualBadgeTier={n.actorManualBadgeTier}
                      size="xs"
                    />
                    {!n.read && (
                      <span className="h-2 w-2 rounded-full bg-[#7C3AED]" aria-hidden="true" />
                    )}
                  </div>
                  <p className="text-xs text-[#CBD5E1] leading-snug">
                    {renderDescription(n)}
                  </p>
                  <p className="text-[10px] font-mono text-[#64748B]">
                    {new Date(n.createdAt).toLocaleString()}
                  </p>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
