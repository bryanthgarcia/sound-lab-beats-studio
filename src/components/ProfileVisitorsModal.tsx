import React, { useEffect, useState } from 'react';
import { Eye, Footprints, Shield, User, X, Loader2, Sparkles, ExternalLink } from 'lucide-react';
import type { ProfileVisit, UserAccount } from '../types';
import { apiFetch } from '../utils/api';
import { ArtistBadge } from './ArtistBadge';

interface ProfileVisitorsModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: UserAccount | null;
  onSelectAuthor?: (authorUserId: string, vendorId?: string, isOwner?: boolean) => void;
  onOpenAuth?: () => void;
}

function formatRelativeTime(dateStr: string): string {
  try {
    const diffMs = Date.now() - new Date(dateStr).getTime();
    const diffSec = Math.floor(diffMs / 1000);
    if (diffSec < 60) return 'Hace un momento';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `Hace ${diffMin} min`;
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24) return `Hace ${diffHours} h`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays === 1) return 'Ayer';
    if (diffDays < 30) return `Hace ${diffDays} días`;
    return new Date(dateStr).toLocaleDateString('es-ES', { month: 'short', day: 'numeric' });
  } catch {
    return 'Recientemente';
  }
}

export const ProfileVisitorsModal: React.FC<ProfileVisitorsModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onSelectAuthor,
  onOpenAuth,
}) => {
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(true);
  const [visits, setVisits] = useState<ProfileVisit[]>([]);
  const [totalVisits, setTotalVisits] = useState(0);
  const [toggleBusy, setToggleBusy] = useState(false);

  const fetchVisits = async () => {
    if (!currentUser) return;
    setLoading(true);
    try {
      const res = await apiFetch<{
        enabled: boolean;
        visits: ProfileVisit[];
        totalVisits: number;
      }>('/api/profile/visits');
      setEnabled(res.enabled);
      setVisits(res.visits || []);
      setTotalVisits(res.totalVisits || 0);
    } catch {
      // quiet
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && currentUser) {
      fetchVisits();
    }
  }, [isOpen, currentUser?.id]);

  const handleToggleSetting = async () => {
    if (!currentUser || toggleBusy) return;
    const nextState = !enabled;
    setToggleBusy(true);
    try {
      await apiFetch('/api/profile/visits/settings', {
        method: 'PUT',
        body: JSON.stringify({ enabled: nextState }),
      });
      setEnabled(nextState);
      if (nextState) {
        fetchVisits();
      } else {
        setVisits([]);
      }
    } finally {
      setToggleBusy(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
      <div
        className="relative w-full max-w-lg overflow-hidden rounded-2xl border border-white/10 bg-[#0F0F16] text-white shadow-2xl flex flex-col max-h-[85vh] animate-in fade-in zoom-in-95 duration-200"
        role="dialog"
        aria-modal="true"
        aria-labelledby="visitors-modal-title"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4 bg-[#141420]">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#7C3AED]/20 text-[#A78BFA] border border-[#7C3AED]/40">
              <Footprints className="h-5 w-5" />
            </div>
            <div>
              <h2 id="visitors-modal-title" className="font-display text-base font-semibold text-white flex items-center gap-2">
                Historial de visitas al perfil
              </h2>
              <p className="text-xs text-[#94A3B8]">
                {enabled
                  ? `${visits.length} visitantes mutuos registrados`
                  : 'Función desactivada'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[#94A3B8] hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mutual Privacy Settings Banner */}
        <div className="border-b border-white/[0.08] bg-[#161622] px-5 py-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="space-y-0.5">
              <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                <Shield className="h-3.5 w-3.5 text-[#A78BFA]" />
                Privacidad del historial (Consentimiento mutuo)
              </span>
              <p className="text-[11px] text-[#94A3B8] leading-relaxed">
                Solo quienes tengan activa esta función podrán verse mutuamente en sus historiales.
              </p>
            </div>
            <button
              type="button"
              disabled={toggleBusy}
              onClick={handleToggleSetting}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                enabled ? 'bg-[#7C3AED]' : 'bg-white/20'
              }`}
              role="switch"
              aria-checked={enabled}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                  enabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>

        {/* Content list */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
          {!currentUser ? (
            <div className="py-12 text-center space-y-3">
              <User className="mx-auto h-10 w-10 text-white/30" />
              <p className="text-sm text-white font-medium">Inicia sesión para ver quién visita tu perfil</p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  if (onOpenAuth) onOpenAuth();
                }}
                className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#7C3AED] px-4 text-xs font-semibold text-white hover:bg-[#6D28D9] cursor-pointer"
              >
                Iniciar sesión
              </button>
            </div>
          ) : loading ? (
            <div className="py-12 text-center space-y-2">
              <Loader2 className="mx-auto h-6 w-6 animate-spin text-[#A78BFA]" />
              <p className="text-xs text-[#94A3B8]">Consultando historial de visitas...</p>
            </div>
          ) : !enabled ? (
            <div className="py-10 px-4 text-center space-y-3 rounded-xl border border-white/[0.06] bg-[#12121B]">
              <Eye className="mx-auto h-8 w-8 text-[#94A3B8]/60" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-white">El historial de visitas está desactivado</p>
                <p className="text-xs text-[#94A3B8] max-w-sm mx-auto">
                  Activa la función para ver quién ha visitado tu perfil en los últimos 30 días. Los perfiles que visites también sabrán que estuviste allí.
                </p>
              </div>
              <button
                type="button"
                onClick={handleToggleSetting}
                className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#7C3AED] px-4 text-xs font-semibold text-white hover:bg-[#6D28D9] cursor-pointer"
              >
                Activar historial
              </button>
            </div>
          ) : visits.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-3 rounded-xl border border-white/[0.06] bg-[#12121B]">
              <Footprints className="mx-auto h-8 w-8 text-[#7C3AED]/40" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-white">Aún no hay visitas registradas</p>
                <p className="text-xs text-[#94A3B8] max-w-sm mx-auto">
                  Cuando otros artistas o compradores visiten tu perfil con la función activada, aparecerán aquí ordenados desde el más reciente.
                </p>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {visits.map((visit) => (
                <div
                  key={visit.id}
                  className="flex items-center justify-between gap-3 py-3 px-2 rounded-xl hover:bg-white/[0.04] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="relative h-11 w-11 shrink-0 rounded-full overflow-hidden bg-[#1D1D2B] border border-white/10 flex items-center justify-center">
                      {visit.visitorAvatar ? (
                        <img
                          src={visit.visitorAvatar}
                          alt={visit.visitorAlias}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="font-display text-xs font-bold text-[#A78BFA]">
                          {visit.visitorAlias.slice(0, 2).toUpperCase()}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs sm:text-sm font-semibold text-white truncate max-w-[160px]">
                          {visit.visitorName}
                        </span>
                        <ArtistBadge
                          role={visit.visitorRole}
                          planTier={visit.visitorPlanTier}
                          manualBadgeTier={visit.visitorBadgeTier}
                          isOwnerAccount={visit.isVisitorOwner}
                        />
                      </div>
                      <p className="text-[11px] text-[#94A3B8] truncate">
                        @{visit.visitorAlias} · <span className="text-emerald-400 font-medium">{formatRelativeTime(visit.visitedAt)}</span>
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      if (onSelectAuthor) {
                        onSelectAuthor(visit.visitorUserId, undefined, visit.isVisitorOwner);
                      }
                    }}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/10 bg-[#1A1A28] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#7C3AED] hover:border-[#7C3AED] transition-colors cursor-pointer"
                  >
                    <span>Ver perfil</span>
                    <ExternalLink className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-white/[0.08] px-5 py-3 bg-[#141420] flex items-center justify-between text-xs text-[#94A3B8]">
          <span className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-[#A78BFA]" />
            Visitas privadas · Solo visibles para ti
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-3 py-1 text-xs text-white hover:bg-white/10 cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
