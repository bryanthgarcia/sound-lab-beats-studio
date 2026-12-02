import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Flag,
  ImagePlus,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { UserAccount, UserReportEvidence, UserReportReason } from '../types';
import { apiFetch, uploadImageFile, validateImageUploadFile } from '../utils/api';

interface ReportUserModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetUser: {
    id: string;
    name: string;
    alias: string;
    avatarUrl?: string;
    role?: string;
  } | null;
  currentUser?: UserAccount | null;
  onRequireAuth?: () => void;
  onSubmitted?: (msg: string) => void;
}

const REPORT_REASONS: Array<{ value: UserReportReason; label: string }> = [
  { value: 'estafa_o_fraude', label: 'Estafa o intento de fraude' },
  { value: 'incumplimiento_servicio', label: 'Incumplimiento de producto o servicio' },
  { value: 'comportamiento_abusivo', label: 'Comportamiento abusivo, acoso o amenazas' },
  { value: 'suplantacion_identidad', label: 'Suplantación de identidad o derechos de autor' },
  { value: 'contenido_prohibido', label: 'Contenido prohibido o engañoso' },
  { value: 'spam_o_publicidad', label: 'Spam o publicidad no autorizada' },
  { value: 'otro', label: 'Otro motivo grave' },
];

export const ReportUserModal: React.FC<ReportUserModalProps> = ({
  isOpen,
  onClose,
  targetUser,
  currentUser,
  onRequireAuth,
  onSubmitted,
}) => {
  const [reason, setReason] = useState<UserReportReason>('incumplimiento_servicio');
  const [description, setDescription] = useState('');
  const [relatedOrderNumber, setRelatedOrderNumber] = useState('');
  const [evidenceText, setEvidenceText] = useState('');
  const [attachments, setAttachments] = useState<UserReportEvidence[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingEvidence, setUploadingEvidence] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedId, setSubmittedId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setSubmittedId(null);
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onEsc);
    return () => document.removeEventListener('keydown', onEsc);
  }, [isOpen, onClose]);

  if (!isOpen || !targetUser) return null;

  const handleAddFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setErrorMsg(null);
    const next: UserReportEvidence[] = [...attachments];
    for (const file of Array.from(files)) {
      if (next.length >= 3) break;
      const errMsg = validateImageUploadFile(file);
      if (errMsg) {
        setErrorMsg(errMsg);
        continue;
      }
      setUploadingEvidence(true);
      try {
        const uploaded = await uploadImageFile(file);
        next.push({
          id: `att-${Date.now()}-${next.length}`,
          fileName: file.name,
          mimeType: uploaded.mimeType || file.type || 'image/png',
          dataUrl: uploaded.url,
        });
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'No fue posible subir la fotografía de evidencia.'
        );
      } finally {
        setUploadingEvidence(false);
      }
    }
    setAttachments(next);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onClose();
      onRequireAuth?.();
      return;
    }
    if (description.trim().length < 15) {
      setErrorMsg('Describe detalladamente lo sucedido (mínimo 15 caracteres).');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ ok: boolean; report: { id: string } }>(
        '/api/reports/users',
        {
          method: 'POST',
          body: JSON.stringify({
            reportedUserId: targetUser.id,
            reason,
            description: description.trim(),
            relatedOrderNumber: relatedOrderNumber.trim() || undefined,
            evidenceText: evidenceText.trim() || undefined,
            evidenceAttachments: attachments,
          }),
        }
      );
      setSubmittedId(res.report.id);
      setDescription('');
      setRelatedOrderNumber('');
      setEvidenceText('');
      setAttachments([]);
      onSubmitted?.(
        `Reporte enviado al equipo administrativo sobre ${targetUser.alias || targetUser.name}.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No fue posible enviar el reporte.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4"
    >
      <div className="w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#111119] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#161523] px-5 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-rose-500/35 bg-rose-500/15 shrink-0">
              <Flag className="h-4 w-4 text-rose-300" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-semibold text-white truncate">
                Reportar usuario: {targetUser.alias || targetUser.name}
              </h2>
              <p className="text-xs text-[#94A3B8]">
                Revisión confidencial por el propietario y moderación
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana"
            className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-white/[0.08] hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {submittedId ? (
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-5 text-center space-y-3">
              <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-400" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-white">
                  Reporte recibido correctamente
                </p>
                <p className="text-xs text-[#CBD5E1] leading-relaxed">
                  Referencia <span className="font-mono text-emerald-300">{submittedId}</span>. Tu identidad se mantendrá confidencial. Nuestro equipo revisará el caso antes de aplicar cualquier medida.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-9 items-center justify-center rounded-lg bg-[#7C3AED] px-5 text-xs font-medium text-white hover:bg-[#6D28D9] cursor-pointer"
              >
                Entendido
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="flex items-start gap-2.5 rounded-xl border border-[#60A5FA]/25 bg-[#12192A] p-3.5 text-xs text-[#BFDBFE]">
                <ShieldCheck className="h-4 w-4 text-[#60A5FA] shrink-0 mt-0.5" aria-hidden="true" />
                <p className="leading-relaxed">
                  Tu reporte es privado y nunca se revela al usuario reportado. Todas las denuncias pasan por verificación humana para evitar abusos o suspensiones injustas.
                </p>
              </div>

              {errorMsg && (
                <div className="flex items-center gap-2 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                  Motivo del reporte
                </label>
                <select
                  value={reason}
                  onChange={(e) => setReason(e.target.value as UserReportReason)}
                  className="h-10 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white focus:border-[#7C3AED] focus:outline-none"
                >
                  {REPORT_REASONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-[#CBD5E1]">
                    Descripción detallada de los hechos
                  </label>
                  <span className="font-mono text-[10px] text-[#64748B]">
                    {description.length}/2000
                  </span>
                </div>
                <textarea
                  required
                  minLength={15}
                  maxLength={2000}
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Explica qué ocurrió, fechas aproximadas y cualquier contexto útil para investigar..."
                  className="w-full rounded-lg border border-white/10 bg-[#09090D] p-3 text-xs text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                    N.° de pedido relacionado (opcional)
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={relatedOrderNumber}
                    onChange={(e) => setRelatedOrderNumber(e.target.value)}
                    placeholder="Ej: SLB-2026-1024"
                    className="h-9 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 font-mono text-xs text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                    Enlaces o detalle de evidencia (opcional)
                  </label>
                  <input
                    type="text"
                    maxLength={1500}
                    value={evidenceText}
                    onChange={(e) => setEvidenceText(e.target.value)}
                    placeholder="URL, ID de mensaje o referencia"
                    className="h-9 w-full rounded-lg border border-white/10 bg-[#09090D] px-3 text-xs text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#CBD5E1]">
                    Capturas de pantalla o comprobantes (opcional, máx. 3 · PNG, JPG o WebP)
                  </span>
                  {attachments.length < 3 && (
                    <label className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/15 bg-[#161624] px-3 text-xs font-medium text-[#CBD5E1] hover:border-[#7C3AED] hover:text-white cursor-pointer">
                      <ImagePlus className="h-3.5 w-3.5 text-[#A78BFA]" aria-hidden="true" />
                      <span>{uploadingEvidence ? 'Subiendo...' : 'Adjuntar imagen'}</span>
                      <input
                        type="file"
                        multiple
                        disabled={uploadingEvidence}
                        accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                        className="hidden"
                        onChange={(e) => {
                          void handleAddFiles(e.target.files);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  )}
                </div>

                {attachments.length > 0 && (
                  <div className="grid grid-cols-3 gap-2.5">
                    {attachments.map((att) => (
                      <div
                        key={att.id}
                        className="relative overflow-hidden rounded-lg border border-white/10 bg-[#09090D]"
                      >
                        <img
                          src={att.dataUrl}
                          alt={att.fileName}
                          className="h-20 w-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setAttachments((prev) => prev.filter((x) => x.id !== att.id))
                          }
                          aria-label="Quitar evidencia"
                          className="absolute right-1 top-1 rounded-md bg-black/75 p-1 text-rose-300 hover:text-white cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-white/[0.08]">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-10 rounded-lg border border-white/10 px-4 text-xs font-medium text-[#CBD5E1] hover:text-white cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-rose-600 px-5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-60 cursor-pointer"
                >
                  <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{submitting ? 'Enviando reporte...' : 'Enviar reporte'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
