import React, { useEffect, useState } from 'react';
import { Award, Ban, Check, RefreshCw, ShieldCheck, X } from 'lucide-react';
import type { ManualBadgeTier } from '../types';
import { apiFetch } from '../utils/api';
import { ArtistBadge, resolveBadgeType } from './ArtistBadge';

export interface BadgeManagerTargetUser {
  userId: string;
  name: string;
  artistAlias: string;
  email?: string;
  avatarUrl?: string;
  role: string;
  planTier?: string;
  paidPlanTier?: string;
  manualBadgeTier?: ManualBadgeTier;
  isOwnerAccount?: boolean;
}

interface BadgeManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetUser: BadgeManagerTargetUser | null;
  onSaved: (result: {
    userId: string;
    manualBadgeTier: ManualBadgeTier;
  }) => Promise<void> | void;
}

interface BadgeOptionItem {
  value: ManualBadgeTier;
  title: string;
  category: string;
  description: string;
  previewTier:
    | 'none'
    | 'basic'
    | 'pro'
    | 'enterprise'
    | 'collaborator'
    | 'ruby'
    | 'owner'
    | 'auto';
}

export const BadgeManagerModal: React.FC<BadgeManagerModalProps> = ({
  isOpen,
  onClose,
  targetUser,
  onSaved,
}) => {
  const [selectedTier, setSelectedTier] = useState<ManualBadgeTier>(null);
  const [confirmStep, setConfirmStep] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && targetUser) {
      setSelectedTier(targetUser.manualBadgeTier ?? null);
      setConfirmStep(false);
      setErrorMsg(null);
    }
  }, [isOpen, targetUser?.userId, targetUser?.manualBadgeTier]);

  if (!isOpen || !targetUser) return null;

  const displayName = targetUser.artistAlias || targetUser.name;
  const paidPlanTier = (targetUser.paidPlanTier || targetUser.planTier || 'FREE').toUpperCase();
  const planTier = (targetUser.planTier || 'FREE').toUpperCase();

  const options: BadgeOptionItem[] = [
    {
      value: 'none',
      title: 'Sin insignia',
      category: 'Verificación desactivada',
      description:
        'Oculta el sello visual de verificación junto al nombre (mantiene intacto cualquier plan pagado propio).',
      previewTier: 'none',
    },
    {
      value: 'basic',
      title: 'Basic – Bronce',
      category: 'Desbloquea Plan BASIC',
      description:
        'Sello circular metálico bronce/cobre. Desbloquea automáticamente los beneficios comerciales del plan BASIC sin cobro.',
      previewTier: 'basic',
    },
    {
      value: 'pro',
      title: 'Pro – Plata',
      category: 'Desbloquea BASIC + PRO',
      description:
        'Sello circular plateado brillante. Desbloquea automáticamente los beneficios del plan PRO (0% comisión en ventas).',
      previewTier: 'pro',
    },
    {
      value: 'enterprise',
      title: 'Enterprise – Oro',
      category: 'Desbloquea BASIC + PRO + ENTERPRISE',
      description:
        'Sello circular dorado real. Desbloquea todos los niveles comerciales incluyendo ENTERPRISE sin costo.',
      previewTier: 'enterprise',
    },
    {
      value: 'collaborator',
      title: 'Colaborador de Sound Lab Beats – Esmeralda',
      category: 'Colaborador Oficial · Todos los niveles + 0% comisión',
      description:
        'Sello circular esmeralda exclusivo para aliados y colaboradores autorizados. Desbloquea BASIC, PRO y ENTERPRISE con 0% comisión sin costo (no comprable).',
      previewTier: 'collaborator',
    },
    {
      value: 'ruby' as ManualBadgeTier,
      title: 'RUBÍ – Categoría Especial y Administrador',
      category: 'Todos los beneficios (Básico + Pro + Enterprise) · 0% comisión',
      description:
        'Sello circular rojo rubí brillante. Otorga automáticamente todos los beneficios de los planes BÁSICO, PRO y ENTERPRISE con 0% comisión sin contratación adicional, y acceso al Panel Administrativo (sin acceso a funciones exclusivas del propietario OWNER).',
      previewTier: 'ruby' as const,
    },
    ...(targetUser.role === 'OWNER'
      ? [
          {
            value: 'owner' as ManualBadgeTier,
            title: 'Insignia Especial Exclusiva del Propietario',
            category: 'Máximo Sello Oficial Sound Lab Beats',
            description:
              'Sello circular iridiscente reservado exclusivamente para la cuenta principal del Propietario.',
            previewTier: 'owner' as const,
          },
        ]
      : []),
    {
      value: null,
      title: `Automática según plan pagado (${paidPlanTier})`,
      category: 'Sincronización con suscripción real',
      description:
        paidPlanTier === 'FREE'
          ? 'Retira la insignia manual y restaura el estado base gratuito (FREE, sin insignia).'
          : `Retira la insignia manual y restaura exactamente el plan pagado real del usuario (${paidPlanTier}).`,
      previewTier: 'auto',
    },
  ];

  const activeOption =
    options.find((opt) => opt.value === selectedTier) || options[options.length - 1];

  const resolvedPreviewBadge = resolveBadgeType({
    role: targetUser.role,
    isOwnerAccount: targetUser.isOwnerAccount,
    planTier: paidPlanTier,
    manualBadgeTier: selectedTier,
  });

  const handleConfirmSave = async () => {
    setSaving(true);
    setErrorMsg(null);
    try {
      await apiFetch(`/api/admin/users/${encodeURIComponent(targetUser.userId)}/badge`, {
        method: 'PUT',
        body: JSON.stringify({ manualBadgeTier: selectedTier }),
      });
      await onSaved({
        userId: targetUser.userId,
        manualBadgeTier: selectedTier,
      });
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo actualizar la insignia.'
      );
      setConfirmStep(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="slb-badge-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-white/10 bg-[#111119] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#141422] px-5 py-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl border border-[#7C3AED]/40 bg-[#1A1829] overflow-hidden shrink-0 flex items-center justify-center">
              {targetUser.avatarUrl ? (
                <img
                  src={targetUser.avatarUrl}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                <Award className="h-5 w-5 text-[#F59E0B]" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0">
              <h2
                id="slb-badge-modal-title"
                className="font-display text-base font-semibold text-white truncate"
              >
                Verificar usuario y asignar insignia
              </h2>
              <p className="text-xs text-[#94A3B8] truncate">
                {displayName}
                {targetUser.email ? ` · ${targetUser.email}` : ''} · Rol: {targetUser.role} · Plan: {planTier}
                {paidPlanTier !== planTier ? ` (Pagado: ${paidPlanTier})` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-white/[0.06] hover:text-white cursor-pointer shrink-0"
            aria-label="Cerrar ventana"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Live Final Preview Bar */}
          <div className="rounded-xl border border-[#7C3AED]/30 bg-[#0D0D14] p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-0.5">
              <span className="block text-[11px] font-medium text-[#94A3B8]">
                Vista previa real en perfil y plataforma
              </span>
              <div className="flex items-center gap-2 flex-wrap pt-0.5">
                <span className="font-display text-lg font-bold text-white">
                  {displayName}
                </span>
                <ArtistBadge
                  role={targetUser.role}
                  isOwnerAccount={targetUser.isOwnerAccount}
                  planTier={paidPlanTier}
                  manualBadgeTier={selectedTier}
                  size="lg"
                  showLabel={true}
                />
                {!resolvedPreviewBadge && (
                  <span className="inline-flex items-center gap-1 text-xs text-[#64748B]">
                    <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Sin insignia visible</span>
                  </span>
                )}
              </div>
            </div>

            <div className="text-right text-xs">
              <span className="block text-[#94A3B8]">Selección actual</span>
              <span className="font-semibold text-[#C4B5FD]">{activeOption.title}</span>
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          {/* Badge Options Grid with Live Visual Preview */}
          <div className="space-y-2.5" role="radiogroup" aria-label="Opciones de insignia">
            {options.map((option) => {
              const isSelected = selectedTier === option.value;
              return (
                <button
                  key={String(option.value)}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => {
                    setSelectedTier(option.value);
                    setConfirmStep(false);
                  }}
                  className={`w-full flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'border-[#7C3AED] bg-[#7C3AED]/15 shadow-[0_0_0_1px_rgba(124,58,237,0.35)]'
                      : 'border-white/[0.08] bg-[#151520] hover:border-white/25'
                  }`}
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    {/* Real Animated Badge Showcase Box */}
                    <div className="h-12 w-12 rounded-xl border border-white/10 bg-[#0B0B12] flex items-center justify-center shrink-0">
                      {option.previewTier === 'none' ? (
                        <Ban className="h-5 w-5 text-[#64748B]" aria-hidden="true" />
                      ) : option.previewTier === 'auto' ? (
                        paidPlanTier === 'FREE' ? (
                          <RefreshCw className="h-4 w-4 text-[#94A3B8]" aria-hidden="true" />
                        ) : (
                          <ArtistBadge planTier={paidPlanTier} size="lg" />
                        )
                      ) : (
                        <ArtistBadge manualBadgeTier={option.previewTier} size="lg" />
                      )}
                    </div>

                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-white">
                          {option.title}
                        </span>
                        <span className="text-[11px] font-medium text-[#60A5FA]">
                          · {option.category}
                        </span>
                      </div>
                      <p className="text-xs text-[#94A3B8] leading-relaxed">
                        {option.description}
                      </p>

                      {/* Side-by-side preview with target user's actual name */}
                      <div className="inline-flex items-center gap-1.5 pt-0.5 text-xs text-[#CBD5E1]">
                        <span className="text-[#64748B]">Así se verá:</span>
                        <span className="font-medium text-white">{displayName}</span>
                        {option.previewTier === 'none' ? (
                          <span className="text-[11px] text-[#64748B]">(sin símbolo)</span>
                        ) : option.previewTier === 'auto' ? (
                          paidPlanTier === 'FREE' ? (
                            <span className="text-[11px] text-[#64748B]">(sin símbolo)</span>
                          ) : (
                            <ArtistBadge planTier={paidPlanTier} size="sm" />
                          )
                        ) : (
                          <ArtistBadge manualBadgeTier={option.previewTier} size="sm" />
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Radio indicator */}
                  <div className="flex items-center justify-end sm:justify-center shrink-0 pl-2">
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded-full border ${
                        isSelected
                          ? 'border-[#8B5CF6] bg-[#7C3AED] text-white'
                          : 'border-white/25 bg-[#09090D]'
                      }`}
                    >
                      {isSelected && <Check className="h-3 w-3" aria-hidden="true" />}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Footer with Explicit Confirmation Step */}
        <div className="border-t border-white/[0.08] bg-[#141422] px-5 py-4 space-y-3 shrink-0">
          {confirmStep ? (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs">
                <ShieldCheck className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="text-amber-100">
                  <p className="font-semibold">
                    Confirmar asignación para {displayName}
                  </p>
                  <p className="text-amber-200/80">
                    Se aplicará: <strong className="text-white">{activeOption.title}</strong>. Este ajuste se reflejará en todo Sound Lab Beats.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0 justify-end">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setConfirmStep(false)}
                  className="h-9 rounded-lg border border-white/15 px-3 text-xs font-medium text-[#CBD5E1] hover:text-white cursor-pointer whitespace-nowrap"
                >
                  Cambiar opción
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleConfirmSave}
                  className="h-9 rounded-lg bg-[#7C3AED] px-4 text-xs font-semibold text-white hover:bg-[#6D28D9] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  {saving ? 'Guardando...' : 'Sí, confirmar cambio'}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-[11px] text-[#94A3B8]">
                Las insignias asignadas manualmente tienen prioridad sobre el plan de suscripción.
              </p>
              <div className="flex items-center gap-2.5 ml-auto">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-10 rounded-lg border border-white/10 px-4 text-xs font-medium text-[#CBD5E1] hover:text-white cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmStep(true)}
                  className="h-10 rounded-lg bg-[#7C3AED] px-5 text-xs font-semibold text-white hover:bg-[#6D28D9] cursor-pointer whitespace-nowrap"
                >
                  Asignar insignia
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
