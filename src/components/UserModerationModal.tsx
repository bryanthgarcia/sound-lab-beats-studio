import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Eye,
  Flag,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type {
  UserAccount,
  UserFeatureRestriction,
  UserReport,
  UserSanctionAction,
  UserSanctionType,
  VendorProfile,
} from '../types';
import { apiFetch } from '../utils/api';
import { ArtistBadge } from './ArtistBadge';

interface UserModerationModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: UserAccount | null;
  linkedVendor?: VendorProfile;
  userReports: UserReport[];
  userSanctions: UserSanctionAction[];
  relatedReportId?: string;
  isOwner: boolean;
  onInspectProfile?: (target: {
    userId: string;
    vendorId?: string;
    isOwner?: boolean;
  }) => void;
  onUpdated: () => Promise<void>;
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
}

const FEATURE_RESTRICTION_OPTIONS: {
  id: UserFeatureRestriction;
  label: string;
  desc: string;
}[] = [
  {
    id: 'publicar_feed',
    label: 'Publicar y comentar en Feed / Reels',
    desc: 'Impide crear nuevas publicaciones o comentar en el Feed.',
  },
  {
    id: 'vender_productos',
    label: 'Publicar o editar productos en tienda',
    desc: 'Impide subir nuevos beats/servicios o modificar catálogo.',
  },
  {
    id: 'enviar_mensajes',
    label: 'Enviar mensajes privados',
    desc: 'Bloquea el envío de mensajes directos en chat.',
  },
  {
    id: 'retirar_fondos',
    label: 'Solicitar retiros de saldo',
    desc: 'Congela nuevas solicitudes de retiro mientras se revisa el caso.',
  },
];

const SANCTION_LABELS: Record<UserSanctionType, string> = {
  advertencia: 'Enviar advertencia formal',
  suspension_temporal: 'Suspender temporalmente (días)',
  restringir_funciones: 'Restringir funciones específicas',
  reactivar: 'Reactivar cuenta y levantar restricciones',
  bloqueo_permanente: 'Bloqueo definitivo de acceso',
  eliminacion_definitiva: 'Eliminación definitiva',
};

const REPORT_REASON_LABELS: Record<string, string> = {
  estafa_o_fraude: 'Estafa o fraude',
  incumplimiento_servicio: 'Incumplimiento de entrega / servicio',
  comportamiento_abusivo: 'Comportamiento abusivo o acoso',
  suplantacion_identidad: 'Suplantación de identidad',
  contenido_prohibido: 'Contenido ilegal o prohibido',
  spam_o_publicidad: 'Spam o publicidad engañosa',
  otro: 'Otro motivo',
};

export function classifyUserAccountLabel(
  u: UserAccount,
  linkedVendor?: VendorProfile
): string {
  if (u.role === 'OWNER') return 'Cuenta de propietario';
  if (u.role === 'admin') return 'Cuenta de administrador';
  if (u.role === 'vendedor' || linkedVendor?.status === 'aprobado') {
    return 'Cuenta de vendedor';
  }
  if (u.accountProfileType === 'artista' || (u.feedPostsCount || 0) > 0) {
    return 'Cuenta de artista';
  }
  return 'Cuenta de comprador';
}

export const UserModerationModal: React.FC<UserModerationModalProps> = ({
  isOpen,
  onClose,
  user,
  linkedVendor,
  userReports,
  userSanctions,
  relatedReportId,
  isOwner,
  onInspectProfile,
  onUpdated,
  onNotify,
  onError,
}) => {
  const [activeSection, setActiveSection] = useState<
    'sanciones' | 'verificaciones' | 'historial' | 'eliminar'
  >('sanciones');

  // Verification drafts
  const [emailVerified, setEmailVerified] = useState(false);
  const [phoneVerified, setPhoneVerified] = useState(false);
  const [identityStatus, setIdentityStatus] = useState<
    'no_verificado' | 'pendiente' | 'verificado'
  >('no_verificado');
  const [accountProfileType, setAccountProfileType] = useState<'comprador' | 'artista'>(
    'comprador'
  );

  // Sanction drafts
  const [sanctionType, setSanctionType] = useState<UserSanctionType>('advertencia');
  const [durationDays, setDurationDays] = useState('7');
  const [restrictedFeatures, setRestrictedFeatures] = useState<UserFeatureRestriction[]>([]);
  const [sanctionReason, setSanctionReason] = useState('');
  const [sanctionDetails, setSanctionDetails] = useState('');

  // Permanent deletion double confirmation
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteReason, setDeleteReason] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !user) return;
    setActiveSection('sanciones');
    setEmailVerified(Boolean(user.emailVerified));
    setPhoneVerified(Boolean(user.phoneVerified));
    setIdentityStatus(
      user.identityVerificationStatus ||
        linkedVendor?.identityVerificationStatus ||
        'no_verificado'
    );
    setAccountProfileType(user.accountProfileType || 'comprador');
    setSanctionType(user.status === 'activo' ? 'advertencia' : 'reactivar');
    setDurationDays('7');
    setRestrictedFeatures(user.restrictedFeatures || []);
    setSanctionReason('');
    setSanctionDetails('');
    setDeleteConfirmText('');
    setDeleteReason('');
    setLocalError(null);
  }, [isOpen, user, linkedVendor]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !user) return null;

  const accountLabel = classifyUserAccountLabel(user, linkedVendor);
  const targetReports = userReports.filter((r) => r.reportedUserId === user.id);
  const targetSanctions = userSanctions.filter((s) => s.targetUserId === user.id);

  const toggleFeature = (feat: UserFeatureRestriction) => {
    setRestrictedFeatures((prev) =>
      prev.includes(feat) ? prev.filter((item) => item !== feat) : [...prev, feat]
    );
  };

  const handleSaveVerifications = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setSubmitting(true);
    try {
      await apiFetch(`/api/admin/users/${encodeURIComponent(user.id)}/verifications`, {
        method: 'PUT',
        body: JSON.stringify({
          emailVerified,
          phoneVerified,
          identityVerificationStatus: identityStatus,
          accountProfileType,
        }),
      });
      await onUpdated();
      onNotify(`Verificaciones y perfil actualizados para ${user.artistAlias || user.name}.`);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'No se pudieron actualizar las verificaciones.';
      setLocalError(msg);
      onError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleApplySanction = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (sanctionReason.trim().length < 5) {
      setLocalError('Indica un motivo administrativo claro de al menos 5 caracteres.');
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch(`/api/admin/users/${encodeURIComponent(user.id)}/sanction`, {
        method: 'POST',
        body: JSON.stringify({
          type: sanctionType,
          durationDays:
            sanctionType === 'suspension_temporal'
              ? Math.max(1, Math.min(365, Number(durationDays) || 7))
              : undefined,
          restrictedFeatures:
            sanctionType === 'restringir_funciones' ? restrictedFeatures : undefined,
          reason: sanctionReason.trim(),
          details: sanctionDetails.trim(),
          relatedReportId: relatedReportId || undefined,
        }),
      });
      await onUpdated();
      onNotify(
        `Medida "${SANCTION_LABELS[sanctionType]}" aplicada a ${user.artistAlias || user.name}.`
      );
      onClose();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'No se pudo aplicar la medida administrativa.';
      setLocalError(msg);
      onError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePermanentDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (deleteConfirmText.trim() !== 'ELIMINAR') {
      setLocalError('Debes escribir exactamente ELIMINAR para confirmar esta acción.');
      return;
    }
    if (deleteReason.trim().length < 5) {
      setLocalError('Debes indicar el motivo de la eliminación definitiva (mín. 5 caracteres).');
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch(`/api/admin/users/${encodeURIComponent(user.id)}`, {
        method: 'DELETE',
        body: JSON.stringify({
          confirmationText: deleteConfirmText.trim(),
          reason: deleteReason.trim(),
        }),
      });
      await onUpdated();
      onNotify(`Cuenta ${user.artistAlias || user.email} eliminada definitivamente.`);
      onClose();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'No fue posible eliminar la cuenta.';
      setLocalError(msg);
      onError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="user-moderation-modal-title"
    >
      <div className="relative w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl border border-white/10 bg-[#111118] p-5 sm:p-6 shadow-2xl space-y-5">
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar expediente de usuario"
          className="absolute right-4 top-4 inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#94A3B8] hover:bg-white/5 hover:text-white cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 pr-10 border-b border-white/[0.08] pb-4">
          <div className="flex items-center gap-3.5">
            <div className="h-12 w-12 rounded-xl border border-white/10 bg-[#171724] overflow-hidden shrink-0 flex items-center justify-center">
              {linkedVendor?.avatarUrl || user.avatarUrl ? (
                <img
                  src={linkedVendor?.avatarUrl || user.avatarUrl}
                  alt={user.artistAlias || user.name}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                <span className="font-display text-sm font-semibold text-[#C4B5FD]">
                  {(user.artistAlias || user.name).slice(0, 2).toUpperCase()}
                </span>
              )}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2
                  id="user-moderation-modal-title"
                  className="font-display text-lg font-semibold text-white"
                >
                  {user.name} (@{user.artistAlias})
                </h2>
                <ArtistBadge
                  user={user}
                  role={user.role}
                  planTier={user.planTier}
                  manualBadgeTier={user.manualBadgeTier}
                  isOwnerAccount={user.role === 'OWNER'}
                  size="sm"
                  showLabel
                />
              </div>
              <p className="text-xs text-[#94A3B8]">
                {accountLabel} · {user.email} · ID: <span className="font-mono">{user.id}</span>
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
                <span
                  className={`rounded px-2 py-0.5 font-medium ${
                    user.status === 'activo'
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : user.status === 'suspendido'
                      ? 'bg-amber-500/15 text-amber-200 border border-amber-500/30'
                      : 'bg-rose-500/15 text-rose-200 border border-rose-500/30'
                  }`}
                >
                  Estado: {user.status.toUpperCase()}
                </span>
                <span className="text-[#94A3B8]">
                  Reportes recibidos: <strong className="text-white">{targetReports.length}</strong>
                </span>
                <span className="text-[#94A3B8]">
                  Advertencias: <strong className="text-white">{user.warningsCount || 0}</strong>
                </span>
                {relatedReportId && (
                  <span className="rounded bg-[#7C3AED]/20 border border-[#7C3AED]/40 px-2 py-0.5 text-[#DDD6FE] font-mono">
                    Caso #{relatedReportId.slice(-6)}
                  </span>
                )}
              </div>
            </div>
          </div>

          {onInspectProfile && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onInspectProfile({
                  userId: user.id,
                  vendorId: linkedVendor?.status === 'aprobado' ? linkedVendor.id : undefined,
                  isOwner: user.role === 'OWNER',
                });
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#7C3AED]/40 bg-[#7C3AED]/15 px-3 text-xs font-medium text-[#DDD6FE] hover:bg-[#7C3AED]/25 cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Ver perfil completo</span>
            </button>
          )}
        </div>

        {/* Sub-navigation */}
        <div className="flex flex-wrap gap-1 rounded-lg bg-[#09090D] p-1 border border-white/[0.08]">
          <button
            type="button"
            onClick={() => setActiveSection('sanciones')}
            className={`h-8 rounded-md px-3 text-xs font-medium cursor-pointer ${
              activeSection === 'sanciones'
                ? 'bg-[#7C3AED] text-white'
                : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            Estado y Sanciones
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('verificaciones')}
            className={`h-8 rounded-md px-3 text-xs font-medium cursor-pointer ${
              activeSection === 'verificaciones'
                ? 'bg-[#7C3AED] text-white'
                : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            Verificaciones y Tipo
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('historial')}
            className={`h-8 rounded-md px-3 text-xs font-medium cursor-pointer ${
              activeSection === 'historial'
                ? 'bg-[#7C3AED] text-white'
                : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            Historial ({targetReports.length + targetSanctions.length})
          </button>
          {isOwner && user.role !== 'OWNER' && (
            <button
              type="button"
              onClick={() => setActiveSection('eliminar')}
              className={`h-8 rounded-md px-3 text-xs font-medium cursor-pointer ml-auto ${
                activeSection === 'eliminar'
                  ? 'bg-rose-600 text-white'
                  : 'text-rose-300 hover:bg-rose-500/15'
              }`}
            >
              Eliminación definitiva
            </button>
          )}
        </div>

        {localError && (
          <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
            {localError}
          </div>
        )}

        {/* Section 1: Sanctions & Account Status */}
        {activeSection === 'sanciones' && (
          <>
            {user.role === 'OWNER' ? (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-5 text-xs text-amber-200 flex items-center gap-3">
                <ShieldCheck className="h-5 w-5 shrink-0 text-[#F59E0B]" aria-hidden="true" />
                <span>
                  La cuenta exclusiva del propietario (OWNER) está protegida permanentemente contra suspensiones, bloqueos o eliminación.
                </span>
              </div>
            ) : !isOwner ? (
              <div className="rounded-xl border border-white/10 bg-[#0B0B11] p-5 text-xs text-[#94A3B8]">
                Solo la cuenta OWNER puede aplicar sanciones, suspensiones o restricciones sobre cuentas registradas.
              </div>
            ) : (
              <form onSubmit={handleApplySanction} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#CBD5E1] mb-2">
                    Medida administrativa manual (requiere decisión expresa del propietario)
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(
                      [
                        'advertencia',
                        'restringir_funciones',
                        'suspension_temporal',
                        'reactivar',
                        'bloqueo_permanente',
                      ] as UserSanctionType[]
                    ).map((opt) => (
                      <label
                        key={opt}
                        className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs cursor-pointer transition-colors ${
                          sanctionType === opt
                            ? opt === 'bloqueo_permanente'
                              ? 'border-rose-500 bg-rose-500/15 text-white'
                              : opt === 'reactivar'
                              ? 'border-emerald-500 bg-emerald-500/15 text-white'
                              : 'border-[#7C3AED] bg-[#7C3AED]/20 text-white'
                            : 'border-white/10 bg-[#0B0B11] text-[#CBD5E1] hover:border-white/25'
                        }`}
                      >
                        <input
                          type="radio"
                          name="sanctionType"
                          checked={sanctionType === opt}
                          onChange={() => setSanctionType(opt)}
                          className="accent-[#7C3AED]"
                        />
                        <span className="font-medium">{SANCTION_LABELS[opt]}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {sanctionType === 'suspension_temporal' && (
                  <div>
                    <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                      Duración de la suspensión (en días, 1 a 365)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={durationDays}
                      onChange={(e) => setDurationDays(e.target.value)}
                      className="h-10 w-40 rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-sm text-white focus:border-[#7C3AED] focus:outline-none"
                    />
                  </div>
                )}

                {sanctionType === 'restringir_funciones' && (
                  <div className="space-y-2 rounded-xl border border-white/[0.08] bg-[#0B0B11] p-4">
                    <p className="text-xs font-medium text-[#CBD5E1]">
                      Selecciona las funciones a restringir (desmarca todas para levantar restricciones):
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {FEATURE_RESTRICTION_OPTIONS.map((feat) => (
                        <label
                          key={feat.id}
                          className="flex items-start gap-2.5 rounded-lg border border-white/10 bg-[#111118] p-2.5 text-xs cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={restrictedFeatures.includes(feat.id)}
                            onChange={() => toggleFeature(feat.id)}
                            className="mt-0.5 accent-[#7C3AED]"
                          />
                          <div>
                            <p className="font-medium text-white">{feat.label}</p>
                            <p className="text-[11px] text-[#94A3B8]">{feat.desc}</p>
                          </div>
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                    Motivo administrativo visible para registro (mín. 5 caracteres) *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={5}
                    value={sanctionReason}
                    onChange={(e) => setSanctionReason(e.target.value)}
                    placeholder="Ej: Incumplimiento reiterado de entrega o comportamiento abusivo en chat."
                    className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                    Detalles adicionales / recomendación al usuario (opcional)
                  </label>
                  <textarea
                    rows={2}
                    value={sanctionDetails}
                    onChange={(e) => setSanctionDetails(e.target.value)}
                    placeholder="Nunca se incluirá la identidad del usuario reportante."
                    className="w-full rounded-lg border border-white/10 bg-[#09090D] p-2.5 text-xs text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-white/[0.06]">
                  <button
                    type="button"
                    onClick={onClose}
                    className="h-9 rounded-lg border border-white/10 px-4 text-xs text-[#CBD5E1] hover:text-white cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-xs font-medium text-white disabled:opacity-60 cursor-pointer ${
                      sanctionType === 'bloqueo_permanente'
                        ? 'bg-rose-600 hover:bg-rose-500'
                        : sanctionType === 'reactivar'
                        ? 'bg-emerald-600 hover:bg-emerald-500'
                        : 'bg-[#7C3AED] hover:bg-[#6D28D9]'
                    }`}
                  >
                    <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{submitting ? 'Aplicando...' : 'Aplicar medida'}</span>
                  </button>
                </div>
              </form>
            )}
          </>
        )}

        {/* Section 2: Verifications & Profile Type */}
        {activeSection === 'verificaciones' && (
          <form onSubmit={handleSaveVerifications} className="space-y-4">
            {!isOwner ? (
              <div className="rounded-xl border border-white/10 bg-[#0B0B11] p-4 text-xs text-[#94A3B8]">
                Solo el propietario (OWNER) puede modificar estados de verificación manualmente.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex items-center justify-between rounded-xl border border-white/10 bg-[#0B0B11] p-3.5 text-xs cursor-pointer">
                    <div>
                      <p className="font-medium text-white">Correo electrónico verificado</p>
                      <p className="text-[11px] text-[#94A3B8]">{user.email}</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={emailVerified}
                      onChange={(e) => setEmailVerified(e.target.checked)}
                      className="h-4 w-4 accent-[#7C3AED]"
                    />
                  </label>

                  <label className="flex items-center justify-between rounded-xl border border-white/10 bg-[#0B0B11] p-3.5 text-xs cursor-pointer">
                    <div>
                      <p className="font-medium text-white">Teléfono SMS verificado</p>
                      <p className="text-[11px] text-[#94A3B8]">
                        {user.phoneE164 || 'Sin teléfono registrado'}
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={phoneVerified}
                      onChange={(e) => setPhoneVerified(e.target.checked)}
                      className="h-4 w-4 accent-[#7C3AED]"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                      Estado de verificación de identidad
                    </label>
                    <select
                      value={identityStatus}
                      onChange={(e) =>
                        setIdentityStatus(
                          e.target.value as 'no_verificado' | 'pendiente' | 'verificado'
                        )
                      }
                      className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
                    >
                      <option value="no_verificado">No verificado</option>
                      <option value="pendiente">En revisión / pendiente</option>
                      <option value="verificado">Verificado</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                      Clasificación pública base (si no es vendedor/owner)
                    </label>
                    <select
                      value={accountProfileType}
                      onChange={(e) =>
                        setAccountProfileType(e.target.value as 'comprador' | 'artista')
                      }
                      className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white"
                    >
                      <option value="comprador">Cuenta de comprador</option>
                      <option value="artista">Cuenta de artista</option>
                    </select>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-white/[0.06]">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#7C3AED] px-4 text-xs font-medium text-white hover:bg-[#6D28D9] disabled:opacity-60 cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{submitting ? 'Guardando...' : 'Guardar verificaciones'}</span>
                  </button>
                </div>
              </>
            )}
          </form>
        )}

        {/* Section 3: Reports & Sanctions History */}
        {activeSection === 'historial' && (
          <div className="space-y-4">
            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-white flex items-center gap-1.5">
                <Flag className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                <span>Reportes recibidos contra esta cuenta ({targetReports.length})</span>
              </h3>
              {targetReports.length === 0 ? (
                <p className="rounded-lg border border-white/[0.06] bg-[#0B0B11] p-3 text-xs text-[#94A3B8]">
                  Esta cuenta no tiene reportes registrados.
                </p>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {targetReports.map((rep) => (
                    <div
                      key={rep.id}
                      className="rounded-lg border border-white/[0.08] bg-[#0B0B11] p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-white">
                          {REPORT_REASON_LABELS[rep.reason] || rep.reason}
                        </span>
                        <span className="font-mono text-[11px] text-[#94A3B8]">
                          {rep.status} · {rep.createdAt.slice(0, 10)}
                        </span>
                      </div>
                      <p className="text-[#CBD5E1]">{rep.description}</p>
                      <p className="text-[11px] text-[#94A3B8]">
                        Reportante (confidencial): {rep.reporterAlias} ({rep.reporterEmail})
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-white flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 text-[#A78BFA]" aria-hidden="true" />
                <span>Historial de advertencias y sanciones ({targetSanctions.length})</span>
              </h3>
              {targetSanctions.length === 0 ? (
                <p className="rounded-lg border border-white/[0.06] bg-[#0B0B11] p-3 text-xs text-[#94A3B8]">
                  Sin sanciones ni advertencias previas.
                </p>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {targetSanctions.map((sanc) => (
                    <div
                      key={sanc.id}
                      className="rounded-lg border border-white/[0.08] bg-[#0B0B11] p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#DDD6FE]">
                          {SANCTION_LABELS[sanc.type] || sanc.type}
                          {sanc.durationDays ? ` (${sanc.durationDays} días)` : ''}
                        </span>
                        <span className="font-mono text-[11px] text-[#94A3B8]">
                          {sanc.createdAt.slice(0, 10)}
                        </span>
                      </div>
                      <p className="text-[#CBD5E1]">Motivo: {sanc.reason}</p>
                      {sanc.details && <p className="text-[11px] text-[#94A3B8]">{sanc.details}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Section 4: Explicit Double-Confirmed Permanent Deletion */}
        {activeSection === 'eliminar' && isOwner && user.role !== 'OWNER' && (
          <form
            onSubmit={handlePermanentDelete}
            className="rounded-xl border border-rose-500/40 bg-rose-950/20 p-5 space-y-4"
          >
            <div className="flex items-start gap-3">
              <Ban className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1 text-xs">
                <h3 className="font-semibold text-rose-200 text-sm">
                  Eliminación definitiva de cuenta (acción irreversible)
                </h3>
                <p className="text-rose-200/80 leading-relaxed">
                  Se eliminará el acceso, perfil, publicaciones, productos y datos personales de{' '}
                  <strong>{user.artistAlias}</strong> ({user.email}), conservando únicamente los registros mínimos de auditoría y archivo legal/contable sin perder historial de pedidos.
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-rose-200 mb-1.5">
                Motivo administrativo obligatorio (mín. 5 caracteres) *
              </label>
              <input
                type="text"
                required
                minLength={5}
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                placeholder="Ej: Fraude confirmado o solicitud expresa de borrado definitivo."
                className="h-10 w-full rounded-lg border border-rose-500/40 bg-[#09090D] px-3 text-xs text-white focus:border-rose-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-rose-200 mb-1.5">
                Escribe <span className="font-mono font-bold text-white">ELIMINAR</span> para confirmar *
              </label>
              <input
                type="text"
                required
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="ELIMINAR"
                className="h-10 w-full rounded-lg border border-rose-500/40 bg-[#09090D] px-3 font-mono text-xs text-white focus:border-rose-400 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setActiveSection('sanciones')}
                className="h-9 rounded-lg border border-white/10 px-4 text-xs text-[#CBD5E1] hover:text-white cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting || deleteConfirmText.trim() !== 'ELIMINAR'}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-rose-600 px-4 text-xs font-medium text-white hover:bg-rose-500 disabled:opacity-50 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{submitting ? 'Eliminando...' : 'Eliminar cuenta definitivamente'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
